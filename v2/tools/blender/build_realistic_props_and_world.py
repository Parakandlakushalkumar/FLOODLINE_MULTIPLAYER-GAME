"""
FLOODLINE V2 — High-Detail Realistic Blender 5.3 World, Vehicle & Prop Builder.

All objects are authored in metric scale (1 unit = 1m) with beveled profiles,
PBR materials (roughness/metallic/emission), and exported cleanly as glTF 2.0 GLB
+ editable `.blend` sources. Uses NVIDIA RTX 3050 OptiX GPU for preview render.

Usage:
  D:\\blender\\blender.exe --background --python v2/tools/blender/build_realistic_props_and_world.py -- \
    --out-dir "v2/client/public/assets/models"
"""
from __future__ import annotations

import math
import os
import sys
from pathlib import Path

import bpy  # type: ignore


def parse_out_dir() -> Path:
    argv = sys.argv
    argv = argv[argv.index("--") + 1 :] if "--" in argv else []
    out_dir = Path("v2/client/public/assets/models")
    for i in range(len(argv) - 1):
        if argv[i] == "--out-dir":
            out_dir = Path(argv[i + 1])
    return out_dir.resolve()


def reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = "METRIC"
    bpy.context.scene.unit_settings.scale_length = 1.0


def srgb_to_lin(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgba(hex_str: str, a: float = 1.0) -> tuple[float, float, float, float]:
    h = hex_str.lstrip("#")
    r, g, b = int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0
    return (srgb_to_lin(r), srgb_to_lin(g), srgb_to_lin(b), a)


def mat(
    name: str,
    rgba: tuple[float, float, float, float],
    rough: float = 0.65,
    metal: float = 0.0,
    emit: float = 0.0,
    bump_scale: float = 0.0,
    srgb: bool = True,
):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf:
        col = (
            (srgb_to_lin(rgba[0]), srgb_to_lin(rgba[1]), srgb_to_lin(rgba[2]), rgba[3])
            if srgb
            else rgba
        )
        bsdf.inputs["Base Color"].default_value = col
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = metal
        if emit > 0 and "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = col
            bsdf.inputs["Emission Strength"].default_value = emit
    return m


def bevel(obj, width: float = 0.03, segments: int = 2) -> None:
    mod = obj.modifiers.new("Bev", "BEVEL")
    mod.width = width
    mod.segments = segments
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


def box(name: str, loc, size, material, rot=(0, 0, 0), bev: float = 0.0):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bev > 0:
        bevel(o, bev, 2)
    o.data.materials.append(material)
    return o


def cyl(name: str, loc, radius: float, depth: float, material, rot=(0, 0, 0), verts: int = 20):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    bpy.ops.object.shade_smooth()
    o.data.materials.append(material)
    return o


def cone(name: str, loc, r1: float, r2: float, depth: float, material, rot=(0, 0, 0), verts: int = 16):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    bpy.ops.object.shade_smooth()
    o.data.materials.append(material)
    return o


def export_asset(out_dir: Path, name: str) -> None:
    blend_path = out_dir / f"{name}.blend"
    glb_path = out_dir / f"{name}.glb"
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
    bpy.ops.export_scene.gltf(
        filepath=str(glb_path),
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
    )
    print(f"  Exported {glb_path.name} ({os.path.getsize(glb_path) / 1024:.1f} KB)")


def build_supply_crate(out_dir: Path) -> None:
    reset_scene()
    m_wood = mat("Crate_Wood", (0.52, 0.34, 0.16, 1.0), rough=0.78)
    m_slat = mat("Crate_Slat", (0.43, 0.27, 0.12, 1.0), rough=0.82)
    m_steel = mat("Crate_Steel", (0.14, 0.18, 0.22, 1.0), rough=0.42, metal=0.72)
    m_strap = mat("Crate_Strap", (0.88, 0.62, 0.12, 1.0), rough=0.52)
    m_cross = mat("Crate_Med", (0.12, 0.62, 0.45, 1.0), rough=0.4, emit=0.35)

    # Core slatted wooden body
    box("Core", (0, 0, 0.34), (0.84, 0.72, 0.64), m_wood, bev=0.025)
    # Recessed plank ribs around sides
    for sz in (0.14, 0.34, 0.54):
        box(f"SlatF_{sz}", (0, -0.375, sz), (0.86, 0.03, 0.13), m_slat, bev=0.008)
        box(f"SlatB_{sz}", (0, 0.375, sz), (0.86, 0.03, 0.13), m_slat, bev=0.008)
    # Corner steel protectors
    for sx in (-0.42, 0.42):
        for sy in (-0.36, 0.36):
            box(f"Corner_{sx}_{sy}", (sx, sy, 0.34), (0.065, 0.065, 0.68), m_steel, bev=0.01)
    # Ratchet straps & side handles
    for sx in (-0.24, 0.24):
        box(f"Strap_{sx}", (sx, 0, 0.345), (0.06, 0.78, 0.69), m_strap, bev=0.005)
    for sx in (-0.46, 0.46):
        cyl(f"Handle_{sx}", (sx, 0, 0.44), 0.02, 0.24, m_steel, rot=(math.pi / 2, 0, 0), verts=10)
    # Neutral aid placard on lid
    box("Placard", (0, 0, 0.67), (0.34, 0.28, 0.02), m_cross, bev=0.006)
    export_asset(out_dir, "supply_crate")


def build_breaker_cabinet(out_dir: Path) -> None:
    reset_scene()
    m_pad = mat("Brk_Pad", (0.34, 0.38, 0.42, 1.0), rough=0.88)
    m_body = mat("Brk_Body", (0.28, 0.33, 0.38, 1.0), rough=0.46, metal=0.58)
    m_dark = mat("Brk_Dark", (0.10, 0.13, 0.16, 1.0), rough=0.48, metal=0.68)
    m_warn = mat("Brk_Warn", (0.94, 0.64, 0.08, 1.0), rough=0.38)
    m_pipe = mat("Brk_Pipe", (0.48, 0.52, 0.57, 1.0), rough=0.34, metal=0.78)

    box("Pad", (0, 0, 0.1), (1.7, 1.3, 0.2), m_pad, bev=0.03)
    box("Enclosure", (0, 0, 1.02), (1.16, 0.62, 1.66), m_body, bev=0.04)
    box("RainHood", (0, -0.05, 1.88), (1.26, 0.78, 0.08), m_dark, bev=0.02)
    # Hinged front door frame & louvers
    box("DoorPanel", (0, -0.325, 1.02), (1.02, 0.04, 1.48), m_body, bev=0.015)
    for lz in (0.45, 0.54, 0.63, 0.72):
        box(f"Louver_{lz}", (0, -0.355, lz), (0.68, 0.025, 0.04), m_dark, rot=(0.35, 0, 0))
    # Latch handle + warning sign
    box("Latch", (0.36, -0.365, 1.02), (0.06, 0.06, 0.28), m_dark, bev=0.01)
    box("WarnPlate", (0, -0.355, 1.44), (0.42, 0.02, 0.28), m_warn, bev=0.006)
    # Dual galvanized conduit pipes running to ground
    for sx in (-0.34, 0.34):
        cyl(f"Conduit_{sx}", (sx, 0.12, 0.9), 0.055, 1.7, m_pipe, verts=14)
    export_asset(out_dir, "breaker_cabinet")


def build_street_lamp(out_dir: Path) -> None:
    reset_scene()
    m_metal = mat("Lamp_Metal", (0.24, 0.28, 0.33, 1.0), rough=0.38, metal=0.72)
    m_dark = mat("Lamp_Dark", (0.10, 0.13, 0.16, 1.0), rough=0.45, metal=0.6)
    m_led = mat("Lamp_LED", (1.0, 0.92, 0.68, 1.0), rough=0.15, emit=4.2)

    cyl("BaseFlange", (0, 0, 0.08), 0.28, 0.16, m_dark, verts=12)
    cone("Pole", (0, 0, 2.75), 0.11, 0.065, 5.2, m_metal, verts=12)
    cyl("Arm", (0, -0.58, 5.38), 0.045, 1.32, m_metal, rot=(1.32, 0, 0), verts=10)
    box("HeadHousing", (0, -1.25, 5.56), (0.34, 0.68, 0.14), m_dark, bev=0.03)
    box("Diffuser", (0, -1.28, 5.47), (0.26, 0.52, 0.04), m_led, bev=0.01)
    export_asset(out_dir, "street_lamp")


def build_coastal_tree(out_dir: Path) -> None:
    reset_scene()
    m_bark = mat("Tree_Bark", (0.28, 0.20, 0.14, 1.0), rough=0.94)
    m_leaf1 = mat("Tree_LeafA", (0.12, 0.28, 0.16, 1.0), rough=0.84)
    m_leaf2 = mat("Tree_LeafB", (0.16, 0.34, 0.19, 1.0), rough=0.82)
    m_leaf3 = mat("Tree_LeafC", (0.09, 0.22, 0.13, 1.0), rough=0.86)

    # Flared root base + slightly curving tapered trunk
    cone("RootFlare", (0, 0, 0.35), 0.38, 0.20, 0.7, m_bark, verts=12)
    cone("TrunkLow", (0.03, 0.02, 1.45), 0.21, 0.14, 1.8, m_bark, rot=(0.03, 0.05, 0), verts=12)
    cone("TrunkTop", (0.09, -0.02, 2.75), 0.14, 0.08, 1.25, m_bark, rot=(-0.04, 0.06, 0), verts=12)

    # Tucked interior limbs (kept strictly BELOW canopy shells so zero sticks poke out!)
    limbs = [
        ((0.28, 0.14, 2.95), (0.35, -0.5, 0.2), 0.75),
        ((-0.30, -0.10, 3.05), (-0.28, 0.55, 0.1), 0.72),
        ((0.06, -0.32, 3.15), (0.52, 0.12, 0.0), 0.68),
    ]
    for i, (loc, rot, d) in enumerate(limbs):
        cone(f"Branch_{i}", loc, 0.07, 0.035, d, m_bark, rot=rot, verts=8)

    # Organic layered canopy with multi-scale leaf clusters (deep monsoon green)
    clusters = [
        ((0.05, 0.02, 3.85), (1.35, 1.25, 0.92), m_leaf3),
        ((0.68, 0.32, 3.55), (1.12, 1.05, 0.74), m_leaf1),
        ((-0.72, -0.28, 3.68), (1.08, 0.96, 0.72), m_leaf2),
        ((0.12, -0.78, 3.82), (0.98, 0.92, 0.68), m_leaf1),
        ((-0.32, 0.72, 4.02), (0.94, 0.90, 0.66), m_leaf2),
        ((0.18, 0.10, 4.55), (1.22, 1.12, 0.80), m_leaf2),
        ((0.88, -0.42, 3.62), (0.82, 0.76, 0.58), m_leaf3),
        ((-0.58, 0.38, 3.48), (0.78, 0.74, 0.54), m_leaf3),
    ]
    for i, (loc, scl, lmat) in enumerate(clusters):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=1.0, location=loc)
        leaf = bpy.context.active_object
        leaf.name = f"Canopy_{i}"
        leaf.scale = scl
        bpy.ops.object.transform_apply(scale=True)
        # Subtle organic vertex displacement
        for v in leaf.data.vertices:
            n = math.sin(v.co.x * 3.7 + i) * math.cos(v.co.y * 3.1 - i) * math.sin(v.co.z * 2.9)
            v.co *= 1.0 + n * 0.11
        bpy.ops.object.shade_smooth()
        leaf.data.materials.append(lmat)
    export_asset(out_dir, "coastal_tree")


