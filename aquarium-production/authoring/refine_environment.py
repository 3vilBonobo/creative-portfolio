"""Apply the Milestone B art pass to the open, existing master, once."""
from pathlib import Path
import math
import random

import bpy
from mathutils import Vector

BASE = Path(__file__).resolve().parents[1]
MASTER = BASE / "authoring/aquarium-composition.blend"
scene = bpy.context.scene
if Path(bpy.data.filepath).resolve() != MASTER.resolve() or scene.get("environment_milestone") == "B":
    raise RuntimeError("Open the B.1 master for the one-time B art pass. Render the updated master with render_environment.py.")

rng = random.Random(2612)
tau = math.tau
groups = {int(c.name.split()[0]): c for c in scene.collection.children}
view = bpy.context.view_layer


def aim(obj, point):
    obj.rotation_euler = (Vector(point) - obj.location).to_track_quat("-Z", "Y").to_euler()


def clear(group, name):
    for obj in list(group.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    group.name = name


def make_mesh(name, vertices, faces, group, mats=(), indices=()):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    group.objects.link(obj)
    for mat in mats:
        data.materials.append(mat)
    for poly, index in zip(data.polygons, indices):
        poly.material_index = index
    return obj


front = bpy.data.objects["Reference front"]
front.data.lens = 58
front.location = (0, -1.60, .240)
aim(front, (0, 0, .232))
scene.render.resolution_x, scene.render.resolution_y = 1800, 806
scene.render.resolution_percentage = 100
reference = bpy.data.images.load(str(BASE / "source/reaching-review.jpg"), check_existing=True)
reference.pack()
front.data.show_background_images = True
overlay = front.data.background_images.new()
overlay.image = reference
overlay.alpha = .42
overlay.display_depth = "FRONT"
overlay.frame_method = "FIT"
for angle in (-15, 15):
    cam = bpy.data.objects[f"Orbit {angle:+d}"]
    a = math.radians(angle)
    cam.location = (1.67 * math.sin(a), -1.67 * math.cos(a), .249)
    cam.data.lens = 52
    aim(cam, (0,0,.225))
view.update()


def at(u, v, depth):
    """Intersect the reference-camera pixel ray with the chosen tank depth."""
    frame = front.data.view_frame(scene=scene)
    px = min(p.x for p in frame) + u*(max(p.x for p in frame)-min(p.x for p in frame))
    py = max(p.y for p in frame) - v*(max(p.y for p in frame)-min(p.y for p in frame))
    direction = front.matrix_world.to_3x3() @ Vector((px,py,frame[0].z))
    return front.location + direction*((depth-front.location.y)/direction.y)


def material(name, colors, scale=1, grain=(1,1,1), bump=.001, rough=.78):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*colors[1],1)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = nodes.get("Principled BSDF")
    shader.inputs["Roughness"].default_value = rough
    geo = nodes.new("ShaderNodeNewGeometry")
    mapping = nodes.new("ShaderNodeVectorMath")
    mapping.operation = "MULTIPLY"
    mapping.inputs[1].default_value = grain
    noise = nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = scale
    noise.inputs["Detail"].default_value = 4
    ramp = nodes.new("ShaderNodeValToRGB")
    for element, col, pos in zip(ramp.color_ramp.elements, (colors[0],colors[2]), (.20,.80)):
        element.position = pos
        element.color = (*col,1)
    ramp.color_ramp.elements.new(.49).color = (*colors[1],1)
    detail = nodes.new("ShaderNodeBump")
    detail.inputs["Strength"].default_value = .38
    detail.inputs["Distance"].default_value = bump
    links.new(geo.outputs["Position"],mapping.inputs[0])
    links.new(mapping.outputs[0],noise.inputs["Vector"])
    links.new(noise.outputs["Fac"],ramp.inputs[0])
    links.new(ramp.outputs[0],shader.inputs["Base Color"])
    links.new(noise.outputs["Fac"],detail.inputs["Height"])
    links.new(detail.outputs[0],shader.inputs["Normal"])
    return mat


