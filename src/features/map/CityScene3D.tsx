import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { DISTRICTS, EDGES, type DistrictId } from '@shared/game/constants';
import { getEdgeStatusKind } from '@shared/game/graph';
import type { ClientSnapshot } from '@shared/game/types';
import type { GraphicsTier } from '@/lib/storage';
import type { SelectedTarget } from './SchematicMap';

interface CityScene3DProps {
  snapshot: ClientSnapshot;
  selectedTarget: SelectedTarget;
  onSelectTarget: (target: SelectedTarget) => void;
  quality: GraphicsTier;
  reducedMotion: boolean;
  resetCounter: number;
  onContextLost: () => void;
  onLowPerformance?: () => void;
  compactPreview?: boolean;
}

const GRID_POS: Record<DistrictId, [number, number, number]> = {
  HG: [-5.1, 0.35, -2.0],
  NM: [-1.7, 0.14, -2.0],
  CC: [1.7, 0.16, -2.0],
  ED: [5.1, 0.25, -2.0],
  RB: [-5.1, -0.02, 2.0],
  CH: [-1.7, -0.02, 2.0],
  TJ: [1.7, 0.04, 2.0],
  SW: [5.1, 0.06, 2.0],
};

function floodColor(level: number): string {
  if (level <= 0) return '#0f394c';
  if (level === 1) return '#0ea5b7';
  if (level === 2) return '#d97706';
  return '#dc2626';
}

