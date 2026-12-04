"""Historical B.1 construction record. This script no longer writes the master."""
raise SystemExit("Retired B.1 builder. Open the master and use render_environment.py.")
import math
import random
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils import Euler

ROOT = Path(__file__).resolve().parents[1]
REVIEW = ROOT / "review"
DONOR = ROOT.parent / "local-archive/assets/blender/aquascape-imported.blend"
RNG = random.Random(2012)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.render.engine = "CYCLES"
scene.cycles.samples = 12
scene.cycles.use_denoising = True
scene.world = bpy.data.worlds.new("Review world")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (.77, .87, 1, 1)
scene.world.node_tree.nodes["Background"].inputs[1].default_value = .35
scene.view_settings.view_transform = "AgX"
scene.render.image_settings.file_format = "PNG"


def collection(name):
    group = bpy.data.collections.new(name)
    scene.collection.children.link(group)
    return group


def material(name, color):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = .82
    return mat


def mesh(name, verts, faces, group, mat):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    group.objects.link(obj)
    if mat:
        data.materials.append(mat)
    return obj


def aim(obj, point):
    obj.rotation_euler = (Vector(point) - obj.location).to_track_quat("-Z", "Y").to_euler()


rig = collection("01 Review cameras and lighting")
terrain = collection("02 Substrate and tank envelope")
left = collection("03 Left stone bank")
right = collection("04 Right stone bank and valley stones")
tree = collection("05 Editable driftwood")
crowns = collection("06 Temporary crown volumes")
carpet = collection("07 Temporary carpet")
grasses = collection("08 Temporary fine grass")
leaves = collection("09 Temporary broadleaf")
rear = collection("10 Temporary rear vegetation")
moss = collection("11 Temporary rock moss")
guides = collection("12 Swim clearances")


def camera(name, pos, point, lens=52, ortho=None):
    data = bpy.data.cameras.new(name)
    obj = bpy.data.objects.new(name, data)
    rig.objects.link(obj)
    obj.location = pos
    aim(obj, point)
    data.lens = lens
    data.clip_start = .01
    if ortho:
        data.type = "ORTHO"
        data.ortho_scale = ortho
    return obj


target = (0, 0, .222)
front = camera("Reference front", (0, -1.50, .242), target, lens=50)
obliques = [
    camera(f"Orbit {angle:+d}", (1.50 * math.sin(math.radians(angle)),
           -1.50 * math.cos(math.radians(angle)), .242), target, lens=50)
    for angle in (-15, 15)
]
top = camera("Top", (0, 0, 1.5), (0, 0, 0), ortho=1.04)
top.rotation_euler = (0, 0, 0)
side = camera("Side elevation", (1.5, 0, .24), (0, 0, .24), ortho=.59)


def area(name, pos, point, power, size, size_y):
    data = bpy.data.lights.new(name, "AREA")
    data.energy = power
    data.shape = "RECTANGLE"
    data.size = size
    data.size_y = size_y
    lamp = bpy.data.objects.new(name, data)
    rig.objects.link(lamp)
    lamp.location = pos
    aim(lamp, point)


area("Broad overhead", (-.14, -.04, .76), (0, 0, .08), 32, .88, .33)
area("Restrained front fill", (.36, -.72, .48), target, 6, .65, .40)

soil = material("MAT_Wet_Aquasoil", (.057, .041, .023))
greens = [material(f"MAT_Plant_Proxy_{i}", color) for i, color in enumerate((
    (.041, .17, .009), (.075, .26, .013), (.13, .32, .022),
    (.012, .050, .006), (.024, .093, .011), (.12, .21, .044)))]
wood = material("MAT_Wet_Driftwood", (.065, .030, .013))
stone = material("MAT_Fractured_Gray_Stone", (.28, .31, .315))
stone_shader = stone.node_tree.nodes["Principled BSDF"]
noise = stone.node_tree.nodes.new("ShaderNodeTexNoise")
noise.inputs["Scale"].default_value = 23
ramp = stone.node_tree.nodes.new("ShaderNodeValToRGB")
ramp.color_ramp.elements[0].position = .19
ramp.color_ramp.elements[0].color = (.045, .054, .061, 1)
ramp.color_ramp.elements[1].position = .79
ramp.color_ramp.elements[1].color = (.26, .30, .32, 1)
stone.node_tree.links.new(noise.outputs["Fac"], ramp.inputs[0])
stone.node_tree.links.new(ramp.outputs[0], stone_shader.inputs["Base Color"])