def simple(name, color, rough=.62):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color,1)
    mat.use_nodes = True
    node = mat.node_tree.nodes.get("Principled BSDF")
    node.inputs["Base Color"].default_value = (*color,1)
    node.inputs["Roughness"].default_value = rough
    return mat


wood = material("Wood · waterlogged longitudinal grain",[(.025,.012,.007),(.071,.037,.019),
                (.24,.126,.055)],48,(8,9,.75),.0025,.54)
rock = material("Stone · blue-grey fractured limestone",[(.063,.079,.084),(.174,.214,.215),
                (.39,.45,.45)],23,(1.8,1.3,1),.0014)
soil = material("Substrate · wet granular aquasoil",[(.012,.011,.007),(.032,.024,.013),
                (.079,.059,.03)],340,bump=.0014)
carpet_base = material("Carpet · shaded undergrowth",[(.015,.040,.003),(.036,.103,.007),
                       (.109,.191,.021)],108,bump=.0007)
plant_colors = [( .028,.082,.007),(.053,.151,.012),(.087,.217,.022),
                (.14,.279,.032),(.194,.335,.043),(.073,.135,.022)]
plants = [simple(f"Aquatic foliage {i+1:02}", color) for i,color in enumerate(plant_colors)]


def old_ground(x,y):
    d=(y+.225)/.45
    opening=math.exp(-((x-(.065+.21*d)) / (.15-.055*d))**2)
    rise=.145*math.exp(-((x+.29)/.20)**2)+.10*math.exp(-((x-.37)/.14)**2)
    return .025+.066*d+rise*d**1.5+.024*d*(1-opening)+.008*math.sin(x*32+y*14)*math.sin(y*13+2.8)*(d+.12)


def ground(x,y):
    d=(y+.225)/.45
    lane=.13+.072*max(0,d)+.022*math.sin(9*y)
    left=.15*math.exp(-((x+.30)/.17)**2)
    right=.132*math.exp(-((x-.36)/.133)**2)
    cut=.036*math.exp(-((x-lane)/(.08+.032*(1-d)))**2)
    folds=.013*math.sin(16*x+8*y)+.011*math.sin(28*x-14*y)
    return max(.014,.019+.068*d+(left+right-cut)*max(0,d)**.86+folds*max(.06,d))


terrain = bpy.data.objects["Continuous editable substrate"]
for v in terrain.data.vertices:
    if v.co.z > .001:
        v.co.z=ground(v.co.x,v.co.y)
terrain.data.materials.clear()
terrain.data.materials.append(soil)

# Soften the noisy source boulders and squash the over-stretched cliff cross-sections.
for obj in [*groups[3].objects,*groups[4].objects]:
    x,y,z = obj.location
    tall = len(obj.data.vertices) > 35000
    obj.location.z=z+ground(x,y)-old_ground(x,y)-(.011 if tall else .006)
    if tall:
        obj.scale.z *= .81
        obj.rotation_euler.y += -.24 if x < 0 else .30
    obj.data.materials.clear()
    obj.data.materials.append(rock)
    smooth = obj.modifiers.new("Reduce scan speckle, preserve fractures","SMOOTH")
    smooth.factor = .62
    smooth.iterations = 6 if tall else 10
    reduce = obj.modifiers.new("Reduce dense archived scan","DECIMATE")
    reduce.ratio = .43

background = bpy.data.objects["Front and orbit review backing"]
background.location.y += .10
back_shader = background.active_material.node_tree.nodes["Principled BSDF"]
back_shader.inputs["Base Color"].default_value=(.32,.52,.62,1)
back_shader.inputs["Emission Color"].default_value=(.43,.68,.78,1)
back_shader.inputs["Emission Strength"].default_value=.69
bpy.data.objects["Broad overhead"].data.energy=29
bpy.data.objects["Restrained front fill"].data.energy=4
scene.world.node_tree.nodes["Background"].inputs[1].default_value=.22

