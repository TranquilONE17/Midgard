"""Check a Midgard OBJ in a temporary Blender scene without writing a .blend.

blender --background --factory-startup --python-exit-code 1 --python tools/check_blender.py -- map.obj
"""
import math
from pathlib import Path
import sys

import bpy


def require(condition, message):
    if not condition:
        raise ValueError(message)


def expected_counts(path):
    """Read only the geometry-only subset emitted by the Midgard exporter."""
    counts = []
    with path.open(encoding="utf-8-sig") as file:
        for number, line in enumerate(file, 1):
            parts = line.split("#", 1)[0].split()
            if not parts:
                continue
            key, *args = parts
            if key == "o" and len(args) == 1:
                counts.append([0, 0])
            elif key == "g" and len(args) == 1:
                continue
            elif counts and key == "v" and len(args) == 3 and all(math.isfinite(float(v)) for v in args):
                counts[-1][0] += 1
            elif counts and key == "f" and len(args) == 3 and all(i.isdecimal() for i in args):
                counts[-1][1] += 1
            else:
                raise ValueError(f"Not a Midgard geometry export at line {number}")
    require(counts and counts[0] == [66049, 131072], "Expected a 257 by 257 terrain as the first mesh")
    return counts


def main():
    require(bpy.app.background, "Run in background mode to preserve your open scene")
    require("--" in sys.argv, "Pass -- followed by the path to the exported OBJ")
    args = sys.argv[sys.argv.index("--") + 1:]
    require(len(args) == 1, "Pass exactly one OBJ path")
    path = Path(args[0]).expanduser().resolve(strict=True)
    require(path.suffix.lower() == ".obj", "Expected a Wavefront OBJ file")
    counts = expected_counts(path)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    result = bpy.ops.wm.obj_import(
        filepath=str(path), forward_axis="Y", up_axis="Z",
        use_split_objects=True, use_split_groups=False,
    )
    require("FINISHED" in result, "Blender could not import the OBJ")
    meshes = [ob for ob in bpy.context.scene.objects if ob.type == "MESH"]
    imported = [[len(ob.data.vertices), len(ob.data.polygons)] for ob in meshes]
    require(sorted(imported) == sorted(counts), "Object, vertex or face counts changed during import")
    terrain = next((ob for ob in meshes if ob.name == "Terrain"), None)
    require(terrain is not None, "Terrain object missing")
    for axis in (0, 1):
        require(abs(terrain.dimensions[axis] - 4000) < 0.01, "Unexpected terrain extent")
    require(all(p.normal.z > 0 for p in terrain.data.polygons), "Terrain face normal points down")
    for ob in meshes:
        require(all(len(p.vertices) == 3 and p.area > 0 for p in ob.data.polygons),
                f"{ob.name} contains invalid triangles")
    print(f"PASS | Blender {bpy.app.version_string} | Meshes {len(meshes)} | "
          f"{sum(v for v, f in imported)} vertices | {sum(f for v, f in imported)} triangles")


if __name__ == "__main__":
    main()
