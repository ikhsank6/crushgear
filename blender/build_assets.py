"""Build the editable Blender scenes and browser GLB assets.

Run from the repository root with:
    blender -b --python blender/build_assets.py
Append ``-- lincah arena`` to rebuild only the named assets.
"""
from math import atan2, cos, pi, sin
import sys
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent


def linear(channel):
    return channel / 12.92 if channel <= 0.04045 else ((channel + 0.055) / 1.055) ** 2.4


def material(name, hex_color, metal=0.0, roughness=0.42, coat=0.0):
    rgb = tuple(linear(int(hex_color[i:i + 2], 16) / 255) for i in (1, 3, 5))
    value = bpy.data.materials.new(name)
    value.diffuse_color = (*rgb, 1)
    value.use_nodes = True
    shader = value.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*rgb, 1)
    shader.inputs["Metallic"].default_value = metal
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Coat Weight"].default_value = coat
    shader.inputs["Coat Roughness"].default_value = 0.24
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
        if obj.type == "MESH" and not obj.name.startswith(("spin_", "saw_", "thrust_", "drill_", "snap_")):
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


def flush_screw(sections, x, y, metal, slot):
    """Place a low screw head and its drive slot on a sloping armor panel."""
    height = top_z(sections, y)
    pitch = atan2(top_z(sections, y + 0.025) - top_z(sections, y - 0.025), 0.05)
    head = cylinder("Panel screw", (x, y, height + 0.004), 0.025, 0.020, metal, vertices=12, bevel=0.005)
    head.rotation_euler.x = pitch
    drive = box("Screw drive", (x, y, height + 0.014), (0.025, 0.006, 0.002), slot, 0)
    drive.rotation_euler.x = pitch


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
        half_t = min(thickness, max(0.006, width)) / 2
        vertices += [tuple(point + side * half_w), tuple(point + up * half_t),
                     tuple(point - side * half_w), tuple(point - up * half_t)]
    faces = [(0, 1, 2, 3), tuple(range((len(points) - 1) * 4, len(points) * 4))]
    for ring_index in range(len(points) - 1):
        a, b = ring_index * 4, (ring_index + 1) * 4
        faces += [(a + i, a + (i + 1) % 4, b + (i + 1) % 4, b + i) for i in range(4)]
    return mesh_object(name, vertices, faces, surface)


def lathe(name, origin, axis, profile, surface, segments=24):
    """Turn a section of (axial distance, radius) around a local axle."""
    direction = Vector(axis).normalized()
    across = direction.orthogonal().normalized()
    up = direction.cross(across)
    vertices = []
    for offset, radius in profile:
        center = direction * offset
        for i in range(segments):
            angle = 2 * pi * i / segments
            vertices.append(tuple(center + radius * (across * cos(angle) + up * sin(angle))))
    faces = [tuple(reversed(range(segments)))]
    for start in range(0, len(vertices) - segments, segments):
        for i in range(segments):
            a, b = start + i, start + (i + 1) % segments
            faces.append((a, b, b + segments, a + segments))
    faces.append(tuple(range(len(vertices) - segments, len(vertices))))
    obj = mesh_object(name, vertices, faces, surface)
    obj.location = origin
    for polygon in obj.data.polygons:
        if len(polygon.vertices) == 4 and segments >= 20:
            polygon.use_smooth = True
    return obj


def rail(name, start, end, width, height, surface, edge=0.008):
    vector = Vector(end) - Vector(start)
    obj = box(name, (Vector(start) + Vector(end)) / 2, (width, vector.length, height), surface, edge)
    obj.rotation_euler = vector.to_track_quat('Y', 'Z').to_euler()
    return obj


def flute(tip_length, start, radius, turns, width, surface, phase=0.0):
    """Spiral ridge wound around a drill that points forwards from ``start``. It makes the turning visible."""
    x, y, z = start
    steps = int(turns * 14)
    points = []
    widths = []
    for i in range(steps + 1):
        t = i / steps
        angle = phase + 2 * pi * turns * t
        reach = radius * (1 - 0.88 * t)
        points.append((x + reach * cos(angle), y - tip_length * t, z + reach * sin(angle)))
        widths.append(width * (1 - 0.8 * t))
    return blade("Drill flute", points, widths, width, surface, across=(0, 1, 0))


def inset(outline, scale):
    cx, cy = (sum(values) / len(outline) for values in zip(*outline))
    return [(cx + (x - cx) * scale, cy + (y - cy) * scale) for x, y in outline]


def drum(label, center, side, style, plastic, trim, dark):
    """Each toy has a different roller, including the outer axle and tip."""
    x, y, z = center
    axis = (side, 0, 0)
    parts = []

    def turned(name, profile, surface, segments=28):
        parts.append(lathe(name, center, axis, profile, surface, segments))

    if style == 'paired':
        turned("Blue hub", [(-0.12, 0.213), (-0.10, 0.24), (0.055, 0.24),
                            (0.09, 0.257), (0.125, 0.248), (0.15, 0.21)], plastic)
        turned("Rolled lip", [(-0.118, 0.235), (-0.107, 0.25), (-0.09, 0.25)], trim)
        for sign in (-1, 1):
            root = (x + side * 0.137, y + sign * 0.135, z)
            parts.append(lathe("Twin spur", root, (side, sign * 0.10, 0),
                               [(-0.025, 0.102), (0.046, 0.113), (0.12, 0.080), (0.36, 0.028)], plastic, 8))
            parts.append(lathe("Spur socket", root, axis, [(0.01, 0.117), (0.047, 0.114)], trim, 10))
        for i in range(6):
            angle = pi * i / 3
            rib = box("Hub rib", (x, y + 0.235 * cos(angle), z + 0.235 * sin(angle)),
                      (0.15, 0.028, 0.042), plastic, 0.006)
            rib.rotation_euler.x = angle
            parts.append(rib)
    elif style == 'rubber':
        turned("Smooth rubber", [(-0.18, 0.235), (-0.17, 0.266), (-0.15, 0.277),
                                 (0.143, 0.277), (0.17, 0.265), (0.18, 0.236)], plastic, 36)
        turned("Deep wheel face", [(0.18, 0.212), (0.19, 0.206)], dark)
        turned("Wheel rim", [(0.19, 0.17), (0.204, 0.163)], trim)
        for i in range(6):
            a = i * pi / 3
            parts.append(cylinder("Hub recess", (x + side * 0.205, y + cos(a) * 0.129, z + sin(a) * 0.129),
                                  0.034, 0.009, dark, True, 8, 0))
        turned("Stepped axle", [(0.19, 0.098), (0.236, 0.098), (0.25, 0.078), (0.30, 0.078),
                                (0.32, 0.065), (0.41, 0.065), (0.53, 0.025)], trim, 14)
        for offset in (0.29, 0.347, 0.397):
            turned("Axle thread", [(offset, 0.078), (offset + 0.016, 0.078)], dark, 14)
    elif style == 'crusher':
        turned("Crusher wheel", [(-0.177, 0.216), (-0.154, 0.253), (0.139, 0.253), (0.166, 0.216)], plastic, 16)
        turned("Inner flange", [(-0.17, 0.213), (-0.158, 0.265), (-0.121, 0.265)], trim, 16)
        turned("Steel cap", [(0.147, 0.192), (0.193, 0.178), (0.22, 0.104)], dark, 12)
        turned("Axle spike", [(0.213, 0.115), (0.536, 0.01)], trim, 6)
        for i in range(8):
            angle = i * pi / 4
            dy, dz = cos(angle), sin(angle)
            tread = box("Crusher tread", (x, y + 0.238 * dy, z + 0.238 * dz),
                        (0.233, 0.069, 0.106), plastic, 0.009)
            tread.rotation_euler.x = angle
            parts.append(tread)
            if i % 2:
                parts.append(lathe("Reaper tooth", (x + side * 0.128, y + dy * 0.188, z + dz * 0.188),
                                   (side, dy * 0.214, dz * 0.214), [(0, 0.086), (0.081, 0.077), (0.339, 0.003)], trim, 4))
            else:
                parts.append(lathe("Lug", (x - side * 0.104, y + dy * 0.225, z + dz * 0.225), axis,
                                   [(0, 0.042), (0.097, 0.039)], trim, 8))
    elif style == 'talons':
        turned("Phoenix hub", [(-0.168, 0.213), (-0.126, 0.247), (0.114, 0.247),
                               (0.167, 0.221), (0.175, 0.175)], plastic)
        turned("Recessed wheel face", [(0.161, 0.19), (0.184, 0.176)], dark)
        turned("Solar hub cap", [(0.176, 0.116), (0.209, 0.125), (0.248, 0.073)], trim, 12)
        for i in range(6):
            a = i * pi / 3 + 0.43
            dy, dz = cos(a), sin(a)
            ridge = box("Hub flute", (x, y + 0.24 * dy, z + 0.24 * dz),
                        (0.259, 0.042, 0.088), plastic, 0.013)
            ridge.rotation_euler.x = a
            parts.append(ridge)
            if i % 2 == 0:
                root = (x + side * 0.137, y + 0.158 * dy, z + 0.158 * dz)
                parts.append(lathe("Gold talon", root, (side, 0.086 * dy, 0.086 * dz),
                                   [(0, 0.084), (0.057, 0.091), (0.156, 0.073),
                                    (0.287, 0.038), (0.331, 0.009)], trim, 8))
                parts.append(lathe("Talon cuff", root, axis, [(0.019, 0.096), (0.058, 0.098)], trim, 10))
    elif style == 'silver':
        turned("Silver barrel", [(-0.17, 0.20), (-0.145, 0.238), (0.15, 0.238), (0.17, 0.224)], plastic)
        for offset in (-0.135, -0.045, 0.07, 0.14):
            turned("Barrel rim", [(offset - 0.014, 0.237), (offset, 0.253), (offset + 0.018, 0.253),
                                  (offset + 0.022, 0.237)], trim)
        turned("Silver spike", [(0.165, 0.132), (0.201, 0.112), (0.46, 0.012)], plastic)
        for i in range(8):
            a = i * pi / 4
            bolt = box("Cast tooth", (x + side * 0.147, y + cos(a) * 0.235, z + sin(a) * 0.235),
                       (0.06, 0.047, 0.04), plastic, 0.006)
            bolt.rotation_euler.x = a
            parts.append(bolt)
    elif style == 'turbine':
        turned("Turbine can", [(-0.17, 0.215), (-0.14, 0.255), (0.12, 0.255), (0.15, 0.235)], plastic)
        for offset in (-0.09, 0.0, 0.09):
            turned("Cooling ring", [(offset - 0.012, 0.253), (offset, 0.268), (offset + 0.012, 0.253)], trim)
        turned("Intake", [(0.15, 0.2), (0.166, 0.19)], dark)
        turned("Nose cone", [(0.155, 0.11), (0.23, 0.098), (0.44, 0.01)], plastic, 20)
        for i in range(10):
            a = i * pi / 5
            vane = box("Turbine vane", (x + side * 0.185, y + cos(a) * 0.14, z + sin(a) * 0.14),
                       (0.038, 0.115, 0.022), trim, 0.003)
            vane.rotation_euler.x = a
            parts.append(vane)
    else:
        raise ValueError(f"Unknown roller style: {style}")
    join_as("spin_" + label, parts)


