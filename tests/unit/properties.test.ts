import { describe, expect, it } from 'vitest';
import {
  acknowledgePhase,
  addPlayerToRoom,
  assertRoomInvariants,
  createInitialRoomState,
  createRng,
  DISTRICT_IDS,
  EDGES,
  lockPlayerPlan,
  pickOne,
  ROLE_IDS,
  savePlayerDraft,
  setSeatReady,
  startMatch,
  toClientSnapshot,
  type PlannedAction,
} from '@shared/game';

function randomDraftSlot(slot: 1 | 2, rng: () => number): PlannedAction {
  const kind = pickOne(['inspect', 'drain', 'repair', 'deliver', 'support', 'protect', 'pass'] as const, rng);
  if (kind === 'pass') {
    return { slot, type: 'pass', targetType: 'none', targetId: null };
  }
  if (kind === 'repair') {
    if (rng() < 0.6) {
      return { slot, type: 'repair', targetType: 'edge', targetId: pickOne(EDGES, rng).id };
    }
    return { slot, type: 'repair', targetType: 'district', targetId: pickOne(DISTRICT_IDS, rng) };
  }
  return { slot, type: kind, targetType: 'district', targetId: pickOne(DISTRICT_IDS, rng) };
}

describe('Property & invariant tests across 2..8 players (Section 77)', () => {
  it('maintains every invariant across randomized 3-round matches for 2 through 8 players', () => {
    for (let players = 2; players <= 8; players++) {
      for (let seedOffset = 0; seedOffset < 3; seedOffset++) {
        const seed = 1000 * players + seedOffset * 37 + 11;
        const rng = createRng(seed, 999);
        const now = 5_000_000;

        let state = createInitialRoomState({
          roomId: `room_${players}_${seedOffset}`,
          roomCode: `TEST${players}${seedOffset}`,
          matchId: `match_${players}_${seedOffset}`,
          hostSeatId: 'seat_0',
          hostNickname: 'Player0',
          hostAvatar: 'compass',
          hostRole: pickOne(ROLE_IDS, rng),
          seed,
          now,
        });
        assertRoomInvariants(state);

        for (let i = 1; i < players; i++) {
          state = addPlayerToRoom(state, {
            seatId: `seat_${i}`,
            nickname: `Player${i}`,
            avatar: 'anchor',
            role: pickOne(ROLE_IDS, rng),
            now: now + i,
          });
          assertRoomInvariants(state);
        }

        for (let i = 0; i < players; i++) {
          state = setSeatReady(state, `seat_${i}`, true, now + 20 + i);
        }
        state = startMatch(state, 'seat_0', seed, now + 100);
        assertRoomInvariants(state);

        for (let round = 0; round < 3; round++) {
          // Briefing -> Planning
          for (let i = 0; i < players; i++) {
            state = acknowledgePhase(state, `seat_${i}`, now + 200 + round * 1000 + i);
          }
          expect(state.phase).toBe('PLANNING');
          assertRoomInvariants(state);

          // Random drafts & locks
          for (let i = 0; i < players; i++) {
            state = savePlayerDraft(
              state,
              `seat_${i}`,
              [randomDraftSlot(1, rng), randomDraftSlot(2, rng)],
              now + 400 + round * 1000 + i,
            );
            state = lockPlayerPlan(state, `seat_${i}`, now + 500 + round * 1000 + i);
            assertRoomInvariants(state);
          }
          expect(state.phase).toBe('DEBRIEF');
          assertRoomInvariants(state);

          // Verify snapshot sanitization
          const snap = toClientSnapshot(state, 'seat_0');
          expect(JSON.stringify(snap)).not.toMatch(/tokenHash|receipts|lastPingBySeat/);
          expect(snap.teamScore).toBeGreaterThanOrEqual(0);
          expect(snap.teamScore).toBeLessThanOrEqual(100);

          // Debrief -> Next briefing or Finished
          for (let i = 0; i < players; i++) {
            state = acknowledgePhase(state, `seat_${i}`, now + 700 + round * 1000 + i);
          }
        }

        expect(state.phase).toBe('FINISHED');
        expect(state.roundResults).toHaveLength(3);
        expect(state.finalResults).not.toBeNull();
        expect(state.finalResults!.finalScore).toBeGreaterThanOrEqual(0);
        expect(state.finalResults!.finalScore).toBeLessThanOrEqual(100);
        assertRoomInvariants(state);
      }
    }
  });
});
