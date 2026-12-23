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
  const S = 512;
  const [c, ctx] = makeCanvas(S, S);
  ctx.fillStyle = '#1d242e';
  ctx.fillRect(0, 0, S, S);

  // Fine mineral aggregate grain (seamless)
  for (let i = 0; i < 18000; i++) {
    const x = Math.random() * S;
    const y = Math.random() * S;
    const v = 24 + Math.floor(Math.random() * 20);
    ctx.fillStyle = `rgb(${v},${v + 4},${v + 10})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Toroidally wrapped tonal wear patches (zero visible tile seams!)
  const drawWrapped = (
    targetCtx: CanvasRenderingContext2D,
    gx: number,
    gy: number,
    rad: number,
    inner: string,
    outer: string,
  ) => {
    for (const ox of [-S, 0, S]) {
      for (const oy of [-S, 0, S]) {
        const px = gx + ox;
        const py = gy + oy;
        if (px + rad < 0 || px - rad > S || py + rad < 0 || py - rad > S) continue;
        const g = targetCtx.createRadialGradient(px, py, 6, px, py, rad);
        g.addColorStop(0, inner);
        g.addColorStop(1, outer);
        targetCtx.fillStyle = g;
        targetCtx.beginPath();
        targetCtx.arc(px, py, rad, 0, Math.PI * 2);
        targetCtx.fill();
      }
    }
  };

  for (let i = 0; i < 14; i++) {
    drawWrapped(
      ctx,
      Math.random() * S,
      Math.random() * S,
      60 + Math.random() * 90,
      i % 2 === 0 ? 'rgba(12,17,24,0.22)' : 'rgba(46,56,68,0.14)',
      'rgba(0,0,0,0)',
    );
  }

  // Seamless dampness roughness map (matte 0.80 base with soft damp sheen ~0.42)
  const [rc, rctx] = makeCanvas(S, S);
  rctx.fillStyle = '#cccccc'; // ~0.80 roughness
  rctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 10; i++) {
    drawWrapped(
      rctx,
      Math.random() * S,
      Math.random() * S,
      70 + Math.random() * 110,
      'rgba(105,105,105,0.62)', // damp sheen (~0.42)
      'rgba(204,204,204,0)',
    );
  }
  for (let i = 0; i < 6000; i++) {
    const v = 165 + Math.floor(Math.random() * 50);
    rctx.fillStyle = `rgba(${v},${v},${v},0.22)`;
    rctx.fillRect(Math.random() * S, Math.random() * S, 2, 2);
  }

  return {
    map: finalize(c, 5, 8, true),
    rough: finalize(rc, 5, 8, false),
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