def chassis(style, axle_x, axle_y, surfaces, frame, steel):
    tire = material("Drive rubber", "#101115", 0, 0.72)
    box("Motor housing", (0, 0.015, 0.304), (0.87, 1.95, 0.39), frame, 0.06)
    box("Floor pan", (0, 0, 0.15), (0.78, 1.87, 0.14), tire, 0.03)
    for side, label in ((-1, "left"), (1, "right")):
        box("Sill", (side * 0.435, 0, 0.38), (0.105, 1.80, 0.22), frame, 0.026)
        for position in (-0.23, -0.08, 0.07, 0.22):
            box("Motor grille", (side * 0.489, position, 0.38), (0.02, 0.065, 0.14), tire, 0.005)
        for y, end in zip(axle_y, ("front", "rear")):
            cylinder("Drive tire", (side * 0.481, y, 0.23), 0.23, 0.18, tire, True, 28)
            cylinder("Gearbox", (side * 0.555, y, 0.28), 0.185, 0.122, frame, True, 16)
            cylinder("Output shaft", (side * 0.62, y, 0.28), 0.111, 0.29, steel, True, 12, 0.009)
            drum(label + "_" + end, (side * axle_x, y, 0.28), side, style, *surfaces)
        for y in (-0.86, 0.86):
            cylinder("Case screw", (side * 0.475, y, 0.32), 0.037, 0.03, steel, True, 6, 0.004)


def serial_number(side, surface):
    # Orient the printed serial along the upper edge of the sloping white insert.
    bpy.ops.object.text_add()
    text = bpy.context.object
    text.data.body = "SF-01"
    text.data.align_x = 'CENTER'
    text.data.align_y = 'CENTER'
    text.data.size = 0.086
    text.data.offset = 0.0015
    text.data.resolution_u = 3
    bpy.ops.object.convert(target='MESH')
    obj = bpy.context.object
    for point in obj.data.vertices:
        u, v, _ = point.co
        y = -0.39 + u * side
        height = 0.892 + 0.31 * y + v
        point.co = (side * (0.527 + 0.164 * y - 0.49 * (height - 0.65)), y, height)
    finish(obj, "SF-01", surface)


