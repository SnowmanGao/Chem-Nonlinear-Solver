import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Pencil, Plus, Settings, Trash2, X } from 'lucide-react';
import { SPRING_SHEET } from '../lib/motion.ts';
import { SIDEBAR_WIDTH_MAX, SIDEBAR_WIDTH_MIN } from '../lib/storage.ts';
import type { SessionRecord } from '../lib/types.ts';
import { LatexDisplay } from './LatexDisplay.tsx';

interface SidebarProps {
  open: boolean;
  width: number;
  onWidthChange: (width: number) => void;
  onClose: () => void;
  sessions: SessionRecord[];
  activeSessionId: string;
  onCreateSession: () => void;
  onSelectSession: (id: string) => void;
  onRenameSession: (id: string, title: string) => void;
  onDeleteSession: (id: string) => void;
  onOpenSettings: () => void;
}

function looksLikeLatexFormula(session: SessionRecord): boolean {
  const t = session.title.trim();
  if (!t || t === '未命名会话') return false;
  if (/[\u4e00-\u9fff]/.test(t)) return false;
  return session.lastMode === 'formal' || /[\\^_=]/.test(t);
}

export const Sidebar: React.FC<SidebarProps> = ({
  open,
  width,
  onWidthChange,
  onClose,
  sessions,
  activeSessionId,
  onCreateSession,
  onSelectSession,
  onRenameSession,
  onDeleteSession,
  onOpenSettings,
}) => {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  const dragStartXRef = useRef(0);
  const dragStartWidthRef = useRef(width);

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? sessions[0];

  const commitRename = (id: string) => {
    const trimmed = renameDraft.trim();
    if (trimmed) {
      onRenameSession(id, trimmed);
    }
    setRenamingId(null);
  };

  useEffect(() => {
    if (!isDragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      const delta = e.clientX - dragStartXRef.current;
      const next = Math.max(
        SIDEBAR_WIDTH_MIN,
        Math.min(SIDEBAR_WIDTH_MAX, Math.round(dragStartWidthRef.current + delta))
      );
      onWidthChange(next);
    };

    const handleMouseUp = () => {
      setIsDragging(false);
    };

    const prevUserSelect = document.body.style.userSelect;
    const prevCursor = document.body.style.cursor;
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      document.body.style.userSelect = prevUserSelect;
      document.body.style.cursor = prevCursor;
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, onWidthChange]);

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    dragStartXRef.current = e.clientX;
    dragStartWidthRef.current = width;
    setIsDragging(true);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[var(--bg-surface)] border-r border-[var(--border-subtle)] select-none">
      {/* Header: Dedicated Sessions Title */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[var(--border-subtle)]">
        <span className="font-bold text-[13px] tracking-[0.02em] uppercase text-[var(--ink-secondary)]">
          Sessions
        </span>

        <button
          type="button"
          onClick={onClose}
          aria-label="收起侧边栏"
          className="lg:hidden w-8 h-8 rounded-full flex items-center justify-center bg-[var(--bg-elevated)] text-[var(--ink-primary)] border border-[var(--border-subtle)]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Session List Body */}
      <div className="flex-1 overflow-y-auto px-3 py-3">
        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={onCreateSession}
            className="btn-primary-solid w-full flex items-center justify-center gap-2 py-2.5 text-[13px]"
          >
            <Plus className="w-4 h-4" />
            New Session
          </button>

          <div className="flex flex-col gap-1">
            {sessions.map((session) => {
              const isActive = session.id === activeSessionId;
              const isRenaming = renamingId === session.id;
              const isFormula = looksLikeLatexFormula(session);
              const dotColor =
                session.lastStatus === 'converged'
                  ? 'bg-[var(--accent-success)]'
                  : session.lastStatus === 'failed'
                    ? 'bg-[var(--accent-danger)]'
                    : session.lastStatus === 'pending'
                      ? 'bg-[var(--accent-warn)]'
                      : 'bg-[var(--border-default)]';

              return (
                <div
                  key={session.id}
                  onClick={() => {
                    if (!isRenaming) onSelectSession(session.id);
                  }}
                  className={`group relative h-10 flex items-center gap-2 px-2.5 rounded-[12px] cursor-pointer transition-colors overflow-hidden ${
                    isActive
                      ? 'bg-[var(--bg-elevated)] border border-[var(--border-subtle)]'
                      : 'hover:bg-[var(--bg-surface-hover)] border border-transparent'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} />
                  <span className="shrink-0 w-5 h-5 rounded-[6px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center font-mono-tabular text-[11px] font-bold text-[var(--ink-secondary)]">
                    {session.lastMode === 'formal' ? 'F' : 'N'}
                  </span>

                  {isRenaming ? (
                    <input
                      autoFocus
                      type="text"
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onClick={(e) => e.stopPropagation()}
                      onBlur={() => commitRename(session.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitRename(session.id);
                        if (e.key === 'Escape') setRenamingId(null);
                      }}
                      className="flex-1 min-w-0 h-7 px-1.5 rounded-[6px] bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[13px] text-[var(--ink-primary)] outline-none"
                    />
                  ) : isFormula ? (
                    <span className="flex-1 min-w-0 text-[13px] text-[var(--ink-primary)] truncate overflow-hidden">
                      <LatexDisplay latex={session.title} />
                    </span>
                  ) : (
                    <span className="flex-1 min-w-0 text-[13px] font-medium text-[var(--ink-primary)] truncate">
                      {session.title}
                    </span>
                  )}

                  {!isRenaming && (
                    <div
                      className={`absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5 pl-2 rounded-[8px] opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto transition-opacity ${
                        isActive ? 'bg-[var(--bg-elevated)]' : 'bg-[var(--bg-surface-hover)]'
                      }`}
                    >
                      <button
                        type="button"
                        aria-label="重命名会话"
                        onClick={(e) => {
                          e.stopPropagation();
                          setRenamingId(session.id);
                          setRenameDraft(session.title);
                        }}
                        className="w-6 h-6 flex items-center justify-center rounded-[6px] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-surface)]"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="删除会话"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteSession(session.id);
                        }}
                        className="w-6 h-6 flex items-center justify-center rounded-[6px] text-[var(--ink-muted)] hover:text-[var(--accent-danger)] hover:bg-[var(--bg-surface)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Settings Entry + Current Session Status */}
      <div className="p-3 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] flex flex-col gap-2.5">
        <button
          type="button"
          onClick={onOpenSettings}
          className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-[12px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[13px] font-semibold text-[var(--ink-primary)] hover:border-[var(--border-default)] hover:bg-[var(--bg-surface-hover)] transition-colors"
        >
          <Settings className="w-4 h-4" />
          <span>Settings</span>
        </button>

        {activeSession && (
          <div className="px-1 flex items-center justify-between font-mono-tabular text-[11px] text-[var(--ink-muted)]">
            <span className="truncate">{activeSession.id.slice(0, 12)}</span>
            <span className="shrink-0 font-semibold text-[var(--ink-secondary)]">
              {activeSession.solveCount} SOLVES
            </span>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Resizable Collapsible Rail (sits BELOW 100%-width Header) */}
      <AnimatePresence initial={false}>
        {open && (
          <motion.aside
            initial={{ width: 0, opacity: 0 }}
            animate={{ width, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={isDragging ? { duration: 0 } : SPRING_SHEET}
            className="hidden lg:flex shrink-0 h-full relative overflow-hidden z-20"
          >
            <div className="h-full overflow-hidden" style={{ width }}>
              {sidebarContent}
            </div>

            {/* PC Right-Edge Drag Handle */}
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="拖动调整侧边栏宽度"
              onMouseDown={startResize}
              className={`absolute top-0 right-0 w-1.5 h-full cursor-col-resize z-30 transition-colors ${
                isDragging
                  ? 'bg-[var(--accent-focus)]'
                  : 'bg-transparent hover:bg-[var(--border-default)]'
              }`}
            />
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Mobile Drawer Overlay */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="lg:hidden fixed inset-0 z-50 flex bg-[var(--bg-backdrop)]"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) onClose();
            }}
          >
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={SPRING_SHEET}
              className="w-[280px] max-w-[85vw] h-full"
            >
              {sidebarContent}
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
