import {
  NewtonMethodSolver,
  SecantMethodSolver,
  WegsteinMethodSolver,
} from './algorithm.ts';
import type {
  IterationStep,
  MultiRootInput,
  MultiRootResult,
  RootCandidate,
  RootSolution,
  SingleSolveResult,
  SolverConfig,
} from './types.ts';

const DEFAULT_INTERVAL: [number, number] = [-10, 10];
const DEFAULT_GRID_COUNT = 1000;
const DEFAULT_TOLERANCE = 1e-8;
const DEFAULT_DIFF_STEP = 1e-7;
const DEFAULT_ZERO_THRESHOLD = 1e-12;
const DEFAULT_DEDUPE_TOLERANCE = 1e-8;
const EXACT_ZERO_TOLERANCE = 1e-14;

function safeEval(fn: (x: number) => number, x: number): number {
  try {
    return fn(x);
  } catch {
    return Number.NaN;
  }
}

/**
 * Brent / 二分混合兜底求根器（严格保持在变号区间 [a, b] 内收敛）
 */
export function brentFallbackSolve(
  f: (x: number) => number,
  aInit: number,
  bInit: number,
  tolerance = DEFAULT_TOLERANCE,
  maxIter = 100
): { converged: boolean; root: number | null; residual: number | null; iterations: number; steps: IterationStep[] } {
  const steps: IterationStep[] = [];
  let a = aInit;
  let b = bInit;
  let fa = safeEval(f, a);
  let fb = safeEval(f, b);

  if (!Number.isFinite(fa) || !Number.isFinite(fb)) {
    return { converged: false, root: null, residual: null, iterations: 0, steps };
  }

  if (Math.abs(fa) === 0) {
    steps.push({ k: 0, x: a, fx: fa, residual: 0, stepError: null });
    return { converged: true, root: a, residual: 0, iterations: 0, steps };
  }
  if (Math.abs(fb) === 0) {
    steps.push({ k: 0, x: b, fx: fb, residual: 0, stepError: null });
    return { converged: true, root: b, residual: 0, iterations: 0, steps };
  }

  if ((fa > 0 && fb > 0) || (fa < 0 && fb < 0)) {
    return { converged: false, root: null, residual: null, iterations: 0, steps };
  }

  if (Math.abs(fa) < Math.abs(fb)) {
    [a, b] = [b, a];
    [fa, fb] = [fb, fa];
  }

  let c = a;
  let fc = fa;
  let d = b - a;
  let e = d;
  let mflag = true;
  let prevB = b;

  steps.push({ k: 0, x: b, fx: fb, residual: Math.abs(fb), stepError: null });

  for (let iter = 1; iter <= maxIter; iter += 1) {
    if (Math.abs(fb) === 0) {
      return { converged: true, root: b, residual: 0, iterations: iter - 1, steps };
    }

    let s: number;
    if (fa !== fc && fb !== fc) {
      // 逆二次插值
      s =
        (a * fb * fc) / ((fa - fb) * (fa - fc)) +
        (b * fa * fc) / ((fb - fa) * (fb - fc)) +
        (c * fa * fb) / ((fc - fa) * (fc - fb));
    } else {
      // 割线步
      s = b - (fb * (b - a)) / (fb - fa);
    }

    const cond1 = (s < (3 * a + b) / 4 && s < b) || (s > (3 * a + b) / 4 && s > b);
    const cond2 = mflag && Math.abs(s - b) >= Math.abs(b - c) / 2;
    const cond3 = !mflag && Math.abs(s - b) >= Math.abs(c - d) / 2;
    const cond4 = mflag && Math.abs(b - c) < tolerance;
    const cond5 = !mflag && Math.abs(c - d) < tolerance;

    if (!Number.isFinite(s) || cond1 || cond2 || cond3 || cond4 || cond5) {
      // 退回二分法
      s = 0.5 * (a + b);
      mflag = true;
    } else {
      mflag = false;
    }

    const fs = safeEval(f, s);
    if (!Number.isFinite(fs)) {
      return { converged: false, root: null, residual: Math.abs(fb), iterations: iter, steps };
    }

    d = c;
    c = b;
    fc = fb;

    if ((fa > 0 && fs < 0) || (fa < 0 && fs > 0)) {
      b = s;
      fb = fs;
    } else {
      a = s;
      fa = fs;
    }

    if (Math.abs(fa) < Math.abs(fb)) {
      [a, b] = [b, a];
      [fa, fb] = [fb, fa];
    }

    const stepError = Math.abs(b - prevB);
    const residual = Math.abs(fb);
    steps.push({ k: iter, x: b, fx: fb, residual, stepError });
    prevB = b;

    if ((Math.abs(b - a) < tolerance || stepError < tolerance) && residual < tolerance) {
      return { converged: true, root: b, residual, iterations: iter, steps };
    }
    if (residual === 0) {
      return { converged: true, root: b, residual: 0, iterations: iter, steps };
    }
  }

  // 检查循环结束时残差是否已满足容限
  if (Math.abs(fb) < tolerance && Math.abs(b - a) < tolerance) {
    return { converged: true, root: b, residual: Math.abs(fb), iterations: maxIter, steps };
  }

  return { converged: false, root: null, residual: Math.abs(fb), iterations: maxIter, steps };
}

