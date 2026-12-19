"""
FLOODLINE V2 — Repeatable Blender Character Optimization & GLB Export Pipeline.

Usage (once Blender 4.x is installed):
  blender --background --python v2/tools/blender/optimize_character.py -- \
    --source-dir "3d-model-character" \
    --out-dir "v2/client/public/assets/characters" \
    --max-tex 1024

What it does:
1. Clears scene, sets metric units (1.0 = 1m).
2. Imports `character.fbx`, verifies Mixamo armature, normalizes height to ~1.78m,
   applies scale/rotation, and aligns feet to Z=0.
3. Resizes embedded textures to <= max_tex (1024px) to keep runtime GLB lightweight (< 6MB).
4. Imports the 6 supplied Mixamo FBX animation clips, strips unused duplicate meshes,
   renames NLA/action tracks consistently (`Walk`, `Run`, `CarryWalk`, `Kneel`, `Sit`, `Jump`).
5. Generates clean `Hand_R`, `Hand_L`, `Back` attachment empties parented to bones.
6. Saves editable `responder_master.blend`, renders front/side/back preview PNGs,
   and exports `responder.glb` with glTF 2.0 + embedded compressed textures.
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

try:
    import bpy  # type: ignore
except ImportError:
    print("Run this script inside Blender: blender --background --python optimize_character.py")
    sys.exit(1)


def parse_args() -> tuple[Path, Path, int]:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    source_dir = Path("3d-model-character")
    out_dir = Path("v2/client/public/assets/characters")
    max_tex = 1024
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
        else:
            i += 1
    return source_dir.resolve(), out_dir.resolve(), max_tex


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
        if img.size[0] > max_size or img.size[1] > max_size:
            scale = max_size / max(img.size[0], img.size[1])
            new_w = max(64, int(img.size[0] * scale))
            new_h = max(64, int(img.size[1] * scale))
            img.scale(new_w, new_h)
            img.pack()


def normalize_character(armature: "bpy.types.Object", target_height: float = 1.78) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not meshes:
        raise RuntimeError("No meshes found in character.fbx")

    min_z = min(min((o.matrix_world @ v.co).z for v in o.data.vertices) for o in meshes)
    max_z = max(max((o.matrix_world @ v.co).z for v in o.data.vertices) for o in meshes)
    current_height = max(0.01, max_z - min_z)
    factor = target_height / current_height

    armature.scale = (armature.scale.x * factor, armature.scale.y * factor, armature.scale.z * factor)
    armature.location.z -= min_z * factor
    bpy.context.view_layer.update()

    armature.select_set(True)
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)


def add_socket(armature: "bpy.types.Object", bone_substr: str, socket_name: str) -> None:
    target_bone = None
    for b in armature.pose.bones:
        if bone_substr.lower() in b.name.lower():
            target_bone = b
            break
    if not target_bone:
        return
    empty = bpy.data.objects.new(socket_name, None)
    empty.empty_display_type = "ARROWS"
    empty.empty_display_size = 0.08
    bpy.context.collection.objects.link(empty)
    empty.parent = armature
    empty.parent_type = "BONE"
    empty.parent_bone = target_bone.name


def import_anim_clip(target_armature: "bpy.types.Object", fbx_path: Path, clip_name: str) -> None:
    if not fbx_path.exists():
        print(f"[skip] missing {fbx_path}")
        return
    before = set(bpy.data.objects)
    before_actions = set(bpy.data.actions)
    bpy.ops.import_scene.fbx(filepath=str(fbx_path), automatic_bone_orientation=True)
    new_objs = [o for o in bpy.data.objects if o not in before]
    new_actions = [a for a in bpy.data.actions if a not in before_actions]

    if new_actions:
        act = new_actions[0]
        act.name = clip_name
        act.use_fake_user = True
        if not target_armature.animation_data:
            target_armature.animation_data_create()
        track = target_armature.animation_data.nla_tracks.new()
        track.name = clip_name
        strip = track.strips.new(clip_name, int(act.frame_range[0]), act)
        strip.action_frame_start = act.frame_range[0]
        strip.action_frame_end = act.frame_range[1]

    for obj in new_objs:
        bpy.data.objects.remove(obj, do_unlink=True)


def render_turntable(out_dir: Path) -> None:
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE_NEXT" if hasattr(bpy.types, "SceneEEVEE") else "BLENDER_EEVEE"
    scene.render.resolution_x = 640
    scene.render.resolution_y = 640
    cam_data = bpy.data.cameras.new("PreviewCam")
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam

    light_data = bpy.data.lights.new("KeyLight", type="SUN")
    light_data.energy = 3.0
    light = bpy.data.objects.new("KeyLight", light_data)
    light.location = (3.0, -4.0, 5.0)
    scene.collection.objects.link(light)

    views = {
        "preview_front.png": ((0.0, -3.2, 1.1), (1.42, 0.0, 0.0)),
        "preview_side.png": ((3.2, 0.0, 1.1), (1.42, 0.0, 1.5708)),
        "preview_back.png": ((0.0, 3.2, 1.1), (1.42, 0.0, 3.1416)),
    }
    for fname, (loc, rot) in views.items():
        cam.location = loc
        cam.rotation_euler = rot
        scene.render.filepath = str(out_dir / fname)
        bpy.ops.render.render(write_still=True)


def main() -> None:
    source_dir, out_dir, max_tex = parse_args()
    out_dir.mkdir(parents=True, exist_ok=True)
    clear_scene()

    char_fbx = source_dir / "character.fbx"
    if not char_fbx.exists():
        raise FileNotFoundError(f"Character file not found: {char_fbx}")

    print(f"Importing {char_fbx} ...")
    bpy.ops.import_scene.fbx(filepath=str(char_fbx), automatic_bone_orientation=True)
    armature = find_armature()
    normalize_character(armature, 1.78)
    downscale_images(max_tex)

    add_socket(armature, "RightHand", "Hand_R")
    add_socket(armature, "LeftHand", "Hand_L")
    add_socket(armature, "Spine2", "Back")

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
    render_turntable(out_dir)

    glb_path = out_dir / "responder.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(glb_path),
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        export_animations=True,
        export_nla_strips=True,
        export_skins=True,
        export_materials="EXPORT",
    )
    print(f"Exported optimized GLB: {glb_path} ({os.path.getsize(glb_path) / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
