from pathlib import Path
import re
from typing import Optional

from fastapi import APIRouter, Body, Depends, File, Form, Request, UploadFile, status
from fastapi.encoders import jsonable_encoder
from pydantic import ValidationError

from app.core.client_auth import AuthenticatedActor, get_authenticated_user
from app.core.config import Settings, get_settings
from app.core.exceptions import AppError
from app.core.rate_limiter import chat_rate_limiter, resolve_client_ip
from app.schemas.consultation import (
    CancelConsultationPayload,
    CancelConsultationResponse,
    ConsultationListResponse,
    ConsultationRequestDetail,
    CreateConsultationPayload,
    ExpertDirectoryResponse,
)
from app.services.consultation_repository import (
    ConsultationRepository,
    get_consultation_repository,
)
from app.utils.image_validator import read_and_validate_upload

router = APIRouter(tags=["Expert Consultations"])

SAFE_FILENAME_CHARS = re.compile(r"[^A-Za-z0-9._-]+")


def _get_consultation_repo(
    settings: Settings = Depends(get_settings),
) -> ConsultationRepository:
    return get_consultation_repository(settings)


def _sanitize_image_filename(raw_name: Optional[str], mime_type: str) -> str:
    ext_map = {
        "image/jpeg": ".jpg",
        "image/png": ".png",
        "image/webp": ".webp",
    }
    base = Path(raw_name or "").name.strip()
    cleaned = SAFE_FILENAME_CHARS.sub("_", base).strip("._")
    if not cleaned:
        return f"crop_attachment{ext_map.get(mime_type, '.jpg')}"
    return cleaned[:100]


def _enforce_user_rate_limit(
    request: Request,
    user: AuthenticatedActor,
    settings: Settings,
    action: str,
    max_requests: int,
) -> None:
    client_ip = resolve_client_ip(request, settings)
    chat_rate_limiter.check_rate_limit(
        key=f"{action}:user:{user.id}",
        max_requests=max_requests,
        window_seconds=60,
        max_tracked_keys=settings.rate_limit_max_tracked_keys,
    )
    chat_rate_limiter.check_rate_limit(
        key=f"{action}:ip:{client_ip}",
        max_requests=max(max_requests * 2, 60),
        window_seconds=60,
        max_tracked_keys=settings.rate_limit_max_tracked_keys,
    )


@router.get(
    "/experts",
    response_model=ExpertDirectoryResponse,
    summary="List verified agricultural experts",
)
async def list_verified_experts(
    request: Request,
    settings: Settings = Depends(get_settings),
    repo: ConsultationRepository = Depends(_get_consultation_repo),
) -> ExpertDirectoryResponse:
    """Return explicitly verified active experts without fabricating sample practitioners."""
    client_ip = resolve_client_ip(request, settings)
    chat_rate_limiter.check_rate_limit(
        key=f"experts_list:ip:{client_ip}",
        max_requests=90,
        window_seconds=60,
        max_tracked_keys=settings.rate_limit_max_tracked_keys,
    )
    experts = await repo.list_verified_experts()
    if experts:
        notice = (
            f"{len(experts)} verified agricultural expert{'s' if len(experts) != 1 else ''} "
            "available for consultation review."
        )
    else:
        notice = (
            "No verified live agronomists are connected to this platform yet. "
            "Your submitted consultation requests are saved securely in your account history "
            "while awaiting expert onboarding; use official public KVK or State Agriculture "
            "channels for immediate field confirmation."
        )
    return ExpertDirectoryResponse(
        experts=experts,
        verified_available=bool(experts),
        notice=notice,
    )


@router.get(
    "/consultations",
    response_model=ConsultationListResponse,
    summary="List authenticated user's consultation requests",
)
async def list_my_consultations(
    request: Request,
    user: AuthenticatedActor = Depends(get_authenticated_user),
    settings: Settings = Depends(get_settings),
    repo: ConsultationRepository = Depends(_get_consultation_repo),
) -> ConsultationListResponse:
    """Return persisted consultation requests owned exclusively by the signed-in user."""
    _enforce_user_rate_limit(request, user, settings, "consult_list", 60)
    items = await repo.list_consultations(user.id)
    return ConsultationListResponse(consultations=items)


