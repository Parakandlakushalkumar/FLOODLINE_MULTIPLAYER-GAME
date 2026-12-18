export const SCHEMA_VERSION = 1 as const;
export const TOTAL_ROUNDS = 3 as const;
export const SLOTS_PER_ROUND = 2 as const;

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;
export const MAX_NICKNAME_LENGTH = 20;
export const MIN_NICKNAME_LENGTH = 1;
export const ROOM_CODE_LENGTH = 6;
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const DEFAULT_PLANNING_SECONDS = 60;
export const PLANNING_DURATION_OPTIONS = [60, 90, 0] as const; // 0 = untimed accessibility mode
export const BRIEFING_SECONDS = 10;
export const DEBRIEF_SECONDS = 10;
export const RESOLVING_DISPLAY_MS = 3_500;

export const DISCONNECT_GRACE_MS = 30_000;
export const ROOM_EXPIRY_MS = 6 * 60 * 60 * 1000; // 6 hours
export const ABANDONED_LOBBY_EXPIRY_MS = 60 * 60 * 1000; // 1 hour

export const MAX_RECEIPTS = 160;
export const MAX_PINGS = 24;
export const PING_EXPIRY_MS = 18_000;
export const PING_COOLDOWN_MS = 2_500;
export const MAX_JSON_BODY_BYTES = 16_384;
export const MAX_ACTION_LOG_ENTRIES = 120;

export const FLOOD_MIN = 0;
export const FLOOD_MAX = 3;
export const SUPPORT_STEP = 20;
export const INSPECT_PROTECT_FLAT_POINTS = 3;
export const DEPOT_DISTRICT_ID = 'ED' as const;

export const BUDGET_PER_SEAT = 4;
export const BUDGET_BASE = 4;

export function computeRoundBudget(activeSeats: number): number {
  return BUDGET_PER_SEAT * activeSeats + BUDGET_BASE;
}

export const DISTRICT_IDS = ['HG', 'NM', 'CC', 'ED', 'RB', 'CH', 'TJ', 'SW'] as const;
export type DistrictId = (typeof DISTRICT_IDS)[number];

export interface DistrictDefinition {
  id: DistrictId;
  name: string;
  shortLabel: string;
  row: 0 | 1;
  col: 0 | 1 | 2 | 3;
  population: number;
  initialFlood: number;
  zoneType: 'upland' | 'market' | 'civic' | 'depot' | 'riverbank' | 'canal' | 'transit' | 'industrial';
  lowLying: boolean;
  description: string;
}

export const DISTRICTS: readonly DistrictDefinition[] = [
  {
    id: 'HG',
    name: 'Hill Gate',
    shortLabel: 'HG',
    row: 0,
    col: 0,
    population: 60,
    initialFlood: 0,
    zoneType: 'upland',
    lowLying: false,
    description: 'Elevated western terrace framing the river bend.',
  },
  {
    id: 'NM',
    name: 'North Market',
    shortLabel: 'NM',
    row: 0,
    col: 1,
    population: 100,
    initialFlood: 1,
    zoneType: 'market',
    lowLying: false,
    description: 'Dense commercial district linking northern corridors.',
  },
  {
    id: 'CC',
    name: 'Central Clinic',
    shortLabel: 'CC',
    row: 0,
    col: 2,
    population: 80,
    initialFlood: 1,
    zoneType: 'civic',
    lowLying: false,
    description: 'Primary community health hub needing reliable supply and power.',
  },
  {
    id: 'ED',
    name: 'East Depot',
    shortLabel: 'ED',
    row: 0,
    col: 3,
    population: 60,
    initialFlood: 0,
    zoneType: 'depot',
    lowLying: false,
    description: 'Main logistics yard. Safe routes originate here.',
  },
  {
    id: 'RB',
    name: 'Riverbank',
    shortLabel: 'RB',
    row: 1,
    col: 0,
    population: 100,
    initialFlood: 2,
    zoneType: 'riverbank',
    lowLying: true,
    description: 'Low-lying waterfront neighborhoods directly beside the west river.',
  },
  {
    id: 'CH',
    name: 'Canal Homes',
    shortLabel: 'CH',
    row: 1,
    col: 1,
    population: 120,
    initialFlood: 2,
    zoneType: 'canal',
    lowLying: true,
    description: 'Most populous district, threaded by drainage canals.',
  },
  {
    id: 'TJ',
    name: 'Transit Junction',
    shortLabel: 'TJ',
    row: 1,
    col: 2,
    population: 100,
    initialFlood: 1,
    zoneType: 'transit',
    lowLying: true,
    description: 'Southern interchange connecting eastern depot cargo.',
  },
  {
    id: 'SW',
    name: 'South Works',
    shortLabel: 'SW',
    row: 1,
    col: 3,
    population: 80,
    initialFlood: 1,
    zoneType: 'industrial',
    lowLying: true,
    description: 'Utility workshops and pump yards anchoring the southeast corner.',
  },
] as const;

