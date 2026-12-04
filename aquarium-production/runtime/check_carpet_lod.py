"""Compare a short, mixed carpet derivative from the three supported views."""
from pathlib import Path
import math
import random

import bpy

scene = bpy.context.scene
review = Path(bpy.data.filepath).parent.parent / "review"
rng = random.Random(154)
masks = [o for o in bpy.data.collections["07 Foreground carpet"].objects if o.modifiers]
count = sum(len(o.data.vertices) for o in masks)
scene.cycles.samples = 8
scene.render.resolution_percentage = 50
scene.render.resolution_x = 1800
scene.render.resolution_y = 806
cameras = ("Reference front", "Orbit -15", "Orbit +15")


def render(prefix):
    for index, name in enumerate(cameras):
        scene.camera = bpy.data.objects[name]
        scene.render.filepath = str(review / f"carpet-{prefix}-{index}.png")
        bpy.ops.render.render(write_still=True)


render("source")
changed = 0
for mask in masks:
    nodes = mask.modifiers[0].node_group
    source = next(n.inputs["Object"].default_value for n in nodes.nodes if n.type == "OBJECT_INFO")
    verts, faces, uvs = [], [], []
    for i in range(22):
        angle = rng.uniform(0, math.tau)
        dx, dy = math.cos(angle), math.sin(angle)
        x, y = rng.uniform(-.011,.011), rng.uniform(-.009,.009)
        width = rng.uniform(.00065,.00165)
        run, rise = rng.uniform(.003,.007), rng.uniform(.002,.006)
        a = len(verts)
        verts.extend([(x,y,0), (x+.55*run*dx-width*dy,y+.55*run*dy+width*dx,rise*.92),
                      (x+run*dx,y+run*dy,rise), (x+.55*run*dx+width*dy,y+.55*run*dy-width*dx,rise*.74)])
        faces.extend([(a,a+1,a+2),(a,a+2,a+3)])
        uvs.extend([(.23,.59),(.16,.76),(.23,.91),(.30,.76)])
    mesh = bpy.data.meshes.new(source.name+" short leaves")
    mesh.from_pydata(verts,[],faces)
    mesh.materials.append(source.active_material)
    layer = mesh.uv_layers.new()
    for loop in mesh.loops:
        layer.data[loop.index].uv = uvs[loop.vertex_index]
    prototype = bpy.data.objects.new(mesh.name,mesh)
    source.users_collection[0].objects.link(prototype)
    prototype.location = source.location
    data = mask.data
    rows = []
    for v in data.vertices:
        x,y,z = v.co
        if -.186 < y < .16 and abs(x)<.413 and z<.075 and v.index%11!=0:
            rows.append((v.co.copy(),data.attributes["growth_scale"].data[v.index].vector.copy(),
                         data.attributes["growth_rotation"].data[v.index].vector.copy()))
    indices = [v.index for v in data.vertices if -.186 < v.co.y < .16 and abs(v.co.x)<.413 and v.co.z<.075 and v.index%11!=0]
    import bmesh
    bm=bmesh.new()
    bm.from_mesh(data)
    bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm,geom=[bm.verts[i] for i in indices],context="VERTS")
    bm.to_mesh(data)
    bm.free()
    new = bpy.data.meshes.new(mask.name+" short points")
    new.from_pydata([p for p,_,_ in rows],[],[])
    for col,name in [(1,"growth_scale"),(2,"growth_rotation")]:
        attr = new.attributes.new(name,"FLOAT_VECTOR","POINT")
        attr.data.foreach_set("vector",[v for row in rows for v in row[col]])
    obj = bpy.data.objects.new(new.name,new)
    mask.users_collection[0].objects.link(obj)
    group = nodes.copy()
    next(n for n in group.nodes if n.type == "OBJECT_INFO").inputs["Object"].default_value = prototype
    obj.modifiers.new("Short carpet placements","NODES").node_group = group
    changed += len(rows)
print(f"Carpet: {changed}/{count} substituted; {count*984:,} -> {changed*44+(count-changed)*984:,} placed triangles",flush=True)
render("short")

