"""Apply the photographic pass to the approved B master; default is an unsaved proof."""
from array import array
from pathlib import Path
import math
import random
import sys

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

scene = bpy.context.scene
master = Path(__file__).resolve().with_name("aquarium-composition.blend")
if Path(bpy.data.filepath).resolve() != master or not scene.get("review_corrections") or scene.get("submerged_pass"):
    raise RuntimeError("Requires the existing pre-optics Milestone B master")
base = master.parents[1]
archive = base.parent / "local-archive/assets"
groups = {int(c.name[:2]): c for c in scene.collection.children if c.name[:2].isdigit()}
rng = random.Random(154)
sin, cos, pi = math.sin, math.cos, math.pi
objects = bpy.data.objects


def aim(obj, point):
    obj.rotation_euler = (Vector(point) - obj.location).to_track_quat("-Z", "Y").to_euler()


def mesh(name, verts, faces, group, materials=()):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.update()
    obj = objects.new(name, data)
    group.objects.link(obj)
    for mat in materials:
        data.materials.append(mat)
    return obj


def surface(name):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    return mat, mat.node_tree.nodes, mat.node_tree.links, mat.node_tree.nodes.get("Principled BSDF")


def photo(nodes, donor, channel, data=False):
    key = f"{donor}_{channel}_1k.jpg"
    path = archive / "external/polyhaven" / donor / "textures" / key
    image = bpy.data.images.load(str(path), check_existing=True)
    if data:
        image.colorspace_settings.name = "Non-Color"
    if not image.packed_file:
        image.pack()
    node = nodes.new("ShaderNodeTexImage")
    node.image = image
    return node


key = objects["Broad overhead"]
key.location = (-.08,.04,.62)
key.data.size_y = .17
key.data.energy = 32
aim(key, (0,0,.09))
objects["Restrained front fill"].data.energy = .6
scene.world.node_tree.nodes["Background"].inputs[1].default_value = .14
scene.render.engine = "CYCLES"
scene.cycles.max_bounces = 16
scene.cycles.transmission_bounces = 12
scene.cycles.transparent_max_bounces = 24
scene.cycles.use_denoising = True
scene.view_settings.view_transform = "AgX"
back = objects["Front and orbit review backing"].active_material.node_tree.nodes.get("Principled BSDF")
back.inputs["Emission Color"].default_value = (.86,.95,1,1)
back.inputs["Emission Strength"].default_value = 1.65


def mineral(donor):
    mat, nodes, links, bs = surface("Submerged mineral - " + donor)
    color = photo(nodes, donor, "diff")
    grade = nodes.new("ShaderNodeRGBToBW")
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (.008,.013,.018,1)
    ramp.color_ramp.elements[1].position = .73
    ramp.color_ramp.elements[1].color = (.42,.49,.50,1)
    ramp.color_ramp.elements.new(.18).color = (.049,.062,.07,1)
    links.new(color.outputs[0],grade.inputs[0])
    links.new(grade.outputs[0],ramp.inputs[0])
    links.new(ramp.outputs[0],bs.inputs["Base Color"])
    normal = nodes.new("ShaderNodeNormalMap")
    normal.inputs["Strength"].default_value = .78
    links.new(photo(nodes,donor,"nor_gl",True).outputs[0],normal.inputs["Color"])
    links.new(normal.outputs[0],bs.inputs["Normal"])
    channels = nodes.new("ShaderNodeSeparateColor")
    links.new(photo(nodes,donor,"arm",True).outputs[0],channels.inputs[0])
    links.new(channels.outputs["Green"],bs.inputs["Roughness"])
    bs.inputs["IOR"].default_value = 1.19
    return mat


# Identical polygon order was retained by the normalized blockout meshes.
with bpy.data.libraries.load(str(archive/"blender/aquascape-imported.blend")) as (_, loaded):
    loaded.objects = ["Left layered formation", "Scanned stone 02"]
