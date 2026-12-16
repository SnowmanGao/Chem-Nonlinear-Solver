import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUp,
  Check,
  ChevronDown,
  ImagePlus,
  Keyboard,
  PenTool,
  Plus,
  SlidersHorizontal,
  Square,
  X,
} from 'lucide-react';
import type { SolverAlgorithm } from '../kernel/types.ts';
import { loadMathLive } from '../lib/mathliveLoader.ts';
import { SPRING_MICRO } from '../lib/motion.ts';
import {
  executeSlashCommand,
  getSlashMenuState,
  isSlashCommandText,
  type SlashExecutionResult,
  type SlashMenuItem,
} from '../lib/slashCommands.ts';
import {
  EFFORT_LABELS,
  type AppSettings,
  type EffortLevel,
  type InputMode,
  type ModelOption,
} from '../lib/types.ts';
import { HintPopover } from './HintPopover.tsx';
import { LatexDisplay } from './LatexDisplay.tsx';
import { ModeSwitcher } from './ModeSwitcher.tsx';
import { SlashCommandMenu } from './SlashCommandMenu.tsx';

interface MathfieldDomElement extends HTMLElement {
  value: string;
  getValue: (format?: string) => string;
  setValue: (value: string, options?: { silenceNotifications?: boolean }) => void;
  executeCommand: (command: string | [string, ...unknown[]]) => boolean;
  insert: (s: string) => boolean;
  focus: () => void;
  mathVirtualKeyboardPolicy?: string;
}

interface DualModeInputProps {
  mode: InputMode;
  onModeChange: (mode: InputMode) => void;
  settings: AppSettings;
  models: ModelOption[];
  isBusy: boolean;
  isEmptyStage: boolean;
  formalLatex: string;
  onFormalLatexChange: (latex: string) => void;
  naturalPrompt: string;
  onNaturalPromptChange: (text: string) => void;
  attachedImage: { dataUrl: string; mime: string; source: 'handwriting' | 'upload' } | null;
  onAttachImage: (
    img: { dataUrl: string; mime: string; source: 'handwriting' | 'upload' } | null
  ) => void;
  onOpenHandwriting: () => void;
  onSubmitFormal: (latex: string) => void;
  onSubmitNatural: (prompt: string) => void;
  onStopBusy?: () => void;
  onSlashResult: (result: SlashExecutionResult) => void;
  onOpenSettings: () => void;
  onSelectAlgorithm: (alg: SolverAlgorithm) => void;
  onSelectModel: (modelId: string) => void;
  onSelectEffort: (effort: EffortLevel) => void;
  onMathLiveProgress: (percent: number, stage: string) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'warn' | 'danger') => void;
}

const SOLVER_OPTIONS: { value: SolverAlgorithm; label: string; shortLabel: string }[] = [
  { value: 'newton', label: 'Newton · 牛顿法', shortLabel: 'Newton · 牛顿法' },
  { value: 'secant', label: 'Secant · 割线法', shortLabel: 'Secant · 割线法' },
  { value: 'wegstein', label: 'Wegstein · 韦格斯坦法', shortLabel: 'Wegstein · 韦格斯坦法' },
];

const EFFORT_OPTIONS: EffortLevel[] = ['low', 'medium', 'high'];

const FORMAL_EXAMPLES = [
  { label: '-x³ + 2x² + 3 = 0', latex: '-x^3 + 2x^2 + 3 = 0', alg: 'newton' as SolverAlgorithm },
  { label: 'sin(x) - 0.5x = 0', latex: '\\sin(x) - 0.5x = 0', alg: 'secant' as SolverAlgorithm },
  { label: 'eˣ - 3x = 0', latex: 'e^x - 3x = 0', alg: 'newton' as SolverAlgorithm },
  { label: 'x = cos(x)', latex: 'x = \\cos(x)', alg: 'wegstein' as SolverAlgorithm },
];

const NATURAL_EXAMPLES = [
  '帮我用牛顿法求 -x^3 + 2x^2 + 3 = 0 在 [-5, 5] 内的全部实根',
  '把 x^3 - x - 1 = 0 改写为韦格斯坦法可用的显式不动点形式并求解',
  '求解方程 sin(x) = 0.5x 的非零正实根',
];

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_TEXT_LEN = 2000;