/**
 * 可选 1 步中心差分牛顿抛光（仅当残差确实下降时采纳）
 */
export function polishRoot(
  f: (x: number) => number,
  root: number,
  currentResidual: number,
  diffStep = DEFAULT_DIFF_STEP,
  zeroThreshold = DEFAULT_ZERO_THRESHOLD
): { root: number; residual: number; polished: boolean } {
  if (!Number.isFinite(root) || !Number.isFinite(currentResidual) || currentResidual === 0) {
    return { root, residual: currentResidual, polished: false };
  }

  const fx = safeEval(f, root);
  if (!Number.isFinite(fx)) {
    return { root, residual: currentResidual, polished: false };
  }

  const fPlus = safeEval(f, root + diffStep);
  const fMinus = safeEval(f, root - diffStep);
  if (!Number.isFinite(fPlus) || !Number.isFinite(fMinus)) {
    return { root, residual: currentResidual, polished: false };
  }

  const deriv = (fPlus - fMinus) / (2 * diffStep);
  if (!Number.isFinite(deriv) || Math.abs(deriv) < zeroThreshold) {
    return { root, residual: currentResidual, polished: false };
  }

  const nextRoot = root - fx / deriv;
  if (!Number.isFinite(nextRoot)) {
    return { root, residual: currentResidual, polished: false };
  }

  const nextFx = safeEval(f, nextRoot);
  const nextResidual = Math.abs(nextFx);
  if (Number.isFinite(nextResidual) && nextResidual < currentResidual) {
    return { root: nextRoot, residual: nextResidual, polished: true };
  }

  return { root, residual: currentResidual, polished: false };
}

/**
 * 按间距 < dedupeTolerance 合并去重（保留残差更小者），并按根值升序返回
 */
export function deduplicateRoots(
  solutions: RootSolution[],
  dedupeTolerance = DEFAULT_DEDUPE_TOLERANCE
): RootSolution[] {
  if (solutions.length <= 1) {
    return [...solutions];
  }

  const sorted = [...solutions].sort((a, b) => a.root - b.root);
  const merged: RootSolution[] = [];

  for (const sol of sorted) {
    const last = merged[merged.length - 1];
    if (!last || Math.abs(sol.root - last.root) >= dedupeTolerance) {
      merged.push(sol);
    } else {
      // 距离小于阈值：保留残差更小者；残差相同时优先非兜底、更少迭代步
      const betterResidual = sol.residual < last.residual;
      const sameResidualPrefer =
        sol.residual === last.residual &&
        ((!sol.usedFallback && last.usedFallback) ||
          (sol.usedFallback === last.usedFallback && sol.iterations < last.iterations));
      if (betterResidual || sameResidualPrefer) {
        merged[merged.length - 1] = sol;
      }
    }
  }

  return merged;
}

function runPrimarySolver(
  algorithm: MultiRootInput['algorithm'],
  f: (x: number) => number,
  df: ((x: number) => number) | null | undefined,
  g: ((x: number) => number) | undefined,
  x0: number,
  x1: number | undefined,
  solverConfig?: SolverConfig
): SingleSolveResult {
  if (algorithm === 'newton') {
    const solver = new NewtonMethodSolver();
    return solver.solve(f, x0, df, solverConfig);
  }
  if (algorithm === 'secant') {
    const solver = new SecantMethodSolver();
    const secondPoint =
      typeof x1 === 'number' && Number.isFinite(x1) && x1 !== x0
        ? x1
        : x0 + (Math.abs(x0) > 1 ? 1e-4 * Math.abs(x0) : 1e-4);
    return solver.solve(f, x0, secondPoint, solverConfig);
  }
  const solver = new WegsteinMethodSolver();
  return solver.solve(g!, x0, solverConfig);
}

