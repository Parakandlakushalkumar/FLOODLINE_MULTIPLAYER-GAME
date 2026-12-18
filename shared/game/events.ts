import { DISTRICT_BY_ID, DISTRICT_IDS, EDGE_BY_ID, FLOOD_MAX, FLOOD_MIN, type DistrictId } from './constants';
import { createRng, pickOne } from './rng';
import type { DistrictState, EdgeState, RiskPreview, RoundEventEffect, RoundEventRecord } from './types';

export interface Round1Variant {
  id: string;
  headline: string;
  description: string;
  floodDistricts: [DistrictId, DistrictId];
}

export interface Round2Variant {
  id: string;
  headline: string;
  description: string;
  floodDistrict: DistrictId;
  damagedEdgeId: string;
}

export interface Round3Variant {
  id: string;
  headline: string;
  description: string;
  supplyDistricts: [DistrictId, DistrictId];
}

export const ROUND_1_VARIANTS: readonly Round1Variant[] = [
  {
    id: 'r1_south_swell',
    headline: 'Monsoon Tide Pushes Up the West River',
    description: 'Two low-lying neighborhoods face an immediate water rise as peak tide arrives.',
    floodDistricts: ['RB', 'CH'],
  },
  {
    id: 'r1_canal_spill',
    headline: 'Canal Overflow Along Southern Corridor',
    description: 'Drainage backflow pushes standing water higher in Canal Homes and Transit Junction.',
    floodDistricts: ['CH', 'TJ'],
  },
  {
    id: 'r1_estuary_surge',
    headline: 'Estuary Surge Tests Lowland Embankments',
    description: 'Cross-delta runoff raises flood levels at Riverbank and South Works.',
    floodDistricts: ['RB', 'SW'],
  },
  {
    id: 'r1_southeast_pond',
    headline: 'Heavy Downpour Pools in the Southeast',
    description: 'Runoff collects across Transit Junction and South Works, threatening depot access.',
    floodDistricts: ['TJ', 'SW'],
  },
] as const;

export const ROUND_2_VARIANTS: readonly Round2Variant[] = [
  {
    id: 'r2_clinic_bypass',
    headline: 'Secondary Surge & Central Corridor Washout',
    description: 'Floodwater climbs in North Market while the Central Clinic–East Depot road buckles.',
    floodDistrict: 'NM',
    damagedEdgeId: 'CC-ED',
  },
  {
    id: 'r2_south_bridge',
    headline: 'Junction Surge & Southern Link Damage',
    description: 'Transit Junction takes another rise and the East Depot–South Works road is damaged.',
    floodDistrict: 'TJ',
    damagedEdgeId: 'ED-SW',
  },
  {
    id: 'r2_canal_cut',
    headline: 'Canal Crest & Mid-City Crossing Closure',
    description: 'Central Clinic rises as the North Market–Central Clinic road sustains washout damage.',
    floodDistrict: 'CC',
    damagedEdgeId: 'NM-CC',
  },
  {
    id: 'r2_depot_approach',
    headline: 'High Water & South Works Causeway Damage',
    description: 'South Works rises while the Transit Junction–South Works link goes offline.',
    floodDistrict: 'SW',
    damagedEdgeId: 'TJ-SW',
  },
] as const;

export const ROUND_3_VARIANTS: readonly Round3Variant[] = [
  {
    id: 'r3_west_supply',
    headline: 'Waters Recede, Two Supply Lines Disrupted',
    description: 'Every district drops one flood level, but Riverbank and Central Clinic lose stored supplies.',
    supplyDistricts: ['RB', 'CC'],
  },
  {
    id: 'r3_core_supply',
    headline: 'Receding Surge Leaves Core Shortages',
    description: 'Floodwater recedes citywide, while Canal Homes and North Market require urgent resupply.',
    supplyDistricts: ['CH', 'NM'],
  },
  {
    id: 'r3_clinic_junction',
    headline: 'Final Window: Resupply Clinic and Transit',
    description: 'Every district drains one level naturally, yet Central Clinic and Transit Junction run dry.',
    supplyDistricts: ['CC', 'TJ'],
  },
  {
    id: 'r3_outer_supply',
    headline: 'Post-Surge Drain, Outer Stock Depleted',
    description: 'Water recedes across Neralu, leaving Canal Homes and South Works short on supply.',
    supplyDistricts: ['CH', 'SW'],
  },
] as const;

export function selectRound1Variant(seed: number): Round1Variant {
  return pickOne(ROUND_1_VARIANTS, createRng(seed, 101));
}

export function selectRound2Variant(seed: number): Round2Variant {
  return pickOne(ROUND_2_VARIANTS, createRng(seed, 202));
}

export function selectRound3Variant(seed: number): Round3Variant {
  return pickOne(ROUND_3_VARIANTS, createRng(seed, 303));
}

/**
 * Returns the upcoming round risk preview for a district when Inspect succeeds.
 * In roundIndex 0 (Round 1), previews Round 2; in roundIndex 1 (Round 2), previews Round 3.
 * In roundIndex 2 (Round 3, final round), returns null because no future round exists.
 */
