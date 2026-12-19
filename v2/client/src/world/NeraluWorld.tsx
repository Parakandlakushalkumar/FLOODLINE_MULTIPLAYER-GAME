import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  ANCHORS,
  BRIDGE_ZONE,
  BUILDINGS,
  FLOOD_ROAD_ZONE,
  type BuildingCollider,
} from '@v2shared/constants';
import type { WorldTextures } from './textures';

function useGlbTemplate(url: string): THREE.Group | null {
  const [template, setTemplate] = useState<THREE.Group | null>(null);
  useEffect(() => {
    let alive = true;
    new GLTFLoader().loadAsync(url).then((gltf) => {
      if (!alive) return;
      const root = gltf.scene;
      root.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      setTemplate(root);
    }).catch(() => {});
    return () => {
      alive = false;
    };
  }, [url]);
  return template;
}

function BlenderBuildingInstance({
  b,
  houseTemplate,
  aptTemplate,
}: {
  b: BuildingCollider;
  houseTemplate: THREE.Group | null;
  aptTemplate: THREE.Group | null;
}) {
  const source = b.floors >= 3 || b.style === 'depot' || b.style === 'shelter' ? aptTemplate : houseTemplate;
  const cloned = useMemo(() => {
    if (!source) return null;
    const obj = source.clone(true);
    const box = new THREE.Box3().setFromObject(obj);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const sx = b.w / Math.max(0.1, size.x);
    const sy = b.h / Math.max(0.1, size.y);
    const sz = b.d / Math.max(0.1, size.z);
    obj.scale.set(sx, sy, sz);
    obj.position.set(-center.x * sx, -box.min.y * sy, -center.z * sz);
    return obj;
  }, [source, b.w, b.h, b.d]);

  return (
    <group position={[b.x, 0, b.z]}>
      {cloned ? (
        <primitive object={cloned} />
      ) : (
        <mesh position={[0, b.h / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[b.w, b.h, b.d]} />
          <meshStandardMaterial color="#475569" roughness={0.85} />
        </mesh>
      )}
    </group>
  );
}

function CoastalTree({ x, z, variant }: { x: number; z: number; variant: number }) {
  return (
    <group position={[x, 0, z]}>
      {/* Slightly curved segmented trunk */}
      <mesh position={[0, 1.35, 0]} rotation={[0.04 * (variant % 2 ? 1 : -1), 0, 0.05]} castShadow>
        <cylinderGeometry args={[0.16, 0.28, 2.75, 8]} />
        <meshStandardMaterial color="#4d3b2c" roughness={0.92} />
      </mesh>
      {/* Multi-cluster layered coastal canopy (no lollipop spheres!) */}
      <group position={[0.12, 3.1, 0]}>
        <mesh position={[0, 0.5, 0]} castShadow>
          <icosahedronGeometry args={[1.15, 0]} />
          <meshStandardMaterial color="#1f4f42" roughness={0.86} />
        </mesh>
        <mesh position={[-0.75, 0.15, 0.45]} castShadow>
          <icosahedronGeometry args={[0.82, 0]} />
          <meshStandardMaterial color="#245d4a" roughness={0.88} />
        </mesh>
        <mesh position={[0.72, 0.18, -0.35]} castShadow>
          <icosahedronGeometry args={[0.78, 0]} />
          <meshStandardMaterial color="#1b463b" roughness={0.88} />
        </mesh>
        <mesh position={[0.15, 0.2, 0.85]} castShadow>
          <icosahedronGeometry args={[0.7, 0]} />
          <meshStandardMaterial color="#28634d" roughness={0.86} />
        </mesh>
      </group>
    </group>
  );
}

function StreetLamp({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 2.6, 0]} castShadow>
        <cylinderGeometry args={[0.065, 0.095, 5.2, 8]} />
        <meshStandardMaterial color="#334155" metalness={0.62} roughness={0.38} />
      </mesh>
      <mesh position={[0, 5.25, 0.45]}>
        <boxGeometry args={[0.28, 0.12, 0.95]} />
        <meshStandardMaterial color="#475569" metalness={0.5} />
      </mesh>
      <mesh position={[0, 5.15, 0.78]}>
        <boxGeometry args={[0.24, 0.08, 0.44]} />
        <meshStandardMaterial color="#fef9c3" emissive="#fde68a" emissiveIntensity={2.0} />
      </mesh>
    </group>
  );
}

function MonsoonRain({ enabled }: { enabled: boolean }) {
  const ref = useRef<THREE.Points | null>(null);
  const count = 850;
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
      <pointsMaterial color="#bae6fd" size={0.13} transparent opacity={0.32} depthWrite={false} />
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
  const houseTemplate = useGlbTemplate('/assets/models/coastal_house.glb');
  const aptTemplate = useGlbTemplate('/assets/models/coastal_apartment.glb');

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    textures.waterNormalA.offset.x += dt * 0.08;
    textures.waterNormalA.offset.y += dt * 0.14;
    textures.waterNormalB.offset.x -= dt * 0.06;
    textures.waterNormalB.offset.y += dt * 0.1;
  });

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
      {/* Distant 300x300m coastal ground */}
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
          roughness={0.68}
          metalness={0.14}
        />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-63, 0, 0]} receiveShadow>
        <planeGeometry args={[16, 134]} />
        <meshStandardMaterial map={textures.asphaltMap} roughness={0.78} />
      </mesh>

      {/* Road markings & crosswalk */}
      {[-36, -20, -4, 12, 28, 44].map((x) => (
        <mesh key={`lane-${x}`} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.025, -26]}>
          <planeGeometry args={[3.4, 0.25]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.6} transparent opacity={0.7} />
        </mesh>
      ))}
      {[-28, -26.8, -25.6, -24.4, -23.2].map((z) => (
        <mesh key={`cw-${z}`} rotation={[-Math.PI / 2, 0, 0]} position={[14, 0.03, z]}>
          <planeGeometry args={[2.2, 0.52]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.65} transparent opacity={0.75} />
        </mesh>
      ))}

      {/* West Canal & Shelter Slipway */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-39, -0.35, 0]} receiveShadow>
        <planeGeometry args={[34, 132]} />
        <meshStandardMaterial
          color="#0e5063"
          normalMap={textures.waterNormalA}
          normalScale={new THREE.Vector2(0.55, 0.55)}
          roughness={0.2}
          metalness={0.42}
        />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-8, -0.35, 28]} receiveShadow>
        <planeGeometry args={[34, 12.2]} />
        <meshStandardMaterial
          color="#0e5063"
          normalMap={textures.waterNormalB}
          normalScale={new THREE.Vector2(0.5, 0.5)}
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

      {/* Authoritative Flooded Canal Road Water Plane */}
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
          roughness={0.18}
          metalness={0.35}
          transparent
          opacity={Math.min(0.84, 0.25 + floodRoadLevel * 0.9)}
        />
      </mesh>

      {/* Blender-authored GLB Modular Buildings */}
      {BUILDINGS.map((b) => (
        <BlenderBuildingInstance key={b.id} b={b} houseTemplate={houseTemplate} aptTemplate={aptTemplate} />
      ))}

      {lamps.map(([x, z], i) => (
        <StreetLamp key={i} x={x} z={z} />
      ))}
      {trees.map(([x, z], i) => (
        <CoastalTree key={i} x={x} z={z} variant={i} />
      ))}

      {/* Traffic Cones */}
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

      {/* Distant coastal skyline */}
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
