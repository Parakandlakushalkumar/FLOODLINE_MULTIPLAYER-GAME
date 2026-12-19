import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { ROLE_META, type RoleId } from '@v2shared/constants';
import type { PlayerEntity } from '@v2shared/types';

interface ResponderRigProps {
  player: PlayerEntity;
  isSelf: boolean;
  loadMixamoFbx: boolean;
  onFbxProgress?: (msg: string) => void;
}

interface MixamoAssetBundle {
  model: THREE.Group;
  clips: Record<string, THREE.AnimationClip>;
}

let cachedBundlePromise: Promise<MixamoAssetBundle | null> | null = null;

function loadMixamoBundle(onProgress?: (msg: string) => void): Promise<MixamoAssetBundle | null> {
  if (cachedBundlePromise) return cachedBundlePromise;
  cachedBundlePromise = (async () => {
    const loader = new FBXLoader();
    try {
      onProgress?.('Loading Mixamo character mesh (112 MB local dev)…');
      const model = await new Promise<THREE.Group>((resolve, reject) => {
        loader.load(
          '/__local_fbx__/character.fbx',
          resolve,
          (ev) => {
            if (ev.total > 0) {
              const pct = Math.round((ev.loaded / ev.total) * 100);
              onProgress?.(`Loading Mixamo character: ${pct}%`);
            }
          },
          reject,
        );
      });

      // Normalize height to ~1.78m and feet to y=0
      const box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3();
      box.getSize(size);
      const scale = size.y > 0.01 ? 1.78 / size.y : 0.01;
      model.scale.setScalar(scale);
      const scaledBox = new THREE.Box3().setFromObject(model);
      model.position.y -= scaledBox.min.y;

      model.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });

      const clipDefs: Array<[string, string]> = [
        ['walk', 'Walking.fbx'],
        ['run', 'Running.fbx'],
        ['carry', 'carrying Walking (1).fbx'],
        ['kneel', 'Kneeling Down.fbx'],
        ['sit', 'Sitting.fbx'],
      ];
      const clips: Record<string, THREE.AnimationClip> = {};
      for (const [key, filename] of clipDefs) {
        onProgress?.(`Loading animation: ${key}…`);
        try {
          const animObj = await loader.loadAsync(`/__local_fbx__/${encodeURIComponent(filename)}`);
          const clip = animObj.animations[0];
          if (clip) {
            clip.name = key;
            clips[key] = clip;
          }
        } catch {
          // Skip missing clip gracefully
        }
      }
      onProgress?.('');
      return { model, clips };
    } catch {
      onProgress?.('');
      cachedBundlePromise = null;
      return null;
    }
  })();
  return cachedBundlePromise;
}

/**
 * Mixamo-rigged character renderer with smooth AnimationMixer crossfades.
 */
function MixamoCharacter({
  bundle,
  player,
}: {
  bundle: MixamoAssetBundle;
  player: PlayerEntity;
}) {
  const cloned = useMemo(() => cloneSkeleton(bundle.model), [bundle.model]);
  const mixer = useMemo(() => new THREE.AnimationMixer(cloned), [cloned]);
  const actions = useMemo(() => {
    const map: Record<string, THREE.AnimationAction> = {};
    for (const [k, clip] of Object.entries(bundle.clips)) {
      map[k] = mixer.clipAction(clip);
    }
    return map;
  }, [mixer, bundle.clips]);
  const activeKeyRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      mixer.stopAllAction();
    };
  }, [mixer]);

  useFrame((_, delta) => {
    let desired = 'walk';
    let timeScale = 1.0;
    switch (player.locomotion) {
      case 'idle':
        desired = 'walk';
        timeScale = 0.04;
        break;
      case 'walk':
        desired = 'walk';
        timeScale = Math.max(0.65, player.speed / 2.2);
        break;
      case 'jog':
        desired = 'run';
        timeScale = Math.max(0.75, player.speed / 4.8);
        break;
      case 'sprint':
        desired = 'run';
        timeScale = Math.max(1.05, player.speed / 4.6);
        break;
      case 'wade':
        desired = 'walk';
        timeScale = 0.65;
        break;
      case 'carry_idle':
        desired = 'carry';
        timeScale = 0.05;
        break;
      case 'carry_walk':
        desired = 'carry';
        timeScale = Math.max(0.6, player.speed / 2.1);
        break;
      case 'interact':
        desired = 'kneel';
        timeScale = 0.85;
        break;
      case 'driving':
      case 'seated':
        desired = 'sit';
        timeScale = 0.35;
        break;
    }

    const nextAct = actions[desired] ?? actions.walk;
    if (nextAct && activeKeyRef.current !== desired) {
      const prevAct = activeKeyRef.current ? actions[activeKeyRef.current] : null;
      nextAct.reset().setEffectiveTimeScale(timeScale).setEffectiveWeight(1).fadeIn(0.16).play();
      prevAct?.fadeOut(0.16);
      activeKeyRef.current = desired;
    } else if (nextAct) {
      nextAct.setEffectiveTimeScale(timeScale);
    }
    mixer.update(Math.min(delta, 0.05));
  });

  return <primitive object={cloned} />;
}

