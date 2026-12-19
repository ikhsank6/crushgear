"""Build the editable Blender scenes and browser GLB assets.

Run from the repository root with:
    blender -b --python blender/build_assets.py
Append ``-- lincah arena`` to rebuild only the named assets.
"""
from math import cos, pi, sin
import sys
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent
def linear(channel):
    return channel / 12.92 if channel <= 0.04045 else ((channel + 0.055) / 1.055) ** 2.4


def material(name, hex_color, metal=0.0, roughness=0.42):
    rgb = tuple(linear(int(hex_color[i:i + 2], 16) / 255) for i in (1, 3, 5))
    value = bpy.data.materials.new(name)
    value.diffuse_color = (*rgb, 1)
    value.use_nodes = True
    shader = value.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*rgb, 1)
    shader.inputs["Metallic"].default_value = metal
    shader.inputs["Roughness"].default_value = roughness
    return value


def finish(obj, name, surface, bevel=0):
    obj.name = name
    obj.data.materials.append(surface)
    if bevel:
        modifier = obj.modifiers.new("Rounded edges", "BEVEL")
        modifier.width = bevel
        modifier.segments = 2
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=modifier.name)
        normals = obj.modifiers.new("Weighted normals", "WEIGHTED_NORMAL")
        bpy.ops.object.modifier_apply(modifier=normals.name)
    return obj


def box(name, position, size, surface, bevel=0.035):
    bpy.ops.mesh.primitive_cube_add(size=1, location=position)
    obj = bpy.context.object
    obj.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(obj, name, surface, bevel)


def cylinder(name, position, radius, depth, surface, axle=False, vertices=24, bevel=0.02):
    rotation = (0, pi / 2, 0) if axle else (0, 0, 0)
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=vertices, radius=radius, depth=depth, location=position, rotation=rotation
    )
    return finish(bpy.context.object, name, surface, bevel)


def plate(name, points, bottom, top, surface, bevel=0.025):
    signed_area = sum(x * v - u * y for (x, y), (u, v) in zip(points, points[1:] + points[:1]))
    if signed_area < 0:
        points = list(reversed(points))
    count = len(points)
    vertices = [(x, y, z) for z in (bottom, top) for x, y in points]
    faces = [tuple(reversed(range(count))), tuple(range(count, count * 2))]
    faces += [(i, (i + 1) % count, (i + 1) % count + count, i + count) for i in range(count)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    return finish(obj, name, surface, bevel)


# Ring lonjong; angkanya harus sama dengan RING di src/config.js.
HALF_STRAIGHT = 4.5
RING_RADIUS = 6.8


def oval(radius, steps=40):
    """Outline of a stadium shape: two half circles joined by straight sides, counter-clockwise."""
    points = []
    for end, start in ((1, -pi / 2), (-1, pi / 2)):
        for i in range(steps + 1):
            angle = start + i * pi / steps
            points.append((end * HALF_STRAIGHT + radius * cos(angle), radius * sin(angle)))
    return points


def band(name, inner, outer, bottom, top, surface):
    """Closed oval strip between two radii: walls, rails and lane lines."""
    a, b = oval(inner), oval(outer)
    count = len(a)
    vertices = [(x, y, z) for points, z in ((a, bottom), (b, bottom), (b, top), (a, top)) for x, y in points]
    faces = [
        (layer * count + i, layer * count + (i + 1) % count,
         (layer + 1) % 4 * count + (i + 1) % count, (layer + 1) % 4 * count + i)
        for layer in range(4) for i in range(count)
    ]
    return mesh_object(name, vertices, faces, surface)


def glow(name, hex_color, strength):
    surface = material(name, hex_color, 0.1, 0.35)
    shader = surface.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Emission Color"].default_value = shader.inputs["Base Color"].default_value
    shader.inputs["Emission Strength"].default_value = strength
    return surface


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def export(name):
    source = ROOT / "blender" / f"{name}.blend"
    target = ROOT / "public" / "models" / f"{name}.glb"
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.object.select_all(action="DESELECT")
    bpy.ops.wm.save_as_mainfile(filepath=str(source), compress=True)
    # Rotasi diterapkan dulu: saat digabung, rotasi objek pertama tidak boleh ikut memiringkan seluruh grup.
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH":
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    groups = {}
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH" and not obj.name.startswith("spin_"):
            groups.setdefault(obj.data.materials[0].name, []).append(obj)
    for objects in groups.values():
        bpy.ops.object.select_all(action="DESELECT")
        for obj in objects:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = objects[0]
        if len(objects) > 1:
            bpy.ops.object.join()
    bpy.ops.export_scene.gltf(filepath=str(target), export_format="GLB")


def mesh_object(name, vertices, faces, surface, bevel=0):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    return finish(obj, name, surface, bevel)


def fin(name, profile, x, thickness, surface, lean=0.0, bevel=0.012, base=None):
    """Upright blade: ``profile`` is a (y, z) outline, ``lean`` tilts it outwards with height."""
    count = len(profile)
    base = min(z for _, z in profile) if base is None else base
    vertices = [
        (x + side * thickness / 2 + lean * (z - base), y, z)
        for side in (-1, 1) for y, z in profile
    ]
    faces = [tuple(range(count)), tuple(range(count, count * 2))]
    faces += [(i, i + count, (i + 1) % count + count, (i + 1) % count) for i in range(count)]
    return mesh_object(name, vertices, faces, surface, bevel)


def spike(name, base, tip, radius, surface, sides=4):
    """Faceted cone from ``base`` to ``tip``: horns, spears and nose cones."""
    base, tip = Vector(base), Vector(tip)
    axis = (tip - base).normalized()
    u = axis.orthogonal().normalized()
    v = axis.cross(u)
    points = [base + (u * cos(i * 2 * pi / sides) + v * sin(i * 2 * pi / sides)) * radius for i in range(sides)]
    vertices = [tuple(point) for point in points] + [tuple(tip)]
    faces = [tuple(range(sides))] + [(i, (i + 1) % sides, sides) for i in range(sides)]
    return mesh_object(name, vertices, faces, surface)


def tube(name, position, radius, depth, surface, vertices=16):
    """Cylinder lying along the vehicle's length."""
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=vertices, radius=radius, depth=depth, location=position, rotation=(pi / 2, 0, 0)
    )
    return finish(bpy.context.object, name, surface, 0.012)


