import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { VehicleEntity } from '@v2shared/types';

export function RescueBoat({ boat }: { boat: VehicleEntity }) {
  const hullRef = useRef<THREE.Group | null>(null);
  const wakeRef = useRef<THREE.Mesh | null>(null);

  useFrame((state, delta) => {
    const t = state.clock.getElapsedTime();
    if (!hullRef.current) return;
    const s = Math.min(1, delta * 12);
    hullRef.current.position.x += (boat.x - hullRef.current.position.x) * s;
    hullRef.current.position.z += (boat.z - hullRef.current.position.z) * s;
    hullRef.current.position.y = boat.y + Math.sin(t * 2.4) * 0.05;
    let diff = (boat.yaw - hullRef.current.rotation.y + Math.PI) % (Math.PI * 2);
    if (diff < 0) diff += Math.PI * 2;
    hullRef.current.rotation.y += (diff - Math.PI) * s;
    // Cosmetic pitch/roll reacting gently to speed & steering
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
      {/* Main rigid deck floor */}
      <mesh position={[0, 0.16, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.1, 0.34, 4.4]} />
        <meshStandardMaterial color="#334155" roughness={0.62} />
      </mesh>
      {/* Inflatable rescue side pontoons */}
      <mesh position={[-1.05, 0.36, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <capsuleGeometry args={[0.32, 3.8, 8, 14]} />
        <meshStandardMaterial color="#ea580c" roughness={0.44} />
      </mesh>
      <mesh position={[1.05, 0.36, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <capsuleGeometry args={[0.32, 3.8, 8, 14]} />
        <meshStandardMaterial color="#ea580c" roughness={0.44} />
      </mesh>
      {/* Bow bumper */}
      <mesh position={[0, 0.38, 2.15]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <capsuleGeometry args={[0.3, 1.55, 8, 12]} />
        <meshStandardMaterial color="#f97316" roughness={0.44} />
      </mesh>
      {/* Seating benches */}
      <mesh position={[0, 0.38, -0.5]}>
        <boxGeometry args={[1.65, 0.18, 0.55]} />
        <meshStandardMaterial color="#1e293b" roughness={0.75} />
      </mesh>
      <mesh position={[0, 0.38, 0.85]}>
        <boxGeometry args={[1.65, 0.18, 0.55]} />
        <meshStandardMaterial color="#1e293b" roughness={0.75} />
      </mesh>
      {/* Outboard motor & navigation light */}
      <mesh position={[0, 0.45, -2.35]} castShadow>
        <boxGeometry args={[0.48, 0.72, 0.42]} />
        <meshStandardMaterial color="#0f172a" roughness={0.4} metalness={0.5} />
      </mesh>
      <mesh position={[0, 1.05, -2.1]}>
        <cylinderGeometry args={[0.04, 0.04, 0.9, 8]} />
        <meshStandardMaterial color="#64748b" metalness={0.6} />
      </mesh>
      <mesh position={[0, 1.52, -2.1]}>
        <sphereGeometry args={[0.09, 10, 10]} />
        <meshStandardMaterial color="#fef08a" emissive="#facc15" emissiveIntensity={1.6} />
      </mesh>
      <pointLight position={[0, 1.65, 1.8]} intensity={6} distance={14} color="#e0f2fe" />
      {/* Civilian seated passenger inside boat */}
      {boat.hasCivilian && (
        <group position={[0.35, 0.48, 0.8]}>
          <mesh position={[0, 0.38, 0]}>
            <capsuleGeometry args={[0.18, 0.38, 6, 10]} />
            <meshStandardMaterial color="#a78bfa" roughness={0.75} />
          </mesh>
          <mesh position={[0, 0.82, 0]}>
            <sphereGeometry args={[0.15, 12, 12]} />
            <meshStandardMaterial color="#c08b6a" roughness={0.65} />
          </mesh>
        </group>
      )}
      {/* Wake foam plane */}
      <mesh ref={wakeRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, -3.4]}>
        <planeGeometry args={[2.3, 3.8]} />
        <meshBasicMaterial color="#e0f2fe" transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

export function UtilityTruck({ truck }: { truck: VehicleEntity }) {
  const rootRef = useRef<THREE.Group | null>(null);
  const flWheelRef = useRef<THREE.Group | null>(null);
  const frWheelRef = useRef<THREE.Group | null>(null);
  const spinRef = useRef(0);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    if (!rootRef.current) return;
    const s = Math.min(1, dt * 14);
    rootRef.current.position.x += (truck.x - rootRef.current.position.x) * s;
    rootRef.current.position.y += (truck.y - rootRef.current.position.y) * s;
    rootRef.current.position.z += (truck.z - rootRef.current.position.z) * s;
    let diff = (truck.yaw - rootRef.current.rotation.y + Math.PI) % (Math.PI * 2);
    if (diff < 0) diff += Math.PI * 2;
    rootRef.current.rotation.y += (diff - Math.PI) * s;

    spinRef.current += truck.speed * dt * 2.1;
    if (flWheelRef.current) flWheelRef.current.rotation.y = -truck.steer * 0.42;
    if (frWheelRef.current) frWheelRef.current.rotation.y = -truck.steer * 0.42;
  });

  const wheelGeo = (x: number, z: number) => (
    <group position={[x, 0.46, z]}>
      <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.46, 0.46, 0.32, 16]} />
        <meshStandardMaterial color="#0f172a" roughness={0.85} />
      </mesh>
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.24, 0.24, 0.35, 10]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.55} roughness={0.35} />
      </mesh>
    </group>
  );

  return (
    <group ref={rootRef} position={[truck.x, truck.y, truck.z]} rotation={[0, truck.yaw, 0]}>
      {/* Chassis frame */}
      <mesh position={[0, 0.72, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.15, 0.42, 5.1]} />
        <meshStandardMaterial color="#1e293b" roughness={0.62} metalness={0.35} />
      </mesh>
      {/* Cab */}
      <mesh position={[0, 1.56, 1.25]} castShadow>
        <boxGeometry args={[2.18, 1.38, 2.05]} />
        <meshStandardMaterial color="#0f766e" roughness={0.44} metalness={0.22} />
      </mesh>
      {/* Windshield */}
      <mesh position={[0, 1.66, 2.29]}>
        <boxGeometry args={[1.9, 0.78, 0.06]} />
        <meshStandardMaterial color="#bae6fd" roughness={0.14} metalness={0.65} transparent opacity={0.82} />
      </mesh>
      {/* Roof lightbar */}
      <mesh position={[0, 2.34, 1.35]}>
        <boxGeometry args={[1.15, 0.14, 0.24]} />
        <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={1.1} />
      </mesh>
      {/* Cargo Flatbed walls */}
      <mesh position={[0, 1.02, -1.25]} receiveShadow>
        <boxGeometry args={[2.18, 0.22, 2.85]} />
        <meshStandardMaterial color="#475569" roughness={0.72} />
      </mesh>
      <mesh position={[-1.04, 1.4, -1.25]}>
        <boxGeometry args={[0.1, 0.65, 2.85]} />
        <meshStandardMaterial color="#334155" roughness={0.68} />
      </mesh>
      <mesh position={[1.04, 1.4, -1.25]}>
        <boxGeometry args={[0.1, 0.65, 2.85]} />
        <meshStandardMaterial color="#334155" roughness={0.68} />
      </mesh>
      <mesh position={[0, 1.4, -2.62]}>
        <boxGeometry args={[2.18, 0.65, 0.1]} />
        <meshStandardMaterial color="#334155" roughness={0.68} />
      </mesh>
      {/* Headlamps & Tail lights */}
      <mesh position={[-0.78, 0.98, 2.57]}>
        <boxGeometry args={[0.38, 0.2, 0.06]} />
        <meshStandardMaterial color="#fef9c3" emissive="#fde047" emissiveIntensity={1.8} />
      </mesh>
      <mesh position={[0.78, 0.98, 2.57]}>
        <boxGeometry args={[0.38, 0.2, 0.06]} />
        <meshStandardMaterial color="#fef9c3" emissive="#fde047" emissiveIntensity={1.8} />
      </mesh>
      <pointLight position={[0, 1.1, 3.2]} intensity={10} distance={18} color="#fef3c7" />
      <mesh position={[-0.82, 0.9, -2.69]}>
        <boxGeometry args={[0.32, 0.16, 0.05]} />
        <meshStandardMaterial color="#ef4444" emissive="#dc2626" emissiveIntensity={1.1} />
      </mesh>
      <mesh position={[0.82, 0.9, -2.69]}>
        <boxGeometry args={[0.32, 0.16, 0.05]} />
        <meshStandardMaterial color="#ef4444" emissive="#dc2626" emissiveIntensity={1.1} />
      </mesh>
      {/* Steerable front wheels + rear wheels */}
      <group ref={flWheelRef} position={[-1.08, 0, 1.6]}>{wheelGeo(0, 0)}</group>
      <group ref={frWheelRef} position={[1.08, 0, 1.6]}>{wheelGeo(0, 0)}</group>
      {wheelGeo(-1.08, -1.45)}
      {wheelGeo(1.08, -1.45)}
    </group>
  );
}