donors = loaded.objects
stones = []
materials = [mineral(k) for k in ("coast_land_rocks_03","boulder_01")]
for group in [groups[3],groups[4]]:
    for obj in list(group.objects):
        if not obj.name.startswith(("Left outcrop","Right or valley")):
            continue
        donor_id = 0 if obj.name in ("Left outcrop 01","Left outcrop 02","Right or valley stone 02") else 1
        src = donors[donor_id].data
        data = obj.data
        assert len(src.loops) == len(data.loops) and src.uv_layers.active
        uv = array("f",[0])*(2*len(src.loops))
        src.uv_layers.active.data.foreach_get("uv",uv)
        data.uv_layers.new(name="Photogrammetry UV").data.foreach_set("uv",uv)
        data.materials.clear()
        data.materials.append(materials[donor_id])
        obj.modifiers.clear()
        if obj.name in ("Left outcrop 02","Left outcrop 04","Right or valley stone 02","Right or valley stone 03"):
            obj.scale.z /= .54
            obj.location.y -= .023
        if obj.name == "Left outcrop 02":
            obj.scale.x *= 1.13
        stones.append(obj)
for donor in donors:
    objects.remove(donor,do_unlink=True)
for group in (groups[3],groups[4]):
    for obj in list(group.objects):
        if obj not in stones:
            objects.remove(obj,do_unlink=True)

# The leaf scan contributes local tissue and veins. Anatomy comes from the mesh.
leafmat, nodes, links, bs = surface("Submerged lamina - scanned tissue")
leaf = photo(nodes,"calathea_orbifolia_01","diff")
tone = nodes.new("ShaderNodeRGBToBW")
links.new(leaf.outputs[0],tone.inputs[0])
tone_map = nodes.new("ShaderNodeValToRGB")
tone_map.color_ramp.elements[0].color = (.016,.069,.004,1)
tone_map.color_ramp.elements[1].position = .18
tone_map.color_ramp.elements[1].color = (.14,.33,.041,1)
links.new(tone.outputs[0],tone_map.inputs[0])
links.new(tone_map.outputs[0],bs.inputs["Base Color"])
bump = nodes.new("ShaderNodeBump")
bump.inputs["Strength"].default_value = .16
bump.inputs["Distance"].default_value = .00009
links.new(tone.outputs[0],bump.inputs["Height"])
links.new(bump.outputs[0],bs.inputs["Normal"])
bs.inputs["IOR"].default_value = 1.12
bs.inputs["Roughness"].default_value = .47
bs.inputs["Subsurface Weight"].default_value = .13
bs.inputs["Subsurface Scale"].default_value = .00016

mossmat,nodes,links,bs = surface("Moss - photographic leafy shoots")
atlas = photo(nodes,"moss_01","diff")
lum = nodes.new("ShaderNodeRGBToBW")
links.new(atlas.outputs[0],lum.inputs[0])
alpha = nodes.new("ShaderNodeMath")
alpha.operation = "GREATER_THAN"
alpha.inputs[1].default_value = .004
links.new(lum.outputs[0],alpha.inputs[0])
links.new(alpha.outputs[0],bs.inputs["Alpha"])
ramp = nodes.new("ShaderNodeValToRGB")
ramp.color_ramp.elements[0].color = (.003,.017,.002,1)
ramp.color_ramp.elements[1].position = .22
ramp.color_ramp.elements[1].color = (.09,.30,.027,1)
links.new(lum.outputs[0],ramp.inputs[0])
links.new(ramp.outputs[0],bs.inputs["Base Color"])
bs.inputs["IOR"].default_value = 1.10
bs.inputs["Roughness"].default_value = .65

