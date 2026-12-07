"""Bake the CC0 Quaternius Horse into grounded, static metre-scale pose assets."""
from pathlib import Path
import sys
import bpy
import bmesh
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_rabbit_assets as packed


def bake(source, output):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(source))
    scene = bpy.context.scene
    horse = bpy.data.objects["Horse"]
    arm = next(o for o in scene.objects if o.type == "ARMATURE")
    for track in arm.animation_data.nla_tracks:
        track.mute = True
    mats = []
    for slot in horse.material_slots:
        shader = next(n for n in slot.material.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        mats.append(tuple(shader.inputs["Base Color"].default_value[:3]))
    packed.PALETTE = tuple(mats)

    reference = None
    output.mkdir(parents=True, exist_ok=True)
    for pose, action, frame in (("upright", "Idle", 0), ("graze", "Eating", 72)):
        arm.animation_data.action = next(a for a in bpy.data.actions if a.name.split("|")[-1].split(".")[0] == action or ("|" + action + "_") in a.name)
        scene.frame_set(frame)
        deps = bpy.context.evaluated_depsgraph_get()
        evaluated = horse.evaluated_get(deps)
        original = bpy.data.meshes.new_from_object(evaluated, depsgraph=deps)
        original.transform(evaluated.matrix_world)
        merged = bmesh.new()
        merged.from_mesh(original)
        bmesh.ops.remove_doubles(merged, verts=list(merged.verts), dist=.00005)
        merged.to_mesh(original)
        merged.free()
        if reference is None:
            axes = tuple(zip(*(tuple(v.co) for v in original.vertices)))
            x, y, z = [(min(a), max(a)) for a in axes]
            reference = ((x[0]+x[1])/2, (y[0]+y[1])/2, z[0], 2.65/(y[1]-y[0]))
        cx, cy, ground, scale = reference
        for tier, target in (("hero", 980), ("close", 540)):
            obj = bpy.data.objects.new(f"Horse {pose} {tier}", original)
            scene.collection.objects.link(obj)
            modifier = obj.modifiers.new("Triangle budget", "DECIMATE")
            original.calc_loop_triangles()
            modifier.ratio = target / len(original.loop_triangles)
            modifier.use_collapse_triangulate = True
            reduced = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
            mesh = reduced.to_mesh()
            try:
                mesh.calc_loop_triangles()
                points = [((v.co.x - cx)*scale, max(0, (v.co.z-ground)*scale),
                           (cy-v.co.y)*scale) for v in mesh.vertices]
                groups = [[] for _ in mats]
                for tri in mesh.loop_triangles:
                    a,b,c = [Vector(points[i]) for i in tri.vertices]
                    if (b-a).cross(c-a).length_squared > 1e-14:
                        groups[tri.material_index].extend(tri.vertices)
                triangles = sum(map(len, groups))//3
                assert (350 if tier=="hero" else 180) <= triangles <= (990 if tier=="hero" else 550)
                path = output / f"horse_{tier}_{pose}.glb"
                packed.write_glb(path, points, groups)
                path.write_bytes(path.read_bytes().replace(b"The Advisor Game rabbit bake", b"The Advisor Game horses bake"))
                print(path.name, triangles, path.stat().st_size, "height (m)", max(y for _,y,_ in points))
            finally:
                reduced.to_mesh_clear()
                bpy.data.objects.remove(obj, do_unlink=True)


if __name__ == "__main__":
    src, dst = map(Path, sys.argv[sys.argv.index("--")+1:])
    bake(src.resolve(), dst.resolve())
