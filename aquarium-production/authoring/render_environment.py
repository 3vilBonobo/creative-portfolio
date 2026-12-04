"""Render the existing Milestone B master without saving any scene changes."""
import sys
from pathlib import Path

import bpy
from mathutils import Vector

scene=bpy.context.scene
if scene.get("environment_milestone")!="B":
    raise RuntimeError("Open the Milestone B master before rendering")

review=Path(bpy.data.filepath).parent.parent/"review"
scene.render.resolution_percentage=100
scene.cycles.samples=16
scene.cycles.use_denoising=True


def render(name,camera,width,height):
    scene.camera=bpy.data.objects[camera]
    scene.render.resolution_x=width
    scene.render.resolution_y=height
    scene.render.filepath=str(review/name)
    bpy.ops.render.render(write_still=True)


args=sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
if "specimens" in args:
    specimens=[("Carpet mesh 1",-.112,2.1),("Grass mesh 1",-.044,.65),
               ("Broadleaf mesh 1",.031,.89),("Aquatic moss tuft 1",.111,2.5)]
    for collection in scene.collection.children:
        collection.hide_render=not collection.name.startswith(("01 ","13 "))
    for obj in bpy.data.collections["13 Botanical mesh library"].objects:
        obj.hide_render=obj.name not in {row[0] for row in specimens}
    for name,x,scale in specimens:
        obj=bpy.data.objects[name]
        obj.location=(x,0,0)
        obj.scale=(scale,scale,scale)
    cam=bpy.data.objects["Moss macro"]
    cam.location=(0,-.55,.18)
    cam.rotation_euler=(Vector((0,0,.018))-cam.location).to_track_quat("-Z","Y").to_euler()
    cam.data.type="ORTHO"
    cam.data.ortho_scale=.292
    render("14-botanical-specimens.png",cam.name,1400,410)
elif "front-only" in args:
    render("02-front-color.png","Reference front",1800,806)
else:
    if "details-only" not in args:
        render("02-front-color.png","Reference front",1800,806)
        render("03-left-oblique.png","Orbit -15",1600,790)
        render("04-right-oblique.png","Orbit +15",1600,790)
    backing=bpy.data.objects["Front and orbit review backing"]
    backing.hide_render=True
    render("05-top-layout.png","Top",1280,720)
    render("06-side-elevation.png","Side elevation",1050,930)
    backing.hide_render=False
    render("08-moss-macro.png","Moss macro",1120,920)
    scene.render.use_border=True
    scene.render.use_crop_to_border=True
    scene.render.border_min_x=.46
    scene.render.border_max_x=.70
    scene.render.border_min_y=.56
    scene.render.border_max_y=.88
    render("09-moss-aquarium-distance.png","Reference front",1800,806)
    render("10-moss-oblique.png","Orbit +15",1600,790)
    if scene.get("submerged_pass"):
        for name,box in [("12-stone-material.png",(.12,.37,.22,.69)),
                         ("13-carpet-and-broadleaf.png",(.48,.91,.025,.27))]:
            (scene.render.border_min_x,scene.render.border_max_x,
             scene.render.border_min_y,scene.render.border_max_y)=box
            render(name,"Reference front",2800,1254)
    scene.render.use_border=False
    for collection in scene.collection.children:
        collection.hide_render=not collection.name.startswith(("01 ","05 "))
    render("11-driftwood-material.png","Driftwood study",1200,850)
