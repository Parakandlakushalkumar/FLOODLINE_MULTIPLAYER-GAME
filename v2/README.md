# FLOODLINE V2 — Neralu: Rescue Operations

Third-person cooperative 3D flood-response action game developed on branch **`v2`** inside `v2/` while keeping V1 (`main` commit `bb14ae6` and `https://floodline-delta-dispatch.netlify.app`) completely untouched.

> **Simulation Disclaimer:** Fictional neighborhood and learning simulation only — not an emergency response tool, weather forecast, or evacuation guide.

---

## Run Locally

```bash
cd v2
npm install
npm run dev
```

- **Frontend (Vite):** `http://127.0.0.1:5174`
- **Authoritative 20Hz WebSocket Server:** `ws://127.0.0.1:4100/ws` (proxied automatically via `/ws` by Vite)
- Open `http://127.0.0.1:5174` in **two browser windows** (or a desktop + mobile on the same LAN), create a room, copy the 6-char room code, join from the second window, and click **Start Operations**.

## Controls

| Action | Desktop | Mobile |
| --- | --- | --- |
| Move / Drive | `WASD` / Arrow keys | Left touch joystick |
| Camera Orbit / Zoom | Drag mouse / Scroll wheel | Drag screen |
| Sprint | `Shift` | — |
| Interact / Pickup / Repair / Assist | `E` (hold where prompted) | **E** button |
| Enter / Exit Boat or Utility Truck | `F` | **F** button |
| Drop / Load Crate | `Q` | — |

## Active Missions (Vertical Slice)
1. **Open the Canal Road** — Walk to the **Pump Station**, hold `E` to drain the flooded street smoothly (~2s) so the Utility Truck can pass.
2. **Supply Run** — Pick up **2 supply crates** at East Depot, load onto the **Utility Truck** (or carry directly), optionally repair the **Breaker Cabinet** to relight the shelter, and deliver to the **Community Shelter**.
3. **Reach the Community** — Board the **Rescue Boat** (`F`) at the Canal Dock, pilot south down the West Canal to the **Civilian Pickup Dock**, assist **Meera** aboard (`E`), return to the **Shelter Dock**, and complete safe handoff.

## Blender 5.3.1 + RTX 3050 Asset Pipeline
All **18 GLB files** (13 realistic world/vehicle/prop/civilian models + 4 distinct role-trimmed Mixamo responder rigs + base `responder.glb`) are authored and optimized in **Blender `5.3.1`** with **NVIDIA GeForce RTX 3050 Laptop GPU (`OPTIX`)** enabled:

```powershell
# Rebuild the 13 world, building, vehicle, prop & civilian GLBs (+ .blend sources)
D:\blender\blender.exe --background --python v2/tools/blender/build_realistic_props_and_world.py -- --out-dir "v2/client/public/assets/models"

# Optimize raw Mixamo FBX + 6 animation clips (raw 112 MB FBX is gitignored in 3d-model-character/)
D:\blender\blender.exe --background --python v2/tools/blender/optimize_character.py -- --source-dir "3d-model-character" --out-dir "v2/client/public/assets/characters" --max-tex 1024

# Build 4 role-specific responder GLB variants (surveyor, engineer, coordinator, liaison)
D:\blender\blender.exe --background --python v2/tools/blender/build_role_variants.py -- --source-dir "v2/client/public/assets/characters"
```

See [ASSET_MANIFEST.md](docs/ASSET_MANIFEST.md) and [GATE_A_PLAN.md](docs/GATE_A_PLAN.md) for exact sizes, licenses, and Blender MCP details.

## Verification Commands & Status

```powershell
cd v2
npm run typecheck             # PASS
npm run build:client          # PASS (dist/)
npx tsx tests/smoke-slice.ts  # PASS (teamScore: 40, phase: finished)
node tests/e2e-missions.cjs   # PASS (bad room, 4-player cap, rejoin, 20Hz sync, mobile 390x844 layout)
node tests/capture-screenshots.cjs  # PASS (16 GLBs HTTP 200, 0 console/page errors)
```

> **Pending owner checks before public V2 release:** Physical two-device LAN/mobile test, approval to push branch `v2` to GitHub, and choosing a persistent WebSocket host (e.g., Render/Fly) since Netlify Functions do not host 20Hz WebSockets.