def join_as(name, parts):
    """Merge ``parts`` into one object whose origin is the first part's origin."""
    bpy.ops.object.select_all(action="DESELECT")
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.ops.object.join()
    parts[0].name = name
    return parts[0]


def loft(name, sections, surface, bevel=0.022):
    """Angular shell through cross sections (y, half_width, z_bottom, z_shoulder, z_top, top_half_width)."""
    vertices = []
    for y, half, bottom, shoulder, top, top_half in sections:
        vertices += [(-half, y, bottom), (-half, y, shoulder), (-top_half, y, top),
                     (top_half, y, top), (half, y, shoulder), (half, y, bottom)]
    faces = [tuple(range(6)), tuple(range((len(sections) - 1) * 6, len(sections) * 6))]
    for ring_index in range(len(sections) - 1):
        a, b = ring_index * 6, (ring_index + 1) * 6
        faces += [(a + i, a + (i + 1) % 6, b + (i + 1) % 6, b + i) for i in range(6)]
    return mesh_object(name, vertices, faces, surface, bevel)


def top_z(sections, y):
    """Height of a loft's flat top at ``y``, so decals can sit exactly on it."""
    for (y0, *_, z0, _w0), (y1, *_, z1, _w1) in zip(sections, sections[1:]):
        if y0 <= y <= y1:
            return z0 + (z1 - z0) * (y - y0) / (y1 - y0)
    return sections[0][4] if y < sections[0][0] else sections[-1][4]


def panel(name, points, surface, thickness=0.02, bevel=0):
    """Flat plate given by 3D corner points, thickened upwards: sloped armour and decals."""
    count = len(points)
    vertices = [(x, y, z) for x, y, z in points] + [(x, y, z + thickness) for x, y, z in points]
    faces = [tuple(range(count)), tuple(range(count, count * 2))]
    faces += [(i, (i + 1) % count, (i + 1) % count + count, i + count) for i in range(count)]
    return mesh_object(name, vertices, faces, surface, bevel)


def decal(name, sections, outline, surface, lift=0.012):
    """``outline`` is a list of (x, y) points draped on a loft's top. Keep it between two sections."""
    return panel(name, [(x, y, top_z(sections, y) + lift) for x, y in outline], surface, 0.008)


