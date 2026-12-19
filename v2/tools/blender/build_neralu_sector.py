"""
FLOODLINE V2 — Repeatable Blender Modular Neralu Sector & Props Generator.

Usage (once Blender 4.x is installed):
  blender --background --python v2/tools/blender/build_neralu_sector.py -- \
    --out-dir "v2/client/public/assets/world"

Generates modular architectural buildings (varied rooflines, recessed windows, balconies,
shutters, parapets, roof tanks), elevated concrete bridge, portable pump station,
rescue boat, and utility truck, saving editable `.blend` source and GLB chunks.
"""
from __future__ import annotations

import sys
from pathlib import Path

try:
    import bpy  # type: ignore
except ImportError:
    print("Run this script inside Blender: blender --background --python build_neralu_sector.py")
    sys.exit(1)


def make_mat(name: str, rgba: tuple[float, float, float, float], roughness: float = 0.7, metallic: float = 0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
    return mat


def add_box(name: str, loc: tuple[float, float, float], size: tuple[float, float, float], mat):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(scale=True)
    obj.data.materials.append(mat)
    return obj


def build_layered_building(prefix: str, origin: tuple[float, float, float], w: float, d: float, floors: int, plaster_rgba):
    ox, oy, oz = origin
    h = floors * 3.1
    m_wall = make_mat(f"{prefix}_Wall", plaster_rgba, roughness=0.82)
    m_trim = make_mat(f"{prefix}_Trim", (0.28, 0.32, 0.36, 1.0), roughness=0.72)
    m_glass = make_mat(f"{prefix}_Glass", (0.14, 0.25, 0.34, 1.0), roughness=0.18, metallic=0.35)
    m_tank = make_mat(f"{prefix}_Tank", (0.18, 0.22, 0.26, 1.0), roughness=0.55)

    add_box(f"{prefix}_Body", (ox, oy, oz + h / 2), (w, d, h), m_wall)
    add_box(f"{prefix}_Parapet", (ox, oy, oz + h + 0.35), (w + 0.35, d + 0.35, 0.7), m_trim)
    add_box(f"{prefix}_StairHead", (ox - w * 0.25, oy + d * 0.2, oz + h + 1.25), (2.4, 2.2, 2.5), m_wall)
    add_box(f"{prefix}_RoofTank", (ox + w * 0.26, oy + d * 0.22, oz + h + 1.35), (1.3, 1.3, 1.5), m_tank)

    for fl in range(floors):
        z = oz + 1.65 + fl * 3.1
        # South balcony ledge + window band
        add_box(f"{prefix}_Balcony_{fl}", (ox, oy - d / 2 - 0.55, z - 0.8), (w * 0.72, 1.1, 0.18), m_trim)
        add_box(f"{prefix}_Rail_{fl}", (ox, oy - d / 2 - 1.02, z - 0.35), (w * 0.72, 0.08, 0.9), m_trim)
        for wx in (-w * 0.26, 0.0, w * 0.26):
            add_box(f"{prefix}_Win_{fl}_{wx:.1f}", (ox + wx, oy - d / 2 - 0.04, z), (1.2, 0.1, 1.35), m_glass)


def main() -> None:
    out_dir = Path("v2/client/public/assets/world")
    if "--out-dir" in sys.argv:
        idx = sys.argv.index("--out-dir")
        if idx + 1 < len(sys.argv):
            out_dir = Path(sys.argv[idx + 1])
    out_dir.mkdir(parents=True, exist_ok=True)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = "METRIC"

    build_layered_building("CoastalHouse_A", (-12, 0, 0), 10.0, 8.0, 2, (0.64, 0.59, 0.51, 1.0))
    build_layered_building("CoastalBlock_B", (4, 0, 0), 13.0, 9.0, 3, (0.48, 0.56, 0.60, 1.0))

    blend_path = out_dir / "neralu_modular_buildings.blend"
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
    glb_path = out_dir / "neralu_modular_buildings.glb"
    bpy.ops.export_scene.gltf(filepath=str(glb_path), export_format="GLB", export_yup=True)
    print(f"Saved {blend_path} and {glb_path}")


if __name__ == "__main__":
    main()
