import {
  ABANDONED_LOBBY_EXPIRY_MS,
  ACTION_DEFS,
  BRIEFING_SECONDS,
  computeRoundBudget,
  DEBRIEF_SECONDS,
  DEFAULT_PLANNING_SECONDS,
  DISCONNECT_GRACE_MS,
  DISTRICT_BY_ID,
  DISTRICT_IDS,
  EDGES,
  FLOOD_MIN,
  INSPECT_PROTECT_FLAT_POINTS,
  MAX_ACTION_LOG_ENTRIES,
  MAX_PINGS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  PING_COOLDOWN_MS,
  PING_EXPIRY_MS,
  ROOM_EXPIRY_MS,
  SCHEMA_VERSION,
  SLOTS_PER_ROUND,
  SUPPORT_STEP,
  TOTAL_ROUNDS,
  type AvatarId,
  type DistrictId,
  type PingType,
  type RoleId,
} from './constants';
import {
  computeActionCost,
  computeSuggestions,
  createEmptyDraftSlots,
  isDistrictId,
  validateActionTarget,
} from './actions';
import { applyRoundEvent, getUpcomingRiskPreview } from './events';
import { isDepotOperational } from './graph';
import { computeAllDistrictScores, getFinalRating } from './scoring';
import type {
  ActionResolutionEntry,
  ClientSnapshot,
  DistrictState,
  EdgeState,
  ErrorCode,
  FinalResults,
  PlannedAction,
  PlayerDraft,
  PlayerSeat,
  RoomSettings,
  RoomState,
  RoundResult,
  TeamPing,
} from './types';

export class EngineError extends Error {
  readonly code: ErrorCode;
  readonly httpStatus: number;
  readonly nextAction?: string;

  constructor(code: ErrorCode, httpStatus: number, message: string, nextAction?: string) {
    super(message);
    this.name = 'EngineError';
    this.code = code;
    this.httpStatus = httpStatus;
    this.nextAction = nextAction;
  }
}

export function cloneDistricts(src: Record<DistrictId, DistrictState>): Record<DistrictId, DistrictState> {
  const out = {} as Record<DistrictId, DistrictState>;
  for (const id of DISTRICT_IDS) {
    out[id] = { ...src[id] };
  }
  return out;
}

export function cloneEdges(src: Record<string, EdgeState>): Record<string, EdgeState> {
  const out: Record<string, EdgeState> = {};
  for (const def of EDGES) {
    const existing = src[def.id];
    out[def.id] = { id: def.id, operational: existing ? existing.operational : true };
  }
  return out;
}

export function cloneState(state: RoomState): RoomState {
  return {
    ...state,
    settings: { ...state.settings },
    roster: state.roster.map((s) => ({ ...s })),
    districtStates: cloneDistricts(state.districtStates),
    edgeStates: cloneEdges(state.edgeStates),
    previousDistrictStates: cloneDistricts(state.previousDistrictStates),
    previousEdges: cloneEdges(state.previousEdges),
    revealedPreviews: { ...state.revealedPreviews },
    currentEvent: state.currentEvent
      ? { ...state.currentEvent, effects: state.currentEvent.effects.map((e) => ({ ...e })) }
      : null,
    drafts: Object.fromEntries(
      Object.entries(state.drafts).map(([k, d]) => [
        k,
        {
          ...d,
          slots: [{ ...d.slots[0] }, { ...d.slots[1] }] as [PlannedAction, PlannedAction],
        },
      ]),
    ),
    actionLog: state.actionLog.map((e) => ({ ...e })),
    roundResults: state.roundResults.map((r) => ({ ...r })),
    finalResults: state.finalResults ? { ...state.finalResults } : null,
    pings: state.pings.map((p) => ({ ...p })),
    skipAbsenceVotes: [...state.skipAbsenceVotes],
  };
}

export function createInitialDistrictStates(): Record<DistrictId, DistrictState> {
  const out = {} as Record<DistrictId, DistrictState>;
  for (const id of DISTRICT_IDS) {
    const def = DISTRICT_BY_ID[id];
    out[id] = {
      id,
      flood: def.initialFlood,
      power: true,
      supply: true,
      protected: false,
      supported: 0,
    };
  }
  return out;
}

export function createInitialEdgeStates(): Record<string, EdgeState> {
  const out: Record<string, EdgeState> = {};
  for (const edge of EDGES) {
    out[edge.id] = { id: edge.id, operational: true };
  }
  return out;
}

export function getActiveSeats(state: RoomState): PlayerSeat[] {
  return state.roster.filter((s) => s.leftAt === null).sort((a, b) => a.joinIndex - b.joinIndex);
}

export function isRoomExpired(state: RoomState, now: number): boolean {
  if (state.phase === 'EXPIRED') return true;
  const maxAge = state.phase === 'LOBBY' ? ABANDONED_LOBBY_EXPIRY_MS : ROOM_EXPIRY_MS;
  return now - state.lastActivityAt > maxAge;
}

export function createInitialRoomState(params: {
  roomId: string;
  roomCode: string;
  matchId: string;
  hostSeatId: string;
  hostNickname: string;
  hostAvatar: AvatarId;
  hostRole: RoleId;
  seed: number;
  now: number;
}): RoomState {
  const districts = createInitialDistrictStates();
  const edges = createInitialEdgeStates();
  const hostSeat: PlayerSeat = {
    seatId: params.hostSeatId,
    joinIndex: 0,
    nickname: params.hostNickname,
    avatar: params.hostAvatar,
    role: params.hostRole,
    ready: false,
    connected: true,
    lastSeenAt: params.now,
    acknowledgedPhase: null,
    acknowledgedRound: null,
    contributionPoints: 0,
    actionsSucceeded: 0,
    actionsSkipped: 0,
    lastAcceptedIntentAt: params.now,
    leftAt: null,
  };

  return {
    schemaVersion: SCHEMA_VERSION,
    roomId: params.roomId,
    roomCode: params.roomCode,
    revision: 1,
    matchId: params.matchId,
    hostSeatId: params.hostSeatId,
    phase: 'LOBBY',
    roundIndex: 0,
    seed: params.seed,
    settings: {
      planningDurationSeconds: DEFAULT_PLANNING_SECONDS,
      untimedMode: false,
      highContrastDefault: false,
    },
    createdAt: params.now,
    updatedAt: params.now,
    lastActivityAt: params.now,
    phaseEndsAt: null,
    roster: [hostSeat],
    districtStates: districts,
    edgeStates: edges,
    previousDistrictStates: cloneDistricts(districts),
    previousEdges: cloneEdges(edges),
    roundBudget: computeRoundBudget(1),
    roundBudgetSpent: 0,
    revealedPreviews: {},
    currentEvent: null,
    drafts: {},
    actionLog: [],
    roundResults: [],
    finalResults: null,
    pings: [],
    skipAbsenceVotes: [],
    lastHostMigrationNotice: null,
  };
}

