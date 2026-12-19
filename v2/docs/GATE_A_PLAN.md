# FLOODLINE V2 — Gate A Architecture, Migration & Tooling Plan

**Recorded Date:** 2026-12-19  
**V1 Backup Reference:** Branch `main`, verified commit `bb14ae6`  
**V1 Public Deployment (untouched):** `https://floodline-delta-dispatch.netlify.app`  
**V2 Development Branch:** `v2` (isolated in `v2/` subdirectory; zero V1 source files overwritten)

---

## 1. V1 → V2 Migration Matrix

| V1 Module / Concept | Decision | Rationale |
| --- | --- | --- |
| Room codes (6-char, unambiguous alphabet) | **Reuse** | Proven across local + live Netlify testing |
| Cryptographic session tokens (SHA-256 hash only) | **Reuse** | Solid reconnect/auth foundation |
| 4 Responder role identities (Surveyor, Engineer, Coordinator, Liaison) | **Adapt** | Now visible rigged characters with speed/efficiency bonuses (`+20%` task speed for specialty) instead of card discounts |
| Fictional coastal delta city **Neralu** & educational theme | **Expand** | Upgraded from 2×4 abstract grid to a `300m × 300m` third-person navigable neighborhood |
| Accessibility & privacy principles (no accounts, reduced motion, untimed option) | **Reuse** | Preserved across lobby, HUD, and controls |
| Netlify Functions + Blobs polling (`1.6s`) | **Replace (for V2)** | Unsuitable for 20Hz direct character/vehicle motion; replaced with dedicated Node.js/TypeScript WebSocket server (`ws`) running fixed `20Hz` tick + `10–20Hz` snapshots |
| Discrete 2-slot planning / `Lock Plan` / dashboard cards | **Remove (in V2)** | Replaced by direct third-person locomotion, contextual `E` / Tap interactions, driveable boat & truck, crate carrying, and civilian rescue missions |

---

## 2. Blender & MCP Inspection Results

- **Blender executable:** **Not installed** on this machine (checked `PATH`, `C:\Program Files\Blender Foundation`, Registry uninstall keys, and Microsoft Store packages).
- **Supporting CLI tools:** `python`, `uv`, `uvx`, and `winget` are not currently on `PATH`.
- **MCP for Blender (`https://github.com/ahujasid/mcp-for-blender.git`):** Verified as the renamed community successor to `blender-mcp` (third-party, **not** a Blender Foundation product). Installing it requires Blender 3.0+, `uv`, running the local `addon.py` inside Blender, and adding the local MCP server entry. Per Section 06 & 15, **no third-party installer was executed without explicit owner approval.**
- **Marketplace check:** Found `CAD and Simulation` and `Robotics Simulation (MuJoCo)` (neither is the `ahujasid/mcp-for-blender` bridge).

---

## 3. Existing Supplied Character Assets (`3d-model-character/`)

Found **7 Mixamo-rigged binary FBX files** already placed locally in the workspace (gitignored because `character.fbx` is `112.1 MB`, over GitHub's 100 MB limit):

| File | Size | FBX Version | Contents |
| --- | --- | --- | --- |
| `character.fbx` | `112,076.3 KB` | v7300 | Rigged humanoid character mesh + embedded textures (Mixamo skeleton) |
| `Walking.fbx` | `357.2 KB` | v7700 | 66 Mixamo bone animation clip |
| `Running.fbx` | `331.9 KB` | v7700 | 66 Mixamo bone animation clip |
| `carrying Walking (1).fbx` | `512.9 KB` | v7700 | 66 Mixamo bone animation clip |
| `Kneeling Down.fbx` | `533.1 KB` | v7700 | 66 Mixamo bone animation clip |
| `Sitting.fbx` | `568.1 KB` | v7700 | 66 Mixamo bone animation clip |
| `Injured Standing Jump.fbx` | `460.3 KB` | v7700 | 66 Mixamo bone animation clip |

> **Action Plan:** Authored repeatable Blender Python scripts in `v2/tools/blender/` (`optimize_character.py` and `build_neralu_sector.py`) so the moment Blender is installed, one command converts/optimizes the 112 MB FBX into compact ~2–5 MB `.glb` assets + editable `.blend` sources. For the immediate Gate B–E playable vertical slice, our Three.js client supports **both** optimized `.glb` files (preferred runtime path) **and** direct local `FBXLoader` preview of your Mixamo FBX animations (served safely in local dev without committing the 112 MB file to git), plus full graceful fallback diagnostics.

---

## 4. Target V2 Vertical Slice Architecture

```mermaid
flowchart LR
  subgraph Client["V2 Browser Client (React 19 + R3F + Three.js)"]
    INPUT["WASD / Mouse Orbit / E / F / Touch Joystick"]
    PRED["Local Prediction + Input Sequence"]
    INTERP["Remote Entity Interpolation (120ms buffer)"]
    RENDER["300x300m Neralu World + Mixamo Rig + Water Shader + Vehicles"]
  end
  subgraph Server["Authoritative Real-Time Server (Node.js + ws @ 20Hz)"]
    TICK["Fixed 20Hz Simulation Tick (shared/simulation.ts)"]
    VALID["Bounds, Water/Dry Zone, Seat, Cargo & Task Validation"]
    ROOMS["Rooms, Session Tokens, Reconnect, Mission State Machine"]
  end

  INPUT --> PRED --> RENDER
  INPUT -- "Input Packet (WS)" --> TICK
  TICK --> VALID --> ROOMS
  ROOMS -- "Compact Snapshot (10-15Hz)" --> INTERP --> RENDER
```

- **Shared Deterministic Simulation (`v2/shared/simulation.ts`):** Used by both client prediction and authoritative server validation so movement speeds, capsule collisions, dry/wading/boat zones, and vehicle bounds never drift.
- **3 Active Missions (Vertical Slice):**
  1. **Open the Canal Road:** Physically approach and hold `E` / Tap at the **Pump Station** to activate it → server drains the flooded street zone over 2s and unlocks the dry corridor.
  2. **Supply Run:** Pick up **2 supply crates** at East Depot, load onto the **Utility Truck** (or carry directly), repair the damaged **Breaker Cabinet** (lights relight Shelter!), and unload **2 crates** at the **Community Shelter**.
  3. **Reach the Community:** Board the **Rescue Boat** at the Canal Dock, pilot down the west canal to the **Civilian Pickup Dock**, assist the fictional civilian aboard, return to the **Shelter Dock**, and complete safe handoff.

---

## 5. Gate Roadmap & Risks

- **Gate A (Complete):** V1 preserved (`bb14ae6`), `v2` branch active, Blender/MCP inspected, Mixamo FBXs audited.
- **Gate B (Next):** Playable single-sector 3D world with real Mixamo rigged responder, smooth animation crossfades, camera collision, rain/water shader, and pump interaction.
- **Gate C:** Dedicated 20Hz WebSocket server + 2 independent browser contexts seeing each other move/rotate/animate with nameplates and reconnect.
- **Gate D–F:** Driveable rescue boat + utility truck, crate carry/load/deliver, breaker repair, civilian pickup NPC, full 3-mission flow, mobile touch controls, automated tests, and real screenshots.
- **Key Risks & Honesty:**
  - `character.fbx` is `112 MB`; raw browser loading is slow and unsuitable for production Netlify hosting until compressed via Blender (`optimize_character.py`) into `1024px` textured `.glb` (~2–5 MB).
  - Real-time WebSocket server requires a separate Node host (e.g., Render / Fly / Railway) for public online play; we will test locally first and ask owner approval before deploying anywhere publicly.