for i, name in [(5,"05 Driftwood surface"),(6,"06 Attached moss crowns"),(7,"07 Foreground carpet"),
                (8,"08 Eleocharis-like grass"),(9,"09 Broadleaf and fern"),
                (10,"10 Rear stem thickets"),(11,"11 Attached rock moss")]:
    clear(groups[i],name)

paths = [
    ("Main trunk",[(.454,.78,.015,.013),(.450,.651,.033,.014),(.424,.576,.051,.011),
                   (.426,.481,.062,.010),(.405,.409,.077,.007),(.428,.308,.085,.003),(.425,.208,.087,.0012)]),
    ("Right sweep",[(.449,.655,.035,.012),(.483,.590,.042,.011),(.521,.549,.049,.0085),
                   (.548,.503,.072,.008),(.567,.392,.075,.006),(.591,.275,.081,.0038),(.612,.231,.083,.0012)]),
    ("Left ledge branch",[(.427,.565,.056,.009),(.392,.462,.056,.006),(.353,.418,.058,.004),
                          (.314,.397,.073,.0026),(.297,.359,.081,.0009)]),
    ("Lower right fork",[(.476,.609,.049,.007),(.483,.540,.019,.0055),(.478,.451,.003,.003),
                         (.489,.406,.007,.001)]),
    ("Center front branch",[(.424,.492,.055,.006),(.445,.435,.048,.004),(.466,.347,.056,.0024),(.502,.309,.062,.0008)]),
    ("Inner upper fork",[(.539,.519,.071,.005),(.535,.409,.103,.0035),(.513,.341,.11,.002),
                        (.533,.232,.13,.00085)]),
    ("West broken spur",[(.428,.563,.043,.005),(.394,.581,.008,.0037),(.367,.543,-.012,.001)]),
    ("Buried root",[(.455,.674,.036,.012),(.453,.736,.017,.011),(.401,.761,-.015,.006),
                    (.369,.815,-.05,.0015)]),
    ("Secondary root",[(.449,.691,.027,.009),(.491,.755,.009,.006),(.523,.790,-.032,.0015)]),
    ("Splinter below moss",[(.563,.402,.074,.003),(.599,.351,.078,.002),(.633,.291,.084,.00085)]),
]
branch_guides = bpy.data.collections.new("Driftwood editable centerlines")
groups[5].children.link(branch_guides)
branch_guides.hide_render=True
branch_guides.hide_viewport=True


def catmull(a,b,c,d,t):
    return .5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t)


