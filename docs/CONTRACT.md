# 架构与接口契约（Single Source of Truth）

> 所有 Swarm 子 Agent 必须严格遵守本契约，确保零文件冲突、零接口漂移。

## 1. 目录所有权矩阵

| 角色 | 拥有路径 | 禁止修改 |
| :--- | :--- | :--- |
| `ui-designer` | `docs/design-system.md`、`frontend/src/styles/tokens.css` | `frontend/src/kernel/`、`backend/` |
| `kernel-dev` | `frontend/src/kernel/*`（含 `algorithm.ts`、`types.ts`、`multiRoot.ts`、`expression.ts`、`__tests__/*`） | `backend/`、`frontend/src/styles/` |
| `backend-dev` | `backend/*` | `frontend/`、`docs/` |
| `frontend-dev` | `frontend/` 其余全部文件（含 `package.json`、`vite.config.ts`、UI 组件与测试） | **严禁修改 `frontend/src/kernel/algorithm.ts`**（纯净内核） |
| `verifier` | 只读审查、运行测试/构建、截图验收；通过 `@<name>` 反馈缺陷 | 不直接改业务代码 |

---

## 2. 已确认的核心产品与视觉决策

1. **后端 AI 网关协议**：OpenAI 兼容协议（支持 OpenAI / DeepSeek / OpenRouter / 常见中转站，支持多模态图片/手写输入），通过 `.env` 配置 `LLM_BASE_URL`、`LLM_API_KEY`、`LLM_DEFAULT_MODEL`、`LLM_MODELS_JSON`，并内置 `LLM_MOCK_MODE` 供无 Key 联调演示。
2. **形式语言模式下的韦格斯坦法（严格显式）**：
   - 形式模式选中韦格斯坦法时，严格要求用户输入显式不动点形式 `x = g(x)`（左侧必须仅为 `x`）。
   - 若用户输入隐式方程（如 `f(x)=0`、`y=f(x)` 或裸表达式），返回错误码 `REQUIRES_EXPLICIT_FIXED_POINT`，前端明确提示“请手动改写为 `x = g(x)`，或切换至自然语言模式由 AI 辅助改写并确认”。
3. **斜杠指令与 MathLive `/` 冲突处理**：
   - 形式语言模式下，**仅当 MathLive 公式框为空且首字符键入 `/` 时**，拦截并打开斜杠指令浮层；非空时保留 MathLive `/` 转分式的原生手感。
4. **视觉风格**：
   - **仅支持浅色模式**（纯白 `#FFFFFF` 主画布 + `#F4F4F5` 胶囊表面 + `#0A0A0A` 主色），无深色模式切换。
   - **禁用廉价渐变色**，全部使用纯色；色彩、字号、字重对比适当夸张（瑞士编辑风大标题 + 斜体衬线点缀 + 等宽 `tabular-nums` 数值矩阵）。
   - **不滥用灰色小字 comment**：辅助说明与提示尽量使用原生 HTML `popover="hint"` 特性（附轻量点击/焦点降级支持）。
   - **动效库**：运行时使用 **`motion`**（`motion/react`），强调多文字动效与硬件加速 spring 动画（`transform`/`opacity`）。
5. **静态发布要求**：`frontend/vite.config.ts` 必须配置 `base: './'`，确保 `frontend/dist/` 为可整文件夹直接上传 Workbuddy 的纯静态产物（含 MathLive 字体/资源相对路径）。

---

## 3. 纯净算法内核契约（`frontend/src/kernel/algorithm.ts`）

### 硬性约束
- **零外部依赖**：文件内**禁止任何 `import`**（不引入 npm 包、DOM、UI、`setTimeout`/`sleep`、fetch、日志库）。
- **仅包含**：本节基础类型导出 + 三个迭代算法实现类：
  - `NewtonMethodSolver`（切线法 / 牛顿法）
  - `SecantMethodSolver`（割线法）
  - `WegsteinMethodSolver`（韦格斯坦法）

### 类型定义（由 `algorithm.ts` 导出，`types.ts` 可 re-export 并扩展外层类型）