# Build curved blades, spoon leaves, paired stem leaves and bent feather shoots.
def botanical(obj, kind):
    verts,faces,uv = [],[],[]
    def blade(base,angle,run,rise,width,arch,mode):
        base = Vector(base)
        along = Vector((cos(angle),sin(angle),0))
        side = Vector((-sin(angle),cos(angle),0))
        start = len(verts)
        extent = 5 if mode != "shoot" else 3
        twist = rng.uniform(-.45,.45)
        for j in range(extent+1):
            t = j/extent
            shape = max(.025,sin(pi*t)**.68)
            if mode == "spoon":
                shape *= .28+1.15*t
            if mode == "grass":
                shape = (1-t)**.65+.015
            if mode == "shoot":
                shape = 1
            center = base+along*(run*t)+side*(twist*run*t*t*.26)
            center.z += rise*t+arch*sin(pi*t)
            for k in (-1,0,1):
                p = center+side*(k*width*shape)
                p.z += width*shape*(.22*(1-abs(k))+k*twist*t)
                verts.append(p)
                uv.append((.343+k*.083,.12+.25*t) if mode=="shoot" else (.23+k*.125*shape,.555+.405*t))
            if j:
                for k in range(2):
                    a=start+(j-1)*3+k
                    faces.append((a,a+3,a+4,a+1))
    count = {"Carpet":26,"Broadleaf":15,"Grass":29,"Aquatic":34,"Fern":6,"Stem":6}[kind]
    for i in range(count):
        a = i*2.39996+rng.uniform(-.5,.5)
        direction = Vector((cos(a),sin(a),0))
        size = rng.uniform(.72,1.22)
        if kind=="Carpet":
            base = direction*rng.uniform(.001,.010)
            base.z = rng.uniform(.001,.0035)
            blade(base,a,.0064*size,.004*size,.00215*size,.0018,"spoon")
        elif kind=="Broadleaf":
            base = direction*(.002+i%3*.001)
            base.z = .002*(i%4)
            blade(base,a,.027*size,.030*size,.0056*size,.012*size,"leaf")
        elif kind=="Grass":
            blade(direction*rng.uniform(0,.006),a,.012*size,.07*size,.00048,.009*size,"grass")
        elif kind=="Aquatic":
            base = direction*rng.uniform(.0005,.0105)
            base.z = rng.uniform(-.004,.003)
            blade(base,a,.010*size,.018*size,.0046*size,.002,"shoot")
        else:
            h = rng.uniform(.052,.13)
            blade((0,0,0),a,.021,h,.00055,.001,"grass")
            for j in range(1,8):
                t=j/8
                for sign in (-1,1):
                    blade(direction*.021*t+Vector((0,0,h*t)),a+sign*1.12,
                          .016*(1-.45*t),.008,.0015 if kind=="Stem" else .0021,.003,"leaf")
    data = bpy.data.meshes.new(obj.name+" - curved growth")
    data.from_pydata(verts,[],faces)
    data.update()
    data.materials.append(mossmat if kind=="Aquatic" else leafmat)
    layer = data.uv_layers.new()
    for loop in data.loops:
        layer.data[loop.index].uv = uv[loop.vertex_index]
    for face in data.polygons:
        face.use_smooth = True
    old = obj.data
    obj.data = data
    if not old.users:
        bpy.data.meshes.remove(old)

for obj in groups[13].objects:
    botanical(obj,obj.name.split()[0])

# A small group of partially buried stones anchors the falling roots.
for i,(x,y,z,scale) in enumerate([(-.059,-.046,.043,.82),(-.088,-.032,.053,.51),(-.031,-.04,.040,.43)]):
    source=objects["Right or valley stone 07"]
    obj=source.copy()
    obj.name=f"Root apron stone {i+1}"
    groups[3].objects.link(obj)
    obj.location=(x,y,z)
    obj.scale*=scale
    obj.rotation_euler.z=i*1.4
    stones.append(obj)

# Attach bank moss to the recovered surface. Plant the trunk footing and side shoulders.
bpy.context.view_layer.update()
soil = objects["Continuous editable substrate"]
surfaces = {}
for obj in [soil,*stones]:
    surfaces[obj] = BVHTree.FromPolygons(
        [obj.matrix_world @ v.co for v in obj.data.vertices],
        [tuple(p.vertices) for p in obj.data.polygons])
