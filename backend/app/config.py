from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parent.parent

DEFAULT_MODELS: list[dict[str, str]] = [
    {"id": "deepseek-v4.1-flash-1017", "label": "DeepSeek V4.1 Flash 1017"},
    {"id": "claude-sonnet-5.2", "label": "Claude Sonnet 5.2"},
    {"id": "gemini-4-neon", "label": "Gemini 4 Neon"},
    {"id": "gpt-6.2-sol", "label": "GPT 6.2 Sol"},
]


class Settings(BaseSettings):
    """Gateway configuration loaded from environment variables and backend/.env."""

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    llm_base_url: str = "https://api.deepseek.com/v1"
    llm_api_key: SecretStr = SecretStr("")
    llm_mock_mode: bool = False
    llm_default_model: str = "deepseek-v4.1-flash-1017"
    llm_upstream_model_override: str = "deepseek-flash"
    llm_model_map_json: str = "{}"
    llm_models_json: str = json.dumps(DEFAULT_MODELS, ensure_ascii=False)
    llm_timeout_seconds: float = 90.0

    rate_limit_per_min: int = 6
    global_qps_limit: int = 20
    global_max_requests: int = 300
    global_max_tokens: int = 500000

    allowed_origins: str = "*"

    max_prompt_chars: int = 2000
    max_image_bytes: int = 2 * 1024 * 1024

    data_dir: Path = BACKEND_ROOT / "data"

    @property
    def is_mock_mode(self) -> bool:
        """Enable Mock mode when explicitly requested or when API key is empty."""
        return self.llm_mock_mode or not self.llm_api_key.get_secret_value().strip()

    @property
    def api_key_value(self) -> str:
        """Internal-only accessor for upstream Authorization header; never expose via API."""
        return self.llm_api_key.get_secret_value().strip()

    @property
    def model_map(self) -> dict[str, str]:
        """Parse optional per-model upstream mapping JSON."""
        try:
            parsed: Any = json.loads(self.llm_model_map_json)
            if isinstance(parsed, dict):
                return {
                    str(k).strip(): str(v).strip()
                    for k, v in parsed.items()
                    if str(k).strip() and str(v).strip()
                }
        except (ValueError, TypeError):
            pass
        return {}

    def resolve_upstream_model(self, requested_model: str) -> str:
        """Map a frontend model ID to the actual upstream model ID."""
        override = self.llm_upstream_model_override.strip()
        if override:
            return override
        cleaned = requested_model.strip() or self.llm_default_model
        mapped = self.model_map.get(cleaned)
        if mapped:
            return mapped
        return cleaned

    @property
    def models(self) -> list[dict[str, str]]:
        """Parse configured model list safely."""
        try:
            parsed: Any = json.loads(self.llm_models_json)
            if isinstance(parsed, list):
                valid = [
                    {"id": str(item["id"]), "label": str(item.get("label") or item["id"])}
                    for item in parsed
                    if isinstance(item, dict) and item.get("id")
                ]
                if valid:
                    return valid
        except (ValueError, TypeError, KeyError):
            pass
        return list(DEFAULT_MODELS)

    @property
    def cors_origins(self) -> list[str]:
        raw = self.allowed_origins.strip()
        if not raw or raw == "*":
            return ["*"]
        return [origin.strip() for origin in raw.split(",") if origin.strip()]

    @property
    def sqlite_path(self) -> Path:
        return self.data_dir / "prompt_logs.db"

    @property
    def jsonl_path(self) -> Path:
        return self.data_dir / "prompt_logs.jsonl"

    @property
    def images_dir(self) -> Path:
        return self.data_dir / "images"
