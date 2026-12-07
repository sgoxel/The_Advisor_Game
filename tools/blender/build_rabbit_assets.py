"""Bake CDmir/TinyWorlds' CC0 natural rabbit into the static mesh loader format.

Source: https://opengameart.org/content/rabbit-0 (rabbit.blend)
Run: blender --disable-autoexec -b rabbit.blend -t 1 -P this_script -- output_dir
"""
import json
import math
from pathlib import Path
import struct
import sys

import bpy
import bmesh
from mathutils import Vector

# Linear flat colours approximate the source fur, with no texture loads/skin.
PALETTE = (
    (0.072, 0.046, 0.027), (0.155, 0.103, 0.058), (0.254, 0.17, 0.099),
    (0.354, 0.246, 0.15), (0.55, 0.42, 0.28),
    (0.25, 0.115, 0.09), (0.015, 0.009, 0.006),
)


def write_glb(path, points, by_palette):
    data, views, accessors = bytearray(), [], []
    def add(blob, component, shape, count, target, **bounds):
        data.extend(b"\0" * ((-len(data)) % 4))
        i = len(views)
        views.append(dict(buffer=0, byteOffset=len(data), byteLength=len(blob), target=target))
        data.extend(blob)
        accessors.append(dict(bufferView=i, componentType=component, count=count, type=shape, **bounds))
        return len(accessors) - 1

    primitives = []
    for material, indices in enumerate(by_palette):
        if not indices:
            continue
        used = list(dict.fromkeys(indices))
        remapped = {original: local for local, original in enumerate(used)}
        local_points = [points[i] for i in used]
        axes = list(zip(*local_points))
        pos = add(struct.pack("<" + "f" * (3 * len(local_points)), *(c for p in local_points for c in p)),
                  5126, "VEC3", len(local_points), 34962, min=list(map(min, axes)), max=list(map(max, axes)))
        idx = add(struct.pack("<" + "H" * len(indices), *(remapped[i] for i in indices)),
                  5123, "SCALAR", len(indices), 34963)
        primitives.append(dict(attributes=dict(POSITION=pos), indices=idx, material=material))
    mats = [dict(pbrMetallicRoughness=dict(baseColorFactor=[*rgb, 1], metallicFactor=0, roughnessFactor=1))
            for rgb in PALETTE]
    data.extend(b"\0" * ((-len(data)) % 4))
    spec = dict(asset=dict(version="2.0", generator="The Advisor Game rabbit bake"), scene=0,
                scenes=[dict(nodes=[0])], nodes=[dict(mesh=0)], meshes=[dict(primitives=primitives)],
                materials=mats, accessors=accessors, bufferViews=views, buffers=[dict(byteLength=len(data))])
    chunk = json.dumps(spec, separators=(",", ":")).encode()
    chunk += b" " * ((-len(chunk)) % 4)
    path.write_bytes(struct.pack("<4sII", b"glTF", 2, 28 + len(chunk) + len(data)) +
                     struct.pack("<I4s", len(chunk), b"JSON") + chunk +
                     struct.pack("<I4s", len(data), b"BIN\0") + data)


def bake(destination):
    scene = bpy.context.scene
    armature = bpy.data.objects["Armature"]
    armature.animation_data.action = bpy.data.actions["Sitting.000"]
    scene.frame_set(0)
    src = bpy.data.objects["Rabbit"].evaluated_get(bpy.context.evaluated_depsgraph_get())
    original = bpy.data.meshes.new_from_object(src, preserve_all_data_layers=True,
                                                depsgraph=bpy.context.evaluated_depsgraph_get())
    original.transform(src.matrix_world)
    # The legacy source includes separate nine-vertex alpha whisker cards.
    # A flat opaque material would turn those into flying black spikes.
    bm = bmesh.new()
    bm.from_mesh(original)
    unseen, transparent_cards = set(bm.verts), []
    while unseen:
        first = unseen.pop()
        group, todo = [first], [first]
        while todo:
            for edge in todo.pop().link_edges:
                for other in edge.verts:
                    if other in unseen:
                        unseen.remove(other)
                        group.append(other)
                        todo.append(other)
        if len(group) < 15:
            transparent_cards.extend(group)
    bmesh.ops.delete(bm, geom=transparent_cards, context="VERTS")
    bm.to_mesh(original)
    bm.free()
    original.calc_loop_triangles()
    lo = [min(v.co[k] for v in original.vertices) for k in range(3)]
    hi = [max(v.co[k] for v in original.vertices) for k in range(3)]
    scale = .44 / (hi[1] - lo[1])
    image = bpy.data.images["rabbot-skinn"]
    w, h = image.size
    pixel = image.pixels[:]
    # Bake diffuse texels into a small shared flat palette sampled at UV centres.
    # Keep ears and eyes legible without introducing texture dependencies.
    luminance = lambda p: .2126 * p[0] + .7152 * p[1] + .0722 * p[2]
    levels = [luminance(p) for p in PALETTE[:5]]
    for name, target in (("rabbit_hero", 850), ("rabbit_close", 430)):
        obj = bpy.data.objects.new(name, original.copy())
        scene.collection.objects.link(obj)
        modifier = obj.modifiers.new("Lower geometry budget", "DECIMATE")
        modifier.ratio = target / len(original.loop_triangles)
        modifier.use_collapse_triangulate = True
        baked = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
        mesh = baked.to_mesh()
        try:
            uv = mesh.uv_layers.active
            if uv is None:
                raise ValueError("Expected source UVs for the flat fur palette")
            ground = min(v.co.z for v in mesh.vertices)
            points = [((v.co.x - (lo[0]+hi[0])/2) * scale,
                       (v.co.z - ground) * scale,
                       ((lo[1]+hi[1])/2 - v.co.y) * scale) for v in mesh.vertices]
            # Round-off must leave the lowest point exactly on the ground.
            mesh.calc_loop_triangles()
            groups = [[] for _ in PALETTE]
            for tri in mesh.loop_triangles:
                a, b, c = [Vector(points[k]) for k in tri.vertices]
                if (b-a).cross(c-a).length_squared < 1e-14:
                    continue
                u, v = sum((uv.data[i].uv for i in tri.loops), Vector((0,0))) / 3
                sample = (min(h-1, int((v % 1)*h))*w + min(w-1, int((u % 1)*w)))*4
                colour = pixel[sample:sample+3]
                luma = luminance(colour)
                toned = max(0, min(1, luma)) ** 1.36 * .88
                group = (6 if luma < .09 else 5 if colour[0] > colour[1] * 1.4 and colour[0] > colour[2] * 1.22
                         else min(range(5), key=lambda i: abs(levels[i]-toned)))
                groups[group].extend(tri.vertices)
            triangles = sum(map(len, groups)) // 3
            assert (350 if name.endswith("hero") else 180) <= triangles <= target
            assert abs(min(y for _, y, _ in points)) < 1e-7
            assert all(math.isfinite(value) for point in points for value in point)
            path = destination / (name + ".glb")
            write_glb(path, points, groups)
            print(path, triangles, "triangles", path.stat().st_size, "bytes")
        finally:
            baked.to_mesh_clear()


if __name__ == "__main__":
    folder = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
    folder.mkdir(parents=True, exist_ok=True)
    bake(folder)
