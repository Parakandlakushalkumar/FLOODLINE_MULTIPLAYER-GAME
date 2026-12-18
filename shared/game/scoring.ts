import {
  DISTRICT_BY_ID,
  DISTRICT_IDS,
  RATING_BANDS,
  SCORE_WEIGHTS,
  TOTAL_POPULATION,
  type DistrictId,
} from './constants';
import { computeReachableDistricts } from './graph';
import type { DistrictScoreBreakdown, DistrictState, EdgeState, FinalRating } from './types';

export function computeDistrictScore(
  district: DistrictState,
  reachable: boolean,
): DistrictScoreBreakdown {
  const def = DISTRICT_BY_ID[district.id];
  const floodScore =
    district.flood <= 1
      ? SCORE_WEIGHTS.floodLow
      : district.flood === 2
        ? SCORE_WEIGHTS.floodMid
        : SCORE_WEIGHTS.floodHigh;
  const powerScore = district.power ? SCORE_WEIGHTS.power : 0;
  const supplyScore = district.supply ? SCORE_WEIGHTS.supply : 0;
  const reachableScore = reachable ? SCORE_WEIGHTS.reachable : 0;
  const supportScore = Math.floor((SCORE_WEIGHTS.supportMax * district.supported) / def.population);
  const total = Math.max(0, Math.min(100, floodScore + powerScore + supplyScore + reachableScore + supportScore));

  return {
    districtId: district.id,
    floodScore,
    powerScore,
    supplyScore,
    reachableScore,
    supportScore,
    total,
    reachable,
  };
}

export function computeAllDistrictScores(
  districts: Record<DistrictId, DistrictState>,
  edges: Record<string, EdgeState>,
): {
  breakdowns: Record<DistrictId, DistrictScoreBreakdown>;
  reachableSet: Set<DistrictId>;
  teamScore: number;
  sumScores: number;
} {
  const reachableSet = computeReachableDistricts(districts, edges);
  const breakdowns = {} as Record<DistrictId, DistrictScoreBreakdown>;
  let weightedSum = 0;
  let sumScores = 0;

  for (const id of DISTRICT_IDS) {
    const breakdown = computeDistrictScore(districts[id], reachableSet.has(id));
    breakdowns[id] = breakdown;
    weightedSum += breakdown.total * DISTRICT_BY_ID[id].population;
    sumScores += breakdown.total;
  }

  const teamScore = Math.round(weightedSum / TOTAL_POPULATION);
  return { breakdowns, reachableSet, teamScore, sumScores };
}

export function getFinalRating(teamScore: number): FinalRating {
  for (const band of RATING_BANDS) {
    if (teamScore >= band.min) {
      return { id: band.id, label: band.label, tone: band.tone };
    }
  }
  return { id: 'critical', label: 'Critical Recovery', tone: 'alert' };
}
