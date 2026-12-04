"""Shared photographic ground-cover maps and low-poly moss tufts."""
import math
import random

import bpy

from materials import pbr, source_albedo


def cover_material(name, directory, source, low, high, normal_strength):
    mat = bpy.data.materials.new(name+" source")
    mat.use_nodes = True
    nodes,links = mat.node_tree.nodes,mat.node_tree.links
    bs = nodes.get("Principled BSDF")
    photo = nodes.new("ShaderNodeTexImage")
    photo.image = bpy.data.images.load(str(source/"forest_leaves_02_diff_1k.jpg"),check_existing=True)
    gray = nodes.new("ShaderNodeRGBToBW")
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (*low,1)
    ramp.color_ramp.elements[0].position = .025
    ramp.color_ramp.elements[1].color = (*high,1)
    ramp.color_ramp.elements[1].position = .34
    links.new(photo.outputs["Color"],gray.inputs[0])
    links.new(gray.outputs[0],ramp.inputs[0])
    links.new(ramp.outputs[0],bs.inputs["Base Color"])
    normal = bpy.data.images.load(str(source/"forest_leaves_02_nor_gl_1k.jpg"),check_existing=True)
    normal.colorspace_settings.name = "Non-Color"
    result = pbr(name,source_albedo(mat,1024,directory),.86,normal)
    result.node_tree.nodes.get("Normal Map").inputs["Strength"].default_value = normal_strength
    bpy.data.materials.remove(mat)
    return result


def planar_uv(mesh, tile, vertical_faces=False):
    layer = mesh.uv_layers.new(name="Ground cover")
    values = []
    for face in mesh.polygons:
        axes = (0,1)
        if vertical_faces and abs(face.normal.z)<.35:
            axes = (1,2) if abs(face.normal.x)>abs(face.normal.y) else (0,2)
        for i in face.vertices:
            values.extend(mesh.vertices[i].co[a]/tile for a in axes)
    layer.data.foreach_set("uv",values)


def moss_core(name, material, seed):
    rng = random.Random(seed)
    vertices = [(0,0,-.003),(0,0,.011)]
    faces = []
    sides = 7
    for ring in range(2):
        for i in range(sides):
            a = math.tau*i/sides
            radius = rng.uniform(.80,1.18)*(.0138 if ring==0 else .0091)
            vertices.append((radius*math.cos(a),radius*.84*math.sin(a),
                             (.002 if ring==0 else .007)+rng.uniform(-.002,.002)))
    for i in range(sides):
        j = (i+1)%sides
        faces.extend([(0,2+j,2+i),(2+i,2+j,2+sides+j,2+sides+i),(1,2+sides+i,2+sides+j)])
    for i in range(12):
        a = i*2.399963
        x,y = math.cos(a),math.sin(a)
        r = rng.uniform(.005,.010)
        base = len(vertices)
        vertices.extend([(x*r,y*r,.005),((r+.005)*x+.0018*y,(r+.005)*y-.0018*x,.010),
                         ((r+.007)*x,(r+.007)*y,rng.uniform(.009,.014))])
        faces.append((base,base+1,base+2))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices,[],faces)
    mesh.materials.append(material)
    planar_uv(mesh,.036)
    for p in mesh.polygons[:sides*3]:
        p.use_smooth = True
    return mesh

