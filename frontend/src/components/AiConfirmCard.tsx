import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Edit3,
  RotateCcw,
  Send,
  Sparkles,
} from 'lucide-react';
import type { SolverAlgorithm } from '../kernel/types.ts';
import { SPRING_SNAPPY } from '../lib/motion.ts';
import type { AiAnalyzeResponse, AiCandidate } from '../lib/types.ts';
import { LatexDisplay } from './LatexDisplay.tsx';

interface AiConfirmCardProps {
  response: AiAnalyzeResponse;
  solver: SolverAlgorithm;
  defaultInterval: [number, number];
  isBusy?: boolean;
  confirmed?: {
    candidateId: string;
    latex: string;
    form: 'implicit' | 'explicit_fixed_point';
    solver: SolverAlgorithm;
    editedByUser: boolean;
  };
  onConfirm: (payload: {
    candidate: AiCandidate;
    latex: string;
    solver: SolverAlgorithm;
    interval: [number, number];
    editedByUser: boolean;
  }) => void;
  onReanalyze: (payload: {
    latex: string;
    note: string;
    interval: [number, number];
  }) => void;
  onReupload?: () => void;
}

const SOLVER_NAMES: Record<SolverAlgorithm, string> = {
  newton: '牛顿法 (Newton)',
  secant: '割线法 (Secant)',
  wegstein: '韦格斯坦法 (Wegstein)',
};

