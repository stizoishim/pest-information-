import asyncio
import base64
import json
import logging
import time
from typing import Any, Dict, List, Optional

from google import genai
from google.genai import errors as genai_errors
from google.genai import types
import httpx

from app.core.config import Settings, get_settings
from app.core.exceptions import AppError
from app.prompts.agricultural_assistant import (
    build_image_analysis_instruction,
    build_system_instruction,
)
from app.schemas.chat import AIStatusResponse, StructuredImageAnalysis

logger = logging.getLogger(__name__)


def _decode_image_data_url(image_data_url: str) -> tuple[str, bytes]:
    """Decode a validated base64 image data URL into (mime_type, raw_bytes)."""
    header, b64_data = image_data_url.split(",", 1)
    mime_type = header.split(";")[0].replace("data:", "").strip()
    return mime_type, base64.b64decode(b64_data)


def _extract_gemini_text(response: Any) -> str:
    """Extract text safely from a Google Gen AI generate_content response."""
    text = getattr(response, "text", None)
    if isinstance(text, str) and text.strip():
        return text.strip()

    candidates = getattr(response, "candidates", None) or []
    parts: List[str] = []
    for candidate in candidates:
        content = getattr(candidate, "content", None)
        for part in getattr(content, "parts", None) or []:
            part_text = getattr(part, "text", None)
            if isinstance(part_text, str) and part_text.strip():
                parts.append(part_text.strip())
    return "\n\n".join(parts).strip()


def format_analysis_summary(analysis: StructuredImageAnalysis) -> str:
    """Format structured image analysis into a clear readable summary for chat history and copy."""
    lines = [
        f"Image Quality: {analysis.image_quality.capitalize()} | Confidence: {analysis.confidence_level.capitalize()}",
        f"Affected Crop (if identifiable): {analysis.affected_crop}",
        "",
        "Direct Visual Observations:",
        *[f"• {obs}" for obs in analysis.image_observations],
        "",
        "Visible Symptoms:",
        *[f"• {sym}" for sym in analysis.visible_symptoms],
        "",
        "AI-Generated Possibilities (Not a Confirmed Diagnosis):",
        *[f"• {ident}" for ident in analysis.possible_identifications],
        f"Uncertainty Note: {analysis.uncertainty_explanation}",
        "",
        "Possible Causes:",
        *[f"• {cause}" for cause in analysis.possible_causes],
        "",
        "Prevention Recommendations (IPM):",
        *[f"• {rec}" for rec in analysis.prevention_recommendations],
        "",
        "Suggested Next Steps:",
        *[f"• {step}" for step in analysis.suggested_next_steps],
        "",
        f"When to Consult an Agricultural Expert: {analysis.when_to_consult_expert}",
    ]
    return "\n".join(lines)