def wood_sweep():
    vertices, faces = [], []
    for branch_index,(name, path) in enumerate(paths):
        points = [at(u,v,y) for u,v,y,r in path]
        if name == "Main trunk":
            points[0].z = ground(points[0].x,points[0].y)-.018
        curve = bpy.data.curves.new(name,"CURVE")
        curve.dimensions="3D"
        spline=curve.splines.new("BEZIER")
        spline.bezier_points.add(len(points)-1)
        obj=bpy.data.objects.new(name,curve)
        branch_guides.objects.link(obj)
        for bp,p,(_,_,_,r) in zip(spline.bezier_points,points,path):
            bp.co=p
            bp.radius=r
            bp.handle_left_type=bp.handle_right_type="AUTO"
        centers, widths=[],[]
        for i in range(len(points)-1):
            steps=max(5,int((points[i+1]-points[i]).length/.003))
            for j in range(steps):
                t=j/steps
                centers.append(catmull(points[max(0,i-1)], points[i], points[i+1],
                                       points[min(i+2,len(points)-1)],t))
                widths.append(path[i][3]*(1-t)+path[i+1][3]*t)
        centers.append(points[-1])
        widths.append(path[-1][3])
        start=len(vertices)
        ring=16
        for i,(p,r) in enumerate(zip(centers,widths)):
            tangent=(centers[min(i+1,len(centers)-1)]-centers[max(0,i-1)]).normalized()
            normal=tangent.cross(Vector((0,1,0))).normalized()
            side=tangent.cross(normal)
            for j in range(ring):
                a=j*tau/ring+i*.029
                ridge=1+.17*math.sin(3*a+branch_index)+.13*math.cos(5*a-i*.11)+.04*rng.uniform(-1,1)
                vertices.append(p+r*ridge*(normal*math.cos(a)+.73*side*math.sin(a)))
        for i in range(len(centers)-1):
            for j in range(ring):
                a=start+i*ring+j
                b=start+i*ring+(j+1)%ring
                faces.append((a,b,b+ring,a+ring))
        faces.extend([tuple(start+j for j in reversed(range(ring))),
                      tuple(start+(len(centers)-1)*ring+j for j in range(ring))])
    obj=make_mesh("Hero driftwood · fused tapered branches",vertices,faces,groups[5],(wood,))
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    view.objects.active=obj
    obj.data.remesh_voxel_size=.00085
    bpy.ops.object.voxel_remesh()
    smooth=obj.modifiers.new("Relax fused branch junctions","SMOOTH")
    smooth.factor=.66
    smooth.iterations=3
    bpy.ops.object.modifier_apply(modifier=smooth.name)
    for poly in obj.data.polygons:
        poly.use_smooth=True
    return obj


hero=wood_sweep()
library=bpy.data.collections.new("13 Botanical mesh library")
scene.collection.children.link(library)


class Sprig:
    def __init__(self):
        self.verts=[]
        self.faces=[]
        self.indices=[]

    def patch(self, points, faces, color):
        start=len(self.verts)
        self.verts.extend(points)
        self.faces.extend(tuple(start+i for i in face) for face in faces)
        self.indices.extend([color]*len(faces))

    def leaf(self, base, tip, width, color, roll=0):
        b,t=Vector(base),Vector(tip)
        d=t-b
        across=d.cross(Vector((0,0,1))).normalized()
        if not across.length:
            across=Vector((1,0,0))
        across=across*width
        spine=b+d*.48+Vector((0,0,width*(.2+roll)))
        self.patch([b,spine+across,spine,spine-across,t],[(0,1,2),(0,2,3),(1,4,2),(2,4,3)],color)

    def stem(self, points, width, color):
        for a,b in zip(points,points[1:]):
            a,b=Vector(a),Vector(b)
            side=(b-a).cross(Vector((0,1,0))).normalized()*width
            self.patch([a-side,a+side,b+side*.65,b-side*.65],[(0,1,2,3)],color)

    def object(self,name):
        obj=make_mesh(name,self.verts,self.faces,library,plants,self.indices)
        obj.location=(0,0,-1.3)
        return obj


def moss_form(i):
    form=Sprig()
    for k in range(11):
        a=rng.uniform(0,tau)
        d=rng.uniform(.0005,.007)
        base=Vector((math.cos(a)*d,math.sin(a)*d,0))
        spread=Vector((math.cos(a),math.sin(a),0))
        h=rng.uniform(.006,.019)*(1-.32*d/.007)
        stem=[base+spread*(.007*t*t)+Vector((0,0,h*t)) for t in (0,.25,.5,.75,1)]
        form.stem(stem,.00023,0)
        for level,p in enumerate(stem[1:]):
            for direction in (-1,1):
                side=Vector((math.cos(a+direction*.9),math.sin(a+direction*.9),.48))
                form.leaf(p,p+side*rng.uniform(.0028,.0064)*(1-level*.16),.00065,
                          rng.choices((0,1,2,3,4),(1,3,5,4,1))[0],.25)
    return form.object(f"Aquatic moss tuft {i+1}")


moss_types=[moss_form(i) for i in range(3)]


