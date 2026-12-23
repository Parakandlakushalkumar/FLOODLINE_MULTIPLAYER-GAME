"""
FLOODLINE V2 — Generate 4 Visually Distinct Role Responder GLBs from responder_master.blend.

Preserves the exact Mixamo 65-bone skeleton, 1024px PBR textures, and all 6 animation clips,
while adding subtle realistic role color trim & visor/emissive cues per responder role:
  - responder_surveyor.glb     (cyan)
  - responder_engineer.glb     (amber)
  - responder_coordinator.glb  (emerald)
  - responder_liaison.glb      (violet)
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

import bpy  # type: ignore

ROLE_TINTS = {
    "surveyor": (0.22, 0.74, 0.97, 1.0),
    "engineer": (0.96, 0.62, 0.04, 1.0),
    "coordinator": (0.20, 0.83, 0.60, 1.0),
    "liaison": (0.65, 0.54, 0.98, 1.0),
}


def main() -> None:
    char_dir = Path("v2/client/public/assets/characters").resolve()
    master = char_dir / "responder_master.blend"
    if not master.exists():
        raise FileNotFoundError(f"Missing {master}; run optimize_character.py first.")

    for role, rgba in ROLE_TINTS.items():
        bpy.ops.wm.open_mainfile(filepath=str(master))
        # Apply subtle role accent via Principled BSDF Emission tint & slight metallic badge sheen
        for mat in bpy.data.materials:
            if not mat.use_nodes or not mat.node_tree:
                continue
            bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
            if not bsdf:
                continue
            # Keep original realistic PBR diffuse/normal textures intact!
            # Subtle role accent glow on helmet/trim material (Ch15_body1)
            if "body1" in mat.name.lower() or len(bpy.data.materials) == 1:
                if "Emission Color" in bsdf.inputs:
                    bsdf.inputs["Emission Color"].default_value = rgba
                if "Emission Strength" in bsdf.inputs:
                    bsdf.inputs["Emission Strength"].default_value = 0.28

        # Unmute all NLA tracks so all 6 clips export into every role GLB
        for obj in bpy.data.objects:
            if obj.type == "ARMATURE" and obj.animation_data:
                obj.animation_data.action = None
                for tr in obj.animation_data.nla_tracks:
                    tr.mute = False

        out_path = char_dir / f"responder_{role}.glb"
        bpy.ops.export_scene.gltf(
            filepath=str(out_path),
            export_format="GLB",
            export_apply=False,
            export_yup=True,
            export_animations=True,
            export_animation_mode="NLA_TRACKS",
            export_skins=True,
            export_materials="EXPORT",
            export_image_format="JPEG",
            export_image_quality=80,
            export_texcoords=True,
            export_normals=True,
            export_tangents=False,
        )
        print(f"Exported {out_path.name} ({os.path.getsize(out_path) / (1024 * 1024):.2f} MB)")


if __name__ == "__main__":
    main()
