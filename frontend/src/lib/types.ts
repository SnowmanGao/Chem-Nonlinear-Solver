import type { MultiRootResult, SolverAlgorithm } from '../kernel/types.ts';

export type InputMode = 'formal' | 'natural';
export type EffortLevel = 'low' | 'medium' | 'high';
export type SleepPace = 0 | 80 | 150 | 300;

export interface ModelOption {
  id: string;
  label: string;
}

export const EFFORT_LABELS: Record<EffortLevel, string> = {
  low: '低',
  medium: '中',
  high: '高',
};

export const DEFAULT_MODELS: ModelOption[] = [
  { id: 'deepseek-v4.1-flash-1017', label: 'DeepSeek V4.1 Flash 1017' },
  { id: 'claude-sonnet-5.2', label: 'Claude Sonnet 5.2' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon' },
  { id: 'gpt-6.2-sol', label: 'GPT 6.2 Sol' },
];

export interface AppSettings {
  presentationMode: boolean;
  sleepMs: SleepPace;
  algorithm: SolverAlgorithm;
  interval: [number, number];
  gridCount: number;
  tolerance: number;
  maxIter: number;
  enablePolish: boolean;
  llmModel: string;
  llmEffort: EffortLevel;
  gatewayUrl: string;
  qrUrlOverride: string;
}

export interface QuotaStatus {
  used_requests: number;
  max_requests: number;
  used_tokens: number;
  max_tokens: number;
  exhausted: boolean;
}

export interface GatewayHealthResponse {
  status: string;
  mock_mode: boolean;
  default_model: string;
  models: ModelOption[];
  quota: QuotaStatus;
}

export interface AiCandidate {
  id: string;
  label: string;
  latex: string;
  form: 'implicit' | 'explicit_fixed_point';
  transformation_note: string | null;
  suggested_solver: SolverAlgorithm;
  suggested_interval: [number, number] | null;
  suggested_x0: number | null;
}

export interface AiAnalyzeResponse {
  log_id: string;
  clarity: 'clear' | 'ambiguous' | 'invalid';
  requires_confirmation: boolean;
  assistant_message: string;
  candidates: AiCandidate[];
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
  latency_ms: number;
}

export interface AiConfirmPayload {
  log_id: string;
  session_id: string;
  confirmed_candidate_id: string;
  confirmed_latex: string;
  confirmed_form: 'implicit' | 'explicit_fixed_point';
  confirmed_solver: SolverAlgorithm;
  edited_by_user: boolean;
}

export interface RunError {
  code?: string;
  message: string;
  canSwitchToNatural?: boolean;
  canSwitchToFormal?: boolean;
}

export interface SolveRunRecord {
  id: string;
  timestamp: number;
  mode: InputMode;
  prompt?: string;
  imageDataUrl?: string;
  latex?: string;
  algorithm: SolverAlgorithm;
  interval: [number, number];
  aiResponse?: AiAnalyzeResponse;
  aiConfirmed?: {
    candidateId: string;
    latex: string;
    form: 'implicit' | 'explicit_fixed_point';
    solver: SolverAlgorithm;
    editedByUser: boolean;
  };
  result?: MultiRootResult;
  error?: RunError;
  status: 'analyzing' | 'awaiting_confirm' | 'solving' | 'done' | 'error';
  replayNonce?: number;
}

export interface SessionRecord {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  lastMode: InputMode;
  lastStatus: 'idle' | 'converged' | 'failed' | 'pending';
  solveCount: number;
  runs: SolveRunRecord[];
}

export interface ToastMessage {
  id: string;
  text: string;
  tone?: 'default' | 'success' | 'warn' | 'danger';
}
