import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  NewtonMethodSolver,
  SecantMethodSolver,
  WegsteinMethodSolver,
} from '../algorithm.ts';
import {
  compileExplicitFixedPointLatex,
  compileImplicitLatex,
  normalizeImplicitLatex,
  parseExplicitFixedPointLatex,
  setComputeEngineLoaderForTesting,
  type ComputeEngineLike,
} from '../expression.ts';
import {
  deduplicateRoots,
  polishRoot,
  solveMultiRoot,
} from '../multiRoot.ts';
import type { IterationStep, RootSolution } from '../types.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ALGORITHM_PATH = path.resolve(__dirname, '../algorithm.ts');

describe('algorithm.ts 纯净性硬约束', () => {
  it('严禁包含任何 import 语句或外围 I/O、DOM、延时依赖', () => {
    const source = fs.readFileSync(ALGORITHM_PATH, 'utf8');
    assert.doesNotMatch(source, /^\s*import\s/m, 'algorithm.ts 不得包含任何 import 语句');
    assert.doesNotMatch(source, /\b(setTimeout|setInterval|fetch|window|document)\b/, 'algorithm.ts 不得包含延时、网络或 DOM 调用');
  });
});

describe('NewtonMethodSolver（牛顿法 / 切线法）', () => {
  const solver = new NewtonMethodSolver();

  it('使用解析导数高精度求解 -x^3 + 2x^2 + 3 = 0', () => {
    const f = (x: number) => -x * x * x + 2 * x * x + 3;
    const df = (x: number) => -3 * x * x + 4 * x;
    const recorded: IterationStep[] = [];

    const res = solver.solve(f, 2.5, df, {
      onStep: (s) => recorded.push(s),
    });

    assert.equal(res.status, 'CONVERGED');
    assert.ok(res.root !== null);
    assert.ok(Math.abs(f(res.root)) < 1e-8);
    assert.ok(Math.abs(res.root - 2.4855839979) < 1e-8);
    assert.equal(recorded.length, res.steps.length);
    assert.equal(res.steps[0].stepError, null);
  });

  it('解析导数缺省时自动退回中心差分 (d = 1e-7) 并收敛', () => {
    const f = (x: number) => Math.exp(x) - 3 * x;
    const res = solver.solve(f, 1.6, null);

    assert.equal(res.status, 'CONVERGED');
    assert.ok(res.root !== null);
    assert.ok(Math.abs(f(res.root)) < 1e-8);
    assert.ok(Math.abs(res.root - 1.5121345517) < 1e-8);
  });

  it('零导数保护：|f\'(x)| < 1e-12 触发 ZERO_DERIVATIVE', () => {
    const f = (x: number) => x * x + 1;
    const df = (x: number) => 2 * x;
    const res = solver.solve(f, 0, df);

    assert.equal(res.status, 'ZERO_DERIVATIVE');
    assert.equal(res.root, null);
  });

  it('双收敛判据防平坦区假收敛', () => {
    // 在 x=0 处 |f(0)| = 1e-9 < 1e-8，但真实根在 x=10，步长为 10，不得在 x=0 假收敛
    const f = (x: number) => 1e-10 * (x - 10);
    const df = () => 1e-10;
    const res = solver.solve(f, 0, df, { tolerance: 1e-8 });

    assert.equal(res.status, 'CONVERGED');
    assert.ok(res.root !== null);
    assert.ok(Math.abs(res.root - 10) < 1e-8);
    assert.ok(res.iterations >= 1);
  });

  it('发散熔断：遇到 NaN 或超出 1e12 立即标记 DIVERGED', () => {
    // 1. x_{k+1} = -2 x_k 指数级发散超过 1e12
    const fCbrt = (x: number) => Math.cbrt(x);
    const dfCbrt = (x: number) => 1 / (3 * Math.cbrt(x * x));
    const resDiv = solver.solve(fCbrt, 1.0, dfCbrt, { maxIter: 100 });
    assert.equal(resDiv.status, 'DIVERGED');
    assert.equal(resDiv.root, null);

    // 2. 步入定义域外产生 NaN
    const fSqrt = (x: number) => Math.sqrt(x);
    const resNan = solver.solve(fSqrt, 1.0, (x) => 0.5 / Math.sqrt(x));
    assert.equal(resNan.status, 'DIVERGED');
    assert.equal(resNan.root, null);

    // 3. 初值超出 1e12
    const resBound = solver.solve((x) => x - 1, 1e13);
    assert.equal(resBound.status, 'DIVERGED');
  });

  it('达到最大迭代次数触发 MAX_ITER', () => {
    const f = (x: number) => (x - 1) ** 4;
    const res = solver.solve(f, 10, null, { maxIter: 3 });
    assert.equal(res.status, 'MAX_ITER');
    assert.equal(res.root, null);
    assert.equal(res.iterations, 3);
  });
});