class GeminiAgriculturalService:
    """Handles Google Gemini API calls via google-genai SDK without leaking secrets."""

    def __init__(self, client: Optional[genai.Client] = None) -> None:
        self._injected_client = client

    def _build_client(self, settings: Settings) -> genai.Client:
        if self._injected_client is not None:
            return self._injected_client

        if not settings.gemini_configured:
            raise AppError(
                message=(
                    "Gemini API key is not configured on the backend. "
                    "Set GEMINI_API_KEY in backend/.env to enable Gemini AI responses."
                ),
                status_code=503,
                code="ai_not_configured",
            )

        timeout_ms = int(settings.gemini_timeout_seconds * 1000)
        return genai.Client(
            api_key=settings.gemini_api_key.strip(),
            http_options=types.HttpOptions(timeout=timeout_ms),
        )

    def get_status(self, settings: Optional[Settings] = None) -> AIStatusResponse:
        """Return safe non-secret Gemini configuration readiness."""
        cfg = settings or get_settings()
        if not cfg.gemini_configured:
            return AIStatusResponse(
                configured=False,
                ready=False,
                provider="gemini",
                model=cfg.gemini_model,
                message="GEMINI_API_KEY is not configured in the backend environment.",
            )
        return AIStatusResponse(
            configured=True,
            ready=True,
            provider="gemini",
            model=cfg.gemini_model,
            message=f"Google Gemini configured with model '{cfg.gemini_model}'.",
        )

    def build_contents(
        self,
        history: List[Dict[str, str]],
        user_message: str,
        image_bytes: Optional[bytes] = None,
        image_mime_type: Optional[str] = None,
        image_data_url: Optional[str] = None,
    ) -> List[types.Content]:
        """Convert chat history and latest user turn into Gemini Content objects."""
        contents: List[types.Content] = []
        for msg in history:
            role = msg.get("role")
            text = (msg.get("content") or "").strip()
            if role in ("user", "assistant") and text:
                gemini_role = "model" if role == "assistant" else "user"
                contents.append(
                    types.Content(
                        role=gemini_role,
                        parts=[types.Part.from_text(text=text)],
                    )
                )

        user_parts: List[types.Part] = [types.Part.from_text(text=user_message)]
        if image_bytes is not None and image_mime_type:
            user_parts.append(
                types.Part.from_bytes(data=image_bytes, mime_type=image_mime_type)
            )
        elif image_data_url:
            try:
                mime_type, raw_bytes = _decode_image_data_url(image_data_url)
                user_parts.append(
                    types.Part.from_bytes(data=raw_bytes, mime_type=mime_type)
                )
            except Exception as exc:
                raise AppError(
                    message="Uploaded image data could not be decoded.",
                    status_code=400,
                    code="invalid_image_data",
                ) from exc

        contents.append(types.Content(role="user", parts=user_parts))
        return contents

    async def _call_gemini(
        self,
        *,
        cfg: Settings,
        client: genai.Client,
        contents: List[types.Content],
        config: types.GenerateContentConfig,
        conversation_id: str,
    ) -> Any:
        try:
            return await asyncio.wait_for(
                client.aio.models.generate_content(
                    model=cfg.gemini_model,
                    contents=contents,
                    config=config,
                ),
                timeout=cfg.gemini_timeout_seconds + 2.0,
            )
        except (asyncio.TimeoutError, TimeoutError, httpx.TimeoutException) as exc:
            logger.warning(
                "Gemini request timed out after %.1fs for conversation=%s",
                cfg.gemini_timeout_seconds,
                conversation_id,
            )
            raise AppError(
                message="The AI service timed out while generating a response. Please try again.",
                status_code=504,
                code="ai_timeout",
            ) from exc
        except genai_errors.APIError as exc:
            status_code = getattr(exc, "code", None) or 502
            msg_lower = str(getattr(exc, "message", "") or exc).lower()
            logger.warning(
                "Gemini API error for conversation=%s status=%s",
                conversation_id,
                status_code,
            )
            if status_code in (401, 403) or "api key" in msg_lower or "permission" in msg_lower:
                raise AppError(
                    message=(
                        "Gemini authentication failed. Please verify the backend GEMINI_API_KEY."
                    ),
                    status_code=503,
                    code="ai_auth_error",
                ) from exc
            if status_code == 429:
                is_quota = "quota" in msg_lower or "billing" in msg_lower or "exhausted" in msg_lower
                raise AppError(
                    message=(
                        "Gemini API quota limit reached. Please wait briefly or check your Gemini API tier limits."
                    ),
                    status_code=429,
                    code="ai_quota_exhausted" if is_quota else "ai_rate_limited",
                ) from exc
            if status_code in (400, 404):
                raise AppError(
                    message=(
                        f"The Gemini model '{cfg.gemini_model}' rejected the request or is unavailable."
                    ),
                    status_code=400,
                    code="ai_bad_request",
                ) from exc
            raise AppError(
                message="The Gemini AI service encountered an upstream error. Please try again shortly.",
                status_code=502,
                code="ai_upstream_error",
            ) from exc
        except (httpx.ConnectError, OSError) as exc:
            logger.warning(
                "Gemini network connection error for conversation=%s", conversation_id
            )
            raise AppError(
                message="Could not reach the Gemini AI service. Check network connectivity and retry.",
                status_code=502,
                code="ai_connection_error",
            ) from exc
        except Exception as exc:
            logger.exception(
                "Unexpected Gemini service error for conversation=%s", conversation_id
            )
            raise AppError(
                message="The AI service encountered an unexpected error. Please try again.",
                status_code=502,
                code="ai_upstream_error",
            ) from exc

    async def generate_reply(
        self,
        *,
        user_message: str,
        history: List[Dict[str, str]],
        conversation_id: str,
        language: Optional[str] = None,
        image_data_url: Optional[str] = None,
        settings: Optional[Settings] = None,
    ) -> Dict[str, Any]:
        """Generate an educational agricultural response via Google Gemini API."""
        cfg = settings or get_settings()
        client = self._build_client(cfg)

        instructions = build_system_instruction(language=language)
        contents = self.build_contents(
            history=history,
            user_message=user_message,
            image_data_url=image_data_url,
        )
        config = types.GenerateContentConfig(
            system_instruction=instructions,
            max_output_tokens=cfg.gemini_max_output_tokens,
        )

        started_at = time.monotonic()
        response = await self._call_gemini(
            cfg=cfg,
            client=client,
            contents=contents,
            config=config,
            conversation_id=conversation_id,
        )
        elapsed_ms = int((time.monotonic() - started_at) * 1000)

        reply_text = _extract_gemini_text(response)
        if not reply_text:
            logger.warning(
                "Gemini returned empty text for conversation=%s", conversation_id
            )
            raise AppError(
                message="The AI service returned an empty response. Please rephrase and try again.",
                status_code=502,
                code="ai_empty_response",
            )

        logger.info(
            "Gemini response generated conversation=%s model=%s latency_ms=%d",
            conversation_id,
            cfg.gemini_model,
            elapsed_ms,
        )

        return {
            "reply": reply_text,
            "model": cfg.gemini_model,
            "provider": "gemini",
        }

    async def analyze_image(
        self,
        *,
        image_bytes: bytes,
        mime_type: str,
        question: str,
        history: List[Dict[str, str]],
        conversation_id: str,
        language: Optional[str] = None,
        settings: Optional[Settings] = None,
    ) -> Dict[str, Any]:
        """Perform structured multimodal crop/pest image analysis via Google Gemini."""
        cfg = settings or get_settings()
        client = self._build_client(cfg)

        instructions = build_image_analysis_instruction(language=language)
        contents = self.build_contents(
            history=history,
            user_message=question,
            image_bytes=image_bytes,
            image_mime_type=mime_type,
        )
        config = types.GenerateContentConfig(
            system_instruction=instructions,
            max_output_tokens=max(cfg.gemini_max_output_tokens, 1000),
            response_mime_type="application/json",
            response_schema=StructuredImageAnalysis,
        )

        started_at = time.monotonic()
        response = await self._call_gemini(
            cfg=cfg,
            client=client,
            contents=contents,
            config=config,
            conversation_id=conversation_id,
        )
        elapsed_ms = int((time.monotonic() - started_at) * 1000)

        parsed = getattr(response, "parsed", None)
        analysis: Optional[StructuredImageAnalysis] = None
        if isinstance(parsed, StructuredImageAnalysis):
            analysis = parsed
        elif isinstance(parsed, dict):
            analysis = StructuredImageAnalysis.model_validate(parsed)
        else:
            raw_text = _extract_gemini_text(response)
            if raw_text:
                try:
                    analysis = StructuredImageAnalysis.model_validate(json.loads(raw_text))
                except Exception as exc:
                    logger.warning(
                        "Gemini image analysis returned invalid JSON for conversation=%s: %s",
                        conversation_id,
                        exc,
                    )

        if analysis is None:
            raise AppError(
                message="The AI service could not produce a structured image analysis. Please retry with a clearer photo.",
                status_code=502,
                code="ai_invalid_analysis",
            )

        logger.info(
            "Gemini image analysis generated conversation=%s model=%s crop_related=%s quality=%s latency_ms=%d",
            conversation_id,
            cfg.gemini_model,
            analysis.is_crop_or_plant_image,
            analysis.image_quality,
            elapsed_ms,
        )

        return {
            "analysis": analysis,
            "reply": format_analysis_summary(analysis),
            "model": cfg.gemini_model,
            "provider": "gemini",
        }


gemini_service = GeminiAgriculturalService()
