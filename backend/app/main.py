from __future__ import annotations

import base64
import binascii
import json
import re
import time
import uuid

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import Settings
from app.llm_client import LLMClient, LLMClientError
from app.logger_db import PromptLoggerDB
from app.rate_limit import QuotaExceededError, RateLimiterAndQuota, RateLimitError
from app.schemas import (
    AnalyzeRequest,
    AnalyzeResponse,
    ConfirmRequest,
    ConfirmResponse,
    ErrorResponse,
    HealthResponse,
    ModelInfo,
)

DATA_URI_RE = re.compile(r"^data:([^;]+);base64,(.*)$", re.DOTALL | re.IGNORECASE)
DEFAULT_HANDWRITING_PROMPT = "请帮我求解以下手写方程"


def _error_json(status_code: int, error_code: str, message: str) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content=ErrorResponse(error_code=error_code, message=message).model_dump(),
    )


def _decode_image_payload(
    image_base64: str, image_mime: str | None
) -> tuple[bytes, str, str]:
    """Decode raw base64 or data URI into (bytes, mime_type, normalized_data_uri)."""
    raw = image_base64.strip()
    mime = (image_mime or "image/png").strip().lower()
    b64_body = raw

    match = DATA_URI_RE.match(raw)
    if match:
        mime = match.group(1).strip().lower() or mime
        b64_body = match.group(2).strip()

    # Remove any embedded whitespace/newlines before base64 decoding
    b64_clean = re.sub(r"\s+", "", b64_body)
    try:
        decoded = base64.b64decode(b64_clean, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ValueError("图片 Base64 编码格式无效") from exc

    if not decoded:
        raise ValueError("图片内容为空")

    data_uri = f"data:{mime};base64,{b64_clean}"
    return decoded, mime, data_uri


def _extract_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def create_app(settings: Settings | None = None) -> FastAPI:
    cfg = settings or Settings()
    logger_db = PromptLoggerDB(cfg.data_dir)
    used_reqs, used_toks = logger_db.get_usage_totals()
    limiter = RateLimiterAndQuota(
        rate_limit_per_min=cfg.rate_limit_per_min,
        global_qps_limit=cfg.global_qps_limit,
        global_max_requests=cfg.global_max_requests,
        global_max_tokens=cfg.global_max_tokens,
        initial_used_requests=used_reqs,
        initial_used_tokens=used_toks,
    )
    llm_client = LLMClient(cfg)

    app = FastAPI(
        title="Nonlinear Equation Solver AI Gateway",
        version="0.1.0",
        description="Local FastAPI proxy with per-session rate limiting, quota breaker, and Prompt Log.",
    )

    allow_all = cfg.cors_origins == ["*"]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origins,
        allow_credentials=not allow_all,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.state.settings = cfg
    app.state.logger_db = logger_db
    app.state.limiter = limiter
    app.state.llm_client = llm_client

    @app.get("/api/health", response_model=HealthResponse)
    async def health() -> HealthResponse:
        return HealthResponse(
            status="ok",
            mock_mode=cfg.is_mock_mode,
            default_model=cfg.llm_default_model,
            models=[ModelInfo(**m) for m in cfg.models],
            quota=limiter.get_quota(),
        )

    @app.post(
        "/api/ai/analyze",
        response_model=AnalyzeResponse,
        responses={
            400: {"model": ErrorResponse},
            413: {"model": ErrorResponse},
            429: {"model": ErrorResponse},
            502: {"model": ErrorResponse},
        },
    )
    async def analyze(payload: AnalyzeRequest, request: Request):
        # 1. Payload size validation (Spec 7.2 & CONTRACT 5.2)
        if len(payload.prompt) > cfg.max_prompt_chars:
            return _error_json(
                413,
                "PAYLOAD_TOO_LARGE",
                f"单次文本输入不能超过 {cfg.max_prompt_chars} 字",
            )

        image_bytes: bytes | None = None
        image_mime: str | None = payload.image_mime
        image_data_uri: str | None = None

        if payload.image_base64:
            try:
                image_bytes, image_mime, image_data_uri = _decode_image_payload(
                    payload.image_base64, payload.image_mime
                )
            except ValueError as exc:
                return _error_json(400, "INVALID_IMAGE", str(exc))

            if len(image_bytes) > cfg.max_image_bytes:
                return _error_json(
                    413,
                    "PAYLOAD_TOO_LARGE",
                    "单次上传或手写图片大小不能超过 2 MB",
                )

        effective_prompt = payload.prompt.strip()
        if not effective_prompt and image_bytes is not None:
            effective_prompt = DEFAULT_HANDWRITING_PROMPT
        elif not effective_prompt and image_bytes is None:
            return _error_json(
                400,
                "EMPTY_INPUT",
                "请输入方程描述，或附带手写/上传图片",
            )

        # 2. Global quota circuit breaker & per-session rate limit
        try:
            limiter.check_and_acquire(payload.session_id)
        except QuotaExceededError as exc:
            return _error_json(429, exc.error_code, exc.message)
        except RateLimitError as exc:
            return _error_json(429, exc.error_code, exc.message)

        # 3. Persist image (if any) & invoke LLM
        image_hash: str | None = None
        image_path: str | None = None
        if image_bytes is not None:
            image_hash, image_path = logger_db.save_image(image_bytes, image_mime)

        model_id = (payload.model or cfg.llm_default_model).strip()
        log_id = f"log_{uuid.uuid4().hex[:16]}"
        client_ip = _extract_client_ip(request)
        started = time.perf_counter()

        try:
            result = await llm_client.analyze(
                prompt=effective_prompt,
                model=model_id,
                effort=payload.effort,
                preferred_solver=payload.preferred_solver,
                image_data_uri=image_data_uri,
            )
        except LLMClientError as exc:
            latency_ms = int((time.perf_counter() - started) * 1000)
            logger_db.log_analysis(
                log_id=log_id,
                session_id=payload.session_id,
                client_ip=client_ip,
                model=model_id,
                effort=payload.effort,
                raw_prompt=effective_prompt,
                has_image=image_bytes is not None,
                image_hash=image_hash,
                image_path=image_path,
                ai_candidates_json=None,
                prompt_tokens=0,
                completion_tokens=0,
                total_tokens=0,
                latency_ms=latency_ms,
                status="error",
            )
            return _error_json(502, "LLM_UPSTREAM_ERROR", str(exc))

        latency_ms = int((time.perf_counter() - started) * 1000)
        limiter.record_tokens(result.usage.total_tokens)

        candidates_json = json.dumps(
            [c.model_dump() for c in result.candidates], ensure_ascii=False
        )
        logger_db.log_analysis(
            log_id=log_id,
            session_id=payload.session_id,
            client_ip=client_ip,
            model=model_id,
            effort=payload.effort,
            raw_prompt=effective_prompt,
            has_image=image_bytes is not None,
            image_hash=image_hash,
            image_path=image_path,
            ai_candidates_json=candidates_json,
            prompt_tokens=result.usage.prompt_tokens,
            completion_tokens=result.usage.completion_tokens,
            total_tokens=result.usage.total_tokens,
            latency_ms=latency_ms,
            status="analyzed",
        )

        return AnalyzeResponse(
            log_id=log_id,
            clarity=result.clarity,
            requires_confirmation=True,
            assistant_message=result.assistant_message,
            candidates=result.candidates,
            usage=result.usage,
            latency_ms=latency_ms,
        )

    @app.post("/api/ai/confirm", response_model=ConfirmResponse)
    async def confirm(payload: ConfirmRequest) -> ConfirmResponse:
        logger_db.log_confirmation(
            log_id=payload.log_id,
            session_id=payload.session_id,
            confirmed_payload=payload.model_dump(),
        )
        return ConfirmResponse(ok=True)

    return app


app = create_app()