export function refreshPresenceAndHost(state: RoomState, now: number, actorSeatId: string | null): boolean {
  let changed = false;
  for (const seat of state.roster) {
    if (seat.leftAt !== null) continue;
    if (seat.seatId === actorSeatId) {
      if (!seat.connected) {
        seat.connected = true;
        changed = true;
      }
      seat.lastSeenAt = now;
    } else if (seat.connected && now - seat.lastSeenAt > DISCONNECT_GRACE_MS) {
      seat.connected = false;
      changed = true;
    }
  }

  // Host migration if current host left or disconnected past grace period
  const active = getActiveSeats(state);
  const currentHost = active.find((s) => s.seatId === state.hostSeatId);
  const hostUnavailable = !currentHost || !currentHost.connected;
  if (hostUnavailable && active.length > 0) {
    const candidate = active.find((s) => s.connected);
    if (candidate && candidate.seatId !== state.hostSeatId) {
      state.hostSeatId = candidate.seatId;
      state.lastHostMigrationNotice = `${candidate.nickname} is now the room host.`;
      changed = true;
    }
  }

  // Prune expired pings
  const keptPings = state.pings.filter((p) => p.expiresAt > now);
  if (keptPings.length !== state.pings.length) {
    state.pings = keptPings;
    changed = true;
  }

  return changed;
}

export function canStartMatch(state: RoomState): { ok: boolean; reason: string } {
  if (state.phase !== 'LOBBY') {
    return { ok: false, reason: 'Match has already started.' };
  }
  const active = getActiveSeats(state);
  const connected = active.filter((s) => s.connected);
  if (active.length < MIN_PLAYERS) {
    return { ok: false, reason: `Waiting for at least ${MIN_PLAYERS} players (${active.length}/${MIN_PLAYERS}).` };
  }
  if (connected.length < MIN_PLAYERS) {
    return { ok: false, reason: `At least ${MIN_PLAYERS} connected players are required to start.` };
  }
  const unready = connected.filter((s) => !s.ready);
  if (unready.length > 0) {
    return { ok: false, reason: `Waiting for ready: ${unready.map((s) => s.nickname).join(', ')}.` };
  }
  return { ok: true, reason: 'All connected players are ready.' };
}

export function addPlayerToRoom(
  prior: RoomState,
  params: { seatId: string; nickname: string; avatar: AvatarId; role: RoleId; now: number },
): RoomState {
  const state = cloneState(prior);
  if (state.phase !== 'LOBBY') {
    throw new EngineError(
      'ROOM_STARTED',
      409,
      'This match has already started. New players cannot join in progress.',
      'Ask the host for a new room code after the match ends.',
    );
  }
  const active = getActiveSeats(state);
  if (active.length >= MAX_PLAYERS) {
    throw new EngineError(
      'ROOM_FULL',
      409,
      `This room is full (${MAX_PLAYERS}/${MAX_PLAYERS} seats).`,
      'Create a new room or wait for a seat to open.',
    );
  }
  const lower = params.nickname.toLowerCase();
  if (active.some((s) => s.nickname.toLowerCase() === lower)) {
    throw new EngineError(
      'DUPLICATE_NICKNAME',
      409,
      `The nickname "${params.nickname}" is already taken in this room.`,
      'Choose a slightly different nickname.',
    );
  }

  const nextJoinIndex = state.roster.reduce((m, s) => Math.max(m, s.joinIndex), -1) + 1;
  state.roster.push({
    seatId: params.seatId,
    joinIndex: nextJoinIndex,
    nickname: params.nickname,
    avatar: params.avatar,
    role: params.role,
    ready: false,
    connected: true,
    lastSeenAt: params.now,
    acknowledgedPhase: null,
    acknowledgedRound: null,
    contributionPoints: 0,
    actionsSucceeded: 0,
    actionsSkipped: 0,
    lastAcceptedIntentAt: params.now,
    leftAt: null,
  });
  state.updatedAt = params.now;
  state.lastActivityAt = params.now;
  state.revision += 1;
  return state;
}

export function setSeatRole(prior: RoomState, seatId: string, role: RoleId, now: number): RoomState {
  const state = cloneState(prior);
  if (state.phase !== 'LOBBY') {
    throw new EngineError('INVALID_PHASE', 409, 'Roles can only be changed in the lobby.');
  }
  const seat = state.roster.find((s) => s.seatId === seatId && s.leftAt === null);
  if (!seat) throw new EngineError('UNAUTHORIZED', 401, 'Seat is not active in this room.');
  seat.role = role;
  seat.lastSeenAt = now;
  seat.lastAcceptedIntentAt = now;
  state.updatedAt = now;
  state.lastActivityAt = now;
  state.revision += 1;
  return state;
}

export function setSeatReady(prior: RoomState, seatId: string, ready: boolean, now: number): RoomState {
  const state = cloneState(prior);
  if (state.phase !== 'LOBBY') {
    throw new EngineError('INVALID_PHASE', 409, 'Readiness can only be toggled in the lobby.');
  }
  const seat = state.roster.find((s) => s.seatId === seatId && s.leftAt === null);
  if (!seat) throw new EngineError('UNAUTHORIZED', 401, 'Seat is not active in this room.');
  seat.ready = ready;
  seat.connected = true;
  seat.lastSeenAt = now;
  seat.lastAcceptedIntentAt = now;
  state.updatedAt = now;
  state.lastActivityAt = now;
  state.revision += 1;
  return state;
}

