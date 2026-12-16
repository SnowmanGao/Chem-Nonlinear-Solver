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
  fx: number; // 隐式方程为 f(x_k)；韦格斯坦法为 g(x_k) - x_k
  residual: number; // |fx|
  stepError: number | null; // |x_k - x_{k-1}|，第 0 步为 null
  derivative?: number; // 牛顿法 f'(x_k)
  gx?: number; // 韦格斯坦法 g(x_k)
  q?: number; // 韦格斯坦法截断后的加速因子 q
}

export interface SolverConfig {
  tolerance?: number; // 默认 1e-8（双判据：步长 < tol 且 残差 < tol）
  maxIter?: number; // 默认 100
  divergenceBound?: number; // 默认 1e12
  zeroThreshold?: number; // 默认 1e-12（零导数 / 除零阈值）
  diffStep?: number; // 默认 1e-7（牛顿法中心差分步长）
  qMin?: number; // 默认 -5（韦格斯坦法截断下界）
  qMax?: number; // 默认 0.5（韦格斯坦法截断上界）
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

interface ResolvedSolverConfig {
  tolerance: number;
  maxIter: number;
  divergenceBound: number;
  zeroThreshold: number;
  diffStep: number;
  qMin: number;
  qMax: number;
  onStep?: (step: IterationStep) => void;
}

function resolveConfig(config?: SolverConfig): ResolvedSolverConfig {
  const tolerance =
    typeof config?.tolerance === 'number' && Number.isFinite(config.tolerance) && config.tolerance > 0
      ? config.tolerance
      : 1e-8;
  const maxIter =
    typeof config?.maxIter === 'number' && Number.isFinite(config.maxIter) && config.maxIter >= 1
      ? Math.floor(config.maxIter)
      : 100;
  const divergenceBound =
    typeof config?.divergenceBound === 'number' &&
    Number.isFinite(config.divergenceBound) &&
    config.divergenceBound > 0
      ? config.divergenceBound
      : 1e12;
  const zeroThreshold =
    typeof config?.zeroThreshold === 'number' &&
    Number.isFinite(config.zeroThreshold) &&
    config.zeroThreshold > 0
      ? config.zeroThreshold
      : 1e-12;
  const diffStep =
    typeof config?.diffStep === 'number' && Number.isFinite(config.diffStep) && config.diffStep > 0
      ? config.diffStep
      : 1e-7;
  const rawQMin =
    typeof config?.qMin === 'number' && Number.isFinite(config.qMin) ? config.qMin : -5;
  const rawQMax =
    typeof config?.qMax === 'number' && Number.isFinite(config.qMax) ? config.qMax : 0.5;
  const qMin = Math.min(rawQMin, rawQMax);
  const qMax = Math.max(rawQMin, rawQMax);

  return {
    tolerance,
    maxIter,
    divergenceBound,
    zeroThreshold,
    diffStep,
    qMin,
    qMax,
    onStep: config?.onStep,
  };
}

function isFiniteWithinBound(value: number, bound: number): boolean {
  return Number.isFinite(value) && Math.abs(value) <= bound;
}

function safeEval(fn: (x: number) => number, x: number): number {
  try {
    return fn(x);
  } catch {
    return Number.NaN;
  }
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function evaluateDerivative(
  f: (x: number) => number,
  df: ((x: number) => number) | null | undefined,
  x: number,
  diffStep: number
): number {
  if (typeof df === 'function') {
    const analytical = safeEval(df, x);
    if (Number.isFinite(analytical)) {
      return analytical;
    }
  }
  const fPlus = safeEval(f, x + diffStep);
  const fMinus = safeEval(f, x - diffStep);
  if (!Number.isFinite(fPlus) || !Number.isFinite(fMinus)) {
    return Number.NaN;
  }
  return (fPlus - fMinus) / (2 * diffStep);
}

/**
 * 切线法（牛顿法 / Newton's Method）
 * 支持解析导数回调，不可用时自动退回中心差分 (d = 1e-7)。
 */
export class NewtonMethodSolver {
  public solve(
    f: (x: number) => number,
    x0: number,
    df?: ((x: number) => number) | null,
    config?: SolverConfig
  ): SingleSolveResult {
    const cfg = resolveConfig(config);
    const steps: IterationStep[] = [];

    if (typeof f !== 'function' || !Number.isFinite(x0)) {
      return {
        algorithm: 'newton',
        status: 'INVALID_INPUT',
        root: null,
        residual: null,
        iterations: 0,
        steps,
        message: '牛顿法输入无效：函数或初值 x0 非有限数。',
      };
    }

    if (Math.abs(x0) > cfg.divergenceBound) {
      return {
        algorithm: 'newton',
        status: 'DIVERGED',
        root: null,
        residual: null,
        iterations: 0,
        steps,
        message: `初值 |x0| 超出发散阈值 ${cfg.divergenceBound}。`,
      };
    }

    let x = x0;
    let fx = safeEval(f, x);
    if (!Number.isFinite(fx)) {
      return {
        algorithm: 'newton',
        status: 'DIVERGED',
        root: null,
        residual: null,
        iterations: 0,
        steps,
        message: '初值处函数值非有限（NaN 或 Infinity）。',
      };
    }

    let d = evaluateDerivative(f, df, x, cfg.diffStep);
    const step0: IterationStep = {
      k: 0,
      x,
      fx,
      residual: Math.abs(fx),
      stepError: null,
      derivative: Number.isFinite(d) ? d : undefined,
    };
    steps.push(step0);
    cfg.onStep?.(step0);

    if (Math.abs(fx) === 0) {
      return {
        algorithm: 'newton',
        status: 'CONVERGED',
        root: x,
        residual: 0,
        iterations: 0,
        steps,
      };
    }

    for (let iter = 1; iter <= cfg.maxIter; iter += 1) {
      if (!Number.isFinite(d)) {
        return {
          algorithm: 'newton',
          status: 'DIVERGED',
          root: null,
          residual: Math.abs(fx),
          iterations: iter - 1,
          steps,
          message: `第 ${iter} 步导数值非有限，迭代中止。`,
        };
      }

      if (Math.abs(d) < cfg.zeroThreshold) {
        return {
          algorithm: 'newton',
          status: 'ZERO_DERIVATIVE',
          root: null,
          residual: Math.abs(fx),
          iterations: iter - 1,
          steps,
          message: `第 ${iter} 步触发零导数保护（|f'(x)| < ${cfg.zeroThreshold}）。`,
        };
      }

      const xNext = x - fx / d;
      if (!isFiniteWithinBound(xNext, cfg.divergenceBound)) {
        return {
          algorithm: 'newton',
          status: 'DIVERGED',
          root: null,
          residual: Math.abs(fx),
          iterations: iter,
          steps,
          message: `第 ${iter} 步迭代值发散或超出边界 ${cfg.divergenceBound}。`,
        };
      }

      const fNext = safeEval(f, xNext);
      if (!Number.isFinite(fNext)) {
        return {
          algorithm: 'newton',
          status: 'DIVERGED',
          root: null,
          residual: null,
          iterations: iter,
          steps,
          message: `第 ${iter} 步函数值非有限（NaN 或 Infinity）。`,
        };
      }

      const stepError = Math.abs(xNext - x);
      const residual = Math.abs(fNext);
      const dNext = evaluateDerivative(f, df, xNext, cfg.diffStep);

      const step: IterationStep = {
        k: iter,
        x: xNext,
        fx: fNext,
        residual,
        stepError,
        derivative: Number.isFinite(dNext) ? dNext : undefined,
      };
      steps.push(step);
      cfg.onStep?.(step);

      if ((stepError < cfg.tolerance && residual < cfg.tolerance) || residual === 0) {
        return {
          algorithm: 'newton',
          status: 'CONVERGED',
          root: xNext,
          residual,
          iterations: iter,
          steps,
        };
      }

      x = xNext;
      fx = fNext;
      d = dNext;
    }

    return {
      algorithm: 'newton',
      status: 'MAX_ITER',
      root: null,
      residual: Math.abs(fx),
      iterations: cfg.maxIter,
      steps,
      message: `达到最大迭代次数 ${cfg.maxIter} 仍未满足双收敛判据。`,
    };
  }
}

/**
 * 割线法（Secant Method）
 */
export class SecantMethodSolver {
  public solve(
    f: (x: number) => number,
    x0: number,
    x1: number,
    config?: SolverConfig
  ): SingleSolveResult {
    const cfg = resolveConfig(config);
    const steps: IterationStep[] = [];

    if (typeof f !== 'function' || !Number.isFinite(x0) || !Number.isFinite(x1)) {
      return {
        algorithm: 'secant',
        status: 'INVALID_INPUT',
        root: null,
        residual: null,
        iterations: 0,
        steps,
        message: '割线法输入无效：函数或初值 x0/x1 非有限数。',
      };
    }

    if (Math.abs(x0) > cfg.divergenceBound || Math.abs(x1) > cfg.divergenceBound) {
      return {
        algorithm: 'secant',
        status: 'DIVERGED',
        root: null,
        residual: null,
        iterations: 0,
        steps,
        message: `初值超出边界 ${cfg.divergenceBound}。`,
      };
    }

    const f0 = safeEval(f, x0);
    if (!Number.isFinite(f0)) {
      return {
        algorithm: 'secant',
        status: 'DIVERGED',
        root: null,
        residual: null,
        iterations: 0,
        steps,
        message: '初值 x0 处函数值非有限。',
      };
    }

    const step0: IterationStep = {
      k: 0,
      x: x0,
      fx: f0,
      residual: Math.abs(f0),
      stepError: null,
    };
    steps.push(step0);
    cfg.onStep?.(step0);

    if (Math.abs(f0) === 0) {
      return {
        algorithm: 'secant',
        status: 'CONVERGED',
        root: x0,
        residual: 0,
        iterations: 0,
        steps,
      };
    }

    const f1 = safeEval(f, x1);
    if (!Number.isFinite(f1)) {
      return {
        algorithm: 'secant',
        status: 'DIVERGED',
        root: null,
        residual: null,
        iterations: 1,
        steps,
        message: '初值 x1 处函数值非有限。',
      };
    }

    const stepError1 = Math.abs(x1 - x0);
    const residual1 = Math.abs(f1);
    const step1: IterationStep = {
      k: 1,
      x: x1,
      fx: f1,
      residual: residual1,
      stepError: stepError1,
    };
    steps.push(step1);
    cfg.onStep?.(step1);

    if ((stepError1 < cfg.tolerance && residual1 < cfg.tolerance) || residual1 === 0) {
      return {
        algorithm: 'secant',
        status: 'CONVERGED',
        root: x1,
        residual: residual1,
        iterations: 1,
        steps,
      };
    }

    let xPrev = x0;
    let fPrev = f0;
    let xCurr = x1;
    let fCurr = f1;

    for (let iter = 2; iter <= cfg.maxIter; iter += 1) {
      const denom = fCurr - fPrev;
      if (!Number.isFinite(denom)) {
        return {
          algorithm: 'secant',
          status: 'DIVERGED',
          root: null,
          residual: Math.abs(fCurr),
          iterations: iter - 1,
          steps,
          message: `第 ${iter} 步割线分母非有限，迭代中止。`,
        };
      }

      if (Math.abs(denom) < cfg.zeroThreshold) {
        return {
          algorithm: 'secant',
          status: 'ZERO_DENOMINATOR',
          root: null,
          residual: Math.abs(fCurr),
          iterations: iter - 1,
          steps,
          message: `第 ${iter} 步触发除零保护（|f(x_k) - f(x_{k-1})| < ${cfg.zeroThreshold}）。`,
        };
      }

      const xNext = xCurr - (fCurr * (xCurr - xPrev)) / denom;
      if (!isFiniteWithinBound(xNext, cfg.divergenceBound)) {
        return {
          algorithm: 'secant',
          status: 'DIVERGED',
          root: null,
          residual: Math.abs(fCurr),
          iterations: iter,
          steps,
          message: `第 ${iter} 步迭代值发散或超出边界 ${cfg.divergenceBound}。`,
        };
      }

      const fNext = safeEval(f, xNext);
      if (!Number.isFinite(fNext)) {
        return {
          algorithm: 'secant',
          status: 'DIVERGED',
          root: null,
          residual: null,
          iterations: iter,
          steps,
          message: `第 ${iter} 步函数值非有限（NaN 或 Infinity）。`,
        };
      }

      const stepError = Math.abs(xNext - xCurr);
      const residual = Math.abs(fNext);
      const step: IterationStep = {
        k: iter,
        x: xNext,
        fx: fNext,
        residual,
        stepError,
      };
      steps.push(step);
      cfg.onStep?.(step);

      if ((stepError < cfg.tolerance && residual < cfg.tolerance) || residual === 0) {
        return {
          algorithm: 'secant',
          status: 'CONVERGED',
          root: xNext,
          residual,
          iterations: iter,
          steps,
        };
      }

      xPrev = xCurr;
      fPrev = fCurr;
      xCurr = xNext;
      fCurr = fNext;
    }

    return {
      algorithm: 'secant',
      status: 'MAX_ITER',
      root: null,
      residual: Math.abs(fCurr),
      iterations: cfg.maxIter,
      steps,
      message: `达到最大迭代次数 ${cfg.maxIter} 仍未满足双收敛判据。`,
    };
  }
}

/**
 * 韦格斯坦法（Wegstein Method）
 * 面向显式不动点方程 x = g(x)，残差定义为 fx = g(x_k) - x_k。
 */
export class WegsteinMethodSolver {
  public solve(
    g: (x: number) => number,
    x0: number,
    config?: SolverConfig
  ): SingleSolveResult {
    const cfg = resolveConfig(config);
    const steps: IterationStep[] = [];

    if (typeof g !== 'function' || !Number.isFinite(x0)) {
      return {
        algorithm: 'wegstein',
        status: 'INVALID_INPUT',
        root: null,
        residual: null,
        iterations: 0,
        steps,
        message: '韦格斯坦法输入无效：迭代函数 g(x) 或初值 x0 非有限数。',
      };
    }

    if (Math.abs(x0) > cfg.divergenceBound) {
      return {
        algorithm: 'wegstein',
        status: 'DIVERGED',
        root: null,
        residual: null,
        iterations: 0,
        steps,
        message: `初值 |x0| 超出发散阈值 ${cfg.divergenceBound}。`,
      };
    }

    const g0 = safeEval(g, x0);
    if (!Number.isFinite(g0)) {
      return {
        algorithm: 'wegstein',
        status: 'DIVERGED',
        root: null,
        residual: null,
        iterations: 0,
        steps,
        message: '初值处 g(x0) 非有限。',
      };
    }

    const f0 = g0 - x0;
    const step0: IterationStep = {
      k: 0,
      x: x0,
      fx: f0,
      residual: Math.abs(f0),
      stepError: null,
      gx: g0,
    };
    steps.push(step0);
    cfg.onStep?.(step0);

    if (Math.abs(f0) === 0) {
      return {
        algorithm: 'wegstein',
        status: 'CONVERGED',
        root: x0,
        residual: 0,
        iterations: 0,
        steps,
      };
    }

    // 第 1 步：直接迭代 x_1 = g(x_0)
    const x1 = g0;
    if (!isFiniteWithinBound(x1, cfg.divergenceBound)) {
      return {
        algorithm: 'wegstein',
        status: 'DIVERGED',
        root: null,
        residual: Math.abs(f0),
        iterations: 1,
        steps,
        message: `第 1 步直接迭代值超出边界 ${cfg.divergenceBound}。`,
      };
    }

    const g1 = safeEval(g, x1);
    if (!Number.isFinite(g1)) {
      return {
        algorithm: 'wegstein',
        status: 'DIVERGED',
        root: null,
        residual: null,
        iterations: 1,
        steps,
        message: '第 1 步 g(x1) 非有限。',
      };
    }

    const f1 = g1 - x1;
    const stepError1 = Math.abs(x1 - x0);
    const residual1 = Math.abs(f1);
    const step1: IterationStep = {
      k: 1,
      x: x1,
      fx: f1,
      residual: residual1,
      stepError: stepError1,
      gx: g1,
      q: 0,
    };
    steps.push(step1);
    cfg.onStep?.(step1);

    if ((stepError1 < cfg.tolerance && residual1 < cfg.tolerance) || residual1 === 0) {
      return {
        algorithm: 'wegstein',
        status: 'CONVERGED',
        root: x1,
        residual: residual1,
        iterations: 1,
        steps,
      };
    }

    let xPrev = x0;
    let gPrev = g0;
    let xCurr = x1;
    let gCurr = g1;

    for (let iter = 2; iter <= cfg.maxIter; iter += 1) {
      const dx = xCurr - xPrev;
      let q: number;

      if (Math.abs(dx) < cfg.zeroThreshold) {
        q = clamp(0, cfg.qMin, cfg.qMax);
      } else {
        const s = (gCurr - gPrev) / dx;
        if (!Number.isFinite(s)) {
          q = clamp(0, cfg.qMin, cfg.qMax);
        } else if (Math.abs(s - 1) < cfg.zeroThreshold) {
          // s ≈ 1 时 s/(s-1) 趋向无穷，采用截断保护
          q = s >= 1 ? cfg.qMax : cfg.qMin;
        } else {
          const rawQ = s / (s - 1);
          q = Number.isFinite(rawQ) ? clamp(rawQ, cfg.qMin, cfg.qMax) : clamp(0, cfg.qMin, cfg.qMax);
        }
      }

      const xNext = q * xCurr + (1 - q) * gCurr;
      if (!isFiniteWithinBound(xNext, cfg.divergenceBound)) {
        return {
          algorithm: 'wegstein',
          status: 'DIVERGED',
          root: null,
          residual: Math.abs(gCurr - xCurr),
          iterations: iter,
          steps,
          message: `第 ${iter} 步迭代值发散或超出边界 ${cfg.divergenceBound}。`,
        };
      }

      const gNext = safeEval(g, xNext);
      if (!Number.isFinite(gNext)) {
        return {
          algorithm: 'wegstein',
          status: 'DIVERGED',
          root: null,
          residual: null,
          iterations: iter,
          steps,
          message: `第 ${iter} 步 g(x_k) 非有限（NaN 或 Infinity）。`,
        };
      }

      const fNext = gNext - xNext;
      const stepError = Math.abs(xNext - xCurr);
      const residual = Math.abs(fNext);
      const step: IterationStep = {
        k: iter,
        x: xNext,
        fx: fNext,
        residual,
        stepError,
        gx: gNext,
        q,
      };
      steps.push(step);
      cfg.onStep?.(step);

      if ((stepError < cfg.tolerance && residual < cfg.tolerance) || residual === 0) {
        return {
          algorithm: 'wegstein',
          status: 'CONVERGED',
          root: xNext,
          residual,
          iterations: iter,
          steps,
        };
      }

      xPrev = xCurr;
      gPrev = gCurr;
      xCurr = xNext;
      gCurr = gNext;
    }

    return {
      algorithm: 'wegstein',
      status: 'MAX_ITER',
      root: null,
      residual: Math.abs(gCurr - xCurr),
      iterations: cfg.maxIter,
      steps,
      message: `达到最大迭代次数 ${cfg.maxIter} 仍未满足双收敛判据。`,
    };
  }
}
