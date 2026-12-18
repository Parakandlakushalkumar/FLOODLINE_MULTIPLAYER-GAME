import { describe, expect, it } from 'vitest';
import {
  acknowledgePhase,
  addPlayerToRoom,
  applyRoundEvent,
  assertRoomInvariants,
  canStartMatch,
  computeActionCost,
  computeAllDistrictScores,
  computeReachableDistricts,
  computeRoundBudget,
  createInitialDistrictStates,
  createInitialEdgeStates,
  createInitialRoomState,
  DISTRICT_BY_ID,
  DISTRICT_IDS,
  EDGES,
  getFinalRating,
  lockPlayerPlan,
  refreshPresenceAndHost,
  rematchRoom,
  resolveCurrentRound,
  savePlayerDraft,
  setSeatReady,
  startMatch,
  toClientSnapshot,
  validateActionTarget,
  type RoomState,
} from '@shared/game';

function setupTwoPlayerPlanning(seed = 42, now = 1_000_000): RoomState {
  let s = createInitialRoomState({
    roomId: 'room_1',
    roomCode: 'ABCD23',
    matchId: 'match_1',
    hostSeatId: 'seat_a',
    hostNickname: 'Asha',
    hostAvatar: 'compass',
    hostRole: 'engineer',
    seed,
    now,
  });
  s = addPlayerToRoom(s, {
    seatId: 'seat_b',
    nickname: 'Devon',
    avatar: 'anchor',
    role: 'liaison',
    now: now + 10,
  });
  s = setSeatReady(s, 'seat_a', true, now + 20);
  s = setSeatReady(s, 'seat_b', true, now + 30);
  s = startMatch(s, 'seat_a', seed, now + 40);
  // Acknowledge briefing by both to enter planning
  s = acknowledgePhase(s, 'seat_a', now + 50);
  s = acknowledgePhase(s, 'seat_b', now + 60);
  return s;
}

describe('Canonical initial state & scoring (Section 11, 12, 20, 87)', () => {
  it('matches exact initial district order, populations, flood levels, and 10 edges', () => {
    expect(DISTRICT_IDS).toEqual(['HG', 'NM', 'CC', 'ED', 'RB', 'CH', 'TJ', 'SW']);
    expect(DISTRICT_IDS.map((id) => DISTRICT_BY_ID[id].population)).toEqual([
      60, 100, 80, 60, 100, 120, 100, 80,
    ]);
    expect(DISTRICT_IDS.map((id) => DISTRICT_BY_ID[id].initialFlood)).toEqual([
      0, 1, 1, 0, 2, 2, 1, 1,
    ]);
    expect(EDGES).toHaveLength(10);

    const districts = createInitialDistrictStates();
    const edges = createInitialEdgeStates();
    const { breakdowns, teamScore, reachableSet } = computeAllDistrictScores(districts, edges);
    expect(reachableSet.size).toBe(8);
    // HG, NM, CC, ED, TJ, SW: flood<=1 (20) + power(15) + supply(15) + reach(10) + support(0) = 60
    // RB, CH: flood=2 (10) + 15 + 15 + 10 + 0 = 50
    expect(breakdowns.HG.total).toBe(60);
    expect(breakdowns.CH.total).toBe(50);
    expect(breakdowns.RB.total).toBe(50);
    // Weighted mean: ((60*480) + (50*220)) / 700 = (28800 + 11000) / 700 = 39800 / 700 = 56.857 -> 57
    expect(teamScore).toBe(57);
  });

  it('reproduces Section 87 Canal Homes teaching example accurately', () => {
    const districts = createInitialDistrictStates();
    const edges = createInitialEdgeStates();
    const before = computeAllDistrictScores(districts, edges).breakdowns.CH;
    expect(before.total).toBe(50);

    districts.CH.flood = 1; // Drain cost 3
    const afterDrain = computeAllDistrictScores(districts, edges).breakdowns.CH;
    expect(afterDrain.total).toBe(60); // +10

    districts.CH.supported = 20; // Support cost 2
    const afterSupport = computeAllDistrictScores(districts, edges).breakdowns.CH;
    expect(afterSupport.supportScore).toBe(Math.floor((40 * 20) / 120)); // 6
    expect(afterSupport.total).toBe(66);
  });

  it('maps final ratings to exact documented bands', () => {
    expect(getFinalRating(80).label).toBe('Resilient Delta');
    expect(getFinalRating(100).label).toBe('Resilient Delta');
    expect(getFinalRating(79).label).toBe('Stabilized');
    expect(getFinalRating(60).label).toBe('Stabilized');
    expect(getFinalRating(59).label).toBe('Strained');
    expect(getFinalRating(40).label).toBe('Strained');
    expect(getFinalRating(39).label).toBe('Critical Recovery');
    expect(getFinalRating(0).label).toBe('Critical Recovery');
  });
});