export function updateRoomSettings(
  prior: RoomState,
  seatId: string,
  patch: Partial<RoomSettings>,
  now: number,
): RoomState {
  const state = cloneState(prior);
  if (state.phase !== 'LOBBY') {
    throw new EngineError('INVALID_PHASE', 409, 'Settings can only be changed before the match starts.');
  }
  if (state.hostSeatId !== seatId) {
    throw new EngineError('FORBIDDEN', 403, 'Only the room host can update lobby settings.');
  }
  if (patch.planningDurationSeconds !== undefined) {
    state.settings.planningDurationSeconds = patch.planningDurationSeconds;
    state.settings.untimedMode = patch.planningDurationSeconds === 0;
  }
  if (patch.untimedMode !== undefined) {
    state.settings.untimedMode = patch.untimedMode;
    if (patch.untimedMode) state.settings.planningDurationSeconds = 0;
  }
  if (patch.highContrastDefault !== undefined) {
    state.settings.highContrastDefault = patch.highContrastDefault;
  }
  state.updatedAt = now;
  state.lastActivityAt = now;
  state.revision += 1;
  return state;
}

export function removeSeatByHost(
  prior: RoomState,
  hostSeatId: string,
  targetSeatId: string,
  now: number,
): RoomState {
  const state = cloneState(prior);
  if (state.phase !== 'LOBBY') {
    throw new EngineError('INVALID_PHASE', 409, 'Seats can only be removed before the match starts.');
  }
  if (state.hostSeatId !== hostSeatId) {
    throw new EngineError('FORBIDDEN', 403, 'Only the room host can remove a seat.');
  }
  if (targetSeatId === hostSeatId) {
    throw new EngineError('VALIDATION_ERROR', 400, 'Use Leave Room to exit as host.');
  }
  const target = state.roster.find((s) => s.seatId === targetSeatId && s.leftAt === null);
  if (!target) {
    throw new EngineError('VALIDATION_ERROR', 400, 'Seat is not active in this room.');
  }
  target.leftAt = now;
  target.connected = false;
  target.ready = false;
  state.updatedAt = now;
  state.lastActivityAt = now;
  state.revision += 1;
  return state;
}

export function leaveRoom(prior: RoomState, seatId: string, now: number): RoomState {
  const state = cloneState(prior);
  const seat = state.roster.find((s) => s.seatId === seatId && s.leftAt === null);
  if (!seat) return state;

  if (state.phase === 'LOBBY') {
    seat.leftAt = now;
    seat.connected = false;
    seat.ready = false;
  } else {
    // During an active match keep the seat record so reconnect/results stay coherent
    seat.connected = false;
    seat.lastSeenAt = now - DISCONNECT_GRACE_MS - 1;
  }

  refreshPresenceAndHost(state, now, null);
  state.updatedAt = now;
  state.lastActivityAt = now;
  state.revision += 1;
  return state;
}

function enterBriefing(state: RoomState, roundIndex: number, now: number): void {
  const active = getActiveSeats(state);
  state.phase = 'BRIEFING';
  state.roundIndex = roundIndex;
  state.previousDistrictStates = cloneDistricts(state.districtStates);
  state.previousEdges = cloneEdges(state.edgeStates);

  // Clear previews from previous round so players can inspect for the new upcoming round
  state.revealedPreviews = {};
  state.skipAbsenceVotes = [];
  for (const seat of state.roster) {
    seat.acknowledgedPhase = null;
    seat.acknowledgedRound = null;
  }

  // Apply deterministic round event immediately so all current facts are public at briefing
  const event = applyRoundEvent(state.seed, roundIndex, state.districtStates, state.edgeStates);
  state.currentEvent = event;
  state.roundBudget = computeRoundBudget(Math.max(1, active.length));
  state.roundBudgetSpent = 0;

  // Initialize fresh empty drafts for each active seat
  state.drafts = {};
  for (const seat of active) {
    state.drafts[seat.seatId] = {
      seatId: seat.seatId,
      roundIndex,
      slots: createEmptyDraftSlots(),
      locked: false,
      lockedAt: null,
      autoLocked: false,
      updatedAt: now,
    };
  }

  state.phaseEndsAt = state.settings.untimedMode ? null : now + BRIEFING_SECONDS * 1000;
}

function enterPlanning(state: RoomState, now: number): void {
  state.phase = 'PLANNING';
  state.skipAbsenceVotes = [];
  for (const seat of state.roster) {
    seat.acknowledgedPhase = null;
    seat.acknowledgedRound = null;
  }
  const duration = state.settings.untimedMode ? 0 : state.settings.planningDurationSeconds;
  state.phaseEndsAt = duration > 0 ? now + duration * 1000 : null;
}

function computeFinalResults(state: RoomState, now: number): FinalResults {
  const initialDistricts = createInitialDistrictStates();
  const initialEdges = createInitialEdgeStates();
  const initialScore = computeAllDistrictScores(initialDistricts, initialEdges).teamScore;
  const roundScores = state.roundResults.map((r) => r.scoreAfterResolution);
  const finalScore = roundScores[roundScores.length - 1] ?? computeAllDistrictScores(state.districtStates, state.edgeStates).teamScore;
  const improvement = finalScore - initialScore;
  const rating = getFinalRating(finalScore);

  const active = getActiveSeats(state);
  const maxPoints = active.reduce((m, s) => Math.max(m, s.contributionPoints), 0);
  const mvpSeatIds = active.filter((s) => s.contributionPoints === maxPoints).map((s) => s.seatId);
  const isZeroTie = maxPoints === 0;

  const standings = active
    .map((s) => ({
      seatId: s.seatId,
      nickname: s.nickname,
      role: s.role,
      contributionPoints: s.contributionPoints,
      actionsSucceeded: s.actionsSucceeded,
      actionsSkipped: s.actionsSkipped,
      isMvp: mvpSeatIds.includes(s.seatId),
    }))
    .sort((a, b) => b.contributionPoints - a.contributionPoints || a.nickname.localeCompare(b.nickname));

  const learningSummary = buildFinalLearningSummary(state);

  return {
    initialScore,
    finalScore,
    improvement,
    roundScores,
    rating,
    mvpSeatIds,
    mvpPoints: maxPoints,
    isZeroTie,
    standings,
    learningSummary,
    completedAt: now,
  };
}

