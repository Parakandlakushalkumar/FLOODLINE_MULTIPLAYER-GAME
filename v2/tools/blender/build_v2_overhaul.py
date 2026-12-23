"""
FLOODLINE V2 — Overhaul Blender 5.3.1 World & Articulated Vehicle Builder.

CRITICAL COORDINATE CONVENTION:
  Blender uses Z-up, glTF export (`export_yup=True`) transforms:
    glTF(X, Y, Z) = Blender(X, Z, -Y)
  Therefore, to face **+Z FORWARD** in Three.js / glTF (matching `room.ts` yaw):
    - Vehicle FRONT (truck hood/cab/headlights, boat bow/spotlight) faces **-Y** in Blender!
    - Vehicle REAR (truck bed/taillights, boat transom/motor/prop) faces **+Y** in Blender!
  Articulated child objects (`Wheel_FL`, `Wheel_FR`, `Wheel_RL`, `Wheel_RR`, `Boat_Prop`,
  `Brake_L`, `Brake_R`) use clean origins so Three.js animates them in-place accurately.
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


def srgb_to_lin(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = "METRIC"
    bpy.context.scene.unit_settings.scale_length = 1.0


def mat(name: str, rgba: tuple[float, float, float, float], rough=0.65, metal=0.0, emit=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        col = (srgb_to_lin(rgba[0]), srgb_to_lin(rgba[1]), srgb_to_lin(rgba[2]), rgba[3])
        bsdf.inputs["Base Color"].default_value = col
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = metal
        if emit > 0 and "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = col
            bsdf.inputs["Emission Strength"].default_value = emit
    return m


def bevel(obj, width=0.03, segments=2):
    mod = obj.modifiers.new("Bev", "BEVEL")
    mod.width = width
    mod.segments = segments
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


def box(name: str, loc, size, material, rot=(0, 0, 0), bev=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bev > 0:
        bevel(o, bev, 2)
    o.data.materials.append(material)
    return o


def cyl(name: str, loc, radius: float, depth: float, material, rot=(0, 0, 0), verts=20):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    bpy.ops.object.shade_smooth()
    o.data.materials.append(material)
    return o


def empty(name: str, loc=(0, 0, 0)):
    bpy.ops.object.empty_add(type="PLAIN_AXES", location=loc)
    e = bpy.context.active_object
    e.name = name
    return e


def export_asset(out_dir: Path, name: str) -> None:
    blend_path = out_dir / f"{name}.blend"
    glb_path = out_dir / f"{name}.glb"
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
    # Do NOT apply rotation/scale blindly to empties with animated wheel pivots; keep export_apply=False for vehicles
    bpy.ops.export_scene.gltf(
        filepath=str(glb_path),
        export_format="GLB",
        export_yup=True,
        export_apply=False,
        export_materials="EXPORT",
    )
    print(f"  Exported {glb_path.name} ({os.path.getsize(glb_path) / 1024:.1f} KB)")


def build_utility_truck(out_dir: Path) -> None:
    """
    Canonical +Z forward in Three.js => FRONT faces -Y in Blender!
    Rear bed & tailgate face +Y in Blender => -Z in Three.js.
    """
    reset_scene()
    m_teal = mat("Truck_Teal", (0.08, 0.44, 0.43, 1.0), rough=0.34, metal=0.35)
    m_frame = mat("Truck_Frame", (0.11, 0.14, 0.18, 1.0), rough=0.52, metal=0.55)
    m_bed = mat("Truck_Bed", (0.24, 0.28, 0.33, 1.0), rough=0.68, metal=0.25)
    m_glass = mat("Truck_Glass", (0.18, 0.30, 0.38, 1.0), rough=0.08, metal=0.62)
    m_tire = mat("Truck_Tire", (0.07, 0.08, 0.09, 1.0), rough=0.88)
    m_rim = mat("Truck_Rim", (0.64, 0.69, 0.75, 1.0), rough=0.24, metal=0.85)
    m_amber = mat("Truck_Amber", (0.98, 0.66, 0.12, 1.0), rough=0.18, emit=3.2)
    m_head = mat("Truck_Headlight", (1.0, 0.96, 0.80, 1.0), rough=0.14, emit=4.0)
    m_tail = mat("Truck_Taillight", (0.90, 0.14, 0.16, 1.0), rough=0.2, emit=2.2)
    m_stripe = mat("Truck_Stripe", (0.92, 0.62, 0.10, 1.0), rough=0.38)

    # Sprung body parent so Three.js can pitch/roll the cab & bed independently on suspension!
    body = empty("Truck_Body", (0, 0, 0))

    parts = [
        box("Chassis", (0, 0, 0.70), (1.96, 5.10, 0.32), m_frame, bev=0.04),
        box("FrontBumper", (0, -2.58, 0.68), (2.26, 0.30, 0.36), m_frame, bev=0.04),
        box("BullBar", (0, -2.74, 1.06), (1.42, 0.10, 0.42), m_frame, bev=0.02),
        box("RearBumper", (0, 2.62, 0.66), (2.20, 0.22, 0.28), m_frame, bev=0.03),
        box("CabMain", (0, -1.10, 1.56), (2.18, 1.88, 1.46), m_teal, bev=0.08),
        box("CabStripeL", (-1.10, -1.10, 1.16), (0.04, 1.82, 0.16), m_stripe),
        box("CabStripeR", (1.10, -1.10, 1.16), (0.04, 1.82, 0.16), m_stripe),
        box("Hood", (0, -2.20, 1.16), (2.12, 0.80, 0.68), m_teal, rot=(0.10, 0, 0), bev=0.06),
        box("Windshield", (0, -2.06, 1.72), (1.92, 0.08, 0.72), m_glass, rot=(0.18, 0, 0)),
        box("Grille", (0, -2.60, 1.08), (1.56, 0.08, 0.42), m_frame, bev=0.015),
        box("Lightbar", (0, -1.32, 2.38), (1.32, 0.24, 0.14), m_amber, bev=0.03),
        box("RackL", (-0.98, 0.22, 1.86), (0.08, 0.08, 1.10), m_frame),
        box("RackR", (0.98, 0.22, 1.86), (0.08, 0.08, 1.10), m_frame),
        box("RackTop", (0, 0.22, 2.38), (2.06, 0.08, 0.08), m_frame),
        box("BedFloor", (0, 1.20, 0.96), (2.20, 2.86, 0.20), m_bed, bev=0.025),
        box("Tailgate", (0, 2.60, 1.34), (2.18, 0.10, 0.62), m_bed, bev=0.02),
    ]
    for sx in (-1.18, 1.18):
        parts.append(box(f"Mirror_{sx}", (sx, -1.62, 1.68), (0.16, 0.22, 0.36), m_frame, bev=0.02))
        parts.append(box(f"StepRail_{sx}", (sx * 0.94, -1.10, 0.56), (0.16, 1.40, 0.08), m_frame, bev=0.01))
    for sx in (-1.06, 1.06):
        parts.append(box(f"BedWall_{sx}", (sx, 1.20, 1.34), (0.10, 2.86, 0.62), m_bed, bev=0.02))
        for ry in (2.20, 1.45, 0.70, 0.0):
            parts.append(box(f"Rib_{sx}_{ry}", (sx * 1.03, ry, 1.34), (0.06, 0.08, 0.66), m_frame))
    for sx in (-0.82, 0.82):
        parts.append(box(f"Headlight_{sx}", (sx, -2.62, 1.06), (0.36, 0.08, 0.20), m_head, bev=0.02))
        bl = box(f"Brake_{'L' if sx < 0 else 'R'}", (sx, 2.68, 0.92), (0.36, 0.06, 0.18), m_tail, bev=0.015)
        parts.append(bl)
    for p in parts:
        p.parent = body

    # 4 Articulated Wheels centered at axle pivot (in Blender: Front is -Y, Rear is +Y)
    wheel_specs = [
        ("Wheel_FL", (1.06, -1.58, 0.46)),   # +X is LEFT when facing -Y!
        ("Wheel_FR", (-1.06, -1.58, 0.46)),  # -X is RIGHT when facing -Y!
        ("Wheel_RL", (1.06, 1.46, 0.46)),
        ("Wheel_RR", (-1.06, 1.46, 0.46)),
    ]
    for wname, (wx, wy, wz) in wheel_specs:
        pivot = empty(wname, (wx, wy, wz))
        tire = cyl(f"{wname}_Tire", (wx, wy, wz), 0.46, 0.34, m_tire, rot=(0, math.pi / 2, 0), verts=24)
        rim = cyl(f"{wname}_Rim", (wx + (0.04 if wx > 0 else -0.04), wy, wz), 0.24, 0.30, m_rim, rot=(0, math.pi / 2, 0), verts=16)
        spoke = box(f"{wname}_Spoke", (wx + (0.17 if wx > 0 else -0.17), wy, wz), (0.06, 0.38, 0.07), m_frame)
        for ch in (tire, rim, spoke):
            ch.parent = pivot
            ch.matrix_parent_inverse = pivot.matrix_world.inverted()

    export_asset(out_dir, "utility_truck")


def build_rescue_boat(out_dir: Path) -> None:
    """
    Canonical +Z forward in Three.js => BOW faces -Y in Blender!
    Transom, outboard motor & propeller face +Y in Blender => -Z in Three.js.
    """
    reset_scene()
    m_orange = mat("Boat_Orange", (0.90, 0.30, 0.06, 1.0), rough=0.34)
    m_hull = mat("Boat_Hull", (0.14, 0.19, 0.25, 1.0), rough=0.46, metal=0.24)
    m_dark = mat("Boat_Dark", (0.08, 0.10, 0.13, 1.0), rough=0.48, metal=0.45)
    m_steel = mat("Boat_Steel", (0.64, 0.69, 0.74, 1.0), rough=0.24, metal=0.86)
    m_light = mat("Boat_Light", (1.0, 0.90, 0.44, 1.0), rough=0.16, emit=3.6)
    m_stripe = mat("Boat_Stripe", (0.95, 0.97, 0.99, 1.0), rough=0.30)
    m_glass = mat("Boat_Windshield", (0.48, 0.74, 0.88, 1.0), rough=0.08, metal=0.55)

    box("Deck", (0, 0, 0.22), (1.88, 3.90, 0.28), m_hull, bev=0.05)
    box("Transom", (0, 1.92, 0.48), (1.94, 0.18, 0.56), m_hull, bev=0.03)
    box("BowDeck", (0, -1.98, 0.36), (1.56, 0.78, 0.22), m_hull, rot=(-0.22, 0, 0), bev=0.04)
    for sx in (-1.0, 1.0):
        cyl(f"Tube_{sx}", (sx, 0.04, 0.42), 0.33, 3.68, m_orange, rot=(math.pi / 2, 0, 0), verts=24)
        cyl(f"TubeRub_{sx}", (sx * 1.18, 0.04, 0.42), 0.09, 3.62, m_dark, rot=(math.pi / 2, 0, 0), verts=14)
        cyl(f"TubeCapB_{sx}", (sx, 1.88, 0.42), 0.32, 0.20, m_dark, rot=(math.pi / 2, 0, 0), verts=16)
        cyl(f"Stripe_{sx}", (sx * 1.01, -0.35, 0.44), 0.336, 0.44, m_stripe, rot=(math.pi / 2, 0, 0), verts=24)
        cyl(f"Rail_{sx}", (sx * 0.94, -0.10, 0.82), 0.028, 2.55, m_steel, rot=(math.pi / 2, 0, 0), verts=12)
    cyl("BowTube", (0, -2.18, 0.46), 0.31, 1.88, m_orange, rot=(0, math.pi / 2, 0), verts=22)
    box("BowSpot", (0, -2.36, 0.64), (0.28, 0.16, 0.14), m_light, bev=0.02)
    box("BenchRear", (0, 0.65, 0.46), (1.62, 0.48, 0.14), m_dark, bev=0.025)
    box("BenchFront", (0, -0.82, 0.46), (1.62, 0.48, 0.14), m_dark, bev=0.025)
    # Center-right helm console + angled windshield + steering wheel
    box("Console", (-0.28, 0.05, 0.72), (0.50, 0.44, 0.72), m_hull, bev=0.03)
    box("ConsoleGlass", (-0.28, -0.12, 1.18), (0.48, 0.05, 0.36), m_glass, rot=(0.24, 0, 0))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.14, minor_radius=0.022, location=(-0.28, 0.30, 0.96), rotation=(-1.15, 0, 0))
    bpy.context.active_object.data.materials.append(m_dark)
    # Outboard motor at +Y (stern / -Z in Three.js)
    box("MotorCowling", (0, 2.24, 0.68), (0.46, 0.56, 0.54), m_dark, bev=0.06)
    box("MotorShaft", (0, 2.22, 0.25), (0.14, 0.18, 0.62), m_dark, bev=0.02)
    cyl("PropGuard", (0, 2.24, -0.04), 0.24, 0.14, m_steel, rot=(math.pi / 2, 0, 0), verts=18)

    # Spinning propeller pivot
    prop_pivot = empty("Boat_Prop", (0, 2.38, -0.04))
    for i in range(3):
        ang = i * (2 * math.pi / 3)
        blade = box(f"PropBlade_{i}", (0, 2.38, -0.04), (0.04, 0.04, 0.34), m_steel, rot=(0.3, ang, 0))
        blade.parent = prop_pivot
        blade.matrix_parent_inverse = prop_pivot.matrix_world.inverted()

    # Rear safety arch + strobe beacon + orange life ring
    for sx in (-0.82, 0.82):
        cyl(f"ArchPost_{sx}", (sx, 1.78, 0.98), 0.036, 1.10, m_steel, verts=12)
    cyl("ArchTop", (0, 1.78, 1.52), 0.036, 1.72, m_steel, rot=(0, math.pi / 2, 0), verts=12)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.098, location=(0, 1.78, 1.66))
    bpy.context.active_object.data.materials.append(m_light)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.22, minor_radius=0.055, location=(0.98, 1.25, 0.82), rotation=(0, math.pi / 2, 0))
    bpy.context.active_object.data.materials.append(m_orange)
    export_asset(out_dir, "rescue_boat")


def build_truss_bridge(out_dir: Path) -> None:
    reset_scene()
    m_deck = mat("Br_Deck", (0.28, 0.32, 0.37, 1.0), rough=0.84)
    m_curb = mat("Br_Curb", (0.58, 0.56, 0.44, 1.0), rough=0.82)
    m_steel = mat("Br_Steel", (0.16, 0.22, 0.28, 1.0), rough=0.42, metal=0.78)
    m_pier = mat("Br_Pier", (0.30, 0.34, 0.38, 1.0), rough=0.90)
    m_warn = mat("Br_Warn", (0.90, 0.62, 0.12, 1.0), rough=0.45)

    span = 34.0
    width = 10.0
    box("RoadDeck", (0, 0, 0.60), (span, width, 0.42), m_deck, bev=0.04)
    for sy in (-width / 2 + 0.32, width / 2 - 0.32):
        box(f"Curb_{sy}", (0, sy, 0.92), (span, 0.62, 0.28), m_curb, bev=0.03)
        box(f"Hazard_{sy}", (0, sy, 1.08), (span, 0.18, 0.06), m_warn)
        # Pratt steel side truss chords + vertical posts + diagonal struts
        box(f"TopChord_{sy}", (0, sy, 4.95), (span - 4.0, 0.28, 0.28), m_steel, bev=0.02)
        for bx in range(-15, 16, 5):
            box(f"Vert_{sy}_{bx}", (bx, sy, 2.95), (0.26, 0.26, 4.10), m_steel)
        for bx in (-12.5, -7.5, -2.5, 2.5, 7.5, 12.5):
            ang = 0.72 if bx < 0 else -0.72
            box(f"Diag_{sy}_{bx}", (bx, sy, 2.95), (0.18, 0.18, 5.80), m_steel, rot=(0, ang, 0))
    # Overhead portal cross-bracing beams
    for bx in (-15, -5, 5, 15):
        box(f"Cross_{bx}", (bx, 0, 4.95), (0.26, width - 0.64, 0.24), m_steel)
    # Concrete canal piers
    for px in (-10.0, 0.0, 10.0):
        cyl(f"PierL_{px}", (px, -3.2, -0.55), 0.78, 2.1, m_pier, verts=12)
        cyl(f"PierR_{px}", (px, 3.2, -0.55), 0.78, 2.1, m_pier, verts=12)
        box(f"PierCap_{px}", (px, 0, 0.30), (1.45, width - 1.2, 0.48), m_pier, bev=0.04)
    export_asset(out_dir, "truss_bridge")


def build_flood_gauge(out_dir: Path) -> None:
    reset_scene()
    m_post = mat("Fg_Post", (0.20, 0.24, 0.28, 1.0), rough=0.52, metal=0.68)
    m_board = mat("Fg_Board", (0.95, 0.74, 0.12, 1.0), rough=0.45)
    m_tick = mat("Fg_Tick", (0.08, 0.09, 0.11, 1.0), rough=0.62)
    m_base = mat("Fg_Base", (0.32, 0.36, 0.40, 1.0), rough=0.90)

    cyl("Base", (0, 0, 0.16), 0.38, 0.32, m_base, verts=10)
    box("Post", (0, 0.06, 1.85), (0.14, 0.14, 3.45), m_post, bev=0.015)
    box("Board", (0, -0.04, 1.80), (0.44, 0.06, 2.85), m_board, bev=0.01)
    box("Header", (0, -0.04, 3.38), (0.64, 0.06, 0.34), m_board, bev=0.01)
    # Dark depth ruler ticks (every 0.28m)
    for i in range(9):
        z = 0.62 + i * 0.28
        w = 0.28 if i % 2 == 0 else 0.18
        box(f"Tick_{i}", (-0.06 if i % 2 else 0, -0.08, z), (w, 0.02, 0.055), m_tick)
    export_asset(out_dir, "flood_gauge")


def build_coastal_rock_cluster(out_dir: Path) -> None:
    reset_scene()
    m_rock_dark = mat("Rock_Wet", (0.18, 0.21, 0.24, 1.0), rough=0.62)
    m_rock_moss = mat("Rock_Moss", (0.20, 0.28, 0.20, 1.0), rough=0.84)

    specs = [
        ((0.0, 0.0, 0.42), (1.35, 1.05, 0.72), m_rock_dark),
        ((0.92, 0.34, 0.30), (0.88, 0.76, 0.56), m_rock_moss),
        ((-0.82, -0.28, 0.24), (0.72, 0.64, 0.42), m_rock_dark),
        ((0.35, -0.68, 0.20), (0.56, 0.48, 0.34), m_rock_moss),
    ]
    for i, (loc, scl, rmat) in enumerate(specs):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=1.0, location=loc)
        o = bpy.context.active_object
        o.scale = scl
        bpy.ops.object.transform_apply(scale=True)
        for v in o.data.vertices:
            n = math.sin(v.co.x * 3.1 + i * 2) * math.cos(v.co.y * 2.7 - i) * math.sin(v.co.z * 3.4)
            v.co *= 1.0 + n * 0.16
            if v.co.z < 0.0:
                v.co.z = 0.0
        bpy.ops.object.shade_smooth()
        o.data.materials.append(rmat)
    export_asset(out_dir, "coastal_rock_cluster")


def build_shore_shrub(out_dir: Path) -> None:
    reset_scene()
    m_leaf1 = mat("Shrub_A", (0.09, 0.25, 0.15, 1.0), rough=0.84)
    m_leaf2 = mat("Shrub_B", (0.14, 0.33, 0.18, 1.0), rough=0.80)
    m_flower = mat("Shrub_Tip", (0.72, 0.78, 0.66, 1.0), rough=0.72)

    for i in range(10):
        ang = (i / 10.0) * math.pi * 2
        tilt = 0.42 if i % 2 == 0 else 0.72
        lmat = m_leaf1 if i % 2 == 0 else m_leaf2
        box(
            f"Fern_{i}",
            (math.cos(ang) * 0.46, math.sin(ang) * 0.46, 0.34 if i % 2 == 0 else 0.22),
            (0.95, 0.28, 0.04),
            lmat,
            rot=(0, tilt, ang),
            bev=0.01,
        )
    for i in range(4):
        ang = i * 1.57 + 0.4
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.38, location=(math.cos(ang) * 0.22, math.sin(ang) * 0.22, 0.38))
        o = bpy.context.active_object
        o.scale = (1.1, 1.1, 0.75)
        bpy.ops.object.transform_apply(scale=True)
        bpy.ops.object.shade_smooth()
        o.data.materials.append(m_leaf1 if i % 2 else m_leaf2)
    for i in range(3):
        ang = i * 2.1
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.06, location=(math.cos(ang) * 0.35, math.sin(ang) * 0.35, 0.62))
        bpy.context.active_object.data.materials.append(m_flower)
    export_asset(out_dir, "shore_shrub")


def build_power_pole(out_dir: Path) -> None:
    reset_scene()
    m_wood = mat("Pole_Mat", (0.28, 0.23, 0.19, 1.0), rough=0.88)
    m_metal = mat("Pole_Metal", (0.24, 0.28, 0.32, 1.0), rough=0.45, metal=0.68)
    m_ins = mat("Pole_Ins", (0.58, 0.72, 0.78, 1.0), rough=0.22)

    cyl("Pole", (0, 0, 3.8), 0.15, 7.6, m_wood, verts=12)
    box("CrossArm", (0, 0, 7.05), (2.4, 0.16, 0.18), m_wood, bev=0.015)
    for sx in (-0.95, 0, 0.95):
        cyl(f"Ins_{sx}", (sx, 0, 7.26), 0.06, 0.26, m_ins, verts=10)
    cyl("Transformer", (0.34, 0, 5.75), 0.28, 0.78, m_metal, verts=14)
    export_asset(out_dir, "power_pole")


def build_sandbag_wall(out_dir: Path) -> None:
    reset_scene()
    m_bag1 = mat("Bag_A", (0.46, 0.40, 0.29, 1.0), rough=0.94)
    m_bag2 = mat("Bag_B", (0.38, 0.33, 0.24, 1.0), rough=0.95)
    for row in range(3):
        count = 5 - row
        for col in range(count):
            x = (col - (count - 1) / 2) * 0.62
            z = 0.12 + row * 0.21
            b = box(f"Bag_{row}_{col}", (x, (row % 2) * 0.04, z), (0.60, 0.36, 0.22), m_bag1 if (row + col) % 2 == 0 else m_bag2, bev=0.065)
            bpy.ops.object.shade_smooth()
            _ = b
    export_asset(out_dir, "sandbag_wall")


def build_culvert_drain(out_dir: Path) -> None:
    reset_scene()
    m_conc = mat("Cul_Conc", (0.30, 0.34, 0.38, 1.0), rough=0.90)
    m_dark = mat("Cul_Void", (0.04, 0.06, 0.08, 1.0), rough=0.95)
    m_grate = mat("Cul_Grate", (0.16, 0.19, 0.22, 1.0), rough=0.46, metal=0.76)

    box("Headwall", (0, 0, 0.95), (3.4, 0.55, 1.9), m_conc, bev=0.04)
    box("WingL", (-1.85, -0.55, 0.72), (0.38, 1.4, 1.44), m_conc, rot=(0, 0, 0.38), bev=0.03)
    box("WingR", (1.85, -0.55, 0.72), (0.38, 1.4, 1.44), m_conc, rot=(0, 0, -0.38), bev=0.03)
    cyl("Tunnel", (0, -0.22, 0.68), 0.68, 0.36, m_dark, rot=(math.pi / 2, 0, 0), verts=18)
    for gx in (-0.42, -0.21, 0, 0.21, 0.42):
        cyl(f"Bar_{gx}", (gx, -0.36, 0.68), 0.03, 1.28, m_grate, verts=8)
    export_asset(out_dir, "culvert_drain")


def main() -> None:
    out_dir = parse_out_dir()
    out_dir.mkdir(parents=True, exist_ok=True)
    print(f"Building V2 OVERHAUL Blender GLBs (canonical +Z forward!) in {out_dir} ...")
    build_utility_truck(out_dir)
    build_rescue_boat(out_dir)
    build_truss_bridge(out_dir)
    build_flood_gauge(out_dir)
    build_coastal_rock_cluster(out_dir)
    build_shore_shrub(out_dir)
    build_power_pole(out_dir)
    build_sandbag_wall(out_dir)
    build_culvert_drain(out_dir)
    print("V2 OVERHAUL BLENDER ASSETS EXPORTED SUCCESSFULLY.")


if __name__ == "__main__":
    main()
