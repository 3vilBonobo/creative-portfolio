"""Exercise the installed glTF exporter on one real point-mask modifier.

Runs in Blender background mode with the master open. Both GLBs are temporary.
"""
import json
from pathlib import Path
import struct
import tempfile

import bpy

root = Path(bpy.data.filepath).parent.parent
obj = next(o for o in bpy.data.collections["06 Attached moss crowns"].objects
           if o.modifiers and o.modifiers[0].type == "NODES")
bpy.ops.object.select_all(action="DESELECT")
obj.select_set(True)
bpy.context.view_layer.objects.active = obj
print("GN source:",obj.name,len(obj.data.vertices),"points",flush=True)
with tempfile.TemporaryDirectory(dir=root/"review") as work:
    for enabled in (False,True):
        path = Path(work)/"probe.glb"
        bpy.ops.export_scene.gltf(filepath=str(path),use_selection=True,
            export_gn_mesh=enabled,export_gpu_instances=True,export_apply=True,
            export_materials="NONE",export_animations=False,export_cameras=False,export_lights=False)
        data = path.read_bytes()
        length = struct.unpack_from("<I",data,12)[0]
        gltf = json.loads(data[20:20+length])
        nodes = gltf.get("nodes",[])
        batches = [n["extensions"]["EXT_mesh_gpu_instancing"] for n in nodes
                   if "EXT_mesh_gpu_instancing" in n.get("extensions",{})]
        print("GN result:",dict(geometry_nodes=enabled,meshes=len(gltf.get("meshes",[])),
            mesh_nodes=sum("mesh" in n for n in nodes),nodes=len(nodes),
            instanced_counts=[gltf["accessors"][next(iter(b["attributes"].values()))]["count"] for b in batches],
            extensions=gltf.get("extensionsUsed",[])),flush=True)