function buildRoundLesson(roundResult: {
  entries: ActionResolutionEntry[];
  event: { effects: Array<{ kind: string; targetId: string }> };
  scoreAfterEvents: number;
  scoreAfterResolution: number;
}): string {
  const shieldBlock = roundResult.event.effects.find((e) => e.kind === 'flood_blocked');
  if (shieldBlock) {
    return `Preventive barrier in ${shieldBlock.targetId} absorbed the surge before it could damage connectivity or score.`;
  }

  const budgetSkip = roundResult.entries.find((e) => e.status === 'skipped' && e.reason.includes('budget'));
  if (budgetSkip) {
    return `Shared budget ran short before ${budgetSkip.nickname}'s ${ACTION_DEFS[budgetSkip.type].label} — coordinating high-value actions first prevents late skips.`;
  }

  const routeSkip = roundResult.entries.find(
    (e) => e.status === 'skipped' && (e.reason.includes('route') || e.reason.includes('flood level 3')),
  );
  if (routeSkip) {
    return `${ACTION_DEFS[routeSkip.type].label} failed because connectivity broke — clearing flood level 3 and damaged roads from East Depot unlocks downstream aid.`;
  }

  const staleSkip = roundResult.entries.find((e) => e.status === 'skipped' && e.reason.includes('already'));
  if (staleSkip) {
    return `Two teammates targeted the same need; rotating resolution skipped the duplicate without spending budget or discounts.`;
  }

  const delta = roundResult.scoreAfterResolution - roundResult.scoreAfterEvents;
  if (delta > 0) {
    return `Coordinated actions raised city resilience by +${delta} points this round by keeping core routes open and supporting households.`;
  }

  return 'Every planning slot can conserve budget with Pass or invest in protection and forecasts to prepare for the next round.';
}

function buildFinalLearningSummary(state: RoomState): string[] {
  const notes: string[] = [];
  const allEntries = state.actionLog;
  const blocked = state.roundResults.some((r) => r.event.effects.some((e) => e.kind === 'flood_blocked'));
  const skippedBudget = allEntries.filter((e) => e.status === 'skipped' && e.reason.includes('budget')).length;
  const repaired = allEntries.filter((e) => e.status === 'succeeded' && e.type === 'repair').length;
  const drained = allEntries.filter((e) => e.status === 'succeeded' && e.type === 'drain').length;
  const delivered = allEntries.filter((e) => e.status === 'succeeded' && e.type === 'deliver').length;
  const supported = allEntries.filter((e) => e.status === 'succeeded' && e.type === 'support').length;
  const inspected = allEntries.filter((e) => e.status === 'succeeded' && e.type === 'inspect').length;

  if (repaired > 0 || drained > 0) {
    notes.push(
      `Infrastructure dependencies: ${drained} Drain and ${repaired} Repair action(s) kept corridors open so East Depot could reach neighborhoods.`,
    );
  } else {
    notes.push(
      'Infrastructure dependencies: roads become impassable whenever either endpoint reaches flood level 3, regardless of repair status.',
    );
  }

  if (blocked || inspected > 0) {
    notes.push(
      `Preparation and foresight: ${inspected} Inspect preview(s) and ${blocked ? 'absorbed barrier shield(s)' : 'proactive protections'} reduced surprise during later surges.`,
    );
  } else if (skippedBudget > 0) {
    notes.push(
      `Resource scarcity: ${skippedBudget} planned action(s) were skipped when shared capacity ran out — prioritizing discounts and timing matters.`,
    );
  } else {
    notes.push(
      'Resource scarcity: shared capacity is finite each round, so role discounts and passing low-impact slots free funds for critical districts.',
    );
  }

  if (delivered > 0 || supported > 0) {
    notes.push(
      `Equitable recovery: ${delivered} Deliver and ${supported} Support action(s) converted open supply lines into simulated household resilience.`,
    );
  } else {
    notes.push(
      'Equitable recovery: supply alone cannot protect households; lasting resilience pairs open access with direct community support.',
    );
  }

  return notes.slice(0, 3);
}

/**
 * Resolves the current PLANNING round deterministically exactly once.
 * Auto-locks any unlocked drafts, executes slot 1 then slot 2 in round-rotated seat order,
 * computes scores and contribution points, and transitions directly to DEBRIEF.
 */
