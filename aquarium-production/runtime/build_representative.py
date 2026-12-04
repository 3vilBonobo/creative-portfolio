"""Blender 5.3 background build. Reads the open master; never saves a .blend file."""
import json
import math
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile

import bpy
import numpy as np
import OpenImageIO as oiio
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
sys.path.insert(0,str(HERE))
from materials import pbr, source_albedo, grade_checks
import moss_cards

MASTER=HERE.parent/"authoring/aquarium-composition.blend"
if Path(bpy.data.filepath).resolve()!=MASTER.resolve() or not bpy.context.scene.get("intact_scans"):
    raise RuntimeError("Run on the current, intact-scan composition master")
scene=bpy.context.scene
names={"Stone":"Left planted ridge","Moss":"Aquatic moss tuft 1","Carpet":"Carpet mesh 1","Broadleaf":"Broadleaf mesh 1"}
sizes={k:bpy.data.objects[n].scale.copy() if k=="Stone" else Vector((1,1,1)) for k,n in names.items()}
refs={}
derivatives={}
# Re-link only inputs into the temporary process' scene. No authoring data is written.
for key,name in names.items():
    source=bpy.data.objects[name]
    refs[key]=bpy.data.objects.new("Source "+key,source.data)
    scene.collection.objects.link(refs[key])
for obj in list(bpy.data.objects):
    if obj not in refs.values():
        bpy.data.objects.remove(obj,do_unlink=True)
bpy.ops.outliner.orphans_purge(do_recursive=True)
scene.render.engine="CYCLES"
scene.cycles.samples=16
scene.cycles.use_denoising=True
scene.view_settings.view_transform="AgX"
scene.view_settings.exposure=0
scene.render.use_border=False
scene.render.film_transparent=True
scene.render.resolution_percentage=100
report={"blender":bpy.app.version_string,"source":str(MASTER.name),"assets":{}}


