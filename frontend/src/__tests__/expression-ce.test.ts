import { describe, expect, it } from 'vitest';
import {
  compileExplicitFixedPointLatex,
  compileImplicitLatex,
} from '../kernel/expression.ts';
import { solveMultiRoot } from '../kernel/multiRoot.ts';

describe('expression.ts with real @cortex-js/compute-engine', () => {
  it('compiles y = -x^3 + 2x^2 + 3 and solves with Newton method', async () => {
    const progressEvents: number[] = [];
    const compiled = await compileImplicitLatex('y = -x^3 + 2x^2 + 3', (pct) => {
      progressEvents.push(pct);
    });

    expect(compiled.ok).toBe(true);
    if (!compiled.ok) return;
    expect(progressEvents.length).toBeGreaterThan(0);

    const res = solveMultiRoot({
      algorithm: 'newton',
      f: compiled.f,
      df: compiled.df,
      interval: [-5, 5],
      gridCount: 500,
    });

    expect(res.roots.length).toBe(1);
    expect(Math.abs(res.roots[0].root - 2.4855839979)).toBeLessThan(1e-7);
    expect(res.roots[0].residual).toBeLessThan(1e-8);
  });

  it('compiles \\sin(x) - 0.5x = 0 and discovers all 3 real roots in [-5, 5]', async () => {
    const compiled = await compileImplicitLatex('\\sin(x) - 0.5x = 0');
    expect(compiled.ok).toBe(true);
    if (!compiled.ok) return;

    const res = solveMultiRoot({
      algorithm: 'secant',
      f: compiled.f,
      interval: [-5, 5],
      gridCount: 500,
    });

    expect(res.roots.length).toBe(3);
    expect(Math.abs(res.roots[0].root - -1.895494267)).toBeLessThan(1e-7);
    expect(Math.abs(res.roots[1].root)).toBeLessThan(1e-7);
    expect(Math.abs(res.roots[2].root - 1.895494267)).toBeLessThan(1e-7);
  });

  it('compiles explicit x = \\cos(x) and solves with Wegstein method', async () => {
    const compiled = await compileExplicitFixedPointLatex('x = \\cos(x)');
    expect(compiled.ok).toBe(true);
    if (!compiled.ok) return;

    const res = solveMultiRoot({
      algorithm: 'wegstein',
      g: compiled.g,
      f: compiled.f,
      interval: [-2, 2],
      gridCount: 200,
    });

    expect(res.roots.length).toBe(1);
    expect(Math.abs(res.roots[0].root - 0.7390851332)).toBeLessThan(1e-7);
  });

  it('rejects implicit equation in Wegstein strict explicit mode', async () => {
    const compiled = await compileExplicitFixedPointLatex('-x^3 + 2x^2 + 3 = 0');
    expect(compiled.ok).toBe(false);
    if (compiled.ok) return;
    expect(compiled.errorCode).toBe('REQUIRES_EXPLICIT_FIXED_POINT');
  });
});
