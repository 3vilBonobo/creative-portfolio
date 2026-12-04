"""Source wood mapping, camera metadata and runtime occlusion baking."""
import json
import math
from pathlib import Path
import random

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

WIDTH, HEIGHT = 1800, 806


def camera_metadata(scene):
    scene.render.resolution_x, scene.render.resolution_y = WIDTH, HEIGHT
    conversion = Matrix.Rotation(-math.pi/2,4,"X")
    cameras = {}
    for name in ("Reference front","Orbit -15","Orbit +15"):
        camera = bpy.data.objects[name]
        data = camera.data
        frame = data.view_frame(scene=scene)
        matrix = conversion @ camera.matrix_world
        cameras[name] = dict(position=list(matrix.translation), quaternion=list(matrix.to_quaternion()),
            aspect=WIDTH/HEIGHT, fov=math.degrees(2*math.atan(max(p.y for p in frame)/-frame[0].z)),
            near=data.clip_start, far=data.clip_end, focalLength=data.lens)
    lights = []
    for name,intensity in [("Broad overhead",2.4),("Overhead foreground planting strip",1.28),
                           ("Restrained front fill",.57)]:
        obj = bpy.data.objects[name]
        lights.append(dict(position=list(conversion@obj.matrix_world.translation),
            target=list(conversion@(obj.matrix_world @ Vector((0,0,-1)))),intensity=intensity))
    return dict(cameras=cameras,lights=lights,exposure=2**scene.view_settings.exposure)


def improve_wood(obj, root):
    if obj.data.uv_layers.get("Branch grain"):
        return
    segments = []
    for guide in (o for o in bpy.data.objects if o.type=="CURVE"):
        for spline in guide.data.splines:
            points = [guide.matrix_world @ p.co for p in spline.bezier_points]
            length = 0
            for a,b in zip(points,points[1:]):
                for i in range(10):
                    segments.append((a.lerp(b,i/10), (b-a).normalized(), length+(b-a).length*i/10))
                length += (b-a).length
    tree = KDTree(len(segments))
    for i,(p,_,_) in enumerate(segments):
        tree.insert(p,i)
    tree.balance()
    uv = obj.data.uv_layers.new(name="Branch grain")
    values = []
    for v in obj.data.vertices:
        point = obj.matrix_world @ v.co
        _,i,_ = tree.find(point)
        center,axis,along = segments[i]
        cross = axis.cross(Vector((0,1,0))).normalized()
        delta = point-center
        values.append((.43+delta.dot(cross)*17, .18+(along+delta.dot(axis))*5.3))
    uv.data.foreach_set("uv",[n for loop in obj.data.loops for n in values[loop.vertex_index]])
    mat = obj.active_material
    mat.node_tree.nodes.clear()
    nodes,links = mat.node_tree.nodes,mat.node_tree.links
    bs = nodes.new("ShaderNodeBsdfPrincipled")
    output = nodes.new("ShaderNodeOutputMaterial")
    links.new(bs.outputs[0],output.inputs["Surface"])
    donor = root/"local-archive/assets/external/polyhaven/dead_tree_trunk_02/textures"
    image_nodes = []
    for channel in ("diff","nor_gl","arm"):
        image = bpy.data.images.load(str(donor/f"dead_tree_trunk_02_{channel}_1k.jpg"),check_existing=True)
        if channel!="diff":
            image.colorspace_settings.name = "Non-Color"
        if not image.packed_file:
            image.pack()
        node = nodes.new("ShaderNodeTexImage")
        node.image = image
        image_nodes.append(node)
    gray = nodes.new("ShaderNodeRGBToBW")
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (.022,.017,.013,1)
    ramp.color_ramp.elements[1].position = .52
    ramp.color_ramp.elements[1].color = (.24,.206,.164,1)
    links.new(image_nodes[0].outputs["Color"],gray.inputs[0])
    links.new(gray.outputs[0],ramp.inputs[0])
    links.new(ramp.outputs[0],bs.inputs["Base Color"])
    normal = nodes.new("ShaderNodeNormalMap")
    normal.inputs["Strength"].default_value = .58
    links.new(image_nodes[1].outputs["Color"],normal.inputs["Color"])
    links.new(normal.outputs[0],bs.inputs["Normal"])
    split = nodes.new("ShaderNodeSeparateColor")
    links.new(image_nodes[2].outputs["Color"],split.inputs[0])
    links.new(split.outputs["Green"],bs.inputs["Roughness"])


def bake_contacts(objects, terrain, rocks):
    """Short-range hemispherical ray bake stored independently of vertex colour."""
    positions, polygons = [], []
    for obj in objects:
        if obj.name.startswith("Low continuous"):
            continue
        offset = len(positions)
        positions.extend(obj.matrix_world @ v.co for v in obj.data.vertices)
        polygons.extend(tuple(offset+i for i in p.vertices) for p in obj.data.polygons)
    tree = BVHTree.FromPolygons(positions,polygons)
    rays = []
    rng = random.Random(64)
    for i in range(12):
        z = (i+.5)/12
        a = i*2.399963+rng.uniform(-.1,.1)
        r = math.sqrt(1-z*z)
        rays.append(Vector((r*math.cos(a),r*math.sin(a),z)))
    seen = set()
    for obj in objects:
        mesh = obj.data
        if mesh in seen:
            continue
        seen.add(mesh)
        is_rock = mesh in rocks
        local = None
        if is_rock:
            local = BVHTree.FromPolygons([v.co.copy() for v in mesh.vertices],
                                         [tuple(p.vertices) for p in mesh.polygons])
        values = []
        normal_matrix = obj.matrix_world.to_3x3().inverted().transposed()
        for v in mesh.vertices:
            normal = v.normal if is_rock else (normal_matrix @ v.normal).normalized()
            point = v.co if is_rock else obj.matrix_world @ v.co
            rotation = Vector((0,0,1)).rotation_difference(normal)
            radius = .16 if is_rock else .048
            origin = point+normal*(.003 if is_rock else .0007)
            blocked = 0
            for ray in rays:
                hit = (local or tree).ray_cast(origin,rotation@ray,radius)
                if hit[0] is not None:
                    blocked += 1-hit[3]/radius
            footing = (1-max(0,min(1,point.z/.32)))*.21 if is_rock else 0
            values.append(max(.26,1-.80*blocked/len(rays)-footing))
        attr = mesh.attributes.new("_CONTACT","FLOAT","POINT")
        attr.data.foreach_set("value",values)

