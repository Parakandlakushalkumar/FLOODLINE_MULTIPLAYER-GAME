import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  ANCHORS,
  BRIDGE_ZONE,
  BUILDINGS,
  FLOOD_ROAD_ZONE,
  type BuildingCollider,
} from '@v2shared/constants';
import type { WorldTextures } from './textures';

function LayeredBuilding({
  b,
  textures,
}: {
  b: BuildingCollider;
  textures: WorldTextures;
}) {
  const wallTex =
    b.style === 'house_terracotta'
      ? textures.plasterTerracotta
      : b.style === 'house_teal' || b.style === 'shelter'
        ? textures.plasterTeal
        : textures.plasterConcrete;

  const trimColor =
    b.style === 'depot'
      ? '#0f766e'
      : b.style === 'shelter'
        ? '#0d9488'
        : b.style === 'clinic'
          ? '#cbd5e1'
          : b.style === 'utility'
            ? '#d97706'
            : '#334155';

  const floorH = b.h / Math.max(1, b.floors);

  return (
    <group position={[b.x, 0, b.z]}>
      {/* Ground concrete plinth */}
      <mesh position={[0, 0.18, 0]} receiveShadow>
        <boxGeometry args={[b.w + 0.8, 0.36, b.d + 0.8]} />
        <meshStandardMaterial color="#475569" roughness={0.9} />
      </mesh>
      {/* Main plastered building mass */}
      <mesh position={[0, b.h / 2 + 0.15, 0]} castShadow receiveShadow>
        <boxGeometry args={[b.w, b.h, b.d]} />
        <meshStandardMaterial map={wallTex} roughness={0.82} metalness={0.04} />
      </mesh>
      {/* Roof parapet overhang */}
      <mesh position={[0, b.h + 0.36, 0]} castShadow>
        <boxGeometry args={[b.w + 0.48, 0.42, b.d + 0.48]} />
        <meshStandardMaterial color={trimColor} roughness={0.62} metalness={0.18} />
      </mesh>
      {/* Rooftop stairhead + cylindrical coastal water tank */}
      <mesh position={[-b.w * 0.24, b.h + 1.15, -b.d * 0.15]} castShadow>
        <boxGeometry args={[2.5, 1.8, 2.2]} />
        <meshStandardMaterial map={wallTex} roughness={0.85} />
      </mesh>
      <mesh position={[b.w * 0.24, b.h + 1.15, b.d * 0.18]} castShadow>
        <cylinderGeometry args={[0.72, 0.72, 1.45, 12]} />
        <meshStandardMaterial color="#1e293b" roughness={0.55} />
      </mesh>
      {/* Floor ledges, balconies & recessed illuminated windows */}
      {Array.from({ length: b.floors }).map((_, fl) => {
        const wy = 0.25 + (fl + 0.55) * floorH;
        const winCount = Math.max(2, Math.floor(b.w / 3.8));
        return (
          <group key={fl}>
            {/* Concrete cornice ledge */}
            <mesh position={[0, 0.25 + (fl + 1) * floorH - 0.12, 0]}>
              <boxGeometry args={[b.w + 0.32, 0.16, b.d + 0.32]} />
              <meshStandardMaterial color="#475569" roughness={0.78} />
            </mesh>
            {/* Front/back balcony & windows */}
            {Array.from({ length: winCount }).map((__, wi) => {
              const wx = -b.w * 0.34 + (wi * b.w * 0.68) / Math.max(1, winCount - 1);
              return (
                <group key={wi}>
                  <mesh position={[wx, wy, b.d / 2 + 0.04]}>
                    <planeGeometry args={[1.35, 1.35]} />
                    <meshStandardMaterial
                      map={textures.windowMap}
                      emissive="#fde68a"
                      emissiveIntensity={fl === 0 && (wi + fl) % 2 === 0 ? 0.35 : 0.14}
                      roughness={0.22}
                    />
                  </mesh>
                  <mesh position={[wx, wy, -b.d / 2 - 0.04]} rotation={[0, Math.PI, 0]}>
                    <planeGeometry args={[1.35, 1.35]} />
                    <meshStandardMaterial
                      map={textures.windowMap}
                      emissive="#fde68a"
                      emissiveIntensity={0.18}
                      roughness={0.22}
                    />
                  </mesh>
                </group>
              );
            })}
            {/* Awning / balcony slab on upper residential floors */}
            {fl > 0 && b.style !== 'depot' && (
              <mesh position={[0, wy - 0.72, b.d / 2 + 0.52]}>
                <boxGeometry args={[b.w * 0.68, 0.14, 1.05]} />
                <meshStandardMaterial color="#334155" roughness={0.75} />
              </mesh>
            )}
          </group>
        );
      })}
      {/* Ground floor shopfront / shelter awning */}
      <mesh position={[0, 2.75, b.d / 2 + 0.72]} rotation={[0.18, 0, 0]} castShadow>
        <boxGeometry args={[b.w * 0.62, 0.1, 1.45]} />
        <meshStandardMaterial color={trimColor} roughness={0.58} />
      </mesh>
    </group>
  );
}

