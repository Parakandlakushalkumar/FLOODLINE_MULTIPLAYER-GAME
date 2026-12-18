import {
  DISTRICTS,
  EDGES,
  PING_LABELS,
  type DistrictId,
} from '@shared/game/constants';
import { getEdgeStatusKind } from '@shared/game/graph';
import type { ClientSnapshot } from '@shared/game/types';

export type SelectedTarget =
  | { kind: 'district'; id: DistrictId }
  | { kind: 'edge'; id: string }
  | null;

export interface MapSharedProps {
  snapshot: ClientSnapshot;
  selectedTarget: SelectedTarget;
  onSelectTarget: (target: SelectedTarget) => void;
  highlightedDistricts?: Set<DistrictId>;
  highlightedEdges?: Set<string>;
}

const NODE_POS: Record<DistrictId, { x: number; y: number }> = {
  HG: { x: 155, y: 120 },
  NM: { x: 350, y: 120 },
  CC: { x: 545, y: 120 },
  ED: { x: 740, y: 120 },
  RB: { x: 155, y: 295 },
  CH: { x: 350, y: 295 },
  TJ: { x: 545, y: 295 },
  SW: { x: 740, y: 295 },
};

const NODE_W = 142;
const NODE_H = 104;

function floodMeta(level: number): { fill: string; stroke: string; label: string; pattern: string } {
  switch (level) {
    case 0:
      return { fill: '#102838', stroke: '#38bdf8', label: 'Dry', pattern: 'none' };
    case 1:
      return { fill: '#0e3a4c', stroke: '#22d3ee', label: 'L1', pattern: 'url(#flood-pat-1)' };
    case 2:
      return { fill: '#45260b', stroke: '#f59e0b', label: 'L2', pattern: 'url(#flood-pat-2)' };
    default:
      return { fill: '#4c1124', stroke: '#fb7185', label: 'L3!', pattern: 'url(#flood-pat-3)' };
  }
}