def skyfang():
    blue = material("Cobalt blue ABS", "#163da0", 0.18, 0.28, 0.15)
    hub = material("Azure rollers", "#0a55ad", 0.15, 0.32)
    navy = material("Indigo graphics", "#101e60", 0.16, 0.28)
    frame = material("Black frame", "#17171c", 0.13, 0.39)
    glass = material("Blue smoked canopy", "#182064", 0.37, 0.19)
    white = material("Pearl white", "#f2f4ea", 0.2, 0.32)
    steel = material("Blade silver", "#aeb2b1", 0.57, 0.35)
    gold = material("Gold guard", "#b68b24", 0.58, 0.32)
    ruby = material("Red cheek", "#ac1232", 0.24, 0.32)
    red = material("Vermilion", "#eb331e", 0.12, 0.30)
    amber = material("Flame orange", "#ff8712", 0.13, 0.30)
    yellow = material("Flame tip", "#ffc320", 0.16, 0.31)
    green = material("Eye stone", "#107865", 0.4, 0.18)
    chassis('paired', 0.754, (-0.59, 0.644), (hub, blue, navy), frame, steel)

    # Central blade with exposed gold lower edge and a two-piece folded guard.
    box("Blade carrier", (0, -1.055, 0.275), (0.78, 0.36, 0.24), frame, 0.048)
    tang = plate("Golden tang", [(-0.20, -1.01), (-0.173, -1.95), (-0.05, -2.29), (0.05, -2.29),
                                 (0.173, -1.95), (0.20, -1.01)], 0.118, 0.195, gold, 0.021)
    sword = loft("Sword", [(-2.315, 0.016, 0.18, 0.194, 0.20, 0.008), (-2.08, 0.134, 0.18, 0.20, 0.235, 0.052),
                           (-1.82, 0.184, 0.18, 0.21, 0.26, 0.086), (-1.12, 0.172, 0.18, 0.22, 0.28, 0.10)],
                 steel, 0.009)
    join_as("thrust_sword", [sword, tang])
    for side in (-1, 1):
        cylinder("Hilt", (side * 0.205, -1.195, 0.353), 0.186, 0.141, gold, vertices=16)
        cylinder("Hilt stud", (side * 0.205, -1.195, 0.434), 0.107, 0.032, gold, vertices=8)
        shield = [(-1.03, 0.19), (-1.09, 0.405), (-1.22, 0.482), (-1.45, 0.406),
                  (-1.65, 0.262), (-1.755, 0.122), (-1.56, 0.103), (-1.24, 0.135)]
        fin("Cast cheek", shield, side * 0.483, 0.096, steel, -side * 0.34, 0.019, 0.12)
        for scale, color, offset in ((0.80, frame, 0.050), (0.727, ruby, 0.055)):
            fin("Shield graphic", inset(shield, scale), side * (0.483 + offset), 0.007, color,
                -side * 0.34, 0, 0.12)
        fin("Ruby slash", [(-1.17, 0.337), (-1.24, 0.407), (-1.46, 0.34), (-1.61, 0.21), (-1.45, 0.28)],
            side * 0.544, 0.006, red, -side * 0.34, 0, 0.12)
        cylinder("Emerald", (side * 0.501, -1.34, 0.264), 0.041, 0.026, green, True, 12, 0.005)
        rail("Shield pivot", (side * 0.22, -1.14, 0.32), (side * 0.45, -1.20, 0.31), 0.116, 0.13, gold)

    hood = [(-1.365, 0.165, 0.43, 0.48, 0.535, 0.135), (-0.86, 0.34, 0.45, 0.604, 0.774, 0.251),
            (-0.36, 0.418, 0.48, 0.74, 0.963, 0.26), (0.018, 0.446, 0.48, 0.80, 1.041, 0.225),
            (0.18, 0.41, 0.48, 0.78, 1.018, 0.18)]
    loft("Cobalt beak", hood, blue, 0.019)
    loft("Smoked blue blister", [(-0.715, 0.032, 0.78, 0.826, 0.843, 0.018),
                                (-0.435, 0.141, 0.90, 0.971, 1.00, 0.085),
                                (-0.095, 0.167, 0.956, 1.058, 1.093, 0.098),
                                (0.098, 0.139, 0.97, 1.069, 1.091, 0.092)], glass, 0.019)
    for side in (-1, 1):
        decal("White nose V", hood, [(side * x, y) for x, y in
              [(0, -1.35), (0.125, -1.33), (0.235, -0.89), (0.166, -0.91), (0.095, -1.295), (0, -1.312)]], white)
        decal("Brow", hood, [(side * x, y) for x, y in
              [(0, -0.909), (0.231, -0.727), (0.242, -0.654), (0, -0.867)]], white, 0.024)
        decal("Visor flash", hood, [(side * x, y) for x, y in
              [(0.153, -0.54), (0.239, -0.329), (0.205, 0.026), (0.12, 0.069),
               (0.177, -0.095), (0.16, -0.17), (0.19, -0.156)]], white, 0.015)

        # The printed panels share the same inclined plane as the lettering.
        mask = [(-1.105, 0.483), (-0.84, 0.516), (-0.754, 0.617), (-0.54, 0.691),
                (-0.615, 0.564), (-0.835, 0.492), (-0.81, 0.452), (-0.41, 0.50),
                (-0.054, 0.89), (-0.051, 0.948), (-0.69, 0.742), (-1.1, 0.55)]
        for factor, depth, paint in ((1.05, 0, blue), (1, 0.009, navy), (0.958, 0.015, white)):
            profile = inset(mask, factor)
            panel("Sloped mask", [(side * (0.503 + depth + 0.164 * y - 0.49 * (z - 0.65)), y, z)
                                  for y, z in profile], paint, 0.007)
        serial_number(side, frame)
        fin("Wing base", [(-0.592, 0.511), (-0.42, 0.707), (0.096, 0.915), (0.91, 0.687),
                          (0.785, 0.483), (-0.21, 0.466)], side * 0.448, 0.103, blue, side * 0.09)
        fin("Lower stripe", [(-0.48, 0.543), (-0.18, 0.67), (0.093, 0.656), (-0.016, 0.544)],
            side * 0.517, 0.015, navy, bevel=0.002)
        cylinder("Side rivet", (side * 0.53, -0.166, 0.59), 0.025, 0.01, red, True, 10, 0)
        # Two staggered swept vanes. Repeated tapered lobes form the flame transfers.
        for rear in (False, True):
            start = 0.265 if rear else -0.268
            stretch = 1.075 if rear else 0.79
            x = 0.469 if rear else 0.51
            height = 0.055 if rear else 0
            def vane(name, profile, paint, offset, thickness):
                fin(name, [(start + y * stretch, z + height) for y, z in profile],
                    side * (x + offset), thickness, paint, side * 0.29, 0.011 if offset == 0 else 0, 0.55 + height)
            vane("Tail vane", [(0, 0.515), (0.075, 0.735), (0.19, 0.818), (0.34, 0.86), (0.406, 1.019),
                               (0.74, 1.065), (0.792, 0.87), (1.066, 0.846), (0.875, 0.664), (0.37, 0.528)],
                 blue, 0, 0.057)
            flame = [(0.07, 0.538), (0.206, 0.659), (0.457, 0.847), (0.488, 0.966), (0.703, 1.007),
                     (0.692, 0.907), (0.623, 0.842), (0.477, 0.763), (0.661, 0.801), (0.77, 0.797),
                     (0.705, 0.718), (0.606, 0.688), (0.42, 0.662), (0.62, 0.637), (0.5, 0.582)]
            vane("Flame keyline", flame, white, 0.029, 0.006)
            vane("Flame red", inset(flame, 0.91), red, 0.034, 0.006)
            vane("Flame orange", [(0.142, 0.574), (0.296, 0.702), (0.461, 0.795), (0.398, 0.691),
                                  (0.576, 0.73), (0.365, 0.651), (0.514, 0.621)], amber, 0.039, 0.006)
            vane("Flame tip", [(0.13, 0.563), (0.37, 0.71), (0.312, 0.632), (0.456, 0.615)], yellow, 0.044, 0.005)
        box("Rear hinge", (side * 0.331, 0.634, 0.67), (0.102, 0.886, 0.328), frame, 0.022)
        box("Rear rail", (side * 0.332, 0.641, 0.842), (0.081, 0.834, 0.048), navy, 0.009)
        box("Tail lamp", (side * 0.3, 1.062, 0.416), (0.246, 0.136, 0.075), ruby, 0.018)
    lens = cylinder("Beak jewel", (0, -1.179, 0.639), 0.048, 0.029, red, vertices=16, bevel=0.006)
    lens.rotation_euler.x = 0.44
    box("Rear motor", (0, 0.602, 0.602), (0.592, 0.96, 0.315), frame)
    for y in (0.3, 0.43, 0.56, 0.69):
        box("Motor rib", (0, y, 0.76), (0.524, 0.036, 0.056), navy, 0.008)
    box("Tail bridge", (0, 1.016, 0.84), (0.895, 0.224, 0.094), blue, 0.015)


