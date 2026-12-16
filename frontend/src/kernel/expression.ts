import type {
  ExplicitFixedPointCompileResult,
  ImplicitCompileResult,
  ProgressCallback,
} from './types.ts';

/**
 * 兼容 @cortex-js/compute-engine 各版本的最小运行时接口
 */
export interface BoxedExpressionLike {
  json?: unknown;
  isValid?: boolean;
  latex?: string;
  compile?: () =>
    | ((vars?: Record<string, number>) => unknown)
    | {
        run?: (vars?: Record<string, number>) => unknown;
        evaluate?: (vars?: Record<string, number>) => unknown;
      }
    | undefined;
  subs?: (vars: Record<string, number>) => BoxedExpressionLike;
  N?: () => BoxedExpressionLike;
  evaluate?: () => BoxedExpressionLike;
  valueOf?: () => unknown;
}

export interface ComputeEngineLike {
  parse(latex: string): BoxedExpressionLike;
  box?: (expr: unknown) => BoxedExpressionLike;
}

type ComputeEngineLoader = (onProgress?: ProgressCallback) => Promise<ComputeEngineLike>;

let cachedEnginePromise: Promise<ComputeEngineLike> | null = null;
let customEngineLoader: ComputeEngineLoader | null = null;

/**
 * 仅供测试注入或重置 ComputeEngine 加载器
 */
export function setComputeEngineLoaderForTesting(loader: ComputeEngineLoader | null): void {
  customEngineLoader = loader;
  cachedEnginePromise = null;
}

/**
 * 懒加载 @cortex-js/compute-engine，并通过 onProgress 上报加载阶段
 */
export async function loadComputeEngine(
  onProgress?: ProgressCallback
): Promise<ComputeEngineLike> {
  if (cachedEnginePromise) {
    onProgress?.(100, '计算引擎已就绪');
    return cachedEnginePromise;
  }

  const loader: ComputeEngineLoader =
    customEngineLoader ??
    (async (progress) => {
      progress?.(15, '正在加载符号计算引擎...');
      const mod = (await import('@cortex-js/compute-engine')) as unknown as {
        ComputeEngine?: new () => ComputeEngineLike;
        default?: { ComputeEngine?: new () => ComputeEngineLike };
      };
      progress?.(70, '正在初始化 Compute Engine...');
      const Ctor = mod.ComputeEngine ?? mod.default?.ComputeEngine;
      if (!Ctor) {
        throw new Error('无法从 @cortex-js/compute-engine 找到 ComputeEngine 构造函数。');
      }
      const instance = new Ctor();
      progress?.(100, '计算引擎就绪');
      return instance;
    });

  cachedEnginePromise = loader(onProgress).catch((err) => {
    cachedEnginePromise = null;
    throw err;
  });

  return cachedEnginePromise;
}

/**
 * 清理 LaTeX 外围定界符与无语义排版指令
 */
export function cleanLatex(raw: string): string {
  let s = raw.trim();

  // 去除外层 $...$ / $$...$$ / \(...\) / \[...\]
  if (s.startsWith('$$') && s.endsWith('$$') && s.length >= 4) {
    s = s.slice(2, -2).trim();
  } else if (s.startsWith('$') && s.endsWith('$') && s.length >= 2) {
    s = s.slice(1, -1).trim();
  } else if (s.startsWith('\\[') && s.endsWith('\\]') && s.length >= 4) {
    s = s.slice(2, -2).trim();
  } else if (s.startsWith('\\(') && s.endsWith('\\)') && s.length >= 4) {
    s = s.slice(2, -2).trim();
  }

  // 去除常见样式修饰与 MathLive 占位符
  s = s
    .replace(/\\displaystyle\b/g, '')
    .replace(/\\textstyle\b/g, '')
    .replace(/\\placeholder\{[^}]*\}/g, '')
    .replace(/\\,/g, ' ')
    .replace(/\\;/g, ' ')
    .replace(/\\!/g, '')
    .replace(/[;。，]+$/g, '')
    .trim();

  return s;
}