def hit(obj,x,y):
    point,_,_,_ = surfaces[obj].ray_cast((x,y,.7),(0,0,-1))
    return point.z if point is not None else -.5

def height(x,y):
    return max(hit(obj,x,y) for obj in [soil,*stones])

for mask in groups[11].objects:
    for v in mask.data.vertices:
        v.co.z = height(v.co.x,v.co.y)-.002
for mask in groups[6].objects:
    for v in mask.data.vertices:
        v.co.z += .004*sin(v.co.x*135+v.co.y*73)
    for s in mask.data.attributes["growth_scale"].data:
        s.vector.z *= 1.25

def thicket(group,prefix,name,center,extent,count,size,stone_top=False):
    template = next(obj for obj in group.objects if obj.name.startswith(prefix))
    pts=[]
    for i in range(count):
        a=rng.uniform(0,2*pi)
        r=math.sqrt(rng.random())
        x=center[0]+extent[0]*cos(a)*r
        y=center[1]+extent[1]*sin(a)*r
        z=height(x,y) if stone_top else hit(soil,x,y)
        pts.append((x,y,z-.001))
    obj=mesh(name,pts,[],group)
    scales=obj.data.attributes.new("growth_scale","FLOAT_VECTOR","POINT")
    angles=obj.data.attributes.new("growth_rotation","FLOAT_VECTOR","POINT")
    for s,a in zip(scales.data,angles.data):
        v=size*rng.uniform(.64,1.16)
        s.vector=(v,v,v*rng.uniform(.82,1.2))
        a.vector=(0,0,rng.uniform(0,2*pi))
    obj.modifiers.new("Botanical instances","NODES").node_group=template.modifiers[0].node_group

for x,y,rx,ry,scale in [(-.385,.145,.05,.044,1.04),(-.21,.17,.082,.041,.88),(.39,.15,.046,.048,1.14),(.29,.176,.052,.028,.84),(-.075,.064,.061,.037,.82)]:
    thicket(groups[10],"Rear stem","Planted shoulder", (x,y),(rx,ry),39,scale)
for x,y,rx,ry in [(-.055,-.008,.055,.029),(-.174,-.049,.056,.031),(.348,-.066,.062,.039),(-.37,-.058,.061,.045)]:
    thicket(groups[9],"Low broadleaf","Low transition rosettes",(x,y),(rx,ry),24,.68,True)
for x,y,rx,ry in [(-.275,.118,.074,.056),(-.31,-.077,.055,.039),(.301,.037,.053,.041),(-.07,-.018,.06,.025),(.37,-.058,.045,.03)]:
    thicket(groups[11],"Rock growth","Attached moss shelf",(x,y),(rx,ry),66,.98,True)
for mask in groups[8].objects:
    for v,s in zip(mask.data.vertices,mask.data.attributes["growth_scale"].data):
        x,y=v.co.xy
        s.vector.z*=.59+.27*cos(26*x+9*y)+.12*sin(55*x-17*y)
for x,y,rx,ry,size in [(.15,.16,.06,.044,.55),(.21,.17,.043,.035,.43),(.235,.18,.027,.028,.48),(-.035,.112,.049,.043,.96)]:
    thicket(groups[8],"Fine grasses","Valley grass transition",(x,y),(rx,ry),65,size)

# Local weathering keeps fused branch junctions and the art-directed centerlines.
hero=objects["Hero driftwood · fused tapered branches"]
normals=[v.normal.copy() for v in hero.data.vertices]
for v,normal in zip(hero.data.vertices,normals):
    x,y,z=v.co
    v.co += normal*(.00085*sin(280*x+16*z)*sin(190*y+45*z)+.0005*sin(117*y+37*z))
