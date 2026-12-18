import type {
  ActionType,
  AvatarId,
  DistrictId,
  PingType,
  RoleId,
  RoomPhase,
} from './constants';

export type PlanningDurationSeconds = 60 | 90 | 0;

export interface RoomSettings {
  planningDurationSeconds: PlanningDurationSeconds;
  untimedMode: boolean;
  highContrastDefault: boolean;
}

export interface DistrictState {
  id: DistrictId;
  flood: number; // 0..3
  power: boolean;
  supply: boolean;
  protected: boolean;
  supported: number; // 0..population
}

export interface EdgeState {
  id: string;
  operational: boolean;
}

export interface PlannedAction {
  slot: 1 | 2;
  type: ActionType;
  targetType: 'district' | 'edge' | 'none';
  targetId: string | null;
}

export interface PlayerDraft {
  seatId: string;
  roundIndex: number;
  slots: [PlannedAction, PlannedAction];
  locked: boolean;
  lockedAt: number | null;
  autoLocked: boolean;
  updatedAt: number;
}

export interface PlayerSeat {
  seatId: string;
  joinIndex: number;
  nickname: string;
  avatar: AvatarId;
  role: RoleId;
  ready: boolean;
  connected: boolean;
  lastSeenAt: number;
  acknowledgedPhase: RoomPhase | null;
  acknowledgedRound: number | null;
  contributionPoints: number;
  actionsSucceeded: number;
  actionsSkipped: number;
  lastAcceptedIntentAt: number | null;
  leftAt: number | null;
}

export interface RiskPreview {
  districtId: DistrictId;
  roundIndex: number; // which future round this previews (e.g. 1 or 2)
  expectedFloodDelta: number;
  expectedSupplyLoss: boolean;
  expectedAdjacentEdgeRisk: string | null;
  summary: string;
}

export interface RoundEventEffect {
  kind: 'flood_increase' | 'flood_blocked' | 'flood_recede' | 'edge_damaged' | 'supply_disrupted';
  targetType: 'district' | 'edge';
  targetId: string;
  before: string;
  after: string;
  note: string;
}

export interface RoundEventRecord {
  roundIndex: number;
  variantId: string;
  headline: string;
  description: string;
  effects: RoundEventEffect[];
}

export interface ActionResolutionEntry {
  id: string;
  roundIndex: number;
  slot: 1 | 2;
  orderIndex: number;
  seatId: string;
  nickname: string;
  role: RoleId;
  type: ActionType;
  targetType: 'district' | 'edge' | 'none';
  targetId: string | null;
  baseCost: number;
  discountApplied: boolean;
  finalCost: number;
  status: 'succeeded' | 'skipped' | 'passed';
  reason: string;
  contributionAwarded: number;
  budgetBefore: number;
  budgetAfter: number;
  stateChangeSummary: string;
  beforeSnapshot?: {
    districtId?: DistrictId;
    edgeId?: string;
    flood?: number;
    power?: boolean;
    supply?: boolean;
    protected?: boolean;
    supported?: number;
    operational?: boolean;
    reachableCount: number;
    teamScore: number;
  };
  afterSnapshot?: {
    districtId?: DistrictId;
    edgeId?: string;
    flood?: number;
    power?: boolean;
    supply?: boolean;
    protected?: boolean;
    supported?: number;
    operational?: boolean;
    reachableCount: number;
    teamScore: number;
  };
}

export interface DistrictScoreBreakdown {
  districtId: DistrictId;
  floodScore: number;
  powerScore: number;
  supplyScore: number;
  reachableScore: number;
  supportScore: number;
  total: number;
  reachable: boolean;
}

export interface RoundResult {
  roundIndex: number;
  event: RoundEventRecord;
  previousDistricts: Record<DistrictId, DistrictState>;
  previousEdges: Record<string, EdgeState>;
  finalDistricts: Record<DistrictId, DistrictState>;
  finalEdges: Record<string, EdgeState>;
  budgetTotal: number;
  budgetSpent: number;
  scoreBeforeEvents: number;
  scoreAfterEvents: number;
  scoreAfterResolution: number;
  entries: ActionResolutionEntry[];
  lesson: string;
  resolvedAt: number;
}

export interface FinalRating {
  id: 'resilient' | 'stabilized' | 'strained' | 'critical';
  label: string;
  tone: 'good' | 'ok' | 'warn' | 'alert';
}

export interface FinalResults {
  initialScore: number;
  finalScore: number;
  improvement: number;
  roundScores: number[];
  rating: FinalRating;
  mvpSeatIds: string[];
  mvpPoints: number;
  isZeroTie: boolean;
  standings: Array<{
    seatId: string;
    nickname: string;
    role: RoleId;
    contributionPoints: number;
    actionsSucceeded: number;
    actionsSkipped: number;
    isMvp: boolean;
  }>;
  learningSummary: string[];
  completedAt: number;
}

export interface TeamPing {
  id: string;
  seatId: string;
  nickname: string;
  type: PingType;
  targetType: 'district' | 'edge' | 'none';
  targetId: string | null;
  createdAt: number;
  expiresAt: number;
}