@router.post(
    "/consultations",
    response_model=ConsultationRequestDetail,
    status_code=status.HTTP_201_CREATED,
    summary="Create an account-scoped consultation request",
)
async def create_consultation(
    request: Request,
    crop: str = Form(...),
    pest_or_problem: str = Form(...),
    description: str = Form(...),
    location: str = Form(...),
    urgency: str = Form("normal"),
    conversation_id: Optional[str] = Form(default=None),
    image: Optional[UploadFile] = File(default=None),
    user: AuthenticatedActor = Depends(get_authenticated_user),
    settings: Settings = Depends(get_settings),
    repo: ConsultationRepository = Depends(_get_consultation_repo),
) -> ConsultationRequestDetail:
    """Validate fields and optional crop image, then save an account-scoped consultation request."""
    _enforce_user_rate_limit(request, user, settings, "consult_create", 20)

    try:
        validated = CreateConsultationPayload(
            crop=crop,
            pest_or_problem=pest_or_problem,
            description=description,
            location=location,
            urgency=urgency,
            conversation_id=conversation_id,
        )
    except ValidationError as exc:
        if image is not None:
            await image.close()
        first_err = exc.errors()[0] if exc.errors() else {}
        raise AppError(
            message=str(first_err.get("msg") or "Invalid consultation request details."),
            status_code=422,
            code="validation_error",
            details=jsonable_encoder(
                [
                    {
                        "loc": err.get("loc"),
                        "msg": err.get("msg"),
                        "type": err.get("type"),
                    }
                    for err in exc.errors()
                ]
            ),
        ) from exc

    image_reference: Optional[str] = None
    image_mime_type: Optional[str] = None
    image_size_bytes: Optional[int] = None

    if image is not None:
        raw_bytes, canonical_mime = await read_and_validate_upload(
            image=image,
            max_bytes=settings.image_max_bytes,
            content_length_header=request.headers.get("content-length"),
        )
        image_reference = _sanitize_image_filename(image.filename, canonical_mime)
        image_mime_type = canonical_mime
        image_size_bytes = len(raw_bytes)

    created = await repo.create_consultation(
        user_id=user.id,
        data={
            **validated.model_dump(),
            "image_reference": image_reference,
            "image_mime_type": image_mime_type,
            "image_size_bytes": image_size_bytes,
        },
    )
    return ConsultationRequestDetail(**created)


@router.get(
    "/consultations/{consultation_id}",
    response_model=ConsultationRequestDetail,
    summary="Get consultation request details",
)
async def get_my_consultation(
    consultation_id: str,
    request: Request,
    user: AuthenticatedActor = Depends(get_authenticated_user),
    settings: Settings = Depends(get_settings),
    repo: ConsultationRepository = Depends(_get_consultation_repo),
) -> ConsultationRequestDetail:
    """Fetch a single consultation request and its response thread if owned by the caller."""
    _enforce_user_rate_limit(request, user, settings, "consult_read", 60)
    detail = await repo.get_consultation(consultation_id, user.id)
    return ConsultationRequestDetail(**detail)


@router.post(
    "/consultations/{consultation_id}/cancel",
    response_model=CancelConsultationResponse,
    summary="Cancel an eligible consultation request",
)
async def cancel_my_consultation(
    consultation_id: str,
    request: Request,
    payload: Optional[CancelConsultationPayload] = Body(default=None),
    user: AuthenticatedActor = Depends(get_authenticated_user),
    settings: Settings = Depends(get_settings),
    repo: ConsultationRepository = Depends(_get_consultation_repo),
) -> CancelConsultationResponse:
    """Cancel a submitted or under-review consultation owned by the signed-in user."""
    _enforce_user_rate_limit(request, user, settings, "consult_cancel", 30)
    updated = await repo.cancel_consultation(
        consultation_id=consultation_id,
        user_id=user.id,
        reason=payload.reason if payload else None,
    )
    return CancelConsultationResponse(
        consultation=ConsultationRequestDetail(**updated),
        message="Consultation request cancelled.",
    )