export const DISTRICT_BY_ID: Readonly<Record<DistrictId, DistrictDefinition>> = Object.fromEntries(
  DISTRICTS.map((d) => [d.id, d]),
) as Record<DistrictId, DistrictDefinition>;

export const TOTAL_POPULATION = DISTRICTS.reduce((sum, d) => sum + d.population, 0);

export interface EdgeDefinition {
  id: string;
  from: DistrictId;
  to: DistrictId;
  label: string;
  orientation: 'horizontal' | 'vertical';
}

export const EDGES: readonly EdgeDefinition[] = [
  { id: 'HG-NM', from: 'HG', to: 'NM', label: 'Hill Gate — North Market', orientation: 'horizontal' },
  { id: 'NM-CC', from: 'NM', to: 'CC', label: 'North Market — Central Clinic', orientation: 'horizontal' },
  { id: 'CC-ED', from: 'CC', to: 'ED', label: 'Central Clinic — East Depot', orientation: 'horizontal' },
  { id: 'RB-CH', from: 'RB', to: 'CH', label: 'Riverbank — Canal Homes', orientation: 'horizontal' },
  { id: 'CH-TJ', from: 'CH', to: 'TJ', label: 'Canal Homes — Transit Junction', orientation: 'horizontal' },
  { id: 'TJ-SW', from: 'TJ', to: 'SW', label: 'Transit Junction — South Works', orientation: 'horizontal' },
  { id: 'HG-RB', from: 'HG', to: 'RB', label: 'Hill Gate — Riverbank', orientation: 'vertical' },
  { id: 'NM-CH', from: 'NM', to: 'CH', label: 'North Market — Canal Homes', orientation: 'vertical' },
  { id: 'CC-TJ', from: 'CC', to: 'TJ', label: 'Central Clinic — Transit Junction', orientation: 'vertical' },
  { id: 'ED-SW', from: 'ED', to: 'SW', label: 'East Depot — South Works', orientation: 'vertical' },
] as const;

export const EDGE_IDS = EDGES.map((e) => e.id) as readonly string[];

export const EDGE_BY_ID: Readonly<Record<string, EdgeDefinition>> = Object.fromEntries(
  EDGES.map((e) => [e.id, e]),
);

export const ROUND_TITLES = [
  'Rising Waters',
  'Critical Connections',
  'Recovery Window',
] as const;

export const ROUND_GOALS = [
  'Keep low-lying districts below level 3 and protect vulnerable zones before surge two.',
  'Restore broken corridors, keep East Depot safe, and re-establish supply routes.',
  'Recover remaining supplies and maximize household support before the final tally.',
] as const;

export const ROLE_IDS = ['surveyor', 'engineer', 'coordinator', 'liaison'] as const;
export type RoleId = (typeof ROLE_IDS)[number];

export const ACTION_TYPES = [
  'inspect',
  'drain',
  'repair',
  'deliver',
  'support',
  'protect',
  'pass',
] as const;
export type ActionType = (typeof ACTION_TYPES)[number];

export interface RoleDefinition {
  id: RoleId;
  name: string;
  shortName: string;
  accentColor: string;
  discountedActions: readonly ActionType[];
  summary: string;
  perkLabel: string;
}

export const ROLES: readonly RoleDefinition[] = [
  {
    id: 'surveyor',
    name: 'Surveyor',
    shortName: 'SRV',
    accentColor: '#38bdf8',
    discountedActions: ['inspect'],
    summary: 'Reads delta risk early and reveals upcoming round hazards to the crew.',
    perkLabel: 'Inspect costs 1 less (once/round, min 1)',
  },
  {
    id: 'engineer',
    name: 'Infrastructure Engineer',
    shortName: 'ENG',
    accentColor: '#f59e0b',
    discountedActions: ['drain', 'repair'],
    summary: 'Clears standing water and restores damaged roads or substation power.',
    perkLabel: 'Drain or Repair costs 1 less (once/round, min 1)',
  },
  {
    id: 'coordinator',
    name: 'Logistics Coordinator',
    shortName: 'LOG',
    accentColor: '#34d399',
    discountedActions: ['deliver'],
    summary: 'Routes essential supplies from East Depot along safe open corridors.',
    perkLabel: 'Deliver costs 1 less (once/round, min 1)',
  },
  {
    id: 'liaison',
    name: 'Community Liaison',
    shortName: 'LIA',
    accentColor: '#a78bfa',
    discountedActions: ['support'],
    summary: 'Expands household resilience across supplied and reachable districts.',
    perkLabel: 'Support costs 1 less (once/round, min 1)',
  },
] as const;