export function resolveCurrentRound(state: RoomState, now: number): void {
  if (state.phase !== 'PLANNING' && state.phase !== 'RESOLVING') return;
  if (state.roundResults.some((r) => r.roundIndex === state.roundIndex)) {
    // Already resolved — never double-apply!
    state.phase = 'DEBRIEF';
    return;
  }

  state.phase = 'RESOLVING';
  const roundIndex = state.roundIndex;
  const active = getActiveSeats(state);

  // Auto-lock all unlocked drafts at resolution deadline
  for (const seat of active) {
    const existing = state.drafts[seat.seatId];
    if (!existing || existing.roundIndex !== roundIndex) {
      state.drafts[seat.seatId] = {
        seatId: seat.seatId,
        roundIndex,
        slots: createEmptyDraftSlots(),
        locked: true,
        lockedAt: now,
        autoLocked: true,
        updatedAt: now,
      };
    } else if (!existing.locked) {
      existing.locked = true;
      existing.lockedAt = now;
      existing.autoLocked = true;
      existing.updatedAt = now;
    }
  }

  // Round-adjusted rotating seat order
  const n = active.length;
  const startOffset = n > 0 ? roundIndex % n : 0;
  const orderedSeats = [...active.slice(startOffset), ...active.slice(0, startOffset)];

  const discountUsed = new Set<string>();
  const scoreAfterEvents = computeAllDistrictScores(state.districtStates, state.edgeStates).teamScore;
  const scoreBeforeEvents = computeAllDistrictScores(state.previousDistrictStates, state.previousEdges).teamScore;
  const roundEntries: ActionResolutionEntry[] = [];
  let orderIndex = 0;

  for (let slot = 1; slot <= SLOTS_PER_ROUND; slot++) {
    for (const seat of orderedSeats) {
      const draft = state.drafts[seat.seatId];
      const action: PlannedAction =
        draft && draft.slots[slot - 1]
          ? draft.slots[slot - 1]!
          : { slot: slot as 1 | 2, type: 'pass', targetType: 'none', targetId: null };

      const budgetBefore = state.roundBudget - state.roundBudgetSpent;
      const beforeCalc = computeAllDistrictScores(state.districtStates, state.edgeStates);

      if (action.type === 'pass') {
        roundEntries.push({
          id: `r${roundIndex}-s${slot}-${seat.seatId}`,
          roundIndex,
          slot: slot as 1 | 2,
          orderIndex: orderIndex++,
          seatId: seat.seatId,
          nickname: seat.nickname,
          role: seat.role,
          type: 'pass',
          targetType: 'none',
          targetId: null,
          baseCost: 0,
          discountApplied: false,
          finalCost: 0,
          status: 'passed',
          reason: 'Passed slot to conserve shared budget.',
          contributionAwarded: 0,
          budgetBefore,
          budgetAfter: budgetBefore,
          stateChangeSummary: 'No change',
        });
        continue;
      }

      const validation = validateActionTarget({
        action,
        roundIndex,
        seed: state.seed,
        districts: state.districtStates,
        edges: state.edgeStates,
        revealedPreviews: state.revealedPreviews,
      });

      const discountAvailable = !discountUsed.has(seat.seatId);
      const costInfo = computeActionCost(action.type, seat.role, discountAvailable);

      if (!validation.valid) {
        seat.actionsSkipped += 1;
        roundEntries.push({
          id: `r${roundIndex}-s${slot}-${seat.seatId}`,
          roundIndex,
          slot: slot as 1 | 2,
          orderIndex: orderIndex++,
          seatId: seat.seatId,
          nickname: seat.nickname,
          role: seat.role,
          type: action.type,
          targetType: action.targetType,
          targetId: action.targetId,
          baseCost: costInfo.baseCost,
          discountApplied: false,
          finalCost: 0,
          status: 'skipped',
          reason: validation.reason,
          contributionAwarded: 0,
          budgetBefore,
          budgetAfter: budgetBefore,
          stateChangeSummary: 'Skipped (target ineligible; no budget spent)',
        });
        continue;
      }

      if (costInfo.finalCost > budgetBefore) {
        seat.actionsSkipped += 1;
        roundEntries.push({
          id: `r${roundIndex}-s${slot}-${seat.seatId}`,
          roundIndex,
          slot: slot as 1 | 2,
          orderIndex: orderIndex++,
          seatId: seat.seatId,
          nickname: seat.nickname,
          role: seat.role,
          type: action.type,
          targetType: action.targetType,
          targetId: action.targetId,
          baseCost: costInfo.baseCost,
          discountApplied: false,
          finalCost: 0,
          status: 'skipped',
          reason: `Insufficient shared budget (needed ${costInfo.finalCost}, ${budgetBefore} remaining).`,
          contributionAwarded: 0,
          budgetBefore,
          budgetAfter: budgetBefore,
          stateChangeSummary: 'Skipped (insufficient budget)',
        });
        continue;
      }

      // Capture targeted before state
      const beforeSnapshot: ActionResolutionEntry['beforeSnapshot'] = {
        reachableCount: beforeCalc.reachableSet.size,
        teamScore: beforeCalc.teamScore,
      };
      if (action.targetType === 'district' && isDistrictId(action.targetId)) {
        const d = state.districtStates[action.targetId];
        beforeSnapshot.districtId = d.id;
        beforeSnapshot.flood = d.flood;
        beforeSnapshot.power = d.power;
        beforeSnapshot.supply = d.supply;
        beforeSnapshot.protected = d.protected;
        beforeSnapshot.supported = d.supported;
      } else if (action.targetType === 'edge' && action.targetId) {
        const e = state.edgeStates[action.targetId];
        beforeSnapshot.edgeId = action.targetId;
        beforeSnapshot.operational = e?.operational ?? false;
      }

      // Spend budget and consume discount if used
      state.roundBudgetSpent += costInfo.finalCost;
      if (costInfo.discountApplied) {
        discountUsed.add(seat.seatId);
      }

      let stateChangeSummary = '';
      if (action.type === 'inspect' && isDistrictId(action.targetId)) {
        const preview = getUpcomingRiskPreview(state.seed, roundIndex, action.targetId);
        if (preview) {
          state.revealedPreviews[action.targetId] = preview;
          stateChangeSummary = `Revealed Round ${preview.roundIndex + 1} risk for ${DISTRICT_BY_ID[action.targetId].name}`;
        }
      } else if (action.type === 'drain' && isDistrictId(action.targetId)) {
        const d = state.districtStates[action.targetId];
        const prev = d.flood;
        d.flood = Math.max(FLOOD_MIN, d.flood - 1);
        stateChangeSummary = `${DISTRICT_BY_ID[d.id].name} flood ${prev} → ${d.flood}`;
      } else if (action.type === 'repair') {
        if (action.targetType === 'edge' && action.targetId) {
          const e = state.edgeStates[action.targetId];
          if (e) e.operational = true;
          stateChangeSummary = `Road ${action.targetId} restored to operational`;
        } else if (action.targetType === 'district' && isDistrictId(action.targetId)) {
          const d = state.districtStates[action.targetId];
          d.power = true;
          stateChangeSummary = `${DISTRICT_BY_ID[d.id].name} power restored`;
        }
      } else if (action.type === 'deliver' && isDistrictId(action.targetId)) {
        const d = state.districtStates[action.targetId];
        d.supply = true;
        stateChangeSummary = `${DISTRICT_BY_ID[d.id].name} supply restored`;
      } else if (action.type === 'support' && isDistrictId(action.targetId)) {
        const d = state.districtStates[action.targetId];
        const pop = DISTRICT_BY_ID[d.id].population;
        const prev = d.supported;
        d.supported = Math.min(pop, d.supported + SUPPORT_STEP);
        stateChangeSummary = `${DISTRICT_BY_ID[d.id].name} supported ${prev} → ${d.supported}/${pop}`;
      } else if (action.type === 'protect' && isDistrictId(action.targetId)) {
        const d = state.districtStates[action.targetId];
        d.protected = true;
        stateChangeSummary = `${DISTRICT_BY_ID[d.id].name} barrier shield deployed`;
      }

      const afterCalc = computeAllDistrictScores(state.districtStates, state.edgeStates);
      const afterSnapshot: ActionResolutionEntry['afterSnapshot'] = {
        reachableCount: afterCalc.reachableSet.size,
        teamScore: afterCalc.teamScore,
      };
      if (action.targetType === 'district' && isDistrictId(action.targetId)) {
        const d = state.districtStates[action.targetId];
        afterSnapshot.districtId = d.id;
        afterSnapshot.flood = d.flood;
        afterSnapshot.power = d.power;
        afterSnapshot.supply = d.supply;
        afterSnapshot.protected = d.protected;
        afterSnapshot.supported = d.supported;
      } else if (action.targetType === 'edge' && action.targetId) {
        const e = state.edgeStates[action.targetId];
        afterSnapshot.edgeId = action.targetId;
        afterSnapshot.operational = e?.operational ?? true;
      }

      const rawDelta = Math.max(0, afterCalc.sumScores - beforeCalc.sumScores);
      const contributionAwarded =
        rawDelta > 0
          ? rawDelta
          : action.type === 'inspect' || action.type === 'protect'
            ? INSPECT_PROTECT_FLAT_POINTS
            : 0;

      seat.contributionPoints += contributionAwarded;
      seat.actionsSucceeded += 1;

      const budgetAfter = state.roundBudget - state.roundBudgetSpent;
      roundEntries.push({
        id: `r${roundIndex}-s${slot}-${seat.seatId}`,
        roundIndex,
        slot: slot as 1 | 2,
        orderIndex: orderIndex++,
        seatId: seat.seatId,
        nickname: seat.nickname,
        role: seat.role,
        type: action.type,
        targetType: action.targetType,
        targetId: action.targetId,
        baseCost: costInfo.baseCost,
        discountApplied: costInfo.discountApplied,
        finalCost: costInfo.finalCost,
        status: 'succeeded',
        reason: costInfo.discountApplied ? 'Applied with role discount.' : 'Applied successfully.',
        contributionAwarded,
        budgetBefore,
        budgetAfter,
        stateChangeSummary,
        beforeSnapshot,
        afterSnapshot,
      });
    }
  }

  state.actionLog = [...state.actionLog, ...roundEntries].slice(-MAX_ACTION_LOG_ENTRIES);

  const scoreAfterResolution = computeAllDistrictScores(state.districtStates, state.edgeStates).teamScore;
  const fallbackEvent = state.currentEvent ?? {
    roundIndex,
    variantId: 'none',
    headline: `Round ${roundIndex + 1}`,
    description: '',
    effects: [],
  };

  const result: RoundResult = {
    roundIndex,
    event: fallbackEvent,
    previousDistricts: cloneDistricts(state.previousDistrictStates),
    previousEdges: cloneEdges(state.previousEdges),
    finalDistricts: cloneDistricts(state.districtStates),
    finalEdges: cloneEdges(state.edgeStates),
    budgetTotal: state.roundBudget,
    budgetSpent: state.roundBudgetSpent,
    scoreBeforeEvents,
    scoreAfterEvents,
    scoreAfterResolution,
    entries: roundEntries,
    lesson: buildRoundLesson({
      entries: roundEntries,
      event: fallbackEvent,
      scoreAfterEvents,
      scoreAfterResolution,
    }),
    resolvedAt: now,
  };

  state.roundResults = [...state.roundResults, result];
  state.phase = 'DEBRIEF';
  state.skipAbsenceVotes = [];
  for (const seat of state.roster) {
    seat.acknowledgedPhase = null;
    seat.acknowledgedRound = null;
  }
  state.phaseEndsAt = state.settings.untimedMode ? null : now + DEBRIEF_SECONDS * 1000;
}

