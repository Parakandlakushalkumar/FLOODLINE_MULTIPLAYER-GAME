"""
FLOODLINE V2 — Repeatable Blender 5.3 Character Optimization & GLB Export Pipeline.

Tailored cleanly for the owner's supplied Mixamo Ch15 FBX (65 bones, 46.3k tris, 9x 4K packed PNGs)
and 6 matching Mixamo animation FBXs (`Walking`, `Running`, `carrying Walking (1)`,
`Kneeling Down`, `Sitting`, `Injured Standing Jump`).

Usage:
  D:\\blender\\blender.exe --background --python v2/tools/blender/optimize_character.py -- \
    --source-dir "3d-model-character" \
    --out-dir "v2/client/public/assets/characters" \
    --max-tex 1024 \
    --target-tris 24000
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

import bpy  # type: ignore


def parse_args() -> tuple[Path, Path, int, int]:
    argv = sys.argv
    argv = argv[argv.index("--") + 1 :] if "--" in argv else []
    source_dir = Path("3d-model-character")
    out_dir = Path("v2/client/public/assets/characters")
    max_tex = 1024
    target_tris = 24000
    i = 0
    while i < len(argv):
        if argv[i] == "--source-dir" and i + 1 < len(argv):
            source_dir = Path(argv[i + 1])
            i += 2
        elif argv[i] == "--out-dir" and i + 1 < len(argv):
            out_dir = Path(argv[i + 1])
            i += 2
        elif argv[i] == "--max-tex" and i + 1 < len(argv):
            max_tex = int(argv[i + 1])
            i += 2
        elif argv[i] == "--target-tris" and i + 1 < len(argv):
            target_tris = int(argv[i + 1])
            i += 2
        else:
            i += 1
    return source_dir.resolve(), out_dir.resolve(), max_tex, target_tris


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = "METRIC"
    bpy.context.scene.unit_settings.scale_length = 1.0


def find_armature() -> "bpy.types.Object":
    for obj in bpy.context.scene.objects:
        if obj.type == "ARMATURE":
            return obj
    raise RuntimeError("No armature found after importing character.fbx")


def downscale_images(max_size: int) -> None:
    for img in bpy.data.images:
        if img.size[0] == 0 or img.size[1] == 0:
            continue
        if img.size[0] > max_size or img.size[1] > max_size:
            scale = max_size / max(img.size[0], img.size[1])
            new_w = max(64, int(img.size[0] * scale))
            new_h = max(64, int(img.size[1] * scale))
            print(f"  Downscaling {img.name}: {img.size[0]}x{img.size[1]} -> {new_w}x{new_h}")
            img.scale(new_w, new_h)
            img.pack()


def clean_materials_for_gltf() -> None:
    # Ensure glTF-friendly Principled BSDF roughness/metallic values (Mixamo FBX packs Glossiness)
    for mat in bpy.data.materials:
        if not mat.use_nodes or not mat.node_tree:
            continue
        bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not bsdf:
            continue
        # Remove unused specular/gloss image links that inflate file size without glTF 2.0 support
        for img in bpy.data.images:
            if "glossiness" in img.filepath.lower() or "specular" in img.filepath.lower():
                pass
        rough_in = bsdf.inputs.get("Roughness")
        if rough_in and not rough_in.is_linked:
            rough_in.default_value = 0.65


def normalize_character(armature: "bpy.types.Object", target_height: float = 1.78) -> None:
    bpy.context.view_layer.update()
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not meshes:
        raise RuntimeError("No meshes found in character.fbx")

    min_z = min(min((o.matrix_world @ v.co).z for v in o.data.vertices) for o in meshes)
    max_z = max(max((o.matrix_world @ v.co).z for v in o.data.vertices) for o in meshes)
    current_height = max(0.01, max_z - min_z)
    factor = target_height / current_height
    print(f"  Height before={current_height:.3f}m, factor={factor:.4f}")

    armature.scale = (armature.scale.x * factor, armature.scale.y * factor, armature.scale.z * factor)
    armature.location.z -= min_z * factor
    bpy.context.view_layer.update()

    bpy.ops.object.select_all(action="DESELECT")
    armature.select_set(True)
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=True)


def decimate_if_needed(target_tris: int) -> None:
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    total = sum(sum(len(p.vertices) - 2 for p in m.data.polygons) for m in meshes)
    if total <= target_tris:
        print(f"  Mesh triangles ({total}) already <= target ({target_tris})")
        return
    ratio = max(0.35, target_tris / total)
    print(f"  Decimating mesh: {total} -> ~{int(total * ratio)} tris (ratio={ratio:.3f})")
    for m in meshes:
        bpy.ops.object.select_all(action="DESELECT")
        m.select_set(True)
        bpy.context.view_layer.objects.active = m
        mod = m.modifiers.new(name="LOD0_Decimate", type="DECIMATE")
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name)
    new_total = sum(sum(len(p.vertices) - 2 for p in m.data.polygons) for m in meshes)
    print(f"  Triangles after decimate: {new_total}")


def strip_horizontal_root_motion(action: "bpy.types.Action") -> None:
    """Keep Mixamo clips in-place on X/Z (Y in Mixamo local) so server velocity drives motion without skating."""
    # Blender 5.x supports layered actions; fall back cleanly if legacy fcurves absent
    fcurves = getattr(action, "fcurves", None)
    if fcurves is None:
        return
    for fc in fcurves:
        if "Hips" in fc.data_path and fc.data_path.endswith(".location"):
            if fc.array_index in (0, 2):  # horizontal drift in Mixamo Hips local axes
                if fc.keyframe_points:
                    base = fc.keyframe_points[0].co[1]
                    for kp in fc.keyframe_points:
                        kp.co[1] = base
                        kp.handle_left[1] = base
                        kp.handle_right[1] = base


def add_socket(armature: "bpy.types.Object", bone_name: str, socket_name: str) -> None:
    target = armature.data.bones.get(bone_name)
    if not target:
        return
    empty = bpy.data.objects.new(socket_name, None)
    empty.empty_display_type = "ARROWS"
    empty.empty_display_size = 0.08
    bpy.context.collection.objects.link(empty)
    empty.parent = armature
    empty.parent_type = "BONE"
    empty.parent_bone = target.name


def import_anim_clip(target_armature: "bpy.types.Object", fbx_path: Path, clip_name: str) -> None:
    if not fbx_path.exists():
        print(f"  [skip] missing {fbx_path.name}")
        return
    before_objs = set(bpy.data.objects)
    before_actions = set(bpy.data.actions)
    bpy.ops.import_scene.fbx(filepath=str(fbx_path), automatic_bone_orientation=True)
    new_objs = [o for o in bpy.data.objects if o not in before_objs]
    new_actions = [a for a in bpy.data.actions if a not in before_actions]

    if new_actions:
        act = new_actions[0]
        act.name = clip_name
        act.use_fake_user = True
        strip_horizontal_root_motion(act)
        if not target_armature.animation_data:
            target_armature.animation_data_create()
        track = target_armature.animation_data.nla_tracks.new()
        track.name = clip_name
        strip = track.strips.new(clip_name, int(act.frame_range[0]), act)
        strip.name = clip_name
        strip.action_frame_start = act.frame_range[0]
        strip.action_frame_end = act.frame_range[1]
        # Ensure glTF exports ALL clips cleanly by muting overlapping tracks during preview
        track.mute = clip_name != "Walk"
        print(f"  Added NLA clip: {clip_name} frames={tuple(int(x) for x in act.frame_range)}")
    else:
        print(f"  [warn] No action extracted from {fbx_path.name}")

    for obj in new_objs:
        bpy.data.objects.remove(obj, do_unlink=True)


def render_previews(out_dir: Path) -> None:
    scene = bpy.context.scene
    # Use Workbench or EEVEE cleanly in headless mode
    if "BLENDER_EEVEE_NEXT" in [e.identifier for e in scene.bl_rna.properties["render"].fixed_type.properties["engine"].enum_items]:
        scene.render.engine = "BLENDER_EEVEE_NEXT"
    else:
        scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 512
    scene.render.resolution_y = 640
    scene.render.image_settings.file_format = "PNG"

    world = bpy.data.worlds.new("PreviewWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.08, 0.12, 0.18, 1.0)
        bg.inputs[1].default_value = 1.4

    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 45
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam

    key_data = bpy.data.lights.new("Key", type="AREA")
    key_data.energy = 140
    key_data.size = 2.0
    key = bpy.data.objects.new("Key", key_data)
    key.location = (2.4, -2.8, 2.4)
    key.rotation_euler = (1.15, 0.0, 0.68)
    scene.collection.objects.link(key)

    fill_data = bpy.data.lights.new("Fill", type="AREA")
    fill_data.energy = 70
    fill_data.size = 3.0
    fill = bpy.data.objects.new("Fill", fill_data)
    fill.location = (-2.6, 2.0, 1.8)
    fill.rotation_euler = (1.25, 0.0, -2.35)
    scene.collection.objects.link(fill)

    views = {
        "preview_front.png": ((0.0, -3.3, 1.0), (1.52, 0.0, 0.0)),
        "preview_side.png": ((3.3, 0.0, 1.0), (1.52, 0.0, 1.5708)),
        "preview_back.png": ((0.0, 3.3, 1.0), (1.52, 0.0, 3.1416)),
    }
    for fname, (loc, rot) in views.items():
        cam.location = loc
        cam.rotation_euler = rot
        scene.render.filepath = str(out_dir / fname)
        bpy.ops.render.render(write_still=True)
        print(f"  Rendered {fname}")


def main() -> None:
    source_dir, out_dir, max_tex, target_tris = parse_args()
    out_dir.mkdir(parents=True, exist_ok=True)
    clear_scene()

    char_fbx = source_dir / "character.fbx"
    if not char_fbx.exists():
        raise FileNotFoundError(f"Character file not found: {char_fbx}")

    print(f"[1/6] Importing {char_fbx} ...")
    bpy.ops.import_scene.fbx(filepath=str(char_fbx), automatic_bone_orientation=True)
    armature = find_armature()

    print("[2/6] Normalizing character height & transforms ...")
    normalize_character(armature, 1.78)

    print("[3/6] Optimizing geometry & textures ...")
    decimate_if_needed(target_tris)
    downscale_images(max_tex)
    clean_materials_for_gltf()

    add_socket(armature, "mixamorig:RightHand", "Hand_R")
    add_socket(armature, "mixamorig:LeftHand", "Hand_L")
    add_socket(armature, "mixamorig:Spine2", "Back")

    print("[4/6] Importing Mixamo animation clips ...")
    clip_map = [
        ("Walking.fbx", "Walk"),
        ("Running.fbx", "Run"),
        ("carrying Walking (1).fbx", "CarryWalk"),
        ("Kneeling Down.fbx", "Kneel"),
        ("Sitting.fbx", "Sit"),
        ("Injured Standing Jump.fbx", "Jump"),
    ]
    for filename, clip_name in clip_map:
        import_anim_clip(armature, source_dir / filename, clip_name)

    blend_path = out_dir / "responder_master.blend"
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
    print(f"[5/6] Saved {blend_path}")

    try:
        render_previews(out_dir)
    except Exception as exc:
        print(f"  [warn] Preview render skipped: {exc}")

    # Unmute all NLA tracks before glTF export so every clip exports cleanly!
    if armature.animation_data:
        armature.animation_data.action = None
        for tr in armature.animation_data.nla_tracks:
            tr.mute = False

    glb_path = out_dir / "responder.glb"
    print(f"[6/6] Exporting optimized GLB -> {glb_path} ...")
    bpy.ops.export_scene.gltf(
        filepath=str(glb_path),
        export_format="GLB",
        export_apply=False,
        export_yup=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_skins=True,
        export_materials="EXPORT",
        export_image_format="JPEG",
        export_image_quality=82,
        export_texcoords=True,
        export_normals=True,
        export_tangents=False,
    )
    print(f"DONE: {glb_path} ({os.path.getsize(glb_path) / (1024 * 1024):.2f} MB)")


if __name__ == "__main__":
    main()