export const ROLE_BY_ID: Readonly<Record<RoleId, RoleDefinition>> = Object.fromEntries(
  ROLES.map((r) => [r.id, r]),
) as Record<RoleId, RoleDefinition>;

export interface ActionDefinition {
  type: ActionType;
  label: string;
  baseCost: number;
  targetKind: 'district' | 'edge_or_district' | 'none';
  shortDesc: string;
  effectSummary: string;
}

export const ACTION_DEFS: Readonly<Record<ActionType, ActionDefinition>> = {
  inspect: {
    type: 'inspect',
    label: 'Inspect',
    baseCost: 2,
    targetKind: 'district',
    shortDesc: 'Reveal next-round risk preview for a district to the entire crew.',
    effectSummary: 'Reveals forecast (+3 pts if no immediate score change)',
  },
  drain: {
    type: 'drain',
    label: 'Drain',
    baseCost: 3,
    targetKind: 'district',
    shortDesc: 'Pump water out of a flooded district.',
    effectSummary: 'Flood -1 (min 0)',
  },
  repair: {
    type: 'repair',
    label: 'Repair',
    baseCost: 3,
    targetKind: 'edge_or_district',
    shortDesc: 'Restore a damaged road or powerless district.',
    effectSummary: 'Road operational or power restored',
  },
  deliver: {
    type: 'deliver',
    label: 'Deliver',
    baseCost: 3,
    targetKind: 'district',
    shortDesc: 'Send supplies along a safe route from East Depot.',
    effectSummary: 'Supply restored',
  },
  support: {
    type: 'support',
    label: 'Support',
    baseCost: 2,
    targetKind: 'district',
    shortDesc: 'Assist 20 simulated households in a supplied, reachable district.',
    effectSummary: '+20 supported households (max pop)',
  },
  protect: {
    type: 'protect',
    label: 'Protect',
    baseCost: 3,
    targetKind: 'district',
    shortDesc: 'Deploy temporary barriers to absorb one future flood rise.',
    effectSummary: 'Blocks next flood rise (+3 pts if no immediate score change)',
  },
  pass: {
    type: 'pass',
    label: 'Pass',
    baseCost: 0,
    targetKind: 'none',
    shortDesc: 'Leave this slot empty to save shared budget for teammates.',
    effectSummary: 'No resource spent',
  },
} as const;

export const PING_TYPES = [
  'suggest_target',
  'request_supply',
  'flag_road',
  'ready_signal',
] as const;
export type PingType = (typeof PING_TYPES)[number];

export const PING_LABELS: Readonly<Record<PingType, string>> = {
  suggest_target: 'Suggest target',
  request_supply: 'Request supply',
  flag_road: 'Flag damaged road',
  ready_signal: 'Ready to proceed',
};

export const SCORE_WEIGHTS = {
  floodLow: 20, // 0 or 1
  floodMid: 10, // 2
  floodHigh: 0, // 3
  power: 15,
  supply: 15,
  reachable: 10,
  supportMax: 40,
} as const;

export const RATING_BANDS = [
  { min: 80, id: 'resilient', label: 'Resilient Delta', tone: 'good' as const },
  { min: 60, id: 'stabilized', label: 'Stabilized', tone: 'ok' as const },
  { min: 40, id: 'strained', label: 'Strained', tone: 'warn' as const },
  { min: 0, id: 'critical', label: 'Critical Recovery', tone: 'alert' as const },
] as const;

export const AVATAR_IDS = [
  'compass',
  'anchor',
  'beacon',
  'wave',
  'shield',
  'tower',
  'leaf',
  'spark',
] as const;
export type AvatarId = (typeof AVATAR_IDS)[number];

export const ROOM_PHASES = [
  'LOBBY',
  'BRIEFING',
  'PLANNING',
  'RESOLVING',
  'DEBRIEF',
  'FINISHED',
  'EXPIRED',
] as const;
export type RoomPhase = (typeof ROOM_PHASES)[number];

export const SIMULATION_DISCLAIMER =
  'FLOODLINE: DELTA DISPATCH uses fictional districts, synthetic populations, and abstract scoring to teach coordination and infrastructure dependencies. It is not an emergency response tool, weather forecast, flood model, or source of evacuation instructions. Individual contribution points are game abstractions, not measures of human worth.';