/**
 * 按顶层 `=` 分割方程（忽略花括号内部及 <=, >=, !=）
 */
export function splitTopLevelEquation(latex: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';

  for (let i = 0; i < latex.length; i += 1) {
    const ch = latex[i];
    if (ch === '{') {
      depth += 1;
      current += ch;
      continue;
    }
    if (ch === '}') {
      depth = Math.max(0, depth - 1);
      current += ch;
      continue;
    }
    if (ch === '=' && depth === 0) {
      const prev = i > 0 ? latex[i - 1] : '';
      const next = i + 1 < latex.length ? latex[i + 1] : '';
      if (prev !== '<' && prev !== '>' && prev !== '!' && prev !== '=' && next !== '=') {
        parts.push(current.trim());
        current = '';
        continue;
      }
    }
    current += ch;
  }

  parts.push(current.trim());
  return parts;
}

function isDependentVarTarget(side: string): boolean {
  const compact = side
    .replace(/\\left/g, '')
    .replace(/\\right/g, '')
    .replace(/\s+/g, '');
  return compact === 'y' || compact === 'f(x)' || compact === 'g(x)';
}

function isZeroLiteral(side: string): boolean {
  const compact = side.replace(/\s+/g, '');
  return compact === '0' || compact === '0.0';
}

function isStrictVariableX(side: string): boolean {
  const compact = side
    .replace(/\\mathrm\{([^}]*)\}/g, '$1')
    .replace(/\\mathit\{([^}]*)\}/g, '$1')
    .replace(/\s+/g, '');
  return compact === 'x';
}

/**
 * 规范化隐式方程 LaTeX：
 * - `f(x) = 0` / `0 = f(x)` -> `f(x)`
 * - `y = f(x)` / `f(x) = y` -> `f(x)`
 * - `lhs = rhs` -> `(${lhs}) - (${rhs})`
 * - 裸表达式 -> 原样返回
 */
export function normalizeImplicitLatex(
  rawLatex: string
): { ok: true; normalizedLatex: string } | { ok: false; errorCode: 'EMPTY_EXPRESSION' | 'PARSE_ERROR'; message: string } {
  const cleaned = cleanLatex(rawLatex);
  if (!cleaned) {
    return {
      ok: false,
      errorCode: 'EMPTY_EXPRESSION',
      message: '请输入待求解的方程或表达式。',
    };
  }

  const parts = splitTopLevelEquation(cleaned);
  if (parts.length > 2) {
    return {
      ok: false,
      errorCode: 'PARSE_ERROR',
      message: '检测到多个等号，请输入单个方程（例如 f(x) = 0 或 lhs = rhs）。',
    };
  }

  if (parts.length === 1) {
    return { ok: true, normalizedLatex: parts[0] };
  }

  const [lhs, rhs] = parts;
  if (!lhs || !rhs) {
    return {
      ok: false,
      errorCode: 'PARSE_ERROR',
      message: '等号两侧表达式不完整，请补全方程。',
    };
  }

  if (isDependentVarTarget(lhs) && !isDependentVarTarget(rhs)) {
    return { ok: true, normalizedLatex: rhs };
  }
  if (isDependentVarTarget(rhs) && !isDependentVarTarget(lhs)) {
    return { ok: true, normalizedLatex: lhs };
  }
  if (isZeroLiteral(rhs)) {
    return { ok: true, normalizedLatex: lhs };
  }
  if (isZeroLiteral(lhs)) {
    return { ok: true, normalizedLatex: rhs };
  }

  return {
    ok: true,
    normalizedLatex: `\\left(${lhs}\\right) - \\left(${rhs}\\right)`,
  };
}

/**
 * 严格校验韦格斯坦法显式不动点形式 `x = g(x)`（左侧必须严格为单变量 `x`）
 */
