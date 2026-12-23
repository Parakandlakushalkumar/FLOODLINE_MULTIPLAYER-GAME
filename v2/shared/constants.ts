export const WORLD_SIZE = 300;
export const PLAY_BOUND_X = 64;
export const PLAY_BOUND_Z = 64;

export const SERVER_TICK_HZ = 20;
export const SNAPSHOT_HZ = 15;
export const MAX_PLAYERS_SLICE = 4;
export const MAX_PLAYERS_HARD = 8;

export const PLAYER_CAPSULE_RADIUS = 0.35;
export const PLAYER_HEIGHT = 1.78;

export const SPEED_WALK = 2.4;
export const SPEED_JOG = 4.6;
export const SPEED_SPRINT = 6.2;
export const SPEED_WADE = 1.5;
export const SPEED_CARRY = 2.1;

export const BOAT_MAX_SPEED = 9.2;
export const BOAT_ACCEL = 4.2;
export const TRUCK_MAX_SPEED = 12.5;
export const TRUCK_ACCEL = 5.4;
export const TRUCK_BRAKE_DECEL = 11.0;

export const INTERACT_RADIUS = 3.0;
export const VEHICLE_ENTER_RADIUS = 4.2;

export const ROLE_IDS = ['surveyor', 'engineer', 'coordinator', 'liaison'] as const;
export type RoleId = (typeof ROLE_IDS)[number];

export const ROLE_META: Record<RoleId, { name: string; color: string; bonusLabel: string }> = {
  surveyor: { name: 'Surveyor', color: '#38bdf8', bonusLabel: 'Highlights targets & faster scans' },
  engineer: { name: 'Infrastructure Engineer', color: '#f59e0b', bonusLabel: '+20% faster pump & breaker work' },
  coordinator: { name: 'Logistics Coordinator', color: '#34d399', bonusLabel: '+20% faster crate handling' },
  liaison: { name: 'Community Liaison', color: '#a78bfa', bonusLabel: '+20% faster civilian assistance' },
};

export interface RectZone {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface BuildingCollider {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  floors: number;
  style: 'depot' | 'house_terracotta' | 'house_teal' | 'clinic' | 'shelter' | 'utility' | 'apartment';
  label?: string;
}

// Navigable West Canal + East Slipway leading to the Community Shelter Dock
export const WATER_ZONES: readonly RectZone[] = [
  { id: 'west_canal', minX: -56, maxX: -22, minZ: -64, maxZ: 64 },
  { id: 'shelter_slipway', minX: -24, maxX: 8, minZ: 22, maxZ: 34 },
];

// Flooded Canal Road (Mission 1 drains this zone!)
export const FLOOD_ROAD_ZONE: RectZone = {
  id: 'canal_road_flood',
  minX: -19,
  maxX: 10,
  minZ: -12,
  maxZ: 14,
};

// Elevated NW bridge over the west canal (walkable & driveable by truck!)
export const BRIDGE_ZONE: RectZone = {
  id: 'nw_bridge',
  minX: -56,
  maxX: -22,
  minZ: -31,
  maxZ: -21,
};

// Key World Anchors (meters)
export const ANCHORS = {
  spawnPositions: [
    { x: 24, z: -26, yaw: -Math.PI / 2 },
    { x: 26, z: -29, yaw: -Math.PI / 2 },
    { x: 22, z: -29, yaw: -Math.PI / 2 },
    { x: 24, z: -32, yaw: -Math.PI / 2 },
  ],
  pumpStation: { x: 11.5, z: -5.5 },
  breakerCabinet: { x: 13.5, z: 18.0 },
  crateSpawns: [
    { id: 'crate_1', x: 18.5, z: -19.5 },
    { id: 'crate_2', x: 18.5, z: -23.0 },
  ],
  shelterDropoff: { x: 24.0, z: 22.0 },
  boatLaunchDock: { x: -20.0, z: -14.0 },
  boatSpawn: { x: -26.5, z: -14.0, yaw: 0 }, // +Z forward faces south toward civilian pickup
  truckSpawn: { x: 31.0, z: -21.0, yaw: -Math.PI / 2 }, // +Z forward rotated -90° faces -X toward flooded road
  civilianPickupDock: { x: -26.0, z: 42.0 },
  civilianWaitPos: { x: -20.5, z: 44.0 },
  shelterBoatDock: { x: 9.5, z: 28.0 },
} as const;

// Solid Building Colliders (visual buildings are detailed multi-part architecture!)
export const BUILDINGS: readonly BuildingCollider[] = [
  { id: 'depot_warehouse', x: 38, z: -38, w: 18, d: 12, h: 7.2, floors: 2, style: 'depot', label: 'East Depot' },
  { id: 'depot_office', x: 18, z: -40, w: 11, d: 9, h: 6.4, floors: 2, style: 'clinic', label: 'Dispatch Hub' },
  { id: 'shelter_hall', x: 35, z: 28, w: 16, d: 13, h: 6.6, floors: 2, style: 'shelter', label: 'Community Shelter' },
  { id: 'utility_station', x: 16, z: 40, w: 11, d: 8, h: 5.5, floors: 1, style: 'utility', label: 'Utility Yard' },
  { id: 'canal_home_1', x: -12, z: -42, w: 10, d: 8, h: 6.8, floors: 2, style: 'house_terracotta' },
  { id: 'canal_home_2', x: -10, z: 44, w: 12, d: 10, h: 9.2, floors: 3, style: 'apartment', label: 'Canal Homes' },
  { id: 'sw_house_1', x: -6, z: 16, w: 8, d: 7, h: 6.2, floors: 2, style: 'house_teal' },
  { id: 'west_block_1', x: -62, z: -12, w: 10, d: 14, h: 9.5, floors: 3, style: 'apartment' },
  { id: 'west_block_2', x: -62, z: 18, w: 10, d: 12, h: 6.8, floors: 2, style: 'house_terracotta' },
  { id: 'east_block_1', x: 54, z: -6, w: 10, d: 16, h: 9.6, floors: 3, style: 'apartment' },
  { id: 'east_block_2', x: 54, z: 16, w: 10, d: 12, h: 6.8, floors: 2, style: 'house_teal' },
];

export const TASK_SCORES = {
  pump: 10,
  breaker: 10,
  crate: 5,
  civilian: 10,
} as const;
