"""Final image-led corrections to the same bank-depth master."""
import math
from pathlib import Path
import random

import bpy
from mathutils import Vector

master=Path(__file__).resolve().with_name("aquarium-composition.blend")
scene=bpy.context.scene
if Path(bpy.data.filepath).resolve()!=master or not scene.get("bank_depth_review") or scene.get("shoot_detail_review"):
    raise RuntimeError("Requires the bank-depth master before shoot inspection")
rng=random.Random(310)
objects=bpy.data.objects
lib=bpy.data.collections["13 Botanical mesh library"]
# Use minute paired pinnae for the moss body; retain scattered photographic tips.
mat=bpy.data.materials.new("Fissidens-like pinnae - shaded stems and new tips")
mat.use_nodes=True
nodes,links=mat.node_tree.nodes,mat.node_tree.links
bs=nodes.get("Principled BSDF")
bs.inputs["IOR"].default_value=1.12
bs.inputs["Roughness"].default_value=.59
attr=nodes.new("ShaderNodeAttribute")
attr.attribute_name="shoot_age"
ramp=nodes.new("ShaderNodeValToRGB")
ramp.color_ramp.elements[0].color=(.0028,.014,.002,1)
ramp.color_ramp.elements[1].color=(.096,.28,.022,1)
ramp.color_ramp.elements.new(.57).color=(.018,.10,.009,1)
links.new(attr.outputs["Fac"],ramp.inputs[0])
links.new(ramp.outputs[0],bs.inputs["Base Color"])
for obj in [o for o in lib.objects if o.name.startswith("Aquatic")]:
    old=obj.data
    coords=[]; faces=[]; ages=[]; uvs=[]; slots=[]
    # Five reduced feather shoots traverse the finer leaves. Explicit indices preserve atlas UVs.
    for j in range(5):
        start=j*12
        base=old.vertices[start+1].co
        for k in range(12):
            p=old.vertices[start+k].co
            coords.append(base+(p-base)*.58)
            ages.append(.60)
            uvs.append((.343+((k%3)-1)*.083,.12+.25*(k//3)/3))
        for p in list(old.polygons)[j*6:j*6+6]:
            faces.append(tuple(p.vertices)); slots.append(0)
    def patch(points,polys,age):
        first=len(coords)
        coords.extend(points); ages.extend([age]*len(points)); uvs.extend([(0,0)]*len(points))
        for indices in polys:
            faces.append(tuple(first+i for i in indices))
            slots.append(1)
    for k in range(35):
        az=rng.random()*math.tau
        along=Vector((math.cos(az),math.sin(az),0))
        side=Vector((-along.y,along.x,0))
        base=along*(.009*math.sqrt(rng.random()))
        base.z=rng.uniform(-.003,.002)
        h=rng.uniform(.008,.015)
        lean=rng.uniform(.006,.013)
        def axis(t):
            return base+Vector((0,0,h*(1.46*t-.60*t*t)))+along*(lean*t**1.55)
        for j in range(7):
            t=j/7
            p,q=axis(t),axis((j+1)/7)
            patch([p-side*.00014,p+side*.00014,q+side*.00011,q-side*.00011],[(0,1,2,3)],.11+.42*t)
            for sign in (-1,1):
                length=(.0029-.0015*t)*rng.uniform(.8,1.24)
                tip=p+side*(sign*length)+along*(length*.42)+Vector((0,0,length*.53))
                mid=(p+tip)*.5
                width=along*(length*.235)
                patch([p,mid-width,mid+Vector((0,0,.00022)),mid+width,tip],
                      [(0,1,2),(0,2,3),(1,4,2),(2,4,3)],min(1,.16+.60*t+rng.uniform(-.08,.22)))
    data=bpy.data.meshes.new(obj.name+" - interlaced fronds")
    data.from_pydata(coords,[],faces); data.update()
    data.materials.append(old.materials[0]); data.materials.append(mat)
    layer=data.uv_layers.new()
    for loop in data.loops:
        layer.data[loop.index].uv=uvs[loop.vertex_index]
    age=data.attributes.new("shoot_age","FLOAT","POINT")
    age.data.foreach_set("value",ages)
    for polygon,slot in zip(data.polygons,slots):
        polygon.material_index=slot
        polygon.use_smooth=True
    obj.data=data
    bpy.data.meshes.remove(old)

# Grade the foreground separately from sheltered epiphytes, with shorter runners.
carpet=bpy.data.materials["Submerged lamina - scanned tissue"].copy()
carpet.name="Glossostigma - illuminated small leaves"
for node in carpet.node_tree.nodes:
    if node.type=="VALTORGB":
        node.color_ramp.elements[0].color=(.027,.12,.005,1)
        node.color_ramp.elements[1].color=(.21,.43,.042,1)
for obj in lib.objects:
    if obj.name.startswith("Carpet"):
        obj.data.materials[0]=carpet
        for v in obj.data.vertices:
            v.co.z*=.68
    if obj.name.startswith("Grass"):
        for v in obj.data.vertices:
            x,y,z=v.co
            bend=z*z*2.8
            v.co.x+=bend
            v.co.y+=bend*math.sin(2.6*x/.006)
# The photographic cliff donor was captured from one aspect. Bury its long back
# face and expose the rough front of a separate scan at the same bank shoulder.
spike=objects["Right or valley stone 02"]
spike.scale.z*=.66
spike.rotation_euler.z+=.38
spike.location.z-=.014
replacement=objects["Right rear shoulder"].copy()
spike.users_collection[0].objects.link(replacement)
replacement.name="Right bank exposed mineral shoulder"
replacement.location=(.291,.052,.129)
replacement.scale=(.137,.109,.131)
replacement.rotation_euler=(.06,-.27,-.63)
# Reproject old rock growth within the edited shoulder to prevent suspended tufts.
from mathutils.bvhtree import BVHTree
bpy.context.view_layer.update()
colls=[c for c in scene.collection.children if c.name[:2] in ("03","04")]
surfaces=[BVHTree.FromPolygons([o.matrix_world@v.co for v in o.data.vertices],[tuple(p.vertices) for p in o.data.polygons])
          for o in [objects["Continuous editable substrate"]]+[o for c in colls for o in c.objects]]
for o in bpy.data.collections["11 Attached rock moss"].objects:
    for v in o.data.vertices:
        x,y,_=v.co
        if .19<x<.41 and -.06<y<.16:
            points=[b.ray_cast((x,y,.6),(0,0,-1))[0] for b in surfaces]
            v.co.z=max(p.z for p in points if p is not None)-.002
for name in ("Broad overhead","Restrained front fill"):
    objects[name].visible_glossy=False
scene["shoot_detail_review"]="Replaced coarse canopy body with paired pinnae, curved rushes and reopened the right bank face"
bpy.ops.wm.save_as_mainfile(filepath=str(master))

