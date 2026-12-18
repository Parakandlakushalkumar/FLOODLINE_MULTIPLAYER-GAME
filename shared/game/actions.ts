import {
  ACTION_DEFS,
  DISTRICT_BY_ID,
  DISTRICT_IDS,
  EDGE_BY_ID,
  EDGES,
  FLOOD_MIN,
  ROLE_BY_ID,
  SUPPORT_STEP,
  type ActionType,
  type DistrictId,
  type RoleId,
} from './constants';
import { getUpcomingRiskPreview } from './events';
import { computeReachableDistricts, isDepotOperational } from './graph';
import type {
  DistrictState,
  EdgeState,
  PlannedAction,
  RiskPreview,
  SuggestedAction,
} from './types';

export interface TargetValidationResult {
  valid: boolean;
  reason: string;
}

export function computeActionCost(
  actionType: ActionType,
  role: RoleId,
  discountAvailable: boolean,
): { baseCost: number; finalCost: number; discountApplied: boolean } {
  const baseCost = ACTION_DEFS[actionType].baseCost;
  if (actionType === 'pass') {
    return { baseCost: 0, finalCost: 0, discountApplied: false };
  }
  const eligibleForDiscount = discountAvailable && ROLE_BY_ID[role].discountedActions.includes(actionType);
  if (eligibleForDiscount) {
    return {
      baseCost,
      finalCost: Math.max(1, baseCost - 1),
      discountApplied: true,
    };
  }
  return { baseCost, finalCost: baseCost, discountApplied: false };
}

export function isDistrictId(id: string | null): id is DistrictId {
  return id !== null && (DISTRICT_IDS as readonly string[]).includes(id);
}

export function validateActionTarget(params: {
  action: PlannedAction;
  roundIndex: number;
  seed: number;
  districts: Record<DistrictId, DistrictState>;
  edges: Record<string, EdgeState>;
  revealedPreviews: Partial<Record<DistrictId, RiskPreview>>;
}): TargetValidationResult {
  const { action, roundIndex, seed, districts, edges, revealedPreviews } = params;

  if (action.type === 'pass') {
    return { valid: true, reason: 'Slot left open to conserve shared budget.' };
  }

  if (action.type === 'repair') {
    if (action.targetType === 'edge' && action.targetId && EDGE_BY_ID[action.targetId]) {
      const edge = edges[action.targetId];
      if (!edge) return { valid: false, reason: 'Road does not exist.' };
      if (edge.operational) {
        return { valid: false, reason: `Road ${edge.id} is already operational.` };
      }
      return { valid: true, reason: `Restore damaged road ${edge.id}.` };
    }
    if (action.targetType === 'district' && isDistrictId(action.targetId)) {
      const d = districts[action.targetId];
      if (d.power) {
        return { valid: false, reason: `${DISTRICT_BY_ID[d.id].name} already has power.` };
      }
      return { valid: true, reason: `Restore power in ${DISTRICT_BY_ID[d.id].name}.` };
    }
    return { valid: false, reason: 'Repair requires a damaged road or powerless district.' };
  }

  if (action.targetType !== 'district' || !isDistrictId(action.targetId)) {
    return { valid: false, reason: `${ACTION_DEFS[action.type].label} requires a district target.` };
  }

  const district = districts[action.targetId];
  const def = DISTRICT_BY_ID[district.id];
  const reachable = computeReachableDistricts(districts, edges);
  const depotOk = isDepotOperational(districts);

  switch (action.type) {
    case 'inspect': {
      const preview = getUpcomingRiskPreview(seed, roundIndex, district.id);
      if (!preview) {
        return { valid: false, reason: 'No upcoming round uncertainty remains in the final round.' };
      }
      const existing = revealedPreviews[district.id];
      if (existing && existing.roundIndex === preview.roundIndex) {
        return { valid: false, reason: `${def.name} risk preview is already revealed for this round.` };
      }
      return { valid: true, reason: `Reveal Round ${preview.roundIndex + 1} risk preview for ${def.name}.` };
    }

    case 'drain': {
      if (district.flood <= FLOOD_MIN) {
        return { valid: false, reason: `${def.name} has no standing floodwater to drain.` };
      }
      return { valid: true, reason: `Lower flood in ${def.name} from ${district.flood} to ${district.flood - 1}.` };
    }

    case 'deliver': {
      if (district.supply) {
        return { valid: false, reason: `${def.name} is already supplied.` };
      }
      if (district.flood >= 3) {
        return { valid: false, reason: `${def.name} is at flood level 3; drain it before delivering.` };
      }
      if (!depotOk) {
        return { valid: false, reason: 'East Depot is offline (needs power and flood below 3).' };
      }
      if (!reachable.has(district.id)) {
        return { valid: false, reason: `No safe operational route from East Depot to ${def.name}.` };
      }
      return { valid: true, reason: `Deliver supplies to ${def.name} along a safe route.` };
    }

    case 'support': {
      if (!district.supply) {
        return { valid: false, reason: `${def.name} needs supply before household support.` };
      }
      if (district.flood >= 3) {
        return { valid: false, reason: `${def.name} is at flood level 3; drain it before supporting.` };
      }
      if (!depotOk) {
        return { valid: false, reason: 'East Depot is offline (needs power and flood below 3).' };
      }
      if (!reachable.has(district.id)) {
        return { valid: false, reason: `No safe operational route from East Depot to ${def.name}.` };
      }
      if (district.supported >= def.population) {
        return { valid: false, reason: `All ${def.population} households in ${def.name} are already supported.` };
      }
      return {
        valid: true,
        reason: `Support +${Math.min(SUPPORT_STEP, def.population - district.supported)} households in ${def.name}.`,
      };
    }

    case 'protect': {
      if (district.protected) {
        return { valid: false, reason: `${def.name} already has a flood barrier shield.` };
      }
      return { valid: true, reason: `Shield ${def.name} against one future flood rise.` };
    }
  }
}

