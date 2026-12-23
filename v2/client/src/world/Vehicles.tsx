import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { VehicleEntity } from '@v2shared/types';
import { fitCloneToGround, useGlbTemplate } from './useGlb';

/**
 * Rescue Boat — canonical GLB forward = +Z (matching server yaw).
 * Outboard motor, spinning propeller, V-wake foam ribbons, and bow spray sit at -Z / +Z correctly.
 */
export function RescueBoat({ boat, retryKey = 0 }: { boat: VehicleEntity; retryKey?: number }) {
  const hullRef = useRef<THREE.Group | null>(null);
  const wakeLRef = useRef<THREE.Mesh | null>(null);
  const wakeRRef = useRef<THREE.Mesh | null>(null);
  const splashRef = useRef<THREE.Points | null>(null);

  const boatTpl = useGlbTemplate('/assets/models/rescue_boat.glb', retryKey);
  const meeraTpl = useGlbTemplate('/assets/models/civilian_meera.glb', retryKey);

  const { obj: boatObj, propNode } = useMemo(() => {
    if (!boatTpl) return { obj: null, propNode: null as THREE.Object3D | null };
    const clone = fitCloneToGround(boatTpl, { targetMaxSpan: 5.0, preservePivot: true });
    let prop: THREE.Object3D | null = null;
    clone.traverse((o) => {
      if (o.name === 'Boat_Prop') prop = o;
    });
    return { obj: clone, propNode: prop };
  }, [boatTpl]);

  const meeraObj = useMemo(() => (meeraTpl ? fitCloneToGround(meeraTpl, { targetHeight: 1.48 }) : null), [meeraTpl]);

  // Splash particle burst behind prop
  const splashPositions = useMemo(() => {
    const arr = new Float32Array(28 * 3);
    for (let i = 0; i < 28; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 0.9;
      arr[i * 3 + 1] = Math.random() * 0.65;
      arr[i * 3 + 2] = -2.3 - Math.random() * 1.4;
    }
    return arr;
  }, []);

  useFrame((state, delta) => {
    const t = state.clock.getElapsedTime();
    const dt = Math.min(delta, 0.05);
    if (!hullRef.current) return;

    const s = Math.min(1, dt * 12);
    hullRef.current.position.x += (boat.x - hullRef.current.position.x) * s;
    hullRef.current.position.z += (boat.z - hullRef.current.position.z) * s;
    const targetY = -0.34 + Math.sin(t * 2.2) * 0.04;
    hullRef.current.position.y += (targetY - hullRef.current.position.y) * s;

    let diff = (boat.yaw - hullRef.current.rotation.y + Math.PI) % (Math.PI * 2);
    if (diff < 0) diff += Math.PI * 2;
    hullRef.current.rotation.y += (diff - Math.PI) * s;

    // Server-driven dynamic buoyancy pitch & turn banking roll
    const targetPitch = boat.pitch ?? Math.sin(t * 1.8) * 0.025;
    const targetRoll = boat.roll ?? Math.cos(t * 1.45) * 0.025;
    hullRef.current.rotation.x += (targetPitch - hullRef.current.rotation.x) * s;
    hullRef.current.rotation.z += (targetRoll - hullRef.current.rotation.z) * s;

    // Spin outboard propeller at stern (-Z)
    if (propNode) {
      propNode.rotation.z = -(boat.wheelRot ?? t * 4.0);
    }

    // Dynamic V-wake foam ribbons trailing behind the STERN (-Z)
    const speedMag = Math.abs(boat.speed);
    const wakeOpacity = Math.min(0.68, speedMag * 0.095);
    for (const ref of [wakeLRef, wakeRRef]) {
      if (!ref.current) continue;
      const mat = ref.current.material as THREE.MeshBasicMaterial;
      mat.opacity = wakeOpacity;
      ref.current.scale.set(1 + speedMag * 0.06, 1 + speedMag * 0.16, 1);
    }

    // Animated stern spray particles
    if (splashRef.current) {
      const mat = splashRef.current.material as THREE.PointsMaterial;
      mat.opacity = Math.min(0.75, speedMag * 0.11);
      const attr = splashRef.current.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let i = 0; i < 28; i++) {
        const yIdx = i * 3 + 1;
        const zIdx = i * 3 + 2;
        arr[yIdx] = ((arr[yIdx] ?? 0) + dt * (0.9 + speedMag * 0.14)) % 0.72;
        arr[zIdx] = -2.2 - ((Math.abs(arr[zIdx] ?? 0) - 2.2 + dt * (1.8 + speedMag * 0.35)) % 1.9);
      }
      attr.needsUpdate = true;
    }
  });

  return (
    <group ref={hullRef} position={[boat.x, boat.y, boat.z]} rotation={[0, boat.yaw, 0]}>
      {boatObj && <primitive object={boatObj} />}
      {/* Forward bow spotlight shines along +Z */}
      <pointLight position={[0, 1.35, 2.5]} intensity={10} distance={18} decay={1.8} color="#e0f2fe" />
      {boat.hasCivilian && meeraObj && (
        <group position={[0.32, 0.12, 0.65]}>
          <primitive object={meeraObj} />
        </group>
      )}
      {/* V-Wake Foam behind stern (-Z) */}
      <mesh ref={wakeLRef} rotation={[-Math.PI / 2, 0, -0.34]} position={[0.92, 0.08, -3.55]}>
        <planeGeometry args={[0.72, 3.6]} />
        <meshBasicMaterial color="#e0f2fe" transparent opacity={0} depthWrite={false} />
      </mesh>
      <mesh ref={wakeRRef} rotation={[-Math.PI / 2, 0, 0.34]} position={[-0.92, 0.08, -3.55]}>
        <planeGeometry args={[0.72, 3.6]} />
        <meshBasicMaterial color="#e0f2fe" transparent opacity={0} depthWrite={false} />
      </mesh>
      {/* Prop splash spray */}
      <points ref={splashRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[splashPositions, 3]} />
        </bufferGeometry>
        <pointsMaterial color="#e0f2fe" size={0.14} transparent opacity={0} depthWrite={false} />
      </points>
    </group>
  );
}