def build_coastal_palm(out_dir: Path) -> None:
    reset_scene()
    m_bark = mat("Palm_Trunk", (0.36, 0.27, 0.19, 1.0), rough=0.94)
    m_frond1 = mat("Palm_FrondA", (0.14, 0.34, 0.17, 1.0), rough=0.78)
    m_frond2 = mat("Palm_FrondB", (0.10, 0.27, 0.14, 1.0), rough=0.82)

    # Segmented curved coconut palm trunk
    segs = 8
    cx, cy, cz = 0.0, 0.0, 0.0
    for s in range(segs):
        h = 0.88
        tilt = 0.06 + s * 0.022
        cone(f"Seg_{s}", (cx, cy, cz + h / 2), 0.21 - s * 0.015, 0.18 - s * 0.013, h + 0.05, m_bark, rot=(0, tilt, 0), verts=10)
        cx += math.sin(tilt) * h * 0.92
        cz += math.cos(tilt) * h * 0.96

    # Coconut cluster tucked beneath crown
    for i in range(4):
        ang = i * (math.pi / 2)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.14, location=(cx + math.cos(ang) * 0.18, cy + math.sin(ang) * 0.18, cz - 0.12))
        bpy.context.active_object.data.materials.append(m_bark)

    # 10 multi-segment gracefully arching fronds
    for i in range(10):
        ang = (i / 10.0) * math.pi * 2
        fmat = m_frond1 if i % 2 == 0 else m_frond2
        r0 = 0.55
        pitch0 = -0.18 if i % 2 == 0 else 0.08
        for seg, (dist, w, l, pitch, dz) in enumerate([
            (0.62, 0.42, 1.25, pitch0, 0.10),
            (1.58, 0.36, 1.15, pitch0 + 0.48, -0.18),
            (2.38, 0.18, 0.85, pitch0 + 0.95, -0.78),
        ]):
            _ = r0
            fx = cx + math.cos(ang) * dist
            fy = cy + math.sin(ang) * dist
            f = box(f"Frond_{i}_{seg}", (fx, fy, cz + dz), (l, w, 0.045), fmat, rot=(0.0, pitch, ang), bev=0.012)
            bpy.ops.object.shade_smooth()
            _ = f
    export_asset(out_dir, "coastal_palm")