def ground(x, y):
    depth = (y + .225) / .45
    valley_x = .065 + .21 * depth
    opening = math.exp(-((x - valley_x) / (.15 - .055 * depth)) ** 2)
    left_rise = .145 * math.exp(-((x + .29) / .20) ** 2)
    right_rise = .10 * math.exp(-((x - .37) / .14) ** 2)
    return (.025 + .066 * depth + (left_rise + right_rise) * depth ** 1.5
            + .024 * depth * (1 - opening)
            + .008 * math.sin(x * 32 + y * 14) * math.sin(y * 13 + 2.8) * (depth + .12))


nx, ny = 65, 41
verts = []
for j in range(ny):
    for i in range(nx):
        x, y = -.45 + .90 * i / (nx - 1), -.225 + .45 * j / (ny - 1)
        verts.append((x, y, ground(x, y)))
faces = [(j * nx + i, j * nx + i + 1, (j + 1) * nx + i + 1, (j + 1) * nx + i)
         for j in range(ny - 1) for i in range(nx - 1)]
perimeter = (list(range(nx)) + [j * nx + nx - 1 for j in range(1, ny)]
             + [(ny - 1) * nx + i for i in range(nx - 2, -1, -1)]
             + [j * nx for j in range(ny - 2, 0, -1)])
base = len(verts)
verts.extend((verts[i][0], verts[i][1], 0) for i in perimeter)
for a, top_a in enumerate(perimeter):
    b = (a + 1) % len(perimeter)
    faces.append((top_a, base + a, base + b, perimeter[b]))
faces.append(tuple(reversed(range(base, base + len(perimeter)))))
land = mesh("Continuous editable substrate", verts, faces, terrain, soil)
for poly in land.data.polygons[:(nx - 1) * (ny - 1)]:
    poly.use_smooth = True


def wire_box(name, bounds, group):
    x, y, z, w, d, h = bounds
    data = bpy.data.meshes.new(name)
    data.from_pydata([(x + i*w, y + j*d, z + k*h) for k in (0, 1)
                      for j in (0, 1) for i in (0, 1)],
                     [(i, i ^ flip) for flip in (1, 2, 4) for i in range(8)
                      if i < (i ^ flip)], [])
    obj = bpy.data.objects.new(name, data)
    group.objects.link(obj)
    obj.display_type = "WIRE"
    obj.hide_render = True


wire_box("Tank 0.90 x 0.45 x 0.45 m", (-.45, -.225, 0, .90, .45, .45), terrain)
wire_box("Midwater school clearance", (-.33, -.18, .16, .63, .14, .095), guides)
wire_box("Valley clearance", (.155, -.04, .17, .10, .20, .09), guides)

# Append only selected mesh data from the archived Blender scene.
donor_names = ["Left layered formation", "Scanned stone 02", "Scanned stone 04",
               "Scanned stone 06", "Scanned stone 08", "Scanned stone 10"]
with bpy.data.libraries.load(str(DONOR), link=False) as (available, loaded):
    loaded.objects = donor_names
sources = loaded.objects
normalized = []
for obj in sources:
    coords = [obj.matrix_world.to_3x3() @ vertex.co for vertex in obj.data.vertices]
    lo = [min(v[a] for v in coords) for a in range(3)]
    hi = [max(v[a] for v in coords) for a in range(3)]
    normalized.append(([( (v[0] - (lo[0] + hi[0]) / 2) / (hi[0] - lo[0]),
                          (v[1] - (lo[1] + hi[1]) / 2) / (hi[1] - lo[1]),
                          (v[2] - lo[2]) / (hi[2] - lo[2])) for v in coords],
                       [tuple(p.vertices) for p in obj.data.polygons]))


