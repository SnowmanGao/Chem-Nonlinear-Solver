import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { getStroke } from 'perfect-freehand';
import { Check, Eraser, Undo2, X } from 'lucide-react';
import { SPRING_SHEET } from '../lib/motion.ts';

interface StrokePoint {
  x: number;
  y: number;
  pressure: number;
}

interface StrokeRecord {
  points: StrokePoint[];
  size: number;
}

interface HandwritingModalProps {
  open: boolean;
  onClose: () => void;
  onAttach: (dataUrl: string) => void;
  onError?: (message: string) => void;
}

const MAX_BYTES = 2 * 1024 * 1024;

function getSvgPathFromStroke(stroke: number[][]): string {
  if (!stroke.length) return '';
  const d = stroke.reduce(
    (acc, [x0, y0], i, arr) => {
      const [x1, y1] = arr[(i + 1) % arr.length];
      acc.push(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
      return acc;
    },
    ['M', ...stroke[0], 'Q'] as (string | number)[]
  );
  d.push('Z');
  return d.join(' ');
}

export const HandwritingModal: React.FC<HandwritingModalProps> = ({
  open,
  onClose,
  onAttach,
  onError,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [strokes, setStrokes] = useState<StrokeRecord[]>([]);
  const [currentStroke, setCurrentStroke] = useState<StrokeRecord | null>(null);
  const [penSize, setPenSize] = useState<number>(6);
  const isDrawingRef = useRef(false);

  const redrawCanvas = useCallback(
    (allStrokes: StrokeRecord[], active: StrokeRecord | null) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
        canvas.width = Math.round(rect.width * dpr);
        canvas.height = Math.round(rect.height * dpr);
      }

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Solid white background
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, rect.width, rect.height);

      // Hairline horizontal baseline guides (flat solid lines, zero gradients)
      ctx.strokeStyle = '#F4F4F5';
      ctx.lineWidth = 1;
      const step = 44;
      for (let y = step; y < rect.height; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(rect.width, y);
        ctx.stroke();
      }

      const combined = active ? [...allStrokes, active] : allStrokes;
      ctx.fillStyle = '#0A0A0A';
      for (const s of combined) {
        const outline = getStroke(
          s.points.map((p) => [p.x, p.y, p.pressure]),
          {
            size: s.size,
            thinning: 0.45,
            smoothing: 0.55,
            streamline: 0.5,
          }
        );
        const pathData = getSvgPathFromStroke(outline);
        if (pathData) {
          const path2D = new Path2D(pathData);
          ctx.fill(path2D);
        }
      }
      ctx.restore();
    },
    []
  );

  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => {
      redrawCanvas(strokes, currentStroke);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open, strokes, currentStroke, redrawCanvas]);

  useEffect(() => {
    if (!open) return;
    const onResize = () => redrawCanvas(strokes, currentStroke);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, strokes, currentStroke, redrawCanvas, onClose]);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>): StrokePoint => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      pressure: e.pressure > 0 ? e.pressure : 0.5,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    const pt = getPoint(e);
    setCurrentStroke({ points: [pt], size: penSize });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const pt = getPoint(e);
    setCurrentStroke((prev) =>
      prev ? { ...prev, points: [...prev.points, pt] } : { points: [pt], size: penSize }
    );
  };

  const handlePointerUp = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    setCurrentStroke((prev) => {
      if (prev && prev.points.length > 0) {
        setStrokes((all) => [...all, prev]);
      }
      return null;
    });
  };

  const handleUndo = () => {
    setStrokes((prev) => prev.slice(0, -1));
  };

  const handleClear = () => {
    setStrokes([]);
    setCurrentStroke(null);
  };

  const handleConfirm = () => {
    if (strokes.length === 0) {
      onError?.('请先在画板上书写方程');
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    const approxBytes = Math.ceil(((dataUrl.length - 'data:image/png;base64,'.length) * 3) / 4);
    if (approxBytes > MAX_BYTES) {
      onError?.('导出的手写图片超过 2MB 限制，请精简笔画后重试');
      return;
    }
    onAttach(dataUrl);
    setStrokes([]);
    setCurrentStroke(null);
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--bg-backdrop)]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={SPRING_SHEET}
            className="w-full max-w-[720px] rounded-[24px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] overflow-hidden"
            style={{ boxShadow: 'var(--shadow-modal)' }}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-3">
                <span className="label-kicker text-[var(--ink-primary)]">HANDWRITING CANVAS</span>
                <span className="font-mono-tabular text-[length:var(--text-label)] text-[var(--ink-muted)]">
                  PNG ≤ 2MB
                </span>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭画板"
                className="w-8 h-8 rounded-full flex items-center justify-center bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:bg-[var(--bg-surface-hover)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Canvas */}
            <div className="p-4 bg-[var(--bg-surface)]">
              <div className="relative rounded-[16px] overflow-hidden border border-[var(--border-subtle)] bg-[#FFFFFF]">
                <canvas
                  ref={canvasRef}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  className="block w-full h-[320px] sm:h-[360px] touch-none cursor-crosshair"
                />
                {strokes.length === 0 && !currentStroke && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <span className="font-editorial text-[length:var(--text-editorial-kicker)] text-[var(--ink-editorial-muted)]">
                      sketch your equation here...
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={strokes.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--bg-surface)] text-[length:var(--text-ui)] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-40"
                >
                  <Undo2 className="w-4 h-4" />
                  撤销
                </button>
                <button
                  type="button"
                  onClick={handleClear}
                  disabled={strokes.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--bg-surface)] text-[length:var(--text-ui)] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-40"
                >
                  <Eraser className="w-4 h-4" />
                  清空
                </button>

                <div className="ml-2 inline-flex items-center p-0.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                  <button
                    type="button"
                    onClick={() => setPenSize(4)}
                    className={`px-3 py-1 rounded-full text-[length:var(--text-label)] font-semibold transition-colors ${
                      penSize === 4
                        ? 'bg-[var(--bg-elevated)] text-[var(--ink-primary)]'
                        : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    细笔
                  </button>
                  <button
                    type="button"
                    onClick={() => setPenSize(8)}
                    className={`px-3 py-1 rounded-full text-[length:var(--text-label)] font-semibold transition-colors ${
                      penSize === 8
                        ? 'bg-[var(--bg-elevated)] text-[var(--ink-primary)]'
                        : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    粗笔
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={handleConfirm}
                disabled={strokes.length === 0}
                className="btn-primary-solid inline-flex items-center gap-2 px-5 py-2 text-[length:var(--text-ui)]"
              >
                <Check className="w-4 h-4" />
                附带至提问
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
