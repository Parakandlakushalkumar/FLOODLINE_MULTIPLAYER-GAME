import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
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
  quality: 'low' | 'balanced' | 'high';
  rainEnabled: boolean;
  loadMixamoFbx: boolean;
  onFbxProgress: (msg: string) => void;
}

function ChaseCamera({
  target,
  inVehicle,
  vehicleId,
  camYawRef,
  camPitchRef,
  camDistRef,
}: {
  target: PlayerEntity | undefined;
  inVehicle: boolean;
  vehicleId: 'boat' | 'truck' | null;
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
    const baseDist = inVehicle ? (vehicleId === 'boat' ? 11.5 : 10.2) : camDistRef.current;
    const pitch = camPitchRef.current;
    const yaw = camYawRef.current;

    const heightOffset = inVehicle ? (vehicleId === 'boat' ? 4.4 : 3.8) : 2.1 + Math.sin(pitch) * baseDist * 0.65;
    const horiz = Math.cos(pitch) * baseDist;
    const desiredPos = new THREE.Vector3(
      target.x + Math.sin(yaw) * horiz,
      Math.max(1.4, target.y + heightOffset),
      target.z + Math.cos(yaw) * horiz,
    );
    const desiredLook = new THREE.Vector3(target.x, target.y + (inVehicle ? 1.2 : 1.45), target.z);

    const k = Math.min(1, dt * 8.5);
    smoothPos.current.lerp(desiredPos, k);
    smoothLook.current.lerp(desiredLook, k);

    camera.position.copy(smoothPos.current);
    camera.lookAt(smoothLook.current);
  });

  return null;
}

function SceneContents({
  snapshot,
  selfId,
  camYawRef,
  camPitchRef,
  camDistRef,
  rainEnabled,
  loadMixamoFbx,
  onFbxProgress,
}: Omit<GameSceneProps, 'quality'>) {
  const textures = useMemo(() => createWorldTextures(), []);
  useEffect(() => () => textures.dispose(), [textures]);

  const selfPlayer = snapshot.players.find((p) => p.id === selfId);

  return (
    <>
      <color attach="background" args={['#0d1e2e']} />
      <fog attach="fog" args={['#0d1e2e', 34, 145]} />

      <hemisphereLight args={['#93c5fd', '#1e293b', 0.95]} />
      <directionalLight
        position={[38, 52, -26]}
        intensity={1.55}
        color="#e0f2fe"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-left={-65}
        shadow-camera-right={65}
        shadow-camera-top={65}
        shadow-camera-bottom={-65}
      />
      <directionalLight position={[-42, 22, 34]} intensity={0.45} color="#38bdf8" />

      <ChaseCamera
        target={selfPlayer}
        inVehicle={Boolean(selfPlayer?.vehicleId)}
        vehicleId={selfPlayer?.vehicleId ?? null}
        camYawRef={camYawRef}
        camPitchRef={camPitchRef}
        camDistRef={camDistRef}
      />

      <NeraluWorld textures={textures} floodRoadLevel={snapshot.floodRoadLevel} rainEnabled={rainEnabled} />
      <RescueBoat boat={snapshot.vehicles.boat} />
      <UtilityTruck truck={snapshot.vehicles.truck} />
      <Interactables snapshot={snapshot} />

      {snapshot.players.map((p) => (
        <ResponderRig
          key={p.id}
          player={p}
          isSelf={p.id === selfId}
          loadMixamoFbx={loadMixamoFbx}
          onFbxProgress={onFbxProgress}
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
        rainEnabled={props.rainEnabled}
        loadMixamoFbx={props.loadMixamoFbx}
        onFbxProgress={props.onFbxProgress}
      />
    </Canvas>
  );
}
