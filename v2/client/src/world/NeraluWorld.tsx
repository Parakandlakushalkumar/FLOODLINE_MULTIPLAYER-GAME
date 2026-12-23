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
import { MonsoonWater } from './MonsoonWater';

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
  y = 0,
  z,
  rotY = 0,
  targetHeight,
  targetMaxSpan,
}: {
  template: THREE.Group | null;
  x: number;
  y?: number;
  z: number;
  rotY?: number;
  targetHeight?: number;
  targetMaxSpan?: number;
}) {
  const fitted = useMemo(
    () =>
      template
        ? fitCloneToGround(template, {
            targetHeight,
            targetMaxSpan,
          })
        : null,
    [template, targetHeight, targetMaxSpan],
  );
  return (
    <group position={[x, y, z]} rotation={[0, rotY, 0]}>
      {fitted && <primitive object={fitted} />}
    </group>
  );
}

function UtilityCables({ poles }: { poles: Array<[number, number]> }) {
  const lines = useMemo(() => {
    const mat = new THREE.LineBasicMaterial({ color: '#1f2c3a', transparent: true, opacity: 0.78 });
    const out: THREE.Line[] = [];
    for (let i = 0; i < poles.length - 1; i++) {
      const a = poles[i]!;
      const b = poles[i + 1]!;
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 30) continue;
      for (const offset of [-0.7, 0.7]) {
        const midX = (a[0] + b[0]) / 2 + offset * 0.25;
        const midZ = (a[1] + b[1]) / 2;
        const c = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(a[0] + offset, 7.05, a[1]),
          new THREE.Vector3(midX, 5.75, midZ),
          new THREE.Vector3(b[0] + offset, 7.05, b[1]),
        );
        const geo = new THREE.BufferGeometry().setFromPoints(c.getPoints(14));
        out.push(new THREE.Line(geo, mat));
      }
    }
    return out;
  }, [poles]);

  return (
    <group>
      {lines.map((ln, i) => (
        <primitive key={i} object={ln} />
      ))}
    </group>
  );
}

function MonsoonRain({ enabled }: { enabled: boolean }) {
  const ref = useRef<THREE.Points | null>(null);
  const count = 950;
  const positions = useMemo(() => {
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 124;
      arr[i * 3 + 1] = Math.random() * 36;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 124;
    }
    return arr;
  }, []);

  useFrame((_, delta) => {
    if (!enabled || !ref.current) return;
    const attr = ref.current.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const fall = Math.min(delta, 0.05) * 28;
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
      <pointsMaterial color="#bae6fd" size={0.12} transparent opacity={0.34} depthWrite={false} />
    </points>
  );
}

