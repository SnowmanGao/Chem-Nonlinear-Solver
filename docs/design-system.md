# 非线性方程迭代求解器 · UI 美术与设计系统规范（Design System）

> **所有权**：`docs/design-system.md`、`frontend/src/styles/tokens.css`
> **视觉基准**：纯白瑞士编辑风（Swiss Editorial）× 极简胶囊对话工作台 × 等宽数值矩阵（参考 `temp/参考风格.png` 的留白节奏、斜体衬线点缀与大圆角胶囊输入气质）
> **硬性约束**：仅浅色模式、零渐变纯色体系、夸张排版对比、`popover="hint"` 取代灰色碎语、`motion/react` 硬件加速动效、教室投影演示模式（`1.4x–1.8x`）。

---

## 1. 视觉哲学与核心约束

1. **仅支持浅色模式（Light Mode Only）**
   - 主画布恒定纯白 `#FFFFFF`，胶囊与次级表面使用 `#F4F4F5`，主墨色使用高对比纯黑 `#0A0A0A`。
   - 根样式强制 `color-scheme: light only`，不提供深色模式切换，确保教室投影仪在明亮环境下保持最高对比度与零发灰。
2. **严禁使用廉价渐变色（Zero Gradients）**
   - 全站禁止任何 `linear-gradient`、`radial-gradient`、`conic-gradient` 或霓虹发光特效。
   - 全部表面、按钮、徽章、进度条与残差收敛条均采用干净纯色；高对比单强调色严格限定于**焦点、状态语义、当前迭代步与残差收敛条**。
3. **夸张的色彩、字号与字重对比**
   - 融合瑞士编辑风的“双声部标题”：上方以**斜体衬线体**（`--font-editorial`）写轻盈引言（前半句 `#0A0A0A`，后半句 `#A1A1AA` 形成节奏落差），下方以**大号极粗紧密字距无衬线体**（`--font-sans`，`800` 字重，`-0.04em` 字距）构成视觉锚点。
   - 求解结果（根 $r$）以 `clamp(2rem, 3.8vw, 3rem)` 粗体等宽数字压阵，而状态标签仅 `12px` 全大写宽字距（`0.08em`），拉开 3 倍以上的层级反差。
4. **不滥用灰色小字 Comment**
   - 主画布、输入框下方、设置项旁**禁止堆砌灰色小字说明段落**。
   - 所有解释性提示（如“韦格斯坦显式要求”、“网格分辨率限制”、“中心差分说明”）统一收纳至原生 HTML `popover="hint"` 浮层（配 `?` / `i` 触发徽章与点击/焦点降级方案），保持主画面如画廊般纯净。

---

## 2. 色彩纯色表（Solid Color Palette）

所有色值均已定义在 [`frontend/src/styles/tokens.css`](../frontend/src/styles/tokens.css) 的 `:root` 中，前端组件严禁硬编码未登记色值。

