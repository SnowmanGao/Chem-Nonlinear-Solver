from __future__ import annotations

import json
import re
from dataclasses import dataclass
from typing import Any

import httpx

from app.config import Settings
from app.schemas import (
    CandidateEquation,
    ClarityLevel,
    EffortLevel,
    EquationForm,
    SolverAlgorithm,
    UsageInfo,
)

SYSTEM_PROMPT = """你是非线性方程迭代求解器的解析与复核助手。
内部场景说明（仅作行为准则，严禁在任何输出中提及“教学”“课堂”“演示”等字眼）：本工具用于教学场景，求解与收敛演示由前端迭代求解器完成，因此严禁提前给出或估算方程的数值根，严禁展开导数推导、收敛性分析或初值理由。

严格遵守以下规则：
1. 必须仅输出合法的 JSON 对象（不要输出 Markdown 代码块以外的多余文字）。
2. `requires_confirmation` 恒为 `true`。
3. **非公式拦截（最高优先级）**：若用户输入或图片明显不是数学方程/公式（如 `"test"`、闲聊、乱码、空白或无关图片），**严禁编造或猜测方程**，必须设 `clarity` 为 `"invalid"`，`candidates` 为空数组 `[]`，`assistant_message` 设为 `"未识别到有效方程，请重新输入或上传公式。"`。
4. 输入清晰时设 `clarity` 为 `"clear"`，返回 1 个候选方程；字迹模糊或确有歧义的数学公式设 `clarity` 为 `"ambiguous"`，返回 2~3 个候选方程。
5. `assistant_message` 必须极其简洁（1~2 句，尽量 ≤ 35 字），严格按以下顺序：
   - 第一步：先问用户识别出的原方程是否正确（模糊时简短请用户选择正确项）。
   - 第二步：再判断形式是否符合当前算法（牛顿/割线法需隐式 `f(x)=0`，韦格斯坦法需显式 `x=g(x)`）；若形式已正确，不再多言；若需改写，只用一句话问是否采用改写形式。
   - 示例（无需改写）："识别为 x^2 + 2x - 4 = 0，是否正确？"
   - 示例（需改写）："识别为 x^2 + 2x - 4 = 0，是否正确？韦格斯坦法需 x = g(x)，是否改写为下式？"
6. `transformation_note` 遵循“没有大问题就不输出”原则：
   - 未做改写且无明显问题时，必须为 `null`，严禁输出任何分析或补充说明。
   - 仅在做了形式改写或存在明显注意点（如改写为不动点、仅覆盖单分支等）时，写 1 句极简说明（≤ 30 字），禁止展开分析与剧透根值。
7. 当用户偏好 `wegstein`（韦格斯坦法）时，若原式为隐式方程，优先给出显式不动点形式 `x = g(x)`（`form: "explicit_fixed_point"`）。
8. `label` 保持极简（如 `"候选方程 1"`、`"不动点改写"`）；LaTeX 仅使用标准数学记号（变量统一用 `x`）。

输出 JSON Schema：
{
  "clarity": "clear" | "ambiguous" | "invalid",
  "requires_confirmation": true,
  "assistant_message": "极简中文确认问句（≤35字）",
  "candidates": [
    {
      "id": "cand_1",
      "label": "候选方程 1",
      "latex": "-x^3 + 2x^2 + 3 = 0",
      "form": "implicit" | "explicit_fixed_point",
      "transformation_note": null 或 "极简1句说明（无大问题填 null）",
      "suggested_solver": "newton" | "secant" | "wegstein",
      "suggested_interval": [-10, 10],
      "suggested_x0": null 或 数值
    }
  ]
}"""


@dataclass
class LLMAnalysisOutput:
    clarity: ClarityLevel
    assistant_message: str
    candidates: list[CandidateEquation]
    usage: UsageInfo


class LLMClientError(Exception):
    """Raised when upstream OpenAI-compatible API call fails."""


