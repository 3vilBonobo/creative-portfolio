"""Recover intact UV-mapped scans after neutral-grey testing exposed the decimated donor."""
from pathlib import Path
import math
import sys

import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

scene=bpy.context.scene
master=Path(__file__).resolve().with_name("aquarium-composition.blend")
if Path(bpy.data.filepath).resolve()!=master or not scene.get("bank_clearance_checked") or scene.get("intact_scans"):
    raise RuntimeError("Requires the seated master before full scan restoration")
rocks=[o for c in scene.collection.children if c.name[:2] in ("03","04") for o in c.objects]
root=master.parents[2]/"local-archive/assets/external/polyhaven"
for name in ["boulder_01","coast_land_rocks_03"]:
    before=set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(root/name/(name+".gltf")))
    imported=set(bpy.data.objects)-before
    donor=next(o for o in imported if o.type=="MESH")
    mesh=donor.data
    # Weld coincident positions while preserving corner UV seams. The original
    # web-optimised derivative decimated the split imported geometry directly.
    import bmesh
    bm=bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.000001)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    coords=[v.co.copy() for v in mesh.vertices]
    lo=Vector([min(p[i] for p in coords) for i in range(3)])
    hi=Vector([max(p[i] for p in coords) for i in range(3)])
    origin=Vector(((hi.x+lo.x)*.5,(hi.y+lo.y)*.5,lo.z))
    mesh.transform(Matrix.Diagonal([1/(hi[i]-lo[i]) for i in range(3)]+[1])@Matrix.Translation(-origin))
    for poly in mesh.polygons:
        poly.use_smooth=True
    mat=bpy.data.materials["Submerged mineral - "+name]
    mesh.materials.clear()
    mesh.materials.append(mat)
    mesh.name="Intact mineral scan - "+name
    for obj in rocks:
        if obj.active_material==mat:
            obj.data=mesh
    for obj in imported:
        bpy.data.objects.remove(obj,do_unlink=True)

def bounds(obj):
    pts=[obj.matrix_world@Vector(v) for v in obj.bound_box]
    return [min(p[i] for p in pts) for i in range(3)],[max(p[i] for p in pts) for i in range(3)]

bpy.context.view_layer.update()
for obj in rocks:
    lo,hi=bounds(obj)
    for i,half in [(0,.445),(1,.220)]:
        obj.location[i]+=max(0,-half-lo[i])+min(0,half-hi[i])
    obj.location.z+=max(0,.0031-lo[2])
bpy.context.view_layer.update()
terrain=bpy.data.objects["Continuous editable substrate"]
local_surfaces={}
surfaces=[]
for o in [terrain,*rocks]:
    if o.data not in local_surfaces:
        local_surfaces[o.data]=BVHTree.FromPolygons([v.co.copy() for v in o.data.vertices],[tuple(p.vertices) for p in o.data.polygons])
    surfaces.append((local_surfaces[o.data],o.matrix_world.copy(),o.matrix_world.inverted()))
def top(x,y):
    z=[]
    for bvh,transform,inv in surfaces:
        p,_,_,_=bvh.ray_cast(inv@Vector((x,y,.6)),inv.to_3x3()@Vector((0,0,-1)))
        if p is not None:
            z.append((transform@p).z)
    return max(z)
for col in scene.collection.children:
    for mask in col.objects:
        if col.name.startswith("11 ") or mask.name.startswith("Low transition rosettes"):
            for v in mask.data.vertices:
                v.co.z=top(v.co.x,v.co.y)-.002
for o in rocks:
    lo,hi=bounds(o)
    assert lo[0]>=-.447 and hi[0]<=.447 and lo[1]>=-.222 and hi[1]<=.222 and lo[2]>=0 and hi[2]<.423
scene["intact_scans"]="Full original glTF geometry welded at seams; two shared mineral meshes, restored photographic UVs."
if "--save-master" in sys.argv:
    bpy.ops.wm.save_as_mainfile(filepath=str(master))
else:
    scene.cycles.samples=6
    scene.render.use_border=True
    scene.render.use_crop_to_border=True
    scene.render.border_min_x=.13
    scene.render.border_max_x=.34
    scene.render.border_min_y=.23
    scene.render.border_max_y=.60
    scene.render.filepath="//../review/.whole-scan-check.png"
    bpy.ops.render.render(write_still=True)