| 语义类别 | CSS Token | 色值 | 使用场景 | 演示模式覆盖 |
| :--- | :--- | :--- | :--- | :--- |
| **主画布** | `--bg-canvas` | `#FFFFFF` | 页面底色、主工作区、二维码静区 | 不变 |
| **浮层表面** | `--bg-elevated` | `#FFFFFF` | 大圆角胶囊输入框、`/` 浮层、`+` 菜单、弹窗 | 不变 |
| **胶囊表面** | `--bg-surface` | `#F4F4F5` | 模式切换轨道、侧边栏底色、Matrix 表头、建议胶囊 | 不变 |
| **胶囊悬停** | `--bg-surface-hover` | `#E4E4E7` | 菜单选中行、次级按钮悬停 | 不变 |
| **纯黑反色** | `--bg-inverted` | `#0A0A0A` | 纯黑 `↑` 发送按钮、主确认按钮、`popover="hint"` 气泡 | 不变 |
| **主墨色** | `--ink-primary` | `#0A0A0A` | 主标题、公式内容、根数值、激活标签 | 不变 |
| **次墨色** | `--ink-secondary` | `#3F3F46` | 正文、侧边栏条目、常规图标 | `#18181B`（加深） |
| **弱墨色** | `--ink-muted` | `#71717A` | 占位符、短码、未激活模式文字 | `#27272A`（加深） |
| **编辑斜体弱墨** | `--ink-editorial-muted` | `#A1A1AA` | 仅用于开场斜体衬线副句的后半段呼应 | `#52525B`（加深） |
| **极细边框** | `--border-subtle` | `#E4E4E7` | 胶囊输入框描边、卡片分割线、表格横线 | `#52525B`（`2px`） |
| **强对比边框** | `--border-strong` | `#0A0A0A` | AI 强确认卡片强调框、演示模式关键边界 | `#0A0A0A`（`2.5px`） |
| **焦点强调 · 克莱因蓝** | `--accent-focus` | `#0047FF` | Focus Ring、MathLive 光标、当前步进高亮、加载进度条 | 焦点环增粗至 `6px` |
| **焦点纯色底** | `--accent-focus-tint` | `#EFF4FF` | 选中候选方程底色、MathLive 选区底色 | 不变 |
| **收敛成功 · 翠绿** | `--accent-success` | `#059669` | `CONVERGED` 徽章、残差收敛条填充、确认完成态 | 不变 |
| **成功纯色底** | `--accent-success-tint` | `#ECFDF5` | 收敛结果徽章底色 | 不变 |
| **发散报错 · 信号红** | `--accent-danger` | `#E11D48` | `DIVERGED` / `ZERO_DERIVATIVE` / `ZERO_DENOMINATOR` / `REQUIRES_EXPLICIT_FIXED_POINT` / `QUOTA_EXCEEDED` | 不变 |
| **报错纯色底** | `--accent-danger-tint` | `#FFF1F2` | 错误横幅与发散行高亮底色 | 不变 |
| **警示提示 · 琥珀** | `--accent-warn` | `#D97706` | `MAX_ITER`、`usedFallback: true`、AI 额外变换声明 | 不变 |
| **警示纯色底** | `--accent-warn-tint` | `#FFFBEB` | AI 变换说明卡片底色 | 不变 |

---

## 3. 排版对比表（Swiss Editorial × Tabular Matrix）

字体栈：`--font-sans`（Inter / PingFang SC）、`--font-editorial`（Instrument Serif / Newsreader / Georgia Italic）、`--font-mono`（JetBrains Mono / IBM Plex Mono）。

| 层级 | 类名 / Token | 字体与字形 | 标准字号 / 字重 / 字距 | 演示模式字号 / 字重 | 典型用途 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **编辑斜体引言** | `.font-editorial` / `--text-editorial-kicker` | 衬线斜体 | `clamp(1.25rem, 2.2vw, 1.75rem)` / `400` / `-0.01em` | `clamp(1.75rem, 3vw, 2.5rem)` / `500` | 空状态双色引言（例：*type a formula,* **or sketch it.**） |
| **主舞台标题** | `.font-hero` / `--text-hero` | 无衬线极粗 | `clamp(2.125rem, 4.2vw, 3.25rem)` / `800` / `-0.04em` | `clamp(3rem, 5.5vw, 4.75rem)` / `800` | 居中开场主标题 |
| **根数值大字** | `.font-mono-tabular` + `--text-root-display` | 等宽极粗 | `clamp(2rem, 3.8vw, 3rem)` / `800` / `-0.03em` | `clamp(3.25rem, 5.5vw, 4.5rem)` / `800` | 最终根结果卡片 $x^* = 1.67169988$ |
| **公式输入与展示** | `--text-formula` | MathLive / LaTeX | `1.375rem`（22px） | `2.25rem`（36px） | 形式模式公式框、AI 确认卡片 LaTeX 预览 |
| **Matrix 数值单元** | `.numeric-cell` / `--text-matrix` | 等宽右对齐 | `0.875rem`（14px） / `500` / `tabular-nums` | `1.3125rem`（21px） / `600` | 迭代步 $k$、$x_k$、$|f(x_k)|$、步长、$q$ |
| **UI 控件文本** | `--text-ui` | 无衬线 | `0.875rem`（14px） / `500–600` | `1.25rem`（20px） / `600–700` | 胶囊模式切换、`/` 命令菜单、侧边栏 |
| **全大写微标** | `.label-kicker` / `--text-label` | 无衬线大写 | `0.75rem`（12px） / `600` / `+0.08em` | `1.0625rem`（17px） / `700` | Matrix 列头、状态徽章、Session 短码 |

