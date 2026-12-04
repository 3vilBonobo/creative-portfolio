"""Inspect the delivered uncompressed GLB after the exporter's UV/normal splits.

Standard Python 3; no Blender or third-party packages required. The closed-stone
assertions apply to the Boulder 01 checkpoint. Open foliage is expected.
"""
from collections import Counter
import json
import math
from pathlib import Path
import struct
import sys

path = Path(sys.argv[1]) if len(sys.argv)>1 else Path(__file__).resolve().parents[1]/"runtime/representative.glb"
raw = path.read_bytes()
magic,version,total = struct.unpack_from("<4sII",raw)
if (magic,version,total)!=(b"glTF",2,len(raw)):
    raise ValueError("Invalid GLB header")
json_size = struct.unpack_from("<I",raw,12)[0]
doc = json.loads(raw[20:20+json_size])
start = 20+json_size+8


def accessor(index):
    a=doc["accessors"][index]
    view=doc["bufferViews"][a["bufferView"]]
    widths={"SCALAR":1,"VEC2":2,"VEC3":3,"VEC4":4}
    formats={5121:"B",5123:"H",5125:"I",5126:"f"}
    record=struct.Struct("<"+formats[a["componentType"]]*widths[a["type"]])
    step=view.get("byteStride",record.size)
    offset=start+view.get("byteOffset",0)+a.get("byteOffset",0)
    return [record.unpack_from(raw,offset+i*step) for i in range(a["count"])]


def cross(a,b):
    return (a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0])


reports={}
for mesh in doc["meshes"]:
    vertices={}
    edges=Counter()
    directions=Counter()
    tris=degenerate=uv_degenerate=bad_normals=0
    position_accessors=set()
    min_normal=1
    max_normal=1
    for primitive in mesh["primitives"]:
        assert primitive.get("mode",4)==4
        attrs=primitive["attributes"]
        position_accessors.add(attrs["POSITION"])
        pos=accessor(attrs["POSITION"])
        normals=accessor(attrs["NORMAL"])
        uv=accessor(attrs["TEXCOORD_0"]) if "TEXCOORD_0" in attrs else [(0,0)]*len(pos)
        assert len(pos)==len(normals)==len(uv)
        assert all(math.isfinite(x) for attr in [pos,normals,uv] for v in attr for x in v)
        lengths=[math.sqrt(sum(x*x for x in v)) for v in normals]
        min_normal=min(min_normal,min(lengths))
        max_normal=max(max_normal,max(lengths))
        remap=[vertices.setdefault(p,len(vertices)) for p in pos]
        indices=[v[0] for v in accessor(primitive["indices"])]
        assert len(indices)%3==0
        for i,j,k in zip(indices[::3],indices[1::3],indices[2::3]):
            tris+=1
            a,b,c=(remap[n] for n in (i,j,k))
            for u,v in [(a,b),(b,c),(c,a)]:
                edge=(min(u,v),max(u,v))
                edges[edge]+=1
                directions[edge]+=1 if u<v else -1
            normal=cross([x-y for x,y in zip(pos[j],pos[i])],[x-y for x,y in zip(pos[k],pos[i])])
            if sum(x*x for x in normal)<1.e-32:
                degenerate+=1
            elif sum(normal[axis]*(normals[i][axis]+normals[j][axis]+normals[k][axis]) for axis in range(3))<0:
                bad_normals+=1
            area=(uv[j][0]-uv[i][0])*(uv[k][1]-uv[i][1])-(uv[j][1]-uv[i][1])*(uv[k][0]-uv[i][0])
            if "TEXCOORD_0" in attrs and abs(area)<1.e-12:
                uv_degenerate+=1
    r=dict(exported_attribute_vertices=sum(doc["accessors"][i]["count"] for i in position_accessors),
           welded_positions=len(vertices),triangles=tris,geometric_degenerates=degenerate,
           zero_uv_area=uv_degenerate,boundary_edges_after_position_weld=sum(v==1 for v in edges.values()),
           nonmanifold_edges_after_position_weld=sum(v>2 for v in edges.values()),
           conflicting_paired_windings=sum(v==2 and directions[e]!=0 for e,v in edges.items()),
           faces_opposed_to_mean_vertex_normal=bad_normals,vertex_normal_range=[min_normal,max_normal])
    reports[mesh["name"]]=r
    if "Stone" in mesh["name"]:
        assert r["boundary_edges_after_position_weld"]==r["nonmanifold_edges_after_position_weld"]==r["conflicting_paired_windings"]==0
    assert min_normal>.99 and max_normal<1.01
print(json.dumps(reports,indent=2))

