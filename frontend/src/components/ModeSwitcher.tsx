import React from 'react';
import { motion } from 'motion/react';
import { Sigma, Sparkles } from 'lucide-react';
import { SPRING_SNAPPY } from '../lib/motion.ts';
import type { InputMode } from '../lib/types.ts';

interface ModeSwitcherProps {
  mode: InputMode;
  onModeChange: (mode: InputMode) => void;
  compact?: boolean;
}

export const ModeSwitcher: React.FC<ModeSwitcherProps> = ({
  mode,
  onModeChange,
  compact = false,
}) => {
  return (
    <motion.div
      layoutId="mode-switcher-shell"
      transition={SPRING_SNAPPY}
      className="surface-capsule inline-flex items-center p-1 gap-1"
    >
      {(['formal', 'natural'] as const).map((tab) => {
        const active = mode === tab;
        return (
          <button
            key={tab}
            type="button"
            onClick={() => onModeChange(tab)}
            className={`relative rounded-full font-semibold transition-colors ${
              compact
                ? 'px-3 py-1 text-[length:var(--text-label)]'
                : 'px-4 py-1.5 text-[length:var(--text-ui)]'
            } ${
              active
                ? 'text-[var(--ink-primary)]'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
            }`}
          >
            {active && (
              <motion.span
                layoutId="mode-pill-indicator"
                transition={SPRING_SNAPPY}
                className="absolute inset-0 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)]"
                style={{ boxShadow: '0 1px 2px rgba(10,10,10,0.04)' }}
              />
            )}
            <span className="relative z-10 flex items-center gap-1.5">
              {tab === 'formal' ? (
                <>
                  <Sigma className="w-3.5 h-3.5" />
                  Formal
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  Natural
                </>
              )}
            </span>
          </button>
        );
      })}
    </motion.div>
  );
};