def vortex():
    purple = material("Midnight violet", "#342756", 0.35, 0.28, 0.23)
    edge = material("Pearl violet bevels", "#514879", 0.41, 0.29)
    dark = material("Engine recesses", "#0f0e16", 0.10, 0.48)
    frame = material("Graphite", "#282633", 0.24, 0.31)
    rubber = material("Black roller", "#222126", 0, 0.65)
    silver = material("Drill satin", "#bcc1ca", 0.49, 0.34)
    steel = material("Drill root", "#81838f", 0.56, 0.37)
    orange = material("Engine orange", "#eb5420", 0.16, 0.32)
    oxide = material("Burnt orange", "#923019", 0.18, 0.41)
    yellow = material("Lightning yellow", "#ffe822", 0.14, 0.33)
    teal = material("Window frame", "#147b93", 0.38, 0.25)
    cyan = material("Ice blue", "#5adef8", 0.18, 0.18)
    highlight = material("Lens glint", "#a7effd", 0.26, 0.16)
    chassis('rubber', 0.90, (-0.568, 0.61), (rubber, frame, dark), frame, steel)
    box("Front subframe", (0, -0.932, 0.278), (0.922, 0.286, 0.27), dark, 0.043)

    # Long faceted drill. The changes of section make the bands stand proud of the point.
    tube("Main boss", (0, -1.026, 0.258), 0.237, 0.265, frame, 20)
    drill = [lathe("Knurled collar", (0, -1.104, 0.258), (0, -1, 0),
                   [(0, 0.19), (0.041, 0.217), (0.091, 0.207), (0.114, 0.185)], steel)]
    for i in range(24):
        angle = i * pi / 12
        knurl = box("Collar tooth", (0.21 * cos(angle), -1.164, 0.258 + 0.21 * sin(angle)),
                    (0.025, 0.062, 0.019), silver, 0.002)
        knurl.rotation_euler.y = -angle
        drill.append(knurl)
    # Bor lurus ke depan supaya putarannya tidak goyang.
    drill.append(lathe("Diamond point", (0, -1.192, 0.257), (0, -1, 0),
                       [(0, 0.182), (0.12, 0.199), (0.131, 0.189), (0.311, 0.150), (0.319, 0.143),
                        (0.52, 0.103), (0.526, 0.097), (0.826, 0.034), (0.876, 0.009)], silver, 8))
    for turn in (0.0, pi):
        drill.append(flute(0.82, (0, -1.21, 0.257), 0.212, 2.0, 0.05, steel, turn))
    join_as("drill_main", drill)
    for side in (-1, 1):
        tube("Side drill bearing", (side * 0.344, -1.014, 0.257), 0.104, 0.222, frame)
        pilot = [lathe("Pilot cone", (side * 0.344, -1.099, 0.257), (0, -1, 0),
                       [(0, 0.089), (0.076, 0.088), (0.099, 0.061), (0.289, 0.012)], silver, 12),
                 flute(0.19, (side * 0.344, -1.19, 0.257), 0.068, 1.5, 0.028, steel)]
        join_as("drill_" + ("left" if side < 0 else "right"), pilot)

    head = [(-1.125, 0.115, 0.435, 0.50, 0.572, 0.086), (-0.972, 0.25, 0.42, 0.55, 0.67, 0.192),
            (-0.582, 0.36, 0.415, 0.673, 0.818, 0.252), (-0.245, 0.37, 0.421, 0.699, 0.903, 0.254),
            (0.006, 0.324, 0.461, 0.724, 0.91, 0.191), (0.09, 0.247, 0.482, 0.693, 0.76, 0.17)]
    loft("Nose fairing", head, purple, 0.032)
    # Layered teardrop with a narrow metallic rim and a longitudinal reflection.
    outline = [(-0.753, 0.02, 0.776), (-0.638, 0.104, 0.848), (-0.321, 0.224, 0.977),
               (-0.176, 0.203, 1.014), (-0.076, 0.117, 1.006), (-0.048, 0.052, 0.973)]
    for name, scale, lift, paint in (("Cowl", 1.19, -0.036, edge), ("Glass seal", 1.09, -0.017, dark),
                                     ("Anodized frame", 1.01, -0.003, teal), ("Glass", 0.916, 0.009, cyan)):
        loft(name, [(-0.38 + (y + 0.38) * scale, w * scale, z + lift - 0.088, z + lift - 0.031,
                     z + lift, w * scale * 0.69) for y, w, z in outline], paint, 0.009)
    panel("Glass reflection", [(-0.055, -0.588, 0.881), (-0.134, -0.301, 0.995),
                               (-0.084, -0.157, 1.026), (-0.112, -0.316, 0.996)], highlight, 0.003)
    decal("Nose star", head, [(0, -1.052), (0.034, -0.932), (0.128, -0.876), (0.052, -0.867),
                               (0.097, -0.772), (0, -0.827), (-0.097, -0.772), (-0.052, -0.867),
                               (-0.128, -0.876), (-0.034, -0.932)], yellow, 0.019)

    box("Air intake well", (0, 0.483, 0.509), (0.978, 1.008, 0.215), dark, 0.043)
    box("Motor shroud", (0, 0.873, 0.619), (0.892, 0.487, 0.292), purple, 0.039)
    box("Engine spine", (0, 0.615, 0.774), (0.197, 0.772, 0.145), frame, 0.027)
    for side in (-1, 1):
        # Full-length side fairings wrap over the black rollers.
        profile = [(-0.967, 0.377), (-0.863, 0.638), (-0.548, 0.808), (-0.321, 0.805),
                   (-0.108, 0.708), (0.468, 0.81), (0.89, 0.894), (1.079, 0.804),
                   (1.093, 0.49), (0.845, 0.394), (0.709, 0.55), (0.5, 0.55),
                   (0.342, 0.412), (-0.314, 0.37), (-0.513, 0.514), (-0.686, 0.494)]
        fin("Violet mudguard", profile, side * 0.486, 0.208, purple, bevel=0.025)
        fin("Side flash", [(0.974, 0.79), (0.743, 0.749), (0.816, 0.706), (0.244, 0.633),
                           (0.017, 0.585), (-0.174, 0.658), (-0.587, 0.581), (-0.164, 0.612),
                           (0.021, 0.534), (0.476, 0.608), (0.426, 0.531), (0.789, 0.625), (0.95, 0.512)],
            side * 0.592, 0.006, yellow, bevel=0)
        rail("Wheel arch", (side * 0.554, -0.784, 0.533), (side * 0.554, -0.575, 0.635), 0.102, 0.079, edge)
        for j in range(3):
            y = -0.982 + 0.032 * j
            z = 0.443 + 0.057 * j
            rail("Nose grille", (side * 0.25, y - 0.054, z), (side * 0.557, y + 0.107, z),
                 0.041, 0.034, frame, 0.005)
            rail("Grille edge", (side * 0.26, y - 0.065, z + 0.022), (side * 0.555, y + 0.095, z + 0.022),
                 0.016, 0.012, edge, 0.002)
        for j in range(3):
            y = -0.78 + 0.106 * j
            z = 0.686 + 0.054 * j
            panel("Orange chevron", [(side * 0.358, y, z), (side * 0.522, y + 0.025, z),
                                     (side * 0.52, y + 0.096, z + 0.036), (side * 0.351, y + 0.067, z + 0.034)],
                  oxide if j == 2 else orange, 0.012)
        rail("Outer cowl ridge", (side * 0.163, -1.07, 0.55), (side * 0.342, -0.377, 0.82),
             0.036, 0.053, edge)
        # The orange trellis has open bays over a recessed cylinder bank.
        for x in (0.114, 0.224, 0.344):
            tube("Manifold", (side * x, 0.397, 0.655), 0.051, 0.57, oxide, 12)
        path = [(0.186, 0.012, 0.794), (0.387, 0.107, 0.729), (0.407, 0.547, 0.851),
                (0.269, 0.717, 0.888), (0.149, 0.62, 0.862), (0.135, 0.383, 0.814),
                (0.037, 0.262, 0.827), (0.015, 0.078, 0.812)]
        for a, b in zip(path, path[1:]):
            rail("Motor cage", (side * a[0], *a[1:]), (side * b[0], *b[1:]), 0.068, 0.062, orange)
        for y in (0.154, 0.31, 0.459):
            rail("Cage rib", (side * 0.394, y, 0.71 + y * 0.27), (side * 0.073, y + 0.064, 0.76 + y * 0.23),
                 0.044, 0.053, orange)
        for x in (0.234, 0.335):
            box("Tail vent", (side * x, 0.895, 0.764), (0.075, 0.148, 0.038), dark, 0.005)
        for y in (0.736, 0.829):
            box("Intake slot", (side * 0.483, y, 0.718 + y * 0.20), (0.124, 0.046, 0.025), dark, 0.006)
        box("Rear signal", (side * 0.466, 0.964, 0.858), (0.162, 0.105, 0.041), oxide, 0.013)
        fin("Spoiler end plate", [(1.008, 1.025), (1.311, 1.083), (1.313, 1.204), (1.014, 1.173)],
            side * 0.596, 0.045, purple, bevel=0.011)
    fin("Spoiler pedestal", [(0.603, 0.824), (0.896, 0.786), (1.244, 1.072), (1.011, 1.135), (0.919, 0.938)],
        0, 0.169, dark, bevel=0.017)
    rail("Pedestal band", (0, 0.902, 0.947), (0, 0.996, 1.102), 0.199, 0.031, silver)
    wing = box("High spoiler", (0, 1.147, 1.119), (1.19, 0.295, 0.071), purple, 0.018)
    wing.rotation_euler.x = 0.136
    box("Wing lip", (0, 1.271, 1.167), (1.154, 0.040, 0.039), edge, 0.008)
    lightning = [(-0.51, 1.18), (-0.355, 1.077), (-0.226, 1.125), (-0.13, 1.057), (-0.033, 1.126),
                 (0.126, 1.058), (0.222, 1.132), (0.315, 1.079), (0.493, 1.191), (0.397, 1.213), (-0.434, 1.213)]
    panel("Wing lightning", [(x, y, 1.157 + 0.137 * (y - 1.147)) for x, y in lightning], yellow, 0.004)