class LLMClient:
    """OpenAI-compatible multimodal async client with intelligent local Mock mode."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    async def analyze(
        self,
        *,
        prompt: str,
        model: str,
        effort: EffortLevel,
        preferred_solver: SolverAlgorithm,
        image_data_uri: str | None = None,
    ) -> LLMAnalysisOutput:
        if self.settings.is_mock_mode:
            return self._analyze_mock(
                prompt=prompt,
                effort=effort,
                preferred_solver=preferred_solver,
                has_image=bool(image_data_uri),
            )
        return await self._analyze_remote(
            prompt=prompt,
            model=model,
            effort=effort,
            preferred_solver=preferred_solver,
            image_data_uri=image_data_uri,
        )

    async def _analyze_remote(
        self,
        *,
        prompt: str,
        model: str,
        effort: EffortLevel,
        preferred_solver: SolverAlgorithm,
        image_data_uri: str | None,
    ) -> LLMAnalysisOutput:
        url = f"{self.settings.llm_base_url.rstrip('/')}/chat/completions"
        headers = {
            "Authorization": f"Bearer {self.settings.api_key_value}",
            "Content-Type": "application/json",
        }

        user_instruction = (
            f"用户偏好算法：{preferred_solver}\n"
            f"用户推理深度：{effort}\n"
            f"用户输入：{prompt or '请帮我求解以下手写方程'}"
        )

        if image_data_uri:
            user_content: Any = [
                {"type": "text", "text": user_instruction},
                {"type": "image_url", "image_url": {"url": image_data_uri}},
            ]
        else:
            user_content = user_instruction

        upstream_model = self.settings.resolve_upstream_model(model)

        base_payload: dict[str, Any] = {
            "model": upstream_model,
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": user_content},
            ],
            "temperature": 0.2,
            "response_format": {"type": "json_object"},
            "reasoning_effort": effort,
        }

        async with httpx.AsyncClient(timeout=self.settings.llm_timeout_seconds) as client:
            response = await self._post_with_fallback(client, url, headers, base_payload)

        try:
            data = response.json()
        except ValueError as exc:
            raise LLMClientError("上游模型返回了非 JSON 响应") from exc

        choices = data.get("choices") or []
        if not choices:
            raise LLMClientError("上游模型未返回有效候选结果")

        raw_content = choices[0].get("message", {}).get("content", "")
        if isinstance(raw_content, list):
            raw_content = "\n".join(
                part.get("text", "") for part in raw_content if isinstance(part, dict)
            )

        parsed = self._extract_json(str(raw_content))
        usage_raw = data.get("usage") or {}
        prompt_tokens = int(usage_raw.get("prompt_tokens") or 0)
        completion_tokens = int(usage_raw.get("completion_tokens") or 0)
        total_tokens = int(usage_raw.get("total_tokens") or (prompt_tokens + completion_tokens))

        return self._normalize_output(
            parsed=parsed,
            preferred_solver=preferred_solver,
            usage=UsageInfo(
                prompt_tokens=prompt_tokens,
                completion_tokens=completion_tokens,
                total_tokens=total_tokens,
            ),
        )

    async def _post_with_fallback(
        self,
        client: httpx.AsyncClient,
        url: str,
        headers: dict[str, str],
        payload: dict[str, Any],
    ) -> httpx.Response:
        """Send chat/completions request, gracefully dropping unsupported optional params."""
        attempts = [
            dict(payload),
            {k: v for k, v in payload.items() if k != "reasoning_effort"},
            {k: v for k, v in payload.items() if k not in ("reasoning_effort", "response_format")},
        ]
        last_error: str = ""
        for idx, body in enumerate(attempts):
            try:
                resp = await client.post(url, headers=headers, json=body)
            except httpx.HTTPError as exc:
                raise LLMClientError(f"连接上游 AI 服务失败: {exc}") from exc

            if resp.status_code < 400:
                return resp

            last_error = f"HTTP {resp.status_code}: {resp.text[:300]}"
            # Only retry parameter fallbacks on client-side 400/422 errors
            if resp.status_code not in (400, 422) or idx == len(attempts) - 1:
                break

        raise LLMClientError(f"上游 AI 服务调用失败（{last_error}）")

    @staticmethod
    def _extract_json(text: str) -> dict[str, Any]:
        cleaned = text.strip()
        fence_match = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", cleaned, re.DOTALL)
        if fence_match:
            cleaned = fence_match.group(1)
        else:
            brace_start = cleaned.find("{")
            brace_end = cleaned.rfind("}")
            if brace_start != -1 and brace_end > brace_start:
                cleaned = cleaned[brace_start : brace_end + 1]
        try:
            obj = json.loads(cleaned)
        except ValueError as exc:
            raise LLMClientError("模型输出无法解析为结构化 JSON") from exc
        if not isinstance(obj, dict):
            raise LLMClientError("模型输出 JSON 格式不符合预期")
        return obj

    @staticmethod
    def _normalize_output(
        *,
        parsed: dict[str, Any],
        preferred_solver: SolverAlgorithm,
        usage: UsageInfo,
    ) -> LLMAnalysisOutput:
        if parsed.get("clarity") == "invalid":
            msg = str(
                parsed.get("assistant_message")
                or "未识别到有效方程，请重新输入或上传公式。"
            ).strip()
            return LLMAnalysisOutput(
                clarity="invalid",
                assistant_message=msg,
                candidates=[],
                usage=usage,
            )

        raw_candidates = parsed.get("candidates")
        if not isinstance(raw_candidates, list) or not raw_candidates:
            return LLMAnalysisOutput(
                clarity="invalid",
                assistant_message=str(
                    parsed.get("assistant_message")
                    or "未识别到有效方程，请重新输入或上传公式。"
                ).strip(),
                candidates=[],
                usage=usage,
            )

        candidates: list[CandidateEquation] = []
        valid_solvers = {"newton", "secant", "wegstein"}
        valid_forms = {"implicit", "explicit_fixed_point"}

        for idx, item in enumerate(raw_candidates, start=1):
            if not isinstance(item, dict) or not item.get("latex"):
                continue
            form: EquationForm = (
                item["form"] if item.get("form") in valid_forms else "implicit"
            )
            solver: SolverAlgorithm = (
                item["suggested_solver"]
                if item.get("suggested_solver") in valid_solvers
                else preferred_solver
            )
            interval = item.get("suggested_interval")
            norm_interval: list[float] | None = None
            if (
                isinstance(interval, list)
                and len(interval) == 2
                and all(isinstance(v, (int, float)) for v in interval)
            ):
                norm_interval = [float(interval[0]), float(interval[1])]

            x0_raw = item.get("suggested_x0")
            norm_x0 = float(x0_raw) if isinstance(x0_raw, (int, float)) else None

            candidates.append(
                CandidateEquation(
                    id=str(item.get("id") or f"cand_{idx}"),
                    label=str(item.get("label") or f"候选方程 {idx}"),
                    latex=str(item["latex"]).strip(),
                    form=form,
                    transformation_note=(
                        str(item["transformation_note"]).strip()
                        if item.get("transformation_note")
                        else None
                    ),
                    suggested_solver=solver,
                    suggested_interval=norm_interval,
                    suggested_x0=norm_x0,
                )
            )

        if not candidates:
            raise LLMClientError("模型候选方程列表为空")

        clarity: ClarityLevel = (
            "ambiguous"
            if parsed.get("clarity") == "ambiguous" or len(candidates) > 1
            else "clear"
        )
        assistant_message = str(
            parsed.get("assistant_message")
            or (
                "识别存在多种可能，请先选择并确认目标方程后再开始求解。"
                if clarity == "ambiguous"
                else "已识别到方程，请确认 LaTeX 表达式后再开始求解。"
            )
        )
        return LLMAnalysisOutput(
            clarity=clarity,
            assistant_message=assistant_message,
            candidates=candidates,
            usage=usage,
        )

    def _analyze_mock(
        self,
        *,
        prompt: str,
        effort: EffortLevel,
        preferred_solver: SolverAlgorithm,
        has_image: bool,
    ) -> LLMAnalysisOutput:
        """Intelligent local mock parser covering clear, ambiguous/image, and Wegstein rewrite."""
        text = prompt.strip()
        lower = text.lower()
        interval = self._extract_interval(text) or [-10.0, 10.0]

        wants_wegstein = (
            preferred_solver == "wegstein"
            or "wegstein" in lower
            or "韦格斯坦" in text
            or "不动点" in text
        )
        wants_secant = preferred_solver == "secant" or "secant" in lower or "割线" in text
        target_solver: SolverAlgorithm = (
            "wegstein" if wants_wegstein else ("secant" if wants_secant else preferred_solver)
        )

        # Estimate realistic mock token usage
        effort_multiplier = {
            "none": 0.85,
            "low": 1.0,
            "medium": 1.25,
            "high": 1.6,
            "max": 2.0,
        }.get(effort, 1.25)
        base_prompt_tokens = max(40, len(text) * 2 + (280 if has_image else 60))
        prompt_tokens = int(base_prompt_tokens * effort_multiplier)
        completion_tokens = int((95 if not has_image else 155) * effort_multiplier)
        usage = UsageInfo(
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            total_tokens=prompt_tokens + completion_tokens,
        )

        # Check explicit ambiguity cues or handwritten image without an explicit text formula
        is_default_handwriting_prompt = (
            not text or text == "请帮我求解以下手写方程" or ("手写" in text and "=" not in text)
        )
        ambiguity_cues = ("模糊", "不清", "看不清", "歧义", "或者", "还是", "maybe", "ambiguous")
        has_ambiguity_cue = any(cue in lower for cue in ambiguity_cues)

        extracted_eq = self._extract_equation_from_text(text)

        # Scenario 1: Ambiguous or handwritten image without clear textual equation
        if has_ambiguity_cue or (has_image and (is_default_handwriting_prompt or not extracted_eq)):
            candidates = self._build_ambiguous_candidates(
                has_image=has_image,
                wants_wegstein=wants_wegstein,
                target_solver=target_solver,
                interval=interval,
            )
            msg = (
                "已对手写图片进行多模态识别（Mock 模式），检测到笔画存在轻微歧义，请从以下候选方程中确认一项后再开始求解。"
                if has_image
                else "输入描述存在多种可能解释（Mock 模式），请先选择并确认目标方程后再开始求解。"
            )
            return LLMAnalysisOutput(
                clarity="ambiguous",
                assistant_message=msg,
                candidates=candidates,
                usage=usage,
            )

        # Scenario 2: Non-equation text -> interrupt and ask user to re-upload
        if not extracted_eq:
            return LLMAnalysisOutput(
                clarity="invalid",
                assistant_message="未识别到有效方程，请重新输入或上传公式。",
                candidates=[],
                usage=usage,
            )

        normalized_latex, was_y_equals, is_explicit_fp = self._normalize_math_to_latex(
            extracted_eq
        )

        # Scenario 2a: Wegstein fixed-point handling & rewrite
        if wants_wegstein:
            if is_explicit_fp:
                return LLMAnalysisOutput(
                    clarity="clear",
                    assistant_message="已识别到显式不动点方程，请确认后使用韦格斯坦法求解。",
                    candidates=[
                        CandidateEquation(
                            id="cand_1",
                            label="显式不动点方程",
                            latex=normalized_latex,
                            form="explicit_fixed_point",
                            transformation_note=None,
                            suggested_solver="wegstein",
                            suggested_interval=interval,
                            suggested_x0=1.0,
                        )
                    ],
                    usage=usage,
                )

            fp_latex, rewrite_note, suggested_x0 = self._rewrite_for_wegstein(normalized_latex)
            return LLMAnalysisOutput(
                clarity="clear",
                assistant_message=(
                    "已将原隐式方程改写为韦格斯坦法所需的显式不动点形式 x = g(x)，"
                    "请仔细核对改写说明并确认后再开始求解。"
                ),
                candidates=[
                    CandidateEquation(
                        id="cand_1",
                        label="韦格斯坦显式改写形式",
                        latex=fp_latex,
                        form="explicit_fixed_point",
                        transformation_note=rewrite_note,
                        suggested_solver="wegstein",
                        suggested_interval=interval,
                        suggested_x0=suggested_x0,
                    )
                ],
                usage=usage,
            )

        # Scenario 2b: Clear implicit equation (Newton / Secant)
        note: str | None = None
        if was_y_equals:
            note = "已将函数表达式 y = f(x) 整理为标准隐式求根方程 f(x) = 0，并设置默认区间扫描。"
        elif has_image:
            note = "结合附带图片与文字描述复核得到标准 LaTeX，请确认无误后开始求解。"

        form: EquationForm = "explicit_fixed_point" if is_explicit_fp else "implicit"
        return LLMAnalysisOutput(
            clarity="clear",
            assistant_message="已识别到方程，请确认 LaTeX 表达式后再开始求解。",
            candidates=[
                CandidateEquation(
                    id="cand_1",
                    label="候选方程 1",
                    latex=normalized_latex,
                    form=form,
                    transformation_note=note,
                    suggested_solver=target_solver,
                    suggested_interval=interval,
                    suggested_x0=None,
                )
            ],
            usage=usage,
        )

    @staticmethod
    def _extract_interval(text: str) -> list[float] | None:
        match = re.search(
            r"\[\s*(-?\d+(?:\.\d+)?)\s*[,，]\s*(-?\d+(?:\.\d+)?)\s*\]",
            text,
        )
        if not match:
            return None
        a, b = float(match.group(1)), float(match.group(2))
        return [a, b] if a < b else [b, a]

    @staticmethod
    def _extract_equation_from_text(text: str) -> str | None:
        if not text:
            return None
        # Match explicit equation containing '='
        eq_match = re.search(
            r"([a-zA-Z0-9\\()\[\]{}^_+\-*/.\s]+=[a-zA-Z0-9\\()\[\]{}^_+\-*/.\s]+)",
            text,
        )
        if eq_match:
            candidate = eq_match.group(1).strip()
            if "x" in candidate.lower():
                return candidate

        # Match standalone expression containing x and math operators
        expr_match = re.search(
            r"([\-+]?[a-zA-Z0-9\\()^_.\s]*(?:x|sin|cos|tan|exp|ln|log|sqrt)[a-zA-Z0-9\\()^_+\-*/.\s]*)",
            text,
            re.IGNORECASE,
        )
        if expr_match:
            candidate = expr_match.group(1).strip()
            if "x" in candidate.lower() and any(
                op in candidate for op in ("+", "-", "^", "*", "/", "sin", "cos", "exp", "ln")
            ):
                return candidate
        return None

    @staticmethod
    def _normalize_math_to_latex(raw: str) -> tuple[str, bool, bool]:
        """Return (latex, was_y_equals, is_explicit_fixed_point)."""
        s = raw.strip().strip("$")
        s = re.sub(r"\s+", " ", s)
        # Convert common plain-text math functions to LaTeX commands
        for fn in ("sin", "cos", "tan", "ln", "log", "exp"):
            s = re.sub(rf"(?<!\\)\b{fn}\b", rf"\\{fn}", s)
        s = s.replace("**", "^")

        was_y_equals = False
        is_explicit_fp = False

        if "=" in s:
            lhs, rhs = [part.strip() for part in s.split("=", 1)]
            if lhs.lower() in ("y", "f(x)"):
                was_y_equals = True
                return f"{rhs} = 0", True, False
            if lhs == "x" and "x" in rhs:
                is_explicit_fp = True
                return f"x = {rhs}", False, True
            return f"{lhs} = {rhs}", False, False

        return f"{s} = 0", False, False

    @staticmethod
    def _rewrite_for_wegstein(implicit_latex: str) -> tuple[str, str, float]:
        """Rewrite common implicit equations into explicit x = g(x) for Wegstein method."""
        compact = re.sub(r"\s+", "", implicit_latex)
        if compact in ("\\cos(x)-x=0", "cos(x)-x=0", "x-\\cos(x)=0", "x-cos(x)=0"):
            return (
                "x = \\cos(x)",
                "已将隐式方程 \\cos(x) - x = 0 移项改写为显式不动点形式 x = \\cos(x)，以满足韦格斯坦法输入要求。",
                0.7,
            )
        if compact in ("-x^3+2x^2+3=0", "x^3-2x^2-3=0"):
            return (
                "x = \\sqrt[3]{2x^2 + 3}",
                "已将隐式方程 -x^3 + 2x^2 + 3 = 0 移项开立方改写为显式不动点形式 x = \\sqrt[3]{2x^2 + 3}（利于韦格斯坦法收敛）。",
                2.0,
            )
        if compact in ("x^3-x-2=0", "x^3-x=2"):
            return (
                "x = \\sqrt[3]{x + 2}",
                "已将隐式方程 x^3 - x - 2 = 0 改写为显式不动点形式 x = \\sqrt[3]{x + 2}，用于韦格斯坦迭代。",
                1.5,
            )
        if compact in ("e^x-3x=0", "\\exp(x)-3x=0"):
            return (
                "x = \\frac{e^x}{3}",
                "已将隐式方程 e^x - 3x = 0 改写为显式不动点形式 x = e^x / 3，用于韦格斯坦迭代。",
                0.6,
            )

        # Generic relaxation rewrite: f(x) = 0 -> x = x - 0.1 * (lhs - rhs)
        lhs, rhs = [p.strip() for p in implicit_latex.split("=", 1)]
        expr = lhs if rhs == "0" else f"({lhs}) - ({rhs})"
        fp_latex = f"x = x - 0.1\\left({expr}\\right)"
        note = (
            f"已使用松弛变换将隐式方程 {implicit_latex} 改写为显式不动点形式 {fp_latex}，"
            "以满足韦格斯坦法的 x = g(x) 输入要求；如需更优收敛形式可手动编辑。"
        )
        return fp_latex, note, 1.0

    @staticmethod
    def _build_ambiguous_candidates(
        *,
        has_image: bool,
        wants_wegstein: bool,
        target_solver: SolverAlgorithm,
        interval: list[float],
    ) -> list[CandidateEquation]:
        if wants_wegstein:
            return [
                CandidateEquation(
                    id="cand_1",
                    label="候选 1（显式不动点改写）",
                    latex="x = \\sqrt[3]{2x^2 + 3}",
                    form="explicit_fixed_point",
                    transformation_note=(
                        "识别结果偏向 -x^3 + 2x^2 + 3 = 0，已为韦格斯坦法改写为显式不动点形式 x = \\sqrt[3]{2x^2 + 3}。"
                    ),
                    suggested_solver="wegstein",
                    suggested_interval=interval,
                    suggested_x0=2.0,
                ),
                CandidateEquation(
                    id="cand_2",
                    label="候选 2（三角不动点形式）",
                    latex="x = \\cos(x)",
                    form="explicit_fixed_point",
                    transformation_note=(
                        "若原式为 \\cos(x) - x = 0，则对应显式不动点形式 x = \\cos(x)。"
                    ),
                    suggested_solver="wegstein",
                    suggested_interval=[-5.0, 5.0],
                    suggested_x0=0.7,
                ),
            ]

        return [
            CandidateEquation(
                id="cand_1",
                label="候选方程 1（三次多项式）",
                latex="-x^3 + 2x^2 + 3 = 0",
                form="implicit",
                transformation_note=(
                    "手写图像识别为函数 y = -x^3 + 2x^2 + 3，已整理为隐式求根方程 f(x) = 0。"
                    if has_image
                    else None
                ),
                suggested_solver=target_solver,
                suggested_interval=interval,
                suggested_x0=None,
            ),
            CandidateEquation(
                id="cand_2",
                label="候选方程 2（符号变体）",
                latex="x^3 - 2x^2 + 3 = 0",
                form="implicit",
                transformation_note=(
                    "若首项无负号、第二项为减号，则对应此方程，请按原题核对。"
                    if has_image
                    else "候选符号变体，请确认正负号。"
                ),
                suggested_solver=target_solver,
                suggested_interval=interval,
                suggested_x0=None,
            ),
        ]
