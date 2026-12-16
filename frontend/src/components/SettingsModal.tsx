import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronDown,
  Presentation,
  QrCode,
  RefreshCw,
  Settings,
  X,
} from 'lucide-react';
import type { SolverAlgorithm } from '../kernel/types.ts';
import { SPRING_SHEET } from '../lib/motion.ts';
import {
  EFFORT_LABELS,
  type AppSettings,
  type EffortLevel,
  type GatewayHealthResponse,
  type ModelOption,
  type SleepPace,
} from '../lib/types.ts';
import { HintPopover } from './HintPopover.tsx';
import { LatexDisplay } from './LatexDisplay.tsx';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  models: ModelOption[];
  gatewayHealth: GatewayHealthResponse | null;
  gatewayStatus: 'checking' | 'online' | 'offline';
  onCheckGateway: () => void;
  onOpenQr: () => void;
}

const SLEEP_OPTIONS: { value: SleepPace; label: string }[] = [
  { value: 0, label: '0ms' },
  { value: 80, label: '80ms' },
  { value: 150, label: '150ms' },
  { value: 300, label: '300ms' },
];

const SOLVER_OPTIONS: { value: SolverAlgorithm; label: string }[] = [
  { value: 'newton', label: 'Newton · 牛顿法' },
  { value: 'secant', label: 'Secant · 割线法' },
  { value: 'wegstein', label: 'Wegstein · 韦格斯坦' },
];

