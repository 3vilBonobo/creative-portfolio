"""Render a proof of the established aquascape, or apply it once with --save-master."""
from pathlib import Path
import math
import random
import sys

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

scene = bpy.context.scene
master = Path(__file__).resolve().with_name("aquarium-composition.blend")
if Path(bpy.data.filepath).resolve() != master or not scene.get("intact_scans") or scene.get("established_growth"):
    raise RuntimeError("Requires the intact-scan master before the final environment pass.")
groups = {int(c.name[:2]): c for c in scene.collection.children if c.name[:2].isdigit()}
objects = bpy.data.objects
randomizer = random.Random(1542012)
tau = math.tau
sin, cos, exp = math.sin, math.cos, math.exp


def grade(x, y):
    """Local slope beneath the trunk and the emerging right root."""
    return (.037 * exp(-((x+.041)/.060)**2 - ((y+.008)/.043)**2)
            + .024 * exp(-((x-.010)/.042)**2 - ((y+.039)/.035)**2))


terrain = objects["Continuous editable substrate"]
for obj in [terrain, objects["Low continuous carpet underlayer"]]:
    for vert in obj.data.vertices:
        x,y,z = vert.co
        if z>.012:
            vert.co.z += grade(x,y)
for i in [7,8,9,10]:
    for obj in groups[i].objects:
        if "growth_scale" in obj.data.attributes:
            for vert in obj.data.vertices:
                vert.co.z += grade(vert.co.x,vert.co.y)

# Create smaller stones from the existing intact, UV-mapped mesh.
for name,x,y,z,scale,az in [
    ("Embedded right root toe",.014,-.044,.061,(.068,.060,.045),-1.11),
    ("Broken root-to-bank seam",-.123,-.058,.067,(.078,.049,.045),.89),
    ("Layered left bank foot",-.221,-.076,.068,(.099,.071,.061),-.71),
    ("Shaded left bank splinter",-.248,-.103,.055,(.057,.042,.044),1.67),
]:
    obj = objects["Left outcrop 05"].copy()
    obj.name = name
    groups[3].objects.link(obj)
    obj.location = (x,y,z)
    obj.scale = scale
    obj.rotation_euler = (.09,-.22,az)
for name in ["Right or valley stone 06","Right or valley stone 07","Right or valley stone 09"]:
    objects[name].scale.z *= .86
bpy.context.view_layer.update()

# Share acceleration structures across repeated scan meshes.
cache = {}
supports = []
for obj in [terrain,*groups[3].objects,*groups[4].objects]:
    if obj.data not in cache:
        cache[obj.data] = BVHTree.FromPolygons(
            [v.co.copy() for v in obj.data.vertices],[tuple(p.vertices) for p in obj.data.polygons])
    supports.append((obj.matrix_world.copy(),obj.matrix_world.inverted(),cache[obj.data]))


def surface(x,y):
    heights = []
    for transform,inverse,tree in supports:
        pos = tree.ray_cast(inverse @ Vector((x,y,.6)),inverse.to_3x3() @ Vector((0,0,-1)))[0]
        if pos is not None:
            heights.append((transform @ pos).z)
    return max(heights)


for mask in groups[11].objects:
    for vert in mask.data.vertices:
        x,y,_ = vert.co
        if -.24 < x < .09 and -.16 < y < .06:
            vert.co.z = surface(x,y)-.001

# Redistribute existing ledge growth and broadleaf points to bridge exposed seams.
for mask,center,width in [
    (objects["Planted bank and valley 04"],(-.012,-.038),(.051,.030)),
    (objects["Low transition rosettes"],(-.069,-.051),(.062,.030)),
]:
    for j,v in enumerate(mask.data.vertices):
        if j%3!=1:
            continue
        r=math.sqrt(randomizer.random())
        a=randomizer.uniform(0,tau)
        x=center[0]+width[0]*r*cos(a)
        y=center[1]+width[1]*r*sin(a)
        v.co=(x,y,surface(x,y)-.0015)
        mask.data.attributes["growth_scale"].data[j].vector *= .83

