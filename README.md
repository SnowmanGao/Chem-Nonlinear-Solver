# Chem-Nonlinear-Solver · 非线性方程求解器

面向课程演示的 Web 求解器。支持牛顿法、割线法和韦格斯坦法，可逐步查看迭代过程、残差和收敛结果，并在指定区间内搜索多个实根。

## 运行截图

### Formal · 牛顿法

![牛顿法求解示例，展示实根和逐步迭代表](docs/screenshot.png)

### Natural · 手写公式与割线法

![手写公式识别与 AI 复核，确认后使用割线法求得两个实根](docs/screenshot2.png)

## 快速启动

需要安装 [Node.js](https://nodejs.org/)、[pnpm](https://pnpm.io/) 和 [uv](https://docs.astral.sh/uv/)。后端依赖 Python 3.11 或更新版本，可由 uv 管理。

在 Windows 双击 [`启动前后端.bat`](启动前后端.bat)。脚本检查工具、准备依赖并启动两个命令窗口，首次安装依赖需要联网。启动后打开 [求解器](http://127.0.0.1:5173/)，可通过 [网关健康检查](http://127.0.0.1:8080/api/health) 确认后端状态。

也可分别在两个终端手动启动。

```sh
cd backend
uv run --locked uvicorn app.main:app --host 127.0.0.1 --port 8080
```

```sh
cd frontend
pnpm install --frozen-lockfile
pnpm dev --host 127.0.0.1 --port 5173 --strictPort
```

## 使用方式

- **Formal** 支持直接输公式并在浏览器内计算。可先选牛顿法，试算 `x² − 2 = 0`。韦格斯坦法使用 `x = g(x)` 形式。
- **Natural** 支持文字、手写公式或图片。网关返回识别或改写候选，确认后开始求解。默认 Mock 可以联调内置示例，无需 API Key。
- 如需真实模型，按[后端配置说明](backend/README.md)在 `backend/.env` 配置 API Key 和上游模型。真实模式会向所配置的服务发送输入，网关会在本地记录请求及上传图片。
- 打开右上角「演示」可使用课堂投影版式。设置中可调整扫描区间、迭代步进和 AI 网关地址。

## 目录

| 路径 | 内容 |
| --- | --- |
| `frontend/src/` | React 界面、会话与设置存储、数值求解内核 |
| `frontend/public/` | MathLive 字体与音效 |
| `backend/app/` | FastAPI 网关、模型调用、限流与日志 |
| `backend/tests/` | 网关测试 |
| `docs/` | [架构契约](docs/CONTRACT.md)、[设计系统](docs/design-system.md)与运行截图 |
| `启动前后端.bat` | Windows 启动入口 |

本地项目笔记和课程资料放在 `.snowman/`。此目录与 `backend/.env`、运行数据 `backend/data/` 均由 Git 忽略。

## 测试与构建

从仓库根目录执行。

```sh
pnpm --dir frontend test
pnpm --dir frontend build
uv run --locked --directory backend pytest
```

前端静态文件生成在 `frontend/dist/`，可单独提供 Formal 模式。Natural 模式需要能从浏览器访问的 FastAPI 网关。
