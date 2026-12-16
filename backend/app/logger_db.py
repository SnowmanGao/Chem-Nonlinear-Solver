from __future__ import annotations

import hashlib
import json
import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

MIME_TO_EXT: dict[str, str] = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/bmp": "bmp",
}


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class PromptLoggerDB:
    """Dual-write logger persisting prompt analytics to SQLite + JSONL and images to disk."""

    def __init__(self, data_dir: Path) -> None:
        self.data_dir = Path(data_dir)
        self.sqlite_path = self.data_dir / "prompt_logs.db"
        self.jsonl_path = self.data_dir / "prompt_logs.jsonl"
        self.images_dir = self.data_dir / "images"
        self._lock = threading.Lock()
        self._init_storage()

    def _init_storage(self) -> None:
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.images_dir.mkdir(parents=True, exist_ok=True)
        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS prompt_logs (
                    log_id TEXT PRIMARY KEY,
                    timestamp TEXT NOT NULL,
                    session_id TEXT NOT NULL,
                    client_ip TEXT NOT NULL,
                    model TEXT NOT NULL,
                    effort TEXT NOT NULL,
                    raw_prompt TEXT NOT NULL,
                    has_image INTEGER NOT NULL,
                    image_hash TEXT,
                    image_path TEXT,
                    ai_candidates_json TEXT,
                    user_confirmed_json TEXT,
                    prompt_tokens INTEGER NOT NULL DEFAULT 0,
                    completion_tokens INTEGER NOT NULL DEFAULT 0,
                    total_tokens INTEGER NOT NULL DEFAULT 0,
                    latency_ms INTEGER NOT NULL DEFAULT 0,
                    status TEXT NOT NULL
                )
                """
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_prompt_logs_session_id ON prompt_logs(session_id)"
            )
            conn.commit()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.sqlite_path))
        conn.row_factory = sqlite3.Row
        return conn

    def save_image(self, image_bytes: bytes, mime: str | None) -> tuple[str, str]:
        """Persist decoded image bytes by SHA-256 hash and return (sha256, relative_path)."""
        image_hash = hashlib.sha256(image_bytes).hexdigest()
        ext = MIME_TO_EXT.get((mime or "").lower().strip(), "png")
        filename = f"{image_hash}.{ext}"
        target = self.images_dir / filename
        with self._lock:
            if not target.exists():
                target.write_bytes(image_bytes)
        return image_hash, f"images/{filename}"

    def log_analysis(
        self,
        *,
        log_id: str,
        session_id: str,
        client_ip: str,
        model: str,
        effort: str,
        raw_prompt: str,
        has_image: bool,
        image_hash: str | None,
        image_path: str | None,
        ai_candidates_json: str | None,
        prompt_tokens: int,
        completion_tokens: int,
        total_tokens: int,
        latency_ms: int,
        status: str,
        timestamp: str | None = None,
    ) -> dict[str, Any]:
        ts = timestamp or utc_now_iso()
        record: dict[str, Any] = {
            "event": "analyze",
            "log_id": log_id,
            "timestamp": ts,
            "session_id": session_id,
            "client_ip": client_ip,
            "model": model,
            "effort": effort,
            "raw_prompt": raw_prompt,
            "has_image": bool(has_image),
            "image_hash": image_hash,
            "image_path": image_path,
            "ai_candidates_json": ai_candidates_json,
            "user_confirmed_json": None,
            "prompt_tokens": prompt_tokens,
            "completion_tokens": completion_tokens,
            "total_tokens": total_tokens,
            "latency_ms": latency_ms,
            "status": status,
        }
        with self._lock:
            with self._connect() as conn:
                conn.execute(
                    """
                    INSERT INTO prompt_logs (
                        log_id, timestamp, session_id, client_ip, model, effort,
                        raw_prompt, has_image, image_hash, image_path,
                        ai_candidates_json, user_confirmed_json,
                        prompt_tokens, completion_tokens, total_tokens,
                        latency_ms, status
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        log_id,
                        ts,
                        session_id,
                        client_ip,
                        model,
                        effort,
                        raw_prompt,
                        1 if has_image else 0,
                        image_hash,
                        image_path,
                        ai_candidates_json,
                        None,
                        prompt_tokens,
                        completion_tokens,
                        total_tokens,
                        latency_ms,
                        status,
                    ),
                )
                conn.commit()
            self._append_jsonl(record)
        return record

    def log_confirmation(
        self,
        *,
        log_id: str,
        session_id: str,
        confirmed_payload: dict[str, Any],
        timestamp: str | None = None,
    ) -> bool:
        """Update SQLite row with user_confirmed_json and append confirmation event to JSONL."""
        ts = timestamp or utc_now_iso()
        confirmed_json = json.dumps(confirmed_payload, ensure_ascii=False)
        with self._lock:
            with self._connect() as conn:
                cursor = conn.execute(
                    """
                    UPDATE prompt_logs
                    SET user_confirmed_json = ?, status = 'confirmed'
                    WHERE log_id = ? AND session_id = ?
                    """,
                    (confirmed_json, log_id, session_id),
                )
                updated = cursor.rowcount > 0
                conn.commit()
            self._append_jsonl(
                {
                    "event": "confirm",
                    "log_id": log_id,
                    "timestamp": ts,
                    "session_id": session_id,
                    "user_confirmed_json": confirmed_json,
                    "status": "confirmed" if updated else "confirm_orphan",
                }
            )
        return updated

    def get_usage_totals(self) -> tuple[int, int]:
        """Return (total_analyzed_requests, total_tokens) recorded in SQLite."""
        with self._lock:
            with self._connect() as conn:
                row = conn.execute(
                    """
                    SELECT COUNT(*) AS req_count, COALESCE(SUM(total_tokens), 0) AS tok_sum
                    FROM prompt_logs
                    WHERE status IN ('analyzed', 'confirmed')
                    """
                ).fetchone()
                if not row:
                    return 0, 0
                return int(row["req_count"]), int(row["tok_sum"])

    def get_log(self, log_id: str) -> dict[str, Any] | None:
        with self._lock:
            with self._connect() as conn:
                row = conn.execute(
                    "SELECT * FROM prompt_logs WHERE log_id = ?", (log_id,)
                ).fetchone()
                return dict(row) if row else None

    def _append_jsonl(self, record: dict[str, Any]) -> None:
        line = json.dumps(record, ensure_ascii=False)
        with self.jsonl_path.open("a", encoding="utf-8") as fh:
            fh.write(line + "\n")
