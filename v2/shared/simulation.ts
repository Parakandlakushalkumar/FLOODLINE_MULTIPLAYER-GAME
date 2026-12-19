import {
  BRIDGE_ZONE,
  BUILDINGS,
  FLOOD_ROAD_ZONE,
  PLAY_BOUND_X,
  PLAY_BOUND_Z,
  PLAYER_CAPSULE_RADIUS,
  WATER_ZONES,
  type RectZone,
} from './constants';

export function insideRect(x: number, z: number, r: RectZone, pad = 0): boolean {
  return x >= r.minX - pad && x <= r.maxX + pad && z >= r.minZ - pad && z <= r.maxZ + pad;
}

export function isOnBridge(x: number, z: number): boolean {
  return insideRect(x, z, BRIDGE_ZONE, 0);
}

export function isDeepWaterForFoot(x: number, z: number): boolean {
  if (isOnBridge(x, z)) return false;
  return WATER_ZONES.some((w) => insideRect(x, z, w, -0.3));
}

export function isInBoatWater(x: number, z: number): boolean {
  return WATER_ZONES.some((w) => insideRect(x, z, w, -1.2));
}

export function isInFloodedRoad(x: number, z: number): boolean {
  return insideRect(x, z, FLOOD_ROAD_ZONE, 0);
}

export function getGroundElevation(x: number, z: number): number {
  if (isOnBridge(x, z)) {
    // Smooth arch ramps near east/west ends
    const edgeDist = Math.min(x - BRIDGE_ZONE.minX, BRIDGE_ZONE.maxX - x);
    const t = Math.min(1, edgeDist / 5);
    return t * 0.65;
  }
  return 0;
}

export function resolveBuildingCollision(
  x: number,
  z: number,
  radius = PLAYER_CAPSULE_RADIUS,
): { x: number; z: number } {
  let nx = Math.max(-PLAY_BOUND_X, Math.min(PLAY_BOUND_X, x));
  let nz = Math.max(-PLAY_BOUND_Z, Math.min(PLAY_BOUND_Z, z));

  for (const b of BUILDINGS) {
    const halfW = b.w / 2 + radius;
    const halfD = b.d / 2 + radius;
    const dx = nx - b.x;
    const dz = nz - b.z;
    if (Math.abs(dx) < halfW && Math.abs(dz) < halfD) {
      const overlapX = halfW - Math.abs(dx);
      const overlapZ = halfD - Math.abs(dz);
      if (overlapX < overlapZ) {
        nx += dx >= 0 ? overlapX : -overlapX;
      } else {
        nz += dz >= 0 ? overlapZ : -overlapZ;
      }
    }
  }
  return { x: nx, z: nz };
}

export function shortestAngleDiff(current: number, target: number): number {
  let diff = (target - current + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  return diff - Math.PI;
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function dist2D(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}