def build_civilian_meera(out_dir: Path) -> None:
    reset_scene()
    m_skin = mat("Civ_Skin", (0.52, 0.34, 0.24, 1.0), rough=0.62)
    m_hair = mat("Civ_Hair", (0.06, 0.05, 0.05, 1.0), rough=0.65)
    m_kurta = mat("Civ_Kurta", (0.16, 0.44, 0.48, 1.0), rough=0.78)
    m_shawl = mat("Civ_Shawl", (0.54, 0.32, 0.68, 1.0), rough=0.82)
    m_pants = mat("Civ_Pants", (0.18, 0.20, 0.26, 1.0), rough=0.85)
    m_sandal = mat("Civ_Sandal", (0.28, 0.17, 0.10, 1.0), rough=0.75)

    # Legs + sandals flush on Z=0
    for sx in (-0.11, 0.11):
        box(f"Foot_{sx}", (sx, -0.04, 0.04), (0.11, 0.22, 0.08), m_sandal, bev=0.02)
        cyl(f"Leg_{sx}", (sx, 0, 0.42), 0.072, 0.72, m_pants, verts=12)
    # Tunic/kurta torso + shoulders
    cone("Tunic", (0, 0, 0.92), 0.23, 0.18, 0.74, m_kurta, verts=16)
    box("Torso", (0, 0, 1.18), (0.38, 0.22, 0.42), m_kurta, bev=0.08)
    # Draped coastal shawl across shoulders
    box("Shawl", (0, -0.02, 1.24), (0.43, 0.25, 0.28), m_shawl, bev=0.07)
    box("ShawlTail", (0.16, 0.13, 1.02), (0.14, 0.06, 0.48), m_shawl, rot=(0.14, 0, 0), bev=0.02)
    # Arms + hands
    for sx in (-0.24, 0.24):
        cyl(f"Arm_{sx}", (sx, 0, 1.06), 0.055, 0.48, m_kurta, rot=(0.08, -sx * 0.4, 0), verts=10)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.052, location=(sx * 1.06, -0.02, 0.80))
        bpy.context.active_object.data.materials.append(m_skin)
    # Neck, head, hair bun
    cyl("Neck", (0, 0, 1.42), 0.058, 0.12, m_skin, verts=12)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.128, location=(0, 0, 1.56))
    bpy.context.active_object.data.materials.append(m_skin)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.135, location=(0, 0.02, 1.60))
    hair = bpy.context.active_object
    hair.scale = (1.02, 1.08, 0.96)
    bpy.ops.object.transform_apply(scale=True)
    hair.data.materials.append(m_hair)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.068, location=(0, 0.14, 1.54))
    bpy.context.active_object.data.materials.append(m_hair)
    export_asset(out_dir, "civilian_meera")