describe('SecantMethodSolver（割线法）', () => {
  const solver = new SecantMethodSolver();

  it('高精度求解 sin(x) - 0.5x = 0 的正实根', () => {
    const f = (x: number) => Math.sin(x) - 0.5 * x;
    const res = solver.solve(f, 1.5, 2.2);

    assert.equal(res.status, 'CONVERGED');
    assert.ok(res.root !== null);
    assert.ok(Math.abs(f(res.root)) < 1e-8);
    assert.ok(Math.abs(res.root - 1.895494267) < 1e-8);
  });

  it('除零保护：|f(x_k) - f(x_{k-1})| < 1e-12 触发 ZERO_DENOMINATOR', () => {
    const f = (x: number) => x * x - 1;
    const res = solver.solve(f, -2, 2);

    assert.equal(res.status, 'ZERO_DENOMINATOR');
    assert.equal(res.root, null);
  });

  it('非法输入返回 INVALID_INPUT', () => {
    const res = solver.solve((x) => x, Number.NaN, 1);
    assert.equal(res.status, 'INVALID_INPUT');
  });
});

describe('WegsteinMethodSolver（韦格斯坦法）', () => {
  const solver = new WegsteinMethodSolver();

  it('求解显式不动点 x = cos(x)，第 1 步直接迭代且残差定义为 g(x)-x', () => {
    const g = (x: number) => Math.cos(x);
    const res = solver.solve(g, 0.5);

    assert.equal(res.status, 'CONVERGED');
    assert.ok(res.root !== null);
    assert.ok(Math.abs(res.root - 0.7390851332151607) < 1e-8);
    assert.ok(res.residual !== null && res.residual < 1e-8);

    // 验证第 1 步为直接迭代 x_1 = g(x_0)
    assert.equal(res.steps[0].x, 0.5);
    assert.equal(res.steps[1].x, Math.cos(0.5));
    assert.equal(res.steps[1].q, 0);
    assert.ok(Math.abs(res.steps[0].fx - (Math.cos(0.5) - 0.5)) < 1e-15);
  });

  it('斜率 s ≈ 1 时加速因子 q 严格截断在 [qMin, qMax] = [-5, 0.5]', () => {
    // s = 0.999 -> s/(s-1) = -999，应截断为 -5
    const gNearOneBelow = (x: number) => 0.999 * x + 0.001;
    const res1 = solver.solve(gNearOneBelow, 0, { maxIter: 5 });
    const qValues1 = res1.steps.slice(2).map((s) => s.q!);
    assert.ok(qValues1.length > 0);
    for (const q of qValues1) {
      assert.ok(q >= -5 && q <= 0.5, `q=${q} 超出 [-5, 0.5]`);
      assert.equal(q, -5);
    }

    // s = 1.001 -> s/(s-1) = 1001，应截断为 0.5
    const gNearOneAbove = (x: number) => 1.001 * x - 0.001;
    const res2 = solver.solve(gNearOneAbove, 0, { maxIter: 5 });
    const qValues2 = res2.steps.slice(2).map((s) => s.q!);
    assert.ok(qValues2.length > 0);
    for (const q of qValues2) {
      assert.ok(q >= -5 && q <= 0.5, `q=${q} 超出 [-5, 0.5]`);
      assert.equal(q, 0.5);
    }
  });

  it('发散熔断：g(x) 急剧发散时标记 DIVERGED', () => {
    const res = solver.solve((x) => 1e14 * x + 1, 1);
    assert.equal(res.status, 'DIVERGED');
    assert.equal(res.root, null);
  });
});