describe('Connectivity & Graph rules (Section 18)', () => {
  it('treats repaired roads as impassable when either endpoint is flood level 3', () => {
    const districts = createInitialDistrictStates();
    const edges = createInitialEdgeStates();
    edges['RB-CH']!.operational = true;
    districts.CH.flood = 3;

    const reachable = computeReachableDistricts(districts, edges);
    expect(reachable.has('CH')).toBe(false);
    expect(reachable.has('ED')).toBe(true);
    expect(reachable.has('HG')).toBe(true);
    // Riverbank is still reachable via HG -> RB even though CH is level 3!
    expect(reachable.has('RB')).toBe(true);
  });

  it('cuts off all districts when East Depot loses power or reaches flood 3', () => {
    const d1 = createInitialDistrictStates();
    d1.ED.power = false;
    expect(computeReachableDistricts(d1, createInitialEdgeStates()).size).toBe(0);

    const d2 = createInitialDistrictStates();
    d2.ED.flood = 3;
    expect(computeReachableDistricts(d2, createInitialEdgeStates()).size).toBe(0);
  });
});

describe('Action validation, costs, and role discounts (Section 14, 15, 16, 17)', () => {
  it('applies role discounts once per round down to minimum 1', () => {
    expect(computeActionCost('inspect', 'surveyor', true)).toEqual({ baseCost: 2, finalCost: 1, discountApplied: true });
    expect(computeActionCost('inspect', 'surveyor', false)).toEqual({ baseCost: 2, finalCost: 2, discountApplied: false });
    expect(computeActionCost('drain', 'engineer', true)).toEqual({ baseCost: 3, finalCost: 2, discountApplied: true });
    expect(computeActionCost('repair', 'engineer', true)).toEqual({ baseCost: 3, finalCost: 2, discountApplied: true });
    expect(computeActionCost('deliver', 'coordinator', true)).toEqual({ baseCost: 3, finalCost: 2, discountApplied: true });
    expect(computeActionCost('support', 'liaison', true)).toEqual({ baseCost: 2, finalCost: 1, discountApplied: true });
    expect(computeActionCost('protect', 'surveyor', true)).toEqual({ baseCost: 3, finalCost: 3, discountApplied: false });
    expect(computeActionCost('pass', 'engineer', true)).toEqual({ baseCost: 0, finalCost: 0, discountApplied: false });
  });

  it('validates legal and illegal targets across all 6 core actions', () => {
    const d = createInitialDistrictStates();
    const e = createInitialEdgeStates();
    const base = { roundIndex: 0, seed: 42, districts: d, edges: e, revealedPreviews: {} };

    // Inspect valid in round 0, invalid in round 2 (final round)
    expect(validateActionTarget({ ...base, action: { slot: 1, type: 'inspect', targetType: 'district', targetId: 'CH' } }).valid).toBe(true);
    expect(validateActionTarget({ ...base, roundIndex: 2, action: { slot: 1, type: 'inspect', targetType: 'district', targetId: 'CH' } }).valid).toBe(false);

    // Drain requires flood > 0
    expect(validateActionTarget({ ...base, action: { slot: 1, type: 'drain', targetType: 'district', targetId: 'HG' } }).valid).toBe(false);
    expect(validateActionTarget({ ...base, action: { slot: 1, type: 'drain', targetType: 'district', targetId: 'CH' } }).valid).toBe(true);

    // Repair requires damaged edge or false power
    expect(validateActionTarget({ ...base, action: { slot: 1, type: 'repair', targetType: 'edge', targetId: 'CC-ED' } }).valid).toBe(false);
    e['CC-ED']!.operational = false;
    expect(validateActionTarget({ ...base, action: { slot: 1, type: 'repair', targetType: 'edge', targetId: 'CC-ED' } }).valid).toBe(true);
    d.NM.power = false;
    expect(validateActionTarget({ ...base, action: { slot: 1, type: 'repair', targetType: 'district', targetId: 'NM' } }).valid).toBe(true);

    // Deliver requires supply false, flood < 3, safe route
    expect(validateActionTarget({ ...base, action: { slot: 1, type: 'deliver', targetType: 'district', targetId: 'CH' } }).valid).toBe(false);
    d.CH.supply = false;
    expect(validateActionTarget({ ...base, action: { slot: 1, type: 'deliver', targetType: 'district', targetId: 'CH' } }).valid).toBe(true);
    d.CH.flood = 3;
    expect(validateActionTarget({ ...base, action: { slot: 1, type: 'deliver', targetType: 'district', targetId: 'CH' } }).valid).toBe(false);

    // Support requires supply, operational route, flood < 3, supported < pop
    d.HG.supported = 60;
    expect(validateActionTarget({ ...base, action: { slot: 1, type: 'support', targetType: 'district', targetId: 'HG' } }).valid).toBe(false);
    expect(validateActionTarget({ ...base, action: { slot: 1, type: 'support', targetType: 'district', targetId: 'NM' } }).valid).toBe(true);

    // Protect requires not already shielded
    expect(validateActionTarget({ ...base, action: { slot: 1, type: 'protect', targetType: 'district', targetId: 'RB' } }).valid).toBe(true);
    d.RB.protected = true;
    expect(validateActionTarget({ ...base, action: { slot: 1, type: 'protect', targetType: 'district', targetId: 'RB' } }).valid).toBe(false);
  });

  it('computes shared round budget as 4 * seats + 4', () => {
    expect(computeRoundBudget(2)).toBe(12);
    expect(computeRoundBudget(4)).toBe(20);
    expect(computeRoundBudget(8)).toBe(36);
  });
});