# Two fine stems with finely divided whorls, in the habit of Limnophila.
# The prototype origin remains at the rooted end like the other botanical sources.
verts,faces=[],[]
def patch(points,polygons):
    start=len(verts)
    verts.extend(points)
    faces.extend(tuple(start+i for i in p) for p in polygons)

for stem in range(2):
    phi=stem*2.7+.3
    outward=Vector((cos(phi),sin(phi),0))
    across=Vector((-sin(phi),cos(phi),0))
    height=.076-stem*.018
    levels=[i/7+randomizer.uniform(-.021,.021) for i in range(1,7)]+[1.]
    base=outward*.002
    for j,t in enumerate(levels):
        center=outward*(.002+.014*t*t)+Vector((0,0,t*height))
        patch([base-across*.00031,base+across*.00031,center+across*.00022,center-across*.00022],[(0,1,2,3)])
        base=center
        for k in range(6):
            a=k*tau/6+j*1.07+phi+randomizer.uniform(-.10,.10)
            d=Vector((cos(a),sin(a),0))
            side=Vector((-d.y,d.x,0))
            length=(.011+.004*sin(t*math.pi))*(1-.5*t**5)*randomizer.uniform(.82,1.08)
            tip=center+d*length+Vector((0,0,length*.28))
            patch([center-side*.00016,center+side*.00016,tip],[(0,1,2)])
            for n in range(1,6):
                u=n/6
                p=center.lerp(tip,u)
                for sign in (-1,1):
                    end=p+side*(sign*length*.33*(1-u*.68))+d*length*.20+Vector((0,0,.0013))
                    patch([p-d*.00025,p+d*.00025,end],[(0,1,2)])

mesh=bpy.data.meshes.new("Finely divided whorled stems")
mesh.from_pydata(verts,[],faces)
mesh.update()
plant=objects.new("Fine whorled background stems",mesh)
groups[13].objects.link(plant)
plant.location=(0,0,-1.3)
mat=bpy.data.materials.new("Fresh tips and pale lower whorls")
mat.use_nodes=True
tree=mat.node_tree
bs=tree.nodes.get("Principled BSDF")
bs.inputs["Base Color"].default_value=(.092,.231,.040,1)
bs.inputs["IOR"].default_value=1.12
bs.inputs["Roughness"].default_value=.55
bs.inputs["Subsurface Weight"].default_value=.10
bs.inputs["Subsurface Scale"].default_value=.00022
mesh.materials.append(mat)

# Reuse the peripheral shoulder masks for taller, lighter crowns of feathery stems.
for name in ["Planted shoulder","Planted shoulder.002"]:
    mask=objects[name]
    modifier=mask.modifiers[0]
    ng=modifier.node_group.copy()
    modifier.node_group=ng
    ng.nodes["Object Info"].inputs["Object"].default_value=plant
    ng.name="Feathery outer shoulder - "+name
    for v,s in zip(mask.data.vertices,mask.data.attributes["growth_scale"].data):
        x,y,_=v.co
        s.vector.z*=1.6+.38*sin(31*x+45*y)

for mask in groups[8].objects:
    fine = mask.name in ("Planted bank and valley 05","Planted bank and valley 06",
                         "Planted bank and valley 08","Valley grass transition.003",
                         "Fine grasses 08 · 2","Fine grasses 07 · 1")
    if fine:
        modifier=mask.modifiers[0]
        ng=modifier.node_group.copy()
        modifier.node_group=ng
        ng.nodes["Object Info"].inputs["Object"].default_value=plant
        ng.name="Fine stem community - "+mask.name
    for v,s,a in zip(mask.data.vertices,mask.data.attributes["growth_scale"].data,mask.data.attributes["growth_rotation"].data):
        x,y,_=v.co
        if y>.045:
            field=.86+.19*sin(32*x+17*y)+.12*sin(61*y-13*x)
            s.vector.z*=field*randomizer.uniform(.71,1.18)*(.95 if fine else .80)
            a.vector.z+=1.3*sin(17*x+8*y)+randomizer.uniform(-1.0,1.0)
            a.vector.x+=randomizer.uniform(-.21,.17)
            a.vector.y+=.14*sin(23*x)-.07