function StreetLamp({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 2.6, 0]} castShadow>
        <cylinderGeometry args={[0.07, 0.1, 5.2, 8]} />
        <meshStandardMaterial color="#334155" metalness={0.6} roughness={0.4} />
      </mesh>
      <mesh position={[0, 5.25, 0.45]}>
        <boxGeometry args={[0.28, 0.14, 0.95]} />
        <meshStandardMaterial color="#475569" metalness={0.5} />
      </mesh>
      <mesh position={[0, 5.15, 0.75]}>
        <boxGeometry args={[0.24, 0.08, 0.42]} />
        <meshStandardMaterial color="#fef9c3" emissive="#fde68a" emissiveIntensity={1.6} />
      </mesh>
    </group>
  );
}

function MonsoonRain({ enabled }: { enabled: boolean }) {
  const ref = useRef<THREE.Points | null>(null);
  const count = 900;
  const positions = useMemo(() => {
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 120;
      arr[i * 3 + 1] = Math.random() * 34;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 120;
    }
    return arr;
  }, []);

  useFrame((_, delta) => {
    if (!enabled || !ref.current) return;
    const attr = ref.current.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const fall = Math.min(delta, 0.05) * 26;
    for (let i = 0; i < count; i++) {
      const idx = i * 3 + 1;
      arr[idx] = (arr[idx] ?? 0) - fall;
      if ((arr[idx] ?? 0) < 0) arr[idx] = 32 + Math.random() * 6;
    }
    attr.needsUpdate = true;
  });

  if (!enabled) return null;
  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial color="#bae6fd" size={0.14} transparent opacity={0.34} depthWrite={false} />
    </points>
  );
}

