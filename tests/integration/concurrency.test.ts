import { describe, expect, it } from 'vitest';
import { MemoryRoomStore } from '@server/memoryStore';
import { createGameService } from '@server/service';
import type { ApiResponse } from '@shared/game/types';

async function callApi(
  handler: (req: Request) => Promise<Response>,
  body: unknown,
  token?: string,
): Promise<{ status: number; data: ApiResponse }> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const req = new Request('http://localhost/.netlify/functions/game', {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  const res = await handler(req);
  const data = (await res.json()) as ApiResponse;
  return { status: res.status, data };
}

describe('Storage concurrency, idempotency, and security (Section 78, 83)', () => {
  it('prevents 9th player join and handles simultaneous 8th-seat race cleanly', async () => {
    const store = new MemoryRoomStore();
    const handler = createGameService({ store, logger: () => {} });

    const created = await callApi(handler, {
      command: 'createRoom',
      requestId: 'req_create_001',
      payload: { nickname: 'Host', avatar: 'compass', role: 'surveyor' },
    });
    expect(created.status).toBe(201);
    const roomCode = created.data.session!.roomCode;

    // Fill seats 2..7
    for (let i = 2; i <= 7; i++) {
      const joined = await callApi(handler, {
        command: 'joinRoom',
        requestId: `req_join_00${i}`,
        roomCode,
        payload: {
          nickname: `Crew${i}`,
          avatar: 'anchor',
          role: 'engineer',
          joinAttemptId: `join_att_00${i}`,
        },
      });
      expect(joined.status).toBe(200);
    }

    // Two players race simultaneously for seat 8
    const [r8a, r8b] = await Promise.all([
      callApi(handler, {
        command: 'joinRoom',
        requestId: 'req_join_race_a',
        roomCode,
        payload: { nickname: 'RacerA', avatar: 'wave', role: 'coordinator', joinAttemptId: 'join_race_a' },
      }),
      callApi(handler, {
        command: 'joinRoom',
        requestId: 'req_join_race_b',
        roomCode,
        payload: { nickname: 'RacerB', avatar: 'shield', role: 'liaison', joinAttemptId: 'join_race_b' },
      }),
    ]);

    const statuses = [r8a.status, r8b.status].sort();
    expect(statuses).toEqual([200, 409]);
    const winner = r8a.status === 200 ? r8a : r8b;
    expect(winner.data.snapshot!.roster).toHaveLength(8);
    const loser = r8a.status === 409 ? r8a : r8b;
    expect(loser.data.error?.code).toBe('ROOM_FULL');
  });

  it('replays idempotent mutations without double-applying and rejects mismatched payload reuse', async () => {
    const store = new MemoryRoomStore();
    const handler = createGameService({ store, logger: () => {} });

    const created = await callApi(handler, {
      command: 'createRoom',
      requestId: 'req_idem_create',
      payload: { nickname: 'Alpha', avatar: 'compass', role: 'surveyor' },
    });
    const { roomCode, token } = created.data.session!;

    const first = await callApi(
      handler,
      {
        command: 'chooseRole',
        requestId: 'req_idem_role_1',
        roomCode,
        payload: { role: 'engineer' },
      },
      token,
    );
    expect(first.status).toBe(200);
    expect(first.data.snapshot!.roster[0]!.role).toBe('engineer');
    const rev = first.data.revision;

    // Replay same requestId + same payload -> idempotent OK, revision unchanged
    const replay = await callApi(
      handler,
      {
        command: 'chooseRole',
        requestId: 'req_idem_role_1',
        roomCode,
        payload: { role: 'engineer' },
      },
      token,
    );
    expect(replay.status).toBe(200);
    expect(replay.data.revision).toBe(rev);

    // Reuse same requestId with different payload -> 409 IDEMPOTENCY_MISMATCH
    const mismatch = await callApi(
      handler,
      {
        command: 'chooseRole',
        requestId: 'req_idem_role_1',
        roomCode,
        payload: { role: 'liaison' },
      },
      token,
    );
    expect(mismatch.status).toBe(409);
    expect(mismatch.data.error?.code).toBe('IDEMPOTENCY_MISMATCH');
  });

  it('retries cleanly on transient CAS failure without double-spending', async () => {
    let injected = false;
    const store = new MemoryRoomStore({
      beforeWrite(op) {
        if (op === 'cas' && !injected) {
          injected = true;
          throw new Error('Simulated transient storage blip');
        }
      },
    });
    const handler = createGameService({ store, logger: () => {} });

    const created = await callApi(handler, {
      command: 'createRoom',
      requestId: 'req_cas_create',
      payload: { nickname: 'Alpha', avatar: 'compass', role: 'surveyor' },
    });
    const { roomCode, token } = created.data.session!;

    const firstAttempt = await callApi(
      handler,
      {
        command: 'setReady',
        requestId: 'req_cas_ready_1',
        roomCode,
        payload: { ready: true },
      },
      token,
    );
    expect(firstAttempt.status).toBe(500);

    // Retry with same requestId succeeds cleanly
    const retry = await callApi(
      handler,
      {
        command: 'setReady',
        requestId: 'req_cas_ready_1',
        roomCode,
        payload: { ready: true },
      },
      token,
    );
    expect(retry.status).toBe(200);
    expect(retry.data.snapshot!.roster[0]!.ready).toBe(true);
  });

  it('rejects malformed JSON, oversized payloads, invalid tokens, and forged host commands', async () => {
    const store = new MemoryRoomStore();
    const handler = createGameService({ store, logger: () => {} });

    // Malformed JSON
    const malformed = await callApi(handler, '{not valid json');
    expect(malformed.status).toBe(400);

    // Oversized payload (> 16KB)
    const huge = await callApi(handler, JSON.stringify({ pad: 'x'.repeat(20_000) }));
    expect(huge.status).toBe(413);

    const created = await callApi(handler, {
      command: 'createRoom',
      requestId: 'req_sec_create',
      payload: { nickname: 'Host', avatar: 'compass', role: 'surveyor' },
    });
    const { roomCode } = created.data.session!;

    // Join second player (non-host)
    const guest = await callApi(handler, {
      command: 'joinRoom',
      requestId: 'req_sec_join',
      roomCode,
      payload: { nickname: 'Guest', avatar: 'anchor', role: 'engineer', joinAttemptId: 'sec_join_1' },
    });
    const guestToken = guest.data.session!.token;

    // Invalid bearer token
    const badTok = await callApi(
      handler,
      { command: 'getState', requestId: 'req_sec_badtok', roomCode, payload: {} },
      'invalid_token_value_123456',
    );
    expect(badTok.status).toBe(401);

    // Non-host trying host-only updateSettings
    const forbidden = await callApi(
      handler,
      {
        command: 'updateSettings',
        requestId: 'req_sec_forbid',
        roomCode,
        payload: { planningDurationSeconds: 90 },
      },
      guestToken,
    );
    expect(forbidden.status).toBe(403);

    // Extra unknown field rejected by strict schema
    const extraField = await callApi(
      handler,
      {
        command: 'setReady',
        requestId: 'req_sec_extra',
        roomCode,
        payload: { ready: true, funds: 9999 },
      },
      guestToken,
    );
    expect(extraField.status).toBe(400);

    // HTML/script tags in nickname rejected
    const xss = await callApi(handler, {
      command: 'createRoom',
      requestId: 'req_sec_xss',
      payload: { nickname: '<script>alert(1)</script>', avatar: 'compass', role: 'surveyor' },
    });
    expect(xss.status).toBe(400);
  });

  it('rejects stale commands from an earlier match after rematch', async () => {
    let clockNow = 1_000_000;
    const store = new MemoryRoomStore();
    const handler = createGameService({ store, now: () => clockNow, logger: () => {} });

    const a = await callApi(handler, {
      command: 'createRoom',
      requestId: 'req_rm_a',
      payload: { nickname: 'A', avatar: 'compass', role: 'surveyor' },
    });
    const roomCode = a.data.session!.roomCode;
    const tokA = a.data.session!.token;
    const b = await callApi(handler, {
      command: 'joinRoom',
      requestId: 'req_rm_b',
      roomCode,
      payload: { nickname: 'B', avatar: 'anchor', role: 'engineer', joinAttemptId: 'rm_join_b' },
    });
    const tokB = b.data.session!.token;
    const oldMatchId = a.data.snapshot!.matchId;

    await callApi(handler, { command: 'setReady', requestId: 'req_rm_ra', roomCode, payload: { ready: true } }, tokA);
    await callApi(handler, { command: 'setReady', requestId: 'req_rm_rb', roomCode, payload: { ready: true } }, tokB);
    await callApi(handler, { command: 'startMatch', requestId: 'req_rm_start', roomCode, payload: {} }, tokA);

    for (let r = 0; r < 3; r++) {
      await callApi(handler, { command: 'acknowledge', requestId: `req_rm_ba_${r}`, roomCode, payload: {} }, tokA);
      await callApi(handler, { command: 'acknowledge', requestId: `req_rm_bb_${r}`, roomCode, payload: {} }, tokB);
      await callApi(handler, { command: 'lockPlan', requestId: `req_rm_la_${r}`, roomCode, payload: {} }, tokA);
      await callApi(handler, { command: 'lockPlan', requestId: `req_rm_lb_${r}`, roomCode, payload: {} }, tokB);
      await callApi(handler, { command: 'acknowledge', requestId: `req_rm_da_${r}`, roomCode, payload: {} }, tokA);
      await callApi(handler, { command: 'acknowledge', requestId: `req_rm_db_${r}`, roomCode, payload: {} }, tokB);
      clockNow += 1000;
    }

    const rematched = await callApi(
      handler,
      { command: 'rematch', requestId: 'req_rm_go', roomCode, payload: {} },
      tokA,
    );
    expect(rematched.status).toBe(200);
    expect(rematched.data.snapshot!.matchId).not.toBe(oldMatchId);

    const stale = await callApi(
      handler,
      {
        command: 'lockPlan',
        requestId: 'req_rm_stale',
        roomCode,
        matchId: oldMatchId,
        payload: {},
      },
      tokA,
    );
    expect(stale.status).toBe(409);
    expect(stale.data.error?.code).toBe('STALE_MATCH');
  });
});