def blade(name, points, widths, thickness, surface, across=(1, 0, 0)):
    """Tapered blade with a diamond cross section, swept along ``points``. A width of 0 makes a tip."""
    points = [Vector(point) for point in points]
    vertices = []
    for index, (point, width) in enumerate(zip(points, widths)):
        ahead = points[min(index + 1, len(points) - 1)] - points[max(index - 1, 0)]
        side = Vector(across)
        side = (side - ahead.normalized() * side.dot(ahead.normalized())).normalized()
        up = ahead.normalized().cross(side)
        half_w = max(width, 0.008) / 2
        half_t = thickness / 2 * (0.25 if width == 0 else 1)
        vertices += [tuple(point + side * half_w), tuple(point + up * half_t),
                     tuple(point - side * half_w), tuple(point - up * half_t)]
    faces = [(0, 1, 2, 3), tuple(range((len(points) - 1) * 4, len(points) * 4))]
    for ring_index in range(len(points) - 1):
        a, b = ring_index * 4, (ring_index + 1) * 4
        faces += [(a + i, a + (i + 1) % 4, b + (i + 1) % 4, b + i) for i in range(4)]
    return mesh_object(name, vertices, faces, surface)


def drum(name, side, x, y, z, radius, surfaces):
    """Big side roller turning around the sideways axis. ``surfaces`` is (shell, rim, spike)."""
    shell, rim, point = surfaces
    depth = radius * 1.05
    face = x + side * depth / 2
    parts = [cylinder(name, (x, y, z), radius * 0.86, depth, shell, axle=True, vertices=24)]
    for offset in (-depth / 2 + 0.035, depth / 2 - 0.035):
        parts.append(cylinder(name, (x + side * offset, y, z), radius, 0.07, rim, axle=True, vertices=24))
    parts.append(cylinder(name, (face + side * 0.015, y, z), radius * 0.55, 0.05, shell, axle=True, vertices=8))
    parts.append(cylinder(name, (face + side * 0.05, y, z), radius * 0.30, 0.06, rim, axle=True, vertices=6))
    parts.append(spike(name, (face + side * 0.06, y, z), (face + side * radius * 0.95, y, z), radius * 0.22, point, sides=6))
    for index in range(6):
        angle = index * pi / 3
        stud = (face + side * 0.03, y + cos(angle) * radius * 0.68, z + sin(angle) * radius * 0.68)
        parts.append(cylinder(name, stud, radius * 0.11, 0.05, point, axle=True, vertices=6, bevel=0))
        notch = box(name, (x, y + cos(angle) * radius * 0.97, z + sin(angle) * radius * 0.97),
                    (depth * 0.5, 0.075, 0.075), rim, 0.01)
        notch.rotation_euler.x = angle
        parts.append(notch)
    return join_as("spin_" + name, parts)


def drums(x, radius, z, surfaces, front=-0.50, rear=0.60):
    for side, label in ((-1, "left"), (1, "right")):
        drum(label + "_front", side, side * x, front, z, radius, surfaces)
        drum(label + "_rear", side, side * x, rear, z, radius, surfaces)
        for y in (front, rear):
            box("Drum mount", (side * (x - radius * 0.8), y, z), (radius * 0.9, 0.2, 0.18), surfaces[0], 0.03)


def hidden_wheels(x, y, radius, rubber, hub):
    for side in (-1, 1):
        for front in (-1, 1):
            cylinder("Tire", (side * x, front * y, radius), radius, 0.18, rubber, axle=True, bevel=0.025)
            cylinder("Hub", (side * (x + 0.095), front * y, radius), radius * 0.55, 0.04, hub, axle=True, vertices=8)


