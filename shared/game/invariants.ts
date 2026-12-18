import {
  DISTRICT_BY_ID,
  DISTRICT_IDS,
  EDGE_IDS,
  FLOOD_MAX,
  FLOOD_MIN,
  MAX_PLAYERS,
  ROOM_PHASES,
  TOTAL_ROUNDS,
} from './constants';
import { computeAllDistrictScores } from './scoring';
import type { RoomState } from './types';

export interface InvariantResult {
  ok: boolean;
  violations: string[];
}

export function checkRoomInvariants(state: RoomState): InvariantResult {
  const violations: string[] = [];

  if (!ROOM_PHASES.includes(state.phase)) {
    violations.push(`Invalid phase: ${String(state.phase)}`);
  }

  if (state.roundIndex < 0 || state.roundIndex >= TOTAL_ROUNDS) {
    violations.push(`roundIndex out of bounds: ${state.roundIndex}`);
  }

  const activeSeats = state.roster.filter((s) => s.leftAt === null);
  if (activeSeats.length > MAX_PLAYERS) {
    violations.push(`Too many active seats: ${activeSeats.length}`);
  }

  const seenSeatIds = new Set<string>();
  for (const seat of state.roster) {
    if (seenSeatIds.has(seat.seatId)) {
      violations.push(`Duplicate seatId: ${seat.seatId}`);
    }
    seenSeatIds.add(seat.seatId);
    if (seat.contributionPoints < 0) {
      violations.push(`Negative contribution points on seat ${seat.seatId}`);
    }
  }

  if (activeSeats.length > 0 && !activeSeats.some((s) => s.seatId === state.hostSeatId)) {
    violations.push(`hostSeatId ${state.hostSeatId} is not an active seat.`);
  }

  if (state.roundBudget < 0 || state.roundBudgetSpent < 0) {
    violations.push(`Negative budget values: budget=${state.roundBudget}, spent=${state.roundBudgetSpent}`);
  }
  if (state.roundBudgetSpent > state.roundBudget) {
    violations.push(`Budget overspent: spent=${state.roundBudgetSpent} > budget=${state.roundBudget}`);
  }

  for (const id of DISTRICT_IDS) {
    const d = state.districtStates[id];
    if (!d) {
      violations.push(`Missing district state: ${id}`);
      continue;
    }
    if (!Number.isInteger(d.flood) || d.flood < FLOOD_MIN || d.flood > FLOOD_MAX) {
      violations.push(`District ${id} flood out of range: ${d.flood}`);
    }
    const maxPop = DISTRICT_BY_ID[id].population;
    if (!Number.isInteger(d.supported) || d.supported < 0 || d.supported > maxPop) {
      violations.push(`District ${id} supported out of range: ${d.supported}/${maxPop}`);
    }
  }

  for (const edgeId of EDGE_IDS) {
    if (!state.edgeStates[edgeId]) {
      violations.push(`Missing edge state: ${edgeId}`);
    }
  }

  const { breakdowns, teamScore } = computeAllDistrictScores(state.districtStates, state.edgeStates);
  for (const id of DISTRICT_IDS) {
    const total = breakdowns[id].total;
    if (total < 0 || total > 100) {
      violations.push(`District ${id} score out of range: ${total}`);
    }
  }
  if (teamScore < 0 || teamScore > 100) {
    violations.push(`Team score out of range: ${teamScore}`);
  }

  // Ensure each seat resolves at most 2 slots per round
  const slotCounts = new Map<string, number>();
  for (const entry of state.actionLog) {
    const key = `${entry.roundIndex}:${entry.seatId}:${entry.slot}`;
    const next = (slotCounts.get(key) ?? 0) + 1;
    slotCounts.set(key, next);
    if (next > 1) {
      violations.push(`Duplicate resolution entry for ${key}`);
    }
  }

  return { ok: violations.length === 0, violations };
}

export function assertRoomInvariants(state: RoomState): void {
  const res = checkRoomInvariants(state);
  if (!res.ok) {
    throw new Error(`Room invariant violation: ${res.violations.join('; ')}`);
  }
}
