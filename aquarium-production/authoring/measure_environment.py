"""Report botanical and stone costs and conservative per-placement camera visibility.

Invoke with Blender in background mode on the master. An optional -- coverage
also measures primary-surface pixel shares in three unsaved flat-colour renders.
No data is written into the blend file.
"""
from collections import Counter, defaultdict
import json
from pathlib import Path
import sys
import tempfile

import bpy
import numpy as np

scene = bpy.context.scene
root = Path(bpy.data.filepath).parent.parent
deps = bpy.context.evaluated_depsgraph_get()
library = bpy.data.collections["13 Botanical mesh library"]
rock_objects = {o for c in scene.collection.children if c.name[:2] in ("03","04") for o in c.objects}
cameras = [bpy.data.objects[k] for k in ("Reference front","Orbit -15","Orbit +15")]
plants = set(library.objects)
counts = Counter()
meshes = {}
placements = defaultdict(list)
boxes = {}
materials = {}
for item in deps.object_instances:
    obj = item.object.original
    if item.object.type != "MESH":
        continue
    if item.is_instance and obj in plants:
        key = obj.name
    elif not item.is_instance and obj in rock_objects:
        key = obj.data.name
    else:
        continue
    if key not in meshes:
        mesh = item.object.data
        mesh.calc_loop_triangles()
        meshes[key] = (len(mesh.vertices),len(mesh.loop_triangles))
        materials[key] = len({p.material_index for p in mesh.polygons})
        boxes[key] = np.array([list(v)+[1] for v in item.object.bound_box])
    counts[key] += 1
    placements[key].append(np.array(item.matrix_world))

report = {"blender":bpy.app.version_string,"botanical_prototypes":len(plants),"groups":{},"cameras":{}}
for key,(vertex_count,triangle_count) in meshes.items():
    report["groups"][key] = dict(vertices=vertex_count,triangles=triangle_count,placements=counts[key],
        expanded=triangle_count*counts[key],material_groups=materials[key],
        family="rock" if key.startswith("Intact mineral") else "plant")
for camera in cameras:
    camera_stats = {}
    front = camera==cameras[0]
    width,height=(1800,806) if front else (1600,790)
    projection = np.array(camera.calc_matrix_camera(deps,x=width,y=height)) @ np.array(camera.matrix_world.inverted())
    for key,transforms in placements.items():
        clip = np.einsum("ab,nbc,kc->nka",projection,np.array(transforms),boxes[key])
        ndc = clip[:,:,:3]/clip[:,:,3,None]
        keep = ~(np.any(np.min(ndc,axis=1)>1,axis=1) | np.any(np.max(ndc,axis=1)<-1,axis=1))
        spans = np.ptp(ndc[keep,:,:2],axis=1)*[width/2,height/2]
        camera_stats[key] = dict(bounds_in_view=int(keep.sum()),
            median_max_extent_px=round(float(np.median(np.max(spans,axis=1))),1) if keep.any() else 0)
    report["cameras"][camera.name] = camera_stats
for family in ["plant","rock"]:
    group = [r for r in report["groups"].values() if r["family"]==family]
    report[family] = dict(unique_triangles=sum(r["triangles"] for r in group),
        placed_triangles=sum(r["expanded"] for r in group),placements=sum(r["placements"] for r in group),
        individual_primitive_draws=sum(r["placements"]*r["material_groups"] for r in group),
        grouped_primitive_draws=sum(r["material_groups"] for r in group))
if "coverage" in sys.argv:
    # Render one opaque ID per family with optical interfaces omitted. This is
    # a screen-space visibility proxy, not a measurement of underwater ray paths.
    families = ["Stone","Moss","Carpet","Broadleaf","Fern","Grass","Stem","Wood","Other foliage","Ground"]
    def family(obj):
        if obj in rock_objects:
            return "Stone"
        if obj in plants:
            return next((k for k in families if k.lower() in obj.name.lower()),"Other foliage")
        return "Wood" if obj.name.startswith("Hero driftwood") else "Ground"
    def identity(name,index):
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        nodes = mat.node_tree.nodes
        output = next(n for n in nodes if n.type=="OUTPUT_MATERIAL")
        emission = nodes.new("ShaderNodeEmission")
        emission.inputs[0].default_value=(index/16,0,0,1)
        mat.node_tree.links.new(emission.outputs[0],output.inputs["Surface"])
        return mat
    tags = {name:identity(name,i) for i,name in enumerate(families,1)}
    for obj in [*plants,*rock_objects,*[o for o in scene.objects if o.name.startswith(("Hero driftwood","Low continuous carpet","Continuous editable substrate"))]]:
        obj.data.materials.clear()
        obj.data.materials.append(tags[family(obj)])
    bpy.data.collections["14 Static tank optics"].hide_render=True
    bpy.data.objects["Front and orbit review backing"].hide_render=True
    scene.render.film_transparent=True
    scene.cycles.samples=1
    scene.cycles.use_denoising=False
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format="OPEN_EXR"
    scene.render.image_settings.color_mode="RGBA"
    report["opaque_pixel_proxy_pct"]={}
    for camera in cameras:
        scene.camera=camera
        scene.render.resolution_x,scene.render.resolution_y=(600,269) if camera==cameras[0] else (600,296)
        with tempfile.TemporaryDirectory(dir=root/"review") as work:
            scene.render.filepath=str(Path(work)/"coverage.exr")
            bpy.ops.render.render(write_still=True)
            img=bpy.data.images.load(scene.render.filepath,check_existing=False)
            values=np.empty(len(img.pixels),dtype=np.float32)
            img.pixels.foreach_get(values)
            pixels=values.reshape(-1,4)
            ids=np.rint(pixels[:,0]*16).astype(int)
            shares={name:round(100*float(np.mean(ids==i)),2) for i,name in enumerate(families,1)}
            shares["Open background"]=round(100*float(np.mean(pixels[:,3]<.5)),2)
            report["opaque_pixel_proxy_pct"][camera.name]=shares
            bpy.data.images.remove(img)
print("AQUARIUM_MEASUREMENT "+json.dumps(report))