def raijin():
    black = material("Obsidian shell", "#161820", 0.26, 0.3, 0.21)
    graphite = material("Gunmetal frame", "#383941", 0.45, 0.36)
    gold = material("Sun yellow", "#ffb904", 0.14, 0.27, 0.24)
    amber = material("Amber edges", "#e0840d", 0.33, 0.32)
    steel = material("Blast steel", "#889397", 0.67, 0.32)
    silver = material("Silver crest", "#c4d3cf", 0.53, 0.29)
    ivory = material("Ivory stripes", "#effbf0", 0.18, 0.29)
    orange = material("Vermilion enamel", "#d45620", 0.28, 0.32)
    glass = material("Smoke visor", "#202e35", 0.44, 0.17, 0.34)
    chassis('silver', 0.837, (-0.57, 0.62), (silver, steel, graphite), black, steel)

    # Lower lance and two short, swept side cutters.
    loft("Lance housing", [(-1.277, 0.157, 0.123, 0.343, 0.401, 0.13),
                           (-0.89, 0.341, 0.135, 0.431, 0.523, 0.237),
                           (-0.65, 0.395, 0.153, 0.412, 0.51, 0.31)], black)
    lathe("Lance socket", (0, -1.201, 0.257), (0, -1, -0.10),
          [(0, 0.123), (0.07, 0.135), (0.102, 0.1), (0.25, 0.092)], steel, 12)
    for j in range(3):
        lathe("Socket band", (0, -1.31 - j * 0.043, 0.245 - j * 0.0043), (0, -1, -0.1),
              [(0, 0.108), (0.022, 0.108)], silver)
    lance = blade("Lance", [(0, -1.401, 0.238), (0, -1.49, 0.229), (0, -1.71, 0.181), (0, -2.115, 0.088)],
                  [0.124, 0.216, 0.19, 0], 0.125, silver)
    join_as("thrust_lance", [lance])
    for side in (-1, 1):
        tube("Outrigger", (side * 0.314, -1.0, 0.265), 0.095, 0.309, graphite)
        hinge = cylinder("Fork hinge", (side * 0.326, -1.09, 0.282), 0.075, 0.13, gold, vertices=12)
        fork = blade("Fork", [(side * 0.326, -1.071, 0.282), (side * 0.329, -1.188, 0.267),
                              (side * 0.284, -1.47, 0.189)], [0.137, 0.191, 0], 0.103, silver)
        join_as("snap_" + ("left" if side < 0 else "right"), [hinge, fork])

    body = [(-1.07, 0.202, 0.385, 0.56, 0.713, 0.138), (-0.776, 0.36, 0.405, 0.706, 0.864, 0.245),
            (-0.284, 0.44, 0.407, 0.791, 0.97, 0.319), (0.106, 0.442, 0.461, 0.797, 0.942, 0.335),
            (0.739, 0.402, 0.444, 0.706, 0.834, 0.309), (1.095, 0.344, 0.475, 0.615, 0.731, 0.255)]
    loft("Samurai armor", body, black, 0.032)
    canopy = [(-0.884, 0.086, 0.726, 0.835, 0.872, 0.056), (-0.633, 0.179, 0.831, 0.971, 1.011, 0.111),
              (-0.332, 0.198, 0.907, 1.054, 1.083, 0.15), (-0.18, 0.135, 0.925, 1.009, 1.034, 0.087),
              (-0.12, 0.099, 0.9, 0.946, 0.967, 0.065)]
    loft("Helmet", canopy, glass, 0.023)
    for y in (-0.48, -0.435, -0.39):
        decal("Helmet band", canopy, [(-0.134, y), (0.134, y), (0.139, y + 0.038), (-0.139, y + 0.038)],
              orange, 0.002)
    loft("Helmet spine", [(-0.381, 0.026, 0.994, 1.073, 1.103, 0.013), (0.029, 0.075, 0.914, 1.033, 1.066, 0.026),
                          (0.505, 0.023, 0.838, 0.921, 0.957, 0.015)], graphite, 0.009)
    for side in (-1, 1):
        fin("Cheek armor", [(-0.941, 0.418), (-0.82, 0.721), (-0.312, 0.846), (0.124, 0.794),
                           (0.198, 0.554), (-0.193, 0.498)], side * 0.397, 0.117, orange, side * 0.076)
        for y in (-0.708, -0.61, -0.512, -0.414):
            fin("Cheek vent", [(y, 0.573), (y + 0.046, 0.573), (y + 0.105, 0.724), (y + 0.06, 0.724)],
                side * 0.465, 0.014, graphite, side * 0.076, 0.003, 0.418)
        fin("Temple spike", [(-0.88, 0.704), (-0.484, 0.927), (0.049, 1.074), (-0.115, 0.875),
                            (-0.604, 0.723)], side * 0.329, 0.078, graphite, side * 0.19)
        decal("Lightning flash", body, [(side * x, y) for x, y in
              [(0.039, 0.027), (0.241, 0.263), (0.122, 0.216), (0.272, 0.616), (0.193, 0.725),
               (0.045, 0.114), (0.141, 0.154)]], ivory)
        for y in (0.305, 0.461, 0.617):
            decal("Stripe", body, [(side * 0.211, y), (side * 0.309, y - 0.103),
                                   (side * 0.306, y - 0.039), (side * 0.204, y + 0.052)], ivory)
        flush_screw(body, side * 0.277, 0.033, steel, black)

        # Yellow side rails and open ladder supporting the transverse wing.
        x = side * 0.507
        fin("Sun rail", [(-0.357, 0.502), (-0.239, 0.839), (0.543, 1.008), (0.983, 1.071),
                        (1.288, 0.992), (1.184, 0.883), (0.631, 0.89), (0.17, 0.648)],
            x, 0.168, gold, side * 0.11, 0.019)
        fin("Rail recess", [(-0.231, 0.629), (-0.137, 0.803), (0.55, 0.952), (0.27, 0.833)],
            side * 0.598, 0.009, amber, side * 0.11, 0.002, 0.502)
        for y in (0.391, 0.497, 0.603):
            rail("Rail rib", (side * 0.463, y, 0.896 + y * 0.193),
                 (side * 0.631, y, 0.896 + y * 0.193), 0.032, 0.034, gold)
        rail("Wing support", (side * 0.32, 0.908, 0.67), (side * 0.523, 1.121, 1.032), 0.118, 0.149, graphite)
        rail("Crown prong", (side * 0.094, 0.48, 0.939), (side * 0.151, 1.081, 1.059), 0.055, 0.069, gold)
    box("Wing crossbar", (0, 0.737, 0.994), (0.681, 0.074, 0.047), gold, 0.012)
    plate("Sun wing", [(-0.667, 1.045), (-0.18, 0.969), (0.18, 0.969), (0.667, 1.045),
                       (0.571, 1.239), (0.192, 1.273), (0, 1.311), (-0.192, 1.273), (-0.571, 1.239)],
          1.008, 1.101, gold, 0.016)

    # Sweep a curved, tapered metal crest around the helmet from its center boss.
    for side in (-1, 1):
        arc = []
        widths = []
        for i in range(33):
            t = i / 32
            angle = 1.58 * t
            arc.append((side * 0.767 * sin(angle), -1.053 + 0.912 * (1 - cos(angle)), 0.782 + 0.25 * t))
            widths.append(0.226 * (1 - t ** 1.72))
        blade("Crescent crest", arc, widths, 0.139, silver, across=(0, 0, 1))
        for height in (0.031, -0.031):
            groove = []
            for i in range(3, 14):
                angle = 1.58 * i / 32
                groove.append((side * 0.815 * sin(angle), -0.141 - 0.96 * cos(angle),
                               0.782 + 0.25 * i / 32 + height))
            blade("Crest engraving", groove, [0.014] * len(groove), 0.013, steel, across=(0, 0, 1))
    tube("Crest boss", (0, -1.036, 0.791), 0.14, 0.18, silver, 20)
    tube("Crest seal", (0, -1.128, 0.791), 0.095, 0.026, steel, 8)
    tube("Crest gem", (0, -1.146, 0.791), 0.066, 0.021, gold, 8)


