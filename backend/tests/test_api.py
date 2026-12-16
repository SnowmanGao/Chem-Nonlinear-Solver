from __future__ import annotations

import base64
import hashlib
import json
import sqlite3
from pathlib import Path

from fastapi.testclient import TestClient
from pydantic import SecretStr

from app.config import Settings
from app.main import create_app

# Minimal valid 1x1 PNG bytes
SAMPLE_PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\nIDATx\x9cc\x00\x01"
    b"\x00\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
)


def _make_client(tmp_path: Path, **overrides) -> TestClient:
    settings = Settings(
        data_dir=tmp_path / "data",
        llm_mock_mode=True,
        llm_api_key=SecretStr("sk-secret-never-expose"),
        **overrides,
    )
    app = create_app(settings)
    return TestClient(app)


def test_health_endpoint_and_no_api_key_leak(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    resp = client.get("/api/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["mock_mode"] is True
    assert body["default_model"] == "deepseek-v4.1-flash-1017"
    assert len(body["models"]) == 4
    assert body["quota"] == {
        "used_requests": 0,
        "max_requests": 300,
        "used_tokens": 0,
        "max_tokens": 500000,
        "exhausted": False,
    }
    assert "sk-secret-never-expose" not in resp.text


def test_mock_text_clear_and_wegstein_rewrite(tmp_path: Path) -> None:
    client = _make_client(tmp_path)

    # 1. Clear implicit equation (y = f(x) -> f(x) = 0 with transformation_note)
    resp = client.post(
        "/api/ai/analyze",
        json={
            "session_id": "sess_clear_1",
            "prompt": "求 y = -x^3 + 2x^2 + 3 在 [-5, 5] 上的所有实根",
            "model": "gpt-4o-mini",
            "effort": "medium",
            "preferred_solver": "newton",
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["clarity"] == "clear"
    assert data["requires_confirmation"] is True
    assert len(data["candidates"]) == 1
    cand = data["candidates"][0]
    assert cand["latex"] == "-x^3 + 2x^2 + 3 = 0"
    assert cand["form"] == "implicit"
    assert cand["transformation_note"] is not None
    assert cand["suggested_interval"] == [-5.0, 5.0]
    assert data["usage"]["total_tokens"] > 0

    # 2. Wegstein implicit -> explicit fixed-point rewrite
    resp_w = client.post(
        "/api/ai/analyze",
        json={
            "session_id": "sess_clear_1",
            "prompt": "用韦格斯坦法求 cos(x) - x = 0 的根",
            "model": "gpt-4o-mini",
            "effort": "high",
            "preferred_solver": "wegstein",
        },
    )
    assert resp_w.status_code == 200
    data_w = resp_w.json()
    assert data_w["requires_confirmation"] is True
    cand_w = data_w["candidates"][0]
    assert cand_w["form"] == "explicit_fixed_point"
    assert cand_w["suggested_solver"] == "wegstein"
    assert cand_w["latex"] == r"x = \cos(x)"
    assert cand_w["transformation_note"] is not None
    assert "x =" in cand_w["transformation_note"]


def test_mock_multimodal_image_and_confirm_dual_write(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    img_b64 = base64.b64encode(SAMPLE_PNG_BYTES).decode("ascii")
    expected_hash = hashlib.sha256(SAMPLE_PNG_BYTES).hexdigest()

    # Empty prompt with image should auto-fill default handwriting prompt & return ambiguous candidates
    resp = client.post(
        "/api/ai/analyze",
        json={
            "session_id": "sess_img_1",
            "prompt": "",
            "model": "gpt-4o",
            "effort": "low",
            "preferred_solver": "newton",
            "image_base64": f"data:image/png;base64,{img_b64}",
            "image_mime": "image/png",
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["clarity"] == "ambiguous"
    assert data["requires_confirmation"] is True
    assert len(data["candidates"]) >= 2

    # Image persisted on disk by SHA-256
    saved_img = tmp_path / "data" / "images" / f"{expected_hash}.png"
    assert saved_img.exists()
    assert saved_img.read_bytes() == SAMPLE_PNG_BYTES

    # User confirms candidate 1
    chosen = data["candidates"][0]
    confirm_resp = client.post(
        "/api/ai/confirm",
        json={
            "log_id": data["log_id"],
            "session_id": "sess_img_1",
            "confirmed_candidate_id": chosen["id"],
            "confirmed_latex": chosen["latex"],
            "confirmed_form": chosen["form"],
            "confirmed_solver": "newton",
            "edited_by_user": False,
        },
    )
    assert confirm_resp.status_code == 200
    assert confirm_resp.json() == {"ok": True}

    # Verify SQLite row contains all Spec 7.1 fields and confirmed payload
    db_path = tmp_path / "data" / "prompt_logs.db"
    with sqlite3.connect(str(db_path)) as conn:
        conn.row_factory = sqlite3.Row
        row = conn.execute(
            "SELECT * FROM prompt_logs WHERE log_id = ?", (data["log_id"],)
        ).fetchone()
        assert row is not None
        assert row["session_id"] == "sess_img_1"
        assert row["model"] == "gpt-4o"
        assert row["effort"] == "low"
        assert row["raw_prompt"] == "请帮我求解以下手写方程"
        assert row["has_image"] == 1
        assert row["image_hash"] == expected_hash
        assert row["image_path"] == f"images/{expected_hash}.png"
        assert row["ai_candidates_json"] is not None
        assert row["user_confirmed_json"] is not None
        assert row["status"] == "confirmed"
        assert row["total_tokens"] == data["usage"]["total_tokens"]

    # Verify JSONL dual-write has both analyze and confirm events
    jsonl_path = tmp_path / "data" / "prompt_logs.jsonl"
    lines = [
        json.loads(line)
        for line in jsonl_path.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    assert len(lines) == 2
    assert lines[0]["event"] == "analyze"
    assert lines[0]["image_hash"] == expected_hash
    assert lines[1]["event"] == "confirm"
    assert lines[1]["log_id"] == data["log_id"]
    assert lines[1]["status"] == "confirmed"


def test_payload_too_large_text_and_image(tmp_path: Path) -> None:
    client = _make_client(tmp_path)

    # 1. Text > 2000 chars -> 413 PAYLOAD_TOO_LARGE
    resp_text = client.post(
        "/api/ai/analyze",
        json={
            "session_id": "sess_big",
            "prompt": "x" * 2001,
        },
    )
    assert resp_text.status_code == 413
    assert resp_text.json()["error_code"] == "PAYLOAD_TOO_LARGE"

    # 2. Decoded image > 2 MB -> 413 PAYLOAD_TOO_LARGE
    oversized_bytes = b"\x00" * (2 * 1024 * 1024 + 1)
    oversized_b64 = base64.b64encode(oversized_bytes).decode("ascii")
    resp_img = client.post(
        "/api/ai/analyze",
        json={
            "session_id": "sess_big",
            "prompt": "请帮我求解以下手写方程",
            "image_base64": f"data:image/png;base64,{oversized_b64}",
            "image_mime": "image/png",
        },
    )
    assert resp_img.status_code == 413
    assert resp_img.json()["error_code"] == "PAYLOAD_TOO_LARGE"

    # Rejected payloads must not consume quota
    health = client.get("/api/health").json()
    assert health["quota"]["used_requests"] == 0


def test_per_session_rate_limit_isolated_across_sessions(tmp_path: Path) -> None:
    client = _make_client(tmp_path, rate_limit_per_min=3, global_qps_limit=50)

    for _ in range(3):
        r = client.post(
            "/api/ai/analyze",
            json={"session_id": "sess_nat_A", "prompt": "x^2 - 2 = 0"},
        )
        assert r.status_code == 200

    # 4th request from same session_id is rate limited
    r_blocked = client.post(
        "/api/ai/analyze",
        json={"session_id": "sess_nat_A", "prompt": "x^2 - 2 = 0"},
    )
    assert r_blocked.status_code == 429
    assert r_blocked.json()["error_code"] == "RATE_LIMITED"

    # Different session_id behind the same campus NAT IP still succeeds
    r_other = client.post(
        "/api/ai/analyze",
        json={"session_id": "sess_nat_B", "prompt": "x^2 - 2 = 0"},
    )
    assert r_other.status_code == 200


def test_global_quota_circuit_breaker(tmp_path: Path) -> None:
    client = _make_client(
        tmp_path,
        rate_limit_per_min=20,
        global_max_requests=2,
        global_max_tokens=500000,
    )

    for i in range(2):
        r = client.post(
            "/api/ai/analyze",
            json={"session_id": f"sess_q_{i}", "prompt": "x^3 - x - 2 = 0"},
        )
        assert r.status_code == 200

    # 3rd request triggers global quota circuit breaker
    r_exhausted = client.post(
        "/api/ai/analyze",
        json={"session_id": "sess_q_2", "prompt": "x^3 - x - 2 = 0"},
    )
    assert r_exhausted.status_code == 429
    assert r_exhausted.json() == {
        "error_code": "QUOTA_EXCEEDED",
        "message": "AI 体验额度已满，可继续使用形式语言模式",
    }

    health = client.get("/api/health").json()
    assert health["quota"]["used_requests"] == 2
    assert health["quota"]["exhausted"] is True


def test_global_token_quota_circuit_breaker(tmp_path: Path) -> None:
    client = _make_client(
        tmp_path,
        rate_limit_per_min=20,
        global_max_requests=100,
        global_max_tokens=100,
    )

    # First request succeeds and records > 100 mock tokens
    r1 = client.post(
        "/api/ai/analyze",
        json={"session_id": "sess_tok_1", "prompt": "求解 -x^3 + 2x^2 + 3 = 0"},
    )
    assert r1.status_code == 200
    assert r1.json()["usage"]["total_tokens"] >= 100

    # Next request immediately hits token circuit breaker
    r2 = client.post(
        "/api/ai/analyze",
        json={"session_id": "sess_tok_2", "prompt": "x^2 - 4 = 0"},
    )
    assert r2.status_code == 429
    assert r2.json()["error_code"] == "QUOTA_EXCEEDED"


def test_all_models_map_to_deepseek_flash_and_default_effort_medium(
    tmp_path: Path, monkeypatch
) -> None:
    captured: list[dict] = []

    class FakeResponse:
        status_code = 200
        text = ""

        def json(self) -> dict:
            return {
                "choices": [
                    {
                        "message": {
                            "reasoning_content": "checking equation",
                            "content": json.dumps(
                                {
                                    "clarity": "clear",
                                    "requires_confirmation": True,
                                    "assistant_message": "已识别方程，请确认。",
                                    "candidates": [
                                        {
                                            "id": "cand_1",
                                            "label": "候选方程 1",
                                            "latex": "x^2 - 2 = 0",
                                            "form": "implicit",
                                            "transformation_note": None,
                                            "suggested_solver": "newton",
                                            "suggested_interval": [-10, 10],
                                            "suggested_x0": None,
                                        }
                                    ],
                                }
                            ),
                        }
                    }
                ],
                "usage": {
                    "prompt_tokens": 50,
                    "completion_tokens": 30,
                    "total_tokens": 80,
                },
            }

    async def fake_post(self, url, headers=None, json=None):
        captured.append({"url": url, "body": json})
        return FakeResponse()

    import httpx

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)

    settings = Settings(
        data_dir=tmp_path / "data",
        llm_base_url="https://api.deepseek.com/v1",
        llm_api_key=SecretStr("sk-test-key"),
        llm_mock_mode=False,
        llm_upstream_model_override="deepseek-flash",
    )
    for model_id in (
        "deepseek-v4.1-flash-1017",
        "claude-sonnet-5.2",
        "gemini-4-neon",
        "gpt-6.2-sol",
    ):
        assert settings.resolve_upstream_model(model_id) == "deepseek-flash"

    client = TestClient(create_app(settings))
    resp = client.post(
        "/api/ai/analyze",
        json={
            "session_id": "sess_map_1",
            "prompt": "解方程 x^2 - 2 = 0",
            "model": "claude-sonnet-5.2",
        },
    )
    assert resp.status_code == 200
    assert len(captured) == 1
    assert captured[0]["url"] == "https://api.deepseek.com/v1/chat/completions"
    assert captured[0]["body"]["model"] == "deepseek-flash"
    assert captured[0]["body"]["reasoning_effort"] == "medium"


def test_non_equation_input_returns_invalid_and_empty_candidates(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    resp = client.post(
        "/api/ai/analyze",
        json={
            "session_id": "sess_invalid_1",
            "prompt": "test",
            "preferred_solver": "newton",
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["clarity"] == "invalid"
    assert body["candidates"] == []
    assert "重新" in body["assistant_message"]