export function startMatch(prior: RoomState, hostSeatId: string, seed: number, now: number): RoomState {
  const state = cloneState(prior);
  if (state.hostSeatId !== hostSeatId) {
    throw new EngineError('FORBIDDEN', 403, 'Only the host can start the match.');
  }
  const check = canStartMatch(state);
  if (!check.ok) {
    throw new EngineError('INVALID_PHASE', 409, check.reason);
  }
  state.seed = seed;
  state.districtStates = createInitialDistrictStates();
  state.edgeStates = createInitialEdgeStates();
  state.previousDistrictStates = cloneDistricts(state.districtStates);
  state.previousEdges = cloneEdges(state.edgeStates);
  state.actionLog = [];
  state.roundResults = [];
  state.finalResults = null;
  state.revealedPreviews = {};
  state.pings = [];
  for (const seat of state.roster) {
    seat.contributionPoints = 0;
    seat.actionsSucceeded = 0;
    seat.actionsSkipped = 0;
  }
  enterBriefing(state, 0, now);
  state.updatedAt = now;
  state.lastActivityAt = now;
  state.revision += 1;
  return state;
}

export function savePlayerDraft(
  prior: RoomState,
  seatId: string,
  slots: [PlannedAction, PlannedAction],
  now: number,
): RoomState {
  const state = cloneState(prior);
  if (state.phase !== 'PLANNING') {
    throw new EngineError('INVALID_PHASE', 409, 'Drafts can only be edited during the planning phase.');
  }
  if (state.phaseEndsAt !== null && now > state.phaseEndsAt) {
    throw new EngineError('INVALID_PHASE', 409, 'The planning deadline has passed.');
  }
  const seat = state.roster.find((s) => s.seatId === seatId && s.leftAt === null);
  if (!seat) throw new EngineError('UNAUTHORIZED', 401, 'Seat is not active.');

  const existing = state.drafts[seatId];
  if (existing && existing.roundIndex === state.roundIndex && existing.locked) {
    throw new EngineError('CONFLICT', 409, 'Unlock your plan before making changes.');
  }

  state.drafts[seatId] = {
    seatId,
    roundIndex: state.roundIndex,
    slots: [
      { ...slots[0], slot: 1 },
      { ...slots[1], slot: 2 },
    ],
    locked: false,
    lockedAt: null,
    autoLocked: false,
    updatedAt: now,
  };
  seat.lastSeenAt = now;
  seat.connected = true;
  seat.lastAcceptedIntentAt = now;
  state.updatedAt = now;
  state.lastActivityAt = now;
  state.revision += 1;
  return state;
}