---

## 4. `popover="hint"` 与 CSS Anchor 定位规范

为彻底消除主界面冗余灰色小字，所有辅助说明统一使用原生 `popover="hint"`：

### 4.1 推荐 HTML 结构
```html
<button
  type="button"
  class="hint-trigger"
  style="anchor-name: --hint-wegstein"
  popovertarget="hint-wegstein"
  interestfor="hint-wegstein"
  aria-describedby="hint-wegstein"
  aria-label="查看韦格斯坦法显式要求"
>?</button>

<div
  id="hint-wegstein"
  popover="hint"
  class="hint-popover"
  data-anchored="true"
  data-placement="top"
  style="position-anchor: --hint-wegstein"
  role="tooltip"
>
  形式模式选中韦格斯坦法时，方程必须写为显式不动点形式 x = g(x)。
</div>
```

### 4.2 降级与交互保障（`frontend-dev` 封装 `<HintPopover />`）
1. **原生优先**：支持 `popover="hint"` 的 Chromium 浏览器自动获得独立于 `popover="auto"` 的轻提示栈（不关闭已打开的下拉菜单）。
2. **特性检测与点击/焦点降级**：
   - 运行时检测是否支持 `popover="hint"`（`HTMLElement.prototype.showPopover` 且设置 `popover="hint"` 后读取 `el.popover === 'hint'`）；若不支持，自动降级为 `popover="manual"` 或受控定位层（切换 `data-open="true"`）。
   - 同时绑定 `onMouseEnter` / `onMouseLeave`（延迟 `120ms` 防止滑过闪烁）、`onFocus` / `onBlur` 及移动端 `onClick` 切换，按 `Esc` 立即关闭。
   - 若浏览器不支持 `@supports (position-area: top center)`，由 JS 使用 `getBoundingClientRect()` 计算 `top/left` 并防止溢出视口左右边缘（保留 `12px` 安全距）。

---

## 5. 动效体系与 Choreography（`motion/react`）

全部动画仅驱动 **GPU 硬件加速属性**（`transform`、`opacity`、`clip-path`），严禁动画 `width`、`height`、`top`、`left` 或 `box-shadow`。统一遵循 `prefers-reduced-motion: reduce`。

### 5.1 统一 Spring 参数常量（建议放于 `frontend/src/lib/motion.ts`）

```ts
export const SPRING_SNAPPY = { type: 'spring', stiffness: 520, damping: 36, mass: 0.8 } as const;
export const SPRING_EDITORIAL = { type: 'spring', stiffness: 280, damping: 28, mass: 0.9 } as const;
export const SPRING_SHEET = { type: 'spring', stiffness: 420, damping: 38, mass: 0.85 } as const;
export const SPRING_MICRO = { type: 'spring', stiffness: 640, damping: 40, mass: 0.6 } as const;
```

### 5.2 五大核心动效编排（Choreography）

