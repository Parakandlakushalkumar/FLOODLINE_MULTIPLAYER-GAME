import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { RotateCcw, Map as MapIcon, Box } from 'lucide-react';
import { DISTRICTS, EDGES } from '@shared/game/constants';
import { getEdgeStatusKind } from '@shared/game/graph';
import type { ClientSnapshot } from '@shared/game/types';
import type { GraphicsTier, MapMode } from '@/lib/storage';
import { SchematicMap, type SelectedTarget } from './SchematicMap';

const LazyCityScene3D = lazy(() => import('./CityScene3D'));

function detectWebGLSupport(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(window.WebGLRenderingContext && (canvas.getContext('webgl2') || canvas.getContext('webgl')));
  } catch {
    return false;
  }
}

class SceneErrorBoundary extends Component<
  { fallback: ReactNode; onError: () => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    if (this.state.failed) return this.props.fallback;
    return this.props.children;
  }
}

interface GameMapProps {
  snapshot: ClientSnapshot;
  selectedTarget: SelectedTarget;
  onSelectTarget: (target: SelectedTarget) => void;
  mapMode: MapMode;
  onChangeMapMode: (mode: MapMode) => void;
  graphicsTier: GraphicsTier;
  reducedMotion: boolean;
  onNotify?: (msg: string) => void;
}