def lincah():
    """Slim sword gear: broad sword, visor shell, shield cheeks and flame-painted wings."""
    blue = material("Lincah candy blue", "#1450d8", 0.72, 0.2)
    navy = material("Lincah deep blue", "#10276e", 0.6, 0.28)
    white = material("Lincah white armor", "#eef2f6", 0.25, 0.26)
    silver = material("Lincah silver", "#c9d3dc", 0.9, 0.2)
    gun = material("Lincah gunmetal", "#5b6570", 0.82, 0.3)
    frame = material("Lincah black frame", "#12161d", 0.35, 0.45)
    gold = material("Lincah gold", "#d9a32b", 0.85, 0.24)
    red = material("Lincah red", "#e0352f", 0.45, 0.24)
    orange = material("Lincah flame orange", "#ff7a1a", 0.3, 0.32)
    yellow = material("Lincah flame yellow", "#ffd23a", 0.3, 0.32)
    rubber = material("Lincah rubber", "#141920", 0, 0.75)

    plate("Keel", [(-0.40, 1.08), (-0.46, -0.62), (-0.20, -1.12), (0.20, -1.12), (0.46, -0.62), (0.40, 1.08)],
          0.18, 0.40, gun, 0.04)
    hidden_wheels(0.50, 0.66, 0.17, rubber, gun)
    drums(0.86, 0.27, 0.31, (silver, gun, white))

    # Pedang lebar dengan gagang emas.
    blade("Sword", [(0, -1.02, 0.34), (0, -1.30, 0.34), (0, -1.42, 0.34), (0, -1.98, 0.34), (0, -2.30, 0.34)],
          [0.30, 0.30, 0.46, 0.34, 0], 0.11, silver)
    blade("Sword fuller", [(0, -1.10, 0.40), (0, -1.60, 0.41), (0, -2.02, 0.385)], [0.09, 0.07, 0], 0.035, gun)
    for side in (-1, 1):
        spike("Hilt horn", (side * 0.16, -1.14, 0.34), (side * 0.46, -1.52, 0.30), 0.085, gold)
        cylinder("Hilt ring", (side * 0.20, -1.12, 0.36), 0.10, 0.12, gold, vertices=8, bevel=0.02)

    # Cangkang depan miring dengan topeng putih dan lensa merah.
    shell = [(-1.24, 0.13, 0.44, 0.50, 0.56, 0.06), (-0.86, 0.32, 0.42, 0.62, 0.80, 0.15),
             (-0.30, 0.46, 0.42, 0.70, 1.00, 0.24), (0.12, 0.42, 0.42, 0.72, 1.04, 0.27),
             (0.30, 0.36, 0.42, 0.70, 0.90, 0.24)]
    loft("Nose shell", shell, blue)
    for side in (-1, 1):
        decal("Visor stripe", shell, [(side * 0.02, -0.84), (side * 0.13, -0.84), (side * 0.21, -0.34),
                                      (side * 0.09, -0.34)], white)
        decal("Visor mark", shell, [(side * 0.10, -0.26), (side * 0.22, -0.26), (side * 0.25, 0.08),
                                    (side * 0.17, 0.08)], white)
        panel("Jaw plate", [(side * 0.34, -0.86, 0.62), (side * 0.48, -0.30, 0.72), (side * 0.50, -0.30, 0.54),
                            (side * 0.36, -0.86, 0.50)], white, 0.04, 0.012)
    lens = cylinder("Lens rim", (0, -1.02, 0.70), 0.13, 0.08, silver, vertices=16, bevel=0.015)
    lens.rotation_euler.x = 0.62
    eye = cylinder("Lens", (0, -1.045, 0.735), 0.082, 0.07, red, vertices=12, bevel=0.012)
    eye.rotation_euler.x = 0.62

    for side in (-1, 1):
        # Perisai pipi besar yang menjorok di samping pedang.
        rim = [(side * 0.26, -1.52, 0.30), (side * 0.66, -1.00, 0.40), (side * 0.62, -0.74, 0.52),
               (side * 0.34, -0.80, 0.60), (side * 0.22, -1.16, 0.50)]
        panel("Cheek rim", rim, silver, 0.075, 0.018)
        panel("Cheek crest", [(side * 0.31, -1.34, 0.45), (side * 0.56, -0.99, 0.49), (side * 0.53, -0.84, 0.575),
                              (side * 0.36, -0.90, 0.625), (side * 0.28, -1.14, 0.57)], red, 0.03, 0.006)
        panel("Cheek star", [(side * 0.34, -1.14, 0.60), (side * 0.43, -1.03, 0.595), (side * 0.52, -0.94, 0.61),
                             (side * 0.42, -0.98, 0.628)], white, 0.012)

        # Sirip samping biru di atas drum depan.
        panel("Side fin", [(side * 0.40, -0.42, 0.70), (side * 1.06, 0.02, 0.66), (side * 0.98, 0.18, 0.66),
                           (side * 0.42, 0.16, 0.76)], blue, 0.07, 0.016)
        panel("Side fin edge", [(side * 0.54, -0.30, 0.775), (side * 1.02, 0.02, 0.737), (side * 0.90, 0.04, 0.745)],
              white, 0.012)

        # Sayap belakang dengan corak api.
        lean = side * 0.24
        outline = [(0.20, 0.50), (0.34, 0.98), (0.62, 1.10), (0.74, 1.00), (0.96, 1.22), (1.06, 1.08),
                   (1.35, 1.34), (1.22, 0.86), (1.32, 0.66), (1.04, 0.52)]
        x = side * 0.48
        fin("Wing", outline, x, 0.11, blue, lean=lean, base=0.5, bevel=0.022)
        fin("Wing cap", [(0.32, 0.96), (0.62, 1.15), (0.74, 1.05), (0.96, 1.27), (0.95, 1.20), (0.74, 0.99),
                         (0.62, 1.09)], x, 0.13, silver, lean=lean, base=0.5, bevel=0.008)
        for face in (-1, 1):
            fin("Flame outer", [(0.36, 0.60), (0.56, 0.90), (0.66, 0.76), (0.88, 1.02), (0.90, 0.84),
                                (1.20, 1.10), (1.04, 0.76), (1.18, 0.66), (0.86, 0.58)],
                x + face * 0.062, 0.012, orange, lean=lean, base=0.5, bevel=0)
            fin("Flame inner", [(0.54, 0.62), (0.68, 0.72), (0.84, 0.84), (0.86, 0.72), (1.02, 0.86),
                                (0.94, 0.66), (0.80, 0.61)],
                x + face * 0.071, 0.008, yellow, lean=lean, base=0.5, bevel=0)
        blade("Tail stabiliser", [(side * 0.50, 0.90, 0.52), (side * 0.80, 1.14, 0.54), (side * 1.02, 1.35, 0.58)],
              [0.30, 0.18, 0], 0.07, navy, across=(0, 1, 0))

    # Kokpit terbuka berbingkai hitam di belakang cangkang.
    box("Cockpit floor", (0, 0.70, 0.46), (0.74, 0.86, 0.12), frame, 0.025)
    for side in (-1, 1):
        box("Cockpit wall", (side * 0.34, 0.68, 0.62), (0.09, 0.80, 0.24), frame, 0.025)
        box("Cockpit rail", (side * 0.34, 0.68, 0.76), (0.11, 0.66, 0.05), silver, 0.012)
    for y in (0.46, 0.72, 0.98):
        box("Cockpit rib", (0, y, 0.55), (0.62, 0.08, 0.07), gun, 0.014)
    box("Tail block", (0, 1.14, 0.54), (0.56, 0.22, 0.26), navy, 0.05)


