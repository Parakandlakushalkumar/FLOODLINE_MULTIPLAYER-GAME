import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { ANCHORS } from '@v2shared/constants';
import type { WorldSnapshot } from '@v2shared/types';

function WaypointBeacon({ x, z, color, label }: { x: number; z: number; color: string; label?: string }) {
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
    <group position={[x, 0.08, z]} name={label}>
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
  const pumpRotorRef = useRef<THREE.Mesh | null>(null);

  useFrame((_, delta) => {
    if (pumpRotorRef.current && snapshot.pumpActivated) {
      pumpRotorRef.current.rotation.z += Math.min(delta, 0.05) * 9;
    }
  });

  // Determine single active objective beacon for clarity (Section 02)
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
      {/* 1. Portable Pump Station */}
      <group position={[ANCHORS.pumpStation.x, 0, ANCHORS.pumpStation.z]}>
        {/* Concrete curb pad */}
        <mesh position={[0, 0.12, 0]} receiveShadow castShadow>
          <boxGeometry args={[2.6, 0.24, 2.2]} />
          <meshStandardMaterial color="#64748b" roughness={0.85} />
        </mesh>
        {/* Main yellow/amber generator-pump housing */}
        <mesh position={[0, 0.72, 0]} castShadow>
          <boxGeometry args={[1.65, 0.96, 1.05]} />
          <meshStandardMaterial color="#d97706" roughness={0.42} metalness={0.3} />
        </mesh>
        {/* Protective steel frame bars */}
        <mesh position={[0, 1.24, 0]}>
          <boxGeometry args={[1.76, 0.08, 1.15]} />
          <meshStandardMaterial color="#1e293b" metalness={0.65} roughness={0.4} />
        </mesh>
        {/* Valve wheel */}
        <mesh ref={pumpRotorRef} position={[0, 0.75, 0.58]}>
          <torusGeometry args={[0.26, 0.045, 8, 18]} />
          <meshStandardMaterial color={snapshot.pumpActivated ? '#34d399' : '#f43f5e'} roughness={0.4} metalness={0.4} />
        </mesh>
        {/* Intake hose stretching into flooded Canal Road */}
        <mesh position={[-2.2, 0.22, 0.2]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.14, 0.14, 3.2, 10]} />
          <meshStandardMaterial color="#0f172a" roughness={0.78} />
        </mesh>
        {/* Status beacon light */}
        <mesh position={[0.55, 1.4, 0]}>
          <sphereGeometry args={[0.14, 12, 12]} />
          <meshStandardMaterial
            color={snapshot.pumpActivated ? '#34d399' : '#fbbf24'}
            emissive={snapshot.pumpActivated ? '#10b981' : '#f59e0b'}
            emissiveIntensity={1.6}
          />
        </mesh>
        <pointLight
          position={[0.55, 1.8, 0]}
          intensity={snapshot.pumpActivated ? 4 : 2.5}
          distance={8}
          color={snapshot.pumpActivated ? '#34d399' : '#fbbf24'}
        />
      </group>

      {/* 2. Breaker Cabinet (Shelter Lights Repair) */}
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
          intensity={snapshot.breakerRepaired ? 5 : 2.4}
          distance={10}
          color={snapshot.breakerRepaired ? '#34d399' : '#fb7185'}
        />
      </group>

      {/* Shelter Floodlights (activated when breaker is repaired!) */}
      <pointLight
        position={[24, 6.2, 22]}
        intensity={snapshot.breakerRepaired ? 28 : 5}
        distance={26}
        color="#fef3c7"
      />

      {/* Shelter Drop-off Mat */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[ANCHORS.shelterDropoff.x, 0.04, ANCHORS.shelterDropoff.z]}>
        <planeGeometry args={[5.2, 4.2]} />
        <meshStandardMaterial color="#0f766e" roughness={0.85} transparent opacity={0.62} />
      </mesh>

      {/* 3. Supply Crates */}
      {snapshot.crates.map((c) => (
        <group key={c.id} position={[c.x, c.y + 0.36, c.z]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.85, 0.68, 0.72]} />
            <meshStandardMaterial color="#b45309" roughness={0.72} />
          </mesh>
          <mesh position={[0, 0, 0]}>
            <boxGeometry args={[0.88, 0.14, 0.75]} />
            <meshStandardMaterial color="#fde68a" roughness={0.5} />
          </mesh>
          <mesh position={[0, 0.35, 0]}>
            <boxGeometry args={[0.3, 0.04, 0.3]} />
            <meshStandardMaterial color="#10b981" emissive="#059669" emissiveIntensity={0.5} />
          </mesh>
        </group>
      ))}

      {/* 4. Fictional Civilian NPC (Meera) waiting safely or rescued at Shelter */}
      {snapshot.civilianState !== 'in_boat' && (
        <group position={[snapshot.civilianX, 0, snapshot.civilianZ]}>
          {/* Grounded adult civilian silhouette with safe warm teal/amber shawl */}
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
          {/* Warm rescue lantern next to waiting spot */}
          {snapshot.civilianState === 'waiting' && (
            <pointLight position={[0.6, 1.8, 0]} intensity={7} distance={12} color="#fde68a" />
          )}
        </group>
      )}

      {/* Single Primary Mission Waypoint Beacon */}
      {beacon && <WaypointBeacon x={beacon.x} z={beacon.z} color={beacon.color} />}
    </group>
  );
}
