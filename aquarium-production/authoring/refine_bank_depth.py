"""Correct bank height, canopy habit and root cover after the full-size optical proof."""
from pathlib import Path
import math
import random

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

scene=bpy.context.scene
master=Path(__file__).resolve().with_name("aquarium-composition.blend")
if Path(bpy.data.filepath).resolve()!=master or not scene.get("submerged_pass") or scene.get("bank_depth_review"):
    raise RuntimeError("Requires the optical pass before the bank-depth correction")
objects=bpy.data.objects
groups={int(c.name[:2]):c for c in scene.collection.children if c.name[:2].isdigit()}
rng=random.Random(156)
# Similar stones in the original shared a material, but the valley pieces sat too high.
for i in [6,7,8,9]:
    obj=objects[f"Right or valley stone {i:02}"]
    obj.location.z-=.014
    obj.scale.z*=.80
for name,x,y,z,scale,angle in [
    ("Left planted ridge",-.337,.139,.161,(.194,.126,.184),-.24),
    ("Left receding shoulder",-.416,.151,.189,(.105,.10,.138),.71),
    ("Right rear shoulder",.354,.129,.174,(.132,.109,.138),1.22),
    ("Root collar",-.063,.017,.065,(.097,.074,.069),.66)
]:
    obj=objects["Left outcrop 05"].copy()
    groups[3 if x<0 else 4].objects.link(obj)
    obj.name=name
    obj.location=(x,y,z)
    obj.scale=scale
    obj.rotation_euler=(.11,-.18,angle)
bpy.context.view_layer.update()
rock_objects=[obj for i in [3,4] for obj in groups[i].objects]
terrain=objects["Continuous editable substrate"]
def tree(obj):
    return BVHTree.FromPolygons([obj.matrix_world@v.co for v in obj.data.vertices],[tuple(p.vertices) for p in obj.data.polygons])
ground=tree(terrain)
rocks=[tree(obj) for obj in rock_objects]
def surface(x,y,include_rocks):
    z=[]
    for bvh in ([ground]+rocks if include_rocks else [ground]):
        p,_,_,_=bvh.ray_cast((x,y,.6),(0,0,-1))
        if p is not None:
            z.append(p.z)
    return max(z)

def mask(group,prefix,name,rows):
    source=next(obj for obj in group.objects if obj.name.startswith(prefix))
    data=bpy.data.meshes.new(name)
    data.from_pydata([row[0] for row in rows],[],[])
    obj=objects.new(name,data)
    group.objects.link(obj)
    size=data.attributes.new("growth_scale","FLOAT_VECTOR","POINT")
    angle=data.attributes.new("growth_rotation","FLOAT_VECTOR","POINT")
    for s,a,(_,scale,rotation) in zip(size.data,angle.data,rows):
        s.vector=scale
        a.vector=rotation
    obj.modifiers.new("Editable growth mask","NODES").node_group=source.modifiers[0].node_group

for idx,(x,y,rx,ry,count,scale,group,prefix) in enumerate([
    (-.34,.138,.094,.069,260,1.08,11,"Rock growth"),
    (-.404,.104,.040,.072,148,1.2,11,"Rock growth"),
    (.352,.133,.075,.062,170,1.13,11,"Rock growth"),
    (-.060,.013,.056,.046,128,.87,11,"Rock growth"),
    (-.151,.146,.069,.056,115,1.19,8,"Fine grasses"),
    (-.044,.162,.094,.049,153,1.68,8,"Fine grasses"),
    (.074,.167,.063,.045,106,1.48,8,"Fine grasses"),
    (.115,.181,.045,.036,80,1.06,8,"Fine grasses"),
    (.238,.174,.046,.039,89,1.0,8,"Fine grasses"),
    (.367,.13,.06,.062,70,.63,10,"Rear stem"),
]):
    rows=[]
    for _ in range(count):
        a=rng.uniform(0,math.tau)
        r=math.sqrt(rng.random())
        px=x+rx*r*math.cos(a)
        py=y+ry*r*math.sin(a)
        z=surface(px,py,group in (10,11))
        sz=scale*rng.uniform(.65,1.22)*(1-.18*r)
        rows.append(((px,py,z-.002),(sz,sz,sz),(rng.uniform(-.24,.24),rng.uniform(-.24,.24),a)))
    mask(groups[group],prefix,f"Planted bank and valley {idx+1:02}",rows)

crowns=list(groups[6].objects)
for idx in range(1,8):
    prefix=f"Crown {idx:02}"
    parts=[o for o in crowns if o.name.startswith(prefix)]
    coords=[v.co.copy() for o in parts for v in o.data.vertices]
    center=sum(coords,Vector())/len(coords)
    rows=[]
    for obj in parts:
        for v,s,a in zip(obj.data.vertices,obj.data.attributes["growth_scale"].data,obj.data.attributes["growth_rotation"].data):
            d=v.co-center
            azimuth=math.atan2(d.y,d.x)
            # Direct marginal shoots out and down. Compress the photographic tufts so
            # individual moss leaves resolve at a much finer scale than the crown.
            tilt=min(1.05,math.hypot(d.x,d.y)*18)
            a.vector=(rng.uniform(-.12,.12),tilt,azimuth)
            s.vector.x*=.84
            s.vector.y*=.82
            s.vector.z*=.85
            p=v.co.copy()
            p.z-=.009+rng.uniform(0,.004)
            sz=rng.uniform(.85,1.21)
            rows.append((p,(sz,sz,sz*.79),(0,tilt+.55,azimuth)))
    mask(groups[6],prefix,f"Underside of moss crown {idx:02}",rows)

wood=objects["Hero driftwood · fused tapered branches"].active_material
for node in wood.node_tree.nodes:
    if node.type=="VALTORGB":
        for element in node.color_ramp.elements:
            r,g,b,_=element.color
            element.color=(r*.55,g*.60,b*.62,1)
scene["bank_depth_review"]="Built planted rear ridges, lowered valley rubble, rooted canopy margins and shaded the lower wood"
scene["plant_instance_points"]=sum(len(obj.data.vertices) for i in range(6,12) for obj in groups[i].objects if any(m.type=="NODES" for m in obj.modifiers))
bpy.ops.wm.save_as_mainfile(filepath=str(master))