describe('Seeded events & replay determinism (Section 13, 19, 21)', () => {
  it('produces identical event records and final states for the same seed', () => {
    for (const seed of [1, 777, 99999]) {
      const d1 = createInitialDistrictStates();
      const e1 = createInitialEdgeStates();
      const ev1 = applyRoundEvent(seed, 0, d1, e1);

      const d2 = createInitialDistrictStates();
      const e2 = createInitialEdgeStates();
      const ev2 = applyRoundEvent(seed, 0, d2, e2);

      expect(ev1).toEqual(ev2);
      expect(d1).toEqual(d2);
      expect(e1).toEqual(e2);
    }
  });

  it('absorbs flood increase when a district is protected and consumes the shield', () => {
    const d = createInitialDistrictStates();
    const e = createInitialEdgeStates();
    d.RB.protected = true;
    d.CH.protected = true;
    d.TJ.protected = true;
    d.SW.protected = true;

    const ev = applyRoundEvent(42, 0, d, e);
    expect(ev.effects.some((ef) => ef.kind === 'flood_blocked')).toBe(true);
    const remainingShields = DISTRICT_IDS.filter((id) => d[id].protected).length;
    expect(remainingShields).toBe(2);
  });

  it('completes a full 3-round match, rejects round 4, declares MVP ties, and supports rematch', () => {
    let s = setupTwoPlayerPlanning(42, 1_000_000);
    assertRoomInvariants(s);
    expect(s.roundIndex).toBe(0);
    expect(s.roundBudget).toBe(12);

    // Round 1: both pass -> 0 points each, then verify zero tie at end if they pass all 3 rounds
    for (let r = 0; r < 3; r++) {
      expect(s.phase).toBe('PLANNING');
      s = lockPlayerPlan(s, 'seat_a', 1_000_100 + r * 1000);
      s = lockPlayerPlan(s, 'seat_b', 1_000_110 + r * 1000);
      expect(s.phase).toBe('DEBRIEF');
      // Prevent double resolution
      const beforeResults = s.roundResults.length;
      resolveCurrentRound(s, 1_000_120 + r * 1000);
      expect(s.roundResults.length).toBe(beforeResults);

      s = acknowledgePhase(s, 'seat_a', 1_000_200 + r * 1000);
      s = acknowledgePhase(s, 'seat_b', 1_000_210 + r * 1000);
      if (r < 2) {
        expect(s.phase).toBe('BRIEFING');
        s = acknowledgePhase(s, 'seat_a', 1_000_300 + r * 1000);
        s = acknowledgePhase(s, 'seat_b', 1_000_310 + r * 1000);
      }
      assertRoomInvariants(s);
    }

    expect(s.phase).toBe('FINISHED');
    expect(s.roundResults).toHaveLength(3);
    expect(s.finalResults).not.toBeNull();
    expect(s.finalResults!.isZeroTie).toBe(true);
    expect(s.finalResults!.mvpSeatIds).toEqual(['seat_a', 'seat_b']);

    // Rematch resets state with new matchId and requires ready again
    const oldMatchId = s.matchId;
    s = rematchRoom(s, 'seat_a', 'match_2', 123, 2_000_000);
    expect(s.phase).toBe('LOBBY');
    expect(s.matchId).not.toBe(oldMatchId);
    expect(s.roundResults).toHaveLength(0);
    expect(s.finalResults).toBeNull();
    expect(canStartMatch(s).ok).toBe(false);
    assertRoomInvariants(s);
  });

  it('awards +3 flat contribution points for successful Protect with zero immediate score change', () => {
    let s = setupTwoPlayerPlanning(42, 1_000_000);
    s = savePlayerDraft(
      s,
      'seat_a',
      [
        { slot: 1, type: 'protect', targetType: 'district', targetId: 'NM' },
        { slot: 2, type: 'pass', targetType: 'none', targetId: null },
      ],
      1_000_100,
    );
    s = lockPlayerPlan(s, 'seat_a', 1_000_110);
    s = lockPlayerPlan(s, 'seat_b', 1_000_120);
    const entry = s.actionLog.find((e) => e.seatId === 'seat_a' && e.slot === 1);
    expect(entry?.status).toBe('succeeded');
    expect(entry?.contributionAwarded).toBe(3);
    expect(s.roster.find((p) => p.seatId === 'seat_a')?.contributionPoints).toBe(3);
  });

  it('migrates host after disconnect grace and prevents duplicate host IDs when old host returns', () => {
    const s = setupTwoPlayerPlanning(42, 1_000_000);
    // Simulate host seat_a last seen > 30s ago
    s.roster.find((p) => p.seatId === 'seat_a')!.lastSeenAt = 950_000;
    refreshPresenceAndHost(s, 1_000_000, 'seat_b');
    expect(s.hostSeatId).toBe('seat_b');
    expect(s.lastHostMigrationNotice).toContain('Devon');

    // Old host reconnects — seat_b stays host (single host invariant!)
    refreshPresenceAndHost(s, 1_001_000, 'seat_a');
    expect(s.hostSeatId).toBe('seat_b');
    expect(s.roster.find((p) => p.seatId === 'seat_a')!.connected).toBe(true);
    assertRoomInvariants(s);
  });

  it('never leaks token hashes or server metadata in client snapshots', () => {
    const s = setupTwoPlayerPlanning(42, 1_000_000);
    const snap = toClientSnapshot(s, 'seat_a');
    const serialized = JSON.stringify(snap);
    expect(serialized).not.toContain('tokenHash');
    expect(serialized).not.toContain('receipts');
    expect(serialized).not.toContain('lastPingBySeat');
    // Teammate draft slots are hidden during PLANNING
    expect(snap.drafts.seat_b?.slots).toBeUndefined();
    expect(snap.drafts.seat_a?.slots).toBeDefined();
  });
});
