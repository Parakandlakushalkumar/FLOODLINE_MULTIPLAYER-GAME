import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { VehicleEntity } from '@v2shared/types';
import { fitCloneToGround, useGlbTemplate } from './useGlb';

export function RescueBoat({ boat }: { boat: VehicleEntity }) {
  const hullRef = useRef<THREE.Group | null>(null);
  const wakeRef = useRef<THREE.Mesh | null>(null);
  const boatTpl = useGlbTemplate('/assets/models/rescue_boat.glb');
  const meeraTpl = useGlbTemplate('/assets/models/civilian_meera.glb');

  const boatObj = useMemo(() => (boatTpl ? fitCloneToGround(boatTpl, { targetMaxSpan: 4.9 }) : null), [boatTpl]);
  const meeraObj = useMemo(() => (meeraTpl ? fitCloneToGround(meeraTpl, { targetHeight: 1.5 }) : null), [meeraTpl]);

  useFrame((state, delta) => {
    const t = state.clock.getElapsedTime();
    if (!hullRef.current) return;
    const s = Math.min(1, delta * 12);
    hullRef.current.position.x += (boat.x - hullRef.current.position.x) * s;
    hullRef.current.position.z += (boat.z - hullRef.current.position.z) * s;
    hullRef.current.position.y = -0.34 + Math.sin(t * 2.4) * 0.04;
    let diff = (boat.yaw - hullRef.current.rotation.y + Math.PI) % (Math.PI * 2);
    if (diff < 0) diff += Math.PI * 2;
    hullRef.current.rotation.y += (diff - Math.PI) * s;
    hullRef.current.rotation.x = Math.sin(t * 1.9) * 0.025 - boat.speed * 0.014;
    hullRef.current.rotation.z = Math.cos(t * 1.5) * 0.025 + boat.steer * 0.06;

    if (wakeRef.current) {
      const mat = wakeRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.min(0.65, Math.abs(boat.speed) * 0.09);
      wakeRef.current.scale.set(1 + Math.abs(boat.speed) * 0.05, 1 + Math.abs(boat.speed) * 0.12, 1);
    }
  });

  return (
    <group ref={hullRef} position={[boat.x, boat.y, boat.z]} rotation={[0, boat.yaw, 0]}>
      {boatObj && <primitive object={boatObj} />}
      <pointLight position={[0, 1.8, 1.8]} intensity={10} distance={18} color="#e0f2fe" />
      {boat.hasCivilian && meeraObj && (
        <group position={[0.3, 0.12, 0.72]}>
          <primitive object={meeraObj} />
        </group>
      )}
      <mesh ref={wakeRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, -3.2]}>
        <planeGeometry args={[2.3, 3.8]} />
        <meshBasicMaterial color="#e0f2fe" transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

export function UtilityTruck({ truck }: { truck: VehicleEntity }) {
  const rootRef = useRef<THREE.Group | null>(null);
  const truckTpl = useGlbTemplate('/assets/models/utility_truck.glb');
  const truckObj = useMemo(() => (truckTpl ? fitCloneToGround(truckTpl, { targetMaxSpan: 5.5 }) : null), [truckTpl]);

  useFrame((_, delta) => {
    if (!rootRef.current) return;
    const s = Math.min(1, delta * 14);
    rootRef.current.position.x += (truck.x - rootRef.current.position.x) * s;
    rootRef.current.position.y += (truck.y - rootRef.current.position.y) * s;
    rootRef.current.position.z += (truck.z - rootRef.current.position.z) * s;
    let diff = (truck.yaw - rootRef.current.rotation.y + Math.PI) % (Math.PI * 2);
    if (diff < 0) diff += Math.PI * 2;
    rootRef.current.rotation.y += (diff - Math.PI) * s;
  });

  return (
    <group ref={rootRef} position={[truck.x, truck.y, truck.z]} rotation={[0, truck.yaw, 0]}>
      {truckObj && <primitive object={truckObj} />}
      <pointLight position={[0, 1.3, 3.2]} intensity={8} distance={18} decay={1.8} color="#fef3c7" />
    </group>
  );
}
