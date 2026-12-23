import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

/**
 * Custom GLSL monsoon water shader featuring:
 *  - Depth-dependent emerald-cyan shallow banks -> deep teal-slate channel
 *  - Dual scrolling ripple waves simulating canal current flow
 *  - Animated Fresnel sky reflection highlights
 *  - Animated shoreline foam along UV edges
 */
function createWaterMaterial(options: {
  shallow: string;
  deep: string;
  sky: string;
  opacity: number;
  flowSpeed: number;
  foamEdges?: boolean;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: options.opacity < 0.99,
    depthWrite: options.opacity >= 0.99,
    uniforms: {
      uTime: { value: 0 },
      uShallow: { value: new THREE.Color(options.shallow) },
      uDeep: { value: new THREE.Color(options.deep) },
      uSky: { value: new THREE.Color(options.sky) },
      uSunDir: { value: new THREE.Vector3(0.55, 0.72, -0.42).normalize() },
      uOpacity: { value: options.opacity },
      uFlow: { value: options.flowSpeed },
      uFoamEdges: { value: options.foamEdges ? 1.0 : 0.0 },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uFlow;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vWave;
      void main() {
        vUv = uv;
        vec3 pos = position;
        vec4 world = modelMatrix * vec4(pos, 1.0);
        float w1 = sin(world.x * 0.42 + uTime * 1.4) * cos(world.z * 0.35 - uTime * (1.1 + uFlow));
        float w2 = sin((world.x + world.z) * 0.75 - uTime * (1.8 + uFlow * 1.2)) * 0.5;
        vWave = (w1 + w2) * 0.032;
        world.y += vWave;
        vWorldPos = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uShallow;
      uniform vec3 uDeep;
      uniform vec3 uSky;
      uniform vec3 uSunDir;
      uniform float uOpacity;
      uniform float uFlow;
      uniform float uFoamEdges;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vWave;

      float waveHeight(vec2 p, float t) {
        float h = sin(p.x * 0.85 + t * 1.6) * cos(p.y * 0.65 - t * (1.3 + uFlow));
        h += 0.55 * sin(p.x * 1.9 - p.y * 1.4 - t * (2.1 + uFlow * 1.4));
        h += 0.30 * cos(p.x * 3.4 + p.y * 2.8 + t * 2.7);
        return h;
      }

      void main() {
        vec2 p = vWorldPos.xz;
        float eps = 0.14;
        float hC = waveHeight(p, uTime);
        float hX = waveHeight(p + vec2(eps, 0.0), uTime);
        float hZ = waveHeight(p + vec2(0.0, eps), uTime);
        vec3 n = normalize(vec3((hC - hX) * 0.55, 1.0, (hC - hZ) * 0.55));

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(dot(viewDir, n), 0.0), 3.2);

        // Depth factor approximated by UV edge proximity (banks are shallow, middle channel is deep)
        float edgeDist = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
        float depth = smoothstep(0.0, 0.32, edgeDist);
        vec3 baseCol = mix(uShallow, uDeep, depth);

        // Animated reflection of moody twilight sky + sun/moon glints
        vec3 col = mix(baseCol, uSky, clamp(fresnel * 0.78, 0.0, 0.82));
        vec3 halfVec = normalize(uSunDir + viewDir);
        float spec = pow(max(dot(n, halfVec), 0.0), 64.0);
        col += vec3(0.85, 0.94, 1.0) * spec * 0.95;

        // Subtle flowing foam streaks + shoreline bank foam
        float currentFoam = smoothstep(1.18, 1.55, hC) * 0.24;
        float shoreWave = sin(p.x * 1.8 + p.y * 1.4 - uTime * 2.4) * 0.015;
        float shoreFoam = uFoamEdges * (1.0 - smoothstep(0.0, 0.075 + shoreWave, edgeDist)) * 0.55;
        col = mix(col, vec3(0.82, 0.92, 0.96), clamp(currentFoam + shoreFoam, 0.0, 0.72));

        // Slight darkening in wave troughs for volumetric feel
        col *= 0.92 + vWave * 1.8;

        gl_FragColor = vec4(col, uOpacity);
      }
    `,
  });
}

export function MonsoonWater({
  position,
  size,
  opacity = 0.96,
  shallow = '#1d7a82',
  deep = '#0b3b52',
  sky = '#5a8ab0',
  flowSpeed = 0.7,
  foamEdges = true,
  visible = true,
}: {
  position: [number, number, number];
  size: [number, number];
  opacity?: number;
  shallow?: string;
  deep?: string;
  sky?: string;
  flowSpeed?: number;
  foamEdges?: boolean;
  visible?: boolean;
}) {
  const mat = useMemo(
    () => createWaterMaterial({ shallow, deep, sky, opacity, flowSpeed, foamEdges }),
    [shallow, deep, sky, opacity, flowSpeed, foamEdges],
  );

  useEffect(() => () => mat.dispose(), [mat]);

  useFrame((_, delta) => {
    mat.uniforms.uTime!.value += Math.min(delta, 0.05);
  });

  if (!visible) return null;
  return (
    <mesh position={position} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[size[0], size[1], 32, 32]} />
      <primitive object={mat} attach="material" />
    </mesh>
  );
}