export interface SuggestedAction {
  type: ActionType;
  targetType: 'district' | 'edge';
  targetId: string;
  reason: string;
  baseCost: number;
}

export interface RoomState {
  schemaVersion: number;
  roomId: string;
  roomCode: string;
  revision: number;
  matchId: string;
  hostSeatId: string;
  phase: RoomPhase;
  roundIndex: number; // 0..2
  seed: number;
  settings: RoomSettings;
  createdAt: number;
  updatedAt: number;
  lastActivityAt: number;
  phaseEndsAt: number | null;
  roster: PlayerSeat[];
  districtStates: Record<DistrictId, DistrictState>;
  edgeStates: Record<string, EdgeState>;
  previousDistrictStates: Record<DistrictId, DistrictState>;
  previousEdges: Record<string, EdgeState>;
  roundBudget: number;
  roundBudgetSpent: number;
  revealedPreviews: Partial<Record<DistrictId, RiskPreview>>;
  currentEvent: RoundEventRecord | null;
  drafts: Record<string, PlayerDraft>;
  actionLog: ActionResolutionEntry[];
  roundResults: RoundResult[];
  finalResults: FinalResults | null;
  pings: TeamPing[];
  skipAbsenceVotes: string[]; // seatIds voting to skip disconnected players in untimed mode
  lastHostMigrationNotice: string | null;
}

export interface IdempotencyReceipt {
  requestId: string;
  actorSeatId: string | null;
  command: string;
  payloadHash: string;
  statusCode: number;
  responseCode: string;
  createdAt: number;
  resultMeta?: Record<string, unknown>;
}

export interface ServerRoomRecord {
  state: RoomState;
  tokenHashes: Record<string, string>; // seatId -> sha256(token)
  joinReceipts: Record<string, { seatId: string; tokenHash: string; payloadHash: string; createdAt: number }>;
  receipts: IdempotencyReceipt[];
  invalidTokenAttempts: number;
  lastPingBySeat: Record<string, number>;
  rateLimits: {
    invalidWindowStart: number;
    invalidCount: number;
  };
}

export interface ClientSnapshot {
  schemaVersion: number;
  roomId: string;
  roomCode: string;
  revision: number;
  matchId: string;
  hostSeatId: string;
  selfSeatId: string | null;
  phase: RoomPhase;
  roundIndex: number;
  seed: number;
  settings: RoomSettings;
  createdAt: number;
  updatedAt: number;
  phaseEndsAt: number | null;
  roster: PlayerSeat[];
  districtStates: Record<DistrictId, DistrictState>;
  edgeStates: Record<string, EdgeState>;
  previousDistrictStates: Record<DistrictId, DistrictState>;
  previousEdges: Record<string, EdgeState>;
  reachableDistricts: DistrictId[];
  depotOperational: boolean;
  districtScores: Record<DistrictId, DistrictScoreBreakdown>;
  teamScore: number;
  roundBudget: number;
  roundBudgetSpent: number;
  revealedPreviews: Partial<Record<DistrictId, RiskPreview>>;
  currentEvent: RoundEventRecord | null;
  drafts: Record<string, {
    seatId: string;
    roundIndex: number;
    locked: boolean;
    lockedAt: number | null;
    autoLocked: boolean;
    slots?: [PlannedAction, PlannedAction]; // only included for self or after RESOLVING/DEBRIEF/FINISHED
  }>;
  selfDraft: PlayerDraft | null;
  actionLog: ActionResolutionEntry[];
  roundResults: RoundResult[];
  finalResults: FinalResults | null;
  pings: TeamPing[];
  suggestions: SuggestedAction[];
  skipAbsenceVotes: string[];
  lastHostMigrationNotice: string | null;
}

export type CommandType =
  | 'createRoom'
  | 'joinRoom'
  | 'getState'
  | 'chooseRole'
  | 'setReady'
  | 'updateSettings'
  | 'startMatch'
  | 'saveDraft'
  | 'lockPlan'
  | 'unlockPlan'
  | 'acknowledge'
  | 'skipAbsent'
  | 'ping'
  | 'removeSeat'
  | 'rematch'
  | 'leave';

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'INVALID_CODE'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_EXPIRED'
  | 'ROOM_FULL'
  | 'ROOM_STARTED'
  | 'DUPLICATE_NICKNAME'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'INVALID_PHASE'
  | 'STALE_MATCH'
  | 'CONFLICT'
  | 'IDEMPOTENCY_MISMATCH'
  | 'RATE_LIMITED'
  | 'PAYLOAD_TOO_LARGE'
  | 'INTERNAL_ERROR';

export interface ApiResponse {
  ok: boolean;
  requestId: string;
  revision: number | null;
  serverNow: number;
  snapshot: ClientSnapshot | null;
  session?: {
    roomCode: string;
    seatId: string;
    token: string;
  };
  error?: {
    code: ErrorCode;
    message: string;
    nextAction?: string;
  };
}
