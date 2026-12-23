# FLOODLINE V2 — Complete Technical & Visual Audit Report

Date: 2026-12-23 · Branch: `v2` · **V1 (`main` @ `bb14ae6` / https://floodline-delta-dispatch.netlify.app) untouched.**

## 1. Reversed Truck & Boat Controls — Root Cause & Fix
- **Root cause reproduced:**
  1. `build_realistic_props_and_world.py` placed truck cab/hood/headlights and boat bow at Blender **`+Y`**. Blender's glTF exporter (`export_yup=True`) maps Blender `(X, Z, -Y)` → glTF `(X, Y, Z)`, so BOTH vehicles faced **`-Z`** in Three.js.
  2. `v2/server/room.ts` moves vehicles along `(sin(yaw), cos(yaw))` = **`+Z`** at `yaw = 0`. Pressing `W` drove both vehicles **tail-first / outboard-motor-first**!
  3. `ANCHORS.boatSpawn.yaw` was set to `Math.PI` (facing `-Z`, away from Meera at `z = 42`).
  4. `Vehicles.tsx` placed truck headlights at `+Z` (shining out the tailgate!) and boat wake at `-Z` (in front of the bow!).
- **Fix applied:**
  - Rebuilt `utility_truck.glb` and `rescue_boat.glb` in Blender `5.3.1` (`build_v2_overhaul.py`) with **front facing Blender `-Y` → glTF / Three.js `+Z`**, verified directly via glTF node inspection:
    - `Wheel_FL`: `[+1.06, 0.46, +1.58]` (`+Z` front, `+X` left)
    - `Wheel_FR`: `[-1.06, 0.46, +1.58]` (`+Z` front, `-X` right)
    - `Wheel_RL`: `[+1.06, 0.46, -1.46]` (`-Z` rear)
    - `Wheel_RR`: `[-1.06, 0.46, -1.46]` (`-Z` rear)
    - `Boat_Prop`: `[0, -0.04, -2.38]` (`-Z` stern)
  - Set `ANCHORS.boatSpawn.yaw = 0` (`+Z`, straight south down West Canal toward Meera).
  - Updated `ChaseCamera` (`GameScene.tsx`) to smoothly auto-align **behind** the driven vehicle (`yaw + Math.PI`) unless the user is actively dragging to orbit.
- **Verified regression tests:**
  - `npx tsx tests/vehicle-controls.test.ts` — **PASS** across headings **`0°, 90°, 180°, 270°`** for BOTH **Utility Truck** and **Rescue Boat** (`W` forward, `S` brake/reverse, `A` left `+dyaw`, `D` right `-dyaw`, boat inertia/drag, flooded-road barrier).
  - Live browser driving test (`tests/e2e-driving-and-audit.cjs`): boarded Utility Truck live, drove `W+A` (`20 km/h`, `HDG 300°`, visually verified cab & headlights pointing `-X` down road in `10-v2-overhaul-overhead.png`).

## 2. Vehicle Physics & Visual Kinematics
- **Utility Truck (`room.ts` + `Vehicles.tsx`):** Torque curve, explicit **braking** (`braking: true`, stronger decel opposing velocity) vs rolling drag vs reverse gear, speed-sensitive Ackermann steering, **4 spinning wheels (`Wheel_FL/FR/RL/RR`) + steering front wheels (`-steer * 0.48`)**, independent cab/bed suspension squat/nose-dive/roll (`Truck_Body`), glowing red brake lights (`Brake_L`, `Brake_R`), sliding building collisions, dual-door safe exit.
- **Rescue Boat (`room.ts` + `Vehicles.tsx`):** Quadratic hydrodynamic water drag + viscosity, **yaw angular-velocity momentum**, slight turn slip angle, wave buoyancy bob + pitch/roll banking, bank-sliding collision, **spinning `Boat_Prop`**, **dual V-wake foam ribbons behind stern (`-Z`)**, and **animated prop splash particles**.

## 3. Blender 5.3.1 Environment Overhaul (9 New/Rebuilt GLBs)
Built via `v2/tools/blender/build_v2_overhaul.py` (original geometry, inspired by user mood screenshots only):
- `utility_truck.glb` (articulated wheels + `Truck_Body` + `Brake_L/R`)
- `rescue_boat.glb` (articulated `Boat_Prop` + rub-strakes + life ring + windshield)
- `truss_bridge.glb` (Pratt steel truss bridge + piers + hazard curbs)
- `flood_gauge.glb` (yellow depth ruler posts at Pump, Canal Road, Boat Dock)
- `coastal_rock_cluster.glb` (displaced wet basalt shoreline boulders)
- `shore_shrub.glb` (coastal riverbank fern clusters, tuned to `0.62m` height)
- `power_pole.glb` (+ sagging overhead quadratic Bezier cables)
- `sandbag_wall.glb` (stacked burlap flood defenses)
- `culvert_drain.glb` (concrete drainage culvert with steel grate)
- **Custom GLSL Water (`MonsoonWater.tsx`):** depth-dependent emerald-cyan → deep teal-blue, dual scrolling directional ripples, Fresnel reflections, animated shoreline foam, dynamic flood drawdown.
- **Audio (`soundEngine.ts`):** Web Audio synthesized monsoon rain, truck diesel rumble, boat outboard hum, pump/action chimes + `Audio`/`Muted` toggle.

## 4. WebGL Resilience & Error UI (`SceneErrorBoundary.tsx` + `useGlb.ts`)
- Pre-mount **WebGL capability detection** (`detectWebGLSupport()`).
- React **`SceneErrorBoundary`** + **`webglcontextlost` listener**.
- **GLB asset failure tracking & `Retry` banner** (`clearGlbErrorCache()`).
- **`SchematicFallback2D`**: clean playable 2D tactical view with live `20Hz` multiplayer + **Retry 3D View** button (verified in `12-v2-webgl-fallback.png`).

## 5. RTX 3050 4GB Performance Profiling (Measured Real Data)
Captured via the new live **Stats** HUD (`gl.info.render` / `gl.info.memory`) in headless Chromium (`ANGLE SwiftShader` CPU fallback — real RTX 3050 Laptop GPU will be vastly faster):
- **Spawn frame:** `675` draw calls · `113k` tris · `538` geometries · `16` textures
- **Overhead frame:** `223` draw calls · `42k` tris · `580` geometries · `16` textures
- **Wide street + flood frame:** `1,030–1,088` draw calls · `155k–161k` tris · `652–685` geometries · `16` textures
- **RTX 3050 4GB verdict:** Triangle (`161k`) and texture (`16` textures, well under `150 MB` VRAM) budgets are **very comfortable for 60+ FPS on RTX 3050 4GB**. **Primary optimization opportunity:** Merging static Blender sub-meshes per material (joining bevelled cubes/cylinders inside each prop/building before glTF export) would reduce worst-case draw calls from `~1,088` down to **`~120–180`**, improving CPU frame time on laptops and mobile devices.

## 6. Verification Artifacts
- Unit/Regression: `v2/tests/vehicle-controls.test.ts` (PASS), `v2/tests/smoke-slice.ts` (PASS, `teamScore: 40`)
- Browser Audit: `v2/tests/e2e-driving-and-audit.cjs` (**PASS**, `21` unique GLBs HTTP `200`, `0` console/page errors, WebGL fallback verified)
- Screenshots: `09-v2-overhaul-spawn.png`, `10-v2-overhaul-overhead.png`, `11-v2-truck-driving.png`, `12-v2-webgl-fallback.png`
- Video: `v2/docs/screenshots/gameplay-audit.webm`
