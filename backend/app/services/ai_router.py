from typing import Any, Dict, List, Optional

from app.core.config import Settings, get_settings
from app.schemas.chat import AIStatusResponse
from app.services.gemini_service import gemini_service
from app.services.openai_service import openai_service


class AIProviderRouter:
    """Dispatches AI status, text chat, and image analysis to the configured provider."""

    def get_active_service(self, settings: Optional[Settings] = None):
        cfg = settings or get_settings()
        if cfg.ai_provider == "openai":
            return openai_service
        return gemini_service

    def get_status(self, settings: Optional[Settings] = None) -> AIStatusResponse:
        cfg = settings or get_settings()
        service = self.get_active_service(cfg)
        return service.get_status(cfg)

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
        cfg = settings or get_settings()
        service = self.get_active_service(cfg)
        return await service.generate_reply(
            user_message=user_message,
            history=history,
            conversation_id=conversation_id,
            language=language,
            image_data_url=image_data_url,
            settings=cfg,
        )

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
        cfg = settings or get_settings()
        service = self.get_active_service(cfg)
        return await service.analyze_image(
            image_bytes=image_bytes,
            mime_type=mime_type,
            question=question,
            history=history,
            conversation_id=conversation_id,
            language=language,
            settings=cfg,
        )


ai_router = AIProviderRouter()
