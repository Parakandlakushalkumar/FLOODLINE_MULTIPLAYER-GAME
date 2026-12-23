import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { BUILDINGS } from '@v2shared/constants';
import type { PlayerEntity, VehicleEntity, WorldSnapshot } from '@v2shared/types';
import { createWorldTextures } from './textures';
import { NeraluWorld } from './NeraluWorld';
import { RescueBoat, UtilityTruck } from './Vehicles';
import { Interactables } from './Interactables';
import { ResponderRig } from './ResponderRig';

export interface PerfStats {
  fps: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  renderer: string;
}

interface GameSceneProps {
  snapshot: WorldSnapshot;
  selfId: string;
  camYawRef: React.MutableRefObject<number>;
  camPitchRef: React.MutableRefObject<number>;
  camDistRef: React.MutableRefObject<number>;
  userDraggingRef: React.MutableRefObject<boolean>;
  cameraMode: 'chase' | 'overhead';
  quality: 'low' | 'balanced' | 'high';
  rainEnabled: boolean;
  retryKey: number;
  onAssetStatus: (msg: string) => void;
  onContextLost: () => void;
  onPerfStats?: (stats: PerfStats) => void;
}

function clampCameraAgainstBuildings(fromX: number, fromZ: number, toX: number, toZ: number): number {
  let maxT = 1.0;
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  const steps = 12;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const px = fromX + dx * t;
    const pz = fromZ + dz * t;
    for (const b of BUILDINGS) {
      if (Math.abs(px - b.x) < b.w / 2 + 0.6 && Math.abs(pz - b.z) < b.d / 2 + 0.6) {
        maxT = Math.max(0.28, (i - 1) / steps);
        return maxT;
      }
    }
  }
  return maxT;
}

function shortestAngleDiff(a: number, b: number): number {
  let d = (b - a + Math.PI) % (Math.PI * 2);
  if (d < 0) d += Math.PI * 2;
  return d - Math.PI;
}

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
        uGlow: { value: new THREE.Color('#274762') },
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
        uniform vec3 uZenith, uHorizon, uGlow, uGround;
        varying vec3 vDir;
        void main() {
          float y = vDir.y;
          vec3 col = y >= 0.0
            ? mix(uHorizon, uZenith, smoothstep(0.0, 0.72, y))
            : mix(uHorizon * 0.45, uGround, smoothstep(0.0, -0.35, y));
          float band = exp(-abs(y - 0.04) * 14.0);
          col += uGlow * band * 0.45;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    envScene.add(new THREE.Mesh(domeGeo, domeMat));

    const cardGeo = new THREE.PlaneGeometry(14, 6);
    const cardMat = new THREE.MeshBasicMaterial({ color: '#9ec5e6' });
    const card1 = new THREE.Mesh(cardGeo, cardMat);
    card1.position.set(10, 12, -10);
    card1.lookAt(0, 0, 0);
    envScene.add(card1);

    const card2Mat = new THREE.MeshBasicMaterial({ color: '#68a6cc' });
    const card2 = new THREE.Mesh(new THREE.PlaneGeometry(14, 4), card2Mat);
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
      card2Mat.dispose();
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
          uTop: { value: new THREE.Color('#091625') },
          uMid: { value: new THREE.Color('#1c3a54') },
          uHorizon: { value: new THREE.Color('#345973') },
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

function PerfMonitor({ onPerfStats }: { onPerfStats?: (stats: PerfStats) => void }) {
  const { gl } = useThree();
  const frames = useRef(0);
  const accTime = useRef(0);
  const rendererName = useMemo(() => {
    try {
      const ctx = gl.getContext();
      const ext = ctx.getExtension('WEBGL_debug_renderer_info');
      if (ext) {
        const val = ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL);
        if (typeof val === 'string') return val;
      }
    } catch {
      // Ignore
    }
    return 'WebGL';
  }, [gl]);

  useFrame((_, delta) => {
    if (!onPerfStats) return;
    frames.current += 1;
    accTime.current += delta;
    if (accTime.current >= 0.8) {
      onPerfStats({
        fps: Math.round(frames.current / accTime.current),
        drawCalls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        geometries: gl.info.memory.geometries,
        textures: gl.info.memory.textures,
        renderer: rendererName,
      });
      frames.current = 0;
      accTime.current = 0;
    }
  });
  return null;
}

