import { useEffect, useMemo, useRef, useState } from 'react';
import { ANCHORS, INTERACT_RADIUS, ROLE_META, VEHICLE_ENTER_RADIUS, type RoleId } from '@v2shared/constants';
import { dist2D } from '@v2shared/simulation';
import type { WorldSnapshot } from '@v2shared/types';
import { GameWsClient } from './net/wsClient';
import { GameScene, type PerfStats } from './world/GameScene';
import { SoundEngine } from './audio/soundEngine';
import {
  SceneErrorBoundary,
  SchematicFallback2D,
  detectWebGLSupport,
} from './components/SceneErrorBoundary';
import { clearGlbErrorCache, subscribeGlbErrors } from './world/useGlb';

const SESSION_KEY = 'floodline.v2.session';

function saveV2Session(data: { roomCode: string; token: string } | null): void {
  try {
    if (!data) localStorage.removeItem(SESSION_KEY);
    else localStorage.setItem(SESSION_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage errors
  }
}

export function App() {
  const [status, setStatus] = useState<'idle' | 'connecting' | 'connected' | 'disconnected'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [nickname, setNickname] = useState('Asha');
  const [role, setRole] = useState<RoleId>('engineer');
  const [roomInput, setRoomInput] = useState('');
  const [mode, setMode] = useState<'create' | 'join'>('create');

  const [selfId, setSelfId] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<WorldSnapshot | null>(null);

  const [quality, setQuality] = useState<'low' | 'balanced' | 'high'>('balanced');
  const [rainEnabled, setRainEnabled] = useState(true);
  const [cameraMode, setCameraMode] = useState<'chase' | 'overhead'>('chase');
  const [assetStatus, setAssetStatus] = useState('');
  const [failedAssets, setFailedAssets] = useState<string[]>([]);
  const [retryKey, setRetryKey] = useState(0);
  const [webglSupport, setWebglSupport] = useState(() => detectWebGLSupport());
  const [contextLost, setContextLost] = useState(false);
  const [muted, setMuted] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [perfStats, setPerfStats] = useState<PerfStats | null>(null);
  const [showTutorial, setShowTutorial] = useState(true);

  // Camera refs updated smoothly without triggering React re-renders
  const camYawRef = useRef(Math.PI / 2); // looking west from East Depot
  const camPitchRef = useRef(0.28);
  const camDistRef = useRef(5.4);
  const draggingRef = useRef(false);
  const lastPtrRef = useRef({ x: 0, y: 0 });
  const soundRef = useRef<SoundEngine | null>(null);
  const prevScoreRef = useRef(0);
  const prevVehicleRef = useRef<'boat' | 'truck' | null>(null);

  // Input state refs sent to authoritative 20Hz server
  const keysRef = useRef<Set<string>>(new Set());
  const touchMoveRef = useRef({ x: 0, y: 0 });
  const touchInteractRef = useRef(false);
  const wsRef = useRef<GameWsClient | null>(null);

  useEffect(() => {
    const client = new GameWsClient({
      onWelcome: (info) => {
        setSelfId(info.selfId);
        saveV2Session({ roomCode: info.roomCode, token: info.token });
        setError(null);
      },
      onSnapshot: (snap) => setSnapshot(snap),
      onError: (msg) => setError(msg),
      onStatus: (st) => setStatus(st),
    });
    wsRef.current = client;
    const sfx = new SoundEngine();
    soundRef.current = sfx;
    const unsubErr = subscribeGlbErrors(setFailedAssets);
    return () => {
      unsubErr();
      sfx.dispose();
      client.close();
    };
  }, []);

  useEffect(() => {
    soundRef.current?.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    if (!snapshot || !selfId) return;
    const me = snapshot.players.find((p) => p.id === selfId);
    const v = me?.vehicleId ? snapshot.vehicles[me.vehicleId] : null;
    soundRef.current?.update({
      rainEnabled: snapshot.phase === 'playing' && rainEnabled,
      vehicleId: v?.id ?? null,
      vehicleSpeed: v?.speed ?? 0,
    });
    if (snapshot.teamScore > prevScoreRef.current) {
      soundRef.current?.playChime('success');
      prevScoreRef.current = snapshot.teamScore;
    }
    if ((me?.vehicleId ?? null) !== prevVehicleRef.current) {
      soundRef.current?.playChime('vehicle');
      prevVehicleRef.current = me?.vehicleId ?? null;
    }
  }, [snapshot, selfId, rainEnabled]);

  // Keyboard & mouse listeners during gameplay
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      const k = e.key.toLowerCase();
      keysRef.current.add(k);
      if (k === 'f' && !e.repeat) {
        wsRef.current?.send({ type: 'vehicleToggle' });
      } else if (k === 'q' && !e.repeat) {
        wsRef.current?.send({ type: 'dropCrate' });
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // Fixed 20Hz input sender aligned to current chase-camera yaw
  useEffect(() => {
    if (!snapshot || !selfId || snapshot.phase !== 'playing') return;
    const timer = window.setInterval(() => {
      const keys = keysRef.current;
      let localX = touchMoveRef.current.x;
      let localZ = touchMoveRef.current.y;
      if (keys.has('w') || keys.has('arrowup')) localZ -= 1;
      if (keys.has('s') || keys.has('arrowdown')) localZ += 1;
      if (keys.has('a') || keys.has('arrowleft')) localX -= 1;
      if (keys.has('d') || keys.has('arrowright')) localX += 1;

      const mag = Math.hypot(localX, localZ);
      if (mag > 1) {
        localX /= mag;
        localZ /= mag;
      }

      // Rotate input onto world XZ using camera yaw
      const yaw = camYawRef.current;
      const sinY = Math.sin(yaw);
      const cosY = Math.cos(yaw);
      const moveX = localX * cosY + localZ * sinY;
      const moveZ = -localX * sinY + localZ * cosY;

      const throttle = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - touchMoveRef.current.y;
      const steer = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0) + touchMoveRef.current.x;

      wsRef.current?.sendInput({
        moveX,
        moveZ,
        sprint: keys.has('shift'),
        interact: keys.has('e') || touchInteractRef.current,
        throttle: Math.max(-1, Math.min(1, throttle)),
        steer: Math.max(-1, Math.min(1, steer)),
      });
    }, 50);
    return () => window.clearInterval(timer);
  }, [snapshot?.phase, selfId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const client = wsRef.current;
    if (!client) return;
    try {
      await client.connect();
      if (mode === 'create') {
        client.send({ type: 'createRoom', nickname: nickname.trim() || 'Responder', role });
      } else {
        client.send({
          type: 'joinRoom',
          roomCode: roomInput.trim().toUpperCase(),
          nickname: nickname.trim() || 'Responder',
          role,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connection failed.');
    }
  };

  const selfPlayer = snapshot?.players.find((p) => p.id === selfId) ?? null;

  // Determine single contextual interaction prompt & active mission text
  const missionInfo = useMemo(() => {
    if (!snapshot) return { title: '', target: { x: 0, z: 0 }, desc: '' };
    if (snapshot.missionIndex === 0) {
      return {
        title: 'Mission 1 · Open the Canal Road',
        desc: 'Walk to the Pump Station and hold E to drain the street',
        target: ANCHORS.pumpStation,
      };
    }
    if (snapshot.missionIndex === 1) {
      return {
        title: `Mission 2 · Supply Run (${snapshot.deliveredCrates}/${snapshot.targetCrates})`,
        desc: 'Pick up supply crates, load the truck (or carry), deliver to Shelter',
        target:
          selfPlayer?.carryingCrateId || snapshot.vehicles.truck.cargoCrateIds.length > 0
            ? ANCHORS.shelterDropoff
            : snapshot.crates.find((c) => c.state === 'ground') ?? ANCHORS.shelterDropoff,
      };
    }
    return {
      title: 'Mission 3 · Reach the Community',
      desc:
        snapshot.civilianState === 'waiting'
          ? 'Board the Rescue Boat (F), pilot down canal to Meera'
          : 'Return Meera safely to the Shelter Boat Dock',
      target: snapshot.civilianState === 'waiting' ? ANCHORS.civilianPickupDock : ANCHORS.shelterBoatDock,
    };
  }, [snapshot, selfPlayer?.carryingCrateId]);

  const distanceToTarget = selfPlayer
    ? Math.round(dist2D(selfPlayer.x, selfPlayer.z, missionInfo.target.x, missionInfo.target.z))
    : 0;

  const contextPrompt = useMemo(() => {
    if (!snapshot || !selfPlayer || snapshot.phase !== 'playing') return null;
    if (selfPlayer.vehicleId) {
      if (selfPlayer.vehicleId === 'boat' && snapshot.civilianState === 'waiting') {
        if (dist2D(selfPlayer.x, selfPlayer.z, ANCHORS.civilianPickupDock.x, ANCHORS.civilianPickupDock.z) <= 7.5) {
          return { key: 'E', label: 'Assist Meera aboard boat' };
        }
      }
      return { key: 'F', label: `Exit ${selfPlayer.vehicleId === 'boat' ? 'Rescue Boat' : 'Utility Truck'}` };
    }
    if (!snapshot.pumpActivated && dist2D(selfPlayer.x, selfPlayer.z, ANCHORS.pumpStation.x, ANCHORS.pumpStation.z) <= INTERACT_RADIUS) {
      return { key: 'Hold E', label: 'Activate Pump Station' };
    }
    if (!snapshot.breakerRepaired && dist2D(selfPlayer.x, selfPlayer.z, ANCHORS.breakerCabinet.x, ANCHORS.breakerCabinet.z) <= INTERACT_RADIUS) {
      return { key: 'Hold E', label: 'Repair Breaker Cabinet' };
    }
    if (selfPlayer.carryingCrateId && dist2D(selfPlayer.x, selfPlayer.z, ANCHORS.shelterDropoff.x, ANCHORS.shelterDropoff.z) <= 4.5) {
      return { key: 'E', label: 'Deliver Supply Crate' };
    }
    if (
      snapshot.civilianState === 'waiting' &&
      dist2D(selfPlayer.x, selfPlayer.z, ANCHORS.civilianWaitPos.x, ANCHORS.civilianWaitPos.z) <= 4.5
    ) {
      return { key: 'Hold E', label: 'Assist Civilian to Boat' };
    }
    if (dist2D(selfPlayer.x, selfPlayer.z, snapshot.vehicles.truck.x, snapshot.vehicles.truck.z) <= VEHICLE_ENTER_RADIUS) {
      return { key: 'F', label: selfPlayer.carryingCrateId ? 'Load Crate & Drive Truck' : 'Drive Utility Truck' };
    }
    if (dist2D(selfPlayer.x, selfPlayer.z, snapshot.vehicles.boat.x, snapshot.vehicles.boat.z) <= 8.5) {
      return { key: 'F', label: 'Board Rescue Boat' };
    }
    if (!selfPlayer.carryingCrateId) {
      const groundCrate = snapshot.crates.find(
        (c) => c.state === 'ground' && dist2D(selfPlayer.x, selfPlayer.z, c.x, c.z) <= INTERACT_RADIUS,
      );
      if (groundCrate) return { key: 'E', label: 'Pick Up Supply Crate' };
    }
    return null;
  }, [snapshot, selfPlayer]);

  // ---- ENTRY SCREEN ----
  if (!snapshot || !selfId) {
    return (
      <div className="v2-entry-bg">
        <form onSubmit={handleSubmit} className="v2-entry-card">
          <div>
            <div style={{ fontSize: '0.72rem', letterSpacing: '0.16em', color: '#2dd4bf', fontWeight: 700 }}>
              FLOODLINE V2 · THIRD-PERSON VERTICAL SLICE
            </div>
            <h1 style={{ margin: '6px 0 6px', fontSize: '1.65rem' }}>Neralu: Rescue Operations</h1>
            <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.88rem' }}>
              Move directly in a shared 3D coastal neighborhood, drain Canal Road, drive the relief truck &amp; rescue boat,
              and assist the community together.
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <button
              type="button"
              className={`v2-btn ${mode === 'create' ? 'v2-btn-primary' : ''}`}
              onClick={() => setMode('create')}
            >
              Create Room
            </button>
            <button
              type="button"
              className={`v2-btn ${mode === 'join' ? 'v2-btn-primary' : ''}`}
              onClick={() => setMode('join')}
            >
              Join Room
            </button>
          </div>

          {error && (
            <div style={{ padding: 10, borderRadius: 8, background: 'rgba(225,29,72,0.2)', border: '1px solid #fb7185', fontSize: '0.84rem' }}>
              {error}
            </div>
          )}

          <label style={{ display: 'grid', gap: 5, fontSize: '0.84rem' }}>
            <span>Nickname</span>
            <input className="v2-input" value={nickname} maxLength={18} onChange={(e) => setNickname(e.target.value)} required />
          </label>

          {mode === 'join' && (
            <label style={{ display: 'grid', gap: 5, fontSize: '0.84rem' }}>
              <span>Room Code</span>
              <input
                className="v2-input"
                value={roomInput}
                maxLength={6}
                placeholder="ABCD23"
                onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
                required
                style={{ letterSpacing: '0.2em', textAlign: 'center', fontWeight: 700 }}
              />
            </label>
          )}

          <label style={{ display: 'grid', gap: 5, fontSize: '0.84rem' }}>
            <span>Responder Role</span>
            <select className="v2-select" value={role} onChange={(e) => setRole(e.target.value as RoleId)}>
              {(Object.keys(ROLE_META) as RoleId[]).map((r) => (
                <option key={r} value={r}>
                  {ROLE_META[r].name} — {ROLE_META[r].bonusLabel}
                </option>
              ))}
            </select>
          </label>

          <button type="submit" className="v2-btn v2-btn-primary" disabled={status === 'connecting'}>
            {status === 'connecting' ? 'Connecting to 20Hz Server…' : mode === 'create' ? 'Enter Neralu Staging' : 'Join Squad'}
          </button>

          <div style={{ fontSize: '0.74rem', color: '#64748b', lineHeight: 1.4 }}>
            Fictional learning simulation — not real emergency guidance. V1 remains preserved separately at{' '}
            <code style={{ color: '#94a3b8' }}>main</code>.
          </div>
        </form>
      </div>
    );
  }

  // ---- ACTIVE 3D WORLD + MINIMAL HUD ----
  const activeVehicle = selfPlayer?.vehicleId ? snapshot.vehicles[selfPlayer.vehicleId] : null;
  const headingDeg = selfPlayer
    ? Math.round((((selfPlayer.yaw * 180) / Math.PI) % 360 + 360) % 360)
    : 0;
  const targetBearingDeg = selfPlayer
    ? Math.round(
        ((((Math.atan2(missionInfo.target.x - selfPlayer.x, missionInfo.target.z - selfPlayer.z) - selfPlayer.yaw) * 180) / Math.PI) % 360 + 360) %
          360,
      )
    : 0;

  const handleRetry3D = () => {
    clearGlbErrorCache();
    setContextLost(false);
    setWebglSupport(detectWebGLSupport());
    setRetryKey((k) => k + 1);
  };

  return (
    <div
      className="v2-canvas-wrap"
      onPointerDown={(e) => {
        soundRef.current?.unlock();
        if ((e.target as HTMLElement).tagName === 'CANVAS') {
          draggingRef.current = true;
          lastPtrRef.current = { x: e.clientX, y: e.clientY };
        }
      }}
      onPointerMove={(e) => {
        if (!draggingRef.current) return;
        const dx = e.clientX - lastPtrRef.current.x;
        const dy = e.clientY - lastPtrRef.current.y;
        lastPtrRef.current = { x: e.clientX, y: e.clientY };
        camYawRef.current -= dx * 0.0065;
        camPitchRef.current = Math.max(0.08, Math.min(0.85, camPitchRef.current + dy * 0.005));
      }}
      onPointerUp={() => {
        draggingRef.current = false;
      }}
      onWheel={(e) => {
        camDistRef.current = Math.max(3.6, Math.min(12.5, camDistRef.current + e.deltaY * 0.004));
      }}
    >
      {!webglSupport.supported || contextLost ? (
        <SchematicFallback2D
          snapshot={snapshot}
          selfId={selfId}
          title={contextLost ? 'WebGL Context Lost' : '3D Graphics Unavailable on This Device'}
          reason={contextLost ? 'Your browser reclaimed the WebGL context. Click Retry 3D View to restore.' : webglSupport.reason}
          onRetry={handleRetry3D}
        />
      ) : (
        <SceneErrorBoundary
          fallback={(errMsg, retry) => (
            <SchematicFallback2D
              snapshot={snapshot}
              selfId={selfId}
              title="3D Renderer Fallback Active"
              reason={errMsg}
              onRetry={() => {
                handleRetry3D();
                retry();
              }}
            />
          )}
        >
          <GameScene
            key={retryKey}
            snapshot={snapshot}
            selfId={selfId}
            camYawRef={camYawRef}
            camPitchRef={camPitchRef}
            camDistRef={camDistRef}
            userDraggingRef={draggingRef}
            cameraMode={cameraMode}
            quality={quality}
            rainEnabled={rainEnabled}
            retryKey={retryKey}
            onAssetStatus={setAssetStatus}
            onContextLost={() => setContextLost(true)}
            onPerfStats={showStats ? setPerfStats : undefined}
          />
        </SceneErrorBoundary>
      )}

      {/* Top-Left: Mission Banner + Compass Arrow */}
      <div className="v2-hud-tl">
        <div className="v2-pill" style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          {snapshot.phase === 'playing' && (
            <span
              aria-hidden="true"
              style={{
                display: 'inline-flex',
                width: 28,
                height: 28,
                borderRadius: '999px',
                border: '1.5px solid rgba(125,211,252,0.55)',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '1rem',
                color: '#fbbf24',
                flexShrink: 0,
                transform: `rotate(${-targetBearingDeg}deg)`,
              }}
            >
              ↑
            </span>
          )}
          <div>
            <div style={{ fontWeight: 800, color: '#7dd3fc' }}>
              {snapshot.phase === 'lobby'
                ? `Staging Lobby · Room ${snapshot.roomCode}`
                : snapshot.phase === 'finished'
                  ? 'All Missions Complete!'
                  : missionInfo.title}
            </div>
            <div style={{ fontSize: '0.78rem', color: '#cbd5e1', marginTop: 2 }}>
              {snapshot.phase === 'lobby'
                ? `${snapshot.players.length}/4 squad connected · ready in East Depot`
                : snapshot.phase === 'finished'
                  ? `Team Score: ${snapshot.teamScore} · Fictional simulation`
                  : `${missionInfo.desc} · ${distanceToTarget}m`}
            </div>
          </div>
        </div>
        {assetStatus && <div className="v2-pill" style={{ color: '#fde68a' }}>{assetStatus}</div>}
        {failedAssets.length > 0 && (
          <div className="v2-pill" style={{ borderColor: '#fb7185', color: '#fecdd3', pointerEvents: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
            <span>{failedAssets.length} 3D asset(s) failed to load.</span>
            <button type="button" className="v2-btn" style={{ minHeight: 28, fontSize: '0.72rem', padding: '0 8px' }} onClick={handleRetry3D}>
              Retry
            </button>
          </div>
        )}
        {showTutorial && snapshot.phase === 'playing' && (
          <div className="v2-pill" style={{ pointerEvents: 'auto', fontSize: '0.75rem', lineHeight: 1.4 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <strong style={{ color: '#2dd4bf' }}>Quick Controls</strong>
              <button
                type="button"
                onClick={() => setShowTutorial(false)}
                style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: '0.8rem', padding: 0 }}
                aria-label="Dismiss quick controls"
              >
                ✕
              </button>
            </div>
            <div>Follow the <strong>↑ arrow</strong> &amp; glowing beacon. Hold <strong>E</strong> at the Pump, Breaker, Crates, or Meera. Press <strong>F</strong> to drive Truck or Boat (<strong>W</strong> fwd · <strong>S</strong> brake/rev · <strong>A/D</strong> steer).</div>
          </div>
        )}
        {showStats && perfStats && (
          <div className="v2-pill" style={{ fontSize: '0.72rem', fontFamily: 'monospace', color: '#99f6e4' }}>
            <div>{perfStats.fps} FPS · {perfStats.drawCalls} calls · {Math.round(perfStats.triangles / 1000)}k tris</div>
            <div>Geo: {perfStats.geometries} · Tex: {perfStats.textures}</div>
            <div style={{ color: '#cbd5e1' }}>{perfStats.renderer.slice(0, 38)}</div>
          </div>
        )}
      </div>

      {/* Top-Center: Lobby Start / Finished Replay */}
      {snapshot.phase === 'lobby' && (
        <div className="v2-hud-tc" style={{ pointerEvents: 'auto', display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="v2-btn v2-btn-primary"
            onClick={() => wsRef.current?.send({ type: 'startGame' })}
          >
            Start Operations ({snapshot.players.length} Player{snapshot.players.length === 1 ? '' : 's'})
          </button>
        </div>
      )}

      {snapshot.phase === 'finished' && (
        <div className="v2-hud-tc" style={{ pointerEvents: 'auto', display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="v2-btn v2-btn-primary"
            onClick={() => wsRef.current?.send({ type: 'restartGame' })}
          >
            Replay Missions
          </button>
        </div>
      )}

      {/* Top-Right: Connection & Compact Toggles */}
      <div className="v2-hud-tr">
        <span className="v2-pill" style={{ fontWeight: 700, color: status === 'connected' ? '#34d399' : '#fb7185' }}>
          ● {status === 'connected' ? `${snapshot.roomCode} · 20Hz` : status}
        </span>
        <span className="v2-pill">Score {snapshot.teamScore}</span>
        <button
          type="button"
          className="v2-btn"
          style={{ minHeight: 36, fontSize: '0.76rem', padding: '0 10px' }}
          onClick={() => setCameraMode((m) => (m === 'chase' ? 'overhead' : 'chase'))}
        >
          Cam: {cameraMode === 'chase' ? 'Chase' : 'Overhead'}
        </button>
        <button
          type="button"
          className="v2-btn"
          style={{ minHeight: 36, fontSize: '0.76rem', padding: '0 10px' }}
          onClick={() => setRainEnabled((v) => !v)}
        >
          Rain {rainEnabled ? 'ON' : 'OFF'}
        </button>
        <button
          type="button"
          className="v2-btn"
          style={{ minHeight: 36, fontSize: '0.76rem', padding: '0 10px' }}
          onClick={() => setMuted((v) => !v)}
        >
          {muted ? 'Muted' : 'Audio'}
        </button>
        <button
          type="button"
          className="v2-btn"
          style={{ minHeight: 36, fontSize: '0.76rem', padding: '0 10px' }}
          onClick={() => setShowStats((v) => !v)}
        >
          Stats
        </button>
        <select
          className="v2-select"
          style={{ minHeight: 36, fontSize: '0.76rem' }}
          value={quality}
          onChange={(e) => setQuality(e.target.value as 'low' | 'balanced' | 'high')}
          aria-label="Graphics quality"
        >
          <option value="low">Low</option>
          <option value="balanced">Balanced</option>
          <option value="high">High</option>
        </select>
      </div>

      {/* Vehicle Speedometer & Heading HUD when driving */}
      {activeVehicle && (
        <div className="v2-speedo" aria-label="Vehicle telemetry">
          <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#2dd4bf' }}>
            {Math.abs(activeVehicle.speed * 3.6).toFixed(0)} <span style={{ fontSize: '0.7rem', color: '#94a3b8' }}>km/h</span>
          </div>
          <div style={{ fontSize: '0.72rem', color: '#cbd5e1' }}>
            {activeVehicle.id === 'boat' ? 'Rescue Boat' : 'Utility Truck'} · HDG {headingDeg}°
            {activeVehicle.braking ? ' · BRAKE' : activeVehicle.speed < -0.25 ? ' · REV' : ''}
          </div>
        </div>
      )}

      {/* Live Server Event Toast */}
      {snapshot.recentEvent && <div className="v2-event-toast">{snapshot.recentEvent}</div>}

      {/* Contextual Interact / Vehicle Prompt */}
      {contextPrompt && (
        <div className="v2-prompt">
          <span className="v2-key">{contextPrompt.key}</span>
          <span>{contextPrompt.label}</span>
          {selfPlayer && selfPlayer.interactProgress > 0 && (
            <div className="v2-progress-ring">
              <div className="v2-progress-fill" style={{ width: `${Math.round(selfPlayer.interactProgress * 100)}%` }} />
            </div>
          )}
        </div>
      )}

      {/* Desktop Compact Controls Hint */}
      <div className="v2-controls-hint">
        <span className="v2-pill">Drag: Orbit</span>
        <span className="v2-pill">WASD: Move / Drive</span>
        <span className="v2-pill">Shift: Sprint</span>
        <span className="v2-pill">E: Interact</span>
        <span className="v2-pill">F: Boat / Truck</span>
      </div>

      {/* Mobile Touch Pad & Buttons */}
      <div
        className="v2-touch-pad"
        onTouchMove={(e) => {
          const touch = e.touches[0];
          if (!touch) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          touchMoveRef.current = {
            x: Math.max(-1, Math.min(1, (touch.clientX - cx) / 42)),
            y: Math.max(-1, Math.min(1, (touch.clientY - cy) / 42)),
          };
        }}
        onTouchEnd={() => {
          touchMoveRef.current = { x: 0, y: 0 };
        }}
      >
        <div className="v2-touch-knob" />
      </div>

      <div className="v2-touch-actions">
        <button
          type="button"
          className="v2-btn v2-btn-primary"
          onTouchStart={() => { touchInteractRef.current = true; }}
          onTouchEnd={() => { touchInteractRef.current = false; }}
        >
          E
        </button>
        <button
          type="button"
          className="v2-btn v2-btn-amber"
          onClick={() => wsRef.current?.send({ type: 'vehicleToggle' })}
        >
          F
        </button>
      </div>

      {/* Minimal Top-Down Minimap */}
      <div className="v2-minimap" aria-label="Minimap">
        <svg viewBox="-70 -70 140 140" style={{ width: '100%', height: '100%', display: 'block' }}>
          <rect x="-70" y="-70" width="140" height="140" fill="#091522" />
          {/* Canal */}
          <rect x="-56" y="-64" width="34" height="128" fill="#0e4a5c" />
          <rect x="-24" y="22" width="32" height="12" fill="#0e4a5c" />
          {/* Bridge */}
          <rect x="-56" y="-31" width="34" height="10" fill="#64748b" />
          {/* Flooded Road */}
          {snapshot.floodRoadLevel > 0.15 && (
            <rect x="-19" y="-12" width="29" height="26" fill="rgba(56,189,248,0.45)" />
          )}
          {/* Mission Target */}
          <circle cx={missionInfo.target.x} cy={missionInfo.target.z} r="5" fill="#fbbf24" />
          {/* Vehicles */}
          <rect x={snapshot.vehicles.boat.x - 2.5} y={snapshot.vehicles.boat.z - 2.5} width="5" height="5" fill="#f97316" />
          <rect x={snapshot.vehicles.truck.x - 2.5} y={snapshot.vehicles.truck.z - 2.5} width="5" height="5" fill="#14b8a6" />
          {/* Players */}
          {snapshot.players.map((p) => (
            <circle
              key={p.id}
              cx={p.x}
              cy={p.z}
              r={p.id === selfId ? 4 : 3}
              fill={p.id === selfId ? '#ffffff' : ROLE_META[p.role].color}
            />
          ))}
        </svg>
      </div>
    </div>
  );
}
