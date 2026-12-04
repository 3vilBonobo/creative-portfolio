"""Translate the source's UV image grades into portable metallic/roughness inputs."""
import struct
import zlib

import bpy
import numpy as np


def write_png(path, values):
    """Write bottom-up, unassociated UINT8 RGBA as a standard PNG."""
    rgba = np.ascontiguousarray(values[::-1], dtype=np.uint8)
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))
    header = struct.pack(">2I5B", rgba.shape[1], rgba.shape[0], 8, 6, 0, 0, 0)
    rows = b"".join(b"\0" + row.tobytes() for row in rgba)
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) +
                     chunk(b"IDAT", zlib.compress(rows, 7)) + chunk(b"IEND", b""))


def srgb(rgb):
    return np.where(rgb <= .0031308, rgb * 12.92, 1.055 * np.maximum(rgb, 0) ** (1/2.4) - .055)


def texture(path, rgba, color=True):
    out = rgba.copy()
    if color:
        out[..., :3] = srgb(out[..., :3])
    write_png(path, np.rint(np.clip(out, 0, 1) * 255))
    image = bpy.data.images.load(str(path))
    image.colorspace_settings.name = "sRGB" if color else "Non-Color"
    return image


def ramp_sample(material, value):
    ramp = next(n.color_ramp for n in material.node_tree.nodes if n.type == "VALTORGB")
    table = np.array([ramp.evaluate(i/2048)[:3] for i in range(2049)], dtype=np.float32)
    return table[np.rint(np.clip(value, 0, 1)*2048).astype(int)]


grade_checks = {}


def source_albedo(material, resolution, directory):
    """Bake the actual UV-space source color graph, preserving Blender's input color transforms."""
    scene = bpy.context.scene
    settings = scene.cycles.samples
    scene.cycles.samples = 1
    bpy.ops.mesh.primitive_plane_add(size=1)
    plane = bpy.context.object
    mat = material.copy()
    plane.data.materials.append(mat)
    nodes,links = mat.node_tree.nodes,mat.node_tree.links
    bs = nodes.get("Principled BSDF")
    emit = nodes.new("ShaderNodeEmission")
    links.new(emit.outputs[0],nodes.get("Material Output").inputs["Surface"])
    target = nodes.new("ShaderNodeTexImage")
    image = bpy.data.images.new("Linear UV proof", width=resolution,height=resolution,
                                alpha=True,float_buffer=True)
    image.colorspace_settings.name = "Non-Color"
    target.image = image
    nodes.active = target
    def capture(socket):
        links.new(socket,emit.inputs["Color"])
        bpy.ops.object.bake(type="EMIT",use_selected_to_active=False,margin=0,use_clear=True)
        pix=np.empty(resolution*resolution*4,np.float32)
        image.pixels.foreach_get(pix)
        return pix.reshape(resolution,resolution,4)
    try:
        rgba = capture(bs.inputs["Base Color"].links[0].from_socket)
        if bs.inputs["Alpha"].is_linked:
            rgba[...,3] = capture(bs.inputs["Alpha"].links[0].from_socket)[...,0]
        else:
            rgba[...,3] = 1
        out = texture(directory/(material.name.replace(" ", "_")+".png"),rgba)
        # Sample the delivered texture back through Cycles beside the original
        # shader. Checking declared color spaces alone missed a double conversion.
        check = nodes.new("ShaderNodeTexImage")
        check.image = out
        nodes.active = target
        loaded = capture(check.outputs["Color"])
        opaque = rgba[...,3]>.9
        diff = loaded[opaque,:3]-rgba[opaque,:3]
        grade_checks[material.name] = {
            "linear_rgb_rmse":float(np.sqrt(np.mean(diff**2))),
            "source_mean":rgba[opaque,:3].mean(axis=0).tolist(),
            "texture_mean":loaded[opaque,:3].mean(axis=0).tolist(),
        }
        return out
    finally:
        scene.cycles.samples=settings
        mesh=plane.data
        bpy.data.objects.remove(plane,do_unlink=True)
        bpy.data.meshes.remove(mesh)
        bpy.data.materials.remove(mat)
        bpy.data.images.remove(image)


def pbr(name, albedo, roughness, normal=None, orm=None, mask=False,ior=1.12):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bs = nodes.get("Principled BSDF")
    bs.inputs["IOR"].default_value = ior
    bs.inputs["Roughness"].default_value = roughness
    def map_node(image):
        node = nodes.new("ShaderNodeTexImage")
        node.image = image
        return node
    color = map_node(albedo)
    links.new(color.outputs["Color"], bs.inputs["Base Color"])
    if mask:
        cut = nodes.new("ShaderNodeMath")
        cut.operation = "GREATER_THAN"
        cut.inputs[1].default_value = .38
        links.new(color.outputs["Alpha"], cut.inputs[0])
        links.new(cut.outputs[0], bs.inputs["Alpha"])
    if normal:
        n = nodes.new("ShaderNodeNormalMap")
        links.new(map_node(normal).outputs[0], n.inputs["Color"])
        links.new(n.outputs[0], bs.inputs["Normal"])
    if orm:
        separate = nodes.new("ShaderNodeSeparateColor")
        links.new(map_node(orm).outputs[0], separate.inputs[0])
        links.new(separate.outputs["Green"], bs.inputs["Roughness"])
    return mat

