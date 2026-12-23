import React from 'react';
import type { WorldSnapshot } from '@v2shared/types';
import { ROLE_META } from '@v2shared/constants';

export interface WebGLSupportInfo {
  supported: boolean;
  renderer: string;
  software: boolean;
  reason?: string;
}

export function detectWebGLSupport(): WebGLSupportInfo {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { supported: false, renderer: 'none', software: false, reason: 'No browser canvas environment.' };
  }
  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false }) as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl', { failIfMajorPerformanceCaveat: false }) as WebGLRenderingContext | null) ||
      (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);

    if (!gl) {
      return {
        supported: false,
        renderer: 'unavailable',
        software: false,
        reason: 'This browser or device could not create a WebGL rendering context (hardware acceleration may be disabled or blocked).',
      };
    }

    let renderer = 'WebGL';
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      const r = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
      if (typeof r === 'string' && r.trim()) renderer = r;
    }
    const software = /swiftshader|llvmpipe|software|mesa offscreen/i.test(renderer);

    // Release probe context promptly so browser stays well under active context limits
    const lose = gl.getExtension('WEBGL_lose_context');
    lose?.loseContext();

    return { supported: true, renderer, software };
  } catch (err) {
    return {
      supported: false,
      renderer: 'error',
      software: false,
      reason: err instanceof Error ? err.message : 'WebGL initialization failed.',
    };
  }
}

export function SchematicFallback2D({
  snapshot,
  selfId,
  title,
  reason,
  onRetry,
}: {
  snapshot: WorldSnapshot;
  selfId: string;
  title: string;
  reason?: string;
  onRetry: () => void;
}) {
  return (
    <div className="v2-fallback-wrap" role="region" aria-label="2D Schematic Fallback View">
      <div className="v2-fallback-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: '0.72rem', letterSpacing: '0.14em', color: '#fbbf24', fontWeight: 700 }}>
              2D TACTICAL FALLBACK · LIVE 20Hz MULTIPLAYER ACTIVE
            </div>
            <h2 style={{ margin: '4px 0', fontSize: '1.15rem' }}>{title}</h2>
            {reason && <p style={{ margin: 0, fontSize: '0.82rem', color: '#cbd5e1' }}>{reason}</p>}
          </div>
          <button type="button" className="v2-btn v2-btn-primary" onClick={onRetry}>
            Retry 3D View
          </button>
        </div>

        <svg viewBox="-70 -66 140 132" className="v2-fallback-map">
          <rect x="-70" y="-66" width="140" height="132" fill="#0b1a29" />
          <rect x="-56" y="-64" width="34" height="128" fill="#0e5f78" />
          <rect x="-24" y="22" width="32" height="12" fill="#0e5f78" />
          <rect x="-56" y="-31" width="34" height="10" fill="#64748b" />
          {snapshot.floodRoadLevel > 0.15 && (
            <rect x="-19" y="-12" width="29" height="26" fill="rgba(56,189,248,0.45)" />
          )}
          {/* Key landmarks */}
          <circle cx={11.5} cy={-5.5} r="2.6" fill="#fbbf24" />
          <text x={15} y={-4.5} fill="#fde68a" fontSize="3.4">Pump</text>
          <circle cx={13.5} cy={18} r="2.4" fill={snapshot.breakerRepaired ? '#34d399' : '#fb7185'} />
          <text x={17} y={19} fill="#f1f5f9" fontSize="3.4">Breaker</text>
          <circle cx={24} cy={22} r="3" fill="#0d9488" />
          <text x={28} y={23} fill="#99f6e4" fontSize="3.4">Shelter</text>
          {/* Vehicles */}
          <rect x={snapshot.vehicles.boat.x - 2} y={snapshot.vehicles.boat.z - 2.8} width="4" height="5.6" fill="#f97316" rx="1" />
          <rect x={snapshot.vehicles.truck.x - 2.2} y={snapshot.vehicles.truck.z - 3} width="4.4" height="6" fill="#14b8a6" rx="1" />
          {/* Players */}
          {snapshot.players.map((p) => (
            <g key={p.id}>
              <circle cx={p.x} cy={p.z} r={p.id === selfId ? 2.6 : 2.1} fill={p.id === selfId ? '#ffffff' : ROLE_META[p.role].color} />
              <text x={p.x + 3.2} y={p.z + 1} fill="#e2e8f0" fontSize="3.1">{p.nickname}</text>
            </g>
          ))}
        </svg>
        <div style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
          You can continue playing with WASD / E / F while using the 2D schematic view, or enable browser hardware acceleration and click <strong>Retry 3D View</strong>.
        </div>
      </div>
    </div>
  );
}

interface BoundaryProps {
  children: React.ReactNode;
  fallback: (errorMsg: string, retry: () => void) => React.ReactNode;
}

interface BoundaryState {
  hasError: boolean;
  errorMsg: string;
}

export class SceneErrorBoundary extends React.Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { hasError: false, errorMsg: '' };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return {
      hasError: true,
      errorMsg: error?.message || 'Unexpected WebGL rendering error.',
    };
  }

  componentDidCatch(error: Error): void {
    console.warn('[FLOODLINE V2] 3D scene fallback activated:', error.message);
  }

  retry = () => {
    this.setState({ hasError: false, errorMsg: '' });
  };

  render() {
    if (this.state.hasError) {
      return this.props.fallback(this.state.errorMsg, this.retry);
    }
    return this.props.children;
  }
}
