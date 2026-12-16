from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

SolverAlgorithm = Literal["newton", "secant", "wegstein"]
EffortLevel = Literal["none", "low", "medium", "high", "max"]
EquationForm = Literal["implicit", "explicit_fixed_point"]
ClarityLevel = Literal["clear", "ambiguous", "invalid"]


class ModelInfo(BaseModel):
    id: str
    label: str


class QuotaInfo(BaseModel):
    used_requests: int
    max_requests: int
    used_tokens: int
    max_tokens: int
    exhausted: bool


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    mock_mode: bool
    default_model: str
    models: list[ModelInfo]
    quota: QuotaInfo


class AnalyzeRequest(BaseModel):
    session_id: str = Field(..., min_length=1, max_length=128)
    prompt: str = Field(default="")
    model: str | None = None
    effort: EffortLevel = "medium"
    preferred_solver: SolverAlgorithm = "newton"
    image_base64: str | None = None
    image_mime: str | None = None


class CandidateEquation(BaseModel):
    id: str
    label: str
    latex: str
    form: EquationForm
    transformation_note: str | None = None
    suggested_solver: SolverAlgorithm
    suggested_interval: list[float] | None = None
    suggested_x0: float | None = None


class UsageInfo(BaseModel):
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0


class AnalyzeResponse(BaseModel):
    log_id: str
    clarity: ClarityLevel
    requires_confirmation: Literal[True] = True
    assistant_message: str
    candidates: list[CandidateEquation] = Field(default_factory=list)
    usage: UsageInfo
    latency_ms: int


class ConfirmRequest(BaseModel):
    log_id: str = Field(..., min_length=1, max_length=128)
    session_id: str = Field(..., min_length=1, max_length=128)
    confirmed_candidate_id: str = Field(..., min_length=1, max_length=128)
    confirmed_latex: str = Field(..., min_length=1, max_length=4000)
    confirmed_form: EquationForm
    confirmed_solver: SolverAlgorithm
    edited_by_user: bool = False


class ConfirmResponse(BaseModel):
    ok: bool = True


class ErrorResponse(BaseModel):
    error_code: str
    message: str