export function parseExplicitFixedPointLatex(
  rawLatex: string
):
  | { ok: true; rhsLatex: string; normalizedLatex: string }
  | {
      ok: false;
      errorCode: 'EMPTY_EXPRESSION' | 'REQUIRES_EXPLICIT_FIXED_POINT';
      message: string;
    } {
  const cleaned = cleanLatex(rawLatex);
  if (!cleaned) {
    return {
      ok: false,
      errorCode: 'EMPTY_EXPRESSION',
      message: '请输入显式不动点方程 x = g(x)。',
    };
  }

  const parts = splitTopLevelEquation(cleaned);
  if (parts.length !== 2) {
    return {
      ok: false,
      errorCode: 'REQUIRES_EXPLICIT_FIXED_POINT',
      message:
        '韦格斯坦法需要显式不动点形式 x = g(x)（左侧必须仅为 x）。请手动改写为 x = g(x)，或切换至自然语言模式由 AI 辅助改写并确认。',
    };
  }

  const [lhs, rhs] = parts;
  if (!isStrictVariableX(lhs) || !rhs) {
    return {
      ok: false,
      errorCode: 'REQUIRES_EXPLICIT_FIXED_POINT',
      message:
        '韦格斯坦法需要显式不动点形式 x = g(x)（左侧必须仅为 x）。请手动改写为 x = g(x)，或切换至自然语言模式由 AI 辅助改写并确认。',
    };
  }

  return {
    ok: true,
    rhsLatex: rhs,
    normalizedLatex: `x = ${rhs}`,
  };
}

function toRealNumber(val: unknown): number {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : Number.NaN;
  }
  if (val && typeof val === 'object') {
    const obj = val as { re?: unknown; im?: unknown; valueOf?: () => unknown };
    if (typeof obj.re === 'number') {
      const im = typeof obj.im === 'number' ? obj.im : 0;
      return Math.abs(im) <= 1e-12 && Number.isFinite(obj.re) ? obj.re : Number.NaN;
    }
    if (typeof obj.valueOf === 'function') {
      const primitive = obj.valueOf();
      if (typeof primitive === 'number') {
        return Number.isFinite(primitive) ? primitive : Number.NaN;
      }
    }
  }
  const coerced = Number(val);
  return Number.isFinite(coerced) ? coerced : Number.NaN;
}

function jsonContainsHead(json: unknown, heads: Set<string>): boolean {
  if (Array.isArray(json)) {
    if (typeof json[0] === 'string' && heads.has(json[0])) {
      return true;
    }
    return json.some((item) => jsonContainsHead(item, heads));
  }
  if (json && typeof json === 'object') {
    return Object.values(json as Record<string, unknown>).some((v) => jsonContainsHead(v, heads));
  }
  return false;
}

function compileBoxedExpression(expr: BoxedExpressionLike): ((x: number) => number) | null {
  if (!expr || expr.isValid === false) {
    return null;
  }
  if (expr.json !== undefined && jsonContainsHead(expr.json, new Set(['Error']))) {
    return null;
  }

  // 1. 优先使用 ComputeEngine 原生 JS 编译
  if (typeof expr.compile === 'function') {
    try {
      const compiled = expr.compile();
      if (typeof compiled === 'function') {
        return (x: number) => {
          try {
            return toRealNumber(compiled({ x }));
          } catch {
            return Number.NaN;
          }
        };
      }
      if (compiled && typeof compiled.run === 'function') {
        const runFn = compiled.run.bind(compiled);
        return (x: number) => {
          try {
            return toRealNumber(runFn({ x }));
          } catch {
            return Number.NaN;
          }
        };
      }
      if (compiled && typeof compiled.evaluate === 'function') {
        const evalFn = compiled.evaluate.bind(compiled);
        return (x: number) => {
          try {
            return toRealNumber(evalFn({ x }));
          } catch {
            return Number.NaN;
          }
        };
      }
    } catch {
      // 回退到 subs + N() 求值
    }
  }

  // 2. 回退路径：subs({ x }).N().valueOf()
  if (typeof expr.subs === 'function') {
    return (x: number) => {
      try {
        const subbed = expr.subs!({ x });
        const numeric = typeof subbed.N === 'function' ? subbed.N() : subbed;
        return toRealNumber(typeof numeric.valueOf === 'function' ? numeric.valueOf() : numeric);
      } catch {
        return Number.NaN;
      }
    };
  }

  return null;
}

