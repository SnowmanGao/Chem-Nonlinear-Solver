import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { InputMode } from '../lib/types.ts';

export interface ModeTransitionEvent {
  id: number;
  target: InputMode;
}

interface ModeTransitionOverlayProps {
  event: ModeTransitionEvent | null;
  onComplete: (id: number) => void;
}

const MODE_COPY: Record<InputMode, { title: string; subtitle: string; dir: number }> = {
  formal: {
    title: '形式语言',
    subtitle: 'FORMAL LANGUAGE',
    dir: -1,
  },
  natural: {
    title: '自然语言',
    subtitle: 'NATURAL LANGUAGE',
    dir: 1,
  },
};

export const ModeTransitionOverlay: React.FC<ModeTransitionOverlayProps> = ({
  event,
  onComplete,
}) => {
  return (
    <AnimatePresence>
      {event && (
        <motion.div
          key={event.id}
          initial={{ opacity: 0 }}
          animate={{ opacity: [0, 1, 1, 0] }}
          exit={{ opacity: 0 }}
          transition={{
            duration: 1,
            times: [0, 0.14, 0.78, 1],
            ease: [0.22, 1, 0.36, 1],
          }}
          onAnimationComplete={() => onComplete(event.id)}
          aria-hidden="true"
          className="fixed inset-0 z-[100] bg-[#000000] pointer-events-none flex items-center justify-center overflow-hidden select-none"
        >
          {(() => {
            const copy = MODE_COPY[event.target];
            const dir = copy.dir;
            return (
              <div className="relative flex flex-col items-center justify-center px-6">
                {/* Motion-blur ghost trail layer */}
                <motion.div
                  initial={{
                    x: dir * 240,
                    scaleX: 1.7,
                    scaleY: 0.88,
                    opacity: 0,
                    filter: 'blur(40px)',
                  }}
                  animate={{
                    x: [dir * 240, dir * 18, -dir * 18, -dir * 240],
                    scaleX: [1.7, 1.12, 1.12, 1.7],
                    scaleY: [0.88, 0.98, 0.98, 0.88],
                    opacity: [0, 0.38, 0.25, 0],
                    filter: ['blur(40px)', 'blur(12px)', 'blur(12px)', 'blur(40px)'],
                  }}
                  transition={{
                    duration: 1,
                    times: [0, 0.26, 0.7, 1],
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className="absolute inset-0 flex items-center justify-center whitespace-nowrap font-black text-[#FFFFFF] tracking-[0.08em] leading-none"
                  style={{ fontSize: 'clamp(4rem, 12vw, 10rem)' }}
                >
                  {copy.title}
                </motion.div>

                {/* Primary crisp-to-blur display typography */}
                <motion.div
                  initial={{
                    x: dir * 160,
                    scaleX: 1.38,
                    scaleY: 0.92,
                    opacity: 0,
                    filter: 'blur(28px)',
                  }}
                  animate={{
                    x: [dir * 160, 0, 0, -dir * 160],
                    scaleX: [1.38, 1, 1, 1.38],
                    scaleY: [0.92, 1, 1, 0.92],
                    opacity: [0, 1, 1, 0],
                    filter: ['blur(28px)', 'blur(0px)', 'blur(0px)', 'blur(28px)'],
                  }}
                  transition={{
                    duration: 1,
                    times: [0, 0.24, 0.72, 1],
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className="relative flex flex-col items-center gap-4"
                >
                  <span
                    className="whitespace-nowrap font-black text-[#FFFFFF] tracking-[0.08em] leading-none"
                    style={{ fontSize: 'clamp(4rem, 12vw, 10rem)' }}
                  >
                    {copy.title}
                  </span>
                  <span className="font-mono-tabular text-[13px] sm:text-[15px] font-bold tracking-[0.34em] text-[#FFFFFF]/65 uppercase">
                    {copy.subtitle}
                  </span>
                </motion.div>
              </div>
            );
          })()}
        </motion.div>
      )}
    </AnimatePresence>
  );
};
