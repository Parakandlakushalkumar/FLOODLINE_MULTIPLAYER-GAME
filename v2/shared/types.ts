import type { RoleId } from './constants';

export type LocomotionState =
  | 'idle'
  | 'walk'
  | 'jog'
  | 'sprint'
  | 'wade'
  | 'carry_idle'
  | 'carry_walk'
  | 'interact'
  | 'driving'
  | 'seated';

export interface PlayerEntity {
  id: string;
  nickname: string;
  role: RoleId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  speed: number;
  locomotion: LocomotionState;
  vehicleId: 'boat' | 'truck' | null;
  seatIndex: number;
  carryingCrateId: string | null;
  interactingTarget: string | null;
  interactProgress: number; // 0..1
  contribution: number;
  connected: boolean;
  lastInputSeq: number;
}

export interface VehicleEntity {
  id: 'boat' | 'truck';
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  steer: number;
  angularVel?: number;
  pitch?: number;
  roll?: number;
  wheelRot?: number;
  braking?: boolean;
  driverId: string | null;
  passengerIds: string[];
  cargoCrateIds: string[];
  hasCivilian: boolean;
}

export interface CrateEntity {
  id: string;
  x: number;
  y: number;
  z: number;
  state: 'ground' | 'carried' | 'truck' | 'delivered';
  holderId: string | null;
}

export interface WorldSnapshot {
  seq: number;
  serverNow: number;
  roomCode: string;
  phase: 'lobby' | 'playing' | 'finished';
  missionIndex: 0 | 1 | 2; // 0=Pump, 1=Supply+Breaker, 2=Civilian Boat Rescue
  floodRoadLevel: number; // authoritative 0.02..0.65m
  floodRoadTarget: number;
  pumpActivated: boolean;
  breakerRepaired: boolean;
  deliveredCrates: number;
  targetCrates: number;
  civilianState: 'waiting' | 'in_boat' | 'rescued';
  civilianX: number;
  civilianZ: number;
  teamScore: number;
  players: PlayerEntity[];
  vehicles: {
    boat: VehicleEntity;
    truck: VehicleEntity;
  };
  crates: CrateEntity[];
  recentEvent: string | null;
}

export interface InputPacket {
  type: 'input';
  seq: number;
  moveX: number; // -1..1 camera-aligned world-space X
  moveZ: number; // -1..1 camera-aligned world-space Z
  sprint: boolean;
  interact: boolean;
  throttle: number; // -1..1 for vehicles
  steer: number; // -1..1 for vehicles
}

export type ClientMessage =
  | { type: 'createRoom'; nickname: string; role: RoleId }
  | { type: 'joinRoom'; roomCode: string; nickname: string; role: RoleId }
  | { type: 'rejoin'; roomCode: string; token: string }
  | { type: 'setRole'; role: RoleId }
  | { type: 'startGame' }
  | { type: 'restartGame' }
  | { type: 'vehicleToggle' }
  | { type: 'dropCrate' }
  | InputPacket;

export type ServerMessage =
  | { type: 'welcome'; roomCode: string; selfId: string; token: string }
  | { type: 'snapshot'; snapshot: WorldSnapshot }
  | { type: 'error'; message: string };