def phoenix():
    blue = material("Sapphire blue", "#1244b2", 0.25, 0.25, 0.3)
    navy = material("Midnight blue", "#121d49", 0.28, 0.32)
    white = material("Ivory enamel", "#f9f7ed", 0.19, 0.26, 0.2)
    silver = material("Silver vanes", "#b7becb", 0.67, 0.31)
    steel = material("Dark steel", "#626d7e", 0.62, 0.32)
    black = material("Carbon", "#141622", 0.23, 0.39)
    gold = material("Solar gold", "#e5aa2c", 0.62, 0.27, 0.18)
    orange = material("Flare enamel", "#fa682a", 0.21, 0.26)
    ruby = material("Ruby transfers", "#b51e23", 0.26, 0.29)
    lens = material("Jade glass", "#79e3c6", 0.28, 0.18, 0.36)
    chassis('talons', 0.793, (-0.618, 0.586), (silver, gold, steel), black, steel)

    # Articulated nose: a low split spearhead between a pair of folded cheek guards.
    box("Jaw carrier", (0, -0.994, 0.289), (0.882, 0.341, 0.267), black, 0.053)
    cylinder("Jaw pivot", (0, -1.184, 0.313), 0.191, 0.169, steel, vertices=16)
    point = [(-2.161, 0.016, 0.078, 0.083, 0.092, 0.01), (-1.868, 0.165, 0.089, 0.132, 0.168, 0.077),
             (-1.608, 0.19, 0.111, 0.186, 0.235, 0.119), (-1.24, 0.156, 0.157, 0.236, 0.303, 0.085)]
    lance = loft("Phoenix lance", point, silver, 0.012)
    gilding = decal("Gilded spear", point, [(0, -2.033), (0.032, -1.81), (0.111, -1.585), (0.072, -1.622),
                                  (0.077, -1.302), (-0.077, -1.302), (-0.072, -1.622),
                                  (-0.111, -1.585), (-0.032, -1.81)], gold, 0.007)
    spine = blade("Lance spine", [(0, -1.24, 0.304), (0, -1.56, 0.267), (0, -1.992, 0.138)],
                  [0.079, 0.059, 0], 0.042, gold)
    join_as("thrust_lance", [lance, gilding, spine])
    for side in (-1, 1):
        cylinder("Jaw hinge", (side * 0.254, -1.157, 0.313), 0.151, 0.29, silver, True, 16)
        cylinder("Hinge band", (side * 0.185, -1.157, 0.313), 0.156, 0.029, steel, True, 16, 0.004)
        knuckle = cylinder("Prong knuckle", (side * 0.254, -1.157, 0.313), 0.07, 0.34, gold, True, 12)
        prong = blade("Split prong", [(side * 0.237, -1.15, 0.286), (side * 0.305, -1.356, 0.265),
                                      (side * 0.264, -1.604, 0.196), (side * 0.144, -1.79, 0.135)],
                      [0.182, 0.141, 0.129, 0], 0.116, silver)
        join_as("snap_" + ("left" if side < 0 else "right"), [knuckle, prong])
        shield = [(-1.153, 0.198), (-1.137, 0.36), (-1.232, 0.557), (-1.505, 0.437),
                  (-1.687, 0.223), (-1.532, 0.096), (-1.218, 0.113)]
        def guard(name, shape, mat, offset, thickness):
            fin(name, shape, side * (0.647 + offset), thickness, mat, -side * 0.68,
                0.016 if not offset else 0, 0.10)
        guard("Silver shield", shield, silver, 0, 0.081)
        guard("Shield lining", inset(shield, 0.864), white, 0.043, 0.009)
        guard("Ember shield", inset(shield, 0.755), gold, 0.049, 0.009)
        guard("Lower plumage", [(-1.245, 0.204), (-1.426, 0.264), (-1.591, 0.222),
                                (-1.507, 0.168), (-1.292, 0.157)], ruby, 0.055, 0.008)
        guard("Upper plumage", [(-1.252, 0.478), (-1.46, 0.385), (-1.563, 0.281),
                                (-1.377, 0.321), (-1.41, 0.358), (-1.297, 0.353)], orange, 0.055, 0.008)
        for radius, offset, mat in ((0.074, 0.057, white), (0.051, 0.073, lens)):
            lathe("Shield lens", (side * 0.516, -1.322, 0.293), (side, 0, 0.68),
                  [(offset - 0.018, radius), (offset, radius), (offset + 0.009, radius * 0.87)], mat, 16)

    # Pearl beak with orange chevrons and three dark intake slots on each side.
    loft("Inner fairing", [(-1.219, 0.085, 0.429, 0.492, 0.551, 0.05),
                           (-0.67, 0.407, 0.401, 0.64, 0.751, 0.236),
                           (0.032, 0.46, 0.427, 0.772, 0.883, 0.311),
                           (0.967, 0.381, 0.452, 0.635, 0.698, 0.298)], navy)
    hood = [(-1.313, 0.047, 0.517, 0.541, 0.569, 0.031), (-1.059, 0.202, 0.503, 0.606, 0.706, 0.161),
            (-0.678, 0.346, 0.546, 0.701, 0.875, 0.269), (-0.319, 0.378, 0.63, 0.809, 0.995, 0.298),
            (0.089, 0.323, 0.705, 0.847, 1.048, 0.196)]
    loft("Ivory beak", hood, white, 0.016)
    decal("Golden beak", hood, [(0, -1.288), (0.067, -1.069), (0, -0.875), (-0.067, -1.069)], gold, 0.006)
    for side in (-1, 1):
        for i in range(3):
            x = 0.062 + i * 0.058
            y = -1.054 + i * 0.068
            decal("Triple intake", hood, [(side * x, y), (side * (x + 0.036), y + 0.037),
                                          (side * (x + 0.066), y + 0.185), (side * (x + 0.025), y + 0.14)], black, 0.005)
        for name, outline, mat, lift in [
            ("Orange blaze", [(0.042, -0.876), (0.246, -0.595), (0.261, -0.319), (0.219, -0.105),
                              (0.143, -0.061), (0.188, -0.319), (0.191, -0.495)], orange, 0.017),
            ("Gold keyline", [(0.027, -0.819), (0.172, -0.486), (0.118, -0.081),
                              (0.152, -0.183), (0.137, -0.503)], gold, 0.017),
            ("Blue border", [(0.046, -0.909), (0.257, -0.648), (0.275, -0.463),
                             (0.24, -0.63)], blue, 0.009)]:
            decal(name, hood, [(side * x, y) for x, y in outline], mat, lift)

    # A raised silver dorsal blade spans the gap above the dark center of the shell.
    box("Motor core", (0, 0.595, 0.694), (0.601, 0.93, 0.298), black, 0.05)
    for y in (0.282, 0.404, 0.526, 0.648, 0.77, 0.892):
        box("Cooling vane", (0, y, 0.846), (0.512, 0.038, 0.057), steel, 0.007)
    fin("Crest mount", [(-0.134, 0.853), (0.165, 1.045), (0.62, 1.154),
                        (0.722, 0.985), (0.406, 0.767)], 0, 0.193, navy, bevel=0.023)
    crest = [(-0.936, 0.749), (-0.626, 0.957), (-0.149, 1.141), (0.362, 1.294),
             (0.842, 1.351), (0.977, 1.309), (0.801, 1.146), (0.596, 1.095),
             (0.296, 1.099), (-0.122, 1.007), (-0.608, 0.877)]
    fin("Silver crown", crest, 0, 0.081, silver, bevel=0.019)
    for side in (-1, 1):
        fin("Crown bevel", [(-0.476, 0.98), (0.188, 1.178), (0.843, 1.291), (0.711, 1.194),
                            (0.375, 1.17), (0.087, 1.124)], side * 0.042, 0.004, steel, bevel=0)
        cylinder("Crest pin", (side * 0.093, 0.403, 1.002), 0.066, 0.043, silver, True, 12, 0.007)
        fin("Wing foundation", [(-1.052, 0.513), (-0.533, 0.786), (0.307, 0.918), (1.126, 0.748),
                                (0.927, 0.457), (-0.38, 0.454)], side * 0.394, 0.152, blue, side * 0.136)
        for i in range(3):
            # Staggered feather shells with inclined, layered inlays.
            start = (-1.087, -0.416, 0.075)[i]
            length = (1.018, 1.374, 1.272)[i]
            x = (0.427, 0.409, 0.36)[i]
            h = (0, 0.031, 0.011)[i]
            def feather(name, shape, material, offset, width):
                fin(name, [(start + y * length, z + h) for y, z in shape], side * (x + offset),
                    width, material, side * 0.305, 0.012 if not offset else 0, 0.48 + h)
            feather("Sapphire feather", [(0, 0.509), (0.197, 0.735), (0.601, 0.876), (0.853, 1.023),
                                         (0.927, 1.024), (0.898, 0.846), (1, 0.889), (0.984, 0.714),
                                         (0.545, 0.65), (0.199, 0.494)], blue, 0, 0.067)
            shape = [(0.157, 0.599), (0.244, 0.707), (0.632, 0.848), (0.872, 0.973),
                     (0.839, 0.795), (0.558, 0.738), (0.491, 0.683), (0.398, 0.687)]
            for scale, mat, offset in ((1.09, navy, 0.034), (1, white, 0.04), (0.862, orange if i else gold, 0.046)):
                feather("Flame feather", inset(shape, scale), mat, offset, 0.007)
        rail("Tail frame", (side * 0.267, 0.706, 0.64), (side * 0.441, 1.15, 0.794), 0.151, 0.121, blue)
        box("Tail light", (side * 0.266, 1.029, 0.564), (0.148, 0.091, 0.062), ruby, 0.015)