describe('multiRoot.ts 两阶段多根粗扫、兜底、抛光与去重', () => {
  it('多根粗扫求解 -x^3 + 2x^2 + 3 = 0（牛顿法）', () => {
    const f = (x: number) => -x * x * x + 2 * x * x + 3;
    const res = solveMultiRoot({
      algorithm: 'newton',
      f,
      interval: [-10, 10],
      gridCount: 1000,
    });

    assert.equal(res.mode, 'multi');
    assert.equal(res.roots.length, 1);
    assert.ok(Math.abs(res.roots[0].root - 2.4855839979) < 1e-8);
    assert.ok(res.roots[0].residual < 1e-8);
  });

  it('多根粗扫求解 sin(x) - 0.5x = 0（割线法，找到全部 3 个实根并升序返回）', () => {
    const f = (x: number) => Math.sin(x) - 0.5 * x;
    const res = solveMultiRoot({
      algorithm: 'secant',
      f,
      interval: [-10, 10],
      gridCount: 1000,
    });

    assert.equal(res.roots.length, 3);
    const expected = [-1.895494267, 0, 1.895494267];
    for (let i = 0; i < expected.length; i += 1) {
      assert.ok(Math.abs(res.roots[i].root - expected[i]) < 1e-8);
    }
  });

  it('多根粗扫求解 e^x - 3x = 0（找到全部 2 个实根）', () => {
    const f = (x: number) => Math.exp(x) - 3 * x;
    const df = (x: number) => Math.exp(x) - 3;
    const res = solveMultiRoot({
      algorithm: 'newton',
      f,
      df,
      interval: [-5, 5],
      gridCount: 1000,
    });

    assert.equal(res.roots.length, 2);
    assert.ok(Math.abs(res.roots[0].root - 0.6190612867) < 1e-8);
    assert.ok(Math.abs(res.roots[1].root - 1.5121345517) < 1e-8);
  });

  it('多根粗扫求解韦格斯坦法显式不动点 x = cos(x)', () => {
    const res = solveMultiRoot({
      algorithm: 'wegstein',
      g: (x) => Math.cos(x),
      interval: [-5, 5],
      gridCount: 500,
    });

    assert.equal(res.roots.length, 1);
    assert.ok(Math.abs(res.roots[0].root - 0.7390851332151607) < 1e-8);
  });

  it('自动过滤奇点与非有限值，不误报极点为实根', () => {
    const f = (x: number) => 1 / x - 2;
    const res = solveMultiRoot({
      algorithm: 'newton',
      f,
      interval: [-5, 5],
      gridCount: 1000,
    });

    assert.ok(res.scanStats.skippedNonFinite >= 1);
    assert.equal(res.roots.length, 1);
    assert.ok(Math.abs(res.roots[0].root - 0.5) < 1e-8);
  });

  it('启发式捕捉不穿轴的偶重根（|f(x)| 局部极小点）', () => {
    const f = (x: number) => (x - 1.37) ** 2;
    const df = (x: number) => 2 * (x - 1.37);
    const res = solveMultiRoot({
      algorithm: 'newton',
      f,
      df,
      interval: [-5, 5],
      gridCount: 500,
    });

    assert.equal(res.roots.length, 1);
    assert.ok(Math.abs(res.roots[0].root - 1.37) < 1e-6);
    assert.ok(res.roots[0].residual < 1e-8);
  });

  it('局部迭代法发散时触发 Brent/二分兜底并标记 usedFallback: true', () => {
    // f(x) = cbrt(x - 0.5) 在根附近切线法必然发散 (x_{k+1} - r = -2(x_k - r))
    const f = (x: number) => Math.cbrt(x - 0.5);
    const res = solveMultiRoot({
      algorithm: 'newton',
      f,
      interval: [-2, 2],
      gridCount: 201, // 避开精确网格点 0.5，强制经过变号区间
      enableFallback: true,
    });

    assert.equal(res.roots.length, 1);
    assert.ok(Math.abs(res.roots[0].root - 0.5) < 1e-8);
    assert.equal(res.roots[0].usedFallback, true);
  });

  it('单步中心差分牛顿抛光：仅当残差确实下降时采纳', () => {
    const f = (x: number) => x * x - 2;
    const approx = 1.4142135;
    const resBefore = Math.abs(f(approx));
    const polished = polishRoot(f, approx, resBefore);

    assert.equal(polished.polished, true);
    assert.ok(polished.residual < resBefore);

    // 残差已为 0 时不做修改
    const exact = polishRoot(f, Math.SQRT2, 0);
    assert.equal(exact.polished, false);
  });

  it('去重逻辑：合并间距 < 1e-8 的重复根并保留残差更小者', () => {
    const makeSol = (root: number, residual: number): RootSolution => ({
      root,
      residual,
      iterations: 5,
      status: 'CONVERGED',
      algorithm: 'newton',
      candidateKind: 'sign_change',
      usedFallback: false,
      polished: false,
      steps: [],
    });

    const deduped = deduplicateRoots(
      [makeSol(2.0, 1e-9), makeSol(1.0 + 3e-9, 5e-10), makeSol(1.0, 2e-12)],
      1e-8
    );

    assert.equal(deduped.length, 2);
    assert.equal(deduped[0].root, 1.0);
    assert.equal(deduped[0].residual, 2e-12);
    assert.equal(deduped[1].root, 2.0);
  });

  it('支持显式单初值 x0（及割线法可选 x1）单根模式', () => {
    const f = (x: number) => Math.sin(x) - 0.5 * x;
    const res = solveMultiRoot({
      algorithm: 'secant',
      f,
      x0: 1.5,
      x1: 2.0,
    });

    assert.equal(res.mode, 'single');
    assert.equal(res.roots.length, 1);
    assert.ok(Math.abs(res.roots[0].root - 1.895494267) < 1e-8);
  });
});