def build_depot_warehouse(out_dir: Path) -> None:
    reset_scene()
    m_wall = mat("Dep_Wall", (0.34, 0.39, 0.44, 1.0), rough=0.72, metal=0.22)
    m_roof = mat("Dep_Roof", (0.14, 0.38, 0.38, 1.0), rough=0.52, metal=0.38)
    m_door = mat("Dep_Door", (0.20, 0.24, 0.29, 1.0), rough=0.45, metal=0.58)
    m_trim = mat("Dep_Trim", (0.88, 0.56, 0.08, 1.0), rough=0.4)
    m_plinth = mat("Dep_Plinth", (0.24, 0.27, 0.31, 1.0), rough=0.88)

    box("Plinth", (0, 0, 0.22), (18.6, 12.6, 0.44), m_plinth, bev=0.06)
    box("MainHall", (0, 0, 3.6), (17.8, 11.6, 6.4), m_wall, bev=0.08)
    # Pitched industrial roof eaves
    box("RoofL", (0, -3.2, 7.15), (18.6, 6.9, 0.32), m_roof, rot=(0.14, 0, 0), bev=0.05)
    box("RoofR", (0, 3.2, 7.15), (18.6, 6.9, 0.32), m_roof, rot=(-0.14, 0, 0), bev=0.05)
    # Roll-up loading bay doors + safety stripe + awning
    for bx in (-4.4, 4.4):
        box(f"BayDoor_{bx}", (bx, -5.85, 2.35), (4.6, 0.14, 4.0), m_door, bev=0.02)
        box(f"BayHeader_{bx}", (bx, -6.45, 4.55), (5.2, 1.3, 0.16), m_trim, rot=(0.14, 0, 0))
    # Safety bollards
    for bx in (-7.2, -1.6, 1.6, 7.2):
        cyl(f"Bollard_{bx}", (bx, -6.7, 0.55), 0.16, 1.1, m_trim, verts=12)
    # Rooftop turbine vents
    for vx in (-5.0, 0.0, 5.0):
        cyl(f"Vent_{vx}", (vx, 0.0, 7.75), 0.48, 0.58, m_door, verts=14)
    export_asset(out_dir, "depot_warehouse")