def tyrex():
    maroon = material("Garnet shell", "#681d2b", 0.28, 0.29, 0.24)
    red = material("Crimson ridges", "#8c2735", 0.31, 0.27)
    wine = material("Oxblood recess", "#451326", 0.23, 0.38)
    yellow = material("Horn yellow", "#ffb400", 0.19, 0.27, 0.3)
    ochre = material("Horn bevel", "#d67506", 0.38, 0.3)
    silver = material("Chrome spurs", "#c2cbd5", 0.68, 0.27)
    steel = material("Chain pins", "#707c89", 0.58, 0.33)
    graphite = material("Graphite armor", "#333946", 0.25, 0.33)
    black = material("Iron black", "#11121a", 0.21, 0.40)
    blue = material("Cobalt gasket", "#084280", 0.42, 0.25)
    cyan = material("Ion blue", "#00bcf6", 0.33, 0.15, 0.35)
    chassis('crusher', 0.864, (-0.518, 0.623), (black, silver, steel), black, steel)

    # Three toothed tracks return beneath the sloping jaw.
    loft("Lower jaw", [(-1.912, 0.374, 0.067, 0.128, 0.161, 0.283),
                       (-1.492, 0.509, 0.065, 0.196, 0.241, 0.328),
                       (-0.873, 0.431, 0.102, 0.348, 0.398, 0.34)], black)
    for y, z in ((-1.875, 0.153), (-1.056, 0.348)):
        cylinder("Track roller", (0, y, z), 0.089, 0.591, graphite, True, 16, 0.007)
    for i in range(8):
        y = -1.902 + 0.123 * i
        z = 0.164 + 0.029 * i
        cylinder("Chain link pin", (0, y, z), 0.029, 0.563, graphite, True, 10, 0.003)
        for x in (-0.178, 0, 0.178):
            link = box("Tread", (x, y, z + 0.028), (0.093, 0.126, 0.108), graphite, 0.013)
            link.rotation_euler.x = 0.232
            tooth = box("Track tooth", (x, y + 0.023, z + 0.092), (0.101, 0.052, 0.065), black, 0.008)
            tooth.rotation_euler.x = -0.255
    box("Throat", (0, -0.994, 0.491), (0.571, 0.25, 0.23), ochre, 0.033)
    for side in (-1, 1):
        plate("Jaw skid", [(side * x, y) for x, y in
              [(0.263, -1.919), (0.522, -1.848), (0.794, -1.511), (0.608, -1.046), (0.319, -1.064)]],
              0.058, 0.148, graphite, 0.036)
        jaw = [cylinder("Jaw pin", (side * 0.47, -0.9, 0.3), 0.085, 0.24, silver, vertices=12),
               fin("Mandible", [(-1.912, 0.113), (-1.682, 0.294), (-1.407, 0.457), (-0.864, 0.602),
                                (-0.906, 0.205), (-1.545, 0.108)], side * 0.471, 0.212, black, side * 0.212, 0.024),
               fin("Lower fang", [(-1.974, 0.092), (-1.888, 0.242), (-1.672, 0.357), (-1.468, 0.375),
                                  (-1.606, 0.265), (-1.789, 0.111)], side * 0.313, 0.113, yellow,
                   side * 0.273, 0.021)]
        for j in range(3):
            y = -1.671 + j * 0.085
            z = 0.26 + j * 0.049
            jaw.append(rail("Jaw slash", (side * 0.428, y, z), (side * 0.551, y + 0.052, z + 0.032),
                            0.034, 0.02, silver, 0.002))
        join_as("snap_" + ("left" if side < 0 else "right"), jaw)

    # The faceplate steps up from a narrow chin to a recessed blue V-shaped visor.
    face = [(-1.209, 0.056, 0.537, 0.57, 0.644, 0.036), (-1.041, 0.189, 0.529, 0.681, 0.774, 0.136),
            (-0.72, 0.382, 0.481, 0.811, 0.954, 0.268), (-0.163, 0.431, 0.426, 0.89, 1.083, 0.34),
            (0.561, 0.441, 0.433, 0.795, 0.996, 0.323), (1.079, 0.392, 0.444, 0.662, 0.807, 0.256)]
    loft("Tyrant mask", face, maroon, 0.027)
    for layer, offset, mat in (("Eye socket", 0.0, black), ("Visor rim", 0.018, blue), ("Visor", 0.036, cyan)):
        loft(layer, [(-1.199 + offset, 0.059, 0.635 + offset, 0.689, 0.823 - offset, 0.051),
                     (-1.018, 0.152 + offset, 0.735 + offset, 0.831, 0.874 - offset * 0.32, 0.147),
                     (-0.746, 0.332 + offset, 0.838 + offset, 0.944, 0.997, 0.289)], mat, 0.009)
    loft("Visor bridge", [(-1.213, 0.039, 0.658, 0.781, 0.791, 0.024),
                           (-1.178, 0.065, 0.673, 0.804, 0.827, 0.054),
                           (-1.061, 0.121, 0.781, 0.842, 0.861, 0.098)], cyan, 0.007)
    skull = [(-1.152, 0.055, 0.806, 0.827, 0.852, 0.037), (-0.902, 0.242, 0.869, 0.962, 1.017, 0.157),
             (-0.536, 0.361, 0.87, 1.02, 1.123, 0.231), (-0.105, 0.327, 0.847, 1.078, 1.169, 0.21),
             (0.561, 0.245, 0.788, 0.944, 1.042, 0.116)]
    loft("Brow", skull, maroon, 0.017)
    fin("Center ridge", [(-1.118, 0.849), (-0.626, 1.141), (-0.145, 1.197),
                         (0.222, 1.138), (-0.541, 1.05)], 0, 0.116, red, bevel=0.012)
    for i in range(3):
        box("Crown notch", (0, -0.307 + i * 0.145, 1.18 - abs(i - 1) * 0.016),
            (0.105, 0.071, 0.039), silver, 0.006)
    for side in (-1, 1):
        # Broad forked horns, yellow-edged shoulders and separate armor at the temples.
        # The two edges of the gold brow follow the step in the red forehead.
        brow = [((0.046, -1.087, 0.883), (0.119, -1.087, 0.87)),
                ((0.079, -0.912, 1.019), (0.277, -0.899, 0.967)),
                ((0.134, -0.649, 1.099), (0.367, -0.648, 1.037)),
                ((0.218, -0.435, 1.144), (0.393, -0.431, 1.124)),
                ((0.309, -0.213, 1.225), (0.394, -0.207, 1.236))]
        for (a, b), (c, d) in zip(brow, brow[1:]):
            panel("Golden brow", [(side * x, y, z) for x, y, z in (a, b, d, c)], yellow, 0.033)
        panel("Brow recess", [(side * x, y, z) for x, y, z in
              [(0.181, -0.811, 1.064), (0.248, -0.808, 1.047), (0.294, -0.69, 1.077),
               (0.228, -0.69, 1.095)]], ochre, 0.005)
        fin("Crown horn", [(-0.679, 1.013), (-0.375, 1.174), (-0.061, 1.431), (0.144, 1.521),
                           (0.201, 1.458), (0.117, 1.09), (0.333, 1.164), (0.112, 0.972), (-0.358, 0.959)],
            side * 0.316, 0.097, yellow, side * 0.148, 0.023)
        fin("Horn facet", [(-0.391, 1.094), (-0.021, 1.362), (-0.087, 1.176), (-0.189, 1.094)],
            side * 0.366, 0.007, ochre, side * 0.148, 0, 0.959)
        fin("Temple", [(-0.942, 0.496), (-0.826, 0.943), (-0.509, 1.062), (0.422, 1.102),
                       (0.892, 0.813), (0.59, 0.626), (-0.293, 0.573)], side * 0.438, 0.161, maroon,
            -side * 0.066, 0.027)
        fin("Temple lining", [(-0.732, 0.796), (-0.561, 0.952), (0.481, 1.027), (0.228, 0.916)],
            side * 0.52, 0.009, wine, -side * 0.066, 0, 0.496)
        for y in (-0.386, -0.256, -0.126):
            fin("Temple slash", [(y, 0.712), (y + 0.071, 0.72), (y + 0.182, 0.863), (y + 0.111, 0.857)],
                side * 0.526, 0.011, silver, -side * 0.066, 0, 0.496)
        rail("Shoulder stalk", (side * 0.453, -1.401, 0.311), (side * 0.642, -0.594, 0.698),
             0.179, 0.173, black, 0.021)
        shoulder = [(-1.199, 0.435), (-1.024, 0.774), (-0.641, 0.91), (-0.394, 0.946),
                    (-0.528, 0.658), (-0.906, 0.509)]
        fin("Shoulder blade", shoulder, side * 0.481, 0.164, maroon, side * 0.818, 0.018)
        fin("Yellow shoulder edge", [(-1.073, 0.714), (-1.042, 0.808), (-0.624, 0.964),
                                     (-0.382, 0.961), (-0.449, 0.902), (-0.739, 0.853)],
            side * 0.482, 0.189, yellow, side * 0.818, 0.012, 0.435)
        fin("Wing post", [(0.201, 0.69), (0.529, 1.186), (0.766, 1.44), (0.823, 1.092),
                          (1.187, 0.846), (0.831, 0.637)], side * 0.323, 0.097, yellow, side * 0.117)
        fin("Tail winglet", [(0.906, 0.865), (1.272, 0.979), (1.324, 1.264), (1.34, 0.831),
                             (1.061, 0.742)], side * 0.764, 0.052, maroon)
    loft("Rear airbox", [(0.32, 0.301, 0.857, 1.041, 1.096, 0.19),
                         (1.168, 0.417, 0.548, 0.742, 0.824, 0.282)], wine)
    for y in (0.501, 0.613, 0.725, 0.837):
        box("Exhaust rib", (0, y, 1.207 - 0.321 * y), (0.362, 0.039, 0.043), black, 0.005)
    plate("Sawtail", [(-0.787, 1.022), (-0.323, 0.893), (0, 0.987), (0.323, 0.893), (0.787, 1.022),
                      (0.766, 1.281), (0.453, 1.163), (0.233, 1.299), (0, 1.169),
                      (-0.233, 1.299), (-0.453, 1.163), (-0.766, 1.281)], 0.816, 0.901, yellow, 0.017)


def saw(name, center, radius, teeth, surfaces):
    """Flat circular saw with hooked teeth. Its node turns around the upright axis in the browser."""
    blade_metal, hub_metal, dark = surfaces
    outline = []
    for i in range(teeth):
        a = 2 * pi * i / teeth
        step = 2 * pi / teeth
        for turn, reach in ((0.0, 0.74), (0.22, 1.0), (0.45, 0.86), (0.82, 0.73)):
            angle = a + turn * step
            outline.append((radius * reach * cos(angle), radius * reach * sin(angle)))
    count = len(outline)
    vertices = [(x, y, z) for z in (-0.028, 0.028) for x, y in outline]
    faces = [tuple(reversed(range(count))), tuple(range(count, count * 2))]
    faces += [(i, (i + 1) % count, (i + 1) % count + count, i + count) for i in range(count)]
    disc = mesh_object(name, vertices, faces, blade_metal)
    disc.location = center
    x, y, z = center
    parts = [disc,
             cylinder(name, (x, y, z + 0.034), radius * 0.56, 0.018, hub_metal, vertices=24, bevel=0.004),
             cylinder(name, (x, y, z + 0.052), radius * 0.2, 0.03, dark, vertices=12, bevel=0.004)]
    for i in range(6):
        a = i * pi / 3
        parts.append(cylinder(name, (x + cos(a) * radius * 0.38, y + sin(a) * radius * 0.38, z + 0.047),
                              radius * 0.07, 0.012, dark, vertices=8, bevel=0))
    join_as(name, parts)


