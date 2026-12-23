import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { ROLE_META, type RoleId } from '@v2shared/constants';
import type { PlayerEntity } from '@v2shared/types';

interface ResponderRigProps {
  player: PlayerEntity;
  isSelf: boolean;
  onAssetStatus?: (msg: string) => void;
}

interface GlbResponderBundle {
  scene: THREE.Group;
  clips: Record<string, THREE.AnimationClip>;
}

const bundleCache = new Map<string, Promise<GlbResponderBundle | null>>();

function loadRoleResponder(role: RoleId, onStatus?: (msg: string) => void): Promise<GlbResponderBundle | null> {
  const url = `/assets/characters/responder_${role}.glb`;
  const existing = bundleCache.get(url);
  if (existing) return existing;

  const promise = (async () => {
    const loader = new GLTFLoader();
    try {
      onStatus?.(`Loading ${ROLE_META[role].name} rig…`);
      const gltf = await loader.loadAsync(url).catch(() => loader.loadAsync('/assets/characters/responder.glb'));
      const root = gltf.scene;

      const box = new THREE.Box3().setFromObject(root);
      const size = new THREE.Vector3();
      box.getSize(size);
      const scale = size.y > 0.01 ? 1.78 / size.y : 1;
      root.scale.setScalar(scale);
      const scaledBox = new THREE.Box3().setFromObject(root);
      root.position.y -= scaledBox.min.y;

      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });

      const clips: Record<string, THREE.AnimationClip> = {};
      for (const clip of gltf.animations) {
        const filteredTracks = clip.tracks.filter((tr) => {
          const lower = tr.name.toLowerCase();
          return !(lower.includes('hips') && lower.endsWith('.position'));
        });
        clips[clip.name.toLowerCase()] = new THREE.AnimationClip(clip.name, clip.duration, filteredTracks);
      }
      onStatus?.('');
      return { scene: root, clips };
    } catch {
      onStatus?.('');
      bundleCache.delete(url);
      return null;
    }
  })();
  bundleCache.set(url, promise);
  return promise;
}

function NameplateSprite({ nickname, role, carrying }: { nickname: string; role: RoleId; carrying: boolean }) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const color = ROLE_META[role].color;

    ctx.fillStyle = 'rgba(7, 15, 27, 0.84)';
    ctx.beginPath();
    ctx.roundRect(14, 10, 228, 44, 22);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3.5;
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(36, 32, 8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 21px Inter, Segoe UI, system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const label = carrying ? `${nickname} [CRATE]` : nickname;
    ctx.fillText(label.slice(0, 16), 54, 33);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }, [nickname, role, carrying]);

  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <sprite position={[0, 2.15, 0]} scale={[1.28, 0.32, 1]}>
      <spriteMaterial map={texture} transparent depthTest={true} />
    </sprite>
  );
}

function GlbRiggedCharacter({
  bundle,
  player,
}: {
  bundle: GlbResponderBundle;
  player: PlayerEntity;
}) {
  const cloned = useMemo(() => cloneSkeleton(bundle.scene), [bundle.scene]);
  const mixer = useMemo(() => new THREE.AnimationMixer(cloned), [cloned]);
  const actions = useMemo(() => {
    const out: Record<string, THREE.AnimationAction> = {};
    for (const [k, clip] of Object.entries(bundle.clips)) {
      out[k] = mixer.clipAction(clip);
    }
    return out;
  }, [mixer, bundle.clips]);
  const activeKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const initialKey =
      player.locomotion === 'driving' || player.locomotion === 'seated'
        ? 'sit'
        : player.locomotion === 'interact'
          ? 'kneel'
          : player.locomotion === 'carry_idle' || player.locomotion === 'carry_walk'
            ? 'carrywalk'
            : 'walk';
    const act = actions[initialKey] ?? actions.walk;
    if (act) {
      act.reset().setEffectiveWeight(1).setEffectiveTimeScale(player.locomotion === 'idle' ? 0.0 : 1.0).play();
      act.time = initialKey === 'walk' ? 0.0 : 0.0;
      activeKeyRef.current = initialKey;
      mixer.update(0.016);
    }
    return () => {
      mixer.stopAllAction();
    };
    // Initialize once per mounted skeleton clone to avoid T-pose frame flashes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mixer, actions]);

  useFrame((_, delta) => {
    let desired = 'walk';
    let timeScale = 1.0;

    switch (player.locomotion) {
      case 'idle':
        desired = 'walk';
        timeScale = 0.02;
        break;
      case 'walk':
        desired = 'walk';
        timeScale = Math.max(0.65, player.speed / 2.2);
        break;
      case 'jog':
        desired = 'run';
        timeScale = Math.max(0.7, player.speed / 4.8);
        break;
      case 'sprint':
        desired = 'run';
        timeScale = Math.max(1.0, player.speed / 4.6);
        break;
      case 'wade':
        desired = 'walk';
        timeScale = 0.62;
        break;
      case 'carry_idle':
        desired = 'carrywalk';
        timeScale = 0.04;
        break;
      case 'carry_walk':
        desired = 'carrywalk';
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

  const roleColor = ROLE_META[player.role].color;
  return (
    <group>
      <primitive object={cloned} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.035, 0]}>
        <ringGeometry args={[0.42, 0.52, 24]} />
        <meshBasicMaterial color={roleColor} transparent opacity={0.82} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

export function ResponderRig({ player, isSelf, onAssetStatus }: ResponderRigProps) {
  const groupRef = useRef<THREE.Group | null>(null);
  const [bundle, setBundle] = useState<GlbResponderBundle | null>(null);

  useEffect(() => {
    let alive = true;
    void loadRoleResponder(player.role, onAssetStatus).then((loaded) => {
      if (alive && loaded) setBundle(loaded);
    });
    return () => {
      alive = false;
    };
  }, [player.role, onAssetStatus]);

  useFrame((_, delta) => {
    if (!groupRef.current) return;
    const t = Math.min(1, delta * (isSelf ? 20 : 12));
    groupRef.current.position.x += (player.x - groupRef.current.position.x) * t;
    groupRef.current.position.y += (player.y - groupRef.current.position.y) * t;
    groupRef.current.position.z += (player.z - groupRef.current.position.z) * t;
    let diff = (player.yaw - groupRef.current.rotation.y + Math.PI) % (Math.PI * 2);
    if (diff < 0) diff += Math.PI * 2;
    groupRef.current.rotation.y += (diff - Math.PI) * Math.min(1, delta * 14);
  });

  return (
    <group ref={groupRef} position={[player.x, player.y, player.z]} rotation={[0, player.yaw, 0]}>
      {bundle ? (
        <GlbRiggedCharacter bundle={bundle} player={player} />
      ) : (
        <mesh position={[0, 0.9, 0]} castShadow>
          <capsuleGeometry args={[0.24, 1.05, 6, 12]} />
          <meshStandardMaterial color={ROLE_META[player.role].color} roughness={0.6} transparent opacity={0.7} />
        </mesh>
      )}
      {!isSelf && (
        <NameplateSprite
          nickname={player.nickname}
          role={player.role}
          carrying={player.carryingCrateId !== null}
        />
      )}
    </group>
  );
}