export function SchematicMap({
  snapshot,
  selectedTarget,
  onSelectTarget,
  highlightedDistricts,
  highlightedEdges,
}: MapSharedProps) {
  const reachableSet = new Set(snapshot.reachableDistricts);

  return (
    <div className="schematic-wrap">
      <svg
        className="schematic-svg"
        viewBox="0 0 880 410"
        role="group"
        aria-label="Neralu tactical flood map (2D schematic)"
      >
        <defs>
          <linearGradient id="river-grad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#082f49" />
            <stop offset="65%" stopColor="#0e4f68" />
            <stop offset="100%" stopColor="#167085" />
          </linearGradient>
          <pattern id="flood-pat-1" width="12" height="12" patternUnits="userSpaceOnUse">
            <path d="M0 6 Q3 3 6 6 T12 6" fill="none" stroke="rgba(56,189,248,0.22)" strokeWidth="1.2" />
          </pattern>
          <pattern id="flood-pat-2" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="10" stroke="rgba(251,191,36,0.24)" strokeWidth="2.2" />
          </pattern>
          <pattern id="flood-pat-3" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
            <line x1="0" y1="0" x2="0" y2="10" stroke="rgba(251,113,133,0.34)" strokeWidth="3" />
          </pattern>
        </defs>

        {/* Ground backdrop */}
        <rect x="0" y="0" width="880" height="410" rx="14" fill="#081523" />

        {/* West river channel */}
        <path
          d="M 0 0 L 72 0 C 90 110, 58 210, 86 300 C 102 350, 74 385, 68 410 L 0 410 Z"
          fill="url(#river-grad)"
        />
        <text
          x="32"
          y="212"
          transform="rotate(-90 32 212)"
          textAnchor="middle"
          fill="rgba(186,230,253,0.55)"
          fontSize="12"
          fontWeight="700"
          letterSpacing="3"
        >
          WEST RIVER
        </text>

        {/* Subtle drainage canal running across bottom edge */}
        <path d="M 76 378 Q 340 368 860 384 L 860 398 Q 340 382 76 392 Z" fill="rgba(14,116,144,0.28)" />

        {/* Grid labels */}
        <text x="84" y="28" fill="rgba(148,197,232,0.5)" fontSize="11" fontWeight="600" letterSpacing="1.6">
          NORTH UPLANDS &amp; CIVIC CORE
        </text>
        <text x="84" y="401" fill="rgba(148,197,232,0.5)" fontSize="11" fontWeight="600" letterSpacing="1.6">
          LOW-LYING CANAL &amp; DELTA CORRIDOR
        </text>

        {/* Orthogonal edges (roads) */}
        {EDGES.map((edge) => {
          const from = NODE_POS[edge.from];
          const to = NODE_POS[edge.to];
          const edgeState = snapshot.edgeStates[edge.id] ?? { id: edge.id, operational: true };
          const status = getEdgeStatusKind(edge, edgeState, snapshot.districtStates);
          const isSelected = selectedTarget?.kind === 'edge' && selectedTarget.id === edge.id;
          const isHi = highlightedEdges?.has(edge.id) ?? false;

          const stroke =
            status === 'open'
              ? '#38bdf8'
              : status === 'damaged'
                ? '#f59e0b'
                : status === 'flooded'
                  ? '#fb7185'
                  : '#f43f5e';
          const dash = status === 'damaged' ? '8 6' : status === 'flooded' ? '4 5' : status === 'damaged_and_flooded' ? '3 4' : undefined;
          const mx = (from.x + to.x) / 2;
          const my = (from.y + to.y) / 2;
          const activePing = snapshot.pings.find((p) => p.targetType === 'edge' && p.targetId === edge.id);

          return (
            <g
              key={edge.id}
              role="button"
              tabIndex={0}
              className="schematic-node-btn"
              aria-label={`Road ${edge.id}: ${edge.label}. Status: ${status.replace(/_/g, ' ')}.`}
              aria-pressed={isSelected}
              onClick={() => onSelectTarget({ kind: 'edge', id: edge.id })}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectTarget({ kind: 'edge', id: edge.id });
                }
              }}
            >
              {/* Wide accessible hit target */}
              <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke="transparent" strokeWidth={28} />
              {(isSelected || isHi) && (
                <line
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                  stroke={isSelected ? '#e0f2fe' : '#2dd4bf'}
                  strokeWidth={14}
                  strokeOpacity={0.35}
                  strokeLinecap="round"
                />
              )}
              <line
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
                stroke={stroke}
                strokeWidth={status === 'open' ? 6 : 6}
                strokeDasharray={dash}
                strokeLinecap="round"
                strokeOpacity={status === 'open' ? 0.8 : 0.95}
              />
              {/* Status badge on midpoint */}
              <rect
                x={mx - (status === 'open' ? 20 : 28)}
                y={my - 11}
                width={status === 'open' ? 40 : 56}
                height={22}
                rx={6}
                fill="#0b1726"
                stroke={isSelected ? '#f8fafc' : stroke}
                strokeWidth={isSelected ? 2 : 1.2}
              />
              <text
                x={mx}
                y={my + 4}
                textAnchor="middle"
                fill={status === 'open' ? '#cbd5e1' : stroke}
                fontSize="9.5"
                fontWeight="700"
              >
                {status === 'open'
                  ? edge.id
                  : status === 'damaged'
                    ? 'DMG'
                    : status === 'flooded'
                      ? 'FLOOD'
                      : 'BLK'}
              </text>
              {activePing && (
                <text x={mx} y={my - 16} textAnchor="middle" fill="#fde68a" fontSize="10" fontWeight="700">
                  {activePing.nickname}: {PING_LABELS[activePing.type]}
                </text>
              )}
            </g>
          );
        })}

        {/* Districts */}
        {DISTRICTS.map((def) => {
          const pos = NODE_POS[def.id];
          const ds = snapshot.districtStates[def.id];
          const score = snapshot.districtScores[def.id];
          const fm = floodMeta(ds.flood);
          const reachable = reachableSet.has(def.id);
          const isSelected = selectedTarget?.kind === 'district' && selectedTarget.id === def.id;
          const isHi = highlightedDistricts?.has(def.id) ?? false;
          const preview = snapshot.revealedPreviews[def.id];
          const activePing = snapshot.pings.find((p) => p.targetType === 'district' && p.targetId === def.id);
          const x = pos.x - NODE_W / 2;
          const y = pos.y - NODE_H / 2;

          return (
            <g
              key={def.id}
              role="button"
              tabIndex={0}
              className="schematic-node-btn"
              aria-label={`${def.name} (${def.id}). Flood level ${ds.flood} of 3. Power ${ds.power ? 'on' : 'off'}. Supply ${ds.supply ? 'ok' : 'missing'}. Route ${reachable ? 'open from East Depot' : 'blocked'}. Supported ${ds.supported} of ${def.population}. Score ${score.total}.`}
              aria-pressed={isSelected}
              onClick={() => onSelectTarget({ kind: 'district', id: def.id })}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectTarget({ kind: 'district', id: def.id });
                }
              }}
            >
              {/* Selection halo */}
              {(isSelected || isHi) && (
                <rect
                  x={x - 5}
                  y={y - 5}
                  width={NODE_W + 10}
                  height={NODE_H + 10}
                  rx={16}
                  fill="none"
                  stroke={isSelected ? '#7dd3fc' : '#2dd4bf'}
                  strokeWidth={3}
                  strokeDasharray={isSelected ? undefined : '6 4'}
                />
              )}
              <rect
                x={x}
                y={y}
                width={NODE_W}
                height={NODE_H}
                rx={12}
                fill={fm.fill}
                stroke={isSelected ? '#ffffff' : fm.stroke}
                strokeWidth={isSelected ? 2.5 : 1.7}
              />
              {fm.pattern !== 'none' && (
                <rect x={x + 1} y={y + 1} width={NODE_W - 2} height={NODE_H - 2} rx={11} fill={fm.pattern} />
              )}

              {/* District header */}
              <text x={x + 10} y={y + 20} fill="#f8fafc" fontSize="12" fontWeight="800">
                {def.id}
              </text>
              <text x={x + NODE_W - 10} y={y + 20} textAnchor="end" fill="#e2e8f0" fontSize="11.5" fontWeight="700">
                {score.total} pts
              </text>
              <text x={x + 10} y={y + 38} fill="#cbd5e1" fontSize="11.5" fontWeight="600">
                {def.name}
              </text>

              {/* Status badges row */}
              <rect x={x + 10} y={y + 49} width={40} height={19} rx={5} fill="rgba(7,15,27,0.75)" stroke={fm.stroke} strokeWidth="0.9" />
              <text x={x + 30} y={y + 62} textAnchor="middle" fill="#f8fafc" fontSize="9.5" fontWeight="700">
                F{ds.flood}
              </text>

              <rect
                x={x + 54}
                y={y + 49}
                width={38}
                height={19}
                rx={5}
                fill="rgba(7,15,27,0.75)"
                stroke={ds.power ? '#fde047' : '#fb7185'}
                strokeWidth="0.9"
              />
              <text x={x + 73} y={y + 62} textAnchor="middle" fill={ds.power ? '#fef08a' : '#fda4af'} fontSize="9.2" fontWeight="700">
                {ds.power ? 'PWR' : 'NO-P'}
              </text>

              <rect
                x={x + 96}
                y={y + 49}
                width={36}
                height={19}
                rx={5}
                fill="rgba(7,15,27,0.75)"
                stroke={ds.supply ? '#34d399' : '#fb7185'}
                strokeWidth="0.9"
              />
              <text x={x + 114} y={y + 62} textAnchor="middle" fill={ds.supply ? '#a7f3d0' : '#fda4af'} fontSize="9.2" fontWeight="700">
                {ds.supply ? 'SUP' : 'LOW'}
              </text>

              {/* Bottom row: support + route + shield */}
              <text x={x + 10} y={y + 88} fill="#b4c6d9" fontSize="10" fontWeight="600">
                {ds.supported}/{def.population} hh
              </text>
              <text
                x={x + NODE_W - 10}
                y={y + 88}
                textAnchor="end"
                fill={reachable ? '#6ee7b7' : '#fda4af'}
                fontSize="9.6"
                fontWeight="700"
              >
                {reachable ? 'ROUTE OK' : 'CUT OFF'}
              </text>

              {ds.protected && (
                <g>
                  <rect x={x + NODE_W - 60} y={y - 12} width={54} height={18} rx={9} fill="#0e7490" stroke="#7dd3fc" strokeWidth="1.2" />
                  <text x={x + NODE_W - 33} y={y} textAnchor="middle" fill="#f0f9ff" fontSize="8.8" fontWeight="800">
                    SHIELD
                  </text>
                </g>
              )}

              {def.id === 'ED' && (
                <g>
                  <rect x={x + 6} y={y - 12} width={48} height={18} rx={9} fill="#065f46" stroke="#34d399" strokeWidth="1.2" />
                  <text x={x + 30} y={y} textAnchor="middle" fill="#ecfdf5" fontSize="8.8" fontWeight="800">
                    DEPOT
                  </text>
                </g>
              )}

              {preview && (
                <g>
                  <rect
                    x={x + 6}
                    y={y + NODE_H - 6}
                    width={NODE_W - 12}
                    height={16}
                    rx={6}
                    fill={preview.expectedFloodDelta > 0 || preview.expectedSupplyLoss ? '#78350f' : '#0c4a6e'}
                    stroke={preview.expectedFloodDelta > 0 || preview.expectedSupplyLoss ? '#fbbf24' : '#38bdf8'}
                    strokeWidth="1"
                  />
                  <text x={x + NODE_W / 2} y={y + NODE_H + 5} textAnchor="middle" fill="#fef3c7" fontSize="8.4" fontWeight="700">
                    {preview.expectedFloodDelta > 0
                      ? 'R2: +1 FLOOD RISK'
                      : preview.expectedSupplyLoss
                        ? 'R3: SUPPLY RISK'
                        : preview.expectedAdjacentEdgeRisk
                          ? `R2: ROAD ${preview.expectedAdjacentEdgeRisk}`
                          : 'PREVIEW: STABLE'}
                  </text>
                </g>
              )}

              {activePing && (
                <g className="ping-pulse">
                  <rect x={x + 10} y={y - 29} width={NODE_W - 20} height={18} rx={9} fill="#f59e0b" />
                  <text x={x + NODE_W / 2} y={y - 17} textAnchor="middle" fill="#0b1523" fontSize="9.2" fontWeight="800">
                    {activePing.nickname}: {PING_LABELS[activePing.type]}
                  </text>
                </g>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