def genta():
    """Heavy claw gear: a rake of curved talons, stacked red armour, crest fin and hazard stripes."""
    red = material("Genta candy red", "#b3141e", 0.72, 0.22)
    wine = material("Genta deep red", "#5e0b14", 0.65, 0.3)
    silver = material("Genta silver", "#c3c8ce", 0.9, 0.22)
    gray = material("Genta light gray", "#9aa0a6", 0.6, 0.38)
    gun = material("Genta gunmetal", "#4a4c52", 0.88, 0.28)
    frame = material("Genta black frame", "#15161a", 0.4, 0.45)
    yellow = material("Genta hazard yellow", "#ffc81f", 0.3, 0.32)
    green = material("Genta green lens", "#3ee58a", 0.3, 0.12)
    rubber = material("Genta rubber", "#141920", 0, 0.75)

    loft("Chassis", [(-1.02, 0.56, 0.18, 0.36, 0.48, 0.44), (-0.60, 0.74, 0.16, 0.44, 0.58, 0.58),
                     (0.90, 0.72, 0.16, 0.44, 0.58, 0.56), (1.20, 0.50, 0.20, 0.40, 0.50, 0.38)], gray, 0.04)
    hidden_wheels(0.70, 0.66, 0.19, rubber, gun)
    drums(1.00, 0.31, 0.36, (gun, frame, silver))

    # Cakar depan: empat bilah melengkung dan dua kait luar.
    box("Claw mount", (0, -1.06, 0.46), (1.18, 0.26, 0.26), gun, 0.07)
    for x in (-0.39, -0.13, 0.13, 0.39):
        blade("Talon", [(x, -0.98, 0.56), (x, -1.34, 0.62), (x, -1.68, 0.46), (x * 1.04, -1.96, 0.16),
                        (x * 1.05, -2.05, 0.04)], [0.17, 0.17, 0.14, 0.08, 0], 0.15, silver)
        tube("Piston", (x, -1.14, 0.66), 0.07, 0.34, gun, vertices=10)
        tube("Piston collar", (x, -1.27, 0.66), 0.09, 0.07, silver, vertices=10)
    for side in (-1, 1):
        blade("Outer hook", [(side * 0.62, -0.92, 0.40), (side * 0.84, -1.34, 0.36), (side * 0.80, -1.72, 0.28),
                             (side * 0.60, -1.98, 0.14)], [0.24, 0.22, 0.14, 0], 0.16, gun)
        spike("Hook barb", (side * 0.84, -1.34, 0.36), (side * 1.06, -1.50, 0.34), 0.09, silver)

    # Lapisan armor merah bertingkat.
    snout = [(-1.04, 0.34, 0.54, 0.66, 0.74, 0.20), (-0.66, 0.50, 0.54, 0.76, 0.92, 0.30),
             (-0.30, 0.56, 0.54, 0.80, 1.00, 0.34), (0.20, 0.52, 0.54, 0.80, 0.98, 0.34)]
    loft("Snout armor", snout, red)
    loft("Head", [(-0.62, 0.20, 0.86, 0.96, 1.02, 0.12), (-0.30, 0.30, 0.90, 1.08, 1.22, 0.17),
                  (0.16, 0.28, 0.90, 1.08, 1.18, 0.18), (0.36, 0.20, 0.86, 0.98, 1.04, 0.12)], wine)
    loft("Rear armor", [(0.20, 0.52, 0.54, 0.78, 0.90, 0.38), (0.78, 0.50, 0.54, 0.80, 0.94, 0.34),
                        (1.10, 0.34, 0.54, 0.68, 0.78, 0.22)], red)
    lens = box("Head lens", (0, -0.555, 1.08), (0.11, 0.06, 0.13), green, 0.018)
    lens.rotation_euler.x = 0.55
    for index, y in enumerate((-0.92, -0.78, -0.64)):
        half = 0.20 + index * 0.05
        decal("Louver", snout, [(-half, y), (half, y), (half, y + 0.06), (-half, y + 0.06)], frame)

    # Sirip mahkota tinggi.
    fin("Crest fin", [(-0.20, 1.12), (0.10, 1.34), (0.56, 1.42), (0.92, 1.66), (0.86, 1.34), (1.02, 1.18),
                      (0.66, 1.10), (0.30, 1.04)], 0, 0.11, red, base=1.0, bevel=0.022)
    fin("Crest edge", [(-0.22, 1.13), (0.10, 1.39), (0.56, 1.47), (0.90, 1.71), (0.56, 1.42), (0.10, 1.34)],
        0, 0.13, wine, base=1.0, bevel=0.008)

    for side in (-1, 1):
        # Pipi samping bergaris peringatan.
        x = side * 0.60
        fin("Flank guard", [(-0.70, 0.56), (-0.46, 0.92), (0.72, 0.92), (1.04, 0.74), (0.92, 0.54)],
            x, 0.12, red, base=0.54, bevel=0.022)
        for index in range(4):
            y = -0.30 + index * 0.27
            fin("Hazard stripe", [(y, 0.60), (y + 0.11, 0.60), (y + 0.31, 0.88), (y + 0.20, 0.88)],
                x + side * 0.064, 0.012, yellow, base=0.54, bevel=0)
        fin("Flank trim", [(-0.46, 0.92), (0.72, 0.92), (0.70, 0.98), (-0.42, 0.98)], x, 0.15, silver,
            base=0.54, bevel=0.008)

        # Sayap ekor mendatar berujung runcing.
        blade("Tail wing", [(side * 0.34, 0.92, 0.86), (side * 0.78, 1.04, 0.90), (side * 1.14, 1.10, 0.94)],
              [0.34, 0.24, 0.06], 0.09, red, across=(0, 1, 0))
        tube("Tail pod", (side * 1.14, 1.10, 0.94), 0.085, 0.32, wine, vertices=10)
        spike("Tail pod tip", (side * 1.14, 0.94, 0.94), (side * 1.14, 0.74, 0.94), 0.08, silver, sides=8)
        tube("Exhaust", (side * 0.24, 1.18, 0.52), 0.11, 0.24, gun, vertices=10)
        spike("Rear prong", (side * 0.42, 1.05, 0.62), (side * 0.56, 1.30, 0.72), 0.09, red)