/**
 * Clean articulated adult humanoid responder (7.5-head proportions, 1.78m tall)
 * with realistic joints, weatherproof shell, safety vest, helmet/goggles, backpack,
 * and smooth locomotion blending — used instantly while GLB/FBX loads or on lightweight devices.
 */
function ArticulatedResponder({
  role,
  player,
}: {
  role: RoleId;
  player: PlayerEntity;
}) {
  const accent = ROLE_META[role].color;
  const jacketColor =
    role === 'engineer'
      ? '#c2410c'
      : role === 'coordinator'
        ? '#14532d'
        : role === 'liaison'
          ? '#312e81'
          : '#334155';

  const bodyRef = useRef<THREE.Group | null>(null);
  const leftLegRef = useRef<THREE.Group | null>(null);
  const rightLegRef = useRef<THREE.Group | null>(null);
  const leftArmRef = useRef<THREE.Group | null>(null);
  const rightArmRef = useRef<THREE.Group | null>(null);
  const phaseRef = useRef(0);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const loc = player.locomotion;
    const isMoving = loc === 'walk' || loc === 'jog' || loc === 'sprint' || loc === 'wade' || loc === 'carry_walk';
    const freq = loc === 'sprint' ? 12 : loc === 'jog' ? 9.5 : loc === 'wade' ? 4.8 : 6.2;
    phaseRef.current += dt * (isMoving ? freq : 1.8);
    const t = phaseRef.current;

    if (!bodyRef.current || !leftLegRef.current || !rightLegRef.current || !leftArmRef.current || !rightArmRef.current) {
      return;
    }

    if (loc === 'driving' || loc === 'seated') {
      bodyRef.current.position.y = -0.34;
      bodyRef.current.rotation.x = 0.08;
      leftLegRef.current.rotation.x = -1.35;
      rightLegRef.current.rotation.x = -1.35;
      leftArmRef.current.rotation.x = loc === 'driving' ? -0.95 : -0.45;
      rightArmRef.current.rotation.x = loc === 'driving' ? -0.95 : -0.45;
      return;
    }

    if (loc === 'interact') {
      bodyRef.current.position.y = -0.28;
      bodyRef.current.rotation.x = 0.36;
      leftLegRef.current.rotation.x = -0.8;
      rightLegRef.current.rotation.x = 0.65;
      leftArmRef.current.rotation.x = -0.8 + Math.sin(t * 2.5) * 0.14;
      rightArmRef.current.rotation.x = -0.95 - Math.sin(t * 2.5) * 0.18;
      return;
    }

    const stride = loc === 'sprint' ? 0.78 : loc === 'jog' ? 0.62 : loc === 'wade' ? 0.42 : isMoving ? 0.46 : 0;
    const bob = isMoving ? Math.abs(Math.sin(t)) * (loc === 'sprint' ? 0.08 : 0.045) : Math.sin(t) * 0.015;
    bodyRef.current.position.y = bob;
    bodyRef.current.rotation.x = loc === 'sprint' ? 0.18 : loc === 'jog' ? 0.1 : loc === 'carry_walk' ? 0.08 : 0;

    leftLegRef.current.rotation.x = Math.sin(t) * stride;
    rightLegRef.current.rotation.x = -Math.sin(t) * stride;

    if (loc === 'carry_idle' || loc === 'carry_walk') {
      leftArmRef.current.rotation.x = -1.05;
      rightArmRef.current.rotation.x = -1.05;
    } else {
      leftArmRef.current.rotation.x = -Math.sin(t) * stride * 0.85;
      rightArmRef.current.rotation.x = Math.sin(t) * stride * 0.85;
    }
  });

  return (
    <group ref={bodyRef}>
      {/* Torso / rain shell */}
      <mesh position={[0, 1.15, 0]} castShadow>
        <capsuleGeometry args={[0.19, 0.42, 6, 12]} />
        <meshStandardMaterial color={jacketColor} roughness={0.62} />
      </mesh>
      {/* Reflective safety vest stripes */}
      <mesh position={[0, 1.14, 0]}>
        <cylinderGeometry args={[0.205, 0.205, 0.34, 12]} />
        <meshStandardMaterial color={accent} roughness={0.4} emissive={accent} emissiveIntensity={0.18} />
      </mesh>
      <mesh position={[0, 1.05, 0]}>
        <cylinderGeometry args={[0.21, 0.21, 0.05, 12]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.25} metalness={0.5} />
      </mesh>
      {/* Field backpack */}
      <mesh position={[0, 1.2, -0.22]} castShadow>
        <boxGeometry args={[0.3, 0.38, 0.16]} />
        <meshStandardMaterial color="#1e293b" roughness={0.78} />
      </mesh>
      {/* Neck + Head */}
      <mesh position={[0, 1.48, 0]} castShadow>
        <cylinderGeometry args={[0.065, 0.075, 0.12, 10]} />
        <meshStandardMaterial color="#c08b6a" roughness={0.68} />
      </mesh>
      <mesh position={[0, 1.62, 0]} castShadow>
        <sphereGeometry args={[0.135, 16, 16]} />
        <meshStandardMaterial color="#c08b6a" roughness={0.64} />
      </mesh>
      {/* Helmet / cap + goggles */}
      <mesh position={[0, 1.68, -0.01]} castShadow>
        <sphereGeometry args={[0.15, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56]} />
        <meshStandardMaterial color={role === 'engineer' ? '#f59e0b' : '#1e293b'} roughness={0.42} />
      </mesh>
      <mesh position={[0, 1.63, 0.12]}>
        <boxGeometry args={[0.18, 0.055, 0.05]} />
        <meshStandardMaterial color="#38bdf8" roughness={0.15} metalness={0.55} />
      </mesh>

      {/* Left Arm */}
      <group ref={leftArmRef} position={[-0.26, 1.32, 0]}>
        <mesh position={[0, -0.24, 0]} castShadow>
          <capsuleGeometry args={[0.06, 0.36, 4, 8]} />
          <meshStandardMaterial color={jacketColor} roughness={0.64} />
        </mesh>
        <mesh position={[0, -0.49, 0]}>
          <sphereGeometry args={[0.055, 8, 8]} />
          <meshStandardMaterial color="#1e293b" roughness={0.75} />
        </mesh>
      </group>

      {/* Right Arm */}
      <group ref={rightArmRef} position={[0.26, 1.32, 0]}>
        <mesh position={[0, -0.24, 0]} castShadow>
          <capsuleGeometry args={[0.06, 0.36, 4, 8]} />
          <meshStandardMaterial color={jacketColor} roughness={0.64} />
        </mesh>
        <mesh position={[0, -0.49, 0]}>
          <sphereGeometry args={[0.055, 8, 8]} />
          <meshStandardMaterial color="#1e293b" roughness={0.75} />
        </mesh>
      </group>

      {/* Left Leg + Boot */}
      <group ref={leftLegRef} position={[-0.11, 0.78, 0]}>
        <mesh position={[0, -0.34, 0]} castShadow>
          <capsuleGeometry args={[0.078, 0.5, 5, 10]} />
          <meshStandardMaterial color="#1e293b" roughness={0.82} />
        </mesh>
        <mesh position={[0, -0.71, 0.05]} castShadow>
          <boxGeometry args={[0.14, 0.14, 0.24]} />
          <meshStandardMaterial color="#0f172a" roughness={0.65} />
        </mesh>
      </group>

      {/* Right Leg + Boot */}
      <group ref={rightLegRef} position={[0.11, 0.78, 0]}>
        <mesh position={[0, -0.34, 0]} castShadow>
          <capsuleGeometry args={[0.078, 0.5, 5, 10]} />
          <meshStandardMaterial color="#1e293b" roughness={0.82} />
        </mesh>
        <mesh position={[0, -0.71, 0.05]} castShadow>
          <boxGeometry args={[0.14, 0.14, 0.24]} />
          <meshStandardMaterial color="#0f172a" roughness={0.65} />
        </mesh>
      </group>
    </group>
  );
}