def build_community_shelter(out_dir: Path) -> None:
    reset_scene()
    m_wall = mat("Sh_Wall", (0.72, 0.75, 0.76, 1.0), rough=0.78)
    m_teal = mat("Sh_Teal", (0.08, 0.46, 0.44, 1.0), rough=0.45, metal=0.22)
    m_glass = mat("Sh_Glass", (0.98, 0.86, 0.52, 1.0), rough=0.18, emit=0.95)
    m_solar = mat("Sh_Solar", (0.06, 0.14, 0.28, 1.0), rough=0.16, metal=0.72)
    m_plinth = mat("Sh_Plinth", (0.36, 0.40, 0.44, 1.0), rough=0.88)

    box("Plinth", (0, 0, 0.24), (16.8, 13.6, 0.48), m_plinth, bev=0.06)
    box("Hall", (0, 0.6, 3.2), (15.6, 10.6, 5.4), m_wall, bev=0.08)
    # Broad protective canopy over welcoming colonnade
    box("Canopy", (0, -5.0, 4.9), (16.6, 4.2, 0.28), m_teal, rot=(0.08, 0, 0), bev=0.04)
    for cx in (-6.8, -3.4, 0.0, 3.4, 6.8):
        cyl(f"Col_{cx}", (cx, -6.2, 2.5), 0.24, 4.6, m_wall, verts=14)
    # Warm lit lobby glass bays
    for gx in (-4.4, 0.0, 4.4):
        box(f"LobbyGlass_{gx}", (gx, -4.75, 2.2), (3.2, 0.12, 3.0), m_glass)
    # Accessible entry ramp
    box("Ramp", (0, -7.2, 0.22), (4.4, 2.6, 0.24), m_plinth, rot=(-0.12, 0, 0))
    # Rooftop parapet + solar panel arrays
    box("Parapet", (0, 0.6, 6.08), (16.0, 11.0, 0.44), m_teal, bev=0.04)
    for sx in (-4.2, 0.0, 4.2):
        box(f"Solar_{sx}", (sx, 0.8, 6.75), (3.4, 2.8, 0.09), m_solar, rot=(0.24, 0, 0))
    export_asset(out_dir, "community_shelter")


