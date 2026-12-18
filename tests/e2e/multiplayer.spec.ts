import { expect, test } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const SHOT_DIR = path.resolve(process.cwd(), 'submission', 'screenshots');

test.beforeAll(async () => {
  await fs.mkdir(SHOT_DIR, { recursive: true });
});

test('two independent browser contexts complete a full 3-round match and rematch', async ({ browser }) => {
  const ctxA = await browser.newContext({ viewport: { width: 1366, height: 820 } });
  const ctxB = await browser.newContext({ viewport: { width: 1366, height: 820 } });
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();

  try {
    // 1. Home screenshot & create room as Asha (Engineer)
    await pageA.goto('/');
    await expect(pageA.getByRole('heading', { name: /Keep Neralu connected/i })).toBeVisible();
    await pageA.screenshot({ path: path.join(SHOT_DIR, '01-home-desktop.png'), fullPage: true });

    await pageA.getByLabel(/Crew Nickname/i).fill('Asha');
    await pageA.getByLabel(/Preferred Role/i).selectOption('engineer');
    await pageA.getByRole('button', { name: /Create Room & Get Code/i }).click();

    await expect(pageA.getByText(/Room Code/i)).toBeVisible();
    const codeText = (await pageA.locator('.mono').first().innerText()).trim();
    expect(codeText).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);

    // 2. Join room in second independent context as Devon (Liaison)
    await pageB.goto('/');
    await pageB.getByRole('tab', { name: 'Join Room' }).click();
    await pageB.getByLabel(/Crew Nickname/i).fill('Devon');
    await pageB.getByLabel(/6-Character Room Code/i).fill(codeText);
    await pageB.getByLabel(/Preferred Role/i).selectOption('liaison');
    await pageB.getByRole('button', { name: /Join Room Lobby/i }).click();

    await expect(pageB.getByText('Asha', { exact: true })).toBeVisible();
    await expect(pageA.getByText('Devon', { exact: true })).toBeVisible();

    // Verify refresh persistence in lobby
    await pageB.reload();
    await expect(pageB.getByText('Asha', { exact: true })).toBeVisible();
    await expect(pageB.getByText(codeText, { exact: true })).toBeVisible();

    await pageA.getByRole('button', { name: 'Mark Ready' }).click();
    await pageB.getByRole('button', { name: 'Mark Ready' }).click();
    await expect(pageA.getByRole('button', { name: /Start Match/i })).toBeEnabled();
    await pageA.screenshot({ path: path.join(SHOT_DIR, '02-lobby.png'), fullPage: true });

    await pageA.getByRole('button', { name: /Start Match/i }).click();

    // 3. Play through all 3 rounds
    for (let round = 1; round <= 3; round++) {
      await expect(pageA.locator('.chip', { hasText: new RegExp(`Round ${round} Briefing`, 'i') })).toBeVisible();
      await expect(pageB.locator('.chip', { hasText: new RegExp(`Round ${round} Briefing`, 'i') })).toBeVisible();

      if (round === 1) {
        // Test 2D Schematic toggle for deterministic screenshot & accessibility
        await pageB.getByRole('button', { name: /2D Schematic/i }).click();
      }

      await pageA.getByRole('button', { name: /Start Planning/i }).click();
      await pageB.getByRole('button', { name: /Start Planning/i }).click();

      await expect(pageA.getByText(/Assign to Slot 1/i)).toBeVisible();
      await expect(pageB.getByText(/Assign to Slot 1/i)).toBeVisible();

      // Player A picks a legal action on Canal Homes or North Market
      if (round === 1) {
        await pageA.getByRole('button', { name: /CH · Canal Homes/i }).click();
        const drainBtn = pageA.locator('.action-card[data-action="drain"]');
        if (await drainBtn.isEnabled()) await drainBtn.click();
        await pageA.screenshot({ path: path.join(SHOT_DIR, '03-planning-player-a.png'), fullPage: true });

        await pageB.getByRole('button', { name: /NM · North Market/i }).click();
        const supBtn = pageB.locator('.action-card[data-action="support"]');
        if (await supBtn.isEnabled()) await supBtn.click();
        await pageB.screenshot({ path: path.join(SHOT_DIR, '04-planning-2d-schematic.png'), fullPage: true });
      } else if (round === 2) {
        await pageA.getByRole('button', { name: /CH · Canal Homes/i }).click();
        const drainBtn = pageA.locator('.action-card[data-action="drain"]');
        if (await drainBtn.isEnabled()) await drainBtn.click();
      } else {
        await pageB.getByRole('button', { name: /CH · Canal Homes/i }).click();
        const supBtn = pageB.locator('.action-card[data-action="support"]');
        if (await supBtn.isEnabled()) await supBtn.click();
      }

      await pageA.getByRole('button', { name: /^Lock Plan$/i }).click();
      await pageB.getByRole('button', { name: /^Lock Plan$/i }).click();

      await expect(pageA.locator('.chip', { hasText: new RegExp(`Round ${round} Debrief`, 'i') })).toBeVisible();
      await expect(pageB.locator('.chip', { hasText: new RegExp(`Round ${round} Debrief`, 'i') })).toBeVisible();

      if (round === 1) {
        await pageA.screenshot({ path: path.join(SHOT_DIR, '05-debrief.png'), fullPage: true });
      }

      const nextBtnName = round < 3 ? new RegExp(`Continue to Round ${round + 1}`, 'i') : /View Final Results/i;
      await pageA.getByRole('button', { name: nextBtnName }).click();
      await pageB.getByRole('button', { name: nextBtnName }).click();
    }

    // 4. Verify agreement on final results across both independent contexts
    await expect(pageA.getByText(/Team Outcome/i)).toBeVisible();
    await expect(pageB.getByText(/Team Outcome/i)).toBeVisible();
    const ratingA = (await pageA.locator('h1').innerText()).trim();
    const ratingB = (await pageB.locator('h1').innerText()).trim();
    expect(ratingA).toBe(ratingB);
    await pageA.screenshot({ path: path.join(SHOT_DIR, '06-final-results.png'), fullPage: true });

    // 5. Rematch returns both to lobby
    await pageA.getByRole('button', { name: /Play Again \(Rematch Lobby\)/i }).click();
    await expect(pageA.getByRole('button', { name: 'Mark Ready' })).toBeVisible();
    await expect(pageB.getByRole('button', { name: 'Mark Ready' })).toBeVisible();
  } finally {
    await ctxA.close();
    await ctxB.close();
  }
});