def mantis():
    green = material("Mantis jade", "#139149", 0.34, 0.25, 0.34)
    moss = material("Deep moss", "#0b5230", 0.3, 0.33)
    lime = material("Lime flare", "#9ee52f", 0.18, 0.28, 0.25)
    yellow = material("Sun flare", "#ffd320", 0.18, 0.28, 0.25)
    silver = material("Claw silver", "#cdd3dd", 0.7, 0.27)
    steel = material("Turbine steel", "#737e8e", 0.62, 0.33)
    black = material("Mantis carbon", "#131720", 0.22, 0.4)
    brass = material("Saw brass", "#d2a94f", 0.72, 0.3, 0.15)
    bronze = material("Saw bronze", "#8d6b2f", 0.65, 0.36)
    glass = material("Blue canopy", "#1566e0", 0.3, 0.14, 0.5)
    chassis('turbine', 0.806, (-0.475, 0.63), (silver, steel, black), black, steel)

    # Pointed hood with a raised canopy.
    box("Nose carrier", (0, -0.99, 0.31), (0.74, 0.36, 0.24), black, 0.05)
    hood = [(-1.56, 0.05, 0.33, 0.37, 0.41, 0.022), (-1.15, 0.27, 0.38, 0.55, 0.68, 0.12),
            (-0.70, 0.41, 0.43, 0.69, 0.88, 0.19), (-0.18, 0.45, 0.45, 0.79, 1.02, 0.25),
            (0.52, 0.43, 0.44, 0.75, 0.93, 0.29), (1.08, 0.35, 0.45, 0.62, 0.73, 0.21)]
    loft("Jade hood", hood, green, 0.018)
    canopy = [(-0.55, 0.05, 0.86, 0.93, 0.95, 0.025), (-0.17, 0.19, 0.95, 1.08, 1.18, 0.09),
              (0.23, 0.17, 0.95, 1.07, 1.15, 0.085), (0.50, 0.06, 0.9, 0.95, 0.97, 0.03)]
    loft("Canopy", canopy, glass, 0.012)
    loft("Canopy frame", [(-0.60, 0.075, 0.84, 0.91, 0.925, 0.05), (-0.17, 0.23, 0.93, 1.02, 1.05, 0.15),
                          (0.23, 0.21, 0.93, 1.01, 1.04, 0.14), (0.56, 0.085, 0.88, 0.92, 0.94, 0.05)], black, 0.008)
    for side in (-1, 1):
        # Flame tongues rising from the nose, lime outside and yellow inside.
        for outline, surface, lift in (
            ([(0.02, -1.49), (0.11, -1.31), (0.17, -1.17), (0.06, -1.24)], yellow, 0.014),
            ([(0.03, -1.13), (0.17, -0.93), (0.19, -0.72), (0.11, -0.86)], lime, 0.012),
            ([(0.08, -1.08), (0.15, -0.95), (0.155, -0.82), (0.12, -0.93)], yellow, 0.02),
            ([(0.06, -0.69), (0.19, -0.5), (0.24, -0.21), (0.15, -0.4)], lime, 0.012),
            ([(0.10, -0.62), (0.17, -0.5), (0.2, -0.32), (0.15, -0.45)], yellow, 0.02),
        ):
            decal("Hood flame", hood, [(side * x, y) for x, y in outline], surface, lift)
        # Compound eyes on the cheeks.
        for radius, offset, surface in ((0.095, 0.0, black), (0.072, 0.022, yellow), (0.03, 0.042, black)):
            lathe("Mantis eye", (side * 0.3, -1.04, 0.56), (side * 0.75, -0.4, 0.5),
                  [(offset - 0.02, radius), (offset, radius), (offset + 0.018, radius * 0.55)], surface, 16)

        # Swept head crest: two tall horns and their lime edges.
        fin("Crest horn", [(-0.83, 0.80), (-0.34, 1.17), (0.16, 1.42), (0.62, 1.58), (0.36, 1.33),
                           (0.20, 1.14), (-0.20, 0.95)], side * 0.235, 0.075, green, side * 0.33, 0.014)
        fin("Crest edge", [(-0.55, 1.03), (0.13, 1.385), (0.55, 1.55), (0.10, 1.31)],
            side * 0.278, 0.012, lime, side * 0.33, 0, 0.80)
        fin("Cheek fang", [(-1.47, 0.34), (-1.02, 0.66), (-0.62, 0.70), (-0.83, 0.52), (-1.16, 0.38)],
            side * 0.42, 0.085, moss, side * 0.3, 0.016)

        # Side armour with layered flames.
        shell = [(-0.86, 0.43), (-0.38, 0.77), (0.34, 0.86), (0.88, 0.98), (1.24, 1.15), (1.02, 0.79),
                 (1.27, 0.68), (0.86, 0.47), (-0.46, 0.40)]
        fin("Side shell", shell, side * 0.45, 0.13, green, side * 0.19, 0.022)
        for flame, surface, offset in (
            ([(-0.62, 0.49), (-0.19, 0.70), (0.33, 0.73), (0.80, 0.92), (0.52, 0.66), (0.93, 0.69),
              (0.45, 0.53), (-0.2, 0.47)], lime, 0.072),
            ([(-0.42, 0.52), (-0.08, 0.64), (0.30, 0.66), (0.60, 0.78), (0.37, 0.59), (0.62, 0.59),
              (0.22, 0.52)], yellow, 0.081),
        ):
            fin("Side flame", flame, side * (0.45 + offset), 0.01, surface, side * 0.19, 0, 0.40)

        # Mantis wings spread above the tail.
        wing = [(0.35, 0.88), (0.77, 1.21), (1.33, 1.42), (1.17, 1.13), (1.30, 1.0), (0.83, 0.81)]
        fin("Leaf wing", wing, side * 0.34, 0.05, moss, side * 0.6, 0.012)
        fin("Wing vein", [(0.55, 1.0), (0.80, 1.17), (1.24, 1.36), (0.86, 1.11)],
            side * 0.372, 0.012, lime, side * 0.6, 0, 0.81)

        # Silver claws curl around the saws.
        claw = [cylinder("Claw joint", (side * 0.24, -1.12, 0.36), 0.1, 0.16, steel, vertices=12),
                blade("Claw arm", [(side * 0.24, -1.12, 0.36), (side * 0.60, -1.38, 0.39), (side * 0.90, -1.66, 0.33),
                                   (side * 0.93, -1.93, 0.24), (side * 0.78, -2.12, 0.13)],
                      [0.19, 0.2, 0.16, 0.11, 0], 0.12, silver),
                blade("Claw barb", [(side * 0.74, -1.51, 0.42), (side * 1.01, -1.53, 0.45), (side * 1.17, -1.72, 0.38)],
                      [0.14, 0.09, 0], 0.07, silver)]
        join_as("snap_" + ("left" if side < 0 else "right"), claw)
        rail("Saw arm", (side * 0.3, -1.05, 0.33), (side * 0.53, -1.76, 0.27), 0.13, 0.09, steel, 0.018)
        cylinder("Saw bearing", (side * 0.53, -1.78, 0.255), 0.09, 0.07, black, vertices=16)
        saw("saw_" + ("left" if side < 0 else "right"), (side * 0.53, -1.78, 0.155), 0.385, 14, (brass, bronze, black))

        # Twin exhaust turbines at the tail.
        tube("Exhaust", (side * 0.25, 1.09, 0.52), 0.13, 0.42, steel)
        tube("Exhaust lip", (side * 0.25, 1.29, 0.52), 0.15, 0.06, silver)
        tube("Exhaust mouth", (side * 0.25, 1.315, 0.52), 0.095, 0.03, black)

    fin("Nose ridge", [(-1.45, 0.41), (-0.95, 0.83), (-0.55, 0.91), (-0.72, 0.79), (-1.13, 0.64)],
        0, 0.07, silver, bevel=0.012)
    plate("Rear shield", [(-0.34, 0.72), (0.34, 0.72), (0.42, 1.14), (0, 1.02), (-0.42, 1.14)],
          0.66, 0.74, moss, 0.018)


GEARS = {"lincah": skyfang, "genta": vortex, "nadi": raijin, "phoenix": phoenix, "tyrex": tyrex,
         "mantis": mantis}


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