function DistrictBuildings({
  id,
  flood,
  power,
  selected,
}: {
  id: DistrictId;
  flood: number;
  power: boolean;
  selected: boolean;
}) {
  const windowEmissive = power ? '#fde68a' : '#1e293b';
  const emissiveIntensity = power ? 0.55 : 0.0;
  const roofTint = selected ? '#7dd3fc' : flood >= 3 ? '#fda4af' : '#334155';

  // Handcrafted distinct silhouettes per district using simple reusable meshes
  const blocks: Array<[number, number, number, number, number, number, string]> = useMemo(() => {
    switch (id) {
      case 'HG':
        return [
          [-0.65, 0.4, -0.5, 0.72, 0.8, 0.65, '#475569'],
          [0.35, 0.52, -0.4, 0.8, 1.04, 0.7, '#64748b'],
          [-0.2, 0.3, 0.45, 0.9, 0.6, 0.6, '#52657b'],
          [0.72, 0.28, 0.5, 0.5, 0.56, 0.5, '#475569'],
        ];
      case 'NM':
        return [
          [-0.62, 0.32, -0.45, 0.9, 0.64, 0.7, '#5b6f86'],
          [0.52, 0.48, -0.48, 0.75, 0.96, 0.65, '#4e637a'],
          [-0.4, 0.24, 0.48, 1.15, 0.48, 0.55, '#0e7490'],
          [0.65, 0.3, 0.45, 0.65, 0.6, 0.62, '#64748b'],
        ];
      case 'CC':
        return [
          [0, 0.52, -0.15, 1.35, 1.04, 0.95, '#cbd5e1'],
          [0, 0.34, 0.62, 0.95, 0.68, 0.45, '#94a3b8'],
          [-0.85, 0.28, 0.25, 0.45, 0.56, 0.6, '#64748b'],
        ];
      case 'ED':
        return [
          [-0.45, 0.36, -0.35, 1.35, 0.72, 0.95, '#475569'],
          [0.65, 0.28, 0.25, 0.68, 0.56, 0.85, '#0f766e'],
          [-0.55, 0.24, 0.55, 0.85, 0.48, 0.52, '#64748b'],
        ];
      case 'RB':
        return [
          [-0.65, 0.3, -0.4, 0.68, 0.6, 0.58, '#55687d'],
          [0.32, 0.36, -0.48, 0.78, 0.72, 0.62, '#64748b'],
          [-0.35, 0.26, 0.42, 0.72, 0.52, 0.58, '#475569'],
          [0.6, 0.25, 0.44, 0.56, 0.5, 0.52, '#5a6f82'],
        ];
      case 'CH':
        return [
          [-0.72, 0.38, -0.48, 0.65, 0.76, 0.62, '#60748a'],
          [0.05, 0.46, -0.48, 0.65, 0.92, 0.62, '#4d6178'],
          [0.76, 0.32, -0.44, 0.58, 0.64, 0.58, '#64748b'],
          [-0.5, 0.3, 0.48, 0.72, 0.6, 0.58, '#52667c'],
          [0.48, 0.34, 0.48, 0.76, 0.68, 0.58, '#475569'],
        ];
      case 'TJ':
        return [
          [0, 0.26, 0, 1.55, 0.52, 0.92, '#3b526a'],
          [-0.55, 0.45, -0.52, 0.62, 0.9, 0.52, '#64748b'],
          [0.65, 0.38, -0.52, 0.58, 0.76, 0.52, '#475569'],
        ];
      case 'SW':
        return [
          [-0.55, 0.34, -0.38, 0.95, 0.68, 0.78, '#4b5563'],
          [0.52, 0.44, -0.42, 0.7, 0.88, 0.68, '#3f4f63'],
          [0.35, 0.28, 0.48, 0.92, 0.56, 0.56, '#526275'],
        ];
    }
  }, [id]);

  return (
    <group>
      {blocks.map(([x, y, z, w, h, d, color], idx) => (
        <group key={idx} position={[x, y, z]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[w, h, d]} />
            <meshStandardMaterial color={color} roughness={0.68} metalness={0.14} />
          </mesh>
          {/* Roof accent cap */}
          <mesh position={[0, h / 2 + 0.03, 0]}>
            <boxGeometry args={[w + 0.04, 0.06, d + 0.04]} />
            <meshStandardMaterial color={idx === 0 && id === 'CC' ? '#f8fafc' : roofTint} roughness={0.5} metalness={0.2} />
          </mesh>
          {/* Practical window glow band */}
          <mesh position={[0, 0.02, d / 2 + 0.006]}>
            <planeGeometry args={[w * 0.72, Math.max(0.08, h * 0.22)]} />
            <meshStandardMaterial
              color={power ? '#fef3c7' : '#1e293b'}
              emissive={windowEmissive}
              emissiveIntensity={emissiveIntensity}
              roughness={0.4}
            />
          </mesh>
        </group>
      ))}
      {id === 'CC' && (
        <group position={[0, 1.12, -0.15]}>
          <mesh>
            <boxGeometry args={[0.42, 0.06, 0.14]} />
            <meshStandardMaterial color="#f43f5e" emissive="#e11d48" emissiveIntensity={0.35} />
          </mesh>
          <mesh>
            <boxGeometry args={[0.14, 0.06, 0.42]} />
            <meshStandardMaterial color="#f43f5e" emissive="#e11d48" emissiveIntensity={0.35} />
          </mesh>
        </group>
      )}
      {id === 'ED' && (
        <group position={[0.72, 0.78, -0.35]}>
          <mesh castShadow>
            <boxGeometry args={[0.12, 1.2, 0.12]} />
            <meshStandardMaterial color="#f59e0b" roughness={0.45} metalness={0.4} />
          </mesh>
          <mesh position={[-0.45, 0.56, 0]}>
            <boxGeometry args={[1.05, 0.1, 0.1]} />
            <meshStandardMaterial color="#f59e0b" roughness={0.45} metalness={0.4} />
          </mesh>
        </group>
      )}
    </group>
  );
}

function TreeInstances() {
  const ref = useRef<THREE.InstancedMesh | null>(null);
  const positions = useMemo<Array<[number, number, number]>>(
    () => [
      [-6.3, 0.55, -2.9], [-6.1, 0.55, -1.2], [-3.9, 0.55, -3.05],
      [-0.5, 0.35, -3.15], [0.4, 0.35, -3.1], [3.4, 0.4, -3.15],
      [6.4, 0.45, -2.9], [6.4, 0.35, 1.2], [-3.3, 0.25, 0.3],
      [3.35, 0.28, 0.25], [0.05, 0.25, 3.3], [-6.2, 0.2, 2.8],
    ],
    [],
  );

  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    positions.forEach(([x, y, z], i) => {
      dummy.position.set(x, y, z);
      const s = 0.8 + (i % 3) * 0.15;
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [positions]);

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, positions.length]} castShadow>
      <coneGeometry args={[0.24, 0.62, 6]} />
      <meshStandardMaterial color="#1f5e5b" roughness={0.85} />
    </instancedMesh>
  );
}