```ts
export type SolverAlgorithm = 'newton' | 'secant' | 'wegstein';

export type SolveStatus =
  | 'CONVERGED'
  | 'DIVERGED'
  | 'MAX_ITER'
  | 'ZERO_DERIVATIVE'
  | 'ZERO_DENOMINATOR'
  | 'INVALID_INPUT';

export interface IterationStep {
  k: number;
  x: number;
  fx: number;           // 隐式方程为 f(x_k)；韦格斯坦法为 g(x_k) - x_k
  residual: number;     // |fx|
  stepError: number | null; // |x_k - x_{k-1}|，第 0 步为 null
  derivative?: number;  // 牛顿法 f'(x_k)
  gx?: number;          // 韦格斯坦法 g(x_k)
  q?: number;           // 韦格斯坦法截断后的加速因子 q
}

export interface SolverConfig {
  tolerance?: number;      // 默认 1e-8（双判据：步长 < tol 且 残差 < tol）
  maxIter?: number;        // 默认 100
  divergenceBound?: number;// 默认 1e12
  zeroThreshold?: number;  // 默认 1e-12（零导数 / 除零阈值）
  diffStep?: number;       // 默认 1e-7（牛顿法中心差分步长）
  qMin?: number;           // 默认 -5（韦格斯坦法截断下界）
  qMax?: number;           // 默认 0.5（韦格斯坦法截断上界）
  onStep?: (step: IterationStep) => void;
}

export interface SingleSolveResult {
  algorithm: SolverAlgorithm;
  status: SolveStatus;
  root: number | null;
  residual: number | null;
  iterations: number;
  steps: IterationStep[];
  message?: string;
}
```

### 类方法签名
- `NewtonMethodSolver.solve(f: (x: number) => number, x0: number, df?: ((x: number) => number) | null, config?: SolverConfig): SingleSolveResult`
- `SecantMethodSolver.solve(f: (x: number) => number, x0: number, x1: number, config?: SolverConfig): SingleSolveResult`
- `WegsteinMethodSolver.solve(g: (x: number) => number, x0: number, config?: SolverConfig): SingleSolveResult`

### 数值保护规范（严格对齐 Spec 6.3）
- 双收敛判据：`|x_{k+1} - x_k| < tolerance` 且 `|fx| < tolerance`（默认 `1e-8`）。
- 发散熔断：任意步出现 `NaN`、`Infinity` 或 `|x_k| > 1e12` 立即中止并标记 `DIVERGED`；达到 `maxIter`（默认 `100`）标记 `MAX_ITER`。
- 牛顿法：优先调用传入的 `df(x)`，不可用时退回中心差分 `(f(x+d)-f(x-d))/(2d)`（`d = 1e-7`）；`|f'(x_k)| < 1e-12` 触发 `ZERO_DERIVATIVE`。
- 割线法：`|f(x_k) - f(x_{k-1})| < 1e-12` 触发 `ZERO_DENOMINATOR`。
- 韦格斯坦法：第 1 步做一次直接迭代 `x_1 = g(x_0)`；后续计算斜率 `s = (g(x_k) - g(x_{k-1})) / (x_k - x_{k-1})`，当 `|s - 1| < 1e-12` 或非有限时退化/截断保护，`q = clamp(s / (s - 1), qMin, qMax)`（默认 `[-5, 0.5]`），`x_{k+1} = q * x_k + (1 - q) * g(x_k)`。

---

## 4. 外层 Kernel 契约（`multiRoot.ts` & `expression.ts`）

- `multiRoot.ts`：
  - `solveMultiRoot(input: MultiRootInput): MultiRootResult`
  - 网格粗扫（默认 `[-10, 10]`，`N = 1000`）→ 过滤非有限点 → 收集精确零点、变号区间 `f(x_i)*f(x_{i+1}) < 0`、`|f(x)|` 局部极小点 → 调用 `algorithm.ts` 对应求解器精算（发散时可用二分法/Brent 兜底并标记 `usedFallback: true`）→ 可选 1 步中心差分牛顿抛光（仅残差下降时采纳）→ 按间距 `< 1e-8` 合并去重（保留残差更小者）→ 升序返回。
  - 同时支持传入显式单初值 `x0`（及割线法可选 `x1`）的直接单根求解路径。
