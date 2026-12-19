import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

export interface WorldTextures {
  asphaltMap: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  plasterTerracotta: THREE.CanvasTexture;
  plasterTeal: THREE.CanvasTexture;
  plasterConcrete: THREE.CanvasTexture;
  windowMap: THREE.CanvasTexture;
  waterNormalA: THREE.CanvasTexture;
  waterNormalB: THREE.CanvasTexture;
  dispose: () => void;
}

function finalize(c: HTMLCanvasElement, repeatX = 1, repeatY = 1, isColor = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createAsphalt(): { map: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#2b3440';
  ctx.fillRect(0, 0, 512, 512);

  // Fine mineral aggregate grain (no distracting dots/spots!)
  for (let i = 0; i < 16000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 36 + Math.floor(Math.random() * 22);
    ctx.fillStyle = `rgb(${v},${v + 5},${v + 12})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle broad tonal patches for natural weathered monsoon asphalt
  for (let i = 0; i < 18; i++) {
    const gx = Math.random() * 512;
    const gy = Math.random() * 512;
    const rad = 55 + Math.random() * 90;
    const g = ctx.createRadialGradient(gx, gy, 4, gx, gy, rad);
    g.addColorStop(0, i % 2 === 0 ? 'rgba(20,28,38,0.16)' : 'rgba(62,76,92,0.12)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(gx, gy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle, organic rain-dampness roughness map (avoids sharp circular puddle polka-dots!)
  const [rc, rctx] = makeCanvas(512, 512);
  rctx.fillStyle = '#9c9c9c'; // damp matte base (0.61)
  rctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 12; i++) {
    const gx = Math.random() * 512;
    const gy = Math.random() * 512;
    const rad = 75 + Math.random() * 115;
    const g = rctx.createRadialGradient(gx, gy, 10, gx, gy, rad);
    g.addColorStop(0, 'rgba(72,72,72,0.55)'); // softly glossy damp patch (0.28)
    g.addColorStop(0.65, 'rgba(110,110,110,0.28)');
    g.addColorStop(1, 'rgba(156,156,156,0)');
    rctx.fillStyle = g;
    rctx.beginPath();
    rctx.ellipse(gx, gy, rad * 1.2, rad * 0.72, Math.random() * Math.PI, 0, Math.PI * 2);
    rctx.fill();
  }
  for (let i = 0; i < 6000; i++) {
    const v = 128 + Math.floor(Math.random() * 44);
    rctx.fillStyle = `rgba(${v},${v},${v},0.25)`;
    rctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }

  return {
    map: finalize(c, 5, 5, true),
    rough: finalize(rc, 3, 3, false),
  };
}

function createPlaster(base: string, stain: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);
  const botGrad = ctx.createLinearGradient(0, 175, 0, 256);
  botGrad.addColorStop(0, 'rgba(0,0,0,0)');
  botGrad.addColorStop(1, stain);
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, 175, 256, 81);
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 2);
  }
  for (let i = 0; i < 20; i++) {
    ctx.fillStyle = 'rgba(20, 28, 36, 0.08)';
    ctx.fillRect(Math.random() * 256, 0, 2 + Math.random() * 4, 35 + Math.random() * 90);
  }
  return finalize(c, 1, 1, true);
}

function createWindowTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = '#1b2836';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 120, 120);
  ctx.fillStyle = '#475569';
  ctx.fillRect(60, 0, 8, 128);
  ctx.fillRect(0, 60, 128, 8);
  const g = ctx.createLinearGradient(0, 12, 0, 118);
  g.addColorStop(0, 'rgba(186, 230, 253, 0.35)');
  g.addColorStop(0.55, 'rgba(253, 224, 71, 0.45)');
  g.addColorStop(1, 'rgba(217, 119, 6, 0.28)');
  ctx.fillStyle = g;
  ctx.fillRect(10, 10, 48, 48);
  ctx.fillRect(70, 70, 48, 48);
  return finalize(c, 1, 1, true);
}

function createWaterNormal(seedOffset: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const img = ctx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const u = (x / 256) * Math.PI * 2;
      const v = (y / 256) * Math.PI * 2;
      const nx = Math.sin(u * 4 + v * 2 + seedOffset) * 0.3 + Math.cos(u * 7 - v * 3) * 0.16;
      const ny = Math.cos(v * 5 + u * 2 + seedOffset) * 0.3 + Math.sin(v * 6 + u * 4) * 0.16;
      const idx = (y * 256 + x) * 4;
      img.data[idx] = Math.floor((nx * 0.5 + 0.5) * 255);
      img.data[idx + 1] = Math.floor((ny * 0.5 + 0.5) * 255);
      img.data[idx + 2] = 232;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finalize(c, 6, 6, false);
}

export function createWorldTextures(): WorldTextures {
  const asphalt = createAsphalt();
  const plasterTerracotta = createPlaster('#9e7c69', 'rgba(38, 28, 22, 0.55)');
  const plasterTeal = createPlaster('#6a858c', 'rgba(20, 34, 40, 0.55)');
  const plasterConcrete = createPlaster('#858f99', 'rgba(28, 36, 44, 0.52)');
  const windowMap = createWindowTexture();
  const waterNormalA = createWaterNormal(0);
  const waterNormalB = createWaterNormal(1.9);

  return {
    asphaltMap: asphalt.map,
    asphaltRoughness: asphalt.rough,
    plasterTerracotta,
    plasterTeal,
    plasterConcrete,
    windowMap,
    waterNormalA,
    waterNormalB,
    dispose: () => {
      asphalt.map.dispose();
      asphalt.rough.dispose();
      plasterTerracotta.dispose();
      plasterTeal.dispose();
      plasterConcrete.dispose();
      windowMap.dispose();
      waterNormalA.dispose();
      waterNormalB.dispose();
    },
  };
}
