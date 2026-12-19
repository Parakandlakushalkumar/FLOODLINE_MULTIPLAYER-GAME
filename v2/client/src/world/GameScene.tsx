import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { BUILDINGS } from '@v2shared/constants';
import type { PlayerEntity, WorldSnapshot } from '@v2shared/types';
import { createWorldTextures } from './textures';
import { NeraluWorld } from './NeraluWorld';
import { RescueBoat, UtilityTruck } from './Vehicles';
import { Interactables } from './Interactables';
import { ResponderRig } from './ResponderRig';

interface GameSceneProps {
  snapshot: WorldSnapshot;
  selfId: string;
  camYawRef: React.MutableRefObject<number>;
  camPitchRef: React.MutableRefObject<number>;
  camDistRef: React.MutableRefObject<number>;
  cameraMode: 'chase' | 'overhead';
  quality: 'low' | 'balanced' | 'high';
  rainEnabled: boolean;
  onAssetStatus: (msg: string) => void;
}

/**
 * Simple fast segment-vs-AABB clip distance check so the chase camera pulls inward
 * cleanly instead of clipping inside buildings.
 */
function clampCameraAgainstBuildings(
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
): number {
  let maxT = 1.0;
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  const steps = 10;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const px = fromX + dx * t;
    const pz = fromZ + dz * t;
    for (const b of BUILDINGS) {
      if (Math.abs(px - b.x) < b.w / 2 + 0.5 && Math.abs(pz - b.z) < b.d / 2 + 0.5) {
        maxT = Math.max(0.28, (i - 1) / steps);
        return maxT;
      }
    }
  }
  return maxT;
}

function ChaseCamera({
  target,
  inVehicle,
  vehicleId,
  cameraMode,
  camYawRef,
  camPitchRef,
  camDistRef,
}: {
  target: PlayerEntity | undefined;
  inVehicle: boolean;
  vehicleId: 'boat' | 'truck' | null;
  cameraMode: 'chase' | 'overhead';
  camYawRef: React.MutableRefObject<number>;
  camPitchRef: React.MutableRefObject<number>;
  camDistRef: React.MutableRefObject<number>;
}) {
  const { camera } = useThree();
  const smoothPos = useRef(new THREE.Vector3(29, 4.5, -24));
  const smoothLook = useRef(new THREE.Vector3(22, 1.4, -26));

  useFrame((_, delta) => {
    if (!target) return;
    const dt = Math.min(delta, 0.05);

    let desiredPos: THREE.Vector3;
    if (cameraMode === 'overhead') {
      desiredPos = new THREE.Vector3(target.x + 2, 18.5, target.z + 13.5);
    } else {
      const baseDist = inVehicle ? (vehicleId === 'boat' ? 11.5 : 10.2) : camDistRef.current;
      const pitch = camPitchRef.current;
      const yaw = camYawRef.current;
      const heightOffset = inVehicle ? (vehicleId === 'boat' ? 4.4 : 3.8) : 2.0 + Math.sin(pitch) * baseDist * 0.65;
      const horiz = Math.cos(pitch) * baseDist;
      const rawX = target.x + Math.sin(yaw) * horiz;
      const rawZ = target.z + Math.cos(yaw) * horiz;
      const safeT = clampCameraAgainstBuildings(target.x, target.z, rawX, rawZ);
      desiredPos = new THREE.Vector3(
        target.x + (rawX - target.x) * safeT,
        Math.max(1.4, target.y + heightOffset),
        target.z + (rawZ - target.z) * safeT,
      );
    }

    const desiredLook = new THREE.Vector3(target.x, target.y + (inVehicle ? 1.2 : 1.38), target.z);
    const k = Math.min(1, dt * 9.0);
    smoothPos.current.lerp(desiredPos, k);
    smoothLook.current.lerp(desiredLook, k);

    camera.position.copy(smoothPos.current);
    camera.lookAt(smoothLook.current);
  });

  return null;
}

function SceneContents(props: Omit<GameSceneProps, 'quality'>) {
  const textures = useMemo(() => createWorldTextures(), []);
  useEffect(() => () => textures.dispose(), [textures]);

  const selfPlayer = props.snapshot.players.find((p) => p.id === props.selfId);

  return (
    <>
      <color attach="background" args={['#132638']} />
      <fog attach="fog" args={['#132638', 42, 155]} />

      {/* Grounded monsoon-dusk lighting with strong readability */}
      <hemisphereLight args={['#bae6fd', '#243445', 1.35]} />
      <directionalLight
        position={[38, 52, -26]}
        intensity={1.75}
        color="#f0f9ff"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-left={-65}
        shadow-camera-right={65}
        shadow-camera-top={65}
        shadow-camera-bottom={-65}
      />
      <directionalLight position={[-42, 22, 34]} intensity={0.65} color="#7dd3fc" />

      <ChaseCamera
        target={selfPlayer}
        inVehicle={Boolean(selfPlayer?.vehicleId)}
        vehicleId={selfPlayer?.vehicleId ?? null}
        cameraMode={props.cameraMode}
        camYawRef={props.camYawRef}
        camPitchRef={props.camPitchRef}
        camDistRef={props.camDistRef}
      />

      <NeraluWorld textures={textures} floodRoadLevel={props.snapshot.floodRoadLevel} rainEnabled={props.rainEnabled} />
      <RescueBoat boat={props.snapshot.vehicles.boat} />
      <UtilityTruck truck={props.snapshot.vehicles.truck} />
      <Interactables snapshot={props.snapshot} />

      {props.snapshot.players.map((p) => (
        <ResponderRig
          key={p.id}
          player={p}
          isSelf={p.id === props.selfId}
          onAssetStatus={props.onAssetStatus}
        />
      ))}
    </>
  );
}

export function GameScene(props: GameSceneProps) {
  const shadows = props.quality !== 'low';
  const dpr: [number, number] = props.quality === 'low' ? [1, 1] : props.quality === 'high' ? [1, 1.75] : [1, 1.35];

  return (
    <Canvas
      shadows={shadows}
      dpr={dpr}
      camera={{ fov: 62, near: 0.2, far: 260, position: [29, 4.5, -24] }}
      gl={{ antialias: props.quality !== 'low', powerPreference: 'high-performance' }}
    >
      <SceneContents
        snapshot={props.snapshot}
        selfId={props.selfId}
        camYawRef={props.camYawRef}
        camPitchRef={props.camPitchRef}
        camDistRef={props.camDistRef}
        cameraMode={props.cameraMode}
        rainEnabled={props.rainEnabled}
        onAssetStatus={props.onAssetStatus}
      />
    </Canvas>
  );
}
