"""Build the Milestone C master refinement and its isolated browser derivative."""
from pathlib import Path
import json
import math
import random
import sys
import tempfile
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0,str(HERE))
from materials import pbr, source_albedo
from parity_materials import camera_metadata, improve_wood, bake_contacts
from ground_cover import cover_material, moss_core, planar_uv

scene = bpy.context.scene
objects = bpy.data.objects
groups = {int(c.name[:2]):c for c in scene.collection.children if c.name[:2].isdigit()}
rng = random.Random(64)

def blades(name, material, height, spread, count):
    verts, faces = [], []
    for i in range(count):
        a = rng.uniform(0,math.tau)
        dx,dy = math.cos(a),math.sin(a)
        r = rng.uniform(0,spread)
        x,y = r*dx,r*dy
        h = height*rng.uniform(.36,1)
        w = rng.uniform(.00045,.00145)
        d = h*rng.uniform(.32,.85)
        k = len(verts)
        verts.extend([(x-w*dy,y+w*dx,0),(x+w*dy,y-w*dx,0),
                      (x+.35*d*dx-w*.62*dy,y+.35*d*dy+w*.62*dx,h*.66),
                      (x+.35*d*dx+w*.62*dy,y+.35*d*dy-w*.62*dx,h*.66),
                      (x+d*dx,y+d*dy,h)])
        faces.extend([(k,k+1,k+3,k+2),(k+2,k+3,k+4)])
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    mesh.materials.append(material)
    return mesh

def plain(name, color, roughness=.76):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bs = mat.node_tree.nodes.get("Principled BSDF")
    bs.inputs["Base Color"].default_value = (*color,1)
    bs.inputs["Roughness"].default_value = roughness
    return mat

if not scene.get("milestone_c_terrain"):
    terrain = objects["Continuous editable substrate"]
    def lift(x,y):
        return .035*math.exp(-((y-.146)/.071)**2)*(
            math.exp(-((x+.305)/.125)**2)+math.exp(-((x-.314)/.095)**2))
    for obj in [terrain,objects["Low continuous carpet underlayer"]]:
        for v in obj.data.vertices:
            if v.co.z>.012:
                v.co.z += lift(v.co.x,v.co.y)
    for group in (7,8,9,10):
        for obj in groups[group].objects:
            if obj.modifiers and "growth_scale" in obj.data.attributes:
                for v in obj.data.vertices:
                    v.co.z += lift(v.co.x,v.co.y)
    for i,color in enumerate([(.054,.157,.021),(.075,.203,.027)],1):
        variant = objects[f"Grass mesh {i}"]
        variant.data = blades(f"Curved rushes {i}",plain(f"Submerged rush {i}",color),.082,.008,20)
    wood = next(iter(groups[5].objects)).active_material.node_tree
    grain = wood.nodes.get("Bump")
    grain.inputs["Strength"].default_value = .35
    key = objects["Overhead foreground planting strip"]
    key.data.energy *= .88
    scene["milestone_c_terrain"] = True
    bpy.ops.wm.save_as_mainfile(filepath=bpy.data.filepath)

if "--master-only" in sys.argv:
    sys.exit(0)

wood_source = next(iter(groups[5].objects))
if not wood_source.data.uv_layers.get("Branch grain"):
    improve_wood(wood_source,HERE.parents[1])
    bpy.ops.wm.save_as_mainfile(filepath=bpy.data.filepath)
reference = camera_metadata(scene)

prototypes = set(groups[13].objects)
rocks = set(groups[3].objects)|set(groups[4].objects)
hardscape = rocks | set(groups[5].objects) | {
    objects["Continuous editable substrate"],objects["Low continuous carpet underlayer"]}
layouts = []
for item in bpy.context.evaluated_depsgraph_get().object_instances:
    source = item.object.original
    if (item.is_instance and source in prototypes) or (not item.is_instance and source in hardscape):
        layouts.append((source,item.matrix_world.copy(),item.is_instance))

export_group = bpy.data.collections.new("Milestone C runtime")
scene.collection.children.link(export_group)
meshes = {}
materials = {}
root = objects.new("Aquascape",None)
export_group.objects.link(root)

def simple_color(mat):
    bs = mat.node_tree.nodes.get("Principled BSDF")
    return tuple(bs.inputs["Base Color"].default_value[:3])