describe('expression.ts LaTeX 规范化与韦格斯坦严格显式校验', () => {
  it('normalizeImplicitLatex 支持 f(x)=0、y=f(x)、lhs=rhs 与裸表达式', () => {
    const r1 = normalizeImplicitLatex('y = -x^3 + 2x^2 + 3');
    assert.equal(r1.ok, true);
    if (r1.ok) assert.equal(r1.normalizedLatex, '-x^3 + 2x^2 + 3');

    const r2 = normalizeImplicitLatex('f(x) = \\sin(x) - 0.5x');
    assert.equal(r2.ok, true);
    if (r2.ok) assert.equal(r2.normalizedLatex, '\\sin(x) - 0.5x');

    const r3 = normalizeImplicitLatex('e^x = 3x');
    assert.equal(r3.ok, true);
    if (r3.ok) assert.equal(r3.normalizedLatex, '\\left(e^x\\right) - \\left(3x\\right)');

    const r4 = normalizeImplicitLatex('-x^3 + 2x^2 + 3 = 0');
    assert.equal(r4.ok, true);
    if (r4.ok) assert.equal(r4.normalizedLatex, '-x^3 + 2x^2 + 3');

    const r5 = normalizeImplicitLatex('\\sin(x) - 0.5x');
    assert.equal(r5.ok, true);
    if (r5.ok) assert.equal(r5.normalizedLatex, '\\sin(x) - 0.5x');

    const rEmpty = normalizeImplicitLatex('   ');
    assert.equal(rEmpty.ok, false);
    if (!rEmpty.ok) assert.equal(rEmpty.errorCode, 'EMPTY_EXPRESSION');
  });

  it('parseExplicitFixedPointLatex 严格校验 x = g(x) 形式', () => {
    const ok = parseExplicitFixedPointLatex('x = \\cos(x)');
    assert.equal(ok.ok, true);
    if (ok.ok) {
      assert.equal(ok.rhsLatex, '\\cos(x)');
      assert.equal(ok.normalizedLatex, 'x = \\cos(x)');
    }

    const rejectedCases = [
      'y = \\cos(x)',
      '\\cos(x) = x',
      'x^2 - 2 = 0',
      '2x = \\cos(x)',
      '\\cos(x)',
      'f(x) = \\cos(x)',
    ];

    for (const latex of rejectedCases) {
      const res = parseExplicitFixedPointLatex(latex);
      assert.equal(res.ok, false, `应当拒绝非显式形式: ${latex}`);
      if (!res.ok) {
        assert.equal(res.errorCode, 'REQUIRES_EXPLICIT_FIXED_POINT');
      }
    }
  });

  it('compileImplicitLatex 与 compileExplicitFixedPointLatex 懒加载与编译闭环', async () => {
    const progressEvents: Array<[number, string]> = [];
    const mockEngine: ComputeEngineLike = {
      parse(latex: string) {
        if (latex === '-x^3 + 2x^2 + 3') {
          return {
            json: ['Add', ['Negate', ['Power', 'x', 3]], ['Multiply', 2, ['Power', 'x', 2]], 3],
            isValid: true,
            compile: () => (vars?: Record<string, number>) => {
              const x = vars?.x ?? 0;
              return -x * x * x + 2 * x * x + 3;
            },
          };
        }
        if (latex === '\\cos(x)') {
          return {
            json: ['Cos', 'x'],
            isValid: true,
            compile: () => ({
              run: (vars?: Record<string, number>) => Math.cos(vars?.x ?? 0),
            }),
          };
        }
        return { isValid: false };
      },
      box(expr: unknown) {
        // 模拟符号求导 D(-x^3 + 2x^2 + 3, x) = -3x^2 + 4x
        if (Array.isArray(expr) && expr[0] === 'D') {
          return {
            evaluate: () => ({
              json: ['Add', ['Multiply', -3, ['Power', 'x', 2]], ['Multiply', 4, 'x']],
              isValid: true,
              compile: () => (vars?: Record<string, number>) => {
                const x = vars?.x ?? 0;
                return -3 * x * x + 4 * x;
              },
            }),
          };
        }
        return { isValid: false };
      },
    };

    setComputeEngineLoaderForTesting(async (onProgress) => {
      onProgress?.(20, 'loading');
      onProgress?.(100, 'ready');
      return mockEngine;
    });

    try {
      const implicitRes = await compileImplicitLatex('y = -x^3 + 2x^2 + 3', (p, s) =>
        progressEvents.push([p, s])
      );
      assert.equal(implicitRes.ok, true);
      assert.ok(progressEvents.length >= 2);
      if (implicitRes.ok) {
        assert.equal(implicitRes.hasSymbolicDerivative, true);
        assert.ok(implicitRes.df !== null);
        assert.equal(implicitRes.f(2), 3);
        assert.equal(implicitRes.df(2), -4);
      }

      const explicitOk = await compileExplicitFixedPointLatex('x = \\cos(x)');
      assert.equal(explicitOk.ok, true);
      if (explicitOk.ok) {
        assert.equal(explicitOk.g(0), 1);
        assert.equal(explicitOk.f(0), 1);
      }

      const explicitFail = await compileExplicitFixedPointLatex('x^2 - 2 = 0');
      assert.equal(explicitFail.ok, false);
      if (!explicitFail.ok) {
        assert.equal(explicitFail.errorCode, 'REQUIRES_EXPLICIT_FIXED_POINT');
      }
    } finally {
      setComputeEngineLoaderForTesting(null);
    }
  });
});
