import type { AppSettings, InputMode, SessionRecord } from './types.ts';

const SETTINGS_KEY = 'nes_settings_v1';
const SLEEP_DEFAULT_MIGRATED_KEY = 'nes_sleep_300_migrated_v1';
const VALID_SLEEP_PACES = new Set([0, 80, 150, 300]);
const SESSIONS_KEY = 'nes_sessions_v1';
const ACTIVE_SESSION_KEY = 'nes_active_session_v1';
const SIDEBAR_WIDTH_KEY = 'nes_sidebar_width_v1';

const LEGACY_MODEL_IDS = new Set([
  'gpt-4o-mini',
  'gpt-4o',
  'deepseek-chat',
  'claude-fable-5.2',
]);
const DEFAULT_MODEL_ID = 'deepseek-v4.1-flash-1017';
const DEFAULT_GATEWAY_URL = 'http://127.0.0.1:8080';
const LEGACY_GATEWAY_URLS = new Set([
  'http://127.0.0.1:8000',
  'http://localhost:8000',
  'http://0.0.0.0:8000',
  'http://0.0.0.0:8080',
]);

export const SIDEBAR_WIDTH_DEFAULT = 264;
export const SIDEBAR_WIDTH_MIN = 200;
export const SIDEBAR_WIDTH_MAX = 440;

export function loadSidebarWidth(): number {
  if (typeof window === 'undefined') return SIDEBAR_WIDTH_DEFAULT;
  try {
    const raw = window.localStorage.getItem(SIDEBAR_WIDTH_KEY);
    if (!raw) return SIDEBAR_WIDTH_DEFAULT;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return SIDEBAR_WIDTH_DEFAULT;
    return Math.max(SIDEBAR_WIDTH_MIN, Math.min(SIDEBAR_WIDTH_MAX, Math.round(parsed)));
  } catch {
    return SIDEBAR_WIDTH_DEFAULT;
  }
}

export function saveSidebarWidth(width: number): void {
  if (typeof window === 'undefined') return;
  try {
    const clamped = Math.max(SIDEBAR_WIDTH_MIN, Math.min(SIDEBAR_WIDTH_MAX, Math.round(width)));
    window.localStorage.setItem(SIDEBAR_WIDTH_KEY, String(clamped));
  } catch {
    // ignore
  }
}

export function createSessionId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 10)
      : Math.random().toString(36).slice(2, 12);
  return `sess_${rand}`;
}

export function createRunId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `run_${Date.now().toString(36)}_${rand}`;
}

export function getDefaultSettings(): AppSettings {
  const presentParam =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('present') === '1';

  return {
    presentationMode: presentParam,
    sleepMs: 300,
    algorithm: 'newton',
    interval: [-10, 10],
    gridCount: 1000,
    tolerance: 1e-8,
    maxIter: 100,
    enablePolish: true,
    llmModel: DEFAULT_MODEL_ID,
    llmEffort: 'medium',
    gatewayUrl: DEFAULT_GATEWAY_URL,
    qrUrlOverride: '',
  };
}

export function loadSettings(): AppSettings {
  const defaults = getDefaultSettings();
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const presentParam = new URLSearchParams(window.location.search).get('present') === '1';
    const migratedModel =
      parsed.llmModel && !LEGACY_MODEL_IDS.has(parsed.llmModel)
        ? parsed.llmModel
        : defaults.llmModel;
    let resolvedSleepMs =
      typeof parsed.sleepMs === 'number' && VALID_SLEEP_PACES.has(parsed.sleepMs)
        ? (parsed.sleepMs as AppSettings['sleepMs'])
        : defaults.sleepMs;
    if (!window.localStorage.getItem(SLEEP_DEFAULT_MIGRATED_KEY)) {
      resolvedSleepMs = defaults.sleepMs;
      window.localStorage.setItem(SLEEP_DEFAULT_MIGRATED_KEY, '1');
    }
    const cleanedGatewayUrl = parsed.gatewayUrl?.trim().replace(/\/+$/, '') ?? '';
    const migratedGatewayUrl =
      cleanedGatewayUrl && !LEGACY_GATEWAY_URLS.has(cleanedGatewayUrl)
        ? cleanedGatewayUrl
        : defaults.gatewayUrl;
    return {
      ...defaults,
      ...parsed,
      sleepMs: resolvedSleepMs,
      llmModel: migratedModel,
      gatewayUrl: migratedGatewayUrl,
      // ?present=1 always forces presentation mode on initial load
      presentationMode: presentParam ? true : Boolean(parsed.presentationMode),
      interval:
        Array.isArray(parsed.interval) &&
        parsed.interval.length === 2 &&
        Number.isFinite(parsed.interval[0]) &&
        Number.isFinite(parsed.interval[1])
          ? [parsed.interval[0], parsed.interval[1]]
          : defaults.interval,
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: AppSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore quota errors
  }
}

export function createNewSession(mode: InputMode = 'formal'): SessionRecord {
  const now = Date.now();
  return {
    id: createSessionId(),
    title: '未命名会话',
    createdAt: now,
    updatedAt: now,
    lastMode: mode,
    lastStatus: 'idle',
    solveCount: 0,
    runs: [],
  };
}

export function loadSessions(): SessionRecord[] {
  if (typeof window === 'undefined') return [createNewSession('formal')];
  try {
    const raw = window.localStorage.getItem(SESSIONS_KEY);
    if (!raw) return [createNewSession('formal')];
    const parsed = JSON.parse(raw) as SessionRecord[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return [createNewSession('formal')];
    }
    return parsed.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [createNewSession('formal')];
  }
}

export function saveSessions(sessions: SessionRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    // Strip huge base64 images from older runs if storage is tight
    const serialized = JSON.stringify(sessions);
    window.localStorage.setItem(SESSIONS_KEY, serialized);
  } catch {
    try {
      const trimmed = sessions.map((s) => ({
        ...s,
        runs: s.runs.map((r) => ({ ...r, imageDataUrl: undefined })),
      }));
      window.localStorage.setItem(SESSIONS_KEY, JSON.stringify(trimmed));
    } catch {
      // ignore
    }
  }
}

export function loadActiveSessionId(sessions: SessionRecord[]): string {
  if (typeof window !== 'undefined') {
    const saved = window.localStorage.getItem(ACTIVE_SESSION_KEY);
    if (saved && sessions.some((s) => s.id === saved)) {
      return saved;
    }
  }
  return sessions[0].id;
}

export function saveActiveSessionId(id: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ACTIVE_SESSION_KEY, id);
  } catch {
    // ignore
  }
}
