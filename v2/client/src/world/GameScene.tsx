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

function clampCameraAgainstBuildings(fromX: number, fromZ: number, toX: number, toZ: number): number {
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

/**
 * Generates a moody monsoon-evening coastal PMREM reflection map (deep slate sky,
 * cool steel horizon, warm sodium street bounce, dark wet ground) instead of a
 * bright white indoor studio box.
 */
function MonsoonEnvironment() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const envScene = new THREE.Scene();

    const domeGeo = new THREE.SphereGeometry(20, 24, 16);
    const domeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uZenith: { value: new THREE.Color('#0f263c') },
        uHorizon: { value: new THREE.Color('#355c7a') },
        uWarmGlow: { value: new THREE.Color('#274762') },
        uGround: { value: new THREE.Color('#0f1a24') },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith, uHorizon, uWarmGlow, uGround;
        varying vec3 vDir;
        void main() {
          float y = vDir.y;
          vec3 col = y >= 0.0
            ? mix(uHorizon, uZenith, smoothstep(0.0, 0.72, y))
            : mix(uHorizon * 0.45, uGround, smoothstep(0.0, -0.35, y));
          float band = exp(-abs(y - 0.04) * 14.0);
          col += uWarmGlow * band * 0.45;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const dome = new THREE.Mesh(domeGeo, domeMat);
    envScene.add(dome);

    // Subtle soft overcast cloud light cards for realistic metallic/wet highlights
    const cardMat = new THREE.MeshBasicMaterial({ color: '#9ec5e6' });
    const cardGeo = new THREE.PlaneGeometry(14, 6);
    const card1 = new THREE.Mesh(cardGeo, cardMat);
    card1.position.set(10, 12, -10);
    card1.lookAt(0, 0, 0);
    envScene.add(card1);

    const amberMat = new THREE.MeshBasicMaterial({ color: '#68a6cc' });
    const card2 = new THREE.Mesh(new THREE.PlaneGeometry(14, 4), amberMat);
    card2.position.set(-14, 4, 6);
    card2.lookAt(0, 0, 0);
    envScene.add(card2);

    const rt = pmrem.fromScene(envScene, 0.06);
    scene.environment = rt.texture;
    scene.environmentIntensity = 0.72;
    return () => {
      scene.environment = null;
      rt.dispose();
      domeGeo.dispose();
      domeMat.dispose();
      cardGeo.dispose();
      cardMat.dispose();
      amberMat.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);
  return null;
}

function MonsoonSkyDome() {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uTop: { value: new THREE.Color('#091421') },
          uMid: { value: new THREE.Color('#1a334a') },
          uHorizon: { value: new THREE.Color('#2c4b63') },
        },
        vertexShader: `
          varying vec3 vPos;
          void main() {
            vPos = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uTop, uMid, uHorizon;
          varying vec3 vPos;
          void main() {
            float h = clamp(vPos.y, 0.0, 1.0);
            vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.28, h));
            col = mix(col, uTop, smoothstep(0.28, 0.85, h));
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    [],
  );
  useEffect(() => () => mat.dispose(), [mat]);
  return (
    <mesh material={mat}>
      <sphereGeometry args={[210, 24, 16]} />
    </mesh>
  );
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

function SceneContents(props: Omit<GameSceneProps, 'quality'> & { shadowMapSize: number }) {
  const textures = useMemo(() => createWorldTextures(), []);
  useEffect(() => () => textures.dispose(), [textures]);

  const selfPlayer = props.snapshot.players.find((p) => p.id === props.selfId);

  return (
    <>
      <color attach="background" args={['#112233']} />
      <fog attach="fog" args={['#193044', 44, 155]} />
      <MonsoonSkyDome />
      <MonsoonEnvironment />

      <hemisphereLight args={['#a8d5f2', '#263545', 1.5]} />
      <directionalLight
        position={[38, 52, -26]}
        intensity={2.05}
        color="#e6f3ff"
        castShadow
        shadow-mapSize-width={props.shadowMapSize}
        shadow-mapSize-height={props.shadowMapSize}
        shadow-camera-left={-72}
        shadow-camera-right={72}
        shadow-camera-top={72}
        shadow-camera-bottom={-72}
        shadow-bias={-0.0004}
      />
      <directionalLight position={[-42, 22, 34]} intensity={0.9} color="#7dd3fc" />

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
  const shadowMapSize = props.quality === 'high' ? 2048 : 1024;
  const dpr: [number, number] = props.quality === 'low' ? [1, 1] : props.quality === 'high' ? [1, 1.75] : [1, 1.35];

  return (
    <Canvas
      shadows={shadows}
      dpr={dpr}
      camera={{ fov: 62, near: 0.2, far: 260, position: [29, 4.5, -24] }}
      gl={{
        antialias: props.quality !== 'low',
        powerPreference: 'high-performance',
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.18,
      }}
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
        shadowMapSize={shadowMapSize}
      />
    </Canvas>
  );
}