def build_rescue_boat(out_dir: Path) -> None:
    reset_scene()
    m_orange = mat("Boat_Orange", (0.88, 0.30, 0.06, 1.0), rough=0.36)
    m_hull = mat("Boat_Hull", (0.14, 0.19, 0.25, 1.0), rough=0.48, metal=0.22)
    m_dark = mat("Boat_Dark", (0.06, 0.08, 0.11, 1.0), rough=0.45, metal=0.45)
    m_steel = mat("Boat_Steel", (0.62, 0.67, 0.72, 1.0), rough=0.26, metal=0.85)
    m_light = mat("Boat_Light", (0.98, 0.88, 0.42, 1.0), rough=0.18, emit=3.2)
    m_stripe = mat("Boat_Stripe", (0.94, 0.96, 0.98, 1.0), rough=0.32)

    box("Deck", (0, 0, 0.22), (1.85, 3.85, 0.28), m_hull, bev=0.05)
    box("Transom", (0, -1.9, 0.48), (1.92, 0.18, 0.56), m_hull, bev=0.03)
    box("BowDeck", (0, 1.98, 0.36), (1.55, 0.72, 0.22), m_hull, rot=(0.24, 0, 0), bev=0.04)
    for sx in (-1.0, 1.0):
        cyl(f"Tube_{sx}", (sx, -0.05, 0.42), 0.32, 3.65, m_orange, rot=(math.pi / 2, 0, 0), verts=24)
        cyl(f"TubeCapB_{sx}", (sx, -1.88, 0.42), 0.31, 0.2, m_dark, rot=(math.pi / 2, 0, 0), verts=16)
        cyl(f"Stripe_{sx}", (sx * 1.01, -0.05, 0.44), 0.326, 0.42, m_stripe, rot=(math.pi / 2, 0, 0), verts=24)
        cyl(f"Rail_{sx}", (sx * 0.94, 0.0, 0.8), 0.028, 2.5, m_steel, rot=(math.pi / 2, 0, 0), verts=12)
    cyl("BowTube", (0, 2.15, 0.46), 0.3, 1.85, m_orange, rot=(0, math.pi / 2, 0), verts=22)
    box("BenchRear", (0, -0.65, 0.46), (1.6, 0.48, 0.14), m_dark, bev=0.025)
    box("BenchFront", (0, 0.8, 0.46), (1.6, 0.48, 0.14), m_dark, bev=0.025)
    # Helm console + steering wheel
    box("Console", (0.28, -0.1, 0.72), (0.48, 0.42, 0.72), m_hull, bev=0.03)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.14, minor_radius=0.02, location=(0.28, -0.34, 0.96), rotation=(1.15, 0, 0))
    bpy.context.active_object.data.materials.append(m_dark)
    # Outboard motor + prop guard
    box("MotorCowling", (0, -2.22, 0.68), (0.44, 0.56, 0.52), m_dark, bev=0.06)
    box("MotorShaft", (0, -2.2, 0.25), (0.14, 0.18, 0.62), m_dark, bev=0.02)
    cyl("PropGuard", (0, -2.22, -0.04), 0.22, 0.14, m_steel, rot=(math.pi / 2, 0, 0), verts=18)
    for sx in (-0.82, 0.82):
        cyl(f"ArchPost_{sx}", (sx, -1.78, 0.95), 0.035, 1.05, m_steel, verts=12)
    cyl("ArchTop", (0, -1.78, 1.48), 0.035, 1.72, m_steel, rot=(0, math.pi / 2, 0), verts=12)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.095, location=(0, -1.78, 1.62))
    bpy.context.active_object.data.materials.append(m_light)
    export_asset(out_dir, "rescue_boat")


def build_utility_truck(out_dir: Path) -> None:
    reset_scene()
    m_teal = mat("Truck_Teal", (0.06, 0.44, 0.42, 1.0), rough=0.34, metal=0.32)
    m_frame = mat("Truck_Frame", (0.09, 0.12, 0.16, 1.0), rough=0.52, metal=0.48)
    m_bed = mat("Truck_Bed", (0.26, 0.30, 0.35, 1.0), rough=0.66, metal=0.25)
    m_glass = mat("Truck_Glass", (0.58, 0.78, 0.88, 1.0), rough=0.08, metal=0.65)
    m_tire = mat("Truck_Tire", (0.04, 0.05, 0.06, 1.0), rough=0.88)
    m_rim = mat("Truck_Rim", (0.64, 0.69, 0.74, 1.0), rough=0.26, metal=0.82)
    m_amber = mat("Truck_Amber", (0.96, 0.65, 0.10, 1.0), rough=0.18, emit=2.8)
    m_head = mat("Truck_Headlight", (0.99, 0.96, 0.78, 1.0), rough=0.14, emit=3.6)
    m_tail = mat("Truck_Taillight", (0.88, 0.12, 0.15, 1.0), rough=0.2, emit=2.2)

    box("Chassis", (0, 0, 0.72), (1.96, 5.1, 0.34), m_frame, bev=0.04)
    box("FrontBumper", (0, 2.58, 0.68), (2.22, 0.28, 0.34), m_frame, bev=0.04)
    box("RearBumper", (0, -2.62, 0.66), (2.18, 0.2, 0.28), m_frame, bev=0.03)
    box("CabMain", (0, 1.15, 1.56), (2.18, 1.85, 1.44), m_teal, bev=0.08)
    box("Hood", (0, 2.22, 1.18), (2.12, 0.78, 0.68), m_teal, rot=(-0.1, 0, 0), bev=0.06)
    box("Windshield", (0, 2.08, 1.72), (1.92, 0.08, 0.72), m_glass, rot=(-0.18, 0, 0))
    box("Grille", (0, 2.6, 1.08), (1.58, 0.08, 0.42), m_frame, bev=0.015)
    box("Lightbar", (0, 1.35, 2.38), (1.28, 0.24, 0.14), m_amber, bev=0.03)
    for sx in (-1.18, 1.18):
        box(f"Mirror_{sx}", (sx, 1.65, 1.68), (0.16, 0.22, 0.36), m_frame, bev=0.02)
        box(f"StepRail_{sx}", (sx * 0.94, 1.15, 0.56), (0.16, 1.4, 0.08), m_frame, bev=0.01)
    box("BedFloor", (0, -1.2, 0.98), (2.2, 2.86, 0.2), m_bed, bev=0.025)
    for sx in (-1.06, 1.06):
        box(f"BedWall_{sx}", (sx, -1.2, 1.36), (0.1, 2.86, 0.62), m_bed, bev=0.02)
        for ry in (-2.2, -1.45, -0.7, 0.0):
            box(f"Rib_{sx}_{ry}", (sx * 1.03, ry, 1.36), (0.06, 0.08, 0.66), m_frame)
    box("Tailgate", (0, -2.6, 1.36), (2.18, 0.1, 0.62), m_bed, bev=0.02)
    for sx in (-0.82, 0.82):
        box(f"Headlight_{sx}", (sx, 2.62, 1.06), (0.36, 0.08, 0.2), m_head, bev=0.02)
        box(f"Taillight_{sx}", (sx, -2.69, 0.92), (0.34, 0.06, 0.16), m_tail, bev=0.015)
    for wx in (-1.06, 1.06):
        for wy in (1.58, -1.46):
            cyl(f"Tire_{wx}_{wy}", (wx, wy, 0.46), 0.46, 0.34, m_tire, rot=(0, math.pi / 2, 0), verts=24)
            cyl(f"Rim_{wx}_{wy}", (wx * 1.04, wy, 0.46), 0.24, 0.3, m_rim, rot=(0, math.pi / 2, 0), verts=16)
    export_asset(out_dir, "utility_truck")