export function NeraluWorld({
  textures,
  floodRoadLevel,
  rainEnabled,
}: {
  textures: WorldTextures;
  floodRoadLevel: number;
  rainEnabled: boolean;
}) {
  const canalMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const floodMatRef = useRef<THREE.MeshStandardMaterial | null>(null);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    textures.waterNormalA.offset.x += dt * 0.08;
    textures.waterNormalA.offset.y += dt * 0.14;
    textures.waterNormalB.offset.x -= dt * 0.06;
    textures.waterNormalB.offset.y += dt * 0.1;
  });

  useEffect(() => {
    if (canalMatRef.current) {
      canalMatRef.current.needsUpdate = true;
    }
  }, [textures]);

  const lamps: Array<[number, number]> = [
    [16, -22], [28, -22], [16, -12], [16, 12], [28, 18], [40, 18],
    [-16, -20], [-16, 12], [-22, 38], [12, 32],
  ];

  const trees: Array<[number, number]> = [
    [32, -16], [46, -24], [46, -14], [12, -32], [2, -38], [-8, -32],
    [46, 26], [44, 38], [26, 46], [-18, 34], [-12, 52], [-64, -2], [-64, 30],
  ];

  const bridgeW = BRIDGE_ZONE.maxX - BRIDGE_ZONE.minX;
  const bridgeD = BRIDGE_ZONE.maxZ - BRIDGE_ZONE.minZ;
  const floodW = FLOOD_ROAD_ZONE.maxX - FLOOD_ROAD_ZONE.minX;
  const floodD = FLOOD_ROAD_ZONE.maxZ - FLOOD_ROAD_ZONE.minZ;

  return (
    <group>
      {/* Distant 300x300m coastal horizon ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.55, 0]} receiveShadow>
        <planeGeometry args={[300, 300]} />
        <meshStandardMaterial color="#13222e" roughness={0.95} />
      </mesh>

      {/* Main wet asphalt neighborhood slab */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[18, 0, 0]} receiveShadow>
        <planeGeometry args={[84, 134]} />
        <meshStandardMaterial
          map={textures.asphaltMap}
          roughnessMap={textures.asphaltRoughness}
          roughness={0.52}
          metalness={0.18}
        />
      </mesh>
      {/* West embankment strip */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-63, 0, 0]} receiveShadow>
        <planeGeometry args={[16, 134]} />
        <meshStandardMaterial map={textures.asphaltMap} roughness={0.72} />
      </mesh>

      {/* Road lane markings & crosswalks */}
      {[-36, -20, -4, 12, 28, 44].map((x) => (
        <mesh key={`lane-${x}`} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.025, -26]}>
          <planeGeometry args={[3.4, 0.25]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.6} transparent opacity={0.68} />
        </mesh>
      ))}
      {/* Crosswalk near East Depot */}
      {[-28, -26.8, -25.6, -24.4, -23.2].map((z) => (
        <mesh key={`cw-${z}`} rotation={[-Math.PI / 2, 0, 0]} position={[14, 0.03, z]}>
          <planeGeometry args={[2.2, 0.52]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.65} transparent opacity={0.72} />
        </mesh>
      ))}

      {/* West Canal Deep Water */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-39, -0.35, 0]} receiveShadow>
        <planeGeometry args={[34, 132]} />
        <meshStandardMaterial
          ref={canalMatRef}
          color="#0e4a5c"
          normalMap={textures.waterNormalA}
          normalScale={new THREE.Vector2(0.55, 0.55)}
          roughness={0.18}
          metalness={0.42}
        />
      </mesh>
      {/* Shelter Slipway Canal */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-8, -0.35, 28]} receiveShadow>
        <planeGeometry args={[34, 12.2]} />
        <meshStandardMaterial
          color="#0e4a5c"
          normalMap={textures.waterNormalB}
          normalScale={new THREE.Vector2(0.5, 0.5)}
          roughness={0.18}
          metalness={0.4}
        />
      </mesh>

      {/* Wooden / concrete docks */}
      {[ANCHORS.boatLaunchDock, ANCHORS.civilianPickupDock, ANCHORS.shelterBoatDock].map((dock, idx) => (
        <mesh key={idx} position={[dock.x, 0.12, dock.z]} castShadow receiveShadow>
          <boxGeometry args={[4.8, 0.34, 6.2]} />
          <meshStandardMaterial color="#5c4738" roughness={0.86} />
        </mesh>
      ))}

      {/* Elevated NW Concrete Bridge */}
      <group position={[(BRIDGE_ZONE.minX + BRIDGE_ZONE.maxX) / 2, 0, (BRIDGE_ZONE.minZ + BRIDGE_ZONE.maxZ) / 2]}>
        <mesh position={[0, 0.55, 0]} receiveShadow castShadow>
          <boxGeometry args={[bridgeW, 0.4, bridgeD]} />
          <meshStandardMaterial color="#64748b" roughness={0.78} />
        </mesh>
        <mesh position={[0, 1.15, -bridgeD / 2 + 0.18]}>
          <boxGeometry args={[bridgeW, 0.85, 0.32]} />
          <meshStandardMaterial color="#475569" roughness={0.72} />
        </mesh>
        <mesh position={[0, 1.15, bridgeD / 2 - 0.18]}>
          <boxGeometry args={[bridgeW, 0.85, 0.32]} />
          <meshStandardMaterial color="#475569" roughness={0.72} />
        </mesh>
        {/* Bridge pillars */}
        {[-10, 0, 10].map((px) => (
          <mesh key={px} position={[px, -0.45, 0]}>
            <cylinderGeometry args={[0.7, 0.85, 1.9, 10]} />
            <meshStandardMaterial color="#334155" roughness={0.88} />
          </mesh>
        ))}
      </group>

      {/* Authoritative Flooded Canal Road Water Plane (height smoothly follows server!) */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[
          (FLOOD_ROAD_ZONE.minX + FLOOD_ROAD_ZONE.maxX) / 2,
          floodRoadLevel,
          (FLOOD_ROAD_ZONE.minZ + FLOOD_ROAD_ZONE.maxZ) / 2,
        ]}
        visible={floodRoadLevel > 0.04}
      >
        <planeGeometry args={[floodW, floodD]} />
        <meshStandardMaterial
          ref={floodMatRef}
          color="#165a6b"
          normalMap={textures.waterNormalA}
          normalScale={new THREE.Vector2(0.45, 0.45)}
          roughness={0.16}
          metalness={0.35}
          transparent
          opacity={Math.min(0.84, 0.25 + floodRoadLevel * 0.9)}
        />
      </mesh>

      {/* Detailed Layered Buildings */}
      {BUILDINGS.map((b) => (
        <LayeredBuilding key={b.id} b={b} textures={textures} />
      ))}

      {/* Street Lamps */}
      {lamps.map(([x, z], i) => (
        <StreetLamp key={i} x={x} z={z} />
      ))}

      {/* Trees */}
      {trees.map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh position={[0, 1.35, 0]} castShadow>
            <cylinderGeometry args={[0.2, 0.3, 2.7, 7]} />
            <meshStandardMaterial color="#4a3728" roughness={0.92} />
          </mesh>
          <mesh position={[0, 3.6, 0]} castShadow>
            <dodecahedronGeometry args={[1.65, 1]} />
            <meshStandardMaterial color={i % 2 === 0 ? '#1f4e45' : '#265947'} roughness={0.86} />
          </mesh>
        </group>
      ))}

      {/* Traffic Cones warning along the flooded Canal Road edge */}
      {[-10, -4, 2, 8].map((z) => (
        <group key={`cone-${z}`} position={[10.4, 0, z]}>
          <mesh position={[0, 0.35, 0]} castShadow>
            <coneGeometry args={[0.24, 0.7, 8]} />
            <meshStandardMaterial color="#f97316" roughness={0.5} />
          </mesh>
          <mesh position={[0, 0.04, 0]}>
            <boxGeometry args={[0.5, 0.08, 0.5]} />
            <meshStandardMaterial color="#0f172a" roughness={0.85} />
          </mesh>
        </group>
      ))}

      {/* Distant coastal skyline silhouettes for scale */}
      {[
        [-105, -75, 22, 34, 18], [-78, -95, 26, 24, 20], [-20, -108, 30, 42, 22],
        [40, -102, 28, 30, 20], [95, -80, 22, 38, 22], [108, 10, 20, 28, 32],
        [98, 72, 24, 22, 24], [-102, 42, 20, 26, 28],
      ].map(([x, z, w, h, d], i) => (
        <mesh key={`sky-${i}`} position={[x!, h! / 2 - 0.5, z!]}>
          <boxGeometry args={[w!, h!, d!]} />
          <meshStandardMaterial color="#0d1b2a" roughness={0.95} />
        </mesh>
      ))}

      <MonsoonRain enabled={rainEnabled} />
    </group>
  );
}