def nadi():
    """Balanced horn gear: crescent horn, long spear and a yellow rail wing on black armour."""
    black = material("Nadi gloss black", "#14161c", 0.65, 0.2)
    charcoal = material("Nadi charcoal", "#2b2f38", 0.5, 0.35)
    yellow = material("Nadi candy yellow", "#ffbe0d", 0.55, 0.24)
    silver = material("Nadi silver", "#c8ced4", 0.9, 0.22)
    gun = material("Nadi gunmetal", "#646b73", 0.82, 0.3)
    white = material("Nadi white stripe", "#eef0ee", 0.2, 0.3)
    orange = material("Nadi orange panel", "#e2661b", 0.45, 0.3)
    red = material("Nadi red lens", "#e53a30", 0.3, 0.12)
    rubber = material("Nadi rubber", "#141920", 0, 0.75)

    plate("Keel", [(-0.44, 1.06), (-0.50, -0.60), (-0.22, -1.08), (0.22, -1.08), (0.50, -0.60), (0.44, 1.06)],
          0.18, 0.42, charcoal, 0.04)
    hidden_wheels(0.52, 0.66, 0.18, rubber, gun)
    drums(0.90, 0.28, 0.32, (silver, gun, silver))

    body = [(-1.16, 0.18, 0.40, 0.50, 0.60, 0.10), (-0.76, 0.40, 0.40, 0.64, 0.84, 0.22),
            (-0.20, 0.46, 0.40, 0.72, 1.00, 0.26), (0.50, 0.44, 0.40, 0.70, 0.92, 0.28),
            (1.06, 0.30, 0.40, 0.60, 0.74, 0.18)]
    loft("Body", body, black)
    for side in (-1, 1):
        # Corak putih tajam di punggung.
        decal("Fang stripe", body, [(side * 0.05, -0.14), (side * 0.22, -0.06), (side * 0.10, 0.08)], white)
        decal("Fang stripe", body, [(side * 0.07, 0.12), (side * 0.26, 0.20), (side * 0.12, 0.34)], white)
        decal("Fang stripe", body, [(side * 0.06, 0.56), (side * 0.22, 0.66), (side * 0.10, 0.84)], white)
        fin("Orange flank", [(-0.62, 0.50), (-0.30, 0.78), (0.54, 0.76), (0.70, 0.52)], side * 0.47, 0.06, orange,
            base=0.5, bevel=0.014)
        fin("Flank mark", [(-0.24, 0.58), (-0.08, 0.70), (0.34, 0.69), (0.16, 0.58)], side * 0.505, 0.012, white,
            base=0.5, bevel=0)
    decal("Cockpit glass", body, [(-0.15, -0.66), (0.15, -0.66), (0.21, -0.26), (-0.21, -0.26)], charcoal, 0.016)

    # Tanduk bulan sabit dengan lambang bundar.
    horn = [(-0.86, -0.84, 1.42), (-0.70, -0.86, 1.14), (-0.42, -0.88, 0.94), (0.0, -0.90, 0.86),
            (0.42, -0.88, 0.94), (0.70, -0.86, 1.14), (0.86, -0.84, 1.42)]
    blade("Crescent horn", horn, [0, 0.13, 0.20, 0.24, 0.20, 0.13, 0], 0.09, silver, across=(0, 0, 1))
    tube("Emblem disc", (0, -0.94, 0.88), 0.19, 0.08, silver, vertices=16)
    tube("Emblem ring", (0, -0.99, 0.88), 0.11, 0.04, gun, vertices=16)
    tube("Emblem eye", (0, -1.015, 0.88), 0.06, 0.03, red, vertices=10)

    # Tombak panjang dengan dua taji kecil.
    tube("Spear shaft", (0, -1.26, 0.38), 0.10, 0.40, gun, vertices=10)
    tube("Spear collar", (0, -1.40, 0.38), 0.14, 0.09, silver, vertices=8)
    blade("Spear", [(0, -1.42, 0.38), (0, -1.60, 0.38), (0, -2.10, 0.36)], [0.16, 0.30, 0], 0.13, silver)
    for side in (-1, 1):
        blade("Spear barb", [(side * 0.20, -1.06, 0.36), (side * 0.34, -1.42, 0.34), (side * 0.36, -1.80, 0.28)],
              [0.16, 0.13, 0], 0.09, gun)
        spike("Cheek fang", (side * 0.40, -0.80, 0.52), (side * 0.62, -1.26, 0.44), 0.11, silver)

        # Rangka sayap kuning memanjang ke belakang.
        lean = side * 0.20
        x = side * 0.46
        fin("Rail wing", [(-0.04, 0.62), (0.14, 0.92), (0.62, 1.00), (0.74, 1.20), (1.30, 1.28), (1.28, 1.08),
                          (0.96, 1.04), (0.80, 0.80), (1.10, 0.66), (0.98, 0.52), (0.58, 0.70), (0.24, 0.70)],
            x, 0.12, yellow, lean=lean, base=0.6, bevel=0.022)
        for face in (-1, 1):
            fin("Rail slot", [(0.22, 0.82), (0.58, 0.88), (0.66, 0.80), (0.26, 0.76)], x + face * 0.066, 0.012,
                black, lean=lean, base=0.6, bevel=0)
    box("Spoiler beam", (0, 1.12, 1.14), (1.14, 0.12, 0.07), yellow, 0.02)
    box("Spoiler lip", (0, 1.26, 1.19), (0.80, 0.08, 0.05), yellow, 0.014)
    for x in (-0.20, 0, 0.20):
        box("Spoiler prong", (x, 1.04, 1.18), (0.07, 0.40, 0.06), yellow, 0.016)
    box("Tail block", (0, 1.14, 0.52), (0.46, 0.20, 0.24), gun, 0.05)