export function ResponderRig({ player, isSelf, loadMixamoFbx, onFbxProgress }: ResponderRigProps) {
  const groupRef = useRef<THREE.Group | null>(null);
  const [bundle, setBundle] = useState<MixamoAssetBundle | null>(null);

  useEffect(() => {
    if (!loadMixamoFbx) return;
    let alive = true;
    void loadMixamoBundle(onFbxProgress).then((loaded) => {
      if (alive && loaded) setBundle(loaded);
    });
    return () => {
      alive = false;
    };
  }, [loadMixamoFbx, onFbxProgress]);

  useFrame((_, delta) => {
    if (!groupRef.current) return;
    const t = Math.min(1, delta * (isSelf ? 20 : 12));
    groupRef.current.position.x += (player.x - groupRef.current.position.x) * t;
    groupRef.current.position.y += (player.y - groupRef.current.position.y) * t;
    groupRef.current.position.z += (player.z - groupRef.current.position.z) * t;
    // Smooth shortest-angle yaw interpolation
    let diff = (player.yaw - groupRef.current.rotation.y + Math.PI) % (Math.PI * 2);
    if (diff < 0) diff += Math.PI * 2;
    groupRef.current.rotation.y += (diff - Math.PI) * Math.min(1, delta * 14);
  });

  return (
    <group ref={groupRef} position={[player.x, player.y, player.z]} rotation={[0, player.yaw, 0]}>
      {bundle ? (
        <MixamoCharacter bundle={bundle} player={player} />
      ) : (
        <ArticulatedResponder role={player.role} player={player} />
      )}
    </group>
  );
}
