import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const cache = new Map<string, Promise<THREE.Group | null>>();

export function loadGlbCached(url: string): Promise<THREE.Group | null> {
  const existing = cache.get(url);
  if (existing) return existing;
  const loader = new GLTFLoader();
  const promise = loader
    .loadAsync(url)
    .then((gltf) => {
      const root = gltf.scene;
      root.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      return root;
    })
    .catch(() => {
      cache.delete(url);
      return null;
    });
  cache.set(url, promise);
  return promise;
}

export function useGlbTemplate(url: string): THREE.Group | null {
  const [group, setGroup] = useState<THREE.Group | null>(null);
  useEffect(() => {
    let alive = true;
    void loadGlbCached(url).then((loaded) => {
      if (alive && loaded) setGroup(loaded);
    });
    return () => {
      alive = false;
    };
  }, [url]);
  return group;
}

export function fitCloneToGround(
  template: THREE.Group,
  opts?: { targetMaxSpan?: number; targetHeight?: number; stretch?: [number, number, number] },
): THREE.Group {
  const obj = template.clone(true);
  const box = new THREE.Box3().setFromObject(obj);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  if (opts?.stretch) {
    const sx = opts.stretch[0] / Math.max(0.01, size.x);
    const sy = opts.stretch[1] / Math.max(0.01, size.y);
    const sz = opts.stretch[2] / Math.max(0.01, size.z);
    obj.scale.set(sx, sy, sz);
    obj.position.set(-center.x * sx, -box.min.y * sy, -center.z * sz);
  } else if (opts?.targetHeight) {
    const s = opts.targetHeight / Math.max(0.01, size.y);
    obj.scale.setScalar(s);
    obj.position.set(-center.x * s, -box.min.y * s, -center.z * s);
  } else if (opts?.targetMaxSpan) {
    const s = opts.targetMaxSpan / Math.max(size.x, size.z, 0.01);
    obj.scale.setScalar(s);
    obj.position.set(-center.x * s, -box.min.y * s, -center.z * s);
  } else {
    obj.position.set(-center.x, -box.min.y, -center.z);
  }
  return obj;
}
