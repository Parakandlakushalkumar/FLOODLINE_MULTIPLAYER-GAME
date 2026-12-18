# FLOODLINE: DELTA DISPATCH

[![Live Demo on Netlify](https://img.shields.io/badge/Live%20Demo-floodline--delta--dispatch.netlify.app-0ea5b7?style=for-the-badge)](https://floodline-delta-dispatch.netlify.app)
[![GitHub Repository](https://img.shields.io/badge/GitHub-FLOODLINE__MULTIPLAYER--GAME-181717?style=for-the-badge&logo=github)](https://github.com/Parakandlakushalkumar/FLOODLINE_MULTIPLAYER-GAME)

A cooperative **2–8 player** real-time browser strategy game set in the fictional coastal river delta city of **Neralu**. Work together across three simultaneous monsoon rounds—**Rising Waters**, **Critical Connections**, and **Recovery Window**—to protect vulnerable neighborhoods, keep **East Depot** corridors open, and maximize simulated household resilience.

> **Live Play Link:** https://floodline-delta-dispatch.netlify.app  
> **Solo Practice Tutorial:** https://floodline-delta-dispatch.netlify.app/tutorial  
> **API Health Endpoint:** https://floodline-delta-dispatch.netlify.app/.netlify/functions/game

> **Simulation Disclaimer:** FLOODLINE: DELTA DISPATCH uses fictional districts, synthetic populations, and abstract scoring for education and cooperative gameplay. It is **not** an emergency response tool, weather forecast, flood model, or source of evacuation instructions.

---

## Why This Game Matters (Uses & Learning Objectives)

Designed for classrooms, workshops, hackathons, team-building sessions, and multiplayer game nights, FLOODLINE: DELTA DISPATCH teaches:

- **Infrastructure dependencies:** Why repairing a road alone fails if either connected district remains at flood level 3 or East Depot loses power.
- **Resource scarcity & prioritization:** Shared team capacity forces trade-offs between draining high-risk zones, restoring supplies, shielding future targets, and supporting households.
- **Redundancy & foresight:** Using the Surveyor's risk previews and preventive shields before a surge hits.
- **Equitable access:** Keeping low-lying, densely populated districts (like Canal Homes and Riverbank) connected to essential supply routes.
- **Communication under pressure:** Coordinating without accounts or microphones using built-in preset map signals and role specialties.

---

## How to Play

### 1. Create or Join a Room (No Account or Download)
1. Open **https://floodline-delta-dispatch.netlify.app** on each player's browser or device (2–8 players).
2. **Host:** Choose **Create Room**, enter a nickname, pick an avatar emblem & preferred role, and click **Create Room & Get Code**.
3. Share the **6-character room code** or click **Copy Invite Link** (the link shares only the room code—never session tokens).
4. **Friends:** Open the link (or select **Join Room** and enter the code), choose a nickname and role, and click **Join Room Lobby**.
5. Everyone clicks **Mark Ready**. The host selects the planning timer (**60s**, **90s**, or **Untimed Accessibility Mode**) and clicks **Start Match (3 Rounds)**.

### 2. Round Loop (3 Rounds Total)
Each round progresses through four phases:

1. **Briefing** — Review the seeded monsoon event, affected districts, fresh shared budget (`4 × players + 4`), and two optional advisory suggestions. Click **Start Planning**.
2. **Planning** — Every player has **2 action slots**. Select a district or road on the **3D City** map, **2D Schematic**, or keyboard-accessible **District Directory**, assign actions (or **Pass** to save budget), send quick teammate signals if helpful, and click **Lock Plan**. You can click **Edit Plan** anytime before the server deadline.
3. **Resolution** — Once everyone locks (or the timer hits 0), the authoritative server resolves Slot 1 for every player, then Slot 2, in a **round-rotating seat order**. Actions that become ineligible or unaffordable are safely skipped with zero budget spent.
4. **Debrief** — Compare before/after scores, inspect every player's outcome and exact cost/points, read the grounded round takeaway, and click **Continue** for the next round.

### 3. Player Roles (Once-per-Round `-1` Discount)
Every player can perform **any** core action; duplicate roles are allowed. Each role discounts its specialty by **1 resource** (minimum cost `1`) on its first eligible **successful** action per round.

| Role | Specialty Discount (`-1`, min 1) | Focus |
| --- | --- | --- |
| **Surveyor** | `Inspect` | Reveals upcoming round risk forecasts to the whole crew |
| **Infrastructure Engineer** | `Drain` or `Repair` | Clears standing water and restores damaged roads / power |
| **Logistics Coordinator** | `Deliver` | Restores supply along safe corridors from East Depot |
| **Community Liaison** | `Support` | Assists simulated households in supplied, reachable districts |

### 4. Action Catalog

| Action | Base Cost | Target | Rule & Effect |
| --- | --- | --- | --- |
| **Inspect** | 2 | District | Reveals next-round risk forecast to the crew (unavailable in Round 3). |
| **Drain** | 3 | District | Requires flood `> 0`. Lowers flood by `1`. |
| **Repair** | 3 | Road or District | Restores a damaged road (`operational: true`) or powerless district (`power: true`). |
| **Deliver** | 3 | District | Requires missing supply, flood `< 3`, and safe route from **East Depot (`ED`)**. |
| **Support** | 2 | District | Requires supply, flood `< 3`, safe route from `ED`, and `< population`. Adds `+20` households. |
| **Protect** | 3 | District | Requires no existing shield. Blocks one future `+1` flood rise. |
| **Pass** | 0 | None | Leaves the slot empty to conserve shared team budget. |

> **Safe Route Rule:** A district is reachable only when **East Depot (`ED`)** has power and flood `< 3`, and a path of operational roads connects it where **every** endpoint has flood `< 3`. A repaired road remains impassable while either endpoint is at flood level 3.

### 5. Scoring, Ratings & MVP
- **District Resilience (0–100):**
  - Flood: `20` (level 0–1), `10` (level 2), `0` (level 3)
  - Power: `+15` · Supply: `+15` · Safe route from `ED`: `+10`
  - Support: `floor(40 × supported / population)`
- **Team Score:** Rounded population-weighted mean across all 8 districts (initial city = **57**).
- **Final Ratings:** `≥ 80` **Resilient Delta** · `60–79` **Stabilized** · `40–59` **Strained** · `< 40` **Critical Recovery**
- **Individual MVP:** Cumulative positive district-score deltas from your successful actions (`Inspect` / `Protect` with `0` immediate delta award `+3` pts; skipped/passed award `0`). Tied top scorers share MVP (including explicit all-zero ties).
- **Teaching Example (Canal Homes, pop 120):** Starts at flood 2, powered, supplied, reachable = **50**. `Drain` (3) → flood 1 = **60 (+10)**. `Support` (2) → 20/120 households = **+6 → 66**.

---

## Tech Stack

| Layer | Technology | Why It Was Chosen |
| --- | --- | --- |
| **Frontend UI** | React 19, TypeScript (`strict`), Vite 6, CSS Custom Properties | Fast builds, strict type safety, zero external CDN dependencies, responsive from `320px` phones to widescreen desktops |
| **3D Visualization** | Three.js, React Three Fiber v9 (lazy-loaded) | Procedural miniature coastal delta city, animated flood levels, rain particles, barrier rings, automatic GPU/software fallback |
| **2D Accessible Map** | Interactive SVG Schematic + DOM District Directory | Color-independent patterns, full keyboard navigation, screen-reader labels, identical gameplay parity when WebGL is unavailable |
| **Icons & Audio** | Lucide React, Procedural Web Audio API | Crisp vector icons and original muted-by-default monsoon ambience + subtle confirmation chimes (no copyrighted audio files) |
| **Rules Engine** | Pure TypeScript (`shared/game/`) + Zod | Deterministic seeded PRNG (Mulberry32), BFS connectivity, exhaustive validation, zero storage coupling, shared between client & server |
| **Backend API** | Netlify Functions v2 (`netlify/functions/game.ts`) | Same-origin JSON command endpoint exposed directly at `/.netlify/functions/game` (no `config.path` override) |
| **Persistence** | Netlify Blobs (`@netlify/blobs@11.1.14`) | Strong consistency (`consistency: 'strong'`) + atomic ETag conditional writes (`onlyIfNew` / `onlyIfMatch`) — no manual DB or API keys required |
| **Testing & QA** | Vitest, Playwright (Chromium) | Unit, randomized 2–8 player property/invariant, CAS concurrency/security integration, and multi-context E2E browser tests |

---

## Architecture

```mermaid
flowchart LR
  subgraph Clients["Browser Clients (2-8 Players)"]
    UI["React 19 + Vite UI"]
    MAP["3D City (R3F) / 2D Schematic"]
    POLL["Adaptive Short Polling + Bearer Token"]
  end
  subgraph API["Same-Origin Function Endpoint"]
    FN["netlify/functions/game.ts (or Vite local middleware)"]
    SVC["server/service.ts (Zod, Auth, Idempotency, CAS Retry)"]
  end
  subgraph Core["Pure Deterministic Rules"]
    ENG["shared/game/* (Events, BFS, Validation, Scoring)"]
  end
  subgraph Store["Durable Storage (1 key per room)"]
    BLOBS["Netlify Blobs (strong consistency + ETag CAS)"]
    LOCAL["LocalFileRoomStore (dev only)"]
  end

  UI --> POLL --> FN --> SVC --> ENG
  SVC --> BLOBS
  SVC -. dev .-> LOCAL
```

---

## Key Engineering Features

- **Concurrent Write Safety:** Read → authorize → transition → ETag compare-and-swap with bounded jittered retries. Prevents duplicate joins, lost draft updates, and double round resolution.
- **Idempotency & Anti-Cheat:** Every mutation carries a unique `requestId`; `joinRoom` uses `joinAttemptId`. Session tokens are cryptographically generated, sent via `Authorization: Bearer`, and stored **only as SHA-256 hashes** server-side.
- **Resilience & Disconnect Recovery:** 30-second disconnect grace period, automatic host migration without duplicate host IDs, lazy server-side deadline transitions, refresh seat persistence, and post-rematch stale `matchId` rejection.
- **Accessibility & Performance:** Keyboard-only play, polite ARIA live region (phase changes & major thresholds only), high-contrast toggle, reduced-motion override, untimed mode, and lazy-loaded 3D chunk.
- **Privacy by Design:** Only chosen nickname, avatar, role, and match state are stored. Rooms expire logically after 6 hours of inactivity (1 hour for empty lobbies). Zero accounts, emails, ads, or third-party trackers.

---

## Local Development & Verification

**Requirements:** Node.js `>= 22`, npm `>= 10`.

```bash
git clone https://github.com/Parakandlakushalkumar/FLOODLINE_MULTIPLAYER-GAME.git
cd FLOODLINE_MULTIPLAYER-GAME
npm ci
npm run dev
```

Open `http://127.0.0.1:5173` in a normal window **and** an incognito window to play locally against the same `/.netlify/functions/game` authority.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Vite frontend + local `/.netlify/functions/game` middleware on port 5173 |
| `npm run typecheck` | Run strict TypeScript check (`tsc --noEmit`) |
| `npm run lint` | Run ESLint across all TypeScript/TSX files |
| `npm test` | Run Vitest unit, 2–8 player property, concurrency, and security tests |
| `npm run test:e2e` | Run Playwright multi-context 2-player, mobile tutorial, and 8-seat cap tests |
| `npm run build` | Type-check and build production bundle to `dist/` |
| `npm run package` | Build `netlify-ready-game.zip` archive (no `node_modules` or secrets) |

---

## Project Structure

```text
├── shared/game/           # Pure deterministic rules, constants, Zod schemas, BFS graph, scoring, events
├── server/                # Storage interface, Memory/LocalFile/NetlifyBlobs CAS stores, service handler
├── netlify/functions/     # game.ts entry (exposed directly at /.netlify/functions/game)
├── src/
│   ├── app/               # Root App state machine, adaptive polling, routing, live announcer
│   ├── components/        # Icons, Modal, RulesModal, SettingsModal
│   ├── features/
│   │   ├── home/          # Landing screen + Create/Join room
│   │   ├── lobby/         # Shareable room code, roles, roster, host settings
│   │   ├── match/         # Briefing, Planning, Resolving, Debrief workstation
│   │   ├── map/           # Lazy 3D CityScene3D, 2D SchematicMap, accessible GameMap wrapper
│   │   ├── debrief/       # Final Results, progression chart, MVP & takeaways
│   │   └── tutorial/      # Non-networked Canal Homes solo sandbox
│   ├── lib/               # API transport, session/prefs storage, procedural Web Audio
│   └── styles/            # CSS design tokens & responsive/high-contrast styles
├── tests/
│   ├── unit/              # Table-driven engine & property/invariant tests (2–8 players)
│   ├── integration/       # CAS concurrency, idempotency, security & rematch tests
│   └── e2e/               # Playwright multi-context browser verification
├── scripts/package-zip.mjs
├── submission/            # Genuine screenshots & Handshake submission draft
├── netlify.toml
├── GAME_RULES.md
├── DEPLOYMENT_GUIDE.md
└── TEST_REPORT.md
```

---

## Troubleshooting

| Symptom | Likely Cause | Fix |
| --- | --- | --- |
| `ROOM_NOT_FOUND` | Typo in 6-char code or expired room | Verify code (excludes `0, O, 1, I`) or create a new room |
| `ROOM_FULL` | Room already has 8 active seats | Wait for an open seat or create a new room |
| `ROOM_STARTED` | Match is already in progress | Wait for rematch or join a new room |
| Switched to 2D Schematic | WebGL unavailable, context lost, or software renderer detected | Normal safe fallback — all rules and controls work identically |
| Stuck on reconnecting | Offline or transient function timeout | Check internet connection and click **Retry Now** |

---

## Credits & License

- Built with React 19, TypeScript, Vite, Three.js, React Three Fiber, Zod, Lucide Icons, Vitest, Playwright, and `@netlify/blobs`.
- All 3D geometry, vector artwork, and Web Audio rainfall/chime synthesis are procedurally generated original assets.
- License: *No public license grant has been selected yet by the repository owner.* Third-party packages retain their respective open-source licenses.