export function GameMap({
  snapshot,
  selectedTarget,
  onSelectTarget,
  mapMode,
  onChangeMapMode,
  graphicsTier,
  reducedMotion,
  onNotify,
}: GameMapProps) {
  const [webglAvailable, setWebglAvailable] = useState(true);
  const [resetCounter, setResetCounter] = useState(0);

  useEffect(() => {
    setWebglAvailable(detectWebGLSupport());
  }, []);

  const show3D = mapMode === '3d' && webglAvailable;
  const reachable = new Set(snapshot.reachableDistricts);

  const handleFallback = (reason: string, disable3D = false) => {
    if (disable3D) setWebglAvailable(false);
    onChangeMapMode('schematic');
    onNotify?.(reason);
  };

  return (
    <div className="map-stage">
      {/* Floating map controls */}
      <div className="map-toolbar">
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn btn-sm ${show3D ? 'btn-primary' : ''}`}
            disabled={!webglAvailable}
            onClick={() => onChangeMapMode('3d')}
            aria-pressed={show3D}
          >
            <Box size={14} aria-hidden="true" />
            3D City
          </button>
          <button
            type="button"
            className={`btn btn-sm ${!show3D ? 'btn-primary' : ''}`}
            onClick={() => onChangeMapMode('schematic')}
            aria-pressed={!show3D}
          >
            <MapIcon size={14} aria-hidden="true" />
            2D Schematic
          </button>
          {show3D && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setResetCounter((c) => c + 1)}
              aria-label="Reset camera view"
            >
              <RotateCcw size={14} aria-hidden="true" />
              Reset View
            </button>
          )}
        </div>
        <span className={`chip ${snapshot.depotOperational ? 'chip-good' : 'chip-alert'}`}>
          {snapshot.depotOperational ? `East Depot Open (${snapshot.reachableDistricts.length}/8)` : 'East Depot Offline'}
        </span>
      </div>

      {/* Main map canvas or schematic */}
      {show3D ? (
        <SceneErrorBoundary
          onError={() => handleFallback('Switched to 2D schematic map because 3D rendering encountered an error.')}
          fallback={
            <SchematicMap snapshot={snapshot} selectedTarget={selectedTarget} onSelectTarget={onSelectTarget} />
          }
        >
          <Suspense
            fallback={
              <div style={{ padding: '120px 20px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                Loading Neralu 3D delta city…
              </div>
            }
          >
            <LazyCityScene3D
              snapshot={snapshot}
              selectedTarget={selectedTarget}
              onSelectTarget={onSelectTarget}
              quality={graphicsTier}
              reducedMotion={reducedMotion}
              resetCounter={resetCounter}
              onContextLost={() => handleFallback('WebGL context lost — switched to 2D schematic map safely.', true)}
              onLowPerformance={
                graphicsTier === 'auto'
                  ? () => handleFallback('Switched to 2D schematic map for smoother frame rate on this device.', false)
                  : undefined
              }
            />
          </Suspense>
        </SceneErrorBoundary>
      ) : (
        <SchematicMap snapshot={snapshot} selectedTarget={selectedTarget} onSelectTarget={onSelectTarget} />
      )}

      {/* Legend */}
      <div className="map-legend" aria-label="Map legend">
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: '#1e6073' }} /> F0 Dry
        </span>
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: '#0ea5b7' }} /> F1 Shallow
        </span>
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: '#d97706' }} /> F2 Moderate
        </span>
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: '#dc2626' }} /> F3 Impassable
        </span>
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: '#f59e0b', borderRadius: 99 }} /> Damaged road (Repair)
        </span>
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: '#38bdf8', borderRadius: 99 }} /> Shielded
        </span>
      </div>

      {/* Synchronized accessible DOM district list — identical control in both 3D & 2D */}
      <div style={{ padding: '12px 14px 14px', borderTop: '1px solid var(--border-subtle)', background: 'rgba(7, 15, 27, 0.72)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <strong style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
            District Directory (Keyboard &amp; Screen-Reader Accessible)
          </strong>
          {selectedTarget && (
            <span className="chip chip-info">
              Selected: {selectedTarget.kind === 'district' ? selectedTarget.id : `Road ${selectedTarget.id}`}
            </span>
          )}
        </div>
        <div className="district-list" role="list" aria-label="All 8 districts of Neralu">
          {DISTRICTS.map((def) => {
            const ds = snapshot.districtStates[def.id];
            const score = snapshot.districtScores[def.id];
            const isSel = selectedTarget?.kind === 'district' && selectedTarget.id === def.id;
            const isReach = reachable.has(def.id);
            return (
              <div key={def.id} role="listitem" style={{ display: 'flex' }}>
                <button
                  type="button"
                  className="district-row"
                  style={{ width: '100%' }}
                  aria-pressed={isSel}
                  onClick={() => onSelectTarget({ kind: 'district', id: def.id })}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                    <strong style={{ fontSize: '0.86rem' }}>
                      {def.id} · {def.name}
                    </strong>
                    <span className="tabular" style={{ fontSize: '0.8rem', color: 'var(--accent-cyan)', fontWeight: 700 }}>
                      {score.total}
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, fontSize: '0.73rem' }}>
                    <span className={`chip ${ds.flood >= 3 ? 'chip-alert' : ds.flood === 2 ? 'chip-warn' : 'chip-info'}`}>
                      F{ds.flood}
                    </span>
                    {!ds.power && <span className="chip chip-alert">No power</span>}
                    {!ds.supply && <span className="chip chip-alert">No supply</span>}
                    {!isReach && <span className="chip chip-warn">Cut off</span>}
                    {ds.protected && <span className="chip chip-info">Shield</span>}
                    <span style={{ color: 'var(--text-muted)', alignSelf: 'center' }} className="tabular">
                      {ds.supported}/{def.population}
                    </span>
                  </div>
                </button>
              </div>
            );
          })}
        </div>

        {/* Highlight damaged or flooded roads as explicit keyboard buttons */}
        {EDGES.some((e) => getEdgeStatusKind(e, snapshot.edgeStates[e.id] ?? { id: e.id, operational: true }, snapshot.districtStates) !== 'open') && (
          <div style={{ marginTop: 10, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>Disrupted roads:</span>
            {EDGES.map((edge) => {
              const st = getEdgeStatusKind(edge, snapshot.edgeStates[edge.id] ?? { id: edge.id, operational: true }, snapshot.districtStates);
              if (st === 'open') return null;
              const isSel = selectedTarget?.kind === 'edge' && selectedTarget.id === edge.id;
              return (
                <button
                  key={edge.id}
                  type="button"
                  className={`btn btn-sm ${isSel ? 'btn-primary' : st === 'damaged' ? 'btn-amber' : 'btn-danger'}`}
                  aria-pressed={isSel}
                  onClick={() => onSelectTarget({ kind: 'edge', id: edge.id })}
                >
                  Road {edge.id} ({st.replace(/_/g, ' ')})
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
