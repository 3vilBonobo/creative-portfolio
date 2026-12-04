"""Apply the render-led corrections once to the Milestone B master."""
from pathlib import Path
import random

import bmesh
import bpy
from mathutils import Vector

scene=bpy.context.scene
if Path(bpy.data.filepath).name!="aquarium-composition.blend" or scene.get("environment_milestone")!="B" or scene.get("review_corrections"):
    raise RuntimeError("Run only on the uncorrected B master")

rng=random.Random(121)
front=bpy.data.objects["Reference front"]
front.data.lens=55
front.rotation_euler.x-=.012

# Shorter stems keep foliage behind, rather than above, the bank silhouettes.
for obj in bpy.data.collections["10 Rear stem thickets"].objects:
    for datum in obj.data.attributes["growth_scale"].data:
        datum.vector.z*=.48
        datum.vector.x*=.79
        datum.vector.y*=.79
for obj in bpy.data.collections["06 Attached moss crowns"].objects:
    for datum in obj.data.attributes["growth_scale"].data:
        datum.vector.x*=1.24
        datum.vector.y*=1.25
        datum.vector.z*=1.30
    for v in obj.data.vertices:
        v.co.z-=.005

wood=bpy.data.materials["Wood · waterlogged longitudinal grain"]
for node in wood.node_tree.nodes:
    if node.type=="VALTORGB":
        for element in node.color_ramp.elements:
            color=element.color
            element.color=(*[c*.65 for c in color[:3]],1)
    if node.type=="BUMP":
        node.inputs["Strength"].default_value=.21
hero=bpy.data.objects["Hero driftwood · fused tapered branches"]
for vertex in hero.data.vertices:
    co=vertex.co
    if co.z<.15:
        horizontal=abs(co.x+.049)
        co.z-=max(0,min(1,(horizontal-.021)/.064))*.022*max(0,min(1,(.155-co.z)/.057))

stone=bpy.data.materials["Stone · blue-grey fractured limestone"]


def fracture_prism(name, source, dims, angle):
    collection=source.users_collection[0]
    center=source.location.copy()
    bm=bmesh.new()
    profiles=[
        [(-.54,-.27),(-.24,-.53),(.34,-.53),(.55,-.12),(.45,.34),(.02,.49),(-.46,.36)],
        [(-.56,-.27),(-.38,-.50),(.28,-.45),(.51,-.08),(.44,.38),(-.06,.53),(-.47,.26)],
        [(-.37,-.20),(-.27,-.32),(.19,-.31),(.42,-.01),(.20,.29),(-.11,.36),(-.37,.19)],
    ]
    for j,row in enumerate(profiles):
        for i,(x,y) in enumerate(row):
            height=(0,.46,.95)[j]+rng.uniform(-.09,.09)
            if j==2:
                height+=.27*x
            bm.verts.new((dims[0]*(x+.10*j),dims[1]*y,dims[2]*height))
    result=bmesh.ops.convex_hull(bm,input=list(bm.verts))
    unused=[v for v in result["geom_interior"] if isinstance(v,bmesh.types.BMVert) and v.is_valid]
    if unused:
        bmesh.ops.delete(bm,geom=unused,context="VERTS")
    data=bpy.data.meshes.new(name)
    bm.to_mesh(data)
    bm.free()
    obj=bpy.data.objects.new(name,data)
    collection.objects.link(obj)
    data.materials.append(stone)
    obj.location=center
    obj.location.z-=.008
    obj.rotation_euler=(.06,-.17 if center.x<0 else .19,angle)
    bevel=obj.modifiers.new("Millimeter-scale chipped bevel","BEVEL")
    bevel.width=.002
    bevel.segments=2
    # Keep weathering strips from the scan at the base behind the new main face.
    source.scale.z*=.54
    source.location.y+=.023
    return obj


fracture_prism("Left bank · principal broken slab",bpy.data.objects["Left outcrop 02"],(.175,.113,.167),.20)
fracture_prism("Left bank · offset fractured shoulder",bpy.data.objects["Left outcrop 04"],(.101,.094,.105),-.37)
fracture_prism("Right bank · staggered broad fracture",bpy.data.objects["Right or valley stone 02"],(.150,.109,.172),-.27)
fracture_prism("Right bank · foreground wedge",bpy.data.objects["Right or valley stone 03"],(.104,.075,.106),.19)

# Give the new exposed planes restrained, narrow diagonal mineral breaks.
nodes=stone.node_tree.nodes
links=stone.node_tree.links
geo=next(n for n in nodes if n.type=="NEW_GEOMETRY")
ramp=next(n for n in nodes if n.type=="VALTORGB")
shader=nodes.get("Principled BSDF")
wave=nodes.new("ShaderNodeTexWave")
wave.bands_direction="DIAGONAL"
wave.inputs["Scale"].default_value=13
wave.inputs["Distortion"].default_value=5
wave.inputs["Detail Scale"].default_value=1.6
vein=nodes.new("ShaderNodeValToRGB")
vein.color_ramp.elements[0].position=.87
vein.color_ramp.elements[1].position=.98
mix=nodes.new("ShaderNodeMixRGB")
mix.inputs[2].default_value=(.37,.42,.415,1)
links.new(geo.outputs["Position"],wave.inputs["Vector"])
links.new(wave.outputs["Fac"],vein.inputs[0])
links.new(vein.outputs[0],mix.inputs[0])
links.new(ramp.outputs[0],mix.inputs[1])
links.new(mix.outputs[0],shader.inputs["Base Color"])

scene["review_corrections"]="Lower rear stems and camera, thicker crowns, darker wood, four bevelled fracture masses"
bpy.context.preferences.filepaths.save_version=1
bpy.ops.wm.save_as_mainfile(filepath=bpy.data.filepath)