GEARS = {"lincah": lincah, "genta": genta, "nadi": nadi}


def vehicle(name):
    reset()
    GEARS[name]()
    export(name)


def arena():
    reset()
    base = material("Ring base", "#1c2330", 0.5)
    floor = material("Ring floor", "#3a4d63", 0.3, 0.55)
    infield = material("Ring infield", "#2c3d52", 0.3, 0.55)
    wall = material("Ring wall", "#27365a", 0.55, 0.35)
    steel = material("Ring steel", "#8b98a8", 0.75, 0.32)
    lane = material("Lane yellow", "#e8c13d", 0.15, 0.45)
    paint = material("Lane white", "#c5d3df", 0.1, 0.5)
    crest = material("Crest red", "#c8404a", 0.2, 0.45)
    neon = glow("Rim neon", "#7fa8ff", 1.6)
    lamp = glow("Lamp lime", "#d7f36c", 2.0)

    plate("Ring platter", oval(RING_RADIUS + 0.75), -0.65, -0.1, base, 0.07)
    plate("Ring floor", oval(RING_RADIUS + 0.05), -0.12, 0.0, floor, 0)
    plate("Ring infield", oval(RING_RADIUS - 3.3), 0.0, 0.006, infield, 0)

    # Dinding rendah dengan bibir baja dan garis neon.
    band("Ring wall", RING_RADIUS, RING_RADIUS + 0.34, -0.05, 0.45, wall)
    band("Wall cap", RING_RADIUS - 0.02, RING_RADIUS + 0.36, 0.45, 0.52, steel)
    band("Wall neon", RING_RADIUS + 0.12, RING_RADIUS + 0.22, 0.52, 0.56, neon)

    band("Outer lane", RING_RADIUS - 0.95, RING_RADIUS - 0.83, 0.0, 0.012, lane)
    band("Inner lane", RING_RADIUS - 3.3, RING_RADIUS - 3.18, 0.006, 0.018, lane)
    band("Middle lane", RING_RADIUS - 2.1, RING_RADIUS - 2.06, 0.0, 0.01, paint)

    # Lambang tengah: belah ketupat dengan dua sayap panah.
    plate("Crest diamond", [(0, -1.5), (1.15, 0), (0, 1.5), (-1.15, 0)], 0.006, 0.022, crest, 0)
    plate("Crest core", [(0, -0.7), (0.54, 0), (0, 0.7), (-0.54, 0)], 0.022, 0.03, paint, 0)
    for side in (-1, 1):
        plate("Crest wing", [(side * 1.35, -1.15), (side * 2.5, 0), (side * 1.35, 1.15), (side * 1.8, 0)],
              0.006, 0.02, lane, 0)
        for offset in (-0.45, 0.45):
            box("Launch mark", (side * 4.9, offset, 0.016), (1.0, 0.09, 0.012), paint, 0.004)

    # Dua palang tinggi di atas lintasan. Hiasan saja, gear lewat di bawahnya.
    for x in (-2.7, 2.7):
        reach = RING_RADIUS + 0.56
        for side in (-1, 1):
            box("Gantry post", (x, side * reach, 0.95), (0.24, 0.24, 2.3), steel, 0.035)
            cylinder("Gantry lamp", (x, side * reach, 2.2), 0.19, 0.2, lamp, vertices=8, bevel=0.02)
        for z in (1.72, 2.02):
            box("Gantry beam", (x, 0, z), (0.08, reach * 2, 0.08), steel, 0.012)
        for index in range(12):
            y = -reach + reach * 2 * (index + 0.5) / 12
            strut = box("Gantry strut", (x, y, 1.87), (0.05, 0.05, 0.42), steel, 0.006)
            strut.rotation_euler.x = 0.9 if index % 2 else -0.9

    for index in range(14):
        along = -HALF_STRAIGHT + index % 7 * HALF_STRAIGHT / 3
        side = 1 if index < 7 else -1
        box("Side lamp", (along, side * (RING_RADIUS + 0.62), -0.02), (0.34, 0.16, 0.12), lamp, 0.02)
    export("arena")


if __name__ == "__main__":
    wanted = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [*GEARS, "arena"]
    for asset in wanted:
        arena() if asset == "arena" else vehicle(asset)