| 交互场景 | 动效机制 | 关键参数 |
| :--- | :--- | :--- |
| **1. 开场双声部文字揭晓** | 每个词包裹在 `overflow-hidden` 行罩中向上滑入（Masked Rise） | `initial={{ y: '110%', opacity: 0 }}` → `animate={{ y: '0%', opacity: 1 }}`，词间 `staggerChildren: 0.045`，`SPRING_EDITORIAL`；引言先出，主标题延迟 `120ms` 跟进 |
| **2. `Formal \| Natural` 胶囊切换** | 共享 `layoutId="mode-pill-indicator"` 白色纯色滑块 + 输入框内内容 `AnimatePresence mode="wait"` 轻度位移交叉淡入 | 滑块：`SPRING_SNAPPY`；输入框内部切换：`y: 6 -> 0, opacity: 0 -> 1`，`140ms` |
| **3. `/` 斜杠浮层与 `+` 菜单展开** | 以触发锚点为变换原点弹性展开；菜单高亮行使用 `layoutId="command-active-bg"` 跟随键盘 `↑`/`↓` 滑动 | `initial={{ opacity: 0, y: -6, scale: 0.96 }}` → `animate={{ opacity: 1, y: 0, scale: 1 }}`，`SPRING_MICRO` |
| **4. Matrix Panel 步进数字揭晓** | 外层调度器按 Settings `sleep`（`0 / 80 / 150 / 350ms`）逐行 push；每行进入时微距上浮，残差条以 `scaleX` 硬件缩放收敛 | 行：`initial={{ opacity: 0, y: 8 }}` → `animate={{ opacity: 1, y: 0 }}`，`SPRING_SNAPPY`；残差条：`scaleX: normalizedLogResidual`（`transformOrigin: 'left center'`） |
| **5. 最终根结果大字揭晓** | 收敛完成瞬间，根数值卡片展开并触发大字微弹入场，状态徽章纯色点亮 | `initial={{ opacity: 0, scale: 0.94, y: 10 }}` → `animate={{ opacity: 1, scale: 1, y: 0 }}`，`SPRING_EDITORIAL` |

---

## 6. 核心组件解剖（Component Anatomy）

### 6.1 顶部状态栏与包体加载进度条
- **高度**：`var(--topbar-height)`（`56px` / 演示模式 `76px`），纯白背景 + 底部分割线 `1px solid var(--border-subtle)`。
- **左侧**：侧边栏折叠按钮 + 极简项目字标（无多余装饰）。
- **右侧**：当前算法/模型状态胶囊（点击直达 Settings）+ **扫码分享图标按钮（QR Modal）** + **演示模式切换按钮（`Alt+P`）**（开启时反转为纯黑 `#0A0A0A` 胶囊配白字 `PRESENTING`）。
- **包体加载进度条**：固定贴合顶部栏底缘（`height: 3px`，纯克莱因蓝 `#0047FF`，通过 `scaleX(percent / 100)` 缩放），仅在懒加载 `mathlive` / `@cortex-js/compute-engine` 时显示，并在右侧以单行等宽微标提示当前阶段与百分比（如 `ENGINE 68%`），加载完成后立即淡出。

### 6.2 可折叠左侧边栏（Session & Settings）
- **尺寸**：桌面端 `272px`（`--bg-surface: #F4F4F5` 浅灰底色 + 右侧 `1px solid var(--border-subtle)`），移动端抽屉式，演示模式开启时**自动收起**。
- **顶部双 Tab 胶囊**：`Session` | `Settings`（复用 `layoutId` 滑块）。
- **Session 面板**：
  - 顶部纯黑全宽 `+ New Session` 胶囊按钮。
  - 历史列表：每项展示方程标题（单行截断）、极简模式点标（`F` / `N`）与求解状态圆点（绿/红/灰），悬停显露重命名与删除图标。
  - 底部固定状态条：等宽 `session_id` 短码 + 本会话求解次数。
- **Settings 面板**（严禁堆砌灰色长注释，详细解释用 `<HintPopover />`）：
  - **演示与显示**：演示模式开关、打开全屏二维码按钮、Matrix 步进节奏四段胶囊（`0ms` / `80ms` / `150ms` / `350ms`）。
  - **求解器默认参数**：算法三段胶囊（`Newton` / `Secant` / `Wegstein`）、扫描区间 `[a, b]` 与网格 `N` 等宽数字框、收敛容限 `ε`、`maxIter`、一步牛顿抛光开关。
  - **AI 与网关**：模型选择、Effort 三段胶囊（`low` / `medium` / `high`）、网关 URL 输入框 + 在线检测徽章（绿/红圆点）。
  - **诚实边界声明**：折叠手风琴（`<details>`），默认收起，答辩时一键展开。

