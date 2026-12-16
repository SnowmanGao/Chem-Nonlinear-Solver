import type { SolverAlgorithm } from '../kernel/types.ts';
import type {
  AiAnalyzeResponse,
  AiConfirmPayload,
  EffortLevel,
  GatewayHealthResponse,
} from './types.ts';

export class GatewayApiError extends Error {
  public readonly status: number;
  public readonly errorCode: string;

  constructor(status: number, errorCode: string, message: string) {
    super(message);
    this.name = 'GatewayApiError';
    this.status = status;
    this.errorCode = errorCode;
  }
}

function normalizeGatewayUrl(baseUrl: string): string {
  return baseUrl
    .trim()
    .replace(/\/+$/, '')
    .replace(/^(https?:\/\/)0\.0\.0\.0(?=(:\d+)?(\/|$))/i, '$1127.0.0.1');
}

export async function fetchGatewayHealth(
  gatewayUrl: string,
  signal?: AbortSignal
): Promise<GatewayHealthResponse> {
  const base = normalizeGatewayUrl(gatewayUrl);
  const res = await fetch(`${base}/api/health`, {
    method: 'GET',
    signal,
  });
  if (!res.ok) {
    throw new GatewayApiError(res.status, 'HEALTH_ERROR', `网关返回异常状态 (${res.status})`);
  }
  return (await res.json()) as GatewayHealthResponse;
}

export interface AnalyzeRequestPayload {
  session_id: string;
  prompt: string;
  model: string;
  effort: EffortLevel;
  preferred_solver: SolverAlgorithm;
  image_base64?: string;
  image_mime?: string;
}

export async function analyzeNaturalEquation(
  gatewayUrl: string,
  payload: AnalyzeRequestPayload,
  signal?: AbortSignal
): Promise<AiAnalyzeResponse> {
  const base = normalizeGatewayUrl(gatewayUrl);
  let res: Response;
  try {
    res = await fetch(`${base}/api/ai/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new GatewayApiError(
      0,
      'NETWORK_ERROR',
      `无法连接本地 AI 网关 (${base})，请确认 FastAPI 服务已启动，或切换至形式语言模式离线求解。`
    );
  }

  if (!res.ok) {
    let errorCode = 'API_ERROR';
    let message = `AI 网关请求失败 (${res.status})`;
    try {
      const body = (await res.json()) as {
        error_code?: string;
        message?: string;
        detail?: { error_code?: string; message?: string } | string;
      };
      if (body.error_code) errorCode = body.error_code;
      if (body.message) message = body.message;
      if (body.detail && typeof body.detail === 'object') {
        if (body.detail.error_code) errorCode = body.detail.error_code;
        if (body.detail.message) message = body.detail.message;
      } else if (typeof body.detail === 'string') {
        message = body.detail;
      }
    } catch {
      // keep fallback message
    }

    if (errorCode === 'QUOTA_EXCEEDED') {
      message = 'AI 体验额度已满，可继续使用形式语言模式';
    }
    throw new GatewayApiError(res.status, errorCode, message);
  }

  return (await res.json()) as AiAnalyzeResponse;
}

export async function confirmAiCandidate(
  gatewayUrl: string,
  payload: AiConfirmPayload
): Promise<{ ok: boolean }> {
  const base = normalizeGatewayUrl(gatewayUrl);
  try {
    const res = await fetch(`${base}/api/ai/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      return { ok: false };
    }
    return (await res.json()) as { ok: boolean };
  } catch {
    return { ok: false };
  }
}
