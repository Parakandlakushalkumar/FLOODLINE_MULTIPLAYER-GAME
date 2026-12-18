import {
  MAX_JSON_BODY_BYTES,
  MAX_RECEIPTS,
  SCHEMA_VERSION,
} from '../shared/game/constants';
import {
  acknowledgePhase,
  addPlayerToRoom,
  addTeamPing,
  createInitialRoomState,
  EngineError,
  isRoomExpired,
  leaveRoom,
  lockPlayerPlan,
  progressDeadlines,
  refreshPresenceAndHost,
  rematchRoom,
  removeSeatByHost,
  savePlayerDraft,
  setSeatReady,
  setSeatRole,
  startMatch,
  toClientSnapshot,
  unlockPlayerPlan,
  updateRoomSettings,
  voteSkipAbsent,
} from '../shared/game/engine';
import {
  chooseRolePayloadSchema,
  commandEnvelopeSchema,
  createRoomPayloadSchema,
  emptyPayloadSchema,
  joinRoomPayloadSchema,
  pingPayloadSchema,
  removeSeatPayloadSchema,
  roomCodeSchema,
  saveDraftPayloadSchema,
  setReadyPayloadSchema,
  settingsPatchSchema,
} from '../shared/game/schemas';
import type {
  ApiResponse,
  ErrorCode,
  IdempotencyReceipt,
  ServerRoomRecord,
} from '../shared/game/types';
import {
  hashPayload,
  hashToken,
  randomId,
  randomRoomCode,
  randomSeed,
  randomSessionToken,
  timingSafeEqualHex,
} from './crypto';
import type { RoomStore } from './storage';

const MAX_CAS_RETRIES = 6;
const MAX_ROOM_CREATE_ATTEMPTS = 8;
const INVALID_TOKEN_WINDOW_MS = 60_000;
const MAX_INVALID_TOKENS_PER_WINDOW = 20;

const SECURITY_HEADERS: Record<string, string> = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store, no-cache, must-revalidate',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
};

export interface ServiceOptions {
  store: RoomStore;
  now?: () => number;
  logger?: (entry: Record<string, unknown>) => void;
}

function defaultLogger(entry: Record<string, unknown>): void {
  // Structured, redacted operational log — never writes raw tokens or full player payloads.
  console.log(JSON.stringify(entry));
}

function jsonResponse(status: number, body: ApiResponse): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: SECURITY_HEADERS,
  });
}

function errorBody(
  requestId: string,
  now: number,
  code: ErrorCode,
  message: string,
  nextAction?: string,
): ApiResponse {
  return {
    ok: false,
    requestId,
    revision: null,
    serverNow: now,
    snapshot: null,
    error: {
      code,
      message,
      ...(nextAction ? { nextAction } : {}),
    },
  };
}

function parseBearerToken(req: Request): string | null {
  const header = req.headers.get('authorization');
  if (!header) return null;
  const parts = header.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0]?.toLowerCase() !== 'bearer' || !parts[1]) return null;
  return parts[1];
}

function authenticateSeat(record: ServerRoomRecord, token: string | null): string | null {
  if (!token || token.length < 16 || token.length > 200) return null;
  const presentedHash = hashToken(token);
  for (const [seatId, storedHash] of Object.entries(record.tokenHashes)) {
    if (timingSafeEqualHex(presentedHash, storedHash)) {
      return seatId;
    }
  }
  return null;
}

function recordReceipt(record: ServerRoomRecord, receipt: IdempotencyReceipt): void {
  record.receipts = [...record.receipts, receipt].slice(-MAX_RECEIPTS);
}

function redactRoomCode(code: string | undefined): string | null {
  if (!code) return null;
  return `${code.slice(0, 2)}****`;
}

async function sleepJitter(attempt: number): Promise<void> {
  const base = Math.min(80, 12 * 2 ** attempt);
  const jitter = Math.floor(Math.random() * 18);
  await new Promise((r) => setTimeout(r, base + jitter));
}

