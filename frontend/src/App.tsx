import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  PanelLeft,
  Presentation,
  QrCode,
  Sparkles,
} from 'lucide-react';
import {
  compileExplicitFixedPointLatex,
  compileImplicitLatex,
} from './kernel/expression.ts';
import { solveMultiRoot } from './kernel/multiRoot.ts';
import type { SolverAlgorithm } from './kernel/types.ts';
import {
  analyzeNaturalEquation,
  confirmAiCandidate,
  fetchGatewayHealth,
  GatewayApiError,
} from './lib/api.ts';
import { SPRING_MICRO, SPRING_SNAPPY } from './lib/motion.ts';
import type { SlashExecutionResult } from './lib/slashCommands.ts';
import {
  createNewSession,
  createRunId,
  loadActiveSessionId,
  loadSessions,
  loadSettings,
  loadSidebarWidth,
  saveActiveSessionId,
  saveSessions,
  saveSettings,
  saveSidebarWidth,
} from './lib/storage.ts';
import {
  DEFAULT_MODELS,
  type AiCandidate,
  type AppSettings,
  type GatewayHealthResponse,
  type InputMode,
  type ModelOption,
  type SessionRecord,
  type SolveRunRecord,
  type ToastMessage,
} from './lib/types.ts';
import { AiConfirmCard } from './components/AiConfirmCard.tsx';
import { DualModeInput } from './components/DualModeInput.tsx';
import { EditorialHero } from './components/EditorialHero.tsx';
import { HandwritingModal } from './components/HandwritingModal.tsx';
import { LatexDisplay } from './components/LatexDisplay.tsx';
import { MatrixPanel } from './components/MatrixPanel.tsx';
import { ModeSwitcher } from './components/ModeSwitcher.tsx';
import {
  ModeTransitionOverlay,
  type ModeTransitionEvent,
} from './components/ModeTransitionOverlay.tsx';
import { QrModal } from './components/QrModal.tsx';
import { SettingsModal } from './components/SettingsModal.tsx';
import { Sidebar } from './components/Sidebar.tsx';

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [sessions, setSessions] = useState<SessionRecord[]>(() => loadSessions());
  const [activeSessionId, setActiveSessionId] = useState<string>(() =>
    loadActiveSessionId(loadSessions())
  );

  const [mode, setMode] = useState<InputMode>('formal');
  const [modeTransition, setModeTransition] = useState<ModeTransitionEvent | null>(null);
  const modeTransitionSeqRef = useRef(0);

  const handleModeChange = useCallback((nextMode: InputMode) => {
    setMode((prev) => {
      if (prev === nextMode) return prev;
      modeTransitionSeqRef.current += 1;
      setModeTransition({
        id: modeTransitionSeqRef.current,
        target: nextMode,
      });
      return nextMode;
    });
  }, []);

  const handleModeTransitionComplete = useCallback((id: number) => {
    setModeTransition((prev) => (prev && prev.id === id ? null : prev));
  }, []);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const initSettings = loadSettings();
    if (initSettings.presentationMode) return false;
    return window.innerWidth >= 1024;
  });
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => loadSidebarWidth());
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    saveSidebarWidth(sidebarWidth);
  }, [sidebarWidth]);

  const [formalLatex, setFormalLatex] = useState<string>('');
  const [naturalPrompt, setNaturalPrompt] = useState<string>('');
  const [attachedImage, setAttachedImage] = useState<{
    dataUrl: string;
    mime: string;
    source: 'handwriting' | 'upload';
  } | null>(null);

  const [handwritingOpen, setHandwritingOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

  // Lazy-loading progress bar state (MathLive & ComputeEngine)
  const [bundleProgress, setBundleProgress] = useState<{
    visible: boolean;
    percent: number;
    stage: string;
  }>({ visible: false, percent: 0, stage: '' });
  const progressTimerRef = useRef<number | null>(null);

  // Gateway health & models
  const [gatewayHealth, setGatewayHealth] = useState<GatewayHealthResponse | null>(null);
  const [gatewayStatus, setGatewayStatus] = useState<'checking' | 'online' | 'offline'>('checking');
  const [models, setModels] = useState<ModelOption[]>(DEFAULT_MODELS);

  // Toasts (solid inverted black pills)
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const abortControllerRef = useRef<AbortController | null>(null);
  const bottomAnchorRef = useRef<HTMLDivElement | null>(null);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? sessions[0],
    [sessions, activeSessionId]
  );

  const scrollToBottom = useCallback(() => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        bottomAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
      });
    });
  }, []);

  // Auto-scroll to newest run / AI confirmation card / Matrix Panel
  const latestRun = activeSession.runs[activeSession.runs.length - 1];
  const latestRunKey = latestRun
    ? `${latestRun.id}:${latestRun.status}:${latestRun.replayNonce ?? 0}`
    : '';
  useEffect(() => {
    if (!latestRunKey) return;
    scrollToBottom();
  }, [latestRunKey, scrollToBottom]);

  const pushToast = useCallback(
    (text: string, tone: ToastMessage['tone'] = 'default') => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 2800);
    },
    []
  );

  const handleBundleProgress = useCallback((percent: number, stage: string) => {
    if (progressTimerRef.current) {
      window.clearTimeout(progressTimerRef.current);
      progressTimerRef.current = null;
    }
    setBundleProgress({ visible: true, percent, stage });
    if (percent >= 100) {
      progressTimerRef.current = window.setTimeout(() => {
        setBundleProgress((prev) => ({ ...prev, visible: false }));
      }, 450);
    }
  }, []);

  // Persist settings & apply [data-presentation="true"]
  useEffect(() => {
    saveSettings(settings);
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute(
        'data-presentation',
        settings.presentationMode ? 'true' : 'false'
      );
    }
  }, [settings]);

  // Auto-collapse sidebar when entering presentation mode
  useEffect(() => {
    if (settings.presentationMode) {
      setSidebarOpen(false);
    }
  }, [settings.presentationMode]);

  // Alt + P shortcut to toggle Presentation Mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === 'p' || e.key === 'P')) {
        e.preventDefault();
        setSettings((prev) => {
          const next = !prev.presentationMode;
          pushToast(next ? '已开启演示模式 (Alt+P)' : '已退出演示模式');
          return { ...prev, presentationMode: next };
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pushToast]);

  // Persist sessions & activeSessionId
  useEffect(() => {
    saveSessions(sessions);
  }, [sessions]);

  useEffect(() => {
    saveActiveSessionId(activeSessionId);
  }, [activeSessionId]);

  // Check FastAPI gateway health
  const checkGateway = useCallback(async () => {
    setGatewayStatus('checking');
    try {
      const health = await fetchGatewayHealth(settings.gatewayUrl);
      setGatewayHealth(health);
      setGatewayStatus('online');
      if (Array.isArray(health.models) && health.models.length > 0) {
        setModels(health.models);
      }
    } catch {
      setGatewayHealth(null);
      setGatewayStatus('offline');
    }
  }, [settings.gatewayUrl]);

  useEffect(() => {
    checkGateway();
  }, [checkGateway]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  // Session mutations
  const mutateSession = useCallback(
    (sessionId: string, updater: (session: SessionRecord) => SessionRecord) => {
      setSessions((prev) => {
        const updated = prev.map((s) => (s.id === sessionId ? updater(s) : s));
        return updated.sort((a, b) => b.updatedAt - a.updatedAt);
      });
    },
    []
  );

  const handleCreateSession = useCallback(() => {
    const fresh = createNewSession(mode);
    setSessions((prev) => [fresh, ...prev]);
    setActiveSessionId(fresh.id);
    setFormalLatex('');
    setNaturalPrompt('');
    setAttachedImage(null);
  }, [mode]);

  const handleRenameSession = useCallback((id: string, title: string) => {
    setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, title } : s)));
  }, []);

  const handleDeleteSession = useCallback(
    (id: string) => {
      setSessions((prev) => {
        const remaining = prev.filter((s) => s.id !== id);
        if (remaining.length === 0) {
          const fresh = createNewSession(mode);
          setActiveSessionId(fresh.id);
          return [fresh];
        }
        if (id === activeSessionId) {
          setActiveSessionId(remaining[0].id);
        }
        return remaining;
      });
    },
    [activeSessionId, mode]
  );

  // Execute Browser Kernel Solve (Shared by Formal mode & Confirmed Natural mode)
  const executeKernelSolve = useCallback(
    async (
      sessionId: string,
      runId: string,
      latex: string,
      algorithm: SolverAlgorithm,
      interval: [number, number],
      x0?: number | null
    ) => {
      setIsBusy(true);
      try {
        if (algorithm === 'wegstein') {
          const compiled = await compileExplicitFixedPointLatex(latex, handleBundleProgress);
          if (!compiled.ok) {
            mutateSession(sessionId, (s) => ({
              ...s,
              updatedAt: Date.now(),
              lastStatus: 'failed',
              runs: s.runs.map((r) =>
                r.id === runId
                  ? {
                      ...r,
                      status: 'error',
                      error: {
                        code: compiled.errorCode,
                        message: compiled.message,
                        canSwitchToNatural: compiled.errorCode === 'REQUIRES_EXPLICIT_FIXED_POINT',
                      },
                    }
                  : r
              ),
            }));
            return;
          }

          const result = solveMultiRoot({
            algorithm: 'wegstein',
            g: compiled.g,
            f: compiled.f,
            interval,
            gridCount: settings.gridCount,
            x0: x0 ?? null,
            enablePolish: settings.enablePolish,
            solverConfig: {
              tolerance: settings.tolerance,
              maxIter: settings.maxIter,
            },
          });

          mutateSession(sessionId, (s) => ({
            ...s,
            updatedAt: Date.now(),
            solveCount: s.solveCount + 1,
            lastStatus: result.roots.length > 0 ? 'converged' : 'failed',
            runs: s.runs.map((r) =>
              r.id === runId
                ? {
                    ...r,
                    status: 'done',
                    result,
                    error: undefined,
                    replayNonce: Date.now(),
                  }
                : r
            ),
          }));
        } else {
          const compiled = await compileImplicitLatex(latex, handleBundleProgress);
          if (!compiled.ok) {
            mutateSession(sessionId, (s) => ({
              ...s,
              updatedAt: Date.now(),
              lastStatus: 'failed',
              runs: s.runs.map((r) =>
                r.id === runId
                  ? {
                      ...r,
                      status: 'error',
                      error: {
                        code: compiled.errorCode,
                        message: compiled.message,
                      },
                    }
                  : r
              ),
            }));
            return;
          }

          const result = solveMultiRoot({
            algorithm,
            f: compiled.f,
            df: compiled.df,
            interval,
            gridCount: settings.gridCount,
            x0: x0 ?? null,
            enablePolish: settings.enablePolish,
            solverConfig: {
              tolerance: settings.tolerance,
              maxIter: settings.maxIter,
            },
          });

          mutateSession(sessionId, (s) => ({
            ...s,
            updatedAt: Date.now(),
            solveCount: s.solveCount + 1,
            lastStatus: result.roots.length > 0 ? 'converged' : 'failed',
            runs: s.runs.map((r) =>
              r.id === runId
                ? {
                    ...r,
                    status: 'done',
                    result,
                    error: undefined,
                    replayNonce: Date.now(),
                  }
                : r
            ),
          }));
        }
      } finally {
        setIsBusy(false);
      }
    },
    [
      handleBundleProgress,
      mutateSession,
      settings.enablePolish,
      settings.gridCount,
      settings.maxIter,
      settings.tolerance,
    ]
  );

  // Formal Mode Submit
  const handleSubmitFormal = useCallback(
    async (latex: string) => {
      const cleaned = latex.trim();
      if (!cleaned) return;
      const runId = createRunId();
      const sessionId = activeSession.id;

      const newRun: SolveRunRecord = {
        id: runId,
        timestamp: Date.now(),
        mode: 'formal',
        latex: cleaned,
        algorithm: settings.algorithm,
        interval: settings.interval,
        status: 'solving',
      };

      mutateSession(sessionId, (s) => ({
        ...s,
        title: s.runs.length === 0 ? cleaned.slice(0, 32) : s.title,
        updatedAt: Date.now(),
        lastMode: 'formal',
        lastStatus: 'pending',
        runs: [...s.runs, newRun],
      }));

      await executeKernelSolve(sessionId, runId, cleaned, settings.algorithm, settings.interval);
    },
    [activeSession.id, executeKernelSolve, mutateSession, settings.algorithm, settings.interval]
  );

  // Natural Mode Submit (Calls FastAPI /api/ai/analyze -> Always awaits user confirmation)
  const handleSubmitNatural = useCallback(
    async (promptText: string) => {
      const runId = createRunId();
      const sessionId = activeSession.id;
      const currentImg = attachedImage;

      const newRun: SolveRunRecord = {
        id: runId,
        timestamp: Date.now(),
        mode: 'natural',
        prompt: promptText,
        imageDataUrl: currentImg?.dataUrl,
        algorithm: settings.algorithm,
        interval: settings.interval,
        status: 'analyzing',
      };

      mutateSession(sessionId, (s) => ({
        ...s,
        title: s.runs.length === 0 ? promptText.slice(0, 28) : s.title,
        updatedAt: Date.now(),
        lastMode: 'natural',
        lastStatus: 'pending',
        runs: [...s.runs, newRun],
      }));

      setNaturalPrompt('');
      setAttachedImage(null);
      setIsBusy(true);

      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const res = await analyzeNaturalEquation(
          settings.gatewayUrl,
          {
            session_id: sessionId,
            prompt: promptText,
            model: settings.llmModel,
            effort: settings.llmEffort,
            preferred_solver: settings.algorithm,
            image_base64: currentImg?.dataUrl,
            image_mime: currentImg?.mime,
          },
          controller.signal
        );

        const isInvalid = res.clarity === 'invalid' || res.candidates.length === 0;
        mutateSession(sessionId, (s) => ({
          ...s,
          updatedAt: Date.now(),
          lastStatus: isInvalid ? 'failed' : 'pending',
          runs: s.runs.map((r) =>
            r.id === runId
              ? {
                  ...r,
                  status: isInvalid ? 'done' : 'awaiting_confirm',
                  aiResponse: res,
                }
              : r
          ),
        }));
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          mutateSession(sessionId, (s) => ({
            ...s,
            runs: s.runs.map((r) =>
              r.id === runId
                ? {
                    ...r,
                    status: 'error',
                    error: { code: 'ABORTED', message: '已中止 AI 分析请求。' },
                  }
                : r
            ),
          }));
        } else if (err instanceof GatewayApiError) {
          const isQuota = err.errorCode === 'QUOTA_EXCEEDED';
          mutateSession(sessionId, (s) => ({
            ...s,
            updatedAt: Date.now(),
            lastStatus: 'failed',
            runs: s.runs.map((r) =>
              r.id === runId
                ? {
                    ...r,
                    status: 'error',
                    error: {
                      code: err.errorCode,
                      message: isQuota
                        ? 'AI 体验额度已满，可继续使用形式语言模式'
                        : err.message,
                      canSwitchToFormal: isQuota || err.errorCode === 'NETWORK_ERROR',
                    },
                  }
                : r
            ),
          }));
        } else {
          mutateSession(sessionId, (s) => ({
            ...s,
            updatedAt: Date.now(),
            lastStatus: 'failed',
            runs: s.runs.map((r) =>
              r.id === runId
                ? {
                    ...r,
                    status: 'error',
                    error: {
                      code: 'UNKNOWN_ERROR',
                      message: err instanceof Error ? err.message : 'AI 分析失败',
                      canSwitchToFormal: true,
                    },
                  }
                : r
            ),
          }));
        }
      } finally {
        abortControllerRef.current = null;
        setIsBusy(false);
        checkGateway();
      }
    },
    [
      activeSession.id,
      attachedImage,
      checkGateway,
      mutateSession,
      settings.algorithm,
      settings.gatewayUrl,
      settings.interval,
      settings.llmEffort,
      settings.llmModel,
    ]
  );

  // Handle User Confirmation on AI Card -> POST /api/ai/confirm -> Run Browser Kernel
  const handleConfirmAiRun = useCallback(
    async (
      run: SolveRunRecord,
      payload: {
        candidate: AiCandidate;
        latex: string;
        solver: SolverAlgorithm;
        interval: [number, number];
        editedByUser: boolean;
      }
    ) => {
      const sessionId = activeSession.id;
      const interval = payload.interval ?? payload.candidate.suggested_interval ?? settings.interval;

      // Update run state to solving & record confirmation
      mutateSession(sessionId, (s) => ({
        ...s,
        updatedAt: Date.now(),
        runs: s.runs.map((r) =>
          r.id === run.id
            ? {
                ...r,
                latex: payload.latex,
                algorithm: payload.solver,
                interval,
                status: 'solving',
                aiConfirmed: {
                  candidateId: payload.candidate.id,
                  latex: payload.latex,
                  form: payload.candidate.form,
                  solver: payload.solver,
                  editedByUser: payload.editedByUser,
                },
              }
            : r
        ),
      }));

      // Fire-and-forget confirmation log writeback to FastAPI
      if (run.aiResponse) {
        confirmAiCandidate(settings.gatewayUrl, {
          log_id: run.aiResponse.log_id,
          session_id: sessionId,
          confirmed_candidate_id: payload.candidate.id,
          confirmed_latex: payload.latex,
          confirmed_form: payload.candidate.form,
          confirmed_solver: payload.solver,
          edited_by_user: payload.editedByUser,
        });
      }

      await executeKernelSolve(
        sessionId,
        run.id,
        payload.latex,
        payload.solver,
        interval,
        payload.candidate.suggested_x0
      );
    },
    [activeSession.id, executeKernelSolve, mutateSession, settings.gatewayUrl, settings.interval]
  );

  // Handle Formula Revision on AI Card -> Send back to AI for re-review
  const handleReanalyzeAiRun = useCallback(
    async (
      run: SolveRunRecord,
      payload: {
        latex: string;
        note: string;
        interval: [number, number];
      }
    ) => {
      const sessionId = activeSession.id;
      const parts = [`请重新复核我修改后的公式：${payload.latex}`];
      if (payload.note) {
        parts.push(`补充说明：${payload.note}`);
      }
      parts.push(`搜索区间：[${payload.interval[0]}, ${payload.interval[1]}]`);
      const followUpPrompt = parts.join('\n');

      mutateSession(sessionId, (s) => ({
        ...s,
        updatedAt: Date.now(),
        lastStatus: 'pending',
        runs: s.runs.map((r) =>
          r.id === run.id
            ? {
                ...r,
                interval: payload.interval,
                status: 'analyzing',
                error: undefined,
                aiConfirmed: undefined,
              }
            : r
        ),
      }));

      setIsBusy(true);
      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const res = await analyzeNaturalEquation(
          settings.gatewayUrl,
          {
            session_id: sessionId,
            prompt: followUpPrompt,
            model: settings.llmModel,
            effort: settings.llmEffort,
            preferred_solver: run.algorithm,
          },
          controller.signal
        );

        const isInvalid = res.clarity === 'invalid' || res.candidates.length === 0;
        mutateSession(sessionId, (s) => ({
          ...s,
          updatedAt: Date.now(),
          lastStatus: isInvalid ? 'failed' : 'pending',
          runs: s.runs.map((r) =>
            r.id === run.id
              ? {
                  ...r,
                  interval: payload.interval,
                  status: isInvalid ? 'done' : 'awaiting_confirm',
                  aiResponse: res,
                }
              : r
          ),
        }));
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          mutateSession(sessionId, (s) => ({
            ...s,
            runs: s.runs.map((r) =>
              r.id === run.id
                ? {
                    ...r,
                    status: 'awaiting_confirm',
                  }
                : r
            ),
          }));
        } else {
          const message =
            err instanceof GatewayApiError
              ? err.message
              : err instanceof Error
                ? err.message
                : 'AI 重新复核失败';
          pushToast(message, 'danger');
          mutateSession(sessionId, (s) => ({
            ...s,
            runs: s.runs.map((r) =>
              r.id === run.id
                ? {
                    ...r,
                    status: 'awaiting_confirm',
                  }
                : r
            ),
          }));
        }
      } finally {
        abortControllerRef.current = null;
        setIsBusy(false);
        checkGateway();
      }
    },
    [
      activeSession.id,
      checkGateway,
      mutateSession,
      pushToast,
      settings.gatewayUrl,
      settings.llmEffort,
      settings.llmModel,
    ]
  );

  // Slash Command Result Handler (Zero AI / Backend pollution)
  const handleSlashResult = useCallback(
    (res: SlashExecutionResult) => {
      switch (res.kind) {
        case 'set_mode':
          handleModeChange(res.mode);
          pushToast(res.toast, 'success');
          break;
        case 'set_solver':
          updateSettings({ algorithm: res.solver });
          pushToast(res.toast, 'success');
          break;
        case 'set_model':
          updateSettings({ llmModel: res.model });
          pushToast(res.toast, 'success');
          break;
        case 'set_effort':
          updateSettings({ llmEffort: res.effort });
          pushToast(res.toast, 'success');
          break;
        case 'invalid':
          pushToast(res.toast, 'warn');
          break;
        default:
          break;
      }
    },
    [handleModeChange, pushToast, updateSettings]
  );

  const isEmptyStage = activeSession.runs.length === 0;

  return (
    <LayoutGroup>
      <div className="h-dvh w-full flex flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
        {/* Full 100%-Width Top Bar + Lazy-Load Progress Bar */}
        <header
          className="relative shrink-0 z-30 w-full bg-[var(--bg-canvas)] border-b border-[var(--border-subtle)] grid grid-cols-[1fr_auto_1fr] items-center px-4 sm:px-6 gap-2"
          style={{ height: 'var(--topbar-height)' }}
        >
          {/* Left: Sidebar Toggle + Brand */}
          <div className="flex items-center gap-3 min-w-0 justify-self-start">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="展开或收起侧边栏"
              className="w-9 h-9 rounded-full flex items-center justify-center bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors shrink-0"
            >
              <PanelLeft className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2 min-w-0">
              <span className="font-bold tracking-[-0.02em] text-[length:var(--text-ui)] text-[var(--ink-primary)] truncate">
                非线性方程求解器
              </span>
              <span
                data-hide-in-presentation="true"
                className="hidden sm:inline-block font-mono-tabular text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--bg-surface)] text-[var(--ink-secondary)]"
              >
                {settings.algorithm.toUpperCase()}
              </span>
            </div>
          </div>

          {/* Center: Mode Switcher glides here smoothly once conversation/solve starts */}
          <div className="flex items-center justify-center justify-self-center">
            {!isEmptyStage && (
              <ModeSwitcher mode={mode} onModeChange={handleModeChange} compact />
            )}
          </div>

          {/* Right: QR + Presentation */}
          <div className="flex items-center gap-2 shrink-0 justify-self-end">
            <button
              type="button"
              onClick={() => setQrOpen(true)}
              aria-label="打开扫码二维码"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[length:var(--text-label)] font-bold text-[var(--ink-primary)] hover:border-[var(--border-default)] transition-colors"
            >
              <QrCode className="w-4 h-4" />
              <span className="hidden sm:inline">QR</span>
            </button>

            <button
              type="button"
              onClick={() =>
                updateSettings({ presentationMode: !settings.presentationMode })
              }
              title="切换教室投影演示模式 (Alt+P)"
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[length:var(--text-label)] font-bold tracking-[0.06em] transition-colors ${
                settings.presentationMode
                  ? 'bg-[var(--bg-inverted)] text-[var(--ink-inverted)]'
                  : 'bg-[var(--bg-surface)] text-[var(--ink-primary)] border border-[var(--border-subtle)] hover:border-[var(--border-default)]'
              }`}
            >
              <Presentation className="w-4 h-4" />
              <span>{settings.presentationMode ? 'PRESENTING' : '演示'}</span>
            </button>
          </div>

          {/* Bundle Lazy-Load Solid Progress Bar (Spec 2.2) */}
          <AnimatePresence>
            {bundleProgress.visible && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute left-0 right-0 bottom-0"
              >
                <div className="h-[3px] w-full bg-[var(--bg-surface)] overflow-hidden">
                  <motion.div
                    className="h-full w-full bg-[var(--accent-focus)]"
                    style={{ transformOrigin: 'left center' }}
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: Math.max(0.05, bundleProgress.percent / 100) }}
                    transition={SPRING_SNAPPY}
                  />
                </div>
                <div className="absolute right-4 top-2 px-2.5 py-1 rounded-full bg-[var(--bg-inverted)] text-[var(--ink-inverted)] font-mono-tabular text-[11px] font-semibold">
                  {bundleProgress.stage} {bundleProgress.percent}%
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </header>

        {/* Below Header: Resizable Left Sidebar + Independently Scrollable Main Workspace */}
        <div className="flex-1 min-h-0 flex w-full overflow-hidden">
          <Sidebar
            open={sidebarOpen}
            width={sidebarWidth}
            onWidthChange={setSidebarWidth}
            onClose={() => setSidebarOpen(false)}
            sessions={sessions}
            activeSessionId={activeSession.id}
            onCreateSession={handleCreateSession}
            onSelectSession={(id) => {
              setActiveSessionId(id);
              if (window.innerWidth < 1024) setSidebarOpen(false);
            }}
            onRenameSession={handleRenameSession}
            onDeleteSession={handleDeleteSession}
            onOpenSettings={() => {
              setSettingsOpen(true);
              if (window.innerWidth < 1024) setSidebarOpen(false);
            }}
          />

          {isEmptyStage ? (
            <main className="flex-1 min-w-0 h-full overflow-y-auto flex flex-col items-center px-4 sm:px-6">
              <div
                className="w-full flex-1 flex flex-col justify-center py-10"
                style={{ maxWidth: 'var(--workspace-max-width)' }}
              >
                <div className="w-full flex flex-col items-center">
                  <EditorialHero
                    onOpenQr={() => setQrOpen(true)}
                    urlOverride={settings.qrUrlOverride}
                    presentationMode={settings.presentationMode}
                  />
                  <DualModeInput
                    mode={mode}
                    onModeChange={handleModeChange}
                    settings={settings}
                    models={models}
                    isBusy={isBusy}
                    isEmptyStage={true}
                    formalLatex={formalLatex}
                    onFormalLatexChange={setFormalLatex}
                    naturalPrompt={naturalPrompt}
                    onNaturalPromptChange={setNaturalPrompt}
                    attachedImage={attachedImage}
                    onAttachImage={setAttachedImage}
                    onOpenHandwriting={() => setHandwritingOpen(true)}
                    onSubmitFormal={handleSubmitFormal}
                    onSubmitNatural={handleSubmitNatural}
                    onStopBusy={() => abortControllerRef.current?.abort()}
                    onSlashResult={handleSlashResult}
                    onOpenSettings={() => setSettingsOpen(true)}
                    onSelectAlgorithm={(alg) => updateSettings({ algorithm: alg })}
                    onSelectModel={(modelId) => updateSettings({ llmModel: modelId })}
                    onSelectEffort={(effort) => updateSettings({ llmEffort: effort })}
                    onMathLiveProgress={handleBundleProgress}
                    onToast={pushToast}
                  />
                </div>
              </div>
            </main>
          ) : (
            <main className="flex-1 min-w-0 h-full flex flex-col overflow-x-hidden">
              {/* Independently Scrollable Conversation / Solve Runs Stream */}
              <div className="flex-1 min-h-0 w-full overflow-y-auto flex flex-col items-center px-4 sm:px-6">
                <div
                  className="w-full py-6 flex flex-col gap-6"
                  style={{ maxWidth: 'var(--workspace-max-width)' }}
                >
                  <div className="w-full flex flex-col gap-10 pb-4">
                    {activeSession.runs.map((run) => (
                      <section
                        key={run.id}
                        className="w-full flex flex-col gap-3"
                      >
                        {/* User Input Summary Header */}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-mono-tabular text-[11px] font-bold uppercase text-[var(--ink-secondary)]">
                              {run.mode === 'formal' ? 'FORMAL' : 'NATURAL'}
                            </span>
                            <span className="font-mono-tabular text-[length:var(--text-label)] text-[var(--ink-muted)]">
                              范围 [{run.interval[0]}, {run.interval[1]}]
                            </span>
                          </div>
                          <span className="font-mono-tabular text-[11px] text-[var(--ink-muted)]">
                            {new Date(run.timestamp).toLocaleTimeString()}
                          </span>
                        </div>

                        {/* Equation / Prompt Bubble */}
                        <div className="flex flex-col gap-2">
                          {run.mode === 'formal' && run.latex && (
                            <div className="flex flex-wrap items-baseline gap-2.5 text-[length:var(--text-formula)] text-[var(--ink-primary)] overflow-x-auto">
                              <span className="font-semibold shrink-0">求解</span>
                              <LatexDisplay latex={run.latex} />
                            </div>
                          )}
                          {run.mode === 'natural' && (
                            <div className="flex flex-col gap-2">
                              {run.prompt && (
                                <p className="m-0 text-[length:var(--text-body)] font-semibold text-[var(--ink-primary)]">
                                  {run.prompt}
                                </p>
                              )}
                              {run.imageDataUrl && (
                                <img
                                  src={run.imageDataUrl}
                                  alt="提交的公式图像"
                                  className="max-w-[260px] max-h-[160px] object-contain rounded-[12px] border border-[var(--border-subtle)] bg-[#FFFFFF] p-1.5"
                                />
                              )}
                            </div>
                          )}
                        </div>

                        {/* Analyzing Indicator */}
                        {run.status === 'analyzing' && (
                          <div className="inline-flex items-center gap-2.5 px-4 py-3 rounded-[14px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[length:var(--text-ui)] font-medium text-[var(--ink-primary)]">
                            <Sparkles className="w-4 h-4 animate-pulse text-[var(--accent-focus)]" />
                            <span>深度思考中...</span>
                          </div>
                        )}

                        {/* AI Confirmation Card (Always mandatory in Natural Mode) */}
                        {run.aiResponse && (
                          <AiConfirmCard
                            key={run.aiResponse.log_id}
                            response={run.aiResponse}
                            solver={run.algorithm}
                            defaultInterval={run.interval}
                            isBusy={isBusy}
                            confirmed={run.aiConfirmed}
                            onConfirm={(payload) => handleConfirmAiRun(run, payload)}
                            onReanalyze={(payload) => handleReanalyzeAiRun(run, payload)}
                            onReupload={() => {
                              handleModeChange('natural');
                              setNaturalPrompt('');
                              setAttachedImage(null);
                              pushToast('请重新输入方程或上传/手写公式');
                            }}
                          />
                        )}

                        {/* Error Banner */}
                        {run.error && (
                          <div className="p-4 rounded-[16px] bg-[var(--accent-danger-tint)] border border-[var(--accent-danger)] flex flex-col gap-3">
                            <div className="flex items-start gap-2.5 text-[var(--ink-primary)]">
                              <AlertCircle className="w-5 h-5 text-[var(--accent-danger)] shrink-0 mt-0.5" />
                              <div className="flex flex-col gap-1">
                                {run.error.code && (
                                  <span className="font-mono-tabular text-[11px] font-bold text-[var(--accent-danger)]">
                                    {run.error.code}
                                  </span>
                                )}
                                <span className="text-[length:var(--text-body)] font-medium">
                                  {run.error.message}
                                </span>
                              </div>
                            </div>

                            {(run.error.canSwitchToNatural || run.error.canSwitchToFormal) && (
                              <div className="flex flex-wrap gap-2 pl-7">
                                {run.error.canSwitchToNatural && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      handleModeChange('natural');
                                      setNaturalPrompt(
                                        `请将 ${run.latex ?? ''} 改写为韦格斯坦法可用的显式不动点形式 x = g(x) 并求解`
                                      );
                                    }}
                                    className="btn-primary-solid inline-flex items-center gap-1.5 px-4 py-1.5 text-[length:var(--text-label)]"
                                  >
                                    <span>切换至自然语言模式由 AI 改写</span>
                                    <ArrowRight className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {run.error.canSwitchToFormal && (
                                  <button
                                    type="button"
                                    onClick={() => handleModeChange('formal')}
                                    className="btn-primary-solid inline-flex items-center gap-1.5 px-4 py-1.5 text-[length:var(--text-label)]"
                                  >
                                    <span>一键切换至形式语言模式（纯本地零额度）</span>
                                    <ArrowRight className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Matrix Panel & Root Cards */}
                        {run.result && (
                          <MatrixPanel
                            result={run.result}
                            sleepMs={settings.sleepMs}
                            replayNonce={run.replayNonce}
                            onPlaybackComplete={
                              run.id === latestRun?.id ? scrollToBottom : undefined
                            }
                          />
                        )}
                      </section>
                    ))}
                    <div ref={bottomAnchorRef} className="h-1" />
                  </div>
                </div>
              </div>

              {/* Stationary Bottom Input Dock (No top divider, never floats up on scroll) */}
              <div className="relative z-20 shrink-0 w-full flex justify-center px-4 sm:px-6 pt-2 pb-4 bg-[var(--bg-canvas)]">
                <div
                  className="w-full"
                  style={{ maxWidth: 'var(--workspace-max-width)' }}
                >
                  <DualModeInput
                    mode={mode}
                    onModeChange={handleModeChange}
                    settings={settings}
                    models={models}
                    isBusy={isBusy}
                    isEmptyStage={false}
                    formalLatex={formalLatex}
                    onFormalLatexChange={setFormalLatex}
                    naturalPrompt={naturalPrompt}
                    onNaturalPromptChange={setNaturalPrompt}
                    attachedImage={attachedImage}
                    onAttachImage={setAttachedImage}
                    onOpenHandwriting={() => setHandwritingOpen(true)}
                    onSubmitFormal={handleSubmitFormal}
                    onSubmitNatural={handleSubmitNatural}
                    onStopBusy={() => abortControllerRef.current?.abort()}
                    onSlashResult={handleSlashResult}
                    onOpenSettings={() => setSettingsOpen(true)}
                    onSelectAlgorithm={(alg) => updateSettings({ algorithm: alg })}
                    onSelectModel={(modelId) => updateSettings({ llmModel: modelId })}
                    onSelectEffort={(effort) => updateSettings({ llmEffort: effort })}
                    onMathLiveProgress={handleBundleProgress}
                    onToast={pushToast}
                  />
                </div>
              </div>
            </main>
          )}
      </div>

      {/* Handwriting Canvas Modal */}
      <HandwritingModal
        open={handwritingOpen}
        onClose={() => setHandwritingOpen(false)}
        onAttach={(dataUrl) => {
          setAttachedImage({ dataUrl, mime: 'image/png', source: 'handwriting' });
          setNaturalPrompt((prev) =>
            prev.trim() === '' ? '请帮我求解以下手写方程' : prev
          );
          pushToast('已附带手写公式图片', 'success');
        }}
        onError={(msg) => pushToast(msg, 'danger')}
      />

      {/* Standalone Settings Modal */}
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={updateSettings}
        models={models}
        gatewayHealth={gatewayHealth}
        gatewayStatus={gatewayStatus}
        onCheckGateway={checkGateway}
        onOpenQr={() => setQrOpen(true)}
      />

      {/* Opening / Fullscreen Classroom QR Modal */}
      <QrModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        presentationMode={settings.presentationMode}
        urlOverride={settings.qrUrlOverride}
        onUrlOverrideChange={(url) => updateSettings({ qrUrlOverride: url })}
      />

      {/* Inverted Solid Flat Toast Stack */}
      <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[60] flex flex-col items-center gap-2 pointer-events-none">
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: -8, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.96 }}
              transition={SPRING_MICRO}
              className="pointer-events-auto px-4 py-2 rounded-full font-semibold text-[length:var(--text-ui)] border"
              style={{
                backgroundColor:
                  toast.tone === 'danger'
                    ? 'var(--accent-danger)'
                    : toast.tone === 'warn'
                      ? 'var(--bg-inverted)'
                      : toast.tone === 'success'
                        ? 'var(--bg-inverted)'
                        : 'var(--bg-inverted)',
                borderColor:
                  toast.tone === 'warn'
                    ? 'var(--accent-warn)'
                    : toast.tone === 'success'
                      ? 'var(--accent-success)'
                      : 'var(--border-strong)',
                color: 'var(--ink-inverted)',
                boxShadow: 'var(--shadow-popover)',
              }}
            >
              {toast.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      {/* Fullscreen Motion-Blur Mode Transition Overlay */}
      <ModeTransitionOverlay
        event={modeTransition}
        onComplete={handleModeTransitionComplete}
      />
    </div>
    </LayoutGroup>
  );
}