/**
 * Generates up to 2 advisory-only contextual suggestions from live eligibility.
 * Never spends resources or modifies state.
 */
export function computeSuggestions(params: {
  roundIndex: number;
  seed: number;
  districts: Record<DistrictId, DistrictState>;
  edges: Record<string, EdgeState>;
  revealedPreviews: Partial<Record<DistrictId, RiskPreview>>;
}): SuggestedAction[] {
  const { roundIndex, seed, districts, edges, revealedPreviews } = params;
  const suggestions: SuggestedAction[] = [];
  const reachable = computeReachableDistricts(districts, edges);

  // 1. Prioritize draining level-3 districts blocking routes.
  for (const id of DISTRICT_IDS) {
    if (districts[id].flood >= 3) {
      suggestions.push({
        type: 'drain',
        targetType: 'district',
        targetId: id,
        reason: `${DISTRICT_BY_ID[id].name} is at flood level 3 and blocks connected roads.`,
        baseCost: ACTION_DEFS.drain.baseCost,
      });
      if (suggestions.length >= 2) return suggestions;
    }
  }

  // 2. Damaged roads cutting off districts.
  for (const edgeDef of EDGES) {
    const edge = edges[edgeDef.id];
    if (edge && !edge.operational) {
      suggestions.push({
        type: 'repair',
        targetType: 'edge',
        targetId: edge.id,
        reason: `Repair road ${edge.id} to restore corridor connectivity.`,
        baseCost: ACTION_DEFS.repair.baseCost,
      });
      if (suggestions.length >= 2) return suggestions;
    }
  }

  // 3. Unsupplied reachable districts.
  for (const id of DISTRICT_IDS) {
    const d = districts[id];
    if (!d.supply && d.flood < 3 && reachable.has(id)) {
      suggestions.push({
        type: 'deliver',
        targetType: 'district',
        targetId: id,
        reason: `${DISTRICT_BY_ID[id].name} lost supply and has a safe route from East Depot.`,
        baseCost: ACTION_DEFS.deliver.baseCost,
      });
      if (suggestions.length >= 2) return suggestions;
    }
  }

  // 4. Flood level 2 districts (drain for +10 score and margin before next surge).
  for (const id of DISTRICT_IDS) {
    if (districts[id].flood === 2) {
      suggestions.push({
        type: 'drain',
        targetType: 'district',
        targetId: id,
        reason: `${DISTRICT_BY_ID[id].name} is at flood level 2 — draining lowers risk and adds resilience.`,
        baseCost: ACTION_DEFS.drain.baseCost,
      });
      if (suggestions.length >= 2) return suggestions;
    }
  }

  // 5. Support highest-population reachable supplied district with headroom.
  const supportCandidate = [...DISTRICT_IDS]
    .filter((id) => {
      const d = districts[id];
      return d.supply && d.flood < 3 && reachable.has(id) && d.supported < DISTRICT_BY_ID[id].population;
    })
    .sort((a, b) => DISTRICT_BY_ID[b].population - DISTRICT_BY_ID[a].population)[0];

  if (supportCandidate) {
    suggestions.push({
      type: 'support',
      targetType: 'district',
      targetId: supportCandidate,
      reason: `Assist households in ${DISTRICT_BY_ID[supportCandidate].name} for steady resilience gain.`,
      baseCost: ACTION_DEFS.support.baseCost,
    });
    if (suggestions.length >= 2) return suggestions;
  }

  // 6. Inspect unrevealed preview in rounds 1-2.
  if (roundIndex < 2) {
    const inspectTarget = DISTRICT_IDS.find((id) => !revealedPreviews[id] && getUpcomingRiskPreview(seed, roundIndex, id));
    if (inspectTarget) {
      suggestions.push({
        type: 'inspect',
        targetType: 'district',
        targetId: inspectTarget,
        reason: `Preview Round ${roundIndex + 2} risk for ${DISTRICT_BY_ID[inspectTarget].name}.`,
        baseCost: ACTION_DEFS.inspect.baseCost,
      });
    }
  }

  return suggestions.slice(0, 2);
}

export function createEmptyDraftSlots(): [PlannedAction, PlannedAction] {
  return [
    { slot: 1, type: 'pass', targetType: 'none', targetId: null },
    { slot: 2, type: 'pass', targetType: 'none', targetId: null },
  ];
}
