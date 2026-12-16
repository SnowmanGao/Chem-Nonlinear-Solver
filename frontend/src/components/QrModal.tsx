import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import QRCode from 'qrcode';
import { Check, Copy, Link2, RotateCcw, X } from 'lucide-react';
import { SPRING_SHEET } from '../lib/motion.ts';

interface QrModalProps {
  open: boolean;
  onClose: () => void;
  presentationMode: boolean;
  urlOverride: string;
  onUrlOverrideChange: (url: string) => void;
}

export const QrModal: React.FC<QrModalProps> = ({
  open,
  onClose,
  presentationMode,
  urlOverride,
  onUrlOverrideChange,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [editingUrl, setEditingUrl] = useState(false);
  const [draftUrl, setDraftUrl] = useState(urlOverride);

  const defaultUrl =
    typeof window !== 'undefined' ? window.location.href : 'http://localhost:5173/';
  const effectiveUrl = urlOverride.trim() || defaultUrl;
  const qrSize = presentationMode ? 400 : 260;

  useEffect(() => {
    setDraftUrl(urlOverride);
  }, [urlOverride, open]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    QRCode.toDataURL(effectiveUrl, {
      width: qrSize,
      margin: 2,
      color: {
        dark: '#0A0A0A',
        light: '#FFFFFF',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [open, effectiveUrl, qrSize]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(effectiveUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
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
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={SPRING_SHEET}
            className={`w-full rounded-[24px] bg-[var(--bg-elevated)] border border-[var(--border-default)] overflow-hidden ${
              presentationMode ? 'max-w-[640px]' : 'max-w-[440px]'
            }`}
            style={{ boxShadow: 'var(--shadow-modal)' }}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-2.5">
                <span className="label-kicker text-[var(--ink-primary)]">SCAN TO JOIN</span>
                {presentationMode && (
                  <span className="px-2 py-0.5 rounded-full bg-[var(--bg-inverted)] text-[var(--ink-inverted)] text-[11px] font-bold tracking-[0.08em]">
                    CLASSROOM QR
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭二维码弹窗"
                className="w-8 h-8 rounded-full flex items-center justify-center bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:bg-[var(--bg-surface-hover)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col items-center px-6 py-7 gap-5 bg-[#FFFFFF]">
              {/* Pure white quiet zone >= 32px */}
              <div className="p-8 rounded-[18px] bg-[#FFFFFF] border border-[var(--border-subtle)] flex items-center justify-center">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="课堂扫码试用二维码"
                    width={qrSize}
                    height={qrSize}
                    className="block shrink-0"
                    style={{
                      width: `${qrSize}px`,
                      height: `${qrSize}px`,
                      maxWidth: 'calc(100vw - 120px)',
                      maxHeight: 'calc(100vw - 120px)',
                      imageRendering: 'pixelated',
                    }}
                  />
                ) : (
                  <div
                    className="flex items-center justify-center bg-[var(--bg-surface)] font-mono-tabular text-[var(--ink-muted)]"
                    style={{ width: qrSize, height: qrSize }}
                  >
                    GENERATING...
                  </div>
                )}
              </div>

              {/* URL Display + Copy */}
              <div className="w-full flex items-center gap-2 p-2 pl-3.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                <span className="flex-1 min-w-0 font-mono-tabular text-[length:var(--text-ui)] text-[var(--ink-primary)] truncate">
                  {effectiveUrl}
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[length:var(--text-label)] font-bold tracking-[0.06em] transition-colors ${
                    copied
                      ? 'bg-[var(--accent-success)] text-[#FFFFFF]'
                      : 'bg-[var(--bg-inverted)] text-[var(--ink-inverted)] hover:bg-[var(--bg-inverted-hover)]'
                  }`}
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'COPIED' : 'COPY'}
                </button>
              </div>

              {/* Presenter Public URL Override */}
              <div className="w-full">
                {editingUrl ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="url"
                      value={draftUrl}
                      onChange={(e) => setDraftUrl(e.target.value)}
                      placeholder="https://your-public-url.example"
                      className="flex-1 px-3 py-1.5 rounded-[10px] bg-[var(--bg-elevated)] border border-[var(--border-default)] font-mono-tabular text-[length:var(--text-ui)] text-[var(--ink-primary)] outline-none focus:border-[var(--accent-focus)]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        onUrlOverrideChange(draftUrl.trim());
                        setEditingUrl(false);
                      }}
                      className="btn-primary-solid px-3.5 py-1.5 text-[length:var(--text-label)]"
                    >
                      应用
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onUrlOverrideChange('');
                        setDraftUrl('');
                        setEditingUrl(false);
                      }}
                      title="恢复当前页面 URL"
                      className="p-1.5 rounded-[10px] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:bg-[var(--bg-surface-hover)]"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="flex justify-center">
                    <button
                      type="button"
                      onClick={() => setEditingUrl(true)}
                      className="inline-flex items-center gap-1.5 text-[length:var(--text-label)] font-semibold text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      {urlOverride ? '修改临时公网 URL' : '自定义公网访问 URL'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