function tryBuildSymbolicDerivative(
  ce: ComputeEngineLike,
  expr: BoxedExpressionLike
): ((x: number) => number) | null {
  if (typeof ce.box !== 'function') {
    return null;
  }
  try {
    const rawDeriv = ce.box(['D', expr.json ?? expr, 'x']);
    const evaluated = typeof rawDeriv.evaluate === 'function' ? rawDeriv.evaluate() : rawDeriv;
    if (!evaluated || evaluated.isValid === false) {
      return null;
    }
    if (
      evaluated.json !== undefined &&
      jsonContainsHead(evaluated.json, new Set(['Error', 'D', 'Derivative']))
    ) {
      return null;
    }
    return compileBoxedExpression(evaluated);
  } catch {
    return null;
  }
}

/**
 * 编译隐式方程 LaTeX（支持 f(x)=0、y=f(x)、lhs=rhs 与裸表达式）
 */
export async function compileImplicitLatex(
  latex: string,
  onProgress?: ProgressCallback
): Promise<ImplicitCompileResult> {
  const norm = normalizeImplicitLatex(latex);
  if (!norm.ok) {
    return norm;
  }

  let ce: ComputeEngineLike;
  try {
    ce = await loadComputeEngine(onProgress);
  } catch (err) {
    return {
      ok: false,
      errorCode: 'ENGINE_LOAD_ERROR',
      message: err instanceof Error ? err.message : '计算引擎加载失败。',
    };
  }

  try {
    const expr = ce.parse(norm.normalizedLatex);
    const f = compileBoxedExpression(expr);
    if (!f) {
      return {
        ok: false,
        errorCode: 'COMPILE_ERROR',
        message: '表达式无法编译为可执行数值函数，请检查 LaTeX 语法。',
      };
    }

    const df = tryBuildSymbolicDerivative(ce, expr);

    return {
      ok: true,
      form: 'implicit',
      originalLatex: latex,
      normalizedLatex: norm.normalizedLatex,
      f,
      df,
      hasSymbolicDerivative: df !== null,
    };
  } catch (err) {
    return {
      ok: false,
      errorCode: 'PARSE_ERROR',
      message: err instanceof Error ? err.message : 'LaTeX 解析失败。',
    };
  }
}

/**
 * 韦格斯坦法严格显式编译：仅允许 `x = g(x)`（左侧严格为单变量 `x`）
 */
export async function compileExplicitFixedPointLatex(
  latex: string,
  onProgress?: ProgressCallback
): Promise<ExplicitFixedPointCompileResult> {
  const parsed = parseExplicitFixedPointLatex(latex);
  if (!parsed.ok) {
    return parsed;
  }

  let ce: ComputeEngineLike;
  try {
    ce = await loadComputeEngine(onProgress);
  } catch (err) {
    return {
      ok: false,
      errorCode: 'ENGINE_LOAD_ERROR',
      message: err instanceof Error ? err.message : '计算引擎加载失败。',
    };
  }

  try {
    const rhsExpr = ce.parse(parsed.rhsLatex);
    const g = compileBoxedExpression(rhsExpr);
    if (!g) {
      return {
        ok: false,
        errorCode: 'COMPILE_ERROR',
        message: '等式右侧 g(x) 无法编译为可执行数值函数，请检查 LaTeX 语法。',
      };
    }

    return {
      ok: true,
      form: 'explicit_fixed_point',
      originalLatex: latex,
      normalizedLatex: parsed.normalizedLatex,
      rhsLatex: parsed.rhsLatex,
      g,
      f: (x: number) => g(x) - x,
    };
  } catch (err) {
    return {
      ok: false,
      errorCode: 'PARSE_ERROR',
      message: err instanceof Error ? err.message : 'LaTeX 解析失败。',
    };
  }
}