export const AiConfirmCard: React.FC<AiConfirmCardProps> = ({
  response,
  solver,
  defaultInterval,
  isBusy = false,
  confirmed,
  onConfirm,
  onReanalyze,
  onReupload,
}) => {
  const initialCandidate = response.candidates[0];
  const initInterval = initialCandidate?.suggested_interval ?? defaultInterval;

  const [selectedId, setSelectedId] = useState<string>(
    confirmed?.candidateId ?? initialCandidate?.id ?? ''
  );
  const [editing, setEditing] = useState(false);
  const [customLatex, setCustomLatex] = useState<string>(
    confirmed?.latex ?? initialCandidate?.latex ?? ''
  );
  const [userNote, setUserNote] = useState<string>('');
  const [intervalMin, setIntervalMin] = useState<string>(String(initInterval[0]));
  const [intervalMax, setIntervalMax] = useState<string>(String(initInterval[1]));

  const isInvalid = response.clarity === 'invalid' || response.candidates.length === 0;

  if (isInvalid) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={SPRING_SNAPPY}
        className="w-full rounded-[18px] bg-[var(--bg-elevated)] overflow-hidden"
        style={{ border: '1.5px solid var(--accent-danger)' }}
      >
        <div className="h-1 w-full bg-[var(--accent-danger)]" />
        <div className="p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-[var(--accent-danger)]" />
              <span className="label-kicker text-[var(--accent-danger)]">
                INPUT INTERRUPTED
              </span>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-[length:var(--text-label)] font-bold tracking-[0.06em] bg-[var(--accent-danger-tint)] text-[var(--accent-danger)]">
              未识别到公式
            </span>
          </div>

          <p className="text-[length:var(--text-body)] font-medium text-[var(--ink-primary)] m-0">
            {response.assistant_message || '未识别到有效方程，请重新输入或上传公式。'}
          </p>

          {onReupload && (
            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={onReupload}
                className="btn-primary-solid inline-flex items-center gap-1.5 px-4 py-2 text-[length:var(--text-ui)]"
              >
                <RotateCcw className="w-4 h-4" />
                <span>重新输入 / 上传</span>
              </button>
            </div>
          )}
        </div>
      </motion.div>
    );
  }

  const activeCandidate =
    response.candidates.find((c) => c.id === selectedId) ?? initialCandidate;

  if (!activeCandidate) return null;

  const hasTransformation = Boolean(activeCandidate.transformation_note);
  const isConfirmed = Boolean(confirmed);

  const parseInterval = (): [number, number] => {
    const a = Number(intervalMin);
    const b = Number(intervalMax);
    if (!Number.isFinite(a) || !Number.isFinite(b) || a === b) {
      return activeCandidate.suggested_interval ?? defaultInterval;
    }
    return a < b ? [a, b] : [b, a];
  };

  const handleSelectCandidate = (cand: AiCandidate) => {
    if (isConfirmed) return;
    setSelectedId(cand.id);
    setCustomLatex(cand.latex);
    const nextIv = cand.suggested_interval ?? defaultInterval;
    setIntervalMin(String(nextIv[0]));
    setIntervalMax(String(nextIv[1]));
    setEditing(false);
  };

  const handleConfirmClick = () => {
    onConfirm({
      candidate: activeCandidate,
      latex: activeCandidate.latex,
      solver,
      interval: parseInterval(),
      editedByUser: false,
    });
  };

  const handleSubmitReanalyze = () => {
    const nextLatex = customLatex.trim() || activeCandidate.latex;
    const nextNote = userNote.trim();
    if (!nextLatex && !nextNote) return;
    onReanalyze({
      latex: nextLatex,
      note: nextNote,
      interval: parseInterval(),
    });
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={SPRING_SNAPPY}
      className="w-full rounded-[18px] bg-[var(--bg-elevated)] overflow-hidden"
      style={{
        border: isConfirmed
          ? '1px solid var(--border-subtle)'
          : '1.5px solid var(--border-default)',
      }}
    >
      {/* Solid semantic top bar when AI applied an extra transformation */}
      {hasTransformation && !isConfirmed && (
        <div className="h-1 w-full bg-[var(--accent-warn)]" />
      )}

      <div className="p-5 flex flex-col gap-4">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[var(--ink-primary)]" />
            <span className="label-kicker text-[var(--ink-primary)]">
              {isConfirmed ? 'CONFIRMED' : 'CONFIRMATION REQUIRED'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`px-2.5 py-0.5 rounded-full text-[length:var(--text-label)] font-bold tracking-[0.06em] ${
                isConfirmed
                  ? 'bg-[var(--accent-success-tint)] text-[var(--accent-success)]'
                  : response.clarity === 'clear'
                    ? 'bg-[var(--accent-success-tint)] text-[var(--accent-success)]'
                    : 'bg-[var(--accent-warn-tint)] text-[var(--accent-warn)]'
              }`}
            >
              {isConfirmed
                ? 'CONFIRMED'
                : response.clarity === 'clear'
                  ? 'CLEAR'
                  : 'AMBIGUOUS'}
            </span>
          </div>
        </div>

        {/* Assistant Message */}
        <p className="text-[length:var(--text-body)] font-medium text-[var(--ink-primary)] m-0">
          {response.assistant_message}
        </p>

        {/* Candidates List */}
        {response.candidates.length === 1 ? (
          <div className="p-4 rounded-[14px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="label-kicker">{activeCandidate.label}</span>
              <span className="text-[length:var(--text-label)] text-[var(--ink-secondary)]">
                <LatexDisplay
                  latex={activeCandidate.form === 'explicit_fixed_point' ? 'x = g(x)' : 'f(x) = 0'}
                />
              </span>
            </div>
            <div className="py-1 text-[length:var(--text-formula)] text-[var(--ink-primary)] overflow-x-auto">
              <LatexDisplay latex={confirmed?.latex ?? activeCandidate.latex} />
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {response.candidates.map((cand) => {
              const selected = cand.id === activeCandidate.id;
              return (
                <button
                  key={cand.id}
                  type="button"
                  disabled={isConfirmed}
                  onClick={() => handleSelectCandidate(cand)}
                  className={`w-full text-left p-3.5 rounded-[14px] transition-colors flex flex-col gap-1.5 ${
                    selected
                      ? 'bg-[var(--accent-focus-tint)] border-2 border-[var(--accent-focus)]'
                      : 'bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-default)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[length:var(--text-ui)] text-[var(--ink-primary)]">
                      {cand.label}
                    </span>
                    <span className="text-[length:var(--text-label)] text-[var(--ink-secondary)]">
                      <LatexDisplay
                        latex={cand.form === 'explicit_fixed_point' ? 'x = g(x)' : 'f(x) = 0'}
                      />
                    </span>
                  </div>
                  <div className="text-[length:var(--text-formula)] text-[var(--ink-primary)] overflow-x-auto">
                    <LatexDisplay latex={cand.latex} />
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Inline Revision & Message to AI (Requires AI Re-review) */}
        {editing && !isConfirmed && (
          <div className="p-3.5 rounded-[14px] bg-[var(--bg-surface)] border border-[var(--accent-focus)] flex flex-col gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-[length:var(--text-label)] font-semibold text-[var(--ink-secondary)]">
                修改后的公式（LaTeX）
              </span>
              <input
                type="text"
                value={customLatex}
                onChange={(e) => setCustomLatex(e.target.value)}
                placeholder="例如：x^2 + 2x - 4 = 0"
                className="w-full px-3 py-2 rounded-[10px] bg-[var(--bg-elevated)] border border-[var(--border-default)] focus:border-[var(--accent-focus)] font-mono-tabular text-[length:var(--text-ui)] text-[var(--ink-primary)] outline-none"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[length:var(--text-label)] font-semibold text-[var(--ink-secondary)]">
                给 AI 带句话（可选）
              </span>
              <input
                type="text"
                value={userNote}
                onChange={(e) => setUserNote(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmitReanalyze();
                  }
                }}
                placeholder="例如：把正号改成负号、帮我改写成不动点形式..."
                className="w-full px-3 py-2 rounded-[10px] bg-[var(--bg-elevated)] border border-[var(--border-default)] focus:border-[var(--accent-focus)] text-[length:var(--text-ui)] text-[var(--ink-primary)] outline-none"
              />
            </label>
          </div>
        )}

        {/* Extra Transformation Disclosure (Mandatory per Spec 4.2) */}
        {activeCandidate.transformation_note && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-[12px] bg-[var(--accent-warn-tint)] border border-[var(--accent-warn)] text-[var(--ink-primary)]">
            <AlertTriangle className="w-4 h-4 text-[var(--accent-warn)] shrink-0 mt-0.5" />
            <div className="flex flex-col gap-1 text-[length:var(--text-ui)]">
              <span className="font-bold text-[var(--accent-warn)]">AI 额外变换与处理说明</span>
              <span>{activeCandidate.transformation_note}</span>
            </div>
          </div>
        )}

        {/* Locked Solver Badge, Editable Interval & Action Buttons */}
        {!isConfirmed && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1 rounded-full text-[length:var(--text-label)] font-semibold bg-[var(--bg-inverted)] text-[var(--ink-inverted)] select-none">
                {SOLVER_NAMES[solver]}
              </span>

              <div
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus-within:border-[var(--accent-focus)] font-mono-tabular text-[length:var(--text-label)] text-[var(--ink-primary)]"
                title="可修改搜索区间 [a, b]"
              >
                <span className="text-[var(--ink-muted)]">[</span>
                <input
                  type="number"
                  step="any"
                  aria-label="区间下界"
                  value={intervalMin}
                  onChange={(e) => setIntervalMin(e.target.value)}
                  className="w-12 bg-transparent text-center outline-none font-mono-tabular text-[var(--ink-primary)]"
                />
                <span className="text-[var(--ink-muted)]">,</span>
                <input
                  type="number"
                  step="any"
                  aria-label="区间上界"
                  value={intervalMax}
                  onChange={(e) => setIntervalMax(e.target.value)}
                  className="w-12 bg-transparent text-center outline-none font-mono-tabular text-[var(--ink-primary)]"
                />
                <span className="text-[var(--ink-muted)]">]</span>
              </div>
            </div>

            <div className="flex items-center gap-2 ml-auto">
              {editing ? (
                <>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setEditing(false);
                      setCustomLatex(activeCandidate.latex);
                      setUserNote('');
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[length:var(--text-ui)] font-semibold text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] disabled:opacity-50"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    disabled={isBusy || (!customLatex.trim() && !userNote.trim())}
                    onClick={handleSubmitReanalyze}
                    className="btn-primary-solid inline-flex items-center gap-2 px-5 py-2 text-[length:var(--text-ui)] disabled:opacity-50"
                  >
                    <Send className="w-4 h-4" />
                    提交 AI 复核
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setCustomLatex(activeCandidate.latex);
                      setUserNote('');
                      setEditing(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[length:var(--text-ui)] font-semibold text-[var(--ink-primary)] hover:border-[var(--border-strong)] disabled:opacity-50"
                  >
                    <Edit3 className="w-4 h-4" />
                    修改公式
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleConfirmClick}
                    className="btn-primary-solid inline-flex items-center gap-2 px-5 py-2 text-[length:var(--text-ui)] disabled:opacity-50"
                  >
                    <Check className="w-4 h-4" />
                    确认并开始求解
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </motion.div>
  );
};
