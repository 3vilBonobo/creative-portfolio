"""Layer the existing rear planting behind the lower fork; default to an unsaved proof."""
from pathlib import Path
import math
import random
import sys

import bpy
from mathutils import Vector

master=Path(__file__).resolve().with_name("aquarium-composition.blend")
scene=bpy.context.scene
if Path(bpy.data.filepath).resolve()!=master or not scene.get("established_growth") or scene.get("fork_planting"):
    raise RuntimeError("Requires the established-growth master before the fork planting correction.")

rng=random.Random(13412)
terrain=bpy.data.objects["Continuous editable substrate"]
mask=bpy.data.objects["Valley grass transition.003"]
group=mask.modifiers[0].node_group.copy()
mask.modifiers[0].node_group=group
group.name="Narrow fern shelter beneath leftward branch"
group.nodes["Object Info"].inputs["Object"].default_value=bpy.data.objects["Fern mesh 2"]

# Plant an irregular fern crescent in front of the fine rear whorls. The thin
# outer ends preserve the open channel under the upward-reaching branch.
for name,cx,cy,rx,ry,z_tip in [
    ("Valley grass transition.003",-.062,.105,.071,.022,.236),
    ("Planted shoulder.004",-.086,.077,.058,.027,.221),
]:
    mask=bpy.data.objects[name]
    source=mask.modifiers[0].node_group.nodes["Object Info"].inputs["Object"].default_value
    for v,s,a in zip(mask.data.vertices,mask.data.attributes["growth_scale"].data,mask.data.attributes["growth_rotation"].data):
        radius=math.sqrt(rng.random())
        angle=rng.uniform(0,math.tau)
        dx=radius*math.cos(angle)
        x=cx+rx*dx
        y=cy+ry*radius*math.sin(angle)+.013*dx*dx
        inside,p,_,_=terrain.ray_cast(Vector((x,y,.6)),Vector((0,0,-1)))
        if not inside:
            raise RuntimeError("Fork shelter point outside terrain")
        v.co=(x,y,p.z-.0015)
        top=z_tip-.021*radius-.018*dx+.009*math.sin(dx*7)+rng.uniform(-.015,.014)
        h=(top-p.z)/source.dimensions.z
        s.vector=(rng.uniform(.83,1.22),rng.uniform(.83,1.16),h)
        a.vector=(rng.uniform(-.18,.18),rng.uniform(-.21,.17),rng.uniform(0,math.tau))

scene["fork_planting"]="Two existing masks form a narrow fern and stem crescent beneath the leftward fork."
if "--save-master" in sys.argv:
    bpy.ops.wm.save_as_mainfile(filepath=str(master))
else:
    scene.cycles.samples=10
    scene.render.resolution_percentage=42
    scene.render.filepath="//.fork-proof.png"
    bpy.ops.render.render(write_still=True)