export function lockPlayerPlan(prior: RoomState, seatId: string, now: number): RoomState {
  const state = cloneState(prior);
  if (state.phase !== 'PLANNING') {
    throw new EngineError('INVALID_PHASE', 409, 'Plans can only be locked during planning.');
  }
  if (state.phaseEndsAt !== null && now > state.phaseEndsAt) {
    resolveCurrentRound(state, now);
    state.updatedAt = now;
    state.lastActivityAt = now;
    state.revision += 1;
    return state;
  }
  const seat = state.roster.find((s) => s.seatId === seatId && s.leftAt === null);
  if (!seat) throw new EngineError('UNAUTHORIZED', 401, 'Seat is not active.');

  const draft: PlayerDraft = state.drafts[seatId] ?? {
    seatId,
    roundIndex: state.roundIndex,
    slots: createEmptyDraftSlots(),
    locked: false,
    lockedAt: null,
    autoLocked: false,
    updatedAt: now,
  };
  draft.locked = true;
  draft.lockedAt = now;
  draft.autoLocked = false;
  draft.updatedAt = now;
  state.drafts[seatId] = draft;
  seat.lastSeenAt = now;
  seat.connected = true;
  seat.lastAcceptedIntentAt = now;

  // Immediate resolution when all active seats are locked
  const active = getActiveSeats(state);
  const allLocked = active.every((s) => state.drafts[s.seatId]?.roundIndex === state.roundIndex && state.drafts[s.seatId]?.locked);
  if (allLocked) {
    resolveCurrentRound(state, now);
  }

  state.updatedAt = now;
  state.lastActivityAt = now;
  state.revision += 1;
  return state;
}

export function unlockPlayerPlan(prior: RoomState, seatId: string, now: number): RoomState {
  const state = cloneState(prior);
  if (state.phase !== 'PLANNING') {
    throw new EngineError('INVALID_PHASE', 409, 'Plans can only be unlocked during planning.');
  }
  if (state.phaseEndsAt !== null && now >= state.phaseEndsAt) {
    throw new EngineError('INVALID_PHASE', 409, 'Deadline reached — plan can no longer be unlocked.');
  }
  const seat = state.roster.find((s) => s.seatId === seatId && s.leftAt === null);
  if (!seat) throw new EngineError('UNAUTHORIZED', 401, 'Seat is not active.');

  const draft = state.drafts[seatId];
  if (draft && draft.roundIndex === state.roundIndex) {
    draft.locked = false;
    draft.lockedAt = null;
    draft.updatedAt = now;
  }
  seat.lastSeenAt = now;
  seat.connected = true;
  seat.lastAcceptedIntentAt = now;
  state.updatedAt = now;
  state.lastActivityAt = now;
  state.revision += 1;
  return state;
}

function advanceAfterDebrief(state: RoomState, now: number): void {
  if (state.roundIndex + 1 < TOTAL_ROUNDS) {
    enterBriefing(state, state.roundIndex + 1, now);
  } else {
    state.phase = 'FINISHED';
    state.phaseEndsAt = null;
    state.finalResults = computeFinalResults(state, now);
  }
}

export function acknowledgePhase(prior: RoomState, seatId: string, now: number): RoomState {
  const state = cloneState(prior);
  if (state.phase !== 'BRIEFING' && state.phase !== 'DEBRIEF') {
    throw new EngineError('INVALID_PHASE', 409, 'Nothing to acknowledge in the current phase.');
  }
  const seat = state.roster.find((s) => s.seatId === seatId && s.leftAt === null);
  if (!seat) throw new EngineError('UNAUTHORIZED', 401, 'Seat is not active.');

  seat.acknowledgedPhase = state.phase;
  seat.acknowledgedRound = state.roundIndex;
  seat.lastSeenAt = now;
  seat.connected = true;
  seat.lastAcceptedIntentAt = now;

  const active = getActiveSeats(state);
  const allAcked = active.every(
    (s) => s.acknowledgedPhase === state.phase && s.acknowledgedRound === state.roundIndex,
  );
  if (allAcked) {
    if (state.phase === 'BRIEFING') {
      enterPlanning(state, now);
    } else {
      advanceAfterDebrief(state, now);
    }
  }

  state.updatedAt = now;
  state.lastActivityAt = now;
  state.revision += 1;
  return state;
}

/**
 * Untimed accessibility mode: explicit majority skip of disconnected absent players' acknowledgment.
 */
export function voteSkipAbsent(prior: RoomState, seatId: string, now: number): RoomState {
  const state = cloneState(prior);
  if (state.phase !== 'BRIEFING' && state.phase !== 'DEBRIEF') {
    throw new EngineError('INVALID_PHASE', 409, 'Skip absent is only available during briefing or debrief.');
  }
  const active = getActiveSeats(state);
  const connected = active.filter((s) => s.connected);
  const absent = active.filter((s) => !s.connected);
  if (absent.length === 0) {
    throw new EngineError('VALIDATION_ERROR', 400, 'All players are currently connected.');
  }
  const actor = connected.find((s) => s.seatId === seatId);
  if (!actor) throw new EngineError('UNAUTHORIZED', 401, 'Seat is not connected.');

  if (!state.skipAbsenceVotes.includes(seatId)) {
    state.skipAbsenceVotes.push(seatId);
  }
  const majority = Math.floor(connected.length / 2) + 1;
  const connectedAcked = connected.every(
    (s) => s.acknowledgedPhase === state.phase && s.acknowledgedRound === state.roundIndex,
  );
  if (state.skipAbsenceVotes.length >= majority && connectedAcked) {
    if (state.phase === 'BRIEFING') {
      enterPlanning(state, now);
    } else {
      advanceAfterDebrief(state, now);
    }
  }

  state.updatedAt = now;
  state.lastActivityAt = now;
  state.revision += 1;
  return state;
}