def build_pump_station(out_dir: Path) -> None:
    reset_scene()
    m_pad = mat("Pump_Pad", (0.36, 0.40, 0.44, 1.0), rough=0.88)
    m_amber = mat("Pump_Amber", (0.86, 0.48, 0.06, 1.0), rough=0.36, metal=0.26)
    m_steel = mat("Pump_Steel", (0.14, 0.18, 0.23, 1.0), rough=0.4, metal=0.75)
    m_brass = mat("Pump_Brass", (0.82, 0.64, 0.22, 1.0), rough=0.28, metal=0.86)
    m_hose = mat("Pump_Hose", (0.07, 0.09, 0.12, 1.0), rough=0.82)
    m_valve = mat("Pump_Valve", (0.86, 0.18, 0.22, 1.0), rough=0.34, metal=0.28)

    box("Pad", (0, 0, 0.12), (2.6, 2.2, 0.24), m_pad, bev=0.04)
    box("Housing", (0, 0, 0.72), (1.62, 1.06, 0.94), m_amber, bev=0.06)
    for sx in (-0.86, 0.86):
        for sy in (-0.56, 0.56):
            cyl(f"CageP_{sx}_{sy}", (sx, sy, 0.78), 0.042, 1.08, m_steel, verts=12)
    box("CageTop", (0, 0, 1.32), (1.78, 1.18, 0.08), m_steel, bev=0.02)
    cyl("Exhaust", (-0.52, -0.18, 1.48), 0.09, 0.62, m_steel, verts=14)
    cyl("Gauge", (0.38, -0.56, 0.98), 0.11, 0.08, m_brass, rot=(math.pi / 2, 0, 0), verts=16)
    cyl("IntakeFlange", (-1.02, 0, 0.62), 0.22, 0.45, m_steel, rot=(0, math.pi / 2, 0), verts=18)
    cyl("Hose", (-2.05, 0, 0.22), 0.13, 2.3, m_hose, rot=(0, 1.48, 0), verts=16)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.22, minor_radius=0.038, location=(0, -0.62, 0.78), rotation=(math.pi / 2, 0, 0))
    bpy.context.active_object.data.materials.append(m_valve)
    export_asset(out_dir, "pump_station")