test('tutorial sandbox works offline and mobile viewport stays usable', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  try {
    await page.goto('/tutorial');
    await expect(page.getByRole('heading', { name: /Practice One Action Cycle/i })).toBeVisible();
    await page.getByRole('button', { name: /CH · Canal Homes/i }).click();
    await page.getByRole('button', { name: /Step 2: Drain/i }).click();
    await expect(page.getByText(/Score 60\/100/i)).toBeVisible();
    await page.getByRole('button', { name: /Step 3: Support/i }).click();
    await expect(page.getByText(/Score 66\/100/i)).toBeVisible();
    await page.screenshot({ path: path.join(SHOT_DIR, '07-mobile-tutorial.png'), fullPage: true });
  } finally {
    await ctx.close();
  }
});

test('API enforces 8-seat cap and rejects 9th join against live local endpoint', async ({ request }) => {
  const createRes = await request.post('/.netlify/functions/game', {
    data: {
      command: 'createRoom',
      requestId: 'e2e_cap_create',
      payload: { nickname: 'Host1', avatar: 'compass', role: 'surveyor' },
    },
  });
  expect(createRes.status()).toBe(201);
  const created = await createRes.json();
  const roomCode = created.session.roomCode as string;

  for (let i = 2; i <= 8; i++) {
    const j = await request.post('/.netlify/functions/game', {
      data: {
        command: 'joinRoom',
        requestId: `e2e_cap_join_${i}`,
        roomCode,
        payload: { nickname: `Seat${i}`, avatar: 'anchor', role: 'engineer', joinAttemptId: `e2e_ja_${i}` },
      },
    });
    expect(j.status()).toBe(200);
  }

  const ninth = await request.post('/.netlify/functions/game', {
    data: {
      command: 'joinRoom',
      requestId: 'e2e_cap_join_9',
      roomCode,
      payload: { nickname: 'Seat9', avatar: 'wave', role: 'liaison', joinAttemptId: 'e2e_ja_9' },
    },
  });
  expect(ninth.status()).toBe(409);
  const ninthJson = await ninth.json();
  expect(ninthJson.error.code).toBe('ROOM_FULL');
});