export const DualModeInput: React.FC<DualModeInputProps> = ({
  mode,
  onModeChange,
  settings,
  models,
  isBusy,
  isEmptyStage,
  formalLatex,
  onFormalLatexChange,
  naturalPrompt,
  onNaturalPromptChange,
  attachedImage,
  onAttachImage,
  onOpenHandwriting,
  onSubmitFormal,
  onSubmitNatural,
  onStopBusy,
  onSlashResult,
  onOpenSettings,
  onSelectAlgorithm,
  onSelectModel,
  onSelectEffort,
  onMathLiveProgress,
  onToast,
}) => {
  const [mathLiveReady, setMathLiveReady] = useState(false);
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [solverMenuOpen, setSolverMenuOpen] = useState(false);
  const [llmMenuOpen, setLlmMenuOpen] = useState(false);
  const [formalSlashActive, setFormalSlashActive] = useState(false);
  const [formalSlashText, setFormalSlashText] = useState('');
  const [slashActiveIndex, setSlashActiveIndex] = useState(0);

  const mathFieldRef = useRef<MathfieldDomElement | null>(null);
  const formalSlashInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const plusMenuRef = useRef<HTMLDivElement | null>(null);
  const solverMenuRef = useRef<HTMLDivElement | null>(null);
  const llmMenuRef = useRef<HTMLDivElement | null>(null);

  // Lazy load MathLive when entering formal mode
  useEffect(() => {
    if (mode !== 'formal' || mathLiveReady) return;
    let active = true;
    loadMathLive(onMathLiveProgress)
      .then(() => {
        if (active) setMathLiveReady(true);
      })
      .catch(() => {
        if (active) onToast('MathLive 加载失败，已降级为 LaTeX 文本输入', 'warn');
      });
    return () => {
      active = false;
    };
  }, [mode, mathLiveReady, onMathLiveProgress, onToast]);

  // Sync external formalLatex changes into <math-field>
  useEffect(() => {
    const mf = mathFieldRef.current;
    if (!mf || !mathLiveReady) return;
    const current = typeof mf.getValue === 'function' ? mf.getValue() : mf.value;
    if (current !== formalLatex) {
      if (typeof mf.setValue === 'function') {
        mf.setValue(formalLatex, { silenceNotifications: true });
      } else {
        mf.value = formalLatex;
      }
    }
  }, [formalLatex, mathLiveReady]);

  // Bind MathLive input & empty-field "/" interception
  useEffect(() => {
    const mf = mathFieldRef.current;
    if (!mf || !mathLiveReady || mode !== 'formal') return;

    const handleInput = () => {
      const val = typeof mf.getValue === 'function' ? mf.getValue() : mf.value ?? '';
      onFormalLatexChange(val);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const val = (typeof mf.getValue === 'function' ? mf.getValue() : mf.value ?? '').trim();
      // Spec 4 & CONTRACT: In formal mode, ONLY when empty and typing '/', intercept for Slash Commands
      if (e.key === '/' && val === '' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        e.stopPropagation();
        setFormalSlashActive(true);
        setFormalSlashText('/');
        setSlashActiveIndex(0);
        requestAnimationFrame(() => {
          formalSlashInputRef.current?.focus();
        });
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (val) {
          onSubmitFormal(val);
        }
      }
    };

    mf.addEventListener('input', handleInput);
    mf.addEventListener('keydown', handleKeyDown, true);
    return () => {
      mf.removeEventListener('input', handleInput);
      mf.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [mathLiveReady, mode, onFormalLatexChange, onSubmitFormal]);

  // Close inline dropdown menus on outside click or Escape
  useEffect(() => {
    if (!plusMenuOpen && !solverMenuOpen && !llmMenuOpen) return;
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (plusMenuOpen && plusMenuRef.current && !plusMenuRef.current.contains(target)) {
        setPlusMenuOpen(false);
      }
      if (solverMenuOpen && solverMenuRef.current && !solverMenuRef.current.contains(target)) {
        setSolverMenuOpen(false);
      }
      if (llmMenuOpen && llmMenuRef.current && !llmMenuRef.current.contains(target)) {
        setLlmMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPlusMenuOpen(false);
        setSolverMenuOpen(false);
        setLlmMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [plusMenuOpen, solverMenuOpen, llmMenuOpen]);

  // Auto-resize textarea in natural mode
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [naturalPrompt, mode]);

  // Determine current slash text & menu state
  const currentSlashSource =
    mode === 'formal'
      ? formalSlashActive
        ? formalSlashText
        : ''
      : isSlashCommandText(naturalPrompt)
        ? naturalPrompt
        : '';

  const slashMenuOpen =
    (mode === 'formal' && formalSlashActive && currentSlashSource.trimStart().startsWith('/')) ||
    (mode === 'natural' && isSlashCommandText(naturalPrompt));

  const slashMenuState = useMemo(
    () => getSlashMenuState(currentSlashSource, models),
    [currentSlashSource, models]
  );

  useEffect(() => {
    setSlashActiveIndex(0);
  }, [slashMenuState.level, slashMenuState.items.length]);

  const setSlashSourceText = useCallback(
    (next: string) => {
      if (mode === 'formal') {
        if (!next.startsWith('/')) {
          setFormalSlashActive(false);
          setFormalSlashText('');
          requestAnimationFrame(() => mathFieldRef.current?.focus());
        } else {
          setFormalSlashText(next);
        }
      } else {
        onNaturalPromptChange(next);
      }
    },
    [mode, onNaturalPromptChange]
  );

  const clearSlashState = useCallback(() => {
    if (mode === 'formal') {
      setFormalSlashActive(false);
      setFormalSlashText('');
      requestAnimationFrame(() => mathFieldRef.current?.focus());
    } else {
      onNaturalPromptChange('');
    }
  }, [mode, onNaturalPromptChange]);

  const runSlashCommand = useCallback(
    (raw: string) => {
      const res = executeSlashCommand(raw, mode, models);
      if (res.kind === 'open_sub_menu') {
        setSlashSourceText(res.nextInput);
        return;
      }
      onSlashResult(res);
      clearSlashState();
    },
    [mode, models, onSlashResult, clearSlashState, setSlashSourceText]
  );

  const handleSelectSlashItem = useCallback(
    (item: SlashMenuItem) => {
      if (item.hasChildren && !item.executeImmediately) {
        setSlashSourceText(item.insertText);
        return;
      }
      runSlashCommand(item.insertText);
    },
    [runSlashCommand, setSlashSourceText]
  );

  const handleSlashKeyDown = (e: React.KeyboardEvent): boolean => {
    if (!slashMenuOpen) return false;
    const count = slashMenuState.items.length;

    if (e.key === 'Escape') {
      e.preventDefault();
      clearSlashState();
      return true;
    }
    if (e.key === 'ArrowDown' && count > 0) {
      e.preventDefault();
      setSlashActiveIndex((prev) => (prev + 1) % count);
      return true;
    }
    if (e.key === 'ArrowUp' && count > 0) {
      e.preventDefault();
      setSlashActiveIndex((prev) => (prev - 1 + count) % count);
      return true;
    }
    if (e.key === 'Tab' && count > 0) {
      e.preventDefault();
      const item = slashMenuState.items[slashActiveIndex];
      if (item) {
        setSlashSourceText(item.insertText);
      }
      return true;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const raw = currentSlashSource;
      const trimmedEnd = raw.trimStart().trimEnd();
      const item = slashMenuState.items[slashActiveIndex];
      const isExactPrefixOfActive =
        item &&
        item.insertText.trimEnd().toLowerCase() !== trimmedEnd.toLowerCase() &&
        item.label.toLowerCase().startsWith(trimmedEnd.toLowerCase()) &&
        !trimmedEnd.includes(' ');

      if (isExactPrefixOfActive && item.hasChildren) {
        setSlashSourceText(item.insertText);
      } else if (
        slashMenuState.level === 2 &&
        item &&
        trimmedEnd.split(/\s+/).length >= 2 &&
        item.insertText.toLowerCase().startsWith(trimmedEnd.toLowerCase())
      ) {
        handleSelectSlashItem(item);
      } else {
        runSlashCommand(raw);
      }
      return true;
    }
    return false;
  };

  const handleSubmit = () => {
    if (isBusy) {
      onStopBusy?.();
      return;
    }
    if (slashMenuOpen) {
      runSlashCommand(currentSlashSource);
      return;
    }
    if (mode === 'formal') {
      if (!formalLatex.trim()) {
        onToast('请输入待求解方程', 'warn');
        return;
      }
      onSubmitFormal(formalLatex);
    } else {
      const trimmed = naturalPrompt.trim();
      if (!trimmed && !attachedImage) {
        onToast('请输入方程描述，或附带手写公式 / 图片', 'warn');
        return;
      }
      if (trimmed.length > MAX_TEXT_LEN) {
        onToast(`文本输入不能超过 ${MAX_TEXT_LEN} 字`, 'danger');
        return;
      }
      const finalPrompt = trimmed || '请帮我求解以下手写方程';
      if (!trimmed && attachedImage) {
        onNaturalPromptChange(finalPrompt);
      }
      onSubmitNatural(finalPrompt);
    }
  };

  const handleUploadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onToast('仅支持上传图片文件（PNG / JPG / WebP）', 'danger');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      onToast('上传图片不能超过 2MB', 'danger');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onAttachImage({
          dataUrl: reader.result,
          mime: file.type,
          source: 'upload',
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const insertLatexSnippet = (snippet: string) => {
    const mf = mathFieldRef.current;
    if (mf && typeof mf.insert === 'function') {
      mf.insert(snippet);
      mf.focus();
      const val = typeof mf.getValue === 'function' ? mf.getValue() : mf.value ?? '';
      onFormalLatexChange(val);
    } else {
      onFormalLatexChange(`${formalLatex}${snippet}`);
    }
    setPlusMenuOpen(false);
  };

  const toggleVirtualKeyboard = () => {
    const mf = mathFieldRef.current;
    if (mf && typeof mf.executeCommand === 'function') {
      mf.focus();
      mf.executeCommand('toggleVirtualKeyboard');
    } else {
      onToast('公式编辑器正在加载中…');
    }
  };

  const currentSolverMeta =
    SOLVER_OPTIONS.find((s) => s.value === settings.algorithm) ?? SOLVER_OPTIONS[0];
  const currentModelLabel =
    models.find((m) => m.id === settings.llmModel)?.label ?? settings.llmModel;

  return (
    <div className="w-full flex flex-col items-center gap-3.5">
      {/* Formal | Natural Pill Switcher (Glides up into Header center once conversation starts) */}
      {isEmptyStage && (
        <ModeSwitcher
          mode={mode}
          onModeChange={(tab) => {
            setFormalSlashActive(false);
            setFormalSlashText('');
            onModeChange(tab);
          }}
        />
      )}

      {/* Unified Single-Border Composer Shell */}
      <div className="relative w-full">
        {/* Slash Command Floating Overlay */}
        <SlashCommandMenu
          open={slashMenuOpen}
          menuState={slashMenuState}
          activeIndex={slashActiveIndex}
          onSelect={handleSelectSlashItem}
          onHoverIndex={setSlashActiveIndex}
          onBackToRoot={() => setSlashSourceText('/')}
        />

        {/* Hidden file input for Natural mode image upload */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={handleUploadFile}
        />

        <div className="pill-input-shell w-full flex flex-col">
          {/* Attached Image / Handwriting Preview Chip in Natural Mode */}
          <AnimatePresence>
            {mode === 'natural' && attachedImage && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                className="flex items-center gap-2.5 px-4 pt-3 pb-1"
              >
                <div className="relative inline-flex items-center gap-2 p-1.5 pr-3 rounded-[12px] bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                  <img
                    src={attachedImage.dataUrl}
                    alt="附带公式图像"
                    className="w-12 h-10 object-contain rounded-[8px] bg-[#FFFFFF] border border-[var(--border-subtle)]"
                  />
                  <span className="text-[length:var(--text-label)] font-semibold text-[var(--ink-secondary)]">
                    {attachedImage.source === 'handwriting' ? '手写公式 PNG' : '上传图片'}
                  </span>
                  <button
                    type="button"
                    aria-label="移除图片"
                    onClick={() => onAttachImage(null)}
                    className="ml-1 w-5 h-5 rounded-full bg-[var(--bg-inverted)] text-[var(--ink-inverted)] flex items-center justify-center hover:bg-[var(--bg-inverted-hover)]"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Row 1: Full-Width Formula / Natural Input Area (Zero Inner Borders) */}
          <div className="w-full px-4 pt-3 pb-1.5">
            <div className="w-full min-h-[var(--composer-input-min-height)] flex items-center">
              <AnimatePresence mode="wait">
                {mode === 'formal' ? (
                  <motion.div
                    key="formal-input"
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.14 }}
                    className="w-full min-h-[var(--composer-input-min-height)] flex items-center"
                  >
                    {formalSlashActive ? (
                      <input
                        ref={formalSlashInputRef}
                        type="text"
                        value={formalSlashText}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (!val.startsWith('/')) {
                            setFormalSlashActive(false);
                            setFormalSlashText('');
                            onFormalLatexChange(val);
                            requestAnimationFrame(() => mathFieldRef.current?.focus());
                          } else {
                            setFormalSlashText(val);
                          }
                        }}
                        onKeyDown={(e) => {
                          handleSlashKeyDown(e);
                        }}
                        placeholder="/mode, /solver, /llm..."
                        className="w-full h-[var(--composer-input-min-height)] bg-transparent border-0 outline-none shadow-none font-mono-tabular text-[length:var(--text-body)] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] py-0"
                      />
                    ) : mathLiveReady ? (
                      <div className="relative w-full min-h-[var(--composer-input-min-height)] flex items-center">
                        {!formalLatex.trim() && (
                          <span
                            aria-hidden="true"
                            className="pointer-events-none select-none absolute inset-y-0 left-0 right-0 flex items-center text-[length:var(--text-body)] text-[var(--ink-muted)] truncate"
                          >
                            输入方程，如 -x³ + 2x² + 3 = 0
                          </span>
                        )}
                        <math-field
                          ref={mathFieldRef as React.RefObject<never>}
                          math-virtual-keyboard-policy="manual"
                          smart-fence="true"
                          smart-superscript="true"
                          style={{
                            minHeight: 'var(--composer-input-min-height)',
                            display: 'block',
                            padding: 0,
                          }}
                        />
                      </div>
                    ) : (
                      <input
                        type="text"
                        value={formalLatex}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === '/') {
                            setFormalSlashActive(true);
                            setFormalSlashText('/');
                            requestAnimationFrame(() => formalSlashInputRef.current?.focus());
                          } else {
                            onFormalLatexChange(val);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && formalLatex.trim()) {
                            e.preventDefault();
                            onSubmitFormal(formalLatex);
                          }
                        }}
                        placeholder="输入 LaTeX 方程，如 -x^3 + 2x^2 + 3 = 0 或 / 指令"
                        className="w-full h-[var(--composer-input-min-height)] bg-transparent border-0 outline-none shadow-none font-mono-tabular text-[length:var(--text-body)] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] py-0"
                      />
                    )}
                  </motion.div>
                ) : (
                  <motion.div
                    key="natural-input"
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.14 }}
                    className="w-full min-h-[var(--composer-input-min-height)] flex items-center"
                  >
                    <textarea
                      ref={textareaRef}
                      rows={1}
                      value={naturalPrompt}
                      onChange={(e) => onNaturalPromptChange(e.target.value)}
                      onKeyDown={(e) => {
                        if (handleSlashKeyDown(e)) return;
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleSubmit();
                        }
                      }}
                      placeholder={
                        attachedImage
                          ? '请帮我求解以下手写方程'
                          : '用自然语言描述方程、附带手写草图，或键入 / 指令'
                      }
                      className="w-full resize-none bg-transparent border-0 outline-none shadow-none text-[length:var(--text-body)] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] py-1 leading-snug"
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* Row 2: Inner Toolbar Below Formula/Text Field (Inside Composer Box) */}
          <div className="flex flex-nowrap items-center justify-between gap-2 px-3 pb-2.5 pt-1">
            {/* Left Controls: +, Solver Selector, LLM Model & Effort (Single-Line, Adaptive Width) */}
            <div className="flex flex-nowrap items-center gap-1.5 min-w-0 flex-1">
              {/* + Menu Button */}
              <div ref={plusMenuRef} className="relative shrink-0">
                <button
                  type="button"
                  aria-label="更多输入操作"
                  onClick={() => {
                    setPlusMenuOpen((v) => !v);
                    setSolverMenuOpen(false);
                    setLlmMenuOpen(false);
                  }}
                  className="w-8 h-8 flex items-center justify-center rounded-full bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors"
                >
                  <Plus className="w-4 h-4" />
                </button>

                <AnimatePresence>
                  {plusMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.96 }}
                      transition={SPRING_MICRO}
                      className="absolute left-0 bottom-[calc(100%+10px)] z-40 w-max min-w-[244px] max-w-[calc(100vw-2rem)] rounded-[16px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-1.5"
                      style={{ boxShadow: 'var(--shadow-popover)' }}
                    >
                      {mode === 'formal' ? (
                        <div className="flex flex-col gap-0.5">
                          <div className="px-2.5 py-1 text-[length:var(--text-popover-heading)] font-semibold tracking-[0.06em] uppercase text-[var(--ink-muted)]">
                            快捷数学结构
                          </div>
                          <div className="grid grid-cols-3 gap-1 px-1.5 pb-1.5">
                            {[
                              { label: 'a/b', tex: '\\frac{#0}{#?}' },
                              { label: '√x', tex: '\\sqrt{#0}' },
                              { label: 'xⁿ', tex: '^{#0}' },
                              { label: 'sin', tex: '\\sin(#0)' },
                              { label: 'cos', tex: '\\cos(#0)' },
                              { label: 'eˣ', tex: 'e^{#0}' },
                            ].map((s) => (
                              <button
                                key={s.label}
                                type="button"
                                onClick={() => insertLatexSnippet(s.tex)}
                                className="px-2 py-1.5 rounded-[8px] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] font-mono-tabular text-[length:var(--text-popover-item)] font-semibold text-[var(--ink-primary)]"
                              >
                                {s.label}
                              </button>
                            ))}
                          </div>
                          <div className="border-t border-[var(--border-subtle)] my-1" />
                          <button
                            type="button"
                            onClick={() => {
                              setPlusMenuOpen(false);
                              setFormalSlashActive(true);
                              setFormalSlashText('/');
                              requestAnimationFrame(() => formalSlashInputRef.current?.focus());
                            }}
                            className="flex items-center justify-between px-2.5 py-2 rounded-[10px] text-[length:var(--text-popover-item)] text-[var(--ink-primary)] hover:bg-[var(--bg-surface)]"
                          >
                            <span>斜杠指令面板</span>
                            <kbd className="font-mono-tabular text-[length:var(--text-popover-heading)] text-[var(--ink-muted)]">
                              /
                            </kbd>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPlusMenuOpen(false);
                              onOpenSettings();
                            }}
                            className="flex items-center gap-2 px-2.5 py-2 rounded-[10px] text-[length:var(--text-popover-item)] text-[var(--ink-primary)] hover:bg-[var(--bg-surface)]"
                          >
                            <SlidersHorizontal className="w-4 h-4 text-[var(--ink-secondary)]" />
                            <span>打开系统设置</span>
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-col gap-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setPlusMenuOpen(false);
                              onOpenHandwriting();
                            }}
                            className="flex items-center gap-2.5 px-2.5 py-2 rounded-[10px] text-[length:var(--text-popover-item)] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-surface)]"
                          >
                            <PenTool className="w-4 h-4 text-[var(--ink-secondary)]" />
                            <span>打开手写公式画板</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPlusMenuOpen(false);
                              fileInputRef.current?.click();
                            }}
                            className="flex items-center gap-2.5 px-2.5 py-2 rounded-[10px] text-[length:var(--text-popover-item)] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-surface)]"
                          >
                            <ImagePlus className="w-4 h-4 text-[var(--ink-secondary)]" />
                            <span>上传公式图片 (≤2MB)</span>
                          </button>
                          <div className="border-t border-[var(--border-subtle)] my-1" />
                          <div className="px-2.5 py-1 text-[length:var(--text-popover-heading)] font-semibold tracking-[0.06em] uppercase text-[var(--ink-muted)]">
                            快捷自然语言示例
                          </div>
                          {NATURAL_EXAMPLES.map((ex, i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() => {
                                onNaturalPromptChange(ex);
                                setPlusMenuOpen(false);
                                textareaRef.current?.focus();
                              }}
                              className="px-2.5 py-1.5 rounded-[10px] text-left text-[length:var(--text-popover-item)] text-[var(--ink-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--ink-primary)] truncate"
                            >
                              {ex}
                            </button>
                          ))}
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Solver Algorithm Selector Pill (Adaptive Width, Single-Line) */}
              <div ref={solverMenuRef} className="relative flex items-center gap-1 min-w-0 shrink">
                <button
                  type="button"
                  onClick={() => {
                    setSolverMenuOpen((v) => !v);
                    setPlusMenuOpen(false);
                    setLlmMenuOpen(false);
                  }}
                  className="inline-flex items-center gap-1.5 min-w-0 max-w-full h-[var(--composer-pill-height)] px-3 rounded-full bg-[var(--bg-surface)] text-[length:var(--text-popover-pill)] font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors whitespace-nowrap"
                >
                  <span className="truncate">{currentSolverMeta.shortLabel}</span>
                  <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[var(--ink-secondary)]" />
                </button>

                {settings.algorithm === 'wegstein' && mode === 'formal' && (
                  <span className="shrink-0">
                    <HintPopover
                      label="韦格斯坦法显式要求"
                      content="形式模式选中韦格斯坦法时，方程必须写为显式不动点形式 x = g(x)（左侧仅含 x）。若为隐式方程，可手动改写或切至 Natural 模式由 AI 辅助改写并确认。"
                    />
                  </span>
                )}

                <AnimatePresence>
                  {solverMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.96 }}
                      transition={SPRING_MICRO}
                      className="absolute left-0 bottom-[calc(100%+10px)] z-40 w-max min-w-[196px] max-w-[calc(100vw-2rem)] rounded-[14px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-1.5"
                      style={{ boxShadow: 'var(--shadow-popover)' }}
                    >
                      <div className="px-2.5 py-1 text-[length:var(--text-popover-heading)] font-semibold tracking-[0.06em] uppercase text-[var(--ink-muted)] whitespace-nowrap">
                        迭代求解算法
                      </div>
                      {SOLVER_OPTIONS.map((opt) => {
                        const selected = settings.algorithm === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => {
                              onSelectAlgorithm(opt.value);
                              setSolverMenuOpen(false);
                            }}
                            className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[9px] text-[length:var(--text-popover-item)] font-semibold whitespace-nowrap transition-colors ${
                              selected
                                ? 'bg-[var(--bg-inverted)] text-[var(--ink-inverted)]'
                                : 'text-[var(--ink-primary)] hover:bg-[var(--bg-surface)]'
                            }`}
                          >
                            <span>{opt.label}</span>
                            {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                          </button>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* LLM Model & Effort Selector Pill (Adaptive Width, Single-Line) */}
              <div ref={llmMenuRef} className="relative min-w-0 shrink">
                <button
                  type="button"
                  onClick={() => {
                    setLlmMenuOpen((v) => !v);
                    setPlusMenuOpen(false);
                    setSolverMenuOpen(false);
                  }}
                  className="inline-flex items-center gap-1.5 min-w-0 max-w-full h-[var(--composer-pill-height)] px-3 rounded-full bg-[var(--bg-surface)] text-[length:var(--text-popover-pill)] font-semibold text-[var(--ink-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--ink-primary)] transition-colors whitespace-nowrap"
                >
                  <span className="truncate">{currentModelLabel}</span>
                  <span className="inline-flex items-center gap-1 shrink-0">
                    <span className="text-[var(--ink-muted)]">·</span>
                    <span>{EFFORT_LABELS[settings.llmEffort]}</span>
                    <ChevronDown className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
                  </span>
                </button>

                <AnimatePresence>
                  {llmMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.96 }}
                      transition={SPRING_MICRO}
                      className="absolute left-0 bottom-[calc(100%+10px)] z-40 w-max min-w-[232px] max-w-[calc(100vw-2rem)] rounded-[16px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-2 flex flex-col gap-2"
                      style={{ boxShadow: 'var(--shadow-popover)' }}
                    >
                      <div className="flex flex-col gap-0.5">
                        <div className="px-2 py-0.5 text-[length:var(--text-popover-heading)] font-semibold tracking-[0.06em] uppercase text-[var(--ink-muted)]">
                          LLM 模型
                        </div>
                        {models.map((m) => {
                          const selected = settings.llmModel === m.id;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => onSelectModel(m.id)}
                              className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[9px] text-left text-[length:var(--text-popover-item)] font-semibold whitespace-nowrap transition-colors ${
                                selected
                                  ? 'bg-[var(--bg-inverted)] text-[var(--ink-inverted)]'
                                  : 'text-[var(--ink-primary)] hover:bg-[var(--bg-surface)]'
                              }`}
                            >
                              <span className="truncate">{m.label}</span>
                              {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                            </button>
                          );
                        })}
                      </div>

                      <div className="border-t border-[var(--border-subtle)] pt-2 flex flex-col gap-1">
                        <div className="px-2 py-0.5 text-[length:var(--text-popover-heading)] font-semibold tracking-[0.06em] uppercase text-[var(--ink-muted)]">
                          推理深度
                        </div>
                        <div className="grid grid-cols-3 gap-1 p-1 rounded-[10px] bg-[var(--bg-surface)]">
                          {EFFORT_OPTIONS.map((lvl) => (
                            <button
                              key={lvl}
                              type="button"
                              onClick={() => onSelectEffort(lvl)}
                              className={`py-1 rounded-[7px] text-[length:var(--text-popover-pill)] font-bold whitespace-nowrap transition-colors ${
                                settings.llmEffort === lvl
                                  ? 'bg-[var(--bg-inverted)] text-[var(--ink-inverted)]'
                                  : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)]'
                              }`}
                            >
                              {EFFORT_LABELS[lvl]}
                            </button>
                          ))}
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {/* Right Action Group: Mode Shortcut + Solid Black Submit */}
            <div className="flex items-center gap-1.5 shrink-0 ml-auto">
              {mode === 'formal' ? (
                <button
                  type="button"
                  aria-label="切换数学虚拟键盘"
                  title="数学虚拟键盘"
                  onClick={toggleVirtualKeyboard}
                  className="flex items-center justify-center rounded-full bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--ink-primary)] transition-colors"
                  style={{
                    width: 'var(--input-action-size)',
                    height: 'var(--input-action-size)',
                  }}
                >
                  <Keyboard className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  aria-label="打开手写画板"
                  title="手写公式画板"
                  onClick={onOpenHandwriting}
                  className="flex items-center justify-center rounded-full bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--ink-primary)] transition-colors"
                  style={{
                    width: 'var(--input-action-size)',
                    height: 'var(--input-action-size)',
                  }}
                >
                  <PenTool className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                aria-label={isBusy ? '停止' : '开始求解'}
                onClick={handleSubmit}
                className="btn-primary-solid flex items-center justify-center shrink-0"
                style={{
                  width: 'var(--input-action-size)',
                  height: 'var(--input-action-size)',
                }}
              >
                {isBusy ? (
                  <Square className="w-3.5 h-3.5 fill-current" />
                ) : (
                  <ArrowUp className="w-4 h-4 stroke-[2.5]" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Example Equation Pills Below Composer (Rendered LaTeX, Empty Stage Only) */}
      {isEmptyStage && (
        <div className="w-full flex flex-wrap items-center justify-center gap-2">
          {FORMAL_EXAMPLES.map((ex) => (
            <button
              key={ex.label}
              type="button"
              onClick={() => {
                onModeChange('formal');
                onSelectAlgorithm(ex.alg);
                onFormalLatexChange(ex.latex);
              }}
              className="inline-flex items-center px-3.5 py-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[length:var(--text-ui)] text-[var(--ink-secondary)] hover:border-[var(--border-default)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer select-none"
            >
              <LatexDisplay latex={ex.latex} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