function RainField({ count, enabled }: { count: number; enabled: boolean }) {
  const pointsRef = useRef<THREE.Points | null>(null);

  const positions = useMemo(() => {
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 18;
      arr[i * 3 + 1] = Math.random() * 10 + 0.5;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 12;
    }
    return arr;
  }, [count]);

  useFrame((_, delta) => {
    if (!enabled || !pointsRef.current) return;
    const geom = pointsRef.current.geometry;
    const attr = geom.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const fall = Math.min(delta, 0.05) * 9.5;
    for (let i = 0; i < count; i++) {
      const idx = i * 3 + 1;
      arr[idx] = (arr[idx] ?? 0) - fall;
      if ((arr[idx] ?? 0) < 0) {
        arr[idx] = 10 + Math.random() * 2;
      }
    }
    attr.needsUpdate = true;
  });

  if (!enabled || count <= 0) return null;
  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial color="#bae6fd" size={0.07} transparent opacity={0.42} depthWrite={false} />
    </points>
  );
}

function CameraRig({
  resetCounter,
  reducedMotion,
  compactPreview,
}: {
  resetCounter: number;
  reducedMotion: boolean;
  compactPreview?: boolean;
}) {
  const { camera } = useThree();
  const basePos = useMemo(
    () => (compactPreview ? new THREE.Vector3(0.4, 8.2, 10.6) : new THREE.Vector3(0, 9.2, 11.4)),
    [compactPreview],
  );
  const lookAt = useMemo(() => new THREE.Vector3(0, 0.1, 0.2), []);
  const targetOffset = useRef(new THREE.Vector3(0, 0, 0));

  useEffect(() => {
    targetOffset.current.set(0, 0, 0);
    camera.position.copy(basePos);
    camera.lookAt(lookAt);
  }, [resetCounter, camera, basePos, lookAt]);

  useFrame((state) => {
    if (reducedMotion) {
      camera.lookAt(lookAt);
      return;
    }
    const t = state.clock.getElapsedTime();
    const swayX = compactPreview ? Math.sin(t * 0.2) * 1.1 : Math.sin(t * 0.14) * 0.18;
    const swayY = compactPreview ? Math.sin(t * 0.15) * 0.25 : 0;
    camera.position.x = basePos.x + swayX + targetOffset.current.x;
    camera.position.y = basePos.y + swayY;
    camera.position.z = basePos.z;
    camera.lookAt(lookAt);
  });

  return null;
}

function RiverWater({ reducedMotion }: { reducedMotion: boolean }) {
  const ref = useRef<THREE.Mesh | null>(null);
  useFrame((state) => {
    if (reducedMotion || !ref.current) return;
    ref.current.position.y = -0.14 + Math.sin(state.clock.getElapsedTime() * 1.1) * 0.025;
  });
  return (
    <mesh ref={ref} rotation={[-Math.PI / 2, 0, 0]} position={[-8.3, -0.14, 0]} receiveShadow>
      <planeGeometry args={[4.2, 14]} />
      <meshStandardMaterial color="#0c5b75" roughness={0.22} metalness={0.35} transparent opacity={0.94} />
    </mesh>
  );
}

function PerfMonitor({ onLowPerformance }: { onLowPerformance?: () => void }) {
  const slowMs = useRef(0);
  const totalFrames = useRef(0);
  const triggered = useRef(false);

  useFrame((_, delta) => {
    if (triggered.current || !onLowPerformance) return;
    totalFrames.current += 1;
    if (totalFrames.current < 4) return;
    if (delta > 0.12) {
      slowMs.current += delta * 1000;
    } else if (slowMs.current > 0) {
      slowMs.current = Math.max(0, slowMs.current - 120);
    }
    if (slowMs.current > 1600) {
      triggered.current = true;
      onLowPerformance();
    }
  });
  return null;
}

