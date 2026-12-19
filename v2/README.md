# FLOODLINE V2 — Neralu: Rescue Operations

Third-person cooperative 3D flood-response vertical slice developed on branch **`v2`** inside `v2/` while keeping V1 (`main` commit `bb14ae6` and `https://floodline-delta-dispatch.netlify.app`) completely untouched.

> **Simulation Disclaimer:** Fictional neighborhood and learning simulation only — not an emergency response tool, weather forecast, or evacuation guide.

---

## Run Locally (Two Terminal Ports Proxied Together)

```bash
cd v2
npm install
npm run dev
```

- **Frontend (Vite):** `http://127.0.0.1:5174`
- **Authoritative 20Hz WebSocket Server:** `ws://127.0.0.1:4100/ws` (proxied automatically via `/ws` by Vite)
- Open `http://127.0.0.1:5174` in **two windows** (normal + incognito), create a room, copy the 6-char room code, join from the second window, and click **Start Operations**.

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
1. **Open the Canal Road** — Walk to the **Pump Station**, hold `E` to drain the flooded street smoothly over ~2s so the Utility Truck can pass.
2. **Supply Run** — Pick up **2 supply crates** at East Depot, load onto the **Utility Truck** (or carry directly), optionally repair the **Breaker Cabinet** to relight the shelter, and deliver to the **Community Shelter**.
3. **Reach the Community** — Board the **Rescue Boat** (`F`) at the Canal Dock, pilot south to the **Civilian Pickup Dock**, assist **Meera** aboard (`E`), return to the **Shelter Dock**, and complete safe handoff.

## Character & Blender Pipeline
- Click **Load Mixamo FBX** in the top-right HUD during local dev to stream the supplied Mixamo-rigged `character.fbx` + 6 animation clips (`Walking`, `Running`, `carrying Walking`, `Kneeling Down`, `Sitting`) from `../3d-model-character/` via the dev-only middleware.
- Because `character.fbx` is `112.1 MB` (over GitHub's 100 MB limit), it is gitignored. Once **Blender 4.x** is installed, run:
  ```bash
  blender --background --python v2/tools/blender/optimize_character.py -- --source-dir "3d-model-character" --out-dir "v2/client/public/assets/characters" --max-tex 1024
  blender --background --python v2/tools/blender/build_neralu_sector.py -- --out-dir "v2/client/public/assets/world"
  ```
- See `docs/GATE_A_PLAN.md` and `docs/ASSET_MANIFEST.md` for V1→V2 migration details and Blender/MCP inspection results.