def rock(name, index, x, y, size, rotation, group, sink=.025):
    points, polygons = normalized[index]
    transform = Euler(rotation).to_matrix()
    offsets = [transform @ Vector(tuple(coordinate * scale for coordinate, scale in zip(point,size)))
               for point in points]
    x = min(.444-max(p.x for p in offsets), max(-.444-min(p.x for p in offsets), x))
    y = min(.219-max(p.y for p in offsets), max(-.219-min(p.y for p in offsets), y))
    contact = sorted(ground(x+p.x,y+p.y)-p.z for p in offsets)
    obj = mesh(name, points, polygons, group, stone)
    obj.location = (x, y, max(0,contact[int(.94*len(contact))]-sink*.35))
    obj.scale = size
    obj.rotation_euler = rotation
    for poly in obj.data.polygons:
        poly.use_smooth = True


for i, (x, y, dims, angle, donor) in enumerate([
    (-.39,.12,(.18,.15,.135),-.3,0), (-.27,.13,(.22,.13,.198),.2,0),
    (-.37,.015,(.14,.135,.16),.5,4), (-.225,.015,(.155,.13,.17),-.48,3),
    (-.31,-.092,(.17,.145,.145),.31,2), (-.16,-.015,(.12,.09,.11),.19,1),
    (-.415,-.071,(.09,.12,.086),.5,1), (-.148,.09,(.12,.10,.08),.5,2),
]):
    rock(f"Left outcrop {i+1:02}", donor, x, y, dims, (.06, -.15, angle), left)
for i, (x, y, dims, angle, donor) in enumerate([
    (.335,.125,(.16,.135,.17),-.15,2), (.297,.045,(.15,.12,.23),.53,0),
    (.363,-.059,(.115,.10,.178),-.32,3), (.262,-.013,(.085,.095,.105),.4,5),
    (.409,.005,(.09,.10,.091),.3,1), (.113,.037,(.135,.095,.092),.4,4),
    (.007,-.128,(.102,.076,.065),-.22,1), (-.071,-.142,(.064,.065,.044),.47,5),
    (.083,-.166,(.077,.059,.044),.6,2), (-.333,-.18,(.061,.042,.037),.1,3),
]):
    rock(f"Right or valley stone {i+1:02}", donor, x, y, dims, (.08, .11, angle), right,
         sink=.016)


def branch(name, path):
    data = bpy.data.curves.new(name, "CURVE")
    data.dimensions = "3D"
    data.resolution_u = 10
    data.bevel_depth = .02
    data.bevel_resolution = 4
    data.use_fill_caps = True
    spline = data.splines.new("BEZIER")
    spline.bezier_points.add(len(path) - 1)
    for point, (x, y, z, radius) in zip(spline.bezier_points, path):
        point.co = (x, y, z)
        point.radius = radius / .02
        point.handle_left_type = point.handle_right_type = "AUTO"
    obj = bpy.data.objects.new(name, data)
    tree.objects.link(obj)
    data.materials.append(wood)


branch("Main trunk", [(-.017,.02,.060,.026),(-.029,.025,.173,.024),
       (-.060,.043,.225,.022),(-.071,.046,.276,.016),(-.045,.06,.324,.008),
       (-.068,.064,.369,.0014)])
branch("Sweeping right arm", [(-.036,.025,.172,.022),(.028,.018,.213,.019),
       (.081,.031,.238,.015),(.121,.048,.282,.010),(.149,.061,.356,.005),
       (.194,.066,.38,.001)])
branch("Left arm", [(-.055,.043,.218,.016),(-.105,.050,.254,.012),
       (-.143,.053,.283,.008),(-.184,.060,.300,.004),(-.201,.065,.321,.001)])
branch("Low forward fork", [(.041,.024,.215,.014),(.050,-.022,.249,.009),
       (.048,-.034,.285,.005),(.083,-.033,.309,.001)])
branch("High inner fork", [(-.065,.048,.259,.009),(-.009,.078,.297,.009),
       (.031,.091,.334,.005),(.041,.111,.381,.001)])
branch("Outer twig", [(.122,.048,.288,.007),(.161,.061,.329,.004),
       (.222,.067,.348,.001)])
branch("Root left", [(-.021,.02,.167,.019),(-.089,-.011,.133,.013),
       (-.127,-.046,.102,.008),(-.17,-.065,.083,.002)])
