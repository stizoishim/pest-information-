import logging
import time
from typing import Any, Dict, List, Optional

from openai import (
    APIConnectionError,
    APIError,
    APITimeoutError,
    AsyncOpenAI,
    AuthenticationError,
    BadRequestError,
    RateLimitError,
)

from app.core.config import Settings, get_settings
from app.core.exceptions import AppError
from app.prompts.agricultural_assistant import (
    build_image_analysis_instruction,
    build_system_instruction,
)
from app.schemas.chat import AIStatusResponse, StructuredImageAnalysis
from app.services.gemini_service import format_analysis_summary

logger = logging.getLogger(__name__)


def _extract_output_text(response: Any) -> str:
    """Extract text safely from an OpenAI Responses API response object."""
    text = getattr(response, "output_text", None)
    if isinstance(text, str) and text.strip():
        return text.strip()

    # Fallback traversal over output blocks if output_text is unavailable
    output_items = getattr(response, "output", None) or []
    parts: List[str] = []
    for item in output_items:
        content_blocks = getattr(item, "content", None) or []
        for block in content_blocks:
            block_text = getattr(block, "text", None)
            if isinstance(block_text, str) and block_text.strip():
                parts.append(block_text.strip())
    return "\n\n".join(parts).strip()


class OpenAIAgriculturalService:
    """Handles OpenAI Responses API calls and status reporting without leaking secrets."""

    def __init__(self, client: Optional[AsyncOpenAI] = None) -> None:
        self._injected_client = client

    def _build_client(self, settings: Settings) -> AsyncOpenAI:
        if self._injected_client is not None:
            return self._injected_client

        if not settings.openai_configured:
            raise AppError(
                message=(
                    "OpenAI API key is not configured on the backend. "
                    "Set OPENAI_API_KEY in backend/.env to enable AI responses."
                ),
                status_code=503,
                code="ai_not_configured",
            )

        return AsyncOpenAI(
            api_key=settings.openai_api_key.strip(),
            timeout=settings.openai_timeout_seconds,
            max_retries=1,
        )

    def get_status(self, settings: Optional[Settings] = None) -> AIStatusResponse:
        """Return safe non-secret OpenAI configuration readiness."""
        cfg = settings or get_settings()
        if not cfg.openai_configured:
            return AIStatusResponse(
                configured=False,
                ready=False,
                provider="openai",
                model=cfg.openai_model,
                message="OPENAI_API_KEY is not configured in the backend environment.",
            )
        return AIStatusResponse(
            configured=True,
            ready=True,
            provider="openai",
            model=cfg.openai_model,
            message=f"OpenAI Responses API configured with model '{cfg.openai_model}'.",
        )

    def build_input_messages(
        self,
        history: List[Dict[str, str]],
        user_message: str,
        image_data_url: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """Format conversation history and latest user turn for Responses API input."""
        formatted: List[Dict[str, Any]] = []
        for msg in history:
            role = msg.get("role")
            content = (msg.get("content") or "").strip()
            if role in ("user", "assistant") and content:
                formatted.append({"role": role, "content": content})

        if image_data_url:
            formatted.append(
                {
                    "role": "user",
                    "content": [
                        {"type": "input_text", "text": user_message},
                        {"type": "input_image", "image_url": image_data_url},
                    ],
                }
            )
        else:
            formatted.append({"role": "user", "content": user_message})

        return formatted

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
        """Generate an educational agricultural response via OpenAI Responses API."""
        cfg = settings or get_settings()
        client = self._build_client(cfg)

        instructions = build_system_instruction(language=language)
        input_messages = self.build_input_messages(
            history=history,
            user_message=user_message,
            image_data_url=image_data_url,
        )

        started_at = time.monotonic()
        try:
            response = await client.responses.create(
                model=cfg.openai_model,
                instructions=instructions,
                input=input_messages,
                max_output_tokens=cfg.openai_max_output_tokens,
            )
        except AuthenticationError as exc:
            logger.warning(
                "OpenAI authentication failed for conversation=%s status=%s",
                conversation_id,
                getattr(exc, "status_code", 401),
            )
            raise AppError(
                message=(
                    "OpenAI authentication failed. Please verify the backend OPENAI_API_KEY."
                ),
                status_code=503,
                code="ai_auth_error",
            ) from exc
        except RateLimitError as exc:
            err_code = getattr(exc, "code", None)
            if not err_code and isinstance(getattr(exc, "body", None), dict):
                err_code = exc.body.get("code") or exc.body.get("type")
            is_quota = err_code in ("insufficient_quota", "credit_balance_exhausted")
            logger.warning(
                "OpenAI rate limit/quota error for conversation=%s code=%s",
                conversation_id,
                err_code or "rate_limit",
            )
            if is_quota:
                raise AppError(
                    message=(
                        "The configured OpenAI account has exhausted its API quota or credit balance. "
                        "Please check billing/credits on your OpenAI account."
                    ),
                    status_code=429,
                    code="ai_quota_exhausted",
                ) from exc
            raise AppError(
                message="The AI service is currently busy (rate limit). Please wait a moment and retry.",
                status_code=429,
                code="ai_rate_limited",
            ) from exc
        except APITimeoutError as exc:
            logger.warning(
                "OpenAI request timed out after %.1fs for conversation=%s",
                cfg.openai_timeout_seconds,
                conversation_id,
            )
            raise AppError(
                message="The AI service timed out while generating a response. Please try again.",
                status_code=504,
                code="ai_timeout",
            ) from exc
        except APIConnectionError as exc:
            logger.warning(
                "OpenAI network connection error for conversation=%s", conversation_id
            )
            raise AppError(
                message="Could not reach the OpenAI service. Check network connectivity and retry.",
                status_code=502,
                code="ai_connection_error",
            ) from exc
        except BadRequestError as exc:
            logger.warning(
                "OpenAI rejected request for conversation=%s: %s",
                conversation_id,
                getattr(exc, "code", "bad_request"),
            )
            raise AppError(
                message="The AI model rejected the request format or configured model name.",
                status_code=400,
                code="ai_bad_request",
            ) from exc
        except APIError as exc:
            logger.warning(
                "OpenAI API error for conversation=%s status=%s",
                conversation_id,
                getattr(exc, "status_code", 502),
            )
            raise AppError(
                message="The AI service encountered an upstream error. Please try again shortly.",
                status_code=502,
                code="ai_upstream_error",
            ) from exc

        elapsed_ms = int((time.monotonic() - started_at) * 1000)
        reply_text = _extract_output_text(response)
        if not reply_text:
            logger.warning(
                "OpenAI returned empty output_text for conversation=%s", conversation_id
            )
            raise AppError(
                message="The AI service returned an empty response. Please rephrase and try again.",
                status_code=502,
                code="ai_empty_response",
            )

        logger.info(
            "OpenAI response generated conversation=%s model=%s latency_ms=%d",
            conversation_id,
            cfg.openai_model,
            elapsed_ms,
        )

        return {
            "reply": reply_text,
            "model": getattr(response, "model", None) or cfg.openai_model,
            "provider": "openai",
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
        """Perform structured multimodal crop/pest image analysis via OpenAI Responses API."""
        import base64

        cfg = settings or get_settings()
        client = self._build_client(cfg)
        b64 = base64.b64encode(image_bytes).decode("ascii")
        data_url = f"data:{mime_type};base64,{b64}"

        instructions = build_image_analysis_instruction(language=language)
        input_messages = self.build_input_messages(
            history=history,
            user_message=question,
            image_data_url=data_url,
        )
        try:
            response = await client.responses.parse(
                model=cfg.openai_model,
                instructions=instructions,
                input=input_messages,
                text_format=StructuredImageAnalysis,
                max_output_tokens=max(cfg.openai_max_output_tokens, 1000),
            )
            analysis = getattr(response, "output_parsed", None)
        except Exception as exc:
            logger.warning(
                "OpenAI image analysis failed for conversation=%s error=%s",
                conversation_id,
                type(exc).__name__,
            )
            raise AppError(
                message="OpenAI image analysis failed. Please check your OpenAI configuration.",
                status_code=502,
                code="ai_upstream_error",
            ) from exc

        if not isinstance(analysis, StructuredImageAnalysis):
            raise AppError(
                message="The AI service could not produce a structured image analysis.",
                status_code=502,
                code="ai_invalid_analysis",
            )

        return {
            "analysis": analysis,
            "reply": format_analysis_summary(analysis),
            "model": getattr(response, "model", None) or cfg.openai_model,
            "provider": "openai",
        }


openai_service = OpenAIAgriculturalService()