/**
 * Utility Truck — canonical GLB forward = +Z (matching server yaw).
 * Animates independent suspension body pitch/roll, 4 spinning wheels, front steering angle,
 * dynamic red brake lights, and forward (+Z) headlights.
 */
export function UtilityTruck({ truck, retryKey = 0 }: { truck: VehicleEntity; retryKey?: number }) {
  const rootRef = useRef<THREE.Group | null>(null);
  const truckTpl = useGlbTemplate('/assets/models/utility_truck.glb', retryKey);

  const rig = useMemo(() => {
    if (!truckTpl) return null;
    const obj = fitCloneToGround(truckTpl, { targetMaxSpan: 5.5, preservePivot: true });
    const bodyRef: { current: THREE.Object3D | null } = { current: null };
    const frontWheels: THREE.Object3D[] = [];
    const rearWheels: THREE.Object3D[] = [];
    const brakeMats: THREE.MeshStandardMaterial[] = [];

    obj.traverse((o) => {
      if (o.name === 'Truck_Body') bodyRef.current = o;
      else if (o.name === 'Wheel_FL' || o.name === 'Wheel_FR') frontWheels.push(o);
      else if (o.name === 'Wheel_RL' || o.name === 'Wheel_RR') rearWheels.push(o);
      else if ((o.name === 'Brake_L' || o.name === 'Brake_R') && (o as THREE.Mesh).isMesh) {
        const m = ((o as THREE.Mesh).material as THREE.MeshStandardMaterial).clone();
        (o as THREE.Mesh).material = m;
        brakeMats.push(m);
      }
    });
    return { obj, body: bodyRef.current, frontWheels, rearWheels, brakeMats };
  }, [truckTpl]);

  useFrame((_, delta) => {
    if (!rootRef.current) return;
    const dt = Math.min(delta, 0.05);
    const s = Math.min(1, dt * 14);

    rootRef.current.position.x += (truck.x - rootRef.current.position.x) * s;
    rootRef.current.position.y += (truck.y - rootRef.current.position.y) * s;
    rootRef.current.position.z += (truck.z - rootRef.current.position.z) * s;

    let diff = (truck.yaw - rootRef.current.rotation.y + Math.PI) % (Math.PI * 2);
    if (diff < 0) diff += Math.PI * 2;
    rootRef.current.rotation.y += (diff - Math.PI) * s;

    if (rig) {
      // Independent cab/bed suspension squat, nose-dive, and cornering roll
      if (rig.body) {
        rig.body.rotation.x += ((truck.pitch ?? 0) - rig.body.rotation.x) * s;
        rig.body.rotation.z += ((truck.roll ?? 0) - rig.body.rotation.z) * s;
      }
      // Spin all 4 wheels around X axis (+rotation.x rolls forward along +Z!)
      const spin = truck.wheelRot ?? 0;
      // Front wheel steer angle around Y (+Y turns LEFT for A/-1 -> -steer * 0.48)
      const steerAngle = -truck.steer * 0.48;
      for (const w of rig.frontWheels) {
        w.rotation.order = 'YXZ';
        w.rotation.y = steerAngle;
        w.rotation.x = spin;
      }
      for (const w of rig.rearWheels) {
        w.rotation.x = spin;
      }
      // Brighten emissive brake lights on S/brake
      const emitStrength = truck.braking ? 6.5 : 1.4;
      for (const bm of rig.brakeMats) {
        bm.emissiveIntensity = emitStrength;
      }
    }
  });

  return (
    <group ref={rootRef} position={[truck.x, truck.y, truck.z]} rotation={[0, truck.yaw, 0]}>
      {rig && <primitive object={rig.obj} />}
      {/* Forward headlights shine strictly ahead along +Z */}
      <pointLight position={[0, 1.25, 3.25]} intensity={11} distance={20} decay={1.7} color="#fef3c7" />
      {truck.braking && <pointLight position={[0, 1.0, -3.1]} intensity={6} distance={8} color="#fb7185" />}
    </group>
  );
}