branch("Root front", [(-.021,.018,.152,.017),(.016,-.038,.106,.011),
       (.028,-.085,.071,.003)])

# Shared low-resolution shapes keep every plant zone editable as a proxy.
def make_blob_variants():
    variants = []
    for variation in range(8):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2)
        temp = bpy.context.object
        data = temp.data.copy()
        bpy.data.objects.remove(temp, do_unlink=True)
        for vert in data.vertices:
            vert.co *= RNG.uniform(.83, 1.14)
        for poly in data.polygons:
            poly.use_smooth = True
        data.materials.append(greens[variation % len(greens)])
        variants.append(data)
    return variants


blobs = make_blob_variants()


def blob(label, group, center, size, variant, rotation=0):
    obj = bpy.data.objects.new(label, blobs[variant % len(blobs)])
    group.objects.link(obj)
    obj.location = center
    obj.scale = size
    obj.rotation_euler.z = rotation


for number, (x,y,z,rx,ry,rz) in enumerate([
    (-.164,.061,.310,.065,.043,.021),
    (-.087,.071,.367,.047,.039,.020),
    (-.017,.064,.326,.065,.041,.018),
    (.048,-.022,.294,.050,.036,.023),
    (.041,.114,.392,.041,.040,.021),
    (.17,.057,.378,.073,.052,.025),
    (.229,.074,.359,.034,.035,.021),
]):
    for i in range(17):
        angle = RNG.random() * math.tau
        radius = math.sqrt(RNG.random()) * .77
        a, b = math.cos(angle) * radius, math.sin(angle) * radius
        blob(f"Crown {number+1:02} lobe", crowns, (x+a*rx, y+b*ry, z+.01*(1-radius)),
             (rx*RNG.uniform(.22,.44),ry*.40,rz*RNG.uniform(.55,1)), (i%3)+3, angle)

# Carpet surface follows the terrain mesh and fades out into planted banks.
cv, cf = [], []
for j in range(39):
    y = -.222 + j * .0105
    for i in range(97):
        x = -.447 + i * .0093
        cv.append((x, y, ground(x,y)+.003+RNG.uniform(.001,.004)))
for j in range(38):
    y = -.222+j*.0105
    for i in range(96):
        x = -.447+i*.0093
        edge = .073 + .145*math.exp(-((x-.19)/.19)**2) + .022*math.sin(33*x)
        if y < edge:
            a = j*97+i
            cf.append((a,a+1,a+98,a+97))
mat_carpet = mesh("Connected carpet mass",cv,cf,carpet,greens[1])
for mat in greens[:3]:
    mat_carpet.data.materials.append(mat)
for poly in mat_carpet.data.polygons:
    poly.material_index = RNG.choices((0,1,2,3), (6,2,4,1))[0]
for _ in range(290):
    x,y = RNG.uniform(-.443,.443),RNG.uniform(-.219,.17)
    if y < -.044 + .22*math.exp(-((x-.19)/.194)**2):
        s = RNG.uniform(.007,.017)
        blob("Carpet texture proxy",carpet,(x,y,ground(x,y)+.004),(s,s*.55,.005),
             RNG.choice((0,1,2)),RNG.random()*math.tau)


def grass_patch(name, group, x, y, spread, height, count, mat):
    v, f = [], []
    for _ in range(count):
        a = x + RNG.uniform(-spread, spread)
        b = y + RNG.uniform(-spread, spread)
        if not (-.445 < a < .445 and -.219 < b < .215):
            continue
        c = ground(a,b)-.002
        h = RNG.uniform(.33,1)*height
        dx,dy = math.cos(h*550),math.sin(h*550)
        n=len(v)
        v.extend([(a-dx*.0014,b-dy*.0014,c),(a+dx*.0014,b+dy*.0014,c),
                  (a+dx*.0016,b+dy*.002,c+h*.53),(a+dx*.012,b+dy*.007,c+h),
                  (a-dx*.0008,b,c+h*.51)])
        f.extend([(n,n+1,n+2,n+4),(n+4,n+2,n+3)])
    mesh(name,v,f,group,mat)