### 6.3 双模式大圆角胶囊输入框 + `+` 菜单 + 纯黑 `↑` 按钮
（高度呼应 `temp/参考风格.png` 的视觉重心）
- **上方模式切换胶囊**：居中置于标题与输入框之间（或对话态固定于输入框上方），`.surface-capsule` 轨道内嵌 `Formal` | `Natural` 两个选项，激活项为纯白 `#FFFFFF` 圆角胶囊 + `#0A0A0A` 粗体字。
- **主胶囊外壳（`.pill-input-shell`）**：纯白 `#FFFFFF`、`border-radius: 9999px`（多行展开时平滑过渡至 `28px`）、`min-height: 58px`（演示模式 `84px`），左右内边距 `10px`。
  - **左侧圆形 `+` 按钮**（`38px × 38px`，`#F4F4F5` 表面）：点击展开功能菜单（自然模式：手写公式画板、上传图片、切换模型/Effort；形式模式：切换算法、快速填充经典方程、扫描区间设置）。
  - **中部输入区**：
    - `Formal` 模式：无缝内嵌 `<math-field>`，占位符 `输入方程，如 -x^3 + 2x^2 + 3 = 0 或键入 / 呼出指令`。
    - `Natural` 模式：自适应高度 `<textarea>` + 顶部可移除图片/手写缩略图胶囊（附带手写图且文本为空时，占位提示自动填充为 `请帮我求解以下手写方程`）。
  - **右侧操作组**：
    - 次级圆形图标按钮（`Formal`：虚拟数学键盘开关；`Natural`：快捷打开手写画板）。
    - **纯黑主发送按钮（`.btn-primary-solid`）**：`38px × 38px`（演示模式 `54px × 54px`）正圆纯黑 `#0A0A0A` 配纯白 `↑` 箭头，求解中切换为纯黑方块停止图标。
- **输入框下方快捷胶囊行**：仅在空状态展示 3–4 个轻量纯白描边胶囊（如 `-x^3 + 2x^2 + 3 = 0`、`sin(x) - 0.5x = 0`、`x = cos(x)`），点击一键填入，无冗长说明。

### 6.4 `/` 斜杠指令浮层
- **定位与外观**：锚定于胶囊输入框左上方（或左下方，视空间自动翻转），宽度 `300px`（演示模式 `420px`），纯白 `#FFFFFF`、`border-radius: 16px`、`1px solid var(--border-subtle)`、`--shadow-popover`。
- **列表项**：左侧等宽粗体命令名（`/mode`、`/solver`、`/llm model`、`/llm effort`、`/about`、`/help`、`/language`），右侧极简参数枚举提示或 `>` 箭头（二级展开时头部显示 `← /solver` 返回条）。
- **状态规范**：当前键盘高亮行铺 `#F4F4F5` 圆角底色；无效指令在菜单中保留可选中状态，触发后通过顶部轻量纯黑反色 Toast 提示“指令无效”，不污染对话流。

### 6.5 手写画板弹窗（Handwriting Canvas Modal）
- **模态框**：居中纯白大圆角卡片（`border-radius: 24px`），最大宽度 `720px`（演示模式 `960px`），背景纯白 `#FFFFFF` 铺极淡点阵参考网格（`radial` 禁止！用 `1px` SVG pattern 或极细正交 CSS 线条，或纯白无网线+底边基线），笔迹使用 `#0A0A0A` 顺滑压感墨迹（`perfect-freehand`）。
- **工具栏**：纯平单行——撤销、清空、笔粗两档（细 / 粗）+ 右侧纯黑 `附带至提问` 主按钮（自动校验导出 PNG ≤ 2MB）。