def plant_form(kind, variant):
    form=Sprig()
    if kind=="Carpet":
        for i in range(9):
            a=i*2.399+variant
            r=rng.uniform(.002,.011)
            b=Vector((r*math.cos(a),r*math.sin(a),rng.uniform(.001,.005)))
            form.leaf(b,b+Vector((.008*math.cos(a),.008*math.sin(a),rng.uniform(.002,.007))),
                      rng.uniform(.002,.0031),rng.choice((1,2,3,4)),.43)
    if kind=="Grass":
        for i in range(12):
            a=rng.uniform(0,tau)
            h=rng.uniform(.028,.095)
            d=Vector((math.cos(a),math.sin(a),0))
            pts=[d*(.005+.026*t*t)+Vector((0,0,t*h)) for t in (0,.26,.56,.82,1)]
            form.stem(pts,.0006,rng.choice((0,1,2,3,5)))
    if kind in ("Broadleaf","Fern","Stem"):
        for i in range(6):
            a=i*2.399+variant
            d=Vector((math.cos(a),math.sin(a),0))
            if kind=="Broadleaf":
                b=d*.007+Vector((0,0,rng.uniform(.010,.043)))
                tip=b+d*rng.uniform(.024,.043)+Vector((0,0,.025))
                form.stem([Vector(),b],.0009,0)
                form.leaf(b,tip,.008,rng.choice((1,2,3,4)),.4)
            else:
                h=rng.uniform(.065,.14)
                p=[d*(.013*t+.032*t*t)+Vector((0,0,h*t)) for t in (0,.2,.4,.6,.8,1)]
                form.stem(p,.00065,0)
                for level,b in enumerate(p[1:]):
                    for side in (-1,1):
                        spread=Vector((math.cos(a+side*.85),math.sin(a+side*.85),.48))
                        length=(.026 if kind=="Fern" else .019)*(1-.12*level)
                        form.leaf(b,b+spread*length,.0035 if kind=="Fern" else .0045,
                                  rng.choice((1,2,3,5)),.23)
    return form.object(f"{kind} mesh {variant+1}")


variants={kind:[plant_form(kind,i) for i in range(2)] for kind in ("Carpet","Grass","Broadleaf","Fern","Stem")}