def build_coastal_building(out_dir: Path, name: str, w: float, d: float, floors: int, wall_rgba, trim_rgba, shutter_rgba) -> None:
    reset_scene()
    m_wall = mat(f"{name}_Wall", wall_rgba, rough=0.84)
    m_trim = mat(f"{name}_Trim", trim_rgba, rough=0.68)
    m_shutter = mat(f"{name}_Shutter", shutter_rgba, rough=0.65)
    m_glass = mat(f"{name}_Glass", (0.10, 0.16, 0.22, 1.0), rough=0.18, metal=0.32)
    m_glow = mat(f"{name}_Lit", (0.95, 0.74, 0.36, 1.0), rough=0.25, emit=1.1)
    m_tank = mat(f"{name}_Tank", (0.12, 0.16, 0.20, 1.0), rough=0.5)
    m_ac = mat(f"{name}_AC", (0.76, 0.78, 0.80, 1.0), rough=0.45, metal=0.35)

    fh = 3.2
    h = floors * fh
    box("Plinth", (0, 0, 0.18), (w + 0.6, d + 0.6, 0.36), m_trim, bev=0.04)
    box("Body", (0, 0, h / 2 + 0.2), (w, d, h), m_wall, bev=0.06)
    box("Parapet", (0, 0, h + 0.42), (w + 0.44, d + 0.44, 0.48), m_trim, bev=0.04)
    box("StairHead", (-w * 0.24, d * 0.18, h + 1.25), (2.4, 2.2, 2.1), m_wall, bev=0.04)
    cyl("RoofTank", (w * 0.25, -d * 0.18, h + 1.32), 0.72, 1.5, m_tank, verts=18)

    for fl in range(floors):
        z = 0.2 + (fl + 0.55) * fh
        box(f"Belt_{fl}", (0, 0, 0.2 + (fl + 1) * fh), (w + 0.3, d + 0.3, 0.16), m_trim)
        if fl > 0:
            box(f"Balcony_{fl}", (0, -d / 2 - 0.52, z - 0.78), (w * 0.72, 1.05, 0.14), m_trim, bev=0.02)
            box(f"Rail_{fl}", (0, -d / 2 - 0.98, z - 0.32), (w * 0.72, 0.08, 0.88), m_trim)
            box(f"AC_{fl}", (w * 0.34, -d / 2 - 0.28, z - 0.18), (0.85, 0.38, 0.56), m_ac, bev=0.02)
        for wx in (-w * 0.28, 0, w * 0.28):
            win_m = m_glow if (fl == 0 and wx == 0) or (fl == 1 and wx > 0) else m_glass
            box(f"WinF_{fl}_{wx:.1f}", (wx, -d / 2 - 0.04, z), (1.28, 0.1, 1.32), win_m)
            box(f"WinB_{fl}_{wx:.1f}", (wx, d / 2 + 0.04, z), (1.28, 0.1, 1.32), m_glass)
            box(f"ChajjaF_{fl}_{wx:.1f}", (wx, -d / 2 - 0.28, z + 0.74), (1.56, 0.48, 0.1), m_trim)
            # Decorative wooden side shutters
            box(f"ShutL_{fl}_{wx:.1f}", (wx - 0.76, -d / 2 - 0.06, z), (0.22, 0.06, 1.28), m_shutter)
            box(f"ShutR_{fl}_{wx:.1f}", (wx + 0.76, -d / 2 - 0.06, z), (0.22, 0.06, 1.28), m_shutter)

    # Porch doorway + steps on front
    box("PorchDoor", (0, -d / 2 - 0.04, 1.22), (1.35, 0.12, 2.2), m_shutter)
    box("PorchStep", (0, -d / 2 - 0.55, 0.18), (2.2, 0.9, 0.36), m_trim, bev=0.03)
    export_asset(out_dir, name)


def main() -> None:
    out_dir = parse_out_dir()
    out_dir.mkdir(parents=True, exist_ok=True)
    print(f"Building ALL 12 realistic Blender GLBs in {out_dir} ...")
    build_supply_crate(out_dir)
    build_breaker_cabinet(out_dir)
    build_street_lamp(out_dir)
    build_coastal_tree(out_dir)
    build_coastal_palm(out_dir)
    build_civilian_meera(out_dir)
    build_depot_warehouse(out_dir)
    build_community_shelter(out_dir)
    build_rescue_boat(out_dir)
    build_utility_truck(out_dir)
    build_pump_station(out_dir)
    build_coastal_building(out_dir, "coastal_house", 9.6, 8.2, 2, (0.52, 0.36, 0.29, 1.0), (0.24, 0.27, 0.32, 1.0), (0.20, 0.14, 0.11, 1.0))
    build_coastal_building(out_dir, "coastal_apartment", 11.4, 9.2, 3, (0.31, 0.41, 0.45, 1.0), (0.19, 0.24, 0.28, 1.0), (0.12, 0.19, 0.22, 1.0))
    print("ALL 13 REALISTIC BLENDER GLB ASSETS EXPORTED.")


if __name__ == "__main__":
    main()