### 6.6 AI 强确认卡片（Human-in-the-Loop Confirmation Card）
- **视觉权重**：整条自然语言对话流中**对比度最高**的交互卡片——纯白表面 + `1.5px solid #0A0A0A` 强边界（清晰态）或顶部 `4px` 纯色语义色条（有额外变换时用琥珀 `#D97706`，禁止渐变）。
- **结构**：
  1. 头部微标：`CONFIRMATION REQUIRED` + 识别清晰度纯色徽章（`CLEAR` 翠绿 / `AMBIGUOUS` 琥珀）。
  2. 候选方程区：
     - 清晰态：超大号 LaTeX 渲染预览框（`#F4F4F5` 底色，点击可微调 LaTeX）。
     - 模糊态：单选候选卡片列表，选中项以 `2px solid #0047FF` + `#EFF4FF` 纯色底高亮。
  3. **额外处理声明条**（当 `transformation_note` 非空时必显）：`#FFFBEB` 纯色底 + `1px solid #D97706`，清晰列出 AI 对原题的改写（如隐式转 `x = g(x)`）及推荐求解器/区间。
  4. 底部动作栏：纯黑高对比主按钮 **`确认并开始求解`**（点击后调用 `/api/ai/confirm` 并触发浏览器 Kernel 求解）+ 次级描边按钮 `修改公式`。

### 6.7 Matrix Panel（等宽数值迭代矩阵面板）
- **容器**：纯白 `#FFFFFF`、`1px solid var(--border-subtle)`、`border-radius: 18px`，内部零多余装饰。
- **顶栏摘要**：左侧算法徽章（`NEWTON` / `SECANT` / `WEGSTEIN`）+ 当前步数计数（`ITER 07 / 100`）；右侧步进状态圆点（运行中克莱因蓝脉冲 / 收敛翠绿 / 发散信号红）。
- **数据表（严格 `.numeric-cell` 右对齐等宽）**：
  - 列结构：`k`（步数） | `x_k`（当前估计，固定小数位或科学计数） | `|f(x_k)|`（残差） | `|Δx|`（步长误差） | `CONVERGENCE`（纯色残差收敛条，宽度 `100px–140px`）；韦格斯坦法额外显示 `q` 列。
  - 当前最新步高亮 `#EFF4FF` 纯色底 + 左侧 `3px solid #0047FF` 指示条；收敛终步高亮 `#ECFDF5` + `3px solid #059669`。
- **结果卡片（紧随 Matrix Panel 下方）**：
  - 按多根列表逐张排列：大号粗体等宽根值 $x_i^*$、残差 $|f(x_i^*)|$、迭代总步数、是否启用二分兜底/牛顿抛光微标（详情挂 `<HintPopover />`）。

### 6.8 全屏扫码弹窗（Fullscreen QR Modal）
- 专为教室后排扫码优化：点击顶部扫码按钮或空状态入口弹出。
- **静区保障**：二维码放置在**纯白 `#FFFFFF` 无边干扰方块**内，四周保留至少 `32px` 纯白静区；标准模式 `260px × 260px`，**演示模式下放大至 `400px × 400px`**，码色纯黑 `#0A0A0A`（最高识别对比度）。
- **底部信息**：大号等宽可复制访问 URL + 一键复制按钮（复制后纯绿反馈 `COPIED`）。

---

## 7. 教室投影演示模式清单（Presentation Mode Verification）

当根元素设置 `data-presentation="true"`（快捷键 `Alt + P` 或 `?present=1`）时，系统自动生效以下规则：
1. **自动排版放大**：所有核心字号通过 `tokens.css` 自动放大 `1.4x–1.8x`（公式框 `36px`、Matrix 数值 `21px`、根结果 `52px–72px`）。
2. **投影防发虚加固**：边框加粗至 `2px`、弱墨色加深至 `#27272A`、全局字重自动抬升一档（`+100`）。
3. **舞台最大化**：左侧边栏自动收起，所有标注 `data-hide-in-presentation="true"` 的次要装饰元素隐藏，主工作区最大宽度由 `780px` 放宽至 `1120px`。
4. **全屏二维码就绪**：顶部保留超大号 `QR` 快捷按钮，一键面向后排展示 `400px` 纯黑高对比二维码。
