import { useMemo, useRef } from 'react';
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
import { fitCloneToGround, useGlbTemplate } from './useGlb';

function GlbBuilding({
  b,
  templates,
}: {
  b: BuildingCollider;
  templates: {
    house: THREE.Group | null;
    apt: THREE.Group | null;
    depot: THREE.Group | null;
    shelter: THREE.Group | null;
  };
}) {
  const source =
    b.style === 'depot'
      ? templates.depot
      : b.style === 'shelter'
        ? templates.shelter
        : b.floors >= 3
          ? templates.apt
          : templates.house;

  const fitted = useMemo(
    () => (source ? fitCloneToGround(source, { stretch: [b.w, b.h, b.d] }) : null),
    [source, b.w, b.h, b.d],
  );

  return <group position={[b.x, 0, b.z]}>{fitted && <primitive object={fitted} />}</group>;
}

function GlbProp({
  template,
  x,
  z,
  rotY = 0,
  targetHeight,
}: {
  template: THREE.Group | null;
  x: number;
  z: number;
  rotY?: number;
  targetHeight?: number;
}) {
  const fitted = useMemo(
    () => (template ? fitCloneToGround(template, targetHeight ? { targetHeight } : undefined) : null),
    [template, targetHeight],
  );
  return (
    <group position={[x, 0, z]} rotation={[0, rotY, 0]}>
      {fitted && <primitive object={fitted} />}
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
      <pointsMaterial color="#bae6fd" size={0.12} transparent opacity={0.3} depthWrite={false} />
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
  const houseTpl = useGlbTemplate('/assets/models/coastal_house.glb');
  const aptTpl = useGlbTemplate('/assets/models/coastal_apartment.glb');
  const depotTpl = useGlbTemplate('/assets/models/depot_warehouse.glb');
  const shelterTpl = useGlbTemplate('/assets/models/community_shelter.glb');
  const lampTpl = useGlbTemplate('/assets/models/street_lamp.glb');
  const treeTpl = useGlbTemplate('/assets/models/coastal_tree.glb');
  const palmTpl = useGlbTemplate('/assets/models/coastal_palm.glb');

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    textures.waterNormalA.offset.x += dt * 0.08;
    textures.waterNormalA.offset.y += dt * 0.14;
    textures.waterNormalB.offset.x -= dt * 0.06;
    textures.waterNormalB.offset.y += dt * 0.1;
  });

  const lamps: Array<[number, number, number]> = [
    [15, -28, 0], [28, -22, 0], [16, -12, Math.PI], [16, 12, Math.PI],
    [28, 18, 0], [40, 18, 0], [-16, -20, Math.PI], [-16, 12, Math.PI],
    [-22, 38, Math.PI / 2], [12, 32, -Math.PI / 2],
  ];

  const trees: Array<[number, number, boolean, number]> = [
    [32, -16, false, 0.4], [46, -24, true, 1.2], [46, -14, false, 2.1],
    [12, -32, false, 0.8], [2, -38, true, 1.9], [-8, -32, false, 2.7],
    [46, 26, true, 0.3], [44, 38, false, 1.5], [26, 46, true, 2.4],
    [-18, 34, true, 0.9], [-12, 52, false, 1.1], [-64, -2, true, 2.0], [-64, 30, false, 0.6],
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
        <meshStandardMaterial color="#182836" roughness={0.94} />
      </mesh>

      {/* Main wet asphalt neighborhood */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[18, 0, 0]} receiveShadow>
        <planeGeometry args={[84, 134]} />
        <meshStandardMaterial
          map={textures.asphaltMap}
          roughnessMap={textures.asphaltRoughness}
          roughness={0.86}
          metalness={0.05}
        />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-63, 0, 0]} receiveShadow>
        <planeGeometry args={[16, 134]} />
        <meshStandardMaterial map={textures.asphaltMap} roughness={0.88} metalness={0.04} />
      </mesh>

      {/* Raised concrete canal seawall & curbs */}
      <mesh position={[-21.8, 0.08, -22]} receiveShadow castShadow>
        <boxGeometry args={[0.9, 0.28, 42]} />
        <meshStandardMaterial color="#3c4652" roughness={0.9} />
      </mesh>
      <mesh position={[-21.8, 0.08, 44]} receiveShadow castShadow>
        <boxGeometry args={[0.9, 0.28, 22]} />
        <meshStandardMaterial color="#3c4652" roughness={0.9} />
      </mesh>
      {/* East Depot & Community Shelter concrete aprons */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[38, 0.015, -39]} receiveShadow>
        <planeGeometry args={[22, 16]} />
        <meshStandardMaterial color="#333e4a" roughness={0.92} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[33, 0.015, 28]} receiveShadow>
        <planeGeometry args={[24, 18]} />
        <meshStandardMaterial color="#333e4a" roughness={0.92} />
      </mesh>

      {/* Road lane markings & crosswalk */}
      {[-36, -20, -4, 24, 38, 48].map((x) => (
        <mesh key={`lane-${x}`} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.025, -26]}>
          <planeGeometry args={[3.4, 0.25]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.68} transparent opacity={0.7} />
        </mesh>
      ))}
      {[-28, -26.8, -25.6, -24.4, -23.2].map((z) => (
        <mesh key={`cw-${z}`} rotation={[-Math.PI / 2, 0, 0]} position={[14, 0.03, z]}>
          <planeGeometry args={[2.2, 0.52]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.7} transparent opacity={0.76} />
        </mesh>
      ))}

      {/* West Canal & Shelter Slipway Water */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-39, -0.35, 0]} receiveShadow>
        <planeGeometry args={[34, 132]} />
        <meshStandardMaterial
          color="#0c5f78"
          normalMap={textures.waterNormalA}
          normalScale={new THREE.Vector2(0.52, 0.52)}
          roughness={0.2}
          metalness={0.42}
        />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-8, -0.35, 28]} receiveShadow>
        <planeGeometry args={[34, 12.2]} />
        <meshStandardMaterial
          color="#0c5f78"
          normalMap={textures.waterNormalB}
          normalScale={new THREE.Vector2(0.48, 0.48)}
          roughness={0.2}
          metalness={0.4}
        />
      </mesh>

      {/* Boat Launch / Pickup / Shelter Docks */}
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
        {[-10, 0, 10].map((px) => (
          <mesh key={px} position={[px, -0.45, 0]}>
            <cylinderGeometry args={[0.7, 0.85, 1.9, 10]} />
            <meshStandardMaterial color="#334155" roughness={0.88} />
          </mesh>
        ))}
      </group>

      {/* Authoritative Flooded Canal Road Water */}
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
          color="#166073"
          normalMap={textures.waterNormalA}
          normalScale={new THREE.Vector2(0.45, 0.45)}
          roughness={0.14}
          metalness={0.45}
          transparent
          opacity={Math.min(0.84, 0.25 + floodRoadLevel * 0.9)}
        />
      </mesh>

      {/* ALL Blender GLB Buildings (Depot Warehouse, Shelter, Houses, Apartments) */}
      {BUILDINGS.map((b) => (
        <GlbBuilding
          key={b.id}
          b={b}
          templates={{ house: houseTpl, apt: aptTpl, depot: depotTpl, shelter: shelterTpl }}
        />
      ))}

      {/* Blender Street Lamps + warm evening glow pools */}
      {lamps.map(([x, z, ry], i) => (
        <group key={`lamp-${i}`}>
          <GlbProp template={lampTpl} x={x} z={z} rotY={ry} targetHeight={5.6} />
          {i < 6 && <pointLight position={[x, 4.9, z]} intensity={6.2} distance={16} decay={1.8} color="#fbbf24" />}
        </group>
      ))}

      {/* Blender Coastal Trees & Palms */}
      {trees.map(([x, z, isPalm, ry], i) => (
        <GlbProp
          key={`tree-${i}`}
          template={isPalm ? palmTpl : treeTpl}
          x={x}
          z={z}
          rotY={ry}
          targetHeight={isPalm ? 7.6 : 5.6}
        />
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

      {/* Distant coastal skyline silhouettes */}
      {[
        [-105, -75, 22, 34, 18], [-78, -95, 26, 24, 20], [-20, -108, 30, 42, 22],
        [40, -102, 28, 30, 20], [95, -80, 22, 38, 22], [108, 10, 20, 28, 32],
        [98, 72, 24, 22, 24], [-102, 42, 20, 26, 28],
      ].map(([x, z, w, h, d], i) => (
        <mesh key={`sky-${i}`} position={[x!, h! / 2 - 0.5, z!]}>
          <boxGeometry args={[w!, h!, d!]} />
          <meshStandardMaterial color="#0f2030" roughness={0.95} />
        </mesh>
      ))}

      <MonsoonRain enabled={rainEnabled} />
    </group>
  );
}
