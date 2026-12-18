import type { ApiResponse, CommandType, ErrorCode } from '@shared/game/types';

export const GAME_API_ENDPOINT = '/.netlify/functions/game';
const REQUEST_TIMEOUT_MS = 10_000;

export class ApiClientError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly nextAction?: string;

  constructor(code: ErrorCode, status: number, message: string, nextAction?: string) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.status = status;
    this.nextAction = nextAction;
  }
}

export function generateRequestId(prefix = 'req'): string {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  const token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${token}`;
}

export interface SendCommandOptions {
  command: CommandType;
  requestId?: string;
  roomCode?: string;
  matchId?: string;
  expectedRevision?: number;
  payload?: Record<string, unknown>;
  token?: string | null;
  signal?: AbortSignal;
}

export async function sendGameCommand(opts: SendCommandOptions): Promise<ApiResponse> {
  const requestId = opts.requestId ?? generateRequestId(opts.command.slice(0, 6));
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  const onOuterAbort = () => controller.abort();
  opts.signal?.addEventListener('abort', onOuterAbort);

  const headers: Record<string, string> = {
    'content-type': 'application/json',
  };
  if (opts.token) {
    headers.authorization = `Bearer ${opts.token}`;
  }

  try {
    const res = await fetch(GAME_API_ENDPOINT, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        command: opts.command,
        requestId,
        ...(opts.roomCode ? { roomCode: opts.roomCode } : {}),
        ...(opts.matchId ? { matchId: opts.matchId } : {}),
        ...(opts.expectedRevision !== undefined ? { expectedRevision: opts.expectedRevision } : {}),
        payload: opts.payload ?? {},
      }),
      signal: controller.signal,
    });

    let data: ApiResponse | null = null;
    try {
      data = (await res.json()) as ApiResponse;
    } catch {
      throw new ApiClientError(
        'INTERNAL_ERROR',
        res.status,
        'The game service returned an unreadable response.',
        'Check your connection and retry.',
      );
    }

    if (!res.ok || !data.ok) {
      throw new ApiClientError(
        data.error?.code ?? 'INTERNAL_ERROR',
        res.status,
        data.error?.message ?? 'Unable to complete that request.',
        data.error?.nextAction,
      );
    }

    return data;
  } catch (err) {
    if (err instanceof ApiClientError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiClientError(
        'INTERNAL_ERROR',
        0,
        'Request timed out while contacting the game service.',
        'Check your connection and click Retry.',
      );
    }
    throw new ApiClientError(
      'INTERNAL_ERROR',
      0,
      'Cannot reach the game service right now.',
      'Ensure you are online and click Retry.',
    );
  } finally {
    window.clearTimeout(timeout);
    opts.signal?.removeEventListener('abort', onOuterAbort);
  }
}

export function formatClientError(err: unknown): { message: string; nextAction?: string; code?: ErrorCode } {
  if (err instanceof ApiClientError) {
    return { message: err.message, nextAction: err.nextAction, code: err.code };
  }
  return { message: 'Something unexpected interrupted that action. Please retry.' };
}
