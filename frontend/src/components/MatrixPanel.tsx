import React, { useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { motion } from 'motion/react';
import { FastForward, RotateCcw } from 'lucide-react';
import type { IterationStep, MultiRootResult, SolveStatus } from '../kernel/types.ts';
import { SPRING_EDITORIAL, SPRING_SNAPPY } from '../lib/motion.ts';
import type { SleepPace } from '../lib/types.ts';
import { HintPopover } from './HintPopover.tsx';
import { LatexDisplay } from './LatexDisplay.tsx';

interface MatrixPanelProps {
  result: MultiRootResult;
  sleepMs: SleepPace;
  replayNonce?: number;
  onPlaybackComplete?: () => void;
}

function formatX(value: number): string {
  if (!Number.isFinite(value)) return String(value);
  if (value !== 0 && (Math.abs(value) >= 1e7 || Math.abs(value) < 1e-5)) {
    return value.toExponential(6);
  }
  return value.toFixed(8);
}

function formatSci(value: number | null): string {
  if (value === null) return '—';
  if (!Number.isFinite(value)) return String(value);
  if (value === 0) return '0.00e+0';
  return value.toExponential(2);
}

function formatRootDisplay(value: number): string {
  if (!Number.isFinite(value)) return String(value);
  if (Math.abs(value) < 1e-13) return '0';
  const fixed = value.toFixed(10).replace(/\.?0+$/, '');
  return fixed === '-0' ? '0' : fixed;
}

function computeConvergenceScale(residual: number, initialResidual: number): number {
  if (!Number.isFinite(residual)) return 1;
  if (residual <= 1e-15) return 0.03;
  const maxLog = Math.log10(Math.max(initialResidual, 1e-8) + 1e-15);
  const minLog = -12;
  const curLog = Math.log10(residual + 1e-15);
  if (maxLog <= minLog) return 0.08;
  const ratio = (curLog - minLog) / (maxLog - minLog);
  return Math.max(0.03, Math.min(1, ratio));
}

const STATUS_BADGE_STYLE: Record<SolveStatus, { bg: string; fg: string; label: string }> = {
  CONVERGED: {
    bg: 'var(--accent-success-tint)',
    fg: 'var(--accent-success)',
    label: 'CONVERGED',
  },
  DIVERGED: {
    bg: 'var(--accent-danger-tint)',
    fg: 'var(--accent-danger)',
    label: 'DIVERGED',
  },
  MAX_ITER: {
    bg: 'var(--accent-warn-tint)',
    fg: 'var(--accent-warn)',
    label: 'MAX_ITER',
  },
  ZERO_DERIVATIVE: {
    bg: 'var(--accent-danger-tint)',
    fg: 'var(--accent-danger)',
    label: 'ZERO_DERIVATIVE',
  },
  ZERO_DENOMINATOR: {
    bg: 'var(--accent-danger-tint)',
    fg: 'var(--accent-danger)',
    label: 'ZERO_DENOMINATOR',
  },
  INVALID_INPUT: {
    bg: 'var(--accent-danger-tint)',
    fg: 'var(--accent-danger)',
    label: 'INVALID_INPUT',
  },
};

const CONFETTI_COLORS = ['#03A9F4', '#10B981', '#111111', '#F59E0B', '#EF4444', '#3B82F6'];

function fireSolveConfetti(): void {
  if (typeof window === 'undefined') return;
  try {
    confetti({
      particleCount: 70,
      angle: 60,
      spread: 62,
      origin: { x: 0.05, y: 0.78 },
      colors: CONFETTI_COLORS,
      zIndex: 90,
      disableForReducedMotion: true,
    });
    confetti({
      particleCount: 70,
      angle: 120,
      spread: 62,
      origin: { x: 0.95, y: 0.78 },
      colors: CONFETTI_COLORS,
      zIndex: 90,
      disableForReducedMotion: true,
    });
  } catch {
    // Ignore in headless/test environments without canvas 2d context
  }
}

export const MatrixPanel: React.FC<MatrixPanelProps> = ({
  result,
  sleepMs,
  replayNonce = 0,
  onPlaybackComplete,
}) => {
  const [selectedRootIndex, setSelectedRootIndex] = useState(0);
  const [localReplay, setLocalReplay] = useState(0);
  const celebratedRef = useRef<{ result: MultiRootResult; replayKey: string } | null>(null);
  const completedScrollRef = useRef<{ result: MultiRootResult; replayKey: string } | null>(null);

  useEffect(() => {
    setSelectedRootIndex(0);
  }, [result]);

  const activeTrace = useMemo(() => {
    if (result.roots.length > 0) {
      const idx = Math.min(selectedRootIndex, result.roots.length - 1);
      const rootSol = result.roots[idx];
      return {
        steps: rootSol.steps,
        status: rootSol.status,
        usedFallback: rootSol.usedFallback,
        message: rootSol.message,
      };
    }
    const firstAttempt = result.attempts[0];
    if (firstAttempt) {
      return {
        steps: firstAttempt.steps,
        status: firstAttempt.status,
        usedFallback: false,
        message: firstAttempt.message ?? result.message,
      };
    }
    return {
      steps: [] as IterationStep[],
      status: 'DIVERGED' as SolveStatus,
      usedFallback: false,
      message: result.message,
    };
  }, [result, selectedRootIndex]);

  const totalSteps = activeTrace.steps.length;
  const [visibleCount, setVisibleCount] = useState<number>(
    sleepMs === 0 ? totalSteps : Math.min(1, totalSteps)
  );
  const [isPlaying, setIsPlaying] = useState<boolean>(sleepMs > 0 && totalSteps > 1);

  useEffect(() => {
    if (totalSteps === 0) {
      setVisibleCount(0);
      setIsPlaying(false);
      return;
    }
    if (sleepMs === 0) {
      setVisibleCount(totalSteps);
      setIsPlaying(false);
      return;
    }

    let cancelled = false;
    setVisibleCount(1);
    setIsPlaying(true);

    (async () => {
      for (let i = 2; i <= totalSteps; i += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, sleepMs));
        if (cancelled) return;
        setVisibleCount(i);
      }
      if (!cancelled) {
        setIsPlaying(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeTrace, sleepMs, replayNonce, localReplay, totalSteps]);

  // Fire confetti once when solving finishes with at least one converged root
  useEffect(() => {
    if (isPlaying) return;
    if (totalSteps > 0 && visibleCount < totalSteps) return;

    const replayKey = `${replayNonce}-${localReplay}`;

    if (
      !completedScrollRef.current ||
      completedScrollRef.current.result !== result ||
      completedScrollRef.current.replayKey !== replayKey
    ) {
      completedScrollRef.current = { result, replayKey };
      onPlaybackComplete?.();
    }

    if (result.roots.length === 0) return;

    if (
      celebratedRef.current &&
      celebratedRef.current.result === result &&
      celebratedRef.current.replayKey === replayKey
    ) {
      return;
    }

    celebratedRef.current = { result, replayKey };
    fireSolveConfetti();
  }, [isPlaying, result, totalSteps, visibleCount, replayNonce, localReplay, onPlaybackComplete]);

  const visibleSteps = activeTrace.steps.slice(0, visibleCount);
  const initialResidual = activeTrace.steps[0]?.residual ?? 1;
  const showQColumn = result.algorithm === 'wegstein';
  const badge = STATUS_BADGE_STYLE[activeTrace.status];

  return (
    <div className="w-full flex flex-col gap-4">
      {/* Matrix Panel Container */}
      <div className="w-full rounded-[18px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] overflow-hidden">
        {/* Top Summary Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-[var(--bg-inverted)] text-[var(--ink-inverted)] font-mono-tabular text-[length:var(--text-label)] font-bold uppercase tracking-[0.06em]">
              {result.algorithm}
            </span>
            <span className="font-mono-tabular text-[length:var(--text-label)] font-semibold text-[var(--ink-secondary)]">
              ITER {String(Math.max(0, visibleCount - 1)).padStart(2, '0')} /{' '}
              {String(Math.max(0, totalSteps - 1)).padStart(2, '0')}
            </span>
            <span
              className="px-2.5 py-0.5 rounded-full font-mono-tabular text-[length:var(--text-label)] font-bold"
              style={{ backgroundColor: badge.bg, color: badge.fg }}
            >
              {isPlaying ? 'STEPPING' : badge.label}
            </span>
            {activeTrace.usedFallback && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--accent-warn-tint)] text-[var(--accent-warn)] font-mono-tabular text-[length:var(--text-label)] font-bold">
                BRENT FALLBACK
                <HintPopover
                  label="兜底算法说明"
                  content="局部迭代法在该候选区间未收敛或跳出区间，外层 Kernel 自动采用 Brent/二分混合法兜底收敛。"
                />
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {isPlaying && (
              <button
                type="button"
                onClick={() => {
                  setVisibleCount(totalSteps);
                  setIsPlaying(false);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[length:var(--text-label)] font-semibold text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
              >
                <FastForward className="w-3.5 h-3.5" />
                跳过
              </button>
            )}
            {totalSteps > 1 && !isPlaying && (
              <button
                type="button"
                onClick={() => setLocalReplay((n) => n + 1)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[length:var(--text-label)] font-semibold text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                重播
              </button>
            )}
          </div>
        </div>

        {/* Multi-root Selector Tabs */}
        {result.roots.length > 1 && (
          <div className="flex items-center gap-1.5 px-4 py-2 border-b border-[var(--border-subtle)] overflow-x-auto bg-[var(--bg-elevated)]">
            <span className="label-kicker mr-1 shrink-0">ROOTS ({result.roots.length})</span>
            {result.roots.map((sol, idx) => {
              const active = idx === selectedRootIndex;
              return (
                <button
                  key={`${sol.root}-${idx}`}
                  type="button"
                  onClick={() => setSelectedRootIndex(idx)}
                  className={`shrink-0 inline-flex items-center gap-1 px-3 py-1 rounded-full font-mono-tabular text-[length:var(--text-label)] font-semibold transition-colors ${
                    active
                      ? 'bg-[var(--bg-inverted)] text-[var(--ink-inverted)]'
                      : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  <LatexDisplay latex={`x_{${idx + 1}}^*`} />
                  <span>≈ {sol.root.toFixed(4)}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Iteration Table */}
        {visibleSteps.length > 0 ? (
          <div
            className={`w-full overflow-x-auto ${
              visibleSteps.length > 20 ? 'max-h-[640px] overflow-y-auto' : 'overflow-y-hidden'
            }`}
          >
            <table className="w-full border-collapse">
              <thead className="sticky top-0 z-10 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)]">
                <tr className="text-[var(--ink-secondary)]">
                  <th className="py-2.5 px-3 text-right font-semibold text-[length:var(--text-ui)] w-14">
                    <LatexDisplay latex="k" />
                  </th>
                  <th className="py-2.5 px-3 text-right font-semibold text-[length:var(--text-ui)]">
                    <LatexDisplay latex="x_k" />
                  </th>
                  <th className="py-2.5 px-3 text-right font-semibold text-[length:var(--text-ui)]">
                    <LatexDisplay latex={showQColumn ? '|g(x_k)-x_k|' : '|f(x_k)|'} />
                  </th>
                  <th className="py-2.5 px-3 text-right font-semibold text-[length:var(--text-ui)]">
                    <LatexDisplay latex="|\Delta x|" />
                  </th>
                  {showQColumn && (
                    <th className="py-2.5 px-3 text-right font-semibold text-[length:var(--text-ui)]">
                      <LatexDisplay latex="q_k" />
                    </th>
                  )}
                  <th className="py-2.5 px-4 text-left label-kicker w-[130px] sm:w-[150px]">
                    CONVERGENCE
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleSteps.map((step, idx) => {
                  const isLatest = idx === visibleSteps.length - 1;
                  const isFinalConverged =
                    !isPlaying && isLatest && activeTrace.status === 'CONVERGED';
                  const isFinalFailed =
                    !isPlaying && isLatest && activeTrace.status !== 'CONVERGED';

                  let rowBg = 'transparent';
                  let leftBorder = '3px solid transparent';
                  if (isFinalConverged) {
                    rowBg = 'var(--accent-success-tint)';
                    leftBorder = '3px solid var(--accent-success)';
                  } else if (isFinalFailed) {
                    rowBg = 'var(--accent-danger-tint)';
                    leftBorder = '3px solid var(--accent-danger)';
                  } else if (isLatest && isPlaying) {
                    rowBg = 'var(--accent-focus-tint)';
                    leftBorder = '3px solid var(--accent-focus)';
                  }

                  const barScale = computeConvergenceScale(step.residual, initialResidual);

                  return (
                    <motion.tr
                      key={`${selectedRootIndex}-${step.k}`}
                      initial={{ opacity: 0, x: -4 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={SPRING_SNAPPY}
                      className="border-b border-[var(--border-subtle)] last:border-b-0"
                      style={{
                        backgroundColor: rowBg,
                        borderLeft: leftBorder,
                      }}
                    >
                      <td className="py-2 px-3 numeric-cell text-[var(--ink-muted)]">{step.k}</td>
                      <td className="py-2 px-3 numeric-cell font-semibold text-[var(--ink-primary)]">
                        <span
                          key={isFinalConverged ? `flash-x-${replayNonce}-${localReplay}` : 'plain-x'}
                          className={isFinalConverged ? 'root-number-flash' : undefined}
                        >
                          {formatX(step.x)}
                        </span>
                      </td>
                      <td className="py-2 px-3 numeric-cell text-[var(--ink-secondary)]">
                        {formatSci(step.residual)}
                      </td>
                      <td className="py-2 px-3 numeric-cell text-[var(--ink-secondary)]">
                        {formatSci(step.stepError)}
                      </td>
                      {showQColumn && (
                        <td className="py-2 px-3 numeric-cell text-[var(--ink-secondary)]">
                          {typeof step.q === 'number' ? step.q.toFixed(3) : '—'}
                        </td>
                      )}
                      <td className="py-2 px-4">
                        <div className="convergence-bar-track">
                          <motion.div
                            className="convergence-bar-fill"
                            data-status={activeTrace.status}
                            initial={{ scaleX: 1 }}
                            animate={{ scaleX: barScale }}
                            transition={SPRING_SNAPPY}
                          />
                        </div>
                      </td>
                    </motion.tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-5 py-6 text-[length:var(--text-body)] text-[var(--ink-secondary)]">
            {activeTrace.message ??
              `在区间 [${result.interval[0]}, ${result.interval[1]}] 内未检测到实根。`}
          </div>
        )}
      </div>

      {/* Final Structured Root Cards (Flatter, softer borders) */}
      {!isPlaying && result.roots.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {result.roots.map((sol, idx) => {
            const isSelected = idx === selectedRootIndex;
            return (
              <motion.div
                key={`root-card-${sol.root}-${idx}`}
                initial={{ opacity: 0, scale: 0.96, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ ...SPRING_EDITORIAL, delay: idx * 0.05 }}
                onClick={() => setSelectedRootIndex(idx)}
                className={`@container p-5 rounded-[18px] cursor-pointer transition-colors border ${
                  isSelected
                    ? 'bg-[var(--bg-elevated)] border-[var(--border-default)]'
                    : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)] hover:border-[var(--border-default)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="label-kicker text-[var(--ink-secondary)]">
                    ROOT #{idx + 1}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {sol.polished && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--bg-surface)] text-[var(--ink-secondary)] font-mono-tabular text-[length:var(--text-popover-heading)] font-bold">
                        POLISHED
                        <HintPopover
                          label="抛光说明"
                          content="已采用 1 步中心差分牛顿抛光并确认残差进一步下降。"
                        />
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-full bg-[var(--accent-success-tint)] text-[var(--accent-success)] font-mono-tabular text-[length:var(--text-popover-heading)] font-bold">
                      CONVERGED
                    </span>
                  </div>
                </div>

                <div
                  className="font-mono-tabular font-extrabold tracking-[-0.03em] text-[var(--ink-primary)] whitespace-nowrap leading-tight"
                  style={{ fontSize: 'min(var(--text-root-display), 11.2cqi)' }}
                >
                  <span
                    key={`root-flash-${sol.root}-${replayNonce}-${localReplay}`}
                    className="root-number-flash"
                  >
                    {formatRootDisplay(sol.root)}
                  </span>
                </div>

                <div className="mt-3 pt-2.5 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 font-mono-tabular text-[length:var(--text-label)] text-[var(--ink-secondary)]">
                  <span className="inline-flex items-center gap-1">
                    <LatexDisplay latex={showQColumn ? '|g(x^*)-x^*|' : '|f(x^*)|'} />
                    <span>= {formatSci(sol.residual)}</span>
                  </span>
                  <span>{sol.iterations} ITERS</span>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
};