export function NeraluWorld({
  textures,
  floodRoadLevel,
  rainEnabled,
  retryKey = 0,
}: {
  textures: WorldTextures;
  floodRoadLevel: number;
  rainEnabled: boolean;
  retryKey?: number;
}) {
  const houseTpl = useGlbTemplate('/assets/models/coastal_house.glb', retryKey);
  const aptTpl = useGlbTemplate('/assets/models/coastal_apartment.glb', retryKey);
  const depotTpl = useGlbTemplate('/assets/models/depot_warehouse.glb', retryKey);
  const shelterTpl = useGlbTemplate('/assets/models/community_shelter.glb', retryKey);
  const lampTpl = useGlbTemplate('/assets/models/street_lamp.glb', retryKey);
  const treeTpl = useGlbTemplate('/assets/models/coastal_tree.glb', retryKey);
  const palmTpl = useGlbTemplate('/assets/models/coastal_palm.glb', retryKey);
  const bridgeTpl = useGlbTemplate('/assets/models/truss_bridge.glb', retryKey);
  const gaugeTpl = useGlbTemplate('/assets/models/flood_gauge.glb', retryKey);
  const rockTpl = useGlbTemplate('/assets/models/coastal_rock_cluster.glb', retryKey);
  const shrubTpl = useGlbTemplate('/assets/models/shore_shrub.glb', retryKey);
  const poleTpl = useGlbTemplate('/assets/models/power_pole.glb', retryKey);
  const sandbagTpl = useGlbTemplate('/assets/models/sandbag_wall.glb', retryKey);
  const culvertTpl = useGlbTemplate('/assets/models/culvert_drain.glb', retryKey);

  const bridgeObj = useMemo(
    () =>
      bridgeTpl
        ? fitCloneToGround(bridgeTpl, {
            stretch: [BRIDGE_ZONE.maxX - BRIDGE_ZONE.minX + 1.0, 6.2, BRIDGE_ZONE.maxZ - BRIDGE_ZONE.minZ + 0.6],
          })
        : null,
    [bridgeTpl],
  );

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

  const rocks: Array<[number, number, number, number]> = [
    [-21.5, -36, 0.3, 3.2], [-21.5, -6, 1.4, 2.8], [-21.5, 16, 2.1, 3.0],
    [-21.5, 36, 0.9, 2.5], [-56.2, -18, 1.8, 3.4], [-56.2, 8, 0.5, 3.1],
    [-56.2, 34, 2.6, 3.3], [-4.0, 21.8, 0.2, 2.2], [8.5, 22.0, 1.9, 2.4],
  ];

  const shrubs: Array<[number, number, number]> = [
    [-19.5, -33, 0.2], [-19.5, -4, 1.1], [-19.8, 14, 2.4], [-18.2, 37, 0.8],
    [13.5, -10.5, 1.5], [30.5, -13.5, 0.4], [28.0, 34.0, 2.1], [4.0, 35.5, 1.9],
    [-58.0, -24, 0.6], [-58.0, 12, 2.2], [-58.0, 38, 1.3],
  ];

  const powerPoles: Array<[number, number]> = [
    [13, -30], [34, -30], [49, -18], [49, 6], [13, 12], [-14, 12],
  ];

  const floodW = FLOOD_ROAD_ZONE.maxX - FLOOD_ROAD_ZONE.minX;
  const floodD = FLOOD_ROAD_ZONE.maxZ - FLOOD_ROAD_ZONE.minZ;

  return (
    <group>
      {/* Distant 300x300m coastal horizon ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.58, 0]} receiveShadow>
        <planeGeometry args={[300, 300]} />
        <meshStandardMaterial color="#12222d" roughness={0.95} />
      </mesh>

      {/* Main wet asphalt neighborhood */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[18, 0, 0]} receiveShadow>
        <planeGeometry args={[84, 134]} />
        <meshStandardMaterial
          map={textures.asphaltMap}
          roughnessMap={textures.asphaltRoughness}
          roughness={0.84}
          metalness={0.05}
        />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-63, 0, 0]} receiveShadow>
        <planeGeometry args={[16, 134]} />
        <meshStandardMaterial map={textures.asphaltMap} roughness={0.88} metalness={0.04} />
      </mesh>

      {/* Raised mossy embankments & canal seawalls */}
      <mesh position={[-21.8, 0.08, -22]} receiveShadow castShadow>
        <boxGeometry args={[1.0, 0.34, 42]} />
        <meshStandardMaterial color="#323e48" roughness={0.9} />
      </mesh>
      <mesh position={[-21.8, 0.08, 44]} receiveShadow castShadow>
        <boxGeometry args={[1.0, 0.34, 22]} />
        <meshStandardMaterial color="#323e48" roughness={0.9} />
      </mesh>
      <mesh position={[-56.2, 0.14, 0]} receiveShadow>
        <boxGeometry args={[1.2, 0.65, 130]} />
        <meshStandardMaterial color="#27323c" roughness={0.92} />
      </mesh>
      {/* East Depot & Community Shelter concrete aprons */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[38, 0.015, -39]} receiveShadow>
        <planeGeometry args={[22, 16]} />
        <meshStandardMaterial color="#323d48" roughness={0.92} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[33, 0.015, 28]} receiveShadow>
        <planeGeometry args={[24, 18]} />
        <meshStandardMaterial color="#323d48" roughness={0.92} />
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

      {/* Custom GLSL Depth-Dependent Flowing Water: West Canal & Shelter Slipway */}
      <MonsoonWater
        position={[-39, -0.34, 0]}
        size={[34.5, 132]}
        shallow="#1d858c"
        deep="#08364d"
        sky="#6499bf"
        flowSpeed={0.85}
      />
      <MonsoonWater
        position={[-8, -0.33, 28]}
        size={[34, 12.2]}
        shallow="#1b7e86"
        deep="#0a3c52"
        sky="#5d90b5"
        flowSpeed={0.45}
      />

      {/* Dynamic Authoritative Flooded Canal Road Water */}
      <MonsoonWater
        position={[(FLOOD_ROAD_ZONE.minX + FLOOD_ROAD_ZONE.maxX) / 2, floodRoadLevel, (FLOOD_ROAD_ZONE.minZ + FLOOD_ROAD_ZONE.maxZ) / 2]}
        size={[floodW, floodD]}
        shallow="#218a96"
        deep="#0e4a63"
        sky="#6fa5cc"
        opacity={Math.min(0.84, 0.34 + floodRoadLevel * 0.72)}
        flowSpeed={0.35}
        visible={floodRoadLevel > 0.04}
      />

      {/* Boat Launch / Pickup / Shelter Docks */}
      {[ANCHORS.boatLaunchDock, ANCHORS.civilianPickupDock, ANCHORS.shelterBoatDock].map((dock, idx) => (
        <group key={idx} position={[dock.x, 0.12, dock.z]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[4.8, 0.34, 6.2]} />
            <meshStandardMaterial color="#523e2f" roughness={0.88} />
          </mesh>
          {/* Mooring bollards */}
          {[-2.4, 2.4].map((dz) => (
            <mesh key={dz} position={[-2.0, 0.38, dz]} castShadow>
              <cylinderGeometry args={[0.14, 0.16, 0.56, 8]} />
              <meshStandardMaterial color="#2f241c" roughness={0.9} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Blender Steel Truss Bridge over the West Canal */}
      <group position={[(BRIDGE_ZONE.minX + BRIDGE_ZONE.maxX) / 2, -0.58, (BRIDGE_ZONE.minZ + BRIDGE_ZONE.maxZ) / 2]}>
        {bridgeObj && <primitive object={bridgeObj} />}
      </group>

      {/* Blender Yellow Flood Gauge Depth Posts */}
      <GlbProp template={gaugeTpl} x={10.2} y={-0.1} z={-1.5} rotY={Math.PI / 2} targetHeight={3.2} />
      <GlbProp template={gaugeTpl} x={-21.2} y={-0.1} z={-11.0} rotY={Math.PI / 2} targetHeight={3.2} />
      <GlbProp template={gaugeTpl} x={-22.4} y={-0.1} z={40.0} rotY={Math.PI / 2} targetHeight={3.0} />

      {/* Blender Drainage Culvert feeding West Canal */}
      <GlbProp template={culvertTpl} x={-21.3} y={-0.28} z={1.0} rotY={-Math.PI / 2} targetMaxSpan={4.0} />

      {/* Blender Flood-Defense Sandbag Walls */}
      <GlbProp template={sandbagTpl} x={11.8} z={-9.2} rotY={0} targetMaxSpan={3.4} />
      <GlbProp template={sandbagTpl} x={19.6} z={20.2} rotY={Math.PI / 2} targetMaxSpan={3.2} />
      <GlbProp template={sandbagTpl} x={9.2} z={-12.5} rotY={0.18} targetMaxSpan={3.2} />

      {/* Blender Shoreline Rock Clusters & Lush Ferns */}
      {rocks.map(([x, z, ry, span], i) => (
        <GlbProp key={`rock-${i}`} template={rockTpl} x={x} y={-0.22} z={z} rotY={ry} targetMaxSpan={span} />
      ))}
      {shrubs.map(([x, z, ry], i) => (
        <GlbProp key={`shrub-${i}`} template={shrubTpl} x={x} y={-0.02} z={z} rotY={ry} targetHeight={0.62} />
      ))}

      {/* Blender Power Poles + Sagging Overhead Cables */}
      {powerPoles.map(([x, z], i) => (
        <GlbProp key={`pole-${i}`} template={poleTpl} x={x} z={z} rotY={i % 2 === 0 ? 0 : Math.PI / 2} targetHeight={7.6} />
      ))}
      <UtilityCables poles={powerPoles} />

      {/* ALL Blender GLB Buildings */}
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
          {i < 6 && <pointLight position={[x, 4.9, z]} intensity={6.5} distance={16} decay={1.8} color="#fbbf24" />}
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
          targetHeight={isPalm ? 7.6 : 5.8}
        />
      ))}

      {/* Traffic Cones warning along flooded Canal Road edge */}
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
