# FLOODLINE V2 — Asset & License Manifest

All 3D world, vehicle, prop, civilian, and responder assets in V2 are authored or optimized in **Blender `5.3.1`** (`D:\blender\blender.exe`) with **NVIDIA GeForce RTX 3050 Laptop GPU (`OPTIX` backend)** enabled and saved in Blender preferences.

| Asset | Location | Source / Builder Script | Format / Size | Status |
| --- | --- | --- | --- | --- |
| Raw Responder Source | `3d-model-character/character.fbx` (gitignored) | Owner-supplied Mixamo `Ch15` humanoid + 6 animation FBXs | FBX v7300, `112.1 MB` (46.3k tris, 9× 4K PNGs) | Source archived locally (verify Mixamo terms before public redistribution) |
| Base Responder GLB | `v2/client/public/assets/characters/responder.glb` | `v2/tools/blender/optimize_character.py` | GLB, `2.76 MB` (`24k` tris, 65 bones, 1024px JPEG PBR) | Fallback rig (`Walk`, `Run`, `CarryWalk`, `Kneel`, `Sit`, `Jump`) |
| **Role Variant: Surveyor** | `v2/client/public/assets/characters/responder_surveyor.glb` | `v2/tools/blender/build_role_variants.py` | GLB, `2.68 MB` (cyan role trim) | **LIVE in V2** |
| **Role Variant: Engineer** | `v2/client/public/assets/characters/responder_engineer.glb` | `v2/tools/blender/build_role_variants.py` | GLB, `2.68 MB` (amber role trim) | **LIVE in V2** |
| **Role Variant: Coordinator** | `v2/client/public/assets/characters/responder_coordinator.glb` | `v2/tools/blender/build_role_variants.py` | GLB, `2.68 MB` (emerald role trim) | **LIVE in V2** |
| **Role Variant: Liaison** | `v2/client/public/assets/characters/responder_liaison.glb` | `v2/tools/blender/build_role_variants.py` | GLB, `2.68 MB` (violet role trim) | **LIVE in V2** |
| Responder Blend Source | `v2/client/public/assets/characters/responder_master.blend` | `optimize_character.py` | `.blend`, editable source | Archived in repo |
| **Rescue Boat** | `v2/client/public/assets/models/rescue_boat.glb` | `build_realistic_props_and_world.py` | GLB, `252.5 KB` (`+ .blend`) | **LIVE in V2** |
| **Utility Truck** | `v2/client/public/assets/models/utility_truck.glb` | `build_realistic_props_and_world.py` | GLB, `190.5 KB` (`+ .blend`) | **LIVE in V2** |
| **Pump Station** | `v2/client/public/assets/models/pump_station.glb` | `build_realistic_props_and_world.py` | GLB, `127.2 KB` (`+ .blend`) | **LIVE in V2** |
| **Breaker Cabinet** | `v2/client/public/assets/models/breaker_cabinet.glb` | `build_realistic_props_and_world.py` | GLB, `57.8 KB` (`+ .blend`) | **LIVE in V2** |
| **Supply Crate** | `v2/client/public/assets/models/supply_crate.glb` | `build_realistic_props_and_world.py` | GLB, `111.0 KB` (`+ .blend`) | **LIVE in V2** |
| **Civilian (Meera)** | `v2/client/public/assets/models/civilian_meera.glb` | `build_realistic_props_and_world.py` | GLB, `397.4 KB` (`+ .blend`) | **LIVE in V2** |
| **Depot Warehouse** | `v2/client/public/assets/models/depot_warehouse.glb` | `build_realistic_props_and_world.py` | GLB, `70.7 KB` (`+ .blend`) | **LIVE in V2** |
| **Community Shelter** | `v2/client/public/assets/models/community_shelter.glb` | `build_realistic_props_and_world.py` | GLB, `57.3 KB` (`+ .blend`) | **LIVE in V2** |
| **Coastal House (2-floor)** | `v2/client/public/assets/models/coastal_house.glb` | `build_realistic_props_and_world.py` | GLB, `109.3 KB` (`+ .blend`) | **LIVE in V2** |
| **Coastal Apartment (3-floor)** | `v2/client/public/assets/models/coastal_apartment.glb` | `build_realistic_props_and_world.py` | GLB, `147.2 KB` (`+ .blend`) | **LIVE in V2** |
| **Street Lamp** | `v2/client/public/assets/models/street_lamp.glb` | `build_realistic_props_and_world.py` | GLB, `24.6 KB` (`+ .blend`) | **LIVE in V2** |
| **Coastal Tree** | `v2/client/public/assets/models/coastal_tree.glb` | `build_realistic_props_and_world.py` | GLB, `72.9 KB` (`+ .blend`) | **LIVE in V2** |
| **Coastal Palm** | `v2/client/public/assets/models/coastal_palm.glb` | `build_realistic_props_and_world.py` | GLB, `381.9 KB` (`+ .blend`) | **LIVE in V2** |
| Wet Asphalt & Water Normals | `v2/client/src/world/textures.ts` | Procedural seamless toroidal CanvasTexture | Runtime PBR textures | **LIVE in V2** |
| Monsoon Twilight Sky & PMREM | `v2/client/src/world/GameScene.tsx` | Custom GLSL sky dome + PMREM environment map | Runtime WebGL shaders | **LIVE in V2** |
| Blender MCP Addon | `%APPDATA%\Blender Foundation\Blender\5.3\scripts\addons\mcp_for_blender.py` | `ahujasid/mcp-for-blender` (`v2.6.7`, addon `v2.9`, `GPL-3.0-or-later`) | Local TCP `127.0.0.1:9876` | Installed & verified (`get_scene_info`) |