# Break the seven equally spaced leaf pairs on each editable moss shoot.
# Stored coordinates include the five photographic cards before the rachises.
for moss in [o for o in groups[13].objects if o.name.startswith("Aquatic moss tuft")]:
    data=moss.data
    if len(data.vertices)!=60+35*7*14:
        raise RuntimeError("Moss prototype topology changed; inspect shoot grouping.")
    for shoot in range(35):
        first=60+shoot*98
        lengths=[randomizer.uniform(.65,1.34) for _ in range(7)]
        total=sum(lengths)
        knots=[0.]
        for l in lengths:
            knots.append(knots[-1]+l/total*7)
        centers=[(data.vertices[first+j*14].co+data.vertices[first+j*14+1].co)*.5 for j in range(7)]
        centers.append((data.vertices[first+86].co+data.vertices[first+87].co)*.5)
        def interpolate(f):
            idx=min(6,int(f))
            return centers[idx].lerp(centers[idx+1],f-idx)
        for j in range(7):
            begin=first+14*j
            lower=interpolate(knots[j])-centers[j]
            upper=interpolate(knots[j+1])-centers[j+1]
            for k in range(14):
                data.vertices[begin+k].co += upper if k in (2,3) else lower
            for start in [4,9]:
                pts=[data.vertices[begin+start+k] for k in range(5)]
                direction=pts[4].co-pts[0].co
                offset=Vector((-direction.y,direction.x,0))*randomizer.uniform(-.27,.27)
                # Falcate tips, asymmetric margins and a softer midrib at the original face count.
                pts[4].co+=offset
                pts[1].co+=direction*randomizer.uniform(-.16,-.05)
                pts[3].co+=direction*randomizer.uniform(.05,.18)
                pts[2].co.z-=.00010
    data.update()

for mask in groups[6].objects:
    for v,s in zip(mask.data.vertices,mask.data.attributes["growth_scale"].data):
        x,y,z=v.co
        s.vector.z*=.89+.19*sin(44*x-73*y)+.12*cos(94*x+41*y)
        v.co.z+=.0023*sin(85*x+57*y)
        if "Underside" in mask.name:
            s.vector.z*=1.13

for mask in groups[7].objects:
    if "growth_scale" not in mask.data.attributes:
        continue
    for v,s,a in zip(mask.data.vertices,mask.data.attributes["growth_scale"].data,mask.data.attributes["growth_rotation"].data):
        x,y,_=v.co
        patchiness=.89+.22*sin(x*67+cos(28*y))*cos(y*83-x*12)
        s.vector.x*=patchiness
        s.vector.y*=patchiness
        s.vector.z*=.98+.23*sin(x*71-y*26)
        a.vector.x+=randomizer.uniform(-.18,.18)
        if -.15<x<.16 and -.18<y<-.01 and randomizer.random()<.13:
            h=surface(x,y)
            if v.co.z<h<v.co.z+.014:
                v.co.z=h-.0007

# Shading decisions remain local to the illuminated carpet and recessed wood.
alternate=objects["Carpet mesh 2"].active_material.copy()
alternate.name="Glossostigma - sheltered runners"
for node in alternate.node_tree.nodes:
    if node.type=="VALTORGB":
        for element in node.color_ramp.elements:
            r,g,b,_=element.color
            element.color=(r*.76,g*.83,b*1.06,1)
objects["Carpet mesh 2"].data.materials[0]=alternate
wood=objects["Hero driftwood · fused tapered branches"].active_material.node_tree
wood.nodes["Bump"].inputs["Strength"].default_value=.28
wood.nodes["Principled BSDF"].inputs["Roughness"].default_value=.64
for stop in wood.nodes["Color Ramp"].color_ramp.elements:
    r,g,b,_=stop.color
    stop.color=(r*.72,g*.77,b*.78,1)