function cloneRecord<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function createGameService(options: ServiceOptions) {
  const { store, now: clock = () => Date.now(), logger = defaultLogger } = options;

  return async function handleGameRequest(req: Request): Promise<Response> {
    const startMs = clock();
    let requestId = 'req_unknown';
    let commandName = 'unknown';
    let roomCodeLog: string | null = null;

    const finish = (status: number, body: ApiResponse, outcomeCode: string) => {
      logger({
        event: 'game_api',
        requestId,
        command: commandName,
        room: roomCodeLog,
        status,
        code: outcomeCode,
        revision: body.revision,
        durationMs: Math.max(0, clock() - startMs),
        store: store.kind,
      });
      return jsonResponse(status, body);
    };

    // Lightweight health endpoint for GET requests without exposing room records
    if (req.method === 'GET') {
      const now = clock();
      return new Response(
        JSON.stringify({
          ok: true,
          service: 'floodline-delta-dispatch',
          schemaVersion: SCHEMA_VERSION,
          serverNow: now,
        }),
        { status: 200, headers: SECURITY_HEADERS },
      );
    }

    if (req.method !== 'POST') {
      return finish(
        405,
        errorBody(requestId, clock(), 'VALIDATION_ERROR', 'Use POST with JSON body for game commands.'),
        'METHOD_NOT_ALLOWED',
      );
    }

    const contentType = req.headers.get('content-type') ?? '';
    if (!contentType.toLowerCase().includes('application/json')) {
      return finish(
        415,
        errorBody(requestId, clock(), 'VALIDATION_ERROR', 'Content-Type must be application/json.'),
        'UNSUPPORTED_MEDIA_TYPE',
      );
    }

    const rawText = await req.text();
    if (Buffer.byteLength(rawText, 'utf8') > MAX_JSON_BODY_BYTES) {
      return finish(
        413,
        errorBody(requestId, clock(), 'PAYLOAD_TOO_LARGE', 'Request payload exceeds allowed size.'),
        'PAYLOAD_TOO_LARGE',
      );
    }

    let rawJson: unknown;
    try {
      rawJson = JSON.parse(rawText);
    } catch {
      return finish(
        400,
        errorBody(requestId, clock(), 'VALIDATION_ERROR', 'Malformed JSON body.', 'Retry the action.'),
        'MALFORMED_JSON',
      );
    }

    const envParsed = commandEnvelopeSchema.safeParse(rawJson);
    if (!envParsed.success) {
      const msg = envParsed.error.issues[0]?.message ?? 'Invalid command envelope.';
      return finish(400, errorBody(requestId, clock(), 'VALIDATION_ERROR', msg), 'INVALID_ENVELOPE');
    }

    const env = envParsed.data;
    requestId = env.requestId;
    commandName = env.command;
    const now = clock();

    try {
      // ---- CREATE ROOM ----
      if (env.command === 'createRoom') {
        const parsed = createRoomPayloadSchema.safeParse(env.payload);
        if (!parsed.success) {
          return finish(
            400,
            errorBody(requestId, now, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid room data.'),
            'VALIDATION_ERROR',
          );
        }

        const payloadHash = hashPayload(parsed.data);
        const hostSeatId = randomId('seat');
        const token = randomSessionToken();
        const tokenHash = hashToken(token);
        const roomId = randomId('room');
        const matchId = randomId('match');
        const seed = randomSeed();

        for (let attempt = 0; attempt < MAX_ROOM_CREATE_ATTEMPTS; attempt++) {
          const roomCode = randomRoomCode();
          roomCodeLog = redactRoomCode(roomCode);
          const state = createInitialRoomState({
            roomId,
            roomCode,
            matchId,
            hostSeatId,
            hostNickname: parsed.data.nickname,
            hostAvatar: parsed.data.avatar,
            hostRole: parsed.data.role,
            seed,
            now,
          });
          const record: ServerRoomRecord = {
            state,
            tokenHashes: { [hostSeatId]: tokenHash },
            joinReceipts: {},
            receipts: [
              {
                requestId,
                actorSeatId: hostSeatId,
                command: 'createRoom',
                payloadHash,
                statusCode: 201,
                responseCode: 'CREATED',
                createdAt: now,
              },
            ],
            invalidTokenAttempts: 0,
            lastPingBySeat: {},
            rateLimits: { invalidWindowStart: now, invalidCount: 0 },
          };
          const created = await store.createIfAbsent(roomCode, record);
          if (created.created) {
            return finish(
              201,
              {
                ok: true,
                requestId,
                revision: state.revision,
                serverNow: now,
                snapshot: toClientSnapshot(state, hostSeatId),
                session: { roomCode, seatId: hostSeatId, token },
              },
              'CREATED',
            );
          }
        }

        return finish(
          503,
          errorBody(requestId, now, 'CONFLICT', 'Could not allocate a unique room code. Please try again.'),
          'ROOM_CODE_COLLISION',
        );
      }

      // ---- All remaining commands require a valid room code ----
      const codeParsed = roomCodeSchema.safeParse(env.roomCode ?? '');
      if (!codeParsed.success) {
        return finish(
          400,
          errorBody(
            requestId,
            now,
            'INVALID_CODE',
            'Enter a valid 6-character room code (no 0, O, 1, or I).',
            'Double-check the room code shared by the host.',
          ),
          'INVALID_CODE',
        );
      }
      const roomCode = codeParsed.data;
      roomCodeLog = redactRoomCode(roomCode);

      // ---- JOIN ROOM ----
      if (env.command === 'joinRoom') {
        const parsed = joinRoomPayloadSchema.safeParse(env.payload);
        if (!parsed.success) {
          return finish(
            400,
            errorBody(requestId, now, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Invalid join request.'),
            'VALIDATION_ERROR',
          );
        }
        const payloadHash = hashPayload({
          nickname: parsed.data.nickname,
          avatar: parsed.data.avatar,
          role: parsed.data.role,
        });

        for (let attempt = 0; attempt < MAX_CAS_RETRIES; attempt++) {
          const loaded = await store.read(roomCode);
          if (!loaded) {
            return finish(
              404,
              errorBody(
                requestId,
                now,
                'ROOM_NOT_FOUND',
                `Room ${roomCode} was not found.`,
                'Check the room code or ask the host to create a new room.',
              ),
              'ROOM_NOT_FOUND',
            );
          }
          const rec = cloneRecord(loaded.record);
          if (rec.state.schemaVersion !== SCHEMA_VERSION) {
            return finish(
              409,
              errorBody(requestId, now, 'CONFLICT', 'Room uses an unsupported schema version.'),
              'SCHEMA_MISMATCH',
            );
          }
          if (isRoomExpired(rec.state, now)) {
            return finish(
              410,
              errorBody(
                requestId,
                now,
                'ROOM_EXPIRED',
                `Room ${roomCode} has expired.`,
                'Create a new room to play again.',
              ),
              'ROOM_EXPIRED',
            );
          }

          // Safe retry for joinAttemptId: do NOT spawn a second seat or leak another player's token.
          const existingJoin = rec.joinReceipts[parsed.data.joinAttemptId];
          if (existingJoin) {
            if (existingJoin.payloadHash !== payloadHash) {
              return finish(
                409,
                errorBody(requestId, now, 'IDEMPOTENCY_MISMATCH', 'Join attempt ID was reused with different data.'),
                'IDEMPOTENCY_MISMATCH',
              );
            }
            const presented = parseBearerToken(req);
            const matchedSeat = authenticateSeat(rec, presented);
            if (matchedSeat && matchedSeat === existingJoin.seatId) {
              return finish(
                200,
                {
                  ok: true,
                  requestId,
                  revision: rec.state.revision,
                  serverNow: now,
                  snapshot: toClientSnapshot(rec.state, matchedSeat),
                },
                'JOIN_ALREADY_PROCESSED',
              );
            }
            return finish(
              409,
              errorBody(
                requestId,
                now,
                'CONFLICT',
                'This join request was already processed.',
                'Refresh or enter the lobby if you already joined.',
              ),
              'JOIN_ALREADY_PROCESSED',
            );
          }

          // Update stale presence before checking capacity
          refreshPresenceAndHost(rec.state, now, null);

          const seatId = randomId('seat');
          const token = randomSessionToken();
          const tokenHash = hashToken(token);

          const nextState = addPlayerToRoom(rec.state, {
            seatId,
            nickname: parsed.data.nickname,
            avatar: parsed.data.avatar,
            role: parsed.data.role,
            now,
          });
          rec.state = nextState;
          rec.tokenHashes[seatId] = tokenHash;
          rec.joinReceipts[parsed.data.joinAttemptId] = {
            seatId,
            tokenHash,
            payloadHash,
            createdAt: now,
          };
          // Cap stored join receipts
          const joinKeys = Object.keys(rec.joinReceipts);
          if (joinKeys.length > MAX_RECEIPTS) {
            const oldest = joinKeys.sort(
              (a, b) => (rec.joinReceipts[a]?.createdAt ?? 0) - (rec.joinReceipts[b]?.createdAt ?? 0),
            );
            for (let i = 0; i < oldest.length - MAX_RECEIPTS; i++) {
              const k = oldest[i];
              if (k) delete rec.joinReceipts[k];
            }
          }
          recordReceipt(rec, {
            requestId,
            actorSeatId: seatId,
            command: 'joinRoom',
            payloadHash,
            statusCode: 200,
            responseCode: 'JOINED',
            createdAt: now,
          });

          const swap = await store.compareAndSwap(roomCode, rec, loaded.version);
          if (swap.swapped) {
            return finish(
              200,
              {
                ok: true,
                requestId,
                revision: nextState.revision,
                serverNow: now,
                snapshot: toClientSnapshot(nextState, seatId),
                session: { roomCode, seatId, token },
              },
              'JOINED',
            );
          }
          await sleepJitter(attempt);
        }

        return finish(
          409,
          errorBody(requestId, now, 'CONFLICT', 'Room was busy — please try joining again.'),
          'CAS_CONTENTION',
        );
      }

      // ---- Authenticated Commands (getState + mutations) ----
      const bearerToken = parseBearerToken(req);

      for (let attempt = 0; attempt < MAX_CAS_RETRIES; attempt++) {
        const loaded = await store.read(roomCode);
        if (!loaded) {
          return finish(
            404,
            errorBody(
              requestId,
              now,
              'ROOM_NOT_FOUND',
              `Room ${roomCode} was not found.`,
              'Check the room code or start a new room.',
            ),
            'ROOM_NOT_FOUND',
          );
        }

        const rec = cloneRecord(loaded.record);
        if (rec.state.schemaVersion !== SCHEMA_VERSION) {
          return finish(
            409,
            errorBody(requestId, now, 'CONFLICT', 'Room uses an unsupported schema version.'),
            'SCHEMA_MISMATCH',
          );
        }

        if (isRoomExpired(rec.state, now)) {
          return finish(
            410,
            errorBody(
              requestId,
              now,
              'ROOM_EXPIRED',
              `Room ${roomCode} has expired.`,
              'Create a new room to play again.',
            ),
            'ROOM_EXPIRED',
          );
        }

        // Check invalid-token rate limit per room
        const seatId = authenticateSeat(rec, bearerToken);
        if (!seatId) {
          if (now - rec.rateLimits.invalidWindowStart > INVALID_TOKEN_WINDOW_MS) {
            rec.rateLimits = { invalidWindowStart: now, invalidCount: 0 };
          }
          rec.rateLimits.invalidCount += 1;
          rec.invalidTokenAttempts += 1;
          if (rec.rateLimits.invalidCount > MAX_INVALID_TOKENS_PER_WINDOW) {
            return finish(
              429,
              errorBody(requestId, now, 'RATE_LIMITED', 'Too many invalid session attempts. Try again shortly.'),
              'RATE_LIMITED',
            );
          }
          await store.compareAndSwap(roomCode, rec, loaded.version).catch(() => {});
          return finish(
            401,
            errorBody(
              requestId,
              now,
              'UNAUTHORIZED',
              'Your session token is missing or invalid for this room.',
              'Rejoin the room with a valid link or nickname.',
            ),
            'UNAUTHORIZED',
          );
        }

        const activeSeat = rec.state.roster.find((s) => s.seatId === seatId && s.leftAt === null);
        if (!activeSeat) {
          return finish(
            401,
            errorBody(requestId, now, 'UNAUTHORIZED', 'This seat is no longer in the room.', 'Rejoin from the home screen.'),
            'SEAT_REMOVED',
          );
        }

        // Refresh presence / host migration & lazy deadline progression
        let stateMutated = refreshPresenceAndHost(rec.state, now, seatId);
        const progressed = progressDeadlines(rec.state, now);
        if (progressed.changed) {
          rec.state = progressed.state;
          stateMutated = true;
        }

        // ---- getState (authenticated read with lazy progression) ----
        if (env.command === 'getState') {
          if (stateMutated) {
            // Bump revision only if deadline actually transitioned phase; presence-only avoids churning revisions unnecessarily
            if (progressed.changed) {
              rec.state.updatedAt = now;
            }
            const swap = await store.compareAndSwap(roomCode, rec, loaded.version);
            if (!swap.swapped) {
              await sleepJitter(attempt);
              continue;
            }
          }
          return finish(
            200,
            {
              ok: true,
              requestId,
              revision: rec.state.revision,
              serverNow: now,
              snapshot: toClientSnapshot(rec.state, seatId),
            },
            'OK',
          );
        }

        // Reject commands targeted at a previous match (post-rematch safety)
        if (env.command !== 'rematch' && env.command !== 'leave' && env.matchId && env.matchId !== rec.state.matchId) {
          return finish(
            409,
            errorBody(
              requestId,
              now,
              'STALE_MATCH',
              'This action was sent from an earlier match.',
              'Review the current lobby or match state and try again.',
            ),
            'STALE_MATCH',
          );
        }

        // Idempotency receipt check
        const payloadHash = hashPayload({
          command: env.command,
          matchId: env.matchId ?? null,
          payload: env.payload,
        });
        const existingReceipt = rec.receipts.find((r) => r.requestId === requestId);
        if (existingReceipt) {
          if (existingReceipt.actorSeatId !== seatId || existingReceipt.payloadHash !== payloadHash) {
            return finish(
              409,
              errorBody(requestId, now, 'IDEMPOTENCY_MISMATCH', 'Request ID was reused with different parameters.'),
              'IDEMPOTENCY_MISMATCH',
            );
          }
          return finish(
            existingReceipt.statusCode,
            {
              ok: true,
              requestId,
              revision: rec.state.revision,
              serverNow: now,
              snapshot: toClientSnapshot(rec.state, seatId),
            },
            'IDEMPOTENT_REPLAY',
          );
        }

        // Execute mutation via pure engine
        let nextState = rec.state;
        switch (env.command) {
          case 'chooseRole': {
            const p = chooseRolePayloadSchema.safeParse(env.payload);
            if (!p.success) throw new EngineError('VALIDATION_ERROR', 400, p.error.issues[0]?.message ?? 'Invalid role.');
            nextState = setSeatRole(nextState, seatId, p.data.role, now);
            break;
          }
          case 'setReady': {
            const p = setReadyPayloadSchema.safeParse(env.payload);
            if (!p.success) throw new EngineError('VALIDATION_ERROR', 400, p.error.issues[0]?.message ?? 'Invalid ready flag.');
            nextState = setSeatReady(nextState, seatId, p.data.ready, now);
            break;
          }
          case 'updateSettings': {
            const p = settingsPatchSchema.safeParse(env.payload);
            if (!p.success) throw new EngineError('VALIDATION_ERROR', 400, p.error.issues[0]?.message ?? 'Invalid settings.');
            nextState = updateRoomSettings(nextState, seatId, p.data, now);
            break;
          }
          case 'startMatch': {
            const p = emptyPayloadSchema.safeParse(env.payload);
            if (!p.success) throw new EngineError('VALIDATION_ERROR', 400, 'Unexpected fields in startMatch.');
            nextState = startMatch(nextState, seatId, randomSeed(), now);
            break;
          }
          case 'saveDraft': {
            const p = saveDraftPayloadSchema.safeParse(env.payload);
            if (!p.success) throw new EngineError('VALIDATION_ERROR', 400, p.error.issues[0]?.message ?? 'Invalid draft slots.');
            nextState = savePlayerDraft(nextState, seatId, p.data.slots, now);
            break;
          }
          case 'lockPlan': {
            const p = emptyPayloadSchema.safeParse(env.payload);
            if (!p.success) throw new EngineError('VALIDATION_ERROR', 400, 'Unexpected fields in lockPlan.');
            nextState = lockPlayerPlan(nextState, seatId, now);
            break;
          }
          case 'unlockPlan': {
            const p = emptyPayloadSchema.safeParse(env.payload);
            if (!p.success) throw new EngineError('VALIDATION_ERROR', 400, 'Unexpected fields in unlockPlan.');
            nextState = unlockPlayerPlan(nextState, seatId, now);
            break;
          }
          case 'acknowledge': {
            const p = emptyPayloadSchema.safeParse(env.payload);
            if (!p.success) throw new EngineError('VALIDATION_ERROR', 400, 'Unexpected fields in acknowledge.');
            nextState = acknowledgePhase(nextState, seatId, now);
            break;
          }
          case 'skipAbsent': {
            const p = emptyPayloadSchema.safeParse(env.payload);
            if (!p.success) throw new EngineError('VALIDATION_ERROR', 400, 'Unexpected fields in skipAbsent.');
            nextState = voteSkipAbsent(nextState, seatId, now);
            break;
          }
          case 'ping': {
            const p = pingPayloadSchema.safeParse(env.payload);
            if (!p.success) throw new EngineError('VALIDATION_ERROR', 400, p.error.issues[0]?.message ?? 'Invalid ping.');
            nextState = addTeamPing(
              nextState,
              seatId,
              p.data.type,
              p.data.targetType,
              p.data.targetId,
              rec.lastPingBySeat[seatId],
              randomId('ping'),
              now,
            );
            rec.lastPingBySeat[seatId] = now;
            break;
          }
          case 'removeSeat': {
            const p = removeSeatPayloadSchema.safeParse(env.payload);
            if (!p.success) throw new EngineError('VALIDATION_ERROR', 400, 'Invalid seatId.');
            nextState = removeSeatByHost(nextState, seatId, p.data.seatId, now);
            delete rec.tokenHashes[p.data.seatId];
            break;
          }
          case 'rematch': {
            const p = emptyPayloadSchema.safeParse(env.payload);
            if (!p.success) throw new EngineError('VALIDATION_ERROR', 400, 'Unexpected fields in rematch.');
            nextState = rematchRoom(nextState, seatId, randomId('match'), randomSeed(), now);
            break;
          }
          case 'leave': {
            const p = emptyPayloadSchema.safeParse(env.payload);
            if (!p.success) throw new EngineError('VALIDATION_ERROR', 400, 'Unexpected fields in leave.');
            nextState = leaveRoom(nextState, seatId, now);
            if (nextState.phase === 'LOBBY') {
              delete rec.tokenHashes[seatId];
            }
            break;
          }
          default: {
            throw new EngineError('VALIDATION_ERROR', 400, 'Unsupported command.');
          }
        }

        rec.state = nextState;
        recordReceipt(rec, {
          requestId,
          actorSeatId: seatId,
          command: env.command,
          payloadHash,
          statusCode: 200,
          responseCode: 'OK',
          createdAt: now,
        });

        const swap = await store.compareAndSwap(roomCode, rec, loaded.version);
        if (swap.swapped) {
          return finish(
            200,
            {
              ok: true,
              requestId,
              revision: nextState.revision,
              serverNow: now,
              snapshot: toClientSnapshot(nextState, seatId),
            },
            'OK',
          );
        }
        await sleepJitter(attempt);
      }

      return finish(
        409,
        errorBody(requestId, now, 'CONFLICT', 'High contention updating room state. Please retry.', 'Try the action again.'),
        'CAS_CONTENTION',
      );
    } catch (err) {
      if (err instanceof EngineError) {
        return finish(
          err.httpStatus,
          errorBody(requestId, now, err.code, err.message, err.nextAction),
          err.code,
        );
      }
      logger({
        event: 'game_api_error',
        requestId,
        command: commandName,
        room: roomCodeLog,
        errorName: err instanceof Error ? err.name : 'UnknownError',
      });
      return finish(
        500,
        errorBody(requestId, now, 'INTERNAL_ERROR', 'Unable to process this request right now.', 'Wait a moment and retry.'),
        'INTERNAL_ERROR',
      );
    }
  };
}