/**
 * 两阶段多根粗扫与精算调度（同时支持显式单初值 x0 单根模式）
 */
export function solveMultiRoot(input: MultiRootInput): MultiRootResult {
  const {
    algorithm,
    df = null,
    enablePolish = true,
    enableFallback = true,
    dedupeTolerance = DEFAULT_DEDUPE_TOLERANCE,
    solverConfig,
  } = input;

  const rawInterval = input.interval ?? DEFAULT_INTERVAL;
  const a = Math.min(rawInterval[0], rawInterval[1]);
  const b = Math.max(rawInterval[0], rawInterval[1]);
  const interval: [number, number] = [a, b];

  const gridCount =
    typeof input.gridCount === 'number' && Number.isFinite(input.gridCount) && input.gridCount >= 1
      ? Math.floor(input.gridCount)
      : DEFAULT_GRID_COUNT;

  const tolerance = solverConfig?.tolerance ?? DEFAULT_TOLERANCE;
  const diffStep = solverConfig?.diffStep ?? DEFAULT_DIFF_STEP;
  const zeroThreshold = solverConfig?.zeroThreshold ?? DEFAULT_ZERO_THRESHOLD;

  const g = input.g;
  const f = input.f ?? (algorithm === 'wegstein' && g ? (x: number) => g(x) - x : undefined);

  if (!f || (algorithm === 'wegstein' && !g)) {
    return {
      mode: typeof input.x0 === 'number' && Number.isFinite(input.x0) ? 'single' : 'multi',
      algorithm,
      interval,
      gridCount,
      roots: [],
      attempts: [],
      scanStats: {
        sampleCount: 0,
        validSamples: 0,
        skippedNonFinite: 0,
        candidateCount: 0,
      },
      message:
        algorithm === 'wegstein'
          ? '韦格斯坦法需要显式不动点函数 g(x)。'
          : '缺少目标方程函数 f(x)。',
    };
  }

  // 模式 A：显式单初值模式
  if (typeof input.x0 === 'number' && Number.isFinite(input.x0)) {
    const x1 = typeof input.x1 === 'number' && Number.isFinite(input.x1) ? input.x1 : undefined;
    const attempt = runPrimarySolver(algorithm, f, df, g, input.x0, x1, solverConfig);
    const roots: RootSolution[] = [];

    if (attempt.status === 'CONVERGED' && attempt.root !== null && attempt.residual !== null) {
      let root = attempt.root;
      let residual = attempt.residual;
      let polished = false;
      if (enablePolish) {
        const polishRes = polishRoot(f, root, residual, diffStep, zeroThreshold);
        root = polishRes.root;
        residual = polishRes.residual;
        polished = polishRes.polished;
      }
      roots.push({
        root,
        residual,
        iterations: attempt.iterations,
        status: attempt.status,
        algorithm,
        candidateKind: 'manual',
        usedFallback: false,
        polished,
        steps: attempt.steps,
      });
    }

    return {
      mode: 'single',
      algorithm,
      interval,
      gridCount,
      roots,
      attempts: [attempt],
      scanStats: {
        sampleCount: 1,
        validSamples: 1,
        skippedNonFinite: 0,
        candidateCount: 1,
      },
      message: attempt.message,
    };
  }

  // 模式 B：两阶段多根粗扫 + 局部精算
  const sampleCount = gridCount + 1;
  const xs = new Array<number>(sampleCount);
  const ys = new Array<number>(sampleCount);
  const h = (b - a) / gridCount;

  let validSamples = 0;
  let skippedNonFinite = 0;

  for (let i = 0; i < sampleCount; i += 1) {
    const x = i === gridCount ? b : a + i * h;
    const y = safeEval(f, x);
    xs[i] = x;
    ys[i] = y;
    if (Number.isFinite(y)) {
      validSamples += 1;
    } else {
      skippedNonFinite += 1;
    }
  }

  const candidates: RootCandidate[] = [];

  for (let i = 0; i < sampleCount; i += 1) {
    const yi = ys[i];
    if (!Number.isFinite(yi)) {
      continue;
    }

    // 1. 精确零点
    if (Math.abs(yi) <= EXACT_ZERO_TOLERANCE) {
      candidates.push({ kind: 'exact', x0: xs[i] });
      continue;
    }

    // 2. 相邻两点变号区间
    if (i < sampleCount - 1) {
      const yNext = ys[i + 1];
      if (Number.isFinite(yNext) && ((yi < 0 && yNext > 0) || (yi > 0 && yNext < 0))) {
        const mid = 0.5 * (xs[i] + xs[i + 1]);
        candidates.push({
          kind: 'sign_change',
          x0: algorithm === 'secant' ? xs[i] : mid,
          x1: xs[i + 1],
          bracket: [xs[i], xs[i + 1]],
        });
      }
    }

    // 3. |f(x)| 局部极小点（偶重根启发式候选，仅在两侧未变号时收集）
    if (i > 0 && i < sampleCount - 1) {
      const yPrev = ys[i - 1];
      const yNext = ys[i + 1];
      if (Number.isFinite(yPrev) && Number.isFinite(yNext)) {
        const sameSignLeft = (yPrev > 0 && yi > 0) || (yPrev < 0 && yi < 0);
        const sameSignRight = (yNext > 0 && yi > 0) || (yNext < 0 && yi < 0);
        if (sameSignLeft && sameSignRight) {
          const absPrev = Math.abs(yPrev);
          const absCurr = Math.abs(yi);
          const absNext = Math.abs(yNext);
          if (absCurr <= absPrev && absCurr <= absNext && (absCurr < absPrev || absCurr < absNext)) {
            candidates.push({
              kind: 'local_min',
              x0: xs[i],
              x1: xs[i + 1],
            });
          }
        }
      }
    }
  }

  const attempts: SingleSolveResult[] = [];
  const rawSolutions: RootSolution[] = [];
  const boundaryMargin = Math.max(1e-6, dedupeTolerance * 10);

  for (const cand of candidates) {
    const attempt = runPrimarySolver(algorithm, f, df, g, cand.x0, cand.x1, solverConfig);
    attempts.push(attempt);

    const inInterval =
      attempt.root !== null &&
      attempt.root >= a - boundaryMargin &&
      attempt.root <= b + boundaryMargin;

    if (attempt.status === 'CONVERGED' && attempt.root !== null && attempt.residual !== null && inInterval) {
      let root = attempt.root;
      let residual = attempt.residual;
      let polished = false;
      if (enablePolish) {
        const polishRes = polishRoot(f, root, residual, diffStep, zeroThreshold);
        root = polishRes.root;
        residual = polishRes.residual;
        polished = polishRes.polished;
      }
      rawSolutions.push({
        root,
        residual,
        iterations: attempt.iterations,
        status: attempt.status,
        algorithm,
        candidateKind: cand.kind,
        usedFallback: false,
        polished,
        steps: attempt.steps,
        bracket: cand.bracket,
      });
      continue;
    }

    // 若局部法发散/失败/跳出区间，且存在变号区间，则启用 Brent/二分兜底
    if (enableFallback && cand.bracket) {
      const fb = brentFallbackSolve(
        f,
        cand.bracket[0],
        cand.bracket[1],
        tolerance,
        solverConfig?.maxIter ?? 100
      );
      if (fb.converged && fb.root !== null && fb.residual !== null) {
        let root = fb.root;
        let residual = fb.residual;
        let polished = false;
        if (enablePolish) {
          const polishRes = polishRoot(f, root, residual, diffStep, zeroThreshold);
          root = polishRes.root;
          residual = polishRes.residual;
          polished = polishRes.polished;
        }
        rawSolutions.push({
          root,
          residual,
          iterations: fb.iterations,
          status: 'CONVERGED',
          algorithm,
          candidateKind: cand.kind,
          usedFallback: true,
          polished,
          steps: fb.steps,
          bracket: cand.bracket,
          message: '局部迭代法未收敛，已通过 Brent/二分法兜底收敛。',
        });
      }
    }
  }

  const roots = deduplicateRoots(rawSolutions, dedupeTolerance);

  return {
    mode: 'multi',
    algorithm,
    interval,
    gridCount,
    roots,
    attempts,
    scanStats: {
      sampleCount,
      validSamples,
      skippedNonFinite,
      candidateCount: candidates.length,
    },
    message: roots.length === 0 ? `在区间 [${a}, ${b}] 内未找到满足容限的实根。` : undefined,
  };
}