export function getUpcomingRiskPreview(
  seed: number,
  currentRoundIndex: number,
  districtId: DistrictId,
): RiskPreview | null {
  if (currentRoundIndex === 0) {
    const next = selectRound2Variant(seed);
    const floodHit = next.floodDistrict === districtId;
    const edge = EDGE_BY_ID[next.damagedEdgeId];
    const adjEdgeHit = edge && (edge.from === districtId || edge.to === districtId) ? edge.id : null;
    const parts: string[] = [];
    if (floodHit) parts.push('Forecast: +1 flood in Round 2 (consider Protect or Drain early).');
    if (adjEdgeHit) parts.push(`Adjacent road ${adjEdgeHit} faces washout risk in Round 2.`);
    if (parts.length === 0) parts.push('Round 2 outlook: no direct event surge predicted here.');
    return {
      districtId,
      roundIndex: 1,
      expectedFloodDelta: floodHit ? 1 : 0,
      expectedSupplyLoss: false,
      expectedAdjacentEdgeRisk: adjEdgeHit,
      summary: parts.join(' '),
    };
  }

  if (currentRoundIndex === 1) {
    const next = selectRound3Variant(seed);
    const supplyHit = next.supplyDistricts.includes(districtId);
    const summary = supplyHit
      ? 'Forecast: supply disruption in Round 3 (waters recede -1 across all districts).'
      : 'Round 3 outlook: waters recede -1; supply expected to hold.';
    return {
      districtId,
      roundIndex: 2,
      expectedFloodDelta: -1,
      expectedSupplyLoss: supplyHit,
      expectedAdjacentEdgeRisk: null,
      summary,
    };
  }

  return null;
}

export function applyFloodIncrease(
  districts: Record<DistrictId, DistrictState>,
  districtId: DistrictId,
): RoundEventEffect {
  const d = districts[districtId];
  const name = DISTRICT_BY_ID[districtId].name;
  if (d.protected) {
    d.protected = false;
    return {
      kind: 'flood_blocked',
      targetType: 'district',
      targetId: districtId,
      before: `Flood ${d.flood}, shielded`,
      after: `Flood ${d.flood}, shield used`,
      note: `${name} barrier absorbed the +1 flood surge.`,
    };
  }
  const prev = d.flood;
  d.flood = Math.min(FLOOD_MAX, d.flood + 1);
  return {
    kind: 'flood_increase',
    targetType: 'district',
    targetId: districtId,
    before: `Flood ${prev}`,
    after: `Flood ${d.flood}`,
    note:
      d.flood === FLOOD_MAX && prev < FLOOD_MAX
        ? `${name} reached level 3 — connected roads are now impassable.`
        : prev === FLOOD_MAX
          ? `${name} stayed at maximum flood level 3.`
          : `${name} water rose from level ${prev} to ${d.flood}.`,
  };
}

/**
 * Applies the deterministic event for the given roundIndex to cloned district/edge state.
 * Mutates the passed clones and returns the structured RoundEventRecord.
 */
export function applyRoundEvent(
  seed: number,
  roundIndex: number,
  districts: Record<DistrictId, DistrictState>,
  edges: Record<string, EdgeState>,
): RoundEventRecord {
  const effects: RoundEventEffect[] = [];

  if (roundIndex === 0) {
    const v = selectRound1Variant(seed);
    const uniqueTargets = Array.from(new Set(v.floodDistricts));
    for (const id of uniqueTargets) {
      effects.push(applyFloodIncrease(districts, id));
    }
    return {
      roundIndex,
      variantId: v.id,
      headline: v.headline,
      description: v.description,
      effects,
    };
  }

  if (roundIndex === 1) {
    const v = selectRound2Variant(seed);
    effects.push(applyFloodIncrease(districts, v.floodDistrict));

    const edge = edges[v.damagedEdgeId];
    if (edge) {
      const prevOp = edge.operational;
      edge.operational = false;
      effects.push({
        kind: 'edge_damaged',
        targetType: 'edge',
        targetId: edge.id,
        before: prevOp ? 'Operational' : 'Damaged',
        after: 'Damaged',
        note: `Road ${edge.id} (${EDGE_BY_ID[edge.id]?.label ?? edge.id}) suffered surface damage and needs Repair.`,
      });
    }

    return {
      roundIndex,
      variantId: v.id,
      headline: v.headline,
      description: v.description,
      effects,
    };
  }

  // Round 3: recede flood by 1 everywhere, then apply 2 supply disruptions.
  const v = selectRound3Variant(seed);
  for (const id of DISTRICT_IDS) {
    const d = districts[id];
    const prev = d.flood;
    d.flood = Math.max(FLOOD_MIN, d.flood - 1);
    if (prev !== d.flood) {
      effects.push({
        kind: 'flood_recede',
        targetType: 'district',
        targetId: id,
        before: `Flood ${prev}`,
        after: `Flood ${d.flood}`,
        note: `${DISTRICT_BY_ID[id].name} receded from level ${prev} to ${d.flood}.`,
      });
    }
  }

  const uniqueSupplyTargets = Array.from(new Set(v.supplyDistricts));
  for (const id of uniqueSupplyTargets) {
    const d = districts[id];
    const prevSupply = d.supply;
    d.supply = false;
    effects.push({
      kind: 'supply_disrupted',
      targetType: 'district',
      targetId: id,
      before: prevSupply ? 'Supplied' : 'No supply',
      after: 'No supply',
      note: `${DISTRICT_BY_ID[id].name} lost supply reserves and needs Deliver from a safe route.`,
    });
  }

  return {
    roundIndex,
    variantId: v.id,
    headline: v.headline,
    description: v.description,
    effects,
  };
}
