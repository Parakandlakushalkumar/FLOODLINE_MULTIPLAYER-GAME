import { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ANCHORS } from '@v2shared/constants';
import type { WorldSnapshot } from '@v2shared/types';

function WaypointBeacon({ x, z, color }: { x: number; z: number; color: string }) {
  const ringRef = useRef<THREE.Mesh | null>(null);
  const beamRef = useRef<THREE.Mesh | null>(null);

  useFrame((state) => {
    const t = state.clock.getElapsedTime();
    if (ringRef.current) {
      const s = 1 + Math.sin(t * 3.2) * 0.14;
      ringRef.current.scale.set(s, s, s);
    }
    if (beamRef.current) {
      beamRef.current.position.y = 4.2 + Math.sin(t * 2.1) * 0.35;
    }
  });

  return (
    <group position={[x, 0.08, z]}>
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.15, 1.48, 28]} />
        <meshBasicMaterial color={color} transparent opacity={0.85} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={beamRef} position={[0, 4.2, 0]}>
        <cylinderGeometry args={[0.14, 0.32, 7.5, 12, 1, true]} />
        <meshBasicMaterial color={color} transparent opacity={0.18} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

export function Interactables({ snapshot }: { snapshot: WorldSnapshot }) {
  const pumpRef = useRef<THREE.Group | null>(null);
  const [pumpGlb, setPumpGlb] = useState<THREE.Group | null>(null);

  useEffect(() => {
    let alive = true;
    new GLTFLoader().loadAsync('/assets/models/pump_station.glb').then((gltf) => {
      if (!alive) return;
      const root = gltf.scene;
      const box = new THREE.Box3().setFromObject(root);
      const center = new THREE.Vector3();
      box.getCenter(center);
      root.position.set(-center.x, -box.min.y, -center.z);
      root.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      setPumpGlb(root);
    }).catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useFrame((state) => {
    if (pumpRef.current && snapshot.pumpActivated) {
      pumpRef.current.position.y = Math.sin(state.clock.getElapsedTime() * 42) * 0.014;
    }
  });

  let beacon: { x: number; z: number; color: string } | null = null;
  if (snapshot.missionIndex === 0 && !snapshot.pumpActivated) {
    beacon = { x: ANCHORS.pumpStation.x, z: ANCHORS.pumpStation.z, color: '#38bdf8' };
  } else if (snapshot.missionIndex === 1) {
    const carrying = snapshot.players.some((p) => p.carryingCrateId !== null);
    const inTruck = snapshot.vehicles.truck.cargoCrateIds.length > 0;
    const ground = snapshot.crates.find((c) => c.state === 'ground');
    if (carrying || inTruck) {
      beacon = { x: ANCHORS.shelterDropoff.x, z: ANCHORS.shelterDropoff.z, color: '#34d399' };
    } else if (ground) {
      beacon = { x: ground.x, z: ground.z, color: '#f59e0b' };
    }
  } else if (snapshot.missionIndex === 2) {
    if (snapshot.civilianState === 'waiting') {
      beacon = { x: ANCHORS.civilianPickupDock.x, z: ANCHORS.civilianPickupDock.z, color: '#a78bfa' };
    } else if (snapshot.civilianState === 'in_boat') {
      beacon = { x: ANCHORS.shelterBoatDock.x, z: ANCHORS.shelterBoatDock.z, color: '#34d399' };
    }
  }

  return (
    <group>
      {/* 1. Blender-authored Pump Station */}
      <group position={[ANCHORS.pumpStation.x, 0, ANCHORS.pumpStation.z]}>
        <group ref={pumpRef}>{pumpGlb && <primitive object={pumpGlb} />}</group>
        <mesh position={[0.5, 1.55, 0]}>
          <sphereGeometry args={[0.14, 12, 12]} />
          <meshStandardMaterial
            color={snapshot.pumpActivated ? '#34d399' : '#fbbf24'}
            emissive={snapshot.pumpActivated ? '#10b981' : '#f59e0b'}
            emissiveIntensity={1.6}
          />
        </mesh>
        <pointLight
          position={[0.5, 1.9, 0]}
          intensity={snapshot.pumpActivated ? 8 : 5}
          distance={12}
          color={snapshot.pumpActivated ? '#34d399' : '#fbbf24'}
        />
      </group>

      {/* 2. Breaker Cabinet */}
      <group position={[ANCHORS.breakerCabinet.x, 0, ANCHORS.breakerCabinet.z]}>
        <mesh position={[0, 0.1, 0]} receiveShadow>
          <boxGeometry args={[1.6, 0.2, 1.2]} />
          <meshStandardMaterial color="#475569" roughness={0.85} />
        </mesh>
        <mesh position={[0, 1.05, 0]} castShadow>
          <boxGeometry args={[1.15, 1.75, 0.65]} />
          <meshStandardMaterial color="#334155" roughness={0.5} metalness={0.55} />
        </mesh>
        <mesh position={[0, 1.2, 0.34]}>
          <boxGeometry args={[0.68, 0.68, 0.04]} />
          <meshStandardMaterial
            color={snapshot.breakerRepaired ? '#059669' : '#991b1b'}
            emissive={snapshot.breakerRepaired ? '#10b981' : '#ef4444'}
            emissiveIntensity={0.9}
          />
        </mesh>
        <pointLight
          position={[0, 2.1, 0.6]}
          intensity={snapshot.breakerRepaired ? 8 : 4}
          distance={12}
          color={snapshot.breakerRepaired ? '#34d399' : '#fb7185'}
        />
      </group>

      {/* Shelter Floodlights */}
      <pointLight
        position={[24, 6.2, 22]}
        intensity={snapshot.breakerRepaired ? 36 : 8}
        distance={30}
        color="#fef3c7"
      />

      {/* Shelter Drop-off Pad */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[ANCHORS.shelterDropoff.x, 0.04, ANCHORS.shelterDropoff.z]}>
        <planeGeometry args={[5.2, 4.2]} />
        <meshStandardMaterial color="#0f766e" roughness={0.85} transparent opacity={0.62} />
      </mesh>

      {/* 3. Supply Crates */}
      {snapshot.crates.map((c) => (
        <group key={c.id} position={[c.x, c.y + 0.34, c.z]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.84, 0.66, 0.72]} />
            <meshStandardMaterial color="#b45309" roughness={0.72} />
          </mesh>
          <mesh position={[0, 0, 0]}>
            <boxGeometry args={[0.87, 0.14, 0.75]} />
            <meshStandardMaterial color="#fde68a" roughness={0.5} />
          </mesh>
          <mesh position={[0, 0.35, 0]}>
            <boxGeometry args={[0.3, 0.04, 0.3]} />
            <meshStandardMaterial color="#10b981" emissive="#059669" emissiveIntensity={0.5} />
          </mesh>
        </group>
      ))}

      {/* 4. Civilian NPC (Meera) */}
      {snapshot.civilianState !== 'in_boat' && (
        <group position={[snapshot.civilianX, 0, snapshot.civilianZ]}>
          <mesh position={[0, 0.42, 0]} castShadow>
            <cylinderGeometry args={[0.18, 0.24, 0.84, 12]} />
            <meshStandardMaterial color="#334155" roughness={0.8} />
          </mesh>
          <mesh position={[0, 1.08, 0]} castShadow>
            <capsuleGeometry args={[0.21, 0.44, 6, 12]} />
            <meshStandardMaterial color="#a78bfa" roughness={0.78} />
          </mesh>
          <mesh position={[0, 1.56, 0]} castShadow>
            <sphereGeometry args={[0.17, 14, 14]} />
            <meshStandardMaterial color="#c08b6a" roughness={0.68} />
          </mesh>
          {snapshot.civilianState === 'waiting' && (
            <pointLight position={[0.6, 1.8, 0]} intensity={10} distance={14} color="#fde68a" />
          )}
        </group>
      )}

      {beacon && <WaypointBeacon x={beacon.x} z={beacon.z} color={beacon.color} />}
    </group>
  );
}
