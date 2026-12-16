import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { SPRING_MICRO } from '../lib/motion.ts';
import type { SlashMenuItem, SlashMenuState } from '../lib/slashCommands.ts';

interface SlashCommandMenuProps {
  open: boolean;
  menuState: SlashMenuState;
  activeIndex: number;
  onSelect: (item: SlashMenuItem) => void;
  onHoverIndex: (index: number) => void;
  onBackToRoot: () => void;
}

export const SlashCommandMenu: React.FC<SlashCommandMenuProps> = ({
  open,
  menuState,
  activeIndex,
  onSelect,
  onHoverIndex,
  onBackToRoot,
}) => {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="listbox"
          aria-label="斜杠指令菜单"
          initial={{ opacity: 0, y: 6, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 4, scale: 0.96 }}
          transition={SPRING_MICRO}
          className="absolute left-0 bottom-[calc(100%+10px)] z-40 w-[300px] sm:w-[320px] [data-presentation=true]_&:w-[420px] rounded-[16px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-1.5"
          style={{ boxShadow: 'var(--shadow-popover)' }}
        >
          {menuState.level === 2 && menuState.parentLabel && (
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                onBackToRoot();
              }}
              className="flex w-full items-center gap-1.5 px-2.5 py-1.5 mb-1 text-[length:var(--text-label)] font-semibold uppercase tracking-[0.06em] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] border-b border-[var(--border-subtle)]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="font-mono-tabular normal-case">{menuState.parentLabel}</span>
            </button>
          )}

          {menuState.items.length === 0 ? (
            <div className="px-3 py-2.5 text-[length:var(--text-ui)] text-[var(--ink-muted)]">
              无匹配指令 · 按 Enter 校验
            </div>
          ) : (
            <div className="flex flex-col gap-0.5 max-h-[280px] overflow-y-auto">
              {menuState.items.map((item, idx) => {
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    onMouseEnter={() => onHoverIndex(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onSelect(item);
                    }}
                    className="relative flex w-full items-center justify-between px-3 py-2 rounded-[10px] text-left transition-colors"
                  >
                    {isActive && (
                      <motion.span
                        layoutId="command-active-bg"
                        transition={SPRING_MICRO}
                        className="absolute inset-0 rounded-[10px] bg-[var(--bg-surface)]"
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-2 min-w-0">
                      <span className="font-mono-tabular font-semibold text-[length:var(--text-ui)] text-[var(--ink-primary)] truncate">
                        {item.label}
                      </span>
                    </span>
                    <span className="relative z-10 flex items-center gap-1.5 shrink-0 ml-2">
                      {item.hint && (
                        <span className="text-[length:var(--text-label)] text-[var(--ink-muted)] truncate max-w-[130px]">
                          {item.hint}
                        </span>
                      )}
                      {item.hasChildren && (
                        <ChevronRight className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <div
            data-hide-in-presentation="true"
            className="mt-1 pt-1.5 px-2.5 pb-0.5 border-t border-[var(--border-subtle)] flex items-center justify-between text-[11px] font-mono-tabular text-[var(--ink-muted)]"
          >
            <span>↑↓ 选择</span>
            <span>Tab 补全</span>
            <span>Enter 执行</span>
            <span>Esc 关闭</span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
