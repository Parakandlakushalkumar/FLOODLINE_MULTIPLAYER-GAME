"""
FLOODLINE V2 — Blender 5.3 Original Asset Builder (Vehicles, Pump, Buildings).

Generates detailed, beveled, non-cube modular GLB assets + editable `.blend` files:
  - rescue_boat.glb
  - utility_truck.glb
  - pump_station.glb
  - coastal_house.glb
  - coastal_apartment.glb

Usage:
  D:\\blender\\blender.exe --background --python v2/tools/blender/build_neralu_assets.py -- \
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


def mat(name: str, rgba: tuple[float, float, float, float], rough: float = 0.65, metal: float = 0.0, emit: float = 0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = metal
        if emit > 0 and "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = rgba
            bsdf.inputs["Emission Strength"].default_value = emit
    return m


def bevel(obj, width: float = 0.04, segments: int = 2) -> None:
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


def export_glb(path: Path) -> None:
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
    )
    print(f"  Exported {path.name} ({os.path.getsize(path) / 1024:.1f} KB)")


def build_rescue_boat(out_dir: Path) -> None:
    reset_scene()
    m_orange = mat("Boat_Orange", (0.88, 0.31, 0.08, 1.0), rough=0.38)
    m_hull = mat("Boat_Hull", (0.14, 0.19, 0.25, 1.0), rough=0.52, metal=0.18)
    m_dark = mat("Boat_Dark", (0.06, 0.08, 0.11, 1.0), rough=0.48, metal=0.4)
    m_steel = mat("Boat_Steel", (0.58, 0.63, 0.68, 1.0), rough=0.3, metal=0.8)
    m_light = mat("Boat_Light", (0.98, 0.88, 0.42, 1.0), rough=0.2, emit=2.5)
    m_stripe = mat("Boat_Stripe", (0.92, 0.94, 0.96, 1.0), rough=0.35)

    # Inner rigid deck & transom (Blender: X=width, Y=length/forward, Z=height/up)
    box("Deck", (0, 0, 0.22), (1.85, 3.85, 0.28), m_hull, bev=0.05)
    box("Transom", (0, -1.9, 0.48), (1.92, 0.18, 0.56), m_hull, bev=0.03)
    # Tapered bow nose plate
    box("BowDeck", (0, 1.98, 0.36), (1.55, 0.72, 0.22), m_hull, rot=(0.24, 0, 0), bev=0.04)
    # Rounded inflatable side tubes
    for sx in (-1.0, 1.0):
        cyl(f"Tube_{sx}", (sx, -0.05, 0.42), 0.32, 3.65, m_orange, rot=(math.pi / 2, 0, 0), verts=22)
        cyl(f"TubeCapB_{sx}", (sx, -1.88, 0.42), 0.31, 0.2, m_dark, rot=(math.pi / 2, 0, 0), verts=16)
        cyl(f"Stripe_{sx}", (sx * 1.01, -0.05, 0.44), 0.325, 0.42, m_stripe, rot=(math.pi / 2, 0, 0), verts=22)
        # Side grab rail
        cyl(f"Rail_{sx}", (sx * 0.94, 0.0, 0.8), 0.028, 2.5, m_steel, rot=(math.pi / 2, 0, 0), verts=10)
    # Curved bow bumper tube
    cyl("BowTube", (0, 2.15, 0.46), 0.3, 1.85, m_orange, rot=(0, math.pi / 2, 0), verts=20)
    # Benches
    box("BenchRear", (0, -0.65, 0.46), (1.6, 0.48, 0.14), m_dark, bev=0.025)
    box("BenchFront", (0, 0.8, 0.46), (1.6, 0.48, 0.14), m_dark, bev=0.025)
    # Outboard motor + tiller + prop guard
    box("MotorCowling", (0, -2.22, 0.68), (0.44, 0.56, 0.52), m_dark, bev=0.06)
    box("MotorShaft", (0, -2.2, 0.25), (0.14, 0.18, 0.62), m_dark, bev=0.02)
    cyl("PropGuard", (0, -2.22, -0.04), 0.22, 0.14, m_steel, rot=(math.pi / 2, 0, 0), verts=16)
    # Stern navigation arch & beacon
    for sx in (-0.82, 0.82):
        cyl(f"ArchPost_{sx}", (sx, -1.78, 0.95), 0.035, 1.05, m_steel, verts=10)
    cyl("ArchTop", (0, -1.78, 1.48), 0.035, 1.72, m_steel, rot=(0, math.pi / 2, 0), verts=10)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.09, location=(0, -1.78, 1.62))
    bpy.context.active_object.data.materials.append(m_light)

    bpy.ops.wm.save_as_mainfile(filepath=str(out_dir / "rescue_boat.blend"))
    export_glb(out_dir / "rescue_boat.glb")


def build_utility_truck(out_dir: Path) -> None:
    reset_scene()
    m_teal = mat("Truck_Teal", (0.06, 0.44, 0.42, 1.0), rough=0.38, metal=0.28)
    m_frame = mat("Truck_Frame", (0.10, 0.13, 0.17, 1.0), rough=0.55, metal=0.45)
    m_bed = mat("Truck_Bed", (0.26, 0.30, 0.35, 1.0), rough=0.68, metal=0.22)
    m_glass = mat("Truck_Glass", (0.58, 0.78, 0.88, 1.0), rough=0.08, metal=0.6)
    m_tire = mat("Truck_Tire", (0.04, 0.05, 0.06, 1.0), rough=0.88)
    m_rim = mat("Truck_Rim", (0.62, 0.67, 0.72, 1.0), rough=0.3, metal=0.78)
    m_amber = mat("Truck_Amber", (0.96, 0.65, 0.10, 1.0), rough=0.2, emit=2.4)
    m_head = mat("Truck_Headlight", (0.99, 0.96, 0.78, 1.0), rough=0.15, emit=3.2)
    m_tail = mat("Truck_Taillight", (0.88, 0.12, 0.15, 1.0), rough=0.2, emit=2.0)

    # Chassis & bumpers
    box("Chassis", (0, 0, 0.72), (1.96, 5.1, 0.34), m_frame, bev=0.04)
    box("FrontBumper", (0, 2.58, 0.68), (2.22, 0.28, 0.34), m_frame, bev=0.04)
    box("RearBumper", (0, -2.62, 0.66), (2.18, 0.2, 0.28), m_frame, bev=0.03)
    # Cab + hood + roof lightbar
    box("CabMain", (0, 1.15, 1.56), (2.18, 1.85, 1.44), m_teal, bev=0.08)
    box("Hood", (0, 2.22, 1.18), (2.12, 0.78, 0.68), m_teal, rot=(-0.1, 0, 0), bev=0.06)
    box("Windshield", (0, 2.08, 1.72), (1.92, 0.08, 0.72), m_glass, rot=(-0.18, 0, 0))
    box("Grille", (0, 2.6, 1.08), (1.58, 0.08, 0.42), m_frame, bev=0.015)
    box("Lightbar", (0, 1.35, 2.38), (1.28, 0.24, 0.14), m_amber, bev=0.03)
    # Side mirrors
    for sx in (-1.18, 1.18):
        box(f"Mirror_{sx}", (sx, 1.65, 1.68), (0.16, 0.22, 0.36), m_frame, bev=0.02)
    # Flatbed cargo box with ribbed side stakes
    box("BedFloor", (0, -1.2, 0.98), (2.2, 2.86, 0.2), m_bed, bev=0.025)
    for sx in (-1.06, 1.06):
        box(f"BedWall_{sx}", (sx, -1.2, 1.36), (0.1, 2.86, 0.62), m_bed, bev=0.02)
        for ry in (-2.2, -1.45, -0.7, 0.0):
            box(f"Rib_{sx}_{ry}", (sx * 1.03, ry, 1.36), (0.06, 0.08, 0.66), m_frame)
    box("Tailgate", (0, -2.6, 1.36), (2.18, 0.1, 0.62), m_bed, bev=0.02)
    # Lights
    for sx in (-0.82, 0.82):
        box(f"Headlight_{sx}", (sx, 2.62, 1.06), (0.36, 0.08, 0.2), m_head, bev=0.02)
        box(f"Taillight_{sx}", (sx, -2.69, 0.92), (0.34, 0.06, 0.16), m_tail, bev=0.015)
    # 4 detailed wheels with rims
    for wx in (-1.06, 1.06):
        for wy in (1.58, -1.46):
            cyl(f"Tire_{wx}_{wy}", (wx, wy, 0.46), 0.46, 0.34, m_tire, rot=(0, math.pi / 2, 0), verts=22)
            cyl(f"Rim_{wx}_{wy}", (wx * 1.04, wy, 0.46), 0.24, 0.3, m_rim, rot=(0, math.pi / 2, 0), verts=14)

    bpy.ops.wm.save_as_mainfile(filepath=str(out_dir / "utility_truck.blend"))
    export_glb(out_dir / "utility_truck.glb")


def build_pump_station(out_dir: Path) -> None:
    reset_scene()
    m_pad = mat("Pump_Pad", (0.36, 0.40, 0.44, 1.0), rough=0.88)
    m_amber = mat("Pump_Amber", (0.86, 0.48, 0.06, 1.0), rough=0.38, metal=0.22)
    m_steel = mat("Pump_Steel", (0.14, 0.18, 0.23, 1.0), rough=0.42, metal=0.72)
    m_hose = mat("Pump_Hose", (0.07, 0.09, 0.12, 1.0), rough=0.82)
    m_valve = mat("Pump_Valve", (0.86, 0.18, 0.22, 1.0), rough=0.35, metal=0.25)

    box("Pad", (0, 0, 0.12), (2.6, 2.2, 0.24), m_pad, bev=0.04)
    box("Housing", (0, 0, 0.72), (1.62, 1.06, 0.94), m_amber, bev=0.06)
    # Tubular roll cage
    for sx in (-0.86, 0.86):
        for sy in (-0.56, 0.56):
            cyl(f"CageP_{sx}_{sy}", (sx, sy, 0.78), 0.04, 1.08, m_steel, verts=10)
    box("CageTop", (0, 0, 1.32), (1.78, 1.18, 0.08), m_steel, bev=0.02)
    # Exhaust stack + intake manifold + flat hose extending toward flooded road
    cyl("Exhaust", (-0.52, -0.18, 1.48), 0.09, 0.62, m_steel, verts=14)
    cyl("IntakeFlange", (-1.02, 0, 0.62), 0.22, 0.45, m_steel, rot=(0, math.pi / 2, 0), verts=18)
    cyl("Hose", (-2.05, 0, 0.22), 0.13, 2.3, m_hose, rot=(0, 1.48, 0), verts=16)
    # Control gauge + wheel valve
    bpy.ops.mesh.primitive_torus_add(major_radius=0.22, minor_radius=0.038, location=(0, -0.62, 0.78), rotation=(math.pi / 2, 0, 0))
    bpy.context.active_object.data.materials.append(m_valve)
    bpy.ops.wm.save_as_mainfile(filepath=str(out_dir / "pump_station.blend"))
    export_glb(out_dir / "pump_station.glb")


def build_coastal_building(out_dir: Path, name: str, w: float, d: float, floors: int, wall_rgba, trim_rgba) -> None:
    reset_scene()
    m_wall = mat(f"{name}_Wall", wall_rgba, rough=0.84)
    m_trim = mat(f"{name}_Trim", trim_rgba, rough=0.68)
    m_glass = mat(f"{name}_Glass", (0.18, 0.29, 0.38, 1.0), rough=0.14, metal=0.45)
    m_glow = mat(f"{name}_Lit", (0.98, 0.84, 0.48, 1.0), rough=0.22, emit=1.1)
    m_tank = mat(f"{name}_Tank", (0.12, 0.16, 0.20, 1.0), rough=0.52)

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
        for wx in (-w * 0.28, 0, w * 0.28):
            win_m = m_glow if (fl == 0 and wx == 0) else m_glass
            box(f"WinF_{fl}_{wx:.1f}", (wx, -d / 2 - 0.04, z), (1.28, 0.1, 1.32), win_m)
            box(f"WinB_{fl}_{wx:.1f}", (wx, d / 2 + 0.04, z), (1.28, 0.1, 1.32), m_glass)
            box(f"ChajjaF_{fl}_{wx:.1f}", (wx, -d / 2 - 0.28, z + 0.74), (1.56, 0.48, 0.1), m_trim)

    bpy.ops.wm.save_as_mainfile(filepath=str(out_dir / f"{name}.blend"))
    export_glb(out_dir / f"{name}.glb")


def main() -> None:
    out_dir = parse_out_dir()
    out_dir.mkdir(parents=True, exist_ok=True)
    print(f"Building Neralu Blender GLB assets in {out_dir} ...")
    build_rescue_boat(out_dir)
    build_utility_truck(out_dir)
    build_pump_station(out_dir)
    build_coastal_building(out_dir, "coastal_house", 9.6, 8.2, 2, (0.64, 0.49, 0.41, 1.0), (0.28, 0.31, 0.36, 1.0))
    build_coastal_building(out_dir, "coastal_apartment", 11.4, 9.2, 3, (0.38, 0.50, 0.54, 1.0), (0.22, 0.28, 0.32, 1.0))
    print("ALL BLENDER MODELS BUILT.")


if __name__ == "__main__":
    main()