- `expression.ts`：
  - 懒加载 `@cortex-js/compute-engine`，接受 `onProgress?: (percent: number, stage: string) => void`。
  - 隐式编译：`compileImplicitLatex(latex: string)` 支持 `f(x)=0`、`y=f(x)`、`lhs=rhs`（转为 `lhs - rhs`）与裸表达式，提供 `f(x)` 及可选符号导数 `df(x)`。
  - 韦格斯坦严格显式编译：`compileExplicitFixedPointLatex(latex: string)` 严格检测方程形如 `x = g(x)`（左侧为单变量 `x`），否则返回 `{ ok: false, errorCode: 'REQUIRES_EXPLICIT_FIXED_POINT', message: string }`。

---

## 5. 本地 AI 网关 REST API 契约（FastAPI `backend/`）

基础路径默认 `http://127.0.0.1:8080`（前端支持在 Settings 中热更新网关地址，持久化于 `localStorage`）。

### 5.1 `GET /api/health`
响应 `200 OK`：
```json
{
  "status": "ok",
  "mock_mode": true,
  "default_model": "gpt-4o-mini",
  "models": [
    { "id": "gpt-4o-mini", "label": "GPT-4o Mini" },
    { "id": "gpt-4o", "label": "GPT-4o" },
    { "id": "deepseek-chat", "label": "DeepSeek Chat" }
  ],
  "quota": {
    "used_requests": 0,
    "max_requests": 300,
    "used_tokens": 0,
    "max_tokens": 500000,
    "exhausted": false
  }
}
```

### 5.2 `POST /api/ai/analyze`
请求 JSON：
```json
{
  "session_id": "sess_abc123",
  "prompt": "请帮我求解以下手写方程",
  "model": "gpt-4o-mini",
  "effort": "medium",
  "preferred_solver": "newton",
  "image_base64": "data:image/png;base64,...",
  "image_mime": "image/png"
}
```
错误响应规范：
- `413`：`{ "error_code": "PAYLOAD_TOO_LARGE", "message": "..." }`（文本 `> 2000` 字或解码图片 `> 2MB`）
- `429`：`{ "error_code": "RATE_LIMITED", "message": "请求过于频繁，请稍后再试" }`（按 `session_id` 滑动窗口默认 6 次/分钟，或全局 QPS 超限）
- `429`：`{ "error_code": "QUOTA_EXCEEDED", "message": "AI 体验额度已满，可继续使用形式语言模式" }`（全局总请求数或 Token 达上限）

成功响应 `200 OK`：
```json
{
  "log_id": "log_uuid",
  "clarity": "clear",
  "requires_confirmation": true,
  "assistant_message": "已识别到方程，请确认 LaTeX 表达式后再开始求解。",
  "candidates": [
    {
      "id": "cand_1",
      "label": "候选方程 1",
      "latex": "-x^3 + 2x^2 + 3 = 0",
      "form": "implicit",
      "transformation_note": null,
      "suggested_solver": "newton",
      "suggested_interval": [-10, 10],
      "suggested_x0": null
    }
  ],
  "usage": {
    "prompt_tokens": 120,
    "completion_tokens": 80,
    "total_tokens": 200
  },
  "latency_ms": 350
}
```

### 5.3 `POST /api/ai/confirm`
请求 JSON：
```json
{
  "log_id": "log_uuid",
  "session_id": "sess_abc123",
  "confirmed_candidate_id": "cand_1",
  "confirmed_latex": "-x^3 + 2x^2 + 3 = 0",
  "confirmed_form": "implicit",
  "confirmed_solver": "newton",
  "edited_by_user": false
}
```
成功响应 `200 OK`：`{ "ok": true }`，并将确认结果回写至 SQLite（`backend/data/prompt_logs.db`）与 JSONL（`backend/data/prompt_logs.jsonl`）。