for x,y,s,h in [(-.405,-.177,.038,.074),(-.244,-.145,.052,.060),
                 (-.10,.10,.039,.14),(.084,.10,.043,.15),(.137,.133,.035,.159),
                 (.398,.085,.043,.112),(-.36,.157,.052,.12),(.319,-.13,.027,.059)]:
    grass_patch("Fine grass proxy",grasses,x,y,s,h,95,greens[4])
for x,y,s,h in [(-.43,.17,.045,.147),(-.34,.182,.047,.118),
                 (.304,.178,.033,.146),(.39,.141,.04,.177),(.425,.20,.045,.143)]:
    grass_patch("Rear pale stems proxy",rear,x,y,s,h,90,greens[5])
for x,y,h in [(-.395,-.107,.11),(-.298,-.163,.095),(-.052,-.188,.044),
              (.306,-.164,.09),(.404,-.147,.069)]:
    z=ground(x,y)
    for i in range(19):
        t=i*2.399
        r=.043*(1-i/25)
        leaf_z=z+h*(.19+.78*i/19)
        leaf_x = max(-.42,min(.42,x+r*math.cos(t)))
        leaf_y = max(-.197,min(.197,y+r*math.sin(t)))
        blob("Broadleaf cluster proxy",leaves,(leaf_x,leaf_y,leaf_z),
             (.026,.010,.005),i%3,t)
bpy.context.view_layer.update()


def rock_height(x, y):
    touches = []
    for obj in [*left.objects, *right.objects]:
        inverse = obj.matrix_world.inverted()
        start = inverse @ Vector((x,y,.6))
        direction = inverse.to_3x3() @ Vector((0,0,-1))
        hit, location, _, _ = obj.ray_cast(start, direction)
        if hit:
            touches.append((obj.matrix_world @ location).z)
    return max(touches, default=None)


for x,y,z,rx,ry in [(-.35,.105,.305,.078,.034),(-.232,.105,.327,.055,.040),
                     (-.285,-.091,.167,.077,.045),(-.218,-.003,.233,.060,.034),
                     (.295,.072,.325,.043,.041),(.359,-.05,.236,.043,.037),
                     (-.119,-.112,.105,.054,.035),(-.108,-.056,.087,.069,.054)]:
    for _ in range(18):
        a,b=RNG.uniform(-1,1),RNG.uniform(-1,1)
        if a*a+b*b<=1:
            px, py = x+a*rx, y+b*ry
            surface = rock_height(px,py)
            if surface is not None and abs(surface-z)<.075:
                blob("Rock ledge moss proxy",moss,(px,py,surface+.002),
                     (.018,.016,.010),RNG.choice((0,3,4)))

for obj in sources:
    bpy.data.objects.remove(obj, do_unlink=True)
# A bright backing is visible through clear negative space with no water shader.
back = material("MAT_Review_Pale_Backdrop", (.65,.77,.83))
shader = back.node_tree.nodes.get("Principled BSDF")
shader.inputs["Emission Color"].default_value=(.57,.72,.81,1)
shader.inputs["Emission Strength"].default_value=.55
panel = mesh("Front and orbit review backing", [(-1.6,.37,-.35),(1.6,.37,-.35),
             (1.6,.37,1.1),(-1.6,.37,1.1)], [(0,1,2,3)],rig,back)
panel.visible_shadow = False

scene.camera = front
scene.render.resolution_x = 1600
scene.render.resolution_y = 750
scene.render.resolution_percentage = 100
scene.render.filepath = "//../review/02-front-color.png"
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/"authoring/aquarium-composition.blend"))


def render(name, view, width, height):
    scene.camera=view
    scene.render.resolution_x=width
    scene.render.resolution_y=height
    scene.render.filepath=str(REVIEW/name)
    bpy.ops.render.render(write_still=True)


scene.view_layers[0].material_override=material("MAT_Clay",(.48,.47,.44))
render("01-front-clay.png",front,1600,750)
scene.view_layers[0].material_override=None
render("02-front-color.png",front,1600,750)
render("03-left-oblique.png",obliques[0],1400,740)
render("04-right-oblique.png",obliques[1],1400,740)
panel.hide_render=True
render("05-top-layout.png",top,1280,720)
render("06-side-elevation.png",side,1050,930)