export default function CityScene3D({
  snapshot,
  selectedTarget,
  onSelectTarget,
  quality,
  reducedMotion,
  resetCounter,
  onContextLost,
  onLowPerformance,
  compactPreview,
}: CityScene3DProps) {
  const effectiveTier = quality === 'auto' ? 'balanced' : quality;
  const shadows = effectiveTier === 'high';
  const rainCount = effectiveTier === 'high' ? 280 : effectiveTier === 'balanced' ? 110 : 0;
  const dpr: [number, number] = effectiveTier === 'low' ? [1, 1] : [1, 1.5];
  const reachable = useMemo(() => new Set(snapshot.reachableDistricts), [snapshot.reachableDistricts]);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  return (
    <div style={{ width: '100%', height: compactPreview ? 340 : 470, position: 'relative' }}>
      <Canvas
        shadows={shadows}
        dpr={dpr}
        camera={{ fov: 38, near: 0.5, far: 60, position: [0, 9.2, 11.4] }}
        gl={{ antialias: effectiveTier === 'high', powerPreference: 'default' }}
        onCreated={({ gl }) => {
          const canvas = gl.domElement;
          const handleLost = (e: Event) => {
            if (!mountedRef.current) return;
            e.preventDefault();
            onContextLost();
          };
          canvas.addEventListener('webglcontextlost', handleLost, { once: true });

          // In Auto tier, gracefully detect software WebGL renderers so the UI stays snappy.
          if (quality === 'auto' && onLowPerformance) {
            try {
              const ctx = gl.getContext();
              const dbg = ctx.getExtension('WEBGL_debug_renderer_info');
              const rendererName = dbg ? String(ctx.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
              if (/swiftshader|llvmpipe|software|mesa offscreen/i.test(rendererName)) {
                mountedRef.current = false;
                onLowPerformance();
              }
            } catch {
              // Ignore extension lookup errors
            }
          }
        }}
      >
        <color attach="background" args={['#071423']} />
        <fog attach="fog" args={['#071423', 14, 34]} />

        <hemisphereLight args={['#bae6fd', '#0b1c2c', effectiveTier === 'low' ? 1.15 : 0.9]} />
        <directionalLight
          position={[8, 13, 9]}
          intensity={effectiveTier === 'high' ? 1.45 : 1.15}
          color="#e0f2fe"
          castShadow={shadows}
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
        />
        <directionalLight position={[-9, 6, -5]} intensity={0.45} color="#38bdf8" />

        <CameraRig resetCounter={resetCounter} reducedMotion={reducedMotion} compactPreview={compactPreview} />
        <PerfMonitor onLowPerformance={onLowPerformance} />

        {/* Base terrain slab */}
        <mesh position={[0.4, -0.35, 0]} receiveShadow>
          <boxGeometry args={[14.8, 0.45, 9.6]} />
          <meshStandardMaterial color="#102130" roughness={0.92} />
        </mesh>

        {/* West River + foam edge */}
        <RiverWater reducedMotion={reducedMotion} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-6.78, -0.1, 0]}>
          <planeGeometry args={[0.18, 9.6]} />
          <meshStandardMaterial color="#7dd3fc" transparent opacity={0.35} />
        </mesh>

        <TreeInstances />

        {/* Orthogonal roads */}
        {EDGES.map((edge) => {
          const a = GRID_POS[edge.from];
          const b = GRID_POS[edge.to];
          const mx = (a[0] + b[0]) / 2;
          const mz = (a[2] + b[2]) / 2;
          const my = Math.max(a[1], b[1]) * 0.55 + 0.03;
          const len = Math.hypot(b[0] - a[0], b[2] - a[2]) - 1.5;
          const isHoriz = edge.orientation === 'horizontal';
          const st = getEdgeStatusKind(edge, snapshot.edgeStates[edge.id] ?? { id: edge.id, operational: true }, snapshot.districtStates);
          const isSel = selectedTarget?.kind === 'edge' && selectedTarget.id === edge.id;
          const color =
            isSel
              ? '#e0f2fe'
              : st === 'open'
                ? '#334155'
                : st === 'damaged'
                  ? '#d97706'
                  : '#dc2626';

          return (
            <group
              key={edge.id}
              position={[mx, my, mz]}
              onClick={(e) => {
                e.stopPropagation();
                onSelectTarget({ kind: 'edge', id: edge.id });
              }}
            >
              <mesh receiveShadow>
                <boxGeometry args={[isHoriz ? Math.max(0.8, len) : 0.48, 0.08, isHoriz ? 0.48 : Math.max(0.8, len)]} />
                <meshStandardMaterial color={color} roughness={0.65} metalness={0.18} />
              </mesh>
              {st !== 'open' && (
                <mesh position={[0, 0.16, 0]}>
                  <octahedronGeometry args={[0.16, 0]} />
                  <meshStandardMaterial color={st === 'damaged' ? '#fbbf24' : '#fb7185'} emissive={st === 'damaged' ? '#d97706' : '#e11d48'} emissiveIntensity={0.55} />
                </mesh>
              )}
              {st === 'open' && (
                <mesh position={[0, 0.055, 0]}>
                  <boxGeometry args={[isHoriz ? Math.max(0.5, len - 0.3) : 0.06, 0.02, isHoriz ? 0.06 : Math.max(0.5, len - 0.3)]} />
                  <meshStandardMaterial color="#7dd3fc" emissive="#0284c7" emissiveIntensity={0.3} />
                </mesh>
              )}
            </group>
          );
        })}

        {/* Districts */}
        {DISTRICTS.map((def) => {
          const [x, y, z] = GRID_POS[def.id];
          const ds = snapshot.districtStates[def.id];
          const isSel = selectedTarget?.kind === 'district' && selectedTarget.id === def.id;
          const isReach = reachable.has(def.id);
          const waterHeight = ds.flood === 0 ? 0 : 0.06 + ds.flood * 0.11;

          return (
            <group
              key={def.id}
              position={[x, y, z]}
              onClick={(e) => {
                e.stopPropagation();
                onSelectTarget({ kind: 'district', id: def.id });
              }}
            >
              {/* Platform pad */}
              <mesh receiveShadow castShadow>
                <boxGeometry args={[2.45, 0.26, 2.15]} />
                <meshStandardMaterial
                  color={isSel ? '#1e3a5f' : '#182b3f'}
                  roughness={0.78}
                  metalness={0.12}
                />
              </mesh>

              {/* Selection / status rim */}
              <mesh position={[0, -0.02, 0]}>
                <boxGeometry args={[2.62, 0.18, 2.32]} />
                <meshStandardMaterial
                  color={isSel ? '#7dd3fc' : floodColor(ds.flood)}
                  emissive={isSel ? '#38bdf8' : floodColor(ds.flood)}
                  emissiveIntensity={isSel ? 0.65 : ds.flood >= 2 ? 0.35 : 0.12}
                  roughness={0.45}
                />
              </mesh>

              {/* Buildings */}
              <group position={[0, 0.13, 0]}>
                <DistrictBuildings id={def.id} flood={ds.flood} power={ds.power} selected={isSel} />
              </group>

              {/* Flood surface rising with level 1..3 */}
              {ds.flood > 0 && (
                <mesh position={[0, 0.14 + waterHeight / 2, 0]}>
                  <boxGeometry args={[2.42, waterHeight, 2.12]} />
                  <meshStandardMaterial
                    color={floodColor(ds.flood)}
                    transparent
                    opacity={ds.flood === 1 ? 0.36 : ds.flood === 2 ? 0.5 : 0.66}
                    roughness={0.18}
                    metalness={0.28}
                  />
                </mesh>
              )}

              {/* Protective barrier ring */}
              {ds.protected && (
                <mesh position={[0, 0.26, 0]} rotation={[Math.PI / 2, 0, 0]}>
                  <torusGeometry args={[1.38, 0.06, 8, 32]} />
                  <meshStandardMaterial color="#38bdf8" emissive="#0ea5b7" emissiveIntensity={0.65} />
                </mesh>
              )}

              {/* Supply/reach beacon corner */}
              <mesh position={[1.02, 0.34, 0.85]}>
                <sphereGeometry args={[0.11, 10, 10]} />
                <meshStandardMaterial
                  color={ds.supply && isReach ? '#34d399' : '#f43f5e'}
                  emissive={ds.supply && isReach ? '#10b981' : '#e11d48'}
                  emissiveIntensity={0.7}
                />
              </mesh>
            </group>
          );
        })}

        <RainField count={rainCount} enabled={!reducedMotion && rainCount > 0} />
      </Canvas>
    </div>
  );
}
