# Test Report — FLOODLINE: DELTA DISPATCH

**Date:** 2026-12-18  
**Environment:** Windows 11, Node.js `v22.20.0`, npm `10.9.3`, Playwright Chromium `v1260` (simulated desktop & mobile browser contexts)

> **Transparency Note:** End-to-end tests below ran against the local Vite middleware endpoint (`/.netlify/functions/game`) backed by `LocalFileRoomStore` using independent Playwright browser contexts (equivalent to normal + incognito tabs). They do **not** represent physical two-device cellular/Wi-Fi testing or live hosted Netlify Blobs integration testing until deployed.

---

## Executed Checks Summary

| Check | Command | Result | Details |
| --- | --- | --- | --- |
| Strict TypeScript | `npm run typecheck` | PASS | `0` errors (`strict: true`, `noUncheckedIndexedAccess: true`) |
| ESLint | `npm run lint` | PASS | `0` errors, `0` warnings |
| Unit & Property Tests | `vitest run tests/unit` | PASS | `15/15` passed (table-driven actions, discounts, BFS connectivity, Section 87 example, seeded event replay, host migration, MVP ties, randomized 2–8 player invariants) |
| Integration / Concurrency / Security | `vitest run tests/integration` | PASS | `5/5` passed (`MemoryRoomStore` CAS contention & transient fault injection, simultaneous 8th-seat race, 9th-seat rejection, idempotency replay & payload mismatch, malformed JSON, 16KB body limit, invalid token, forbidden non-host command, XSS tag rejection, post-rematch stale matchId rejection) |
| Production Build | `npm run build` | PASS | `dist/` built cleanly; `CityScene3D` lazy-loaded (`9.93 kB`), main JS (`334.42 kB` / `99.48 kB` gzip), CSS (`13.78 kB` / `3.85 kB` gzip), Three.js chunk (`883.24 kB` / `239.31 kB` gzip, only loaded in 3D mode) |
| Playwright E2E | `npm run test:e2e` | PASS | `3/3` passed in `31.2s`: (1) two independent contexts completed lobby refresh persistence, full 3-round match, debrief, identical final rating agreement, and rematch; (2) mobile `390×844` offline tutorial sandbox verified `50 → 60 → 66`; (3) live local endpoint enforced 8-seat cap and rejected 9th join with `409 ROOM_FULL` |

---

## Bugs Found & Fixed During Testing

1. **Netlify Blobs SDK version (`@netlify/blobs@9` → `11.1.14`):** TypeScript strict mode caught that conditional write options (`onlyIfNew`, `onlyIfMatch`) and `WriteResult` require v10+. Upgraded to `@netlify/blobs@11.1.14` and `@netlify/functions@7.1.0` and guarded missing ETag reads explicitly.
2. **ARIA Listitem Role Override (`GameMap.tsx`):** Placing `role="listitem"` directly on the district `<button>` overrode its native `button` role for screen readers and Playwright. Wrapped each button in `<div role="listitem">` so both list and button semantics are preserved.
3. **Round-to-Round Slot Reset (`MatchView.tsx`):** Advancing from Round 1 to Round 2 kept `activeSlot` on Slot 2. Added an effect resetting `activeSlot` to `1` and `inspectedRound` to `snapshot.roundIndex` on round/match change.
4. **Software WebGL Stall & Duplicate Toast (`CityScene3D.tsx`):** Headless SwiftShader WebGL stalled Playwright and triggered both a slow-FPS fallback toast and an unmount `webglcontextlost` toast. Added software-renderer detection in `Auto` tier, tightened sustained slow-frame fallback to `1.6s`, and suppressed `webglcontextlost` during intentional unmount.

---

## Live Production Deployment Verification (Netlify Blobs)

- **Site URL:** `https://floodline-delta-dispatch.netlify.app` (Deploy ID `6b25789f1c0bf9b5b795e315`)
- **Health endpoint:** `GET /.netlify/functions/game` → `200 OK` (`schemaVersion: 1`)
- **Live 2-player 3-round smoke test against real `@netlify/blobs`:**
  - `createRoom` → `201` (`SZ7X63`)
  - `joinRoom` → `200` (`roster=2`)
  - Invalid bearer token → `401 UNAUTHORIZED`
  - Completed Rounds 1–3 (`END_ROUND_1=52`, `END_ROUND_2=54`, `END_ROUND_3=FINISHED score=54`)
  - Final agreement across both sessions: `FINAL_A=Strained score=54`, `FINAL_B=Strained score=54`, `AGREE=true`

## Remaining Manual Check

- Open `https://floodline-delta-dispatch.netlify.app` on two separate **physical devices** (e.g., laptop + phone on separate networks) and complete one 3-round match:
  1. Create a room on Device A; share room code or link with Device B.
  2. Join on Device B, select different roles, mark Ready, start match.
  3. Complete Rounds 1–3 and verify identical Final Score, Rating, and MVP/tie on both screens.
  4. Verify touch targets, scroll comfort, sound toggle, and 2D Schematic toggle on mobile.
