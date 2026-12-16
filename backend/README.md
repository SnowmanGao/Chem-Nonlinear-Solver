# Nonlinear Equation Solver — Local FastAPI AI Gateway

本地 Python FastAPI AI 代理网关，负责自然语言模式的大模型多模态解析转发、防校园网 NAT 误杀的按 `session_id` 限流、全局总额度熔断保护，以及 SQLite + JSONL 双写 Prompt Log。前端不持有任何大模型 API Key。

## 1. 快速启动

确保已安装 [`uv`](https://docs.astral.sh/uv/)（推荐 `uv >= 0.9`）：

```bash
cd backend
uv sync --locked
uv run --locked uvicorn app.main:app --host 127.0.0.1 --port 8080 --reload
```

启动后访问 `http://127.0.0.1:8080/api/health` 即可验证服务状态。

> 默认未配置 `.env` 或 `LLM_API_KEY` 为空时，自动启用 **Mock 模式**（内置清晰方程、模糊手写多候选、韦格斯坦隐式转显式改写解析），无需 API Key 即可完整联调。

## 2. `.env` 配置说明

复制模板并按需修改：

```bash
cp .env.example .env
```

核心配置项：

| 变量名 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `LLM_BASE_URL` | `https://api.deepseek.com/v1` | OpenAI 兼容协议地址 |
| `LLM_API_KEY` | *(空)* | 大模型 API Key，仅后端读取，**绝不向前端暴露**；留空自动开启 Mock 模式 |
| `LLM_MOCK_MODE` | 示例配置为 `true` | 设为 `false` 且填写 `LLM_API_KEY` 后切换为真实大模型调用 |
| `LLM_DEFAULT_MODEL` | `deepseek-v4.1-flash-1017` | 默认展示的模型 ID |
| `LLM_UPSTREAM_MODEL_OVERRIDE` | `deepseek-flash` | 真实请求统一使用的上游模型 ID，换供应商时按需修改 |
| `LLM_MODELS_JSON` | JSON 数组 | 暴露给前端 `/llm model` 与 Settings 的模型选项列表 |
| `RATE_LIMIT_PER_MIN` | `6` | 单个匿名 `session_id` 每分钟最大请求数（避免同校园网 NAT 误杀） |
| `GLOBAL_QPS_LIMIT` | `20` | 全局每秒最大请求数保护 |
| `GLOBAL_MAX_REQUESTS` | `300` | 课堂演示期全局总请求上限，触达后返回 `429 QUOTA_EXCEEDED` |
| `GLOBAL_MAX_TOKENS` | `500000` | 课堂演示期全局总 Token 上限，触达后返回 `429 QUOTA_EXCEEDED` |
| `ALLOWED_ORIGINS` | `*` | CORS 允许来源（生产可填前端静态站点域名，逗号分隔） |

## 3. 课堂演示：内网穿透指南（Cloudflare Tunnel / ngrok）

前端通过 Workbuddy 发布为纯静态页面后，课堂演示时在本机运行 FastAPI + 内网穿透，**无需重新打包前端**：

### 方案 A：Cloudflare Tunnel（推荐，免注册）

```bash
cloudflared tunnel --url http://127.0.0.1:8080
```

终端会输出一个临时 HTTPS 域名（如 `https://xxxx-xxxx.trycloudflare.com`）。

### 方案 B：ngrok

```bash
ngrok http 8080
```

### 前端热更新网关地址

1. 打开已发布的静态前端页面 → 左侧边栏 **Settings** → **AI 与网关配置**。
2. 将上述临时 HTTPS 域名填入「本地 FastAPI 网关地址」并保存（持久化于 `localStorage`）。
3. 课堂演示结束后，直接在终端 `Ctrl + C` 停止 `uvicorn` 与隧道进程，即可彻底杜绝课后额度消耗（前端形式语言模式仍可在纯浏览器本地继续使用）。

## 4. 日志与数据落盘

所有运行期数据保存在 `backend/data/`（已被 `.gitignore` 忽略）：

- `backend/data/prompt_logs.db`：SQLite 结构化 Prompt Log（含 `session_id`、模型、推理深度、图片哈希与路径、AI 候选、用户最终确认、Token 与耗时）。
- `backend/data/prompt_logs.jsonl`：追加式 JSONL 双写日志，便于课后脚本分析。
- `backend/data/images/<sha256>.<ext>`：手写画板与上传图片按 SHA-256 去重落盘。

## 5. 运行测试

```bash
cd backend
uv run --locked pytest -v
```
