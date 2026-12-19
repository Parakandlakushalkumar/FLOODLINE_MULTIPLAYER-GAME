import { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { VehicleEntity } from '@v2shared/types';

function useNormalizedGlb(url: string, targetMaxSpan: number): THREE.Group | null {
  const [group, setGroup] = useState<THREE.Group | null>(null);
  useEffect(() => {
    let alive = true;
    const loader = new GLTFLoader();
    void loader.loadAsync(url).then((gltf) => {
      if (!alive) return;
      const root = gltf.scene;
      const box = new THREE.Box3().setFromObject(root);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const maxSpan = Math.max(size.x, size.z, 0.01);
      const scale = targetMaxSpan / maxSpan;
      root.scale.setScalar(scale);
      root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
      root.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      setGroup(root);
    }).catch(() => {});
    return () => {
      alive = false;
    };
  }, [url, targetMaxSpan]);
  return group;
}

export function RescueBoat({ boat }: { boat: VehicleEntity }) {
  const hullRef = useRef<THREE.Group | null>(null);
  const wakeRef = useRef<THREE.Mesh | null>(null);
  const glb = useNormalizedGlb('/assets/models/rescue_boat.glb', 4.8);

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
      {glb && <primitive object={glb} />}
      <pointLight position={[0, 1.75, 1.8]} intensity={9} distance={16} color="#e0f2fe" />
      {boat.hasCivilian && (
        <group position={[0.35, 0.52, 0.7]}>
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
      <mesh ref={wakeRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, -3.2]}>
        <planeGeometry args={[2.3, 3.8]} />
        <meshBasicMaterial color="#e0f2fe" transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

export function UtilityTruck({ truck }: { truck: VehicleEntity }) {
  const rootRef = useRef<THREE.Group | null>(null);
  const glb = useNormalizedGlb('/assets/models/utility_truck.glb', 5.4);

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
      {glb && <primitive object={glb} />}
      <pointLight position={[0, 1.3, 3.2]} intensity={14} distance={22} color="#fef3c7" />
    </group>
  );
}
