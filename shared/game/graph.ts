import { DEPOT_DISTRICT_ID, DISTRICT_IDS, EDGES, type DistrictId, type EdgeDefinition } from './constants';
import type { DistrictState, EdgeState } from './types';

export type EdgeStatusKind = 'open' | 'damaged' | 'flooded' | 'damaged_and_flooded';

export function isDepotOperational(districts: Record<DistrictId, DistrictState>): boolean {
  const depot = districts[DEPOT_DISTRICT_ID];
  return depot.power && depot.flood < 3;
}

export function getEdgeStatusKind(
  edge: EdgeDefinition,
  edgeState: EdgeState,
  districts: Record<DistrictId, DistrictState>,
): EdgeStatusKind {
  const flooded = districts[edge.from].flood >= 3 || districts[edge.to].flood >= 3;
  const damaged = !edgeState.operational;
  if (damaged && flooded) return 'damaged_and_flooded';
  if (damaged) return 'damaged';
  if (flooded) return 'flooded';
  return 'open';
}

export function isEdgePassable(
  edge: EdgeDefinition,
  edgeState: EdgeState,
  districts: Record<DistrictId, DistrictState>,
): boolean {
  if (!edgeState.operational) return false;
  return districts[edge.from].flood < 3 && districts[edge.to].flood < 3;
}

/**
 * BFS from East Depot (ED) over eligible (operational & non-level-3-flooded) edges.
 * If East Depot itself lacks power or is at flood level 3, returns an empty set.
 */
export function computeReachableDistricts(
  districts: Record<DistrictId, DistrictState>,
  edges: Record<string, EdgeState>,
): Set<DistrictId> {
  const reachable = new Set<DistrictId>();
  if (!isDepotOperational(districts)) {
    return reachable;
  }

  const adj = new Map<DistrictId, DistrictId[]>();
  for (const id of DISTRICT_IDS) {
    adj.set(id, []);
  }

  for (const def of EDGES) {
    const state = edges[def.id];
    if (!state) continue;
    if (!isEdgePassable(def, state, districts)) continue;
    adj.get(def.from)?.push(def.to);
    adj.get(def.to)?.push(def.from);
  }

  const queue: DistrictId[] = [DEPOT_DISTRICT_ID];
  reachable.add(DEPOT_DISTRICT_ID);

  let head = 0;
  while (head < queue.length) {
    const current = queue[head++] as DistrictId;
    const neighbors = adj.get(current) ?? [];
    for (const next of neighbors) {
      if (!reachable.has(next)) {
        reachable.add(next);
        queue.push(next);
      }
    }
  }

  return reachable;
}

/**
 * Returns the shortest safe path of district IDs from East Depot to target, or null if unreachable.
 */
export function findSafePathFromDepot(
  target: DistrictId,
  districts: Record<DistrictId, DistrictState>,
  edges: Record<string, EdgeState>,
): DistrictId[] | null {
  if (!isDepotOperational(districts)) return null;
  if (target === DEPOT_DISTRICT_ID) return [DEPOT_DISTRICT_ID];

  const adj = new Map<DistrictId, DistrictId[]>();
  for (const id of DISTRICT_IDS) adj.set(id, []);
  for (const def of EDGES) {
    const state = edges[def.id];
    if (!state || !isEdgePassable(def, state, districts)) continue;
    adj.get(def.from)?.push(def.to);
    adj.get(def.to)?.push(def.from);
  }

  const visited = new Set<DistrictId>([DEPOT_DISTRICT_ID]);
  const parent = new Map<DistrictId, DistrictId>();
  const queue: DistrictId[] = [DEPOT_DISTRICT_ID];
  let head = 0;

  while (head < queue.length) {
    const curr = queue[head++] as DistrictId;
    for (const next of adj.get(curr) ?? []) {
      if (visited.has(next)) continue;
      visited.add(next);
      parent.set(next, curr);
      if (next === target) {
        const path: DistrictId[] = [target];
        let step: DistrictId | undefined = target;
        while (step && step !== DEPOT_DISTRICT_ID) {
          step = parent.get(step);
          if (step) path.unshift(step);
        }
        return path;
      }
      queue.push(next);
    }
  }

  return null;
}
