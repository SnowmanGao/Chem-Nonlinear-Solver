import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import QRCode from 'qrcode';
import { SPRING_EDITORIAL } from '../lib/motion.ts';

interface EditorialHeroProps {
  onOpenQr: () => void;
  urlOverride: string;
  presentationMode?: boolean;
}

const KICKER_DARK = ['type', 'a', 'formula,'];
const KICKER_MUTED = ['or', 'sketch', 'it.'];
const HERO_WORDS = ['Nonlinear', 'Equation', 'Solver.'];

export const EditorialHero: React.FC<EditorialHeroProps> = ({
  onOpenQr,
  urlOverride,
  presentationMode = false,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const defaultUrl =
    typeof window !== 'undefined' ? window.location.href : 'http://localhost:5173/';
  const effectiveUrl = urlOverride.trim() || defaultUrl;
  const qrPixelSize = presentationMode ? 168 : 124;

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(effectiveUrl, {
      width: qrPixelSize * 2,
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
  }, [effectiveUrl, qrPixelSize]);

  return (
    <div className="flex flex-col items-center text-center gap-3 mb-12 pb-2 select-none">
      {/* Inline Classroom Scan QR Card ABOVE Editorial Kicker */}
      <motion.button
        type="button"
        onClick={onOpenQr}
        title="点击放大课堂扫码二维码或修改访问链接"
        aria-label="课堂扫码同步试用二维码，点击放大"
        initial={{ opacity: 0, scale: 0.94, y: -6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={SPRING_EDITORIAL}
        className="mb-3 p-3 rounded-[18px] bg-[#FFFFFF] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] transition-colors flex flex-col items-center gap-1.5"
        style={{ boxShadow: 'var(--shadow-pill)' }}
      >
        {qrDataUrl ? (
          <img
            src={qrDataUrl}
            alt="课堂扫码同步试用二维码"
            width={qrPixelSize}
            height={qrPixelSize}
            className="block rounded-[6px]"
            style={{
              width: `${qrPixelSize}px`,
              height: `${qrPixelSize}px`,
              imageRendering: 'pixelated',
            }}
          />
        ) : (
          <div
            className="flex items-center justify-center rounded-[6px] bg-[var(--bg-surface)] font-mono-tabular text-[11px] text-[var(--ink-muted)]"
            style={{ width: qrPixelSize, height: qrPixelSize }}
          >
            QR
          </div>
        )}
        <span className="font-mono-tabular text-[10px] font-bold tracking-[0.1em] uppercase text-[var(--ink-secondary)]">
          SCAN TO JOIN
        </span>
      </motion.button>

      {/* Editorial Italic Serif Kicker (Masked Rise) */}
      <motion.div
        initial="hidden"
        animate="visible"
        variants={{
          visible: {
            transition: { staggerChildren: 0.045 },
          },
        }}
        className="font-editorial flex flex-wrap items-center justify-center gap-x-2"
        style={{ fontSize: 'var(--text-editorial-kicker)' }}
      >
        {KICKER_DARK.map((word, idx) => (
          <span key={`d-${idx}`} className="inline-block overflow-hidden pb-1">
            <motion.span
              className="inline-block text-[var(--ink-primary)]"
              variants={{
                hidden: { y: '110%', opacity: 0 },
                visible: { y: '0%', opacity: 1, transition: SPRING_EDITORIAL },
              }}
            >
              {word}
            </motion.span>
          </span>
        ))}
        {KICKER_MUTED.map((word, idx) => (
          <span key={`m-${idx}`} className="inline-block overflow-hidden pb-1">
            <motion.span
              className="inline-block text-[var(--ink-editorial-muted)]"
              variants={{
                hidden: { y: '110%', opacity: 0 },
                visible: { y: '0%', opacity: 1, transition: SPRING_EDITORIAL },
              }}
            >
              {word}
            </motion.span>
          </span>
        ))}
      </motion.div>

      {/* Swiss Editorial Bold Hero Title (Generous spacing preserved below before Formal|Natural) */}
      <motion.h1
        initial="hidden"
        animate="visible"
        variants={{
          visible: {
            transition: { delayChildren: 0.12, staggerChildren: 0.05 },
          },
        }}
        className="font-hero m-0 flex flex-wrap items-center justify-center gap-x-3"
      >
        {HERO_WORDS.map((word, idx) => (
          <span key={`h-${idx}`} className="inline-block overflow-hidden pb-1">
            <motion.span
              className="inline-block"
              variants={{
                hidden: { y: '110%', opacity: 0 },
                visible: { y: '0%', opacity: 1, transition: SPRING_EDITORIAL },
              }}
            >
              {word}
            </motion.span>
          </span>
        ))}
      </motion.h1>
    </div>
  );
};