const EFFORT_OPTIONS: EffortLevel[] = ['low', 'medium', 'high'];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  settings,
  onUpdateSettings,
  models,
  gatewayHealth,
  gatewayStatus,
  onCheckGateway,
  onOpenQr,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[var(--bg-backdrop)]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={SPRING_SHEET}
            role="dialog"
            aria-modal="true"
            aria-label="系统设置面板"
            className={`w-full max-h-[88dvh] flex flex-col rounded-[24px] bg-[var(--bg-elevated)] border border-[var(--border-default)] overflow-hidden ${
              settings.presentationMode ? 'max-w-[960px]' : 'max-w-[760px]'
            }`}
            style={{ boxShadow: 'var(--shadow-modal)' }}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] shrink-0">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-full bg-[var(--bg-inverted)] text-[var(--ink-inverted)] flex items-center justify-center">
                  <Settings className="w-4 h-4" />
                </span>
                <div className="flex items-baseline gap-2.5">
                  <h2 className="m-0 text-[length:var(--text-section)] font-extrabold tracking-[-0.02em] text-[var(--ink-primary)]">
                    Settings
                  </h2>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="关闭设置面板"
                className="w-9 h-9 rounded-full flex items-center justify-center bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-6 text-[length:var(--text-ui)]">
              {/* Top 2-Column Grid: Display & Solver */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* 1. Display & Presentation */}
                <section className="flex flex-col gap-3 p-4 rounded-[18px] bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                  <div className="label-kicker">演示与显示</div>

                  <div className="flex items-center justify-between p-3 rounded-[12px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                    <div className="flex items-center gap-2 font-semibold text-[var(--ink-primary)]">
                      <Presentation className="w-4 h-4" />
                      <span>演示模式</span>
                      <HintPopover
                        label="演示模式说明"
                        content="全局放大核心排版 1.4x–1.8x、自动折叠侧边栏并强化边框对比度，专为教室投影设计。快捷键 Alt+P，或 URL 追加 ?present=1。"
                      />
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.presentationMode}
                      onClick={() =>
                        onUpdateSettings({ presentationMode: !settings.presentationMode })
                      }
                      className={`w-11 h-6 rounded-full p-0.5 transition-colors ${
                        settings.presentationMode
                          ? 'bg-[var(--bg-inverted)]'
                          : 'bg-[var(--border-default)]'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-[#FFFFFF] transition-transform ${
                          settings.presentationMode ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenQr();
                    }}
                    className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-[12px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] font-semibold text-[var(--ink-primary)] hover:border-[var(--border-strong)] transition-colors"
                  >
                    <QrCode className="w-4 h-4" />
                    <span>打开课堂扫码二维码</span>
                  </button>

                  <div className="flex flex-col gap-2">
                    <div className="flex items-center gap-1.5 font-semibold text-[var(--ink-secondary)]">
                      <span>Matrix 步进节奏</span>
                      <HintPopover
                        label="步进节奏说明"
                        content="控制外层渲染调度器在 Matrix Panel 逐行展示迭代步时的 sleep 间隔，algorithm.ts 始终零延时纯净执行。"
                      />
                    </div>
                    <div className="grid grid-cols-4 gap-1 p-1 rounded-[12px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                      {SLEEP_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => onUpdateSettings({ sleepMs: opt.value })}
                          className={`py-1.5 rounded-[8px] font-mono-tabular text-[length:var(--text-label)] font-bold transition-colors ${
                            settings.sleepMs === opt.value
                              ? 'bg-[var(--bg-inverted)] text-[var(--ink-inverted)]'
                              : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-surface)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </section>

                {/* 2. Solver Defaults */}
                <section className="flex flex-col gap-3 p-4 rounded-[18px] bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                  <div className="label-kicker">求解器默认参数</div>

                  <div className="grid grid-cols-3 gap-1 p-1 rounded-[12px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                    {SOLVER_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => onUpdateSettings({ algorithm: opt.value })}
                        className={`py-1.5 px-1 rounded-[8px] text-[length:var(--text-label)] font-bold transition-colors truncate ${
                          settings.algorithm === opt.value
                            ? 'bg-[var(--bg-inverted)] text-[var(--ink-inverted)]'
                            : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-surface)]'
                        }`}
                      >
                        {opt.value === 'newton'
                          ? 'Newton'
                          : opt.value === 'secant'
                            ? 'Secant'
                            : 'Wegstein'}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="flex flex-col gap-1">
                      <span className="font-mono-tabular text-[length:var(--text-label)] font-semibold text-[var(--ink-secondary)]">
                        区间下界 a
                      </span>
                      <input
                        type="number"
                        step="any"
                        value={settings.interval[0]}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          if (Number.isFinite(val)) {
                            onUpdateSettings({ interval: [val, settings.interval[1]] });
                          }
                        }}
                        className="w-full px-3 py-2 rounded-[10px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] font-mono-tabular text-[var(--ink-primary)] outline-none focus:border-[var(--border-strong)]"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-mono-tabular text-[length:var(--text-label)] font-semibold text-[var(--ink-secondary)]">
                        区间上界 b
                      </span>
                      <input
                        type="number"
                        step="any"
                        value={settings.interval[1]}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          if (Number.isFinite(val)) {
                            onUpdateSettings({ interval: [settings.interval[0], val] });
                          }
                        }}
                        className="w-full px-3 py-2 rounded-[10px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] font-mono-tabular text-[var(--ink-primary)] outline-none focus:border-[var(--border-strong)]"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <label className="flex flex-col gap-1">
                      <span className="flex items-center gap-1 font-mono-tabular text-[length:var(--text-label)] font-semibold text-[var(--ink-secondary)]">
                        网格 N
                        <HintPopover
                          label="网格密度说明"
                          content="粗扫步长 h=(b-a)/N。高频振荡函数需调大 N，防止漏掉间距小于 h 的实根。"
                        />
                      </span>
                      <input
                        type="number"
                        min={10}
                        max={20000}
                        step={100}
                        value={settings.gridCount}
                        onChange={(e) => {
                          const val = Math.max(10, Math.floor(Number(e.target.value) || 1000));
                          onUpdateSettings({ gridCount: val });
                        }}
                        className="w-full px-2.5 py-2 rounded-[10px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] font-mono-tabular text-[var(--ink-primary)] outline-none focus:border-[var(--border-strong)]"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-mono-tabular text-[length:var(--text-label)] font-semibold text-[var(--ink-secondary)]">
                        maxIter
                      </span>
                      <input
                        type="number"
                        min={5}
                        max={500}
                        value={settings.maxIter}
                        onChange={(e) => {
                          const val = Math.max(5, Math.floor(Number(e.target.value) || 100));
                          onUpdateSettings({ maxIter: val });
                        }}
                        className="w-full px-2.5 py-2 rounded-[10px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] font-mono-tabular text-[var(--ink-primary)] outline-none focus:border-[var(--border-strong)]"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="flex items-center gap-1 font-mono-tabular text-[length:var(--text-label)] font-semibold text-[var(--ink-secondary)]">
                        容限 ε
                        <HintPopover
                          label="双收敛判据"
                          content="要求同时满足步长 |x_{k+1}-x_k| < ε 且残差 |f(x_{k+1})| < ε，防止平坦区域假收敛。"
                        />
                      </span>
                      <select
                        value={settings.tolerance}
                        onChange={(e) => onUpdateSettings({ tolerance: Number(e.target.value) })}
                        className="w-full px-2 py-2 rounded-[10px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] font-mono-tabular text-[var(--ink-primary)] outline-none focus:border-[var(--border-strong)]"
                      >
                        <option value={1e-6}>1e-6</option>
                        <option value={1e-8}>1e-8</option>
                        <option value={1e-10}>1e-10</option>
                        <option value={1e-12}>1e-12</option>
                      </select>
                    </label>
                  </div>

                  <div className="flex items-center justify-between p-3 rounded-[12px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                    <span className="flex items-center gap-1.5 font-semibold text-[var(--ink-primary)]">
                      test
                      <HintPopover
                        label="牛顿抛光说明"
                        content="对每个收敛根用中心差分执行 1 步牛顿抛光，仅当残差严格下降时采纳。"
                      />
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.enablePolish}
                      onClick={() => onUpdateSettings({ enablePolish: !settings.enablePolish })}
                      className={`w-11 h-6 rounded-full p-0.5 transition-colors ${
                        settings.enablePolish
                          ? 'bg-[var(--bg-inverted)]'
                          : 'bg-[var(--border-default)]'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-[#FFFFFF] transition-transform ${
                          settings.enablePolish ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </section>
              </div>

              {/* 3. AI & Local FastAPI Gateway */}
              <section className="flex flex-col gap-3 p-4 rounded-[18px] bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                <div className="flex items-center justify-between">
                  <div className="label-kicker">AI 与本地网关</div>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] font-mono-tabular text-[length:var(--text-label)] font-bold">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        gatewayStatus === 'online'
                          ? 'bg-[var(--accent-success)]'
                          : gatewayStatus === 'checking'
                            ? 'bg-[var(--accent-warn)]'
                            : 'bg-[var(--accent-danger)]'
                      }`}
                    />
                    <span className="text-[var(--ink-primary)]">
                      {gatewayStatus === 'online'
                        ? gatewayHealth?.mock_mode
                          ? 'MOCK ONLINE'
                          : 'ONLINE'
                        : gatewayStatus === 'checking'
                          ? 'CHECKING'
                          : 'OFFLINE'}
                    </span>
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="text-[length:var(--text-label)] font-semibold text-[var(--ink-secondary)]">
                      底层模型 (/llm model)
                    </span>
                    <select
                      value={settings.llmModel}
                      onChange={(e) => onUpdateSettings({ llmModel: e.target.value })}
                      className="w-full px-3 py-2 rounded-[10px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] font-mono-tabular text-[var(--ink-primary)] outline-none focus:border-[var(--border-strong)]"
                    >
                      {models.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label} ({m.id})
                        </option>
                      ))}
                      {!models.some((m) => m.id === settings.llmModel) && (
                        <option value={settings.llmModel}>{settings.llmModel}</option>
                      )}
                    </select>
                  </label>

                  <div className="flex flex-col gap-1">
                    <span className="text-[length:var(--text-label)] font-semibold text-[var(--ink-secondary)]">
                      推理深度 (/llm effort)
                    </span>
                    <div className="grid grid-cols-3 gap-1 p-1 rounded-[10px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                      {EFFORT_OPTIONS.map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => onUpdateSettings({ llmEffort: lvl })}
                          className={`py-1.5 rounded-[7px] text-[length:var(--text-label)] font-bold transition-colors ${
                            settings.llmEffort === lvl
                              ? 'bg-[var(--bg-inverted)] text-[var(--ink-inverted)]'
                              : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-surface)]'
                          }`}
                        >
                          {EFFORT_LABELS[lvl]}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="flex items-center gap-1.5 text-[length:var(--text-label)] font-semibold text-[var(--ink-secondary)]">
                    FastAPI 网关地址
                    <HintPopover
                      label="网关热更新说明"
                      content="支持课堂现场更换 Cloudflare Tunnel / ngrok 公网域名并立即生效，无需重新打包上传前端。"
                    />
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="url"
                      value={settings.gatewayUrl}
                      onChange={(e) => onUpdateSettings({ gatewayUrl: e.target.value })}
                      placeholder="http://127.0.0.1:8080"
                      className="flex-1 min-w-0 px-3 py-2 rounded-[10px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] font-mono-tabular text-[var(--ink-primary)] outline-none focus:border-[var(--border-strong)]"
                    />
                    <button
                      type="button"
                      onClick={onCheckGateway}
                      title="检测网关连通性"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] font-semibold text-[var(--ink-primary)] hover:border-[var(--border-strong)] transition-colors shrink-0"
                    >
                      <RefreshCw
                        className={`w-4 h-4 ${gatewayStatus === 'checking' ? 'animate-spin' : ''}`}
                      />
                      <span>检测</span>
                    </button>
                  </div>
                  {gatewayHealth && (
                    <div className="flex items-center justify-between px-3 py-1.5 rounded-[10px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] font-mono-tabular text-[length:var(--text-label)] text-[var(--ink-secondary)]">
                      <span>可用额度 Quota</span>
                      <span className="font-bold text-[var(--ink-primary)]">
                        {gatewayHealth.quota.used_requests} / {gatewayHealth.quota.max_requests} 对话
                      </span>
                    </div>
                  )}
                </div>
              </section>

              {/* 4. Honest Boundary Declaration (Spec 6.4) */}
              <section>
                <details className="group rounded-[16px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4">
                  <summary className="flex items-center justify-between cursor-pointer list-none font-bold text-[var(--ink-primary)]">
                    <span>算法边界与诚实声明</span>
                    <ChevronDown className="w-4 h-4 text-[var(--ink-secondary)] transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] flex flex-col gap-2 text-[length:var(--text-ui)] leading-relaxed text-[var(--ink-secondary)]">
                    <p className="m-0">
                      <strong className="text-[var(--ink-primary)]">网格分辨率限制：</strong>
                      能发现的最小根间距由步长 <LatexDisplay latex="h = \frac{b-a}{N}" /> 决定；高频振荡函数必须调大网格数 <LatexDisplay latex="N" />。
                    </p>
                    <p className="m-0">
                      <strong className="text-[var(--ink-primary)]">偶重根局限：</strong>
                      不穿轴的偶数重根仅依赖 <LatexDisplay latex="|f(x)|" /> 局部极小点作为启发式候选，不做完备性保证。
                    </p>
                    <p className="m-0">
                      <strong className="text-[var(--ink-primary)]">工程选型说明：</strong>
                      对任意光滑函数求全部实根，业界常用 Chebfun roots（Chebyshev 插值 + colleague matrix 特征值）；需要严格数学完备保证时才采用区间牛顿 / Krawczyk 方法。本演示项目刻意保持轻量可控。
                    </p>
                  </div>
                </details>
              </section>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
