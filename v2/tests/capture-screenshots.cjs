const { spawn, execSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('@playwright/test');

const rootDir = path.resolve(__dirname, '../..');
const v2Dir = path.resolve(__dirname, '..');
const outDir = path.join(v2Dir, 'docs', 'screenshots');
fs.mkdirSync(outDir, { recursive: true });

const wsProc = spawn('npx.cmd', ['tsx', 'server/index.ts'], { cwd: v2Dir, shell: true });
const viteProc = spawn('npx.cmd', ['vite', '--host', '127.0.0.1', '--port', '5174'], { cwd: v2Dir, shell: true });

function cleanup() {
  for (const p of [wsProc, viteProc]) {
    if (p && p.pid) {
      try {
        execSync(`taskkill /PID ${p.pid} /T /F`, { stdio: 'ignore' });
      } catch {
        // Ignore already exited
      }
    }
  }
}

async function waitForUrl(url, tries = 45) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      // Retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

(async () => {
  try {
    await waitForUrl('http://127.0.0.1:4100/health');
    await waitForUrl('http://127.0.0.1:5174/');

    const browser = await chromium.launch({
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    });
    const ctxA = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const ctxB = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    const errors = [];
    const glbResponses = [];
    pageA.on('pageerror', (e) => errors.push(`pageA: ${e.message}`));
    pageA.on('console', (m) => {
      if (m.type() === 'error') errors.push(`consoleA: ${m.text()}`);
    });
    pageA.on('response', (res) => {
      if (res.url().includes('.glb')) {
        glbResponses.push({ url: res.url().split('/').pop(), status: res.status() });
      }
    });

    await pageA.goto('http://127.0.0.1:5174/');
    await pageA.getByRole('button', { name: 'Enter Neralu Staging' }).click();
    await pageA.waitForSelector('text=Staging Lobby');
    const headerText = await pageA.locator('.v2-hud-tl').innerText();
    const code = (headerText.match(/Room\s+([A-Z0-9]{6})/) || [])[1];
    console.log('V2_LIVE_GLB_ROOM:', code);

    await pageB.goto('http://127.0.0.1:5174/');
    await pageB.getByRole('button', { name: 'Join Room' }).click();
    await pageB.locator('input').nth(0).fill('Devon');
    await pageB.locator('input').nth(1).fill(code);
    await pageB.locator('select').selectOption('liaison');
    await pageB.getByRole('button', { name: 'Join Squad' }).click();
    await pageB.waitForSelector('text=2/4 squad connected');

    await pageA.getByRole('button', { name: /Start Operations/i }).click();
    await pageA.waitForSelector('text=Mission 1');

    // Allow all 17 Blender GLBs + PMREM reflections to finish streaming & render
    await new Promise((r) => setTimeout(r, 6500));

    // Walk forward in pageA with W so character enters motion pose
    await pageA.keyboard.down('w');
    await new Promise((r) => setTimeout(r, 1100));
    await pageA.keyboard.up('w');
    await new Promise((r) => setTimeout(r, 1200));

    await pageA.screenshot({ path: path.join(outDir, '04-v2-glb-player-a.png'), timeout: 30000 });
    await pageB.screenshot({ path: path.join(outDir, '05-v2-glb-teammate.png'), timeout: 30000 });

    // Overhead accessibility camera check
    await pageA.getByRole('button', { name: /Cam: Chase/i }).click();
    await new Promise((r) => setTimeout(r, 1800));
    await pageA.screenshot({ path: path.join(outDir, '06-v2-overhead.png'), timeout: 30000 });

    // Switch back to Chase & walk south-west toward Pump Station & Flooded Canal Road
    await pageA.getByRole('button', { name: /Cam: Overhead/i }).click();
    await pageA.keyboard.down('Shift');
    await pageA.keyboard.down('w');
    await pageA.keyboard.down('s');
    await pageA.keyboard.up('s');
    await new Promise((r) => setTimeout(r, 1600));
    await pageA.keyboard.down('a');
    await new Promise((r) => setTimeout(r, 2200));
    await pageA.keyboard.up('a');
    await pageA.keyboard.up('w');
    await pageA.keyboard.up('Shift');
    await new Promise((r) => setTimeout(r, 1200));
    await pageA.screenshot({ path: path.join(outDir, '07-v2-pump-and-flood.png'), timeout: 30000 });

    // Mobile 390x844 viewport screenshot joining as a 3rd responder (coordinator)
    // Close pageB first so SwiftShader renders fast without running 3 WebGL contexts at once
    await pageB.close();
    await ctxB.close();

    const ctxM = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const pageM = await ctxM.newPage();
    pageM.on('pageerror', (e) => errors.push(`pageM: ${e.message}`));
    await pageM.goto('http://127.0.0.1:5174/');
    await pageM.getByRole('button', { name: 'Join Room' }).click();
    await pageM.locator('input').nth(0).fill('Kavi');
    await pageM.locator('input').nth(1).fill(code);
    await pageM.locator('select').selectOption('coordinator');
    await pageM.getByRole('button', { name: 'Join Squad' }).click();
    await pageM.waitForSelector('text=Mission 1');
    // Wait until responder GLB finishes loading so screenshot shows real rigged character
    await new Promise((r) => setTimeout(r, 9500));
    await pageM.screenshot({ path: path.join(outDir, '08-v2-mobile-touch.png'), timeout: 45000 });

    const uniqueGlbs = Array.from(new Map(glbResponses.map((g) => [g.url, g.status])).entries()).sort();
    console.log('GLB_STATUSES:', JSON.stringify(uniqueGlbs));
    console.log('GLB_ERRORS:', errors.length, errors.slice(0, 5));
    await browser.close();
    cleanup();
    process.exit(0);
  } catch (err) {
    console.error('CAPTURE_FAIL:', err);
    cleanup();
    process.exit(1);
  }
})();