key=objects["Broad overhead"]
key.location=(-.135,-.010,.635)
key.rotation_euler=(Vector((.008,.01,.085))-key.location).to_track_quat("-Z","Y").to_euler()
key.data.size=.69
key.data.size_y=.115
key.data.energy=34
objects["Restrained front fill"].data.energy=.44
strip=key.copy()
strip.data=key.data.copy()
strip.name="Overhead foreground planting strip"
groups[1].objects.link(strip)
strip.location=(.01,-.172,.51)
strip.rotation_euler=(Vector((.037,-.132,.027))-strip.location).to_track_quat("-Z","Y").to_euler()
strip.data.size=.59
strip.data.size_y=.054
strip.data.spread=1.28
strip.data.energy=11.5
back=objects["Front and orbit review backing"].active_material.node_tree.nodes.get("Principled BSDF")
back.inputs["Emission Strength"].default_value=2.15

# A pair of overlapping wave trains with a localized circulating source.
# Reduce waterline height slightly to show the reflection more clearly.
level=.414
water=objects["Freshwater - static ripple field"]
tank=objects["Clear tank - dry and wetted interfaces"]
for v in tank.data.vertices:
    if abs(v.co.z-.423)<.00001:
        v.co.z=level
volume=objects["Water column - absorption only"]
for v in volume.data.vertices:
    if v.co.z>.4:
        v.co.z=level-.004
for v in water.data.vertices:
    x,y,_=v.co
    fade=min(1,max(0,min(.447-abs(x),.222-abs(y))/.012))
    radius=math.hypot((x+.36)*.81,y-.107)
    modulation=.48+.31*cos(9*x+12*y)+.14*sin(21*x-8*y)
    v.co.z=level+fade*(.00165*modulation*sin(154*radius+2*sin(17*y))
                       +.00095*sin(98*y-53*x+2.6*cos(14*x)+sin(24*y))
                       +.00053*sin(137*x+94*y+1.6*cos(24*x-17*y)))
water.data.update()

# Use straight-through shadow transmission multiplied by dielectric Fresnel loss.
# Camera and indirect rays retain their refractive BSDF. This omits focusing.
water.visible_shadow=True
tank.visible_shadow=True
for name in ["Air to clear glass","Water to clear glass","Air to fresh water"]:
    tree=bpy.data.materials[name].node_tree
    bs=tree.nodes.get("Principled BSDF")
    fresnel=tree.nodes.new("ShaderNodeFresnel")
    fresnel.inputs["IOR"].default_value=bs.inputs["IOR"].default_value
    remaining=tree.nodes.new("ShaderNodeMath")
    remaining.operation="SUBTRACT"
    remaining.inputs[0].default_value=1
    tree.links.new(fresnel.outputs[0],remaining.inputs[1])
    transmission=tree.nodes.new("ShaderNodeBsdfTransparent")
    tree.links.new(remaining.outputs[0],transmission.inputs[0])
    shadow=tree.nodes.new("ShaderNodeLightPath")
    choice=tree.nodes.new("ShaderNodeMixShader")
    tree.links.new(shadow.outputs["Is Shadow Ray"],choice.inputs[0])
    tree.links.new(bs.outputs[0],choice.inputs[1])
    tree.links.new(transmission.outputs[0],choice.inputs[2])
    tree.links.new(choice.outputs[0],tree.nodes.get("Material Output").inputs["Surface"])
scene["established_growth"]="Root apron, layered rear communities, irregular aerial moss profile, Fresnel-weighted transparent shadows."
if "--save-master" in sys.argv:
    bpy.ops.wm.save_as_mainfile(filepath=str(master))
else:
    scene.cycles.samples=8
    scene.render.resolution_percentage=42
    scene.render.filepath="//.established-proof.png"
    bpy.ops.render.render(write_still=True)