def scatter(name, group, samples, sources):
    """Editable authored point mask, with stable typed prototype and transforms."""
    buckets=[[] for _ in sources]
    for i,point,scale,euler in samples:
        buckets[i%len(sources)].append((point,scale,euler))
    for i,(source,bucket) in enumerate(zip(sources,buckets)):
        if not bucket:
            continue
        obj=make_mesh(f"{name} · {i+1}",[p for p,_,_ in bucket],[],group)
        scale=obj.data.attributes.new("growth_scale","FLOAT_VECTOR","POINT")
        rot=obj.data.attributes.new("growth_rotation","FLOAT_VECTOR","POINT")
        for j,(_,s,r) in enumerate(bucket):
            scale.data[j].vector=s
            rot.data[j].vector=r
        nodes=bpy.data.node_groups.new(obj.name,"GeometryNodeTree")
        nodes.interface.new_socket(name="Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
        nodes.interface.new_socket(name="Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
        inp=nodes.nodes.new("NodeGroupInput")
        out=nodes.nodes.new("NodeGroupOutput")
        info=nodes.nodes.new("GeometryNodeObjectInfo")
        info.inputs["Object"].default_value=source
        info.inputs["As Instance"].default_value=True
        instance=nodes.nodes.new("GeometryNodeInstanceOnPoints")
        nodes.links.new(inp.outputs["Geometry"],instance.inputs["Points"])
        nodes.links.new(info.outputs["Geometry"],instance.inputs["Instance"])
        for attr,socket in [("growth_scale","Scale"),("growth_rotation","Rotation")]:
            node=nodes.nodes.new("GeometryNodeInputNamedAttribute")
            node.data_type="FLOAT_VECTOR"
            node.inputs["Name"].default_value=attr
            nodes.links.new(node.outputs["Attribute"],instance.inputs[socket])
        nodes.links.new(instance.outputs["Instances"],out.inputs["Geometry"])
        mod=obj.modifiers.new("Editable instance distribution","NODES")
        mod.node_group=nodes


def sample(point, size, euler=None):
    return rng.randrange(3),point,(size,size,size),euler or (0,0,rng.random()*tau)


# The crown landmarks map to the published photograph, including the low right pad.
crown_specs=[
    (.324,.354,.080,.043,.028,.012),(.422,.197,.089,.036,.034,.014),
    (.421,.314,.067,.057,.032,.011),(.486,.407,.013,.043,.027,.014),
    (.530,.184,.128,.034,.031,.013),(.594,.235,.093,.069,.041,.018),
    (.654,.273,.097,.037,.033,.014),
]
for i,(u,v,y,rx,ry,h) in enumerate(crown_specs):
    center=at(u,v,y)
    samples=[]
    for j in range(95):
        a=rng.uniform(0,tau)
        radius=math.sqrt(rng.random())
        edge=1+.12*math.sin(3*a+i)+.09*math.cos(5*a)
        x,y_offset=math.cos(a)*radius*rx*edge,math.sin(a)*radius*ry*edge
        z=h*math.sqrt(max(0,1-radius*radius))-.008+.004*math.sin(a*3+radius*8)
        tilt=radius*.71
        samples.append(sample(center+Vector((x,y_offset,z)),rng.uniform(.64,1.27),
                              (tilt*math.sin(a),-tilt*math.cos(a),rng.random()*tau)))
    scatter(f"Crown {i+1:02}",groups[6],samples,moss_types)

view.update()
deps=bpy.context.evaluated_depsgraph_get()
stones=[o.evaluated_get(deps) for o in [*groups[3].objects,*groups[4].objects]]


def stone_surface(x,y):
    nearest=None
    for obj in stones:
        inv=obj.matrix_world.inverted()
        hit,p,n,_=obj.ray_cast(inv@Vector((x,y,.6)), inv.to_3x3()@Vector((0,0,-1)))
        if hit:
            world=obj.matrix_world@p
            if nearest is None or world.z>nearest[0].z:
                normal=(inv.to_3x3().transposed()@n).normalized()
                nearest=world,normal
    return nearest


for i,(x,y,rx,ry) in enumerate([(-.34,.12,.065,.037),(-.273,.112,.060,.038),
         (-.323,-.065,.070,.040),(-.213,-.005,.047,.034),(.326,.081,.056,.042),
         (.357,-.036,.045,.033),(-.13,-.11,.062,.06),(.381,.135,.052,.045)]):
    samples=[]
    for _ in range(67):
        a=rng.uniform(0,tau)
        r=math.sqrt(rng.random())
        surface=stone_surface(x+math.cos(a)*r*rx,y+math.sin(a)*r*ry)
        if surface and surface[1].z>.30:
            p,n=surface
            samples.append(sample(p-n*.001,rng.uniform(.72,1.33),
                                  Vector((0,0,1)).rotation_difference(n).to_euler()))
    scatter(f"Rock growth mask {i+1:02}",groups[11],samples,moss_types)


def carpet_limit(x):
    return .037+.16*math.exp(-((x-.155)/.16)**2)+.020*math.sin(x*28)


vertices=[]
faces=[]
for j in range(49):
    y=-.220+j*.0089
    for i in range(91):
        x=-.446+i*.0099
        vertices.append((x,y,ground(x,y)+.0023+.0015*math.sin(x*180+y*90)))
        if i and j and y<carpet_limit(x):
            k=len(vertices)-1
            faces.append((k-92,k-91,k,k-1))
mesh_carpet=make_mesh("Low continuous carpet underlayer",vertices,faces,groups[7],(carpet_base,))
for poly in mesh_carpet.data.polygons:
    poly.use_smooth=True
carpet_samples=[]
for j in range(38):
    for i in range(76):
        x=-.437+i*.01165+rng.uniform(-.004,.004)
        y=-.214+j*.011+rng.uniform(-.004,.004)
        if y<carpet_limit(x):
            if (i+j)%3 == 0:
                surface=stone_surface(x,y)
                if surface and surface[0].z>ground(x,y)+.012:
                    continue
            carpet_samples.append(sample((x,y,ground(x,y)+.002),rng.uniform(.61,1.26)))
scatter("Carpet density mask",groups[7],carpet_samples,variants["Carpet"])


def planting(name, group, kind, regions):
    for i,(x,y,rx,ry,count,height) in enumerate(regions):
        samples=[]
        for _ in range(count):
            a=rng.random()*tau
            r=math.sqrt(rng.random())
            px=max(-.421,min(.421,x+math.cos(a)*r*rx))
            py=max(-.202,min(.202,y+math.sin(a)*r*ry))
            z=ground(px,py)
            hit=stone_surface(px,py)
            if hit and hit[0].z>z+.017:
                continue
            samples.append(sample((px,py,z-.003),height*rng.uniform(.66,1.18)))
        scatter(f"{name} {i+1:02}",group,samples,variants[kind])


planting("Fine grasses",groups[8],"Grass",[
    (-.40,-.158,.048,.043,47,.65),(-.276,-.116,.050,.045,43,.76),
    (-.09,.085,.055,.069,67,1.04),(.080,.109,.094,.048,84,1.30),
    (.13,.163,.052,.038,55,1.33),(.289,-.139,.058,.048,48,.65),
    (-.378,.174,.059,.033,60,1.10),(.389,.111,.063,.071,68,1.20)])
planting("Low broadleaf groups",groups[9],"Broadleaf",[
    (-.398,-.083,.049,.038,24,1.0),(-.299,-.161,.043,.040,22,.95),
    (-.107,-.180,.041,.033,19,.52),(.282,-.159,.050,.031,27,.80),
    (.394,-.126,.034,.039,18,.73)])
planting("Midground narrow fern",groups[9],"Fern",[
    (-.370,-.038,.052,.063,21,.86),(-.146,.045,.044,.059,22,.74),
    (.385,.043,.059,.068,25,.92)])
planting("Rear stem mass",groups[10],"Stem",[
    (-.409,.158,.057,.045,43,1.43),(-.226,.169,.065,.038,33,1.20),
    (.312,.180,.063,.036,45,1.68),(.400,.134,.047,.065,42,1.78)])

for name,position,point,lens in [
    ("Moss macro",(.188,-.040,.412),(.105,.092,.35),72),
    ("Driftwood study",(.11,-1.18,.293),(-.007,.054,.234),56),
]:
    data=bpy.data.cameras.new(name)
    data.lens=lens
    data.clip_start=.001
    cam=bpy.data.objects.new(name,data)
    groups[1].objects.link(cam)
    cam.location=position
    aim(cam,point)

scene.camera=front
scene["environment_milestone"]="B"
scene["wood_vertices"]=len(hero.data.vertices)
scene["wood_polygons"]=len(hero.data.polygons)
scene["botanical_prototypes"]=len(library.objects)
scene["plant_instance_points"]=sum(len(obj.data.vertices) for i in range(6,12) for obj in groups[i].objects if obj.modifiers and obj.modifiers[0].type=="NODES")
scene.render.filepath="//../review/02-front-color.png"
# Save in place and let Blender keep its standard recovery file.
bpy.context.preferences.filepaths.save_version=1
bpy.ops.wm.save_as_mainfile(filepath=str(MASTER))
print("Production geometry:",[(k,scene[k]) for k in ("wood_vertices","wood_polygons","botanical_prototypes","plant_instance_points")])