def convert(mat, directory):
    if mat in materials:
        return materials[mat]
    name = mat.name
    if name.startswith(("Submerged mineral","Glossostigma","Submerged lamina","Wood")):
        mapped = name.startswith(("Submerged mineral","Wood"))
        images = [n.image for n in mat.node_tree.nodes if n.type=="TEX_IMAGE"]
        result = pbr(name,source_albedo(mat,1024 if mapped else 512,directory),.7,
                     next((i for i in images if "nor" in i.name),None) if mapped else None,
                     next((i for i in images if "rough" in i.name or "_arm_" in i.name),None) if mapped else None)
    else:
        color = (.069,.126,.024) if "undergrowth" in name else (.045,.034,.021)
        result = plain(name,color)
    materials[mat] = result
    return result

def runtime_mesh(source, key, directory):
    if key in meshes:
        return meshes[key]
    name = source.name
    if key == "short carpet":
        mesh = blades(key,plain(key,(.10,.23,.033)),.005,.014,12)
    elif name.startswith("Aquatic moss"):
        mesh = moss_core(name,cover["moss"],int(name[-1]))
    elif name.startswith(("Fine whorled","Stem mesh","Fern mesh")):
        mesh = blades("Supporting foliage "+name,plain("Soft green shoots "+name,(.07,.20,.035)),.056,.018,24)
    else:
        mesh = source.data.copy()
        temp = objects.new("Simplify",mesh)
        export_group.objects.link(temp)
        bpy.context.view_layer.objects.active = temp
        ratio = .15
        if source in rocks:
            ratio = .012 if len(mesh.polygons)>100000 else .075
        elif name.startswith("Carpet"):
            ratio = .30
        elif name.startswith("Grass") or source.name in groups[2].objects or name.startswith("Low continuous"):
            ratio = 1
        if ratio<1:
            modifier = temp.modifiers.new("Welded surface reduction","DECIMATE")
            modifier.ratio = ratio
            bpy.ops.object.modifier_apply(modifier=modifier.name)
        if source in rocks or source == wood_source:
            mesh.validate(clean_customdata=False)
            opposed = [p for p in mesh.polygons if p.use_smooth and
                       any(p.normal.dot(mesh.vertices[i].normal)<.12 for i in p.vertices)]
            for polygon in opposed:
                polygon.use_smooth = False
        for i,mat in enumerate(mesh.materials):
            mesh.materials[i] = convert(mat,directory) if not name.startswith("Grass") else mat
        if source.name.startswith("Continuous editable"):
            modifier = temp.modifiers.new("Normal mapped sediment triangles","TRIANGULATE")
            bpy.ops.object.modifier_apply(modifier=modifier.name)
        objects.remove(temp,do_unlink=True)
    if source.name.startswith(("Continuous editable","Low continuous")):
        mesh.materials[0] = cover["carpet" if source.name.startswith("Low") else "soil"]
        planar_uv(mesh,.081 if source.name.startswith("Low") else .18,vertical_faces=True)
    mesh.name = str(key)
    meshes[key] = mesh
    return mesh

with tempfile.TemporaryDirectory(dir=HERE) as working:
    directory = Path(working)
    tempfile.tempdir = str(directory)
    source_maps = HERE.parent/"source"
    cover = {
        "moss":cover_material("Moss frond surface",directory,source_maps,(.006,.021,.003),(.067,.24,.028),1.0),
        "carpet":cover_material("Carpet ground cover",directory,source_maps,(.009,.041,.004),(.15,.43,.045),.93),
        "soil":cover_material("Bank and sediment",directory,source_maps,(.011,.016,.009),(.078,.132,.029),.67),
    }
    parts = {}
    contact_objects = []
    for source,transform,plant in layouts:
        x,y,z = transform.translation
        key = source.data.name
        if plant and source.name.startswith("Carpet") and y>-.184 and abs(x)<.41 and z<.077:
            if rng.random()<.93:
                if rng.random()<.49:
                    continue
                key = "short carpet"
        mesh = runtime_mesh(source,key,directory)
        if key not in parts:
            parent = objects.new(key+" patch",None)
            export_group.objects.link(parent)
            parent.parent = root
            parts[key] = parent
        obj = objects.new(source.name,mesh)
        export_group.objects.link(obj)
        obj.parent = parts[key]
        obj.matrix_basis = transform
        if not plant:
            contact_objects.append(obj)
    bpy.context.view_layer.update()
    bake_contacts(contact_objects,objects["Continuous editable substrate"],
                  {meshes[o.data.name] for o in rocks})
    scene.camera.select_set(False)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in export_group.objects:
        obj.select_set(True)
    target = directory/"environment.glb"
    bpy.ops.export_scene.gltf(filepath=str(target),export_format="GLB",use_selection=True,
        export_gpu_instances=True,export_animations=False,export_cameras=False,export_lights=False,
        export_attributes=True,export_tangents=True)
    target.replace(HERE/target.name)
    (HERE/"reference-camera.json").write_text(json.dumps(reference,indent=2),encoding="utf-8")