def active(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active=obj


def stats(mesh):
    mesh.calc_loop_triangles()
    edge_indices=np.empty(len(mesh.loops),dtype=np.int32)
    mesh.loops.foreach_get("edge_index",edge_indices)
    linked=np.bincount(edge_indices,minlength=len(mesh.edges))
    uv=np.empty(len(mesh.loops)*2,np.float32)
    mesh.uv_layers.active.data.foreach_get("uv",uv)
    normals=np.array([v.normal[:] for v in mesh.vertices])
    if not np.isfinite(uv).all() or not np.isfinite(normals).all():
        raise ValueError(f"{mesh.name}: non-finite UV or normal")
    # Count distinct connected mesh islands, including authored separate leaves.
    parent=list(range(len(mesh.vertices)))
    def root(a):
        while parent[a]!=a:
            parent[a]=parent[parent[a]]
            a=parent[a]
        return a
    for edge in mesh.edges:
        a,b=edge.vertices
        parent[root(a)]=root(b)
    return {"vertices":len(mesh.vertices),"triangles":len(mesh.loop_triangles),
            "connected_components":len({root(i) for i in range(len(parent))}),
            "boundary_edges":int((linked==1).sum()),"edges_with_more_than_two_faces":int((linked>2).sum()),
            "euler_characteristic":len(mesh.vertices)-len(mesh.edges)+len(mesh.polygons),
            "uv_min_max":[float(uv.min()),float(uv.max())],"min_normal_length":float(np.linalg.norm(normals,axis=1).min())}


def decimate(source,name,ratio):
    low=bpy.data.objects.new(name,source.data.copy())
    scene.collection.objects.link(low)
    active(low)
    modifier=low.modifiers.new("Collapse welded geometry","DECIMATE")
    modifier.ratio=ratio
    modifier.use_collapse_triangulate=True
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    low.data.name=name
    return low


def stone_normal(source,low,directory):
    # All bake rays use the normalized scan's object coordinates. The final
    # physical authoring scale is restored after baking both meshes at identity.
    mat=bpy.data.materials.new("Bake target")
    mat.use_nodes=True
    low.data.materials.clear()
    low.data.materials.append(mat)
    image=bpy.data.images.new("Stone detail • tangent",width=1024,height=1024,alpha=False)
    image.colorspace_settings.name="Non-Color"
    tex=mat.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image=image
    mat.node_tree.nodes.active=tex
    active(low)
    source.select_set(True)
    bpy.ops.object.bake(type="NORMAL",normal_space="TANGENT",use_selected_to_active=True,
                        cage_extrusion=.016,max_ray_distance=.038,margin=8)
    image.filepath_raw=str(directory/"Stone-tangent.png")
    image.file_format="PNG"
    image.save()
    return image


def surface_error(source,low,scale):
    def points(obj):
        return [v.co*scale for v in obj.data.vertices]
    def tree(obj):
        return BVHTree.FromPolygons(points(obj),[p.vertices[:] for p in obj.data.polygons])
    lo,hi=tree(low),tree(source)
    result={}
    for label,obj,bvh in [("source_to_runtime_mm",source,lo),("runtime_to_source_mm",low,hi)]:
        coords=points(obj)
        distances=[bvh.find_nearest(p)[3]*1000 for p in coords[::max(1,len(coords)//4000)]]
        result[label]={"samples":len(distances),"p95":float(np.percentile(distances,95)),"max":max(distances)}
    return result


def add_light(name,location,power,size):
    lamp=bpy.data.lights.new(name,"AREA")
    lamp.energy=power
    lamp.shape="DISK"
    lamp.size=size
    obj=bpy.data.objects.new(name,lamp)
    scene.collection.objects.link(obj)
    obj.location=location
    obj.rotation_euler=(-obj.location).to_track_quat("-Z","Y").to_euler()


def comparisons(directory):
    scene.world=bpy.data.worlds.new("Specimen studio")
    scene.world.use_nodes=True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value=(.62,.68,.71,1)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value=.32
    add_light("Broad overhead",(-.17,-.16,.45),13,.38)
    add_light("Side fill",(.32,.08,.28),4,.31)
    cam=bpy.data.objects.new("Measurement camera",bpy.data.cameras.new("Measurement camera"))
    scene.collection.objects.link(cam)
    cam.data.type="ORTHO"
    cam.data.clip_start=.0001
    scene.camera=cam
    scene.render.resolution_x=480
    scene.render.resolution_y=410
    scene.render.image_settings.color_mode="RGBA"
    # Tank-distance view uses the central frontal projection (0.9 m at 1800 px).
    # Identical orthographic settings remove perspective drift between the two meshes.
    for obj in [*refs.values(),*derivatives.values()]:
        obj.hide_render=True
    for key,source in refs.items():
        low=derivatives[key]
        source.scale=low.scale=sizes[key]
        bpy.context.view_layer.update()
        corners=[source.matrix_world@Vector(v) for v in source.bound_box]
        center=sum(corners,Vector())/8
        dims=source.dimensions[:]
        for mode in ("distance","detail"):
            direction=Vector((.22,-1,.24)) if mode=="distance" else Vector((-.36,-1,.50))
            cam.location=center+direction.normalized()*.72
            cam.rotation_euler=(center-cam.location).to_track_quat("-Z","Y").to_euler()
            width=.24 if mode=="distance" else (max(dims)*.55 if key=="Stone" else max(dims)*1.45)
            cam.data.ortho_scale=width
            for typ,obj in [("source",source),("runtime",low)]:
                obj.hide_render=False
                scene.render.filepath=str(directory/f"{key}-{mode}-{typ}.png")
                bpy.ops.render.render(write_still=True)
                obj.hide_render=True
            pair=[]
            for typ in ("source","runtime"):
                image=oiio.ImageInput.open(str(directory/f"{key}-{mode}-{typ}.png"))
                try:
                    pair.append(image.read_image(format=oiio.FLOAT))
                finally:
                    image.close()
            original,optimized=pair
            a,b=original[:,:,3]>.5,optimized[:,:,3]>.5
            common=a&b
            if mode=="distance" and any(edge.any() for mask in [a,b] for edge in [mask[0],mask[-1],mask[:,0],mask[:,-1]]):
                raise ValueError(f"{key} tank-distance silhouette crossed the review image border")
            report["assets"][key].setdefault("image_comparison",{})[mode]={
                "silhouette_intersection_over_union":float(common.sum()/(a|b).sum()),
                "source_covered_pixels":int(a.sum()),"runtime_covered_pixels":int(b.sum()),
                "display_rgb_rmse_on_common_coverage":float(np.sqrt(np.mean((original[common,:3]-optimized[common,:3])**2)))
            }
    subprocess.run(["powershell","-NoProfile","-ExecutionPolicy","Bypass","-File",
                    str(HERE/"comparison_sheet.ps1"),str(directory),str(directory/"asset-comparison.png")],check=True)


def linked_group(key,positions):
    # Shared mesh children under one empty are collected by the installed
    # exporter's EXT_mesh_gpu_instancing pass. Their coordinates are metres.
    group=bpy.data.objects.new(key+" patch",None)
    scene.collection.objects.link(group)
    selected=[group]
    for i,position in enumerate(positions):
        obj=bpy.data.objects.new(key+" "+str(i+1),derivatives[key].data)
        scene.collection.objects.link(obj)
        obj.parent=group
        obj.location=position
        obj.rotation_euler.z=i*2.39996
        obj.scale=(1+.08*math.sin(i),)*3
        selected.append(obj)
    return selected


def export(directory):
    items=[derivatives["Stone"]]
    stone=items[0]
    stone.hide_render=False
    stone.location=(-.065,.024,0)
    stone.scale=sizes["Stone"]
    groups={
        "Carpet":[(.06+(i%5)*.021,-.085+(i//5)*.020,0) for i in range(15)],
        "Moss":[(.074+(i%3)*.024,.016+(i//3)*.022,0) for i in range(9)],
        "Broadleaf":[(.106+(i%2)*.048,.095+(i//2)*.045,0) for i in range(4)],
    }
    for key,positions in groups.items():
        items.extend(linked_group(key,positions))
    active(stone)
    for obj in items:
        obj.select_set(True)
    path=directory/"representative.glb"
    bpy.ops.export_scene.gltf(filepath=str(path),export_format="GLB",use_selection=True,
                              export_gpu_instances=True,export_yup=True,export_animations=False,
                              export_cameras=False,export_lights=False,export_tangents=True,
                              export_image_format="AUTO",export_extras=False)
    raw=path.read_bytes()
    size=struct.unpack_from("<I",raw,12)[0]
    g=json.loads(raw[20:20+size])
    counts={}
    for node in g["nodes"]:
        ext=node.get("extensions",{}).get("EXT_mesh_gpu_instancing")
        if ext:
            accessor=next(iter(ext["attributes"].values()))
            counts[node["name"]]=g["accessors"][accessor]["count"]
    if sorted(counts.values())!=[4,9,15] or len(g["meshes"])!=4:
        raise RuntimeError(f"Incorrect instancing or repeated mesh data: {counts}")
    if not any(m.get("alphaMode")=="MASK" for m in g["materials"]):
        raise RuntimeError("Foliage alpha cutoff was lost")
    bin_start=20+size+8
    images=[]
    for im in g["images"]:
        bv=g["bufferViews"][im["bufferView"]]
        start=bin_start+bv.get("byteOffset",0)
        if raw[start:start+8]==b"\x89PNG\r\n\x1a\n":
            width,height=struct.unpack_from(">II",raw,start+16)
        else:
            image=bpy.data.images.get(im.get("name"))
            width,height=image.size[:] if image else (None,None)
        images.append({"name":im.get("name"),"mime":im["mimeType"],"width":width,"height":height,"bytes":bv["byteLength"]})
    primitive_counts={}
    submissions=0
    for node in g["nodes"]:
        if "mesh" not in node:
            continue
        me=g["meshes"][node["mesh"]]
        ps=me["primitives"]
        primitive_counts[me["name"]]=sum(g["accessors"][p["indices"]]["count"]//3 for p in ps)
        for p in ps:
            assert {"POSITION","NORMAL","TEXCOORD_0"}<=set(p["attributes"])
        submissions+=len(ps)
    report["glb"]={"bytes":len(raw),"mesh_count":len(g["meshes"]),"material_count":len(g["materials"]),
                   "texture_count":len(g["textures"]),"images":images,"instances":counts,
                   "triangles_per_mesh":primitive_counts,"single_pass_primitive_draws":submissions,
                   "extensions_used":g["extensionsUsed"],"materials":[{"name":m["name"],"alpha":m.get("alphaMode","OPAQUE"),
                   "double_sided":m.get("doubleSided",False)} for m in g["materials"]]}


def review_export(directory,path):
    # Compare against a fresh import of the actual delivered binary. This also
    # exercises exported UV and normal splits and the serialized PBR materials.
    for obj in list(bpy.data.objects):
        if obj not in refs.values():
            bpy.data.objects.remove(obj,do_unlink=True)
    bpy.ops.outliner.orphans_purge(do_recursive=True)
    before=set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    loaded=set(bpy.data.objects)-before
    for key in names:
        name="Moss tuft • shoot cards" if key=="Moss" else "Runtime "+key
        data=next(o.data for o in loaded if o.type=="MESH" and o.data.name.startswith(name))
        derivatives[key]=bpy.data.objects.new("Reimport "+key,data)
        scene.collection.objects.link(derivatives[key])
    for obj in loaded:
        bpy.data.objects.remove(obj,do_unlink=True)
    comparisons(directory)


def publish(directory,include_glb):
    (directory/"asset-metrics.json").write_text(json.dumps(report,indent=2),encoding="utf-8")
    outputs=["asset-comparison.png","asset-metrics.json"]
    if include_glb:
        outputs.append("representative.glb")
    for name in outputs:
        os.replace(directory/name,HERE/name)


def main():
    # Render paths on Blender 5.3 interpret braces in a sandbox Temp path as
    # templates. Keep transient render and bake paths inside this runtime folder.
    with tempfile.TemporaryDirectory(prefix=".build-",dir=HERE) as scratch:
        directory=Path(scratch)
        tempfile.tempdir=str(directory)
        for key,src in refs.items():
            src.location=(0,0,0)
            if key=="Moss":
                low=bpy.data.objects.new("Runtime Moss",moss_cards.build(src,directory))
                scene.collection.objects.link(low)
            else:
                ratio={"Stone":.075,"Carpet":.40,"Broadleaf":.30}[key]
                low=decimate(src,"Runtime "+key,ratio)
                original=src.data.materials[0]
                res=1024 if key=="Stone" else 512
                color=source_albedo(original,res,directory)
                if key=="Stone":
                    # Near a very sharp crease a collapsed face can oppose the
                    # interpolated smooth shading normal. Retain its own normal.
                    for face in low.data.polygons:
                        averaged=sum((low.data.vertices[i].normal for i in face.vertices),Vector())
                        if averaged.dot(face.normal)<0:
                            face.use_smooth=False
                    normal=stone_normal(src,low,directory)
                    orm=next(n.image for n in original.node_tree.nodes if n.type=="TEX_IMAGE" and "rough" in n.image.name)
                    mat=pbr("Blue-grey mineral",color,.75,normal,orm,ior=1.19)
                else:
                    mat=pbr(key+" lamina",color,.53)
                low.data.materials.clear()
                low.data.materials.append(mat)
            derivatives[key]=low
            a,b=stats(src.data),stats(low.data)
            report["assets"][key]={"source_object":names[key],"source":a,"runtime":b,
                                   "physical_scale":list(sizes[key])}
            if key=="Stone":
                assert a["boundary_edges"]==b["boundary_edges"]==0 and a["connected_components"]==b["connected_components"]==1
                assert a["euler_characteristic"]==b["euler_characteristic"]==2
                assert b["edges_with_more_than_two_faces"]==0
                report["assets"][key].update(surface_error(src,low,sizes[key]))
            print(key,a,b,flush=True)
        for value in derivatives.values():
            value.hide_render=True
        export(directory)
        report["shader_grade_checks"]=grade_checks
        review_export(directory,directory/"representative.glb")
        publish(directory,True)

if "--review-only" in sys.argv:
    report=json.loads((HERE/"asset-metrics.json").read_text(encoding="utf-8"))
    with tempfile.TemporaryDirectory(prefix=".proof-",dir=HERE) as scratch:
        review_export(Path(scratch),HERE/"representative.glb")
        publish(Path(scratch),False)
else:
    main()

