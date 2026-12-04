"""Connected botanical source meshes, following the isolated specimen inspection."""
from pathlib import Path
import math
import random

import bpy
from mathutils import Vector

scene=bpy.context.scene
master=Path(__file__).resolve().with_name("aquarium-composition.blend")
if Path(bpy.data.filepath).resolve()!=master or not scene.get("shoot_detail_review") or scene.get("bank_clearance_checked"):
    raise RuntimeError("Requires the shoot-detail master before specimen correction")
if not scene.get('runner_review'):
    rng=random.Random(301)
    library=bpy.data.collections["13 Botanical mesh library"]
    for obj in library.objects:
        if not obj.name.startswith(("Carpet","Broadleaf")):
            continue
        carpet=obj.name.startswith("Carpet")
        verts,faces,uv=[],[],[]
        def stalk(start,end,radius):
            axis=(end-start).normalized()
            lateral=axis.cross(Vector((1,0,0)))
            if lateral.length<.01:
                lateral=axis.cross(Vector((0,1,0)))
            lateral.normalize()
            cross=axis.cross(lateral)
            k=len(verts)
            for pos in [start,end]:
                for i in range(5):
                    a=i*math.tau/5
                    verts.append(pos+radius*(lateral*math.cos(a)+cross*math.sin(a)))
                    uv.append((.22,.62))
            for i in range(5):
                n=(i+1)%5
                faces.append((k+i,k+n,k+5+n,k+5+i))
        def lamina(base,az,length,width,rise):
            along=Vector((math.cos(az),math.sin(az),0))
            side=Vector((-along.y,along.x,0))
            turn=rng.uniform(-.32,.32)
            lean=rng.uniform(-.25,.25)
            start=len(verts)
            sections=8
            for j in range(sections+1):
                t=j/sections
                profile=max(.018,math.sin(math.pi*t)**(.51 if carpet else .85))
                profile*=.32+1.02*t if carpet else .83+.22*t
                center=base+along*(length*t)+side*(turn*length*t*t)
                center.z+=rise*t+length*(.23*math.sin(math.pi*t)-.095*t*t*t)
                for s in (-1,-.50,0,.50,1):
                    p=center+side*(s*width*profile)
                    p.z+=width*profile*(.18*(1-abs(s))+.14*s*s+lean*t*s)
                    verts.append(p)
                    uv.append((.23+.085*profile*s,.59+.34*t))
                if j:
                    for i in range(4):
                        k=start+(j-1)*5+i
                        faces.append((k,k+5,k+6,k+1))
        for shoot in range(3 if carpet else 4):
            angle=math.tau*shoot/(3 if carpet else 4)+rng.uniform(-.3,.3)
            outward=Vector((math.cos(angle),math.sin(angle),0))
            old=Vector((0,0,.0001))
            levels=4 if carpet else 3
            for j in range(levels):
                t=(j+1)/levels
                join=outward*((.011 if carpet else .008)*t)+Vector((0,0,(.0006 if carpet else .022)*t))
                stalk(old,join,.00020 if carpet else .00065)
                old=join
                for sign in (-1,1):
                    az=angle+sign*(1.22+rng.uniform(-.32,.32))+(j%2)*.34
                    scale=rng.uniform(.78,1.18)*(1-.20*t)
                    radial=Vector((math.cos(az),math.sin(az),0))
                    base=join+radial*(.0012 if carpet else .003)*scale
                    base.z+=(.0019 if carpet else .0038)*scale
                    stalk(join,base,.00013 if carpet else .0004)
                    lamina(base,az,(.0047 if carpet else .021)*scale,(.002 if carpet else .0048)*scale,
                           (.0009 if carpet else .009)*scale)
        old=obj.data
        data=bpy.data.meshes.new(obj.name+" - rooted opposite leaves")
        data.from_pydata(verts,[],faces)
        data.update()
        data.materials.append(old.materials[0])
        layer=data.uv_layers.new()
        for loop in data.loops:
            layer.data[loop.index].uv=uv[loop.vertex_index]
        for face in data.polygons:
            face.use_smooth=True
        obj.data=data
        bpy.data.meshes.remove(old)
    # Narrow the tonal range of the borrowed tissue scan, especially the zebra-like bands.
    for name,low,high in [
        ("Submerged lamina - scanned tissue",(.020,.087,.009,1),(.088,.248,.028,1)),
        ("Glossostigma - illuminated small leaves",(.035,.145,.007,1),(.139,.36,.027,1))]:
        ramp=next(n.color_ramp for n in bpy.data.materials[name].node_tree.nodes if n.type=="VALTORGB")
        ramp.elements[0].color=low
        ramp.elements[-1].color=high
    # The carpet consists of tiny leaves. Reduce resolution along and across each blade
    # for its source mesh while retaining authored shape and normals on the close broadleaf.
    for obj in library.objects:
        if obj.name.startswith("Carpet"):
            mod=obj.modifiers.new("Preserve carpet silhouettes","DECIMATE")
            mod.ratio=.52
            bpy.context.view_layer.objects.active=obj
            bpy.ops.object.modifier_apply(modifier=mod.name)
    scene["runner_review"]="Rooted opposite leaves on creeping runners, attached petioles and reduced scan banding"

# The shallow left orbit revealed three rocks crossing the inner pane.
from mathutils.bvhtree import BVHTree
rocks=[o for c in scene.collection.children if c.name[:2] in ("03","04") for o in c.objects]
for obj in rocks:
    points=[obj.matrix_world@v.co for v in obj.data.vertices]
    left=min(p.x for p in points)
    bottom=min(p.z for p in points)
    if bottom<.003:
        obj.location.z+=.0031-bottom
    if left<-.445:
        obj.location.x+=-.445-left
bpy.context.view_layer.update()
surfaces=[BVHTree.FromPolygons([o.matrix_world@v.co for v in o.data.vertices],[tuple(p.vertices) for p in o.data.polygons])
          for o in [bpy.data.objects["Continuous editable substrate"],*rocks]]
for obj in bpy.data.collections["11 Attached rock moss"].objects:
    for v in obj.data.vertices:
        x,y,_=v.co
        if x<-.24:
            x=max(-.432,x)
            points=[b.ray_cast((x,y,.6),(0,0,-1))[0] for b in surfaces]
            v.co=(x,y,max(p.z for p in points if p is not None)-.002)
for obj in rocks:
    for vertex in obj.data.vertices:
        p=obj.matrix_world@vertex.co
        assert abs(p.x)<.447 and abs(p.y)<.222 and 0<=p.z<.423, obj.name
scene["bank_clearance_checked"]="All rock vertices clear the inner panes and waterline"
bpy.ops.wm.save_as_mainfile(filepath=str(master))
