import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { ANCHORS } from '@v2shared/constants';
import type { WorldSnapshot } from '@v2shared/types';
import { fitCloneToGround, useGlbTemplate } from './useGlb';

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

function CrateMesh({ template, x, y, z }: { template: THREE.Group | null; x: number; y: number; z: number }) {
  const fitted = useMemo(() => (template ? fitCloneToGround(template, { targetMaxSpan: 0.92 }) : null), [template]);
  return (
    <group position={[x, y, z]}>
      {fitted ? (
        <primitive object={fitted} />
      ) : (
        <mesh position={[0, 0.34, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.84, 0.66, 0.72]} />
          <meshStandardMaterial color="#b45309" roughness={0.78} />
        </mesh>
      )}
    </group>
  );
}

export function Interactables({ snapshot }: { snapshot: WorldSnapshot }) {
  const pumpRef = useRef<THREE.Group | null>(null);
  const pumpTpl = useGlbTemplate('/assets/models/pump_station.glb');
  const breakerTpl = useGlbTemplate('/assets/models/breaker_cabinet.glb');
  const crateTpl = useGlbTemplate('/assets/models/supply_crate.glb');
  const meeraTpl = useGlbTemplate('/assets/models/civilian_meera.glb');

  const pumpObj = useMemo(() => (pumpTpl ? fitCloneToGround(pumpTpl) : null), [pumpTpl]);
  const breakerObj = useMemo(() => (breakerTpl ? fitCloneToGround(breakerTpl) : null), [breakerTpl]);
  const meeraObj = useMemo(() => (meeraTpl ? fitCloneToGround(meeraTpl, { targetHeight: 1.65 }) : null), [meeraTpl]);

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
      {/* 1. Blender Pump Station */}
      <group position={[ANCHORS.pumpStation.x, 0, ANCHORS.pumpStation.z]}>
        <group ref={pumpRef}>{pumpObj && <primitive object={pumpObj} />}</group>
        <mesh position={[0.5, 1.55, 0]}>
          <sphereGeometry args={[0.14, 12, 12]} />
          <meshStandardMaterial
            color={snapshot.pumpActivated ? '#34d399' : '#fbbf24'}
            emissive={snapshot.pumpActivated ? '#10b981' : '#f59e0b'}
            emissiveIntensity={1.8}
          />
        </mesh>
        <pointLight
          position={[0.5, 1.9, 0]}
          intensity={snapshot.pumpActivated ? 6 : 4}
          distance={12}
          decay={1.8}
          color={snapshot.pumpActivated ? '#34d399' : '#fbbf24'}
        />
      </group>

      {/* 2. Blender Breaker Cabinet */}
      <group position={[ANCHORS.breakerCabinet.x, 0, ANCHORS.breakerCabinet.z]}>
        {breakerObj && <primitive object={breakerObj} />}
        <mesh position={[0, 1.92, 0]}>
          <sphereGeometry args={[0.11, 10, 10]} />
          <meshStandardMaterial
            color={snapshot.breakerRepaired ? '#34d399' : '#fb7185'}
            emissive={snapshot.breakerRepaired ? '#10b981' : '#e11d48'}
            emissiveIntensity={1.8}
          />
        </mesh>
        <pointLight
          position={[0, 2.2, 0.7]}
          intensity={snapshot.breakerRepaired ? 9 : 4}
          distance={14}
          color={snapshot.breakerRepaired ? '#34d399' : '#fb7185'}
        />
      </group>

      {/* Shelter Floodlights */}
      <pointLight
        position={[24, 6.4, 22]}
        intensity={snapshot.breakerRepaired ? 40 : 10}
        distance={34}
        color="#fef3c7"
      />

      {/* Shelter Drop-off Zone */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[ANCHORS.shelterDropoff.x, 0.04, ANCHORS.shelterDropoff.z]}>
        <planeGeometry args={[5.2, 4.2]} />
        <meshStandardMaterial color="#0f766e" roughness={0.85} transparent opacity={0.62} />
      </mesh>

      {/* 3. Blender Supply Crates */}
      {snapshot.crates.map((c) => (
        <CrateMesh key={c.id} template={crateTpl} x={c.x} y={c.y} z={c.z} />
      ))}

      {/* 4. Blender Civilian NPC (Meera) */}
      {snapshot.civilianState !== 'in_boat' && (
        <group position={[snapshot.civilianX, 0, snapshot.civilianZ]}>
          {meeraObj && <primitive object={meeraObj} />}
          {snapshot.civilianState === 'waiting' && (
            <pointLight position={[0.6, 2.0, 0]} intensity={12} distance={15} color="#fde68a" />
          )}
        </group>
      )}

      {beacon && <WaypointBeacon x={beacon.x} z={beacon.z} color={beacon.color} />}
    </group>
  );
}