wood=hero.active_material.node_tree
bs=wood.nodes.get("Principled BSDF")
bs.inputs["IOR"].default_value=1.15
bs.inputs["Roughness"].default_value=.57

# Make a single face at each dielectric transition. Wet inner glass normals face
# the water, so incidence from the water uses n_glass / n_water.
optics=bpy.data.collections.new("14 Static tank optics")
scene.collection.children.link(optics)
def interface(name,ior):
    mat,nodes,links,bs=surface(name)
    bs.inputs["IOR"].default_value=ior
    bs.inputs["Transmission Weight"].default_value=1
    bs.inputs["Roughness"].default_value=.003
    bs.inputs["Base Color"].default_value=(1,1,1,1)
    return mat
glass=interface("Air to clear glass",1.52)
wet=interface("Water to clear glass",1.52/1.333)
water=interface("Air to fresh water",1.333)
def ring(x,y,z):
    return [(-x,-y,z),(x,-y,z),(x,y,z),(-x,y,z)]
level=.423
rings=[ring(.45,.225,0),ring(.45,.225,.45),ring(.447,.222,.45),ring(.447,.222,level),ring(.447,.222,.003)]
faces=[]
slots=[]
for j in range(4):
    for i in range(4):
        k=(i+1)%4
        faces.append((4*j+i,4*j+k,4*j+4+k,4*j+4+i))
        slots.append(int(j==3))
faces.extend([(3,2,1,0),(16,17,18,19)])
slots.extend([0,1])
tank=mesh("Clear tank - dry and wetted interfaces",sum(rings,[]),faces,optics,(glass,wet))
for poly,slot in zip(tank.data.polygons,slots):
    poly.material_index=slot
tank.visible_shadow=False
verts=[]
faces=[]
nx,ny=151,71
for j in range(ny):
    for i in range(nx):
        u,v=i/(nx-1),j/(ny-1)
        x,y=.894*(u-.5),.444*(v-.5)
        edge=min(1,min(u,v,1-u,1-v)*55)
        z=level+edge*(.0009*sin(103*x+63*y+1.7*sin(17*y))+.00065*cos(129*y-34*x)+.00038*sin(216*x-110*y))
        verts.append((x,y,z))
        if i and j:
            k=len(verts)-1
            faces.append((k-nx-1,k-nx,k,k-1))
surface_obj=mesh("Freshwater - static ripple field",verts,faces,optics,(water,))
surface_obj.visible_shadow=False
for p in surface_obj.data.polygons:
    p.use_smooth=True
# Interior absorption has no BSDF or refractive boundary.
absorb,nodes,links,bs=surface("Clear freshwater - absorption only")
nodes.remove(bs)
vol=nodes.new("ShaderNodeVolumeAbsorption")
vol.inputs["Color"].default_value=(.82,.97,.94,1)
vol.inputs["Density"].default_value=.18
links.new(vol.outputs[0],nodes.get("Material Output").inputs["Volume"])
v=ring(.4469,.2219,.0031)+ring(.4469,.2219,level-.0021)
mesh("Water column - absorption only",v,[(3,2,1,0),(4,5,6,7)]+[(i,(i+1)%4,(i+1)%4+4,i+4) for i in range(4)],optics,(absorb,))

front=objects["Reference front"]
front.data.lens=57
aim(front,(0,0,.23))
scene.camera=front
scene["submerged_pass"]="UV-restored minerals, botanical scans, curved prototypes and ratio-correct static optical boundaries"
scene.cycles.samples=24
scene.render.resolution_x,scene.render.resolution_y=1800,806
scene.render.resolution_percentage=100
if "--save-master" in sys.argv:
    bpy.ops.wm.save_as_mainfile(filepath=str(master))
else:
    scene.cycles.samples=8
    scene.render.resolution_percentage=40
    scene.render.filepath="//../review/.submerged-proof.png"
    bpy.ops.render.render(write_still=True)