function ChaseCamera({
  target,
  activeVehicle,
  cameraMode,
  camYawRef,
  camPitchRef,
  camDistRef,
  userDraggingRef,
}: {
  target: PlayerEntity | undefined;
  activeVehicle: VehicleEntity | null;
  cameraMode: 'chase' | 'overhead';
  camYawRef: React.MutableRefObject<number>;
  camPitchRef: React.MutableRefObject<number>;
  camDistRef: React.MutableRefObject<number>;
  userDraggingRef: React.MutableRefObject<boolean>;
}) {
  const { camera } = useThree();
  const smoothPos = useRef(new THREE.Vector3(29, 4.5, -24));
  const smoothLook = useRef(new THREE.Vector3(22, 1.4, -26));

  useFrame((_, delta) => {
    if (!target) return;
    const dt = Math.min(delta, 0.05);

    // Gently auto-align chase camera BEHIND driven vehicle (+Z forward => behind is yaw + PI)
    if (activeVehicle && cameraMode === 'chase' && !userDraggingRef.current) {
      const behindYaw = activeVehicle.yaw + Math.PI;
      const alignRate = Math.abs(activeVehicle.speed) > 0.3 ? 4.8 : 2.6;
      camYawRef.current += shortestAngleDiff(camYawRef.current, behindYaw) * Math.min(1, dt * alignRate);
    }

    let desiredPos: THREE.Vector3;
    if (cameraMode === 'overhead') {
      desiredPos = new THREE.Vector3(target.x + 2, 19.5, target.z + 14.5);
    } else {
      const baseDist = activeVehicle ? (activeVehicle.id === 'boat' ? 11.8 : 10.6) : camDistRef.current;
      const pitch = activeVehicle ? Math.max(0.26, Math.min(0.55, camPitchRef.current)) : camPitchRef.current;
      const yaw = camYawRef.current;
      const heightOffset = activeVehicle
        ? (activeVehicle.id === 'boat' ? 4.6 : 4.2)
        : 2.0 + Math.sin(pitch) * baseDist * 0.65;
      const horiz = Math.cos(pitch) * baseDist;
      const rawX = target.x + Math.sin(yaw) * horiz;
      const rawZ = target.z + Math.cos(yaw) * horiz;
      const safeT = clampCameraAgainstBuildings(target.x, target.z, rawX, rawZ);
      desiredPos = new THREE.Vector3(
        target.x + (rawX - target.x) * safeT,
        Math.max(1.35, target.y + heightOffset),
        target.z + (rawZ - target.z) * safeT,
      );
    }

    const desiredLook = new THREE.Vector3(
      target.x + (activeVehicle ? Math.sin(activeVehicle.yaw) * 1.4 : 0),
      target.y + (activeVehicle ? 1.15 : 1.38),
      target.z + (activeVehicle ? Math.cos(activeVehicle.yaw) * 1.4 : 0),
    );
    const k = Math.min(1, dt * 9.0);
    smoothPos.current.lerp(desiredPos, k);
    smoothLook.current.lerp(desiredLook, k);

    camera.position.copy(smoothPos.current);
    camera.lookAt(smoothLook.current);
  });

  return null;
}

function SceneContents(props: Omit<GameSceneProps, 'quality' | 'onContextLost'> & { shadowMapSize: number }) {
  const textures = useMemo(() => createWorldTextures(), []);
  useEffect(() => () => textures.dispose(), [textures]);

  const selfPlayer = props.snapshot.players.find((p) => p.id === props.selfId);
  const activeVehicle = selfPlayer?.vehicleId ? props.snapshot.vehicles[selfPlayer.vehicleId] : null;

  return (
    <>
      <color attach="background" args={['#112233']} />
      <fog attach="fog" args={['#1e3a52', 42, 152]} />
      <MonsoonSkyDome />
      <MonsoonEnvironment />
      <PerfMonitor onPerfStats={props.onPerfStats} />

      <hemisphereLight args={['#a8d5f2', '#263545', 1.55]} />
      <directionalLight
        position={[38, 52, -26]}
        intensity={2.1}
        color="#e6f3ff"
        castShadow
        shadow-mapSize-width={props.shadowMapSize}
        shadow-mapSize-height={props.shadowMapSize}
        shadow-camera-left={-74}
        shadow-camera-right={74}
        shadow-camera-top={74}
        shadow-camera-bottom={-74}
        shadow-bias={-0.0004}
      />
      <directionalLight position={[-42, 22, 34]} intensity={0.92} color="#7dd3fc" />

      <ChaseCamera
        target={selfPlayer}
        activeVehicle={activeVehicle}
        cameraMode={props.cameraMode}
        camYawRef={props.camYawRef}
        camPitchRef={props.camPitchRef}
        camDistRef={props.camDistRef}
        userDraggingRef={props.userDraggingRef}
      />

      <NeraluWorld
        textures={textures}
        floodRoadLevel={props.snapshot.floodRoadLevel}
        rainEnabled={props.rainEnabled}
        retryKey={props.retryKey}
      />
      <RescueBoat boat={props.snapshot.vehicles.boat} retryKey={props.retryKey} />
      <UtilityTruck truck={props.snapshot.vehicles.truck} retryKey={props.retryKey} />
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
        failIfMajorPerformanceCaveat: false,
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.18,
      }}
      onCreated={({ gl }) => {
        const canvas = gl.domElement;
        canvas.addEventListener(
          'webglcontextlost',
          (ev) => {
            ev.preventDefault();
            props.onContextLost();
          },
          false,
        );
      }}
    >
      <SceneContents
        snapshot={props.snapshot}
        selfId={props.selfId}
        camYawRef={props.camYawRef}
        camPitchRef={props.camPitchRef}
        camDistRef={props.camDistRef}
        userDraggingRef={props.userDraggingRef}
        cameraMode={props.cameraMode}
        rainEnabled={props.rainEnabled}
        retryKey={props.retryKey}
        onAssetStatus={props.onAssetStatus}
        onPerfStats={props.onPerfStats}
      shadowMapSize={shadowMapSize}
      />
    </Canvas>
  );
}