export function addTeamPing(
  prior: RoomState,
  seatId: string,
  pingType: PingType,
  targetType: 'district' | 'edge' | 'none',
  targetId: string | null,
  lastPingAt: number | undefined,
  pingId: string,
  now: number,
): RoomState {
  const state = cloneState(prior);
  if (state.phase === 'EXPIRED') {
    throw new EngineError('ROOM_EXPIRED', 410, 'This room has expired.');
  }
  const seat = state.roster.find((s) => s.seatId === seatId && s.leftAt === null);
  if (!seat) throw new EngineError('UNAUTHORIZED', 401, 'Seat is not active.');

  if (lastPingAt && now - lastPingAt < PING_COOLDOWN_MS) {
    throw new EngineError('RATE_LIMITED', 429, 'Please wait a moment before sending another signal.');
  }

  const ping: TeamPing = {
    id: pingId,
    seatId,
    nickname: seat.nickname,
    type: pingType,
    targetType,
    targetId,
    createdAt: now,
    expiresAt: now + PING_EXPIRY_MS,
  };
  state.pings = [...state.pings.filter((p) => p.expiresAt > now), ping].slice(-MAX_PINGS);
  seat.lastSeenAt = now;
  seat.connected = true;
  state.updatedAt = now;
  state.lastActivityAt = now;
  state.revision += 1;
  return state;
}

export function rematchRoom(
  prior: RoomState,
  hostSeatId: string,
  newMatchId: string,
  newSeed: number,
  now: number,
): RoomState {
  const state = cloneState(prior);
  if (state.phase !== 'FINISHED') {
    throw new EngineError('INVALID_PHASE', 409, 'Rematch is only available after Round 3 finishes.');
  }
  if (state.hostSeatId !== hostSeatId) {
    throw new EngineError('FORBIDDEN', 403, 'Only the host can start a rematch lobby.');
  }

  const districts = createInitialDistrictStates();
  const edges = createInitialEdgeStates();
  state.matchId = newMatchId;
  state.seed = newSeed;
  state.phase = 'LOBBY';
  state.roundIndex = 0;
  state.phaseEndsAt = null;
  state.districtStates = districts;
  state.edgeStates = edges;
  state.previousDistrictStates = cloneDistricts(districts);
  state.previousEdges = cloneEdges(edges);
  state.revealedPreviews = {};
  state.currentEvent = null;
  state.drafts = {};
  state.actionLog = [];
  state.roundResults = [];
  state.finalResults = null;
  state.pings = [];
  state.skipAbsenceVotes = [];
  state.roundBudget = computeRoundBudget(Math.max(1, getActiveSeats(state).length));
  state.roundBudgetSpent = 0;

  for (const seat of state.roster) {
    if (seat.leftAt !== null) continue;
    seat.ready = false;
    seat.acknowledgedPhase = null;
    seat.acknowledgedRound = null;
    seat.contributionPoints = 0;
    seat.actionsSucceeded = 0;
    seat.actionsSkipped = 0;
  }

  state.updatedAt = now;
  state.lastActivityAt = now;
  state.revision += 1;
  return state;
}

/**
 * Lazy server-side deadline progression.
 * Bounded to at most 1 transition per call so prolonged outages cannot silently skip planning windows.
 */
export function progressDeadlines(prior: RoomState, now: number): { state: RoomState; changed: boolean } {
  const state = cloneState(prior);
  if (state.phase === 'LOBBY' || state.phase === 'FINISHED' || state.phase === 'EXPIRED') {
    return { state, changed: false };
  }
  if (state.phaseEndsAt === null || now < state.phaseEndsAt) {
    return { state, changed: false };
  }

  if (state.phase === 'BRIEFING') {
    enterPlanning(state, now);
    state.updatedAt = now;
    state.revision += 1;
    return { state, changed: true };
  }

  if (state.phase === 'PLANNING' || state.phase === 'RESOLVING') {
    resolveCurrentRound(state, now);
    state.updatedAt = now;
    state.revision += 1;
    return { state, changed: true };
  }

  if (state.phase === 'DEBRIEF') {
    advanceAfterDebrief(state, now);
    state.updatedAt = now;
    state.revision += 1;
    return { state, changed: true };
  }

  return { state, changed: false };
}

export function toClientSnapshot(state: RoomState, selfSeatId: string | null): ClientSnapshot {
  const calc = computeAllDistrictScores(state.districtStates, state.edgeStates);
  const revealAllDrafts =
    state.phase === 'RESOLVING' || state.phase === 'DEBRIEF' || state.phase === 'FINISHED';

  const drafts: ClientSnapshot['drafts'] = {};
  for (const [seatId, draft] of Object.entries(state.drafts)) {
    drafts[seatId] = {
      seatId: draft.seatId,
      roundIndex: draft.roundIndex,
      locked: draft.locked,
      lockedAt: draft.lockedAt,
      autoLocked: draft.autoLocked,
      ...(seatId === selfSeatId || revealAllDrafts ? { slots: draft.slots } : {}),
    };
  }

  const selfDraft =
    selfSeatId && state.drafts[selfSeatId] ? state.drafts[selfSeatId]! : null;

  return {
    schemaVersion: state.schemaVersion,
    roomId: state.roomId,
    roomCode: state.roomCode,
    revision: state.revision,
    matchId: state.matchId,
    hostSeatId: state.hostSeatId,
    selfSeatId,
    phase: state.phase,
    roundIndex: state.roundIndex,
    seed: state.seed,
    settings: { ...state.settings },
    createdAt: state.createdAt,
    updatedAt: state.updatedAt,
    phaseEndsAt: state.phaseEndsAt,
    roster: getActiveSeats(state),
    districtStates: cloneDistricts(state.districtStates),
    edgeStates: cloneEdges(state.edgeStates),
    previousDistrictStates: cloneDistricts(state.previousDistrictStates),
    previousEdges: cloneEdges(state.previousEdges),
    reachableDistricts: Array.from(calc.reachableSet),
    depotOperational: isDepotOperational(state.districtStates),
    districtScores: calc.breakdowns,
    teamScore: calc.teamScore,
    roundBudget: state.roundBudget,
    roundBudgetSpent: state.roundBudgetSpent,
    revealedPreviews: { ...state.revealedPreviews },
    currentEvent: state.currentEvent,
    drafts,
    selfDraft,
    actionLog: state.actionLog,
    roundResults: state.roundResults,
    finalResults: state.finalResults,
    pings: state.pings,
    suggestions:
      state.phase === 'BRIEFING' || state.phase === 'PLANNING'
        ? computeSuggestions({
            roundIndex: state.roundIndex,
            seed: state.seed,
            districts: state.districtStates,
            edges: state.edgeStates,
            revealedPreviews: state.revealedPreviews,
          })
        : [],
    skipAbsenceVotes: [...state.skipAbsenceVotes],
    lastHostMigrationNotice: state.lastHostMigrationNotice,
  };
}
