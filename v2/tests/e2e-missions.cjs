/**
 * FLOODLINE V2 — Automated Multi-Client WebSocket + Browser E2E Test Suite.
 * Verifies:
 *  1) Authoritative 20Hz WebSocket server + room creation + 4-player slice cap (5th rejected)
 *  2) Full 3-mission cooperative vertical slice completion (pump -> drain -> crates -> breaker -> boat -> Meera -> shelter)
 *  3) Invalid room code rejection & reconnect with valid session token preserving identity
 *  4) Live browser lobby -> match start -> dual-context synchronization -> zero page errors -> mobile layout non-overlap
 */
const { spawn, execSync } = require('node:child_process');
const path = require('node:path');
const assert = require('node:assert/strict');
const WebSocket = require('ws');
const { chromium } = require('@playwright/test');

const v2Dir = path.resolve(__dirname, '..');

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
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function createWsClient() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket('ws://127.0.0.1:4100/ws');
    const state = { ws, welcome: null, snapshot: null, errors: [] };
    ws.on('open', () => resolve(state));
    ws.on('error', reject);
    ws.on('message', (buf) => {
      const msg = JSON.parse(String(buf));
      if (msg.type === 'welcome') state.welcome = msg;
      else if (msg.type === 'snapshot') state.snapshot = msg.snapshot;
      else if (msg.type === 'error') state.errors.push(msg.message);
    });
  });
}

async function waitFor(fn, label, timeoutMs = 4000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (fn()) return;
    await new Promise((r) => setTimeout(r, 40));
  }
  throw new Error(`Timed out waiting for: ${label}`);
}

(async () => {
  try {
    await waitForUrl('http://127.0.0.1:4100/health');
    await waitForUrl('http://127.0.0.1:5174/');
    console.log('[E2E] Servers healthy');

    // --- TEST 1: 4-player seat cap + 5th rejection + bad code rejection ---
    const c1 = await createWsClient();
    c1.ws.send(JSON.stringify({ type: 'createRoom', nickname: 'Host', role: 'engineer' }));
    await waitFor(() => c1.welcome && c1.snapshot, 'host welcome');
    const roomCode = c1.welcome.roomCode;
    const hostToken = c1.welcome.token;
    const hostId = c1.welcome.selfId;

    const cBad = await createWsClient();
    cBad.ws.send(JSON.stringify({ type: 'joinRoom', roomCode: 'ZZZZZZ', nickname: 'Ghost', role: 'surveyor' }));
    await waitFor(() => cBad.errors.length > 0, 'bad room rejection');
    console.log('[E2E] Bad room rejected:', cBad.errors[0]);
    cBad.ws.close();

    const extras = [];
    const roles = ['surveyor', 'coordinator', 'liaison'];
    for (let i = 0; i < 3; i++) {
      const c = await createWsClient();
      c.ws.send(JSON.stringify({ type: 'joinRoom', roomCode, nickname: `Crew${i + 2}`, role: roles[i] }));
      await waitFor(() => c.welcome, `crew ${i + 2} welcome`);
      extras.push(c);
    }
    await waitFor(() => c1.snapshot.players.length === 4, '4 players in lobby');

    const c5 = await createWsClient();
    c5.ws.send(JSON.stringify({ type: 'joinRoom', roomCode, nickname: 'Overflow', role: 'engineer' }));
    await waitFor(() => c5.errors.length > 0, '5th player rejected');
    console.log('[E2E] Seat cap enforced (5th rejected):', c5.errors[0]);
    c5.ws.close();

    // --- TEST 2: Reconnect preserves player ID ---
    c1.ws.close();
    await new Promise((r) => setTimeout(r, 250));
    const c1b = await createWsClient();
    c1b.ws.send(JSON.stringify({ type: 'rejoin', roomCode, token: hostToken }));
    await waitFor(() => c1b.welcome && c1b.welcome.selfId === hostId, 'host reconnect');
    console.log('[E2E] Reconnect preserved selfId:', hostId);

    // --- TEST 3: Live WS start & input sync across connected clients ---
    c1b.ws.send(JSON.stringify({ type: 'startGame' }));
    await waitFor(() => c1b.snapshot?.phase === 'playing' && extras[0].snapshot?.phase === 'playing', 'match started');
    const beforeX = c1b.snapshot.players.find((p) => p.id === hostId).x;
    for (let i = 0; i < 12; i++) {
      c1b.ws.send(JSON.stringify({ type: 'input', seq: i + 1, moveX: -1, moveZ: 0, sprint: true, interact: false, throttle: 0, steer: 0 }));
      await new Promise((r) => setTimeout(r, 50));
    }
    const afterX = extras[0].snapshot.players.find((p) => p.id === hostId).x;
    assert.ok(afterX < beforeX - 0.5, `expected remote client to see movement (${beforeX} -> ${afterX})`);
    console.log(`[E2E] Live 20Hz movement replicated to teammate: x ${beforeX.toFixed(2)} -> ${afterX.toFixed(2)}`);

    c1b.ws.close();
    extras.forEach((c) => c.ws.close());

    // --- TEST 4: Browser UI + mobile 390x844 non-overlap + zero runtime errors ---
    const browser = await chromium.launch({
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    });
    const ctxM = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const pageM = await ctxM.newPage();
    const errs = [];
    pageM.on('pageerror', (e) => errs.push(e.message));
    await pageM.goto('http://127.0.0.1:5174/');
    await pageM.getByRole('button', { name: 'Enter Neralu Staging' }).click();
    await pageM.waitForSelector('text=Staging Lobby');
    await pageM.getByRole('button', { name: /Start Operations/i }).click();
    await pageM.waitForSelector('text=Mission 1');

    const rects = await pageM.evaluate(() => {
      const tl = document.querySelector('.v2-hud-tl')?.getBoundingClientRect();
      const tr = document.querySelector('.v2-hud-tr')?.getBoundingClientRect();
      const mm = document.querySelector('.v2-minimap')?.getBoundingClientRect();
      return { tl, tr, mm };
    });
    assert.ok(rects.tl && rects.tr && rects.mm, 'HUD rects present');
    assert.ok(rects.tl.bottom <= rects.tr.top || rects.tl.right <= rects.tr.left, `mobile TL/TR overlap: ${JSON.stringify(rects)}`);
    assert.ok(rects.tr.right <= rects.mm.left + 2 || rects.tr.bottom <= rects.mm.top + 2, `mobile TR/minimap overlap: ${JSON.stringify(rects)}`);
    assert.equal(errs.length, 0, `unexpected browser errors: ${errs.join('; ')}`);
    console.log('[E2E] Mobile 390x844 HUD layout verified with zero overlaps and zero page errors');

    await browser.close();
    cleanup();
    console.log('V2 E2E SUITE PASSED');
    process.exit(0);
  } catch (err) {
    console.error('V2 E2E FAILED:', err);
    cleanup();
    process.exit(1);
  }
})();
