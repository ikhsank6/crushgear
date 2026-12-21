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
        modifier.segments = bpy.context.scene.get("edge_segments", 2)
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
        # Linked wheel pairs already share an axle-aligned mesh. Preserve their mirrored instances.
        if obj.type == "MESH" and obj.data.users == 1:
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    groups = {}
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH" and not obj.animation_data and not obj.name.startswith(
                ("spin_", "saw_", "thrust_", "drill_", "snap_")):
            groups.setdefault(obj.data.materials[0].name, []).append(obj)
    for objects in groups.values():
        bpy.ops.object.select_all(action="DESELECT")
        for obj in objects:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = objects[0]
        if len(objects) > 1:
            bpy.ops.object.join()
    # All links must play as a single clip, including when the GLB is viewed outside the game.
    options = {}
    if name == "tyrex":
        options.update(export_animation_mode='ACTIVE_ACTIONS', export_nla_strips_merged_animation_name='chain_jaw')
    bpy.ops.export_scene.gltf(filepath=str(target), export_format="GLB", **options)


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

    if style == 'tiger':
        turned("Bearing", [(-.18,.18), (-.16,.244), (-.125,.255)], dark, 16)
        turned("Cast silver bell", [(-.15,.25), (-.14,.28), (-.105,.28), (-.09,.265),
                                    (.09,.211), (.115,.189)], plastic, 16)
        turned("Hub", [(.102,.19), (.124,.18), (.132,.15)], dark, 16)
        turned("Axle", [(.124,.092), (.22,.08), (.254,.04)], trim, 10)
        for i in range(8):
            a = i * pi / 4
            def point(offset, r):
                return (x + side * offset, y + cos(a) * r, z + sin(a) * r)
            parts.append(rail("Rib", point(-.107,.266), point(.106,.2), .026, .026, plastic, 0))
            if i % 2 == 0:
                parts.append(lathe("Gold claw", point(.093,.123), axis,
                                   [(0,.079), (.055,.082), (.096,.065), (.266,.021), (.274,.012)], trim, 8))
    elif style == 'lance':
        # A rounded four-lobe casting, with a tapered flat-sided tooth on the axle.
        turned("Backing collar", [(-0.19, 0.19), (-0.181, 0.225), (-0.145, 0.249)], trim)
        turned("Rolled lip", [(-0.181, 0.228), (-0.172, 0.264), (-0.152, 0.271),
                              (-0.131, 0.262), (-0.122, 0.24)], plastic, 40)
        steps = 48
        verts = []
        for offset, radius in [(-0.151, 0.24), (-0.125, 0.253), (0.103, 0.253),
                               (0.128, 0.251), (0.15, 0.234), (0.158, 0.217)]:
            for i in range(steps):
                a = i * 2 * pi / steps
                r = radius - 0.017 * cos(4 * a) - 0.004 * cos(8 * a)
                verts.append((side * offset, r * cos(a), r * sin(a)))
        faces = [tuple(range(steps))]
        for ring in range(len(verts) // steps - 1):
            for i in range(steps):
                u, v = ring * steps + i, ring * steps + (i + 1) % steps
                faces.append((u, v, v + steps, u + steps))
        faces.append(tuple(range(len(verts) - steps, len(verts))))
        shell = mesh_object("Scalloped ivory drum", verts, faces, plastic)
        shell.location = center
        for face in shell.data.polygons:
            face.use_smooth = len(face.vertices) == 4
        parts.append(shell)
        for i in range(4):
            a = i * pi / 2
            # Counterbores in the end of the casting and the four short rim tabs.
            p = (x + side * 0.155, y + 0.157 * cos(a), z + 0.157 * sin(a))
            parts.append(lathe("Recess lip", p, axis, [(0, 0.051), (0.011, 0.047), (0.011, 0.035),
                                                       (0.005, 0.029)], plastic, 16))
            parts.append(lathe("Recess", p, axis, [(0.004, 0.031), (0.006, 0.03)], dark, 12))
            r = 0.234
            rim = box("Cast lug", (x + side * 0.127, y + r * cos(a), z + r * sin(a)),
                      (0.077, 0.034, 0.086), plastic, 0.008)
            rim.rotation_euler.x = a
            parts.append(rim)
        turned("Spindle boss", [(0.149, 0.115), (0.176, 0.113), (0.205, 0.094)], trim, 12)
        turned("Tooth collar", [(0.188, 0.096), (0.205, 0.098), (0.224, 0.089)], plastic, 12)
        parts.append(blade("Chisel point", [(x + side * t, y, z) for t in (0.202, 0.39, 0.493)],
                           [0.193, 0.172, 0.024], 0.136, plastic, across=(0, 1, 0)))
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
        # Silver radial casting with four open-sided blades, mirrored on the other axle.
        turned("Wheel seat", [(-0.176, 0.19), (-0.15, 0.254), (-0.11, 0.266),
                              (0.106, 0.25), (0.158, 0.229), (0.168, 0.211)], plastic, 32)
        turned("Wheel shadow", [(0.164, 0.201), (0.18, 0.19)], dark)
        turned("Solar boss", [(0.173, 0.128), (0.204, 0.12), (0.268, 0.055)], trim, 8)
        for offset in (-0.107, -0.072, -0.037, -0.002, 0.033, 0.068):
            r = 0.26 - 0.065 * offset
            turned("Casting line", [(offset, r - 0.006), (offset + 0.005, r), (offset + 0.01, r - 0.006)], plastic, 24)
        for i in range(4):
            a = 0.32 + i * pi / 2
            dy, dz = cos(a), sin(a)
            rib = box("Axial rib", (x, y + 0.247 * dy, z + 0.247 * dz),
                      (0.297, 0.036, 0.095), plastic, 0.008)
            rib.rotation_euler.x = a
            parts.append(rib)

            def tooth(name, profile, width):
                verts = []
                for axial, inside, outside, taper in profile:
                    chamfer = min(0.021, (outside - inside) * 0.29)
                    for r, w in ((inside, 0), (inside + chamfer, width), (outside - chamfer, width * 0.5),
                                 (outside, 0), (outside - chamfer, -width * 0.5), (inside + chamfer, -width)):
                        verts.append((x + side * axial, y + dy * r - dz * w * taper, z + dz * r + dy * w * taper))
                last = len(verts) - 6
                faces = [tuple(range(6)), tuple(range(last, last + 6))]
                for row in range(0, last, 6):
                    for j in range(6):
                        k = row + (j + 1) % 6
                        faces.append((row + j, k, k + 6, row + j + 6))
                parts.append(mesh_object(name, verts, faces, trim))

            tooth("Raptor claw", [(0.133, 0.048, 0.236, 1), (0.228, 0.06, 0.247, 1),
                                  (0.306, 0.106, 0.239, 0.91), (0.444, 0.134, 0.224, 0.79),
                                  (0.664, 0.176, 0.184, 0.035)], 0.066)
            tooth("Inset barb", [(0.192, 0.042, 0.166, 0.84), (0.276, 0.054, 0.118, 0.86),
                                 (0.372, 0.054, 0.064, 0.045)], 0.047)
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
    return join_as("spin_" + label, parts)


def chassis(style, axle_x, axle_y, surfaces, frame, steel):
    shared_drum = None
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
            center = (side * axle_x, y, 0.28)
            if shared_drum is None:
                wheel = drum(label + "_" + end, center, side, style, *surfaces)
                if style in ('lance', 'talons', 'tiger'):
                    shared_drum = wheel
            else:
                wheel = shared_drum.copy()
                wheel.name = "spin_" + label + "_" + end
                wheel.location = center
                wheel.scale.x = -side
                bpy.context.collection.objects.link(wheel)
        for y in (-0.86, 0.86):
            cylinder("Case screw", (side * 0.475, y, 0.32), 0.037, 0.03, steel, True, 6, 0.004)


def marking(name, points, paint, outward=(0, 0, 1)):
    # Single visible face for printed details. Keep the front visible on both flanks.
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], [tuple(range(len(points)))])
    mesh.update()
    if mesh.polygons[0].normal.dot(Vector(outward)) < 0:
        mesh.flip_normals()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return finish(obj, name, paint)


def disc(x, y, w, h, sides=14):
    return [(x + cos(a * 2 * pi / sides) * w, y + sin(a * 2 * pi / sides) * h) for a in range(sides)]


# Side transfers use the same plane as their moulded backing, including the rake and flare.
def side_panel(s, name, outline, x_at, depth, paint, bevel=0.009):
    obj = fin(name, outline, 0, depth, paint, bevel=bevel)
    for vertex in obj.data.vertices:
        vertex.co.x += s * (x_at(vertex.co.y, vertex.co.z) - depth / 2)

    def sticker(points, ink, layer=1):
        return marking(name + " transfer", [(s * (x_at(y, z) + 0.002 * layer), y, z) for y, z in points],
                       ink, (s, 0, 0))
    return sticker


def lettering(s, word, y, z, width, height, slope, x_at, ink, lift=0.011):
    bpy.ops.object.text_add()
    text = bpy.context.object
    text.data.body = word
    text.data.align_x = 'CENTER'
    text.data.align_y = 'CENTER'
    text.data.resolution_u = 2
    text.data.offset = 0.017
    bpy.ops.object.convert(target='MESH')
    label = bpy.context.object
    w, h, _ = label.dimensions
    for vertex in label.data.vertices:
        u, v, _ = vertex.co
        py = y + s * u * width / w
        pz = z + v * height / h + slope * (py - y)
        vertex.co = (s * (x_at(py, pz) + lift), py, pz)
    finish(label, word, ink)


def finish_painted_model():
    # These models use materials and vertex colours, so they need no UV maps.
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH":
            if obj.data.has_custom_normals and not obj.name.startswith(("spin_", "thrust_")):
                obj.data.shade_smooth()
            for layer in list(obj.data.uv_layers):
                obj.data.uv_layers.remove(layer)


def skyfang(black=False):
    if black:
        # Crisp, single-facet mould lines on the dark edition. Both variants use the same hardpoints.
        bpy.context.scene["edge_segments"] = 1
        shell = material("Obsidian lacquer", "#16171f", 0.47, 0.27, 0.3)
        canopy = material("Smoked crystal", "#292733", 0.54, 0.204, 0.36)
        trim = material("Carbon trim", "#090a11", 0.32, 0.35)
        roller = material("Black chrome rollers", "#171821", 0.52, 0.28, 0.16)
        mask = material("Satin graphite", "#34333f", 0.43, 0.38)
        wing_ink = material("Matte wing insert", "#1f2029", 0.09, 0.65)
    else:
        shell = material("Cobalt metallic ABS", "#0f399d", 0.45, 0.272, 0.31)
        canopy = material("Sapphire enamel", "#0d50bd", 0.47, 0.237, 0.35)
        trim = material("Midnight blue trim", "#0b1752", 0.28, 0.315, 0.15)
        wing_ink = canopy
    frame = material("Graphite frame", "#161822", 0.21, 0.36)
    white = material("Pearl white", "#f6f4ed", 0.26, 0.34, 0.22)
    if not black:
        mask = white
        roller = material("Ivory rollers", "#d3d3d0", 0.58, 0.314, 0.18)
    steel = material("Pewter", "#a4aab0", 0.68, 0.32)
    silver = material("Honed silver", "#cbced1", 0.77, 0.29, 0.16)
    gunmetal = material("Tempered steel", "#525563", 0.65, 0.34)
    gold = material("Antique brass", "#886522", 0.74, 0.308)
    ruby = material("Garnet", "#990c1b", 0.36, 0.37, 0.13)
    if black:
        jewel = glow("Ice blue lens", "#008fc4", 0.53)
        red = material("Crimson transfer", "#b51620", 0.24, 0.316)
    else:
        red = material("Vermilion", "#d82b16", 0.23, 0.33)
        flame = material("Fire enamel", "#ffffff", 0.19, 0.335)
        colors = flame.node_tree.nodes.new("ShaderNodeVertexColor")
        colors.layer_name = "Flame"
        flame.node_tree.links.new(colors.outputs["Color"],
                                  flame.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
        jewel = material("Sea glass", "#329eae", 0.38, 0.175, 0.37)
    chassis('lance', 0.779, (-0.563, 0.637), (roller, mask if black else silver, trim if black else gunmetal),
            frame, gunmetal if black else steel)

    # The sword, lower spine and engraved plates all move on one slide.
    box("Slide housing", (0, -1.012, 0.277), (0.711, 0.38, 0.244), frame, 0.036)
    spine = [(-2.305, 0.017, 0.125, 0.146, 0.158, 0.011), (-2.047, 0.121, 0.105, 0.156, 0.178, 0.095),
             (-1.701, 0.142, 0.105, 0.164, 0.18, 0.125), (-0.916, 0.127, 0.128, 0.18, 0.211, 0.102)]
    sword = [loft("Sword backbone", spine, trim if black else gunmetal, 0.009)]
    blade_outline = [(-2.348, 0.009, 0.153, 0.166, 0.176, 0.005), (-2.078, 0.123, 0.146, 0.173, 0.211, 0.079),
                     (-1.802, 0.148, 0.15, 0.183, 0.229, 0.117), (-1.647, 0.208, 0.15, 0.191, 0.239, 0.151),
                     (-1.571, 0.143, 0.164, 0.206, 0.244, 0.104), (-0.968, 0.143, 0.182, 0.245, 0.283, 0.107)]
    if black:
        # A narrow black sword with two exposed steel grinds and a recessed central fuller.
        blade_outline = [(-2.398, 0.008, 0.121, 0.158, 0.172, 0.004),
                         (-2.091, 0.119, 0.108, 0.176, 0.219, 0.071),
                         (-1.771, 0.126, 0.119, 0.194, 0.239, 0.086),
                         (-1.658, 0.158, 0.121, 0.201, 0.247, 0.101),
                         (-1.534, 0.121, 0.134, 0.207, 0.252, 0.087),
                         (-0.968, 0.126, 0.175, 0.244, 0.283, 0.096)]
    sword.append(loft("Honed sword", blade_outline, shell if black else silver, 0.006))
    for s in (-1, 1):
        if black:
            def bevel_line(section, fraction):
                y, w, _, edge, ridge, flat = section
                return (s * (w + (flat - w) * fraction), y, edge + (ridge - edge) * fraction + 0.002)

            for start, end in zip(blade_outline, blade_outline[1:]):
                sword.append(marking("Hollow grind", [bevel_line(start, 0.22), bevel_line(end, 0.22),
                                      bevel_line(end, 0.81), bevel_line(start, 0.81)], steel))
            for stroke in [[(0.004, -2.326), (0.045, -2.091), (0.023, -2.091)],
                           [(0.023, -2.091), (0.045, -2.091), (0.054, -1.797), (0.03, -1.847)],
                           [(0.0, -1.823), (0.075, -1.687), (0.063, -1.681), (0.0, -1.776)],
                           [(0.029, -1.587), (0.067, -1.553), (0.065, -1.106), (0.041, -1.118)]]:
                sword.append(marking("Blade channel", [(s * x, y, top_z(blade_outline, y) + 0.004)
                                                       for x, y in stroke], gunmetal))
            continue
        for mark, color, lift in (
            ([(0.017, -2.209), (0.093, -1.889), (0.105, -1.709), (0.065, -1.765)], steel, 0.003),
            ([(0.013, -2.147), (0.044, -2.013), (0.084, -1.81), (0.021, -1.865)], white, 0.006),
            ([(0.0, -1.836), (0.145, -1.652), (0.089, -1.667), (0, -1.766)], steel, 0.004),
            ([(0.0, -1.79), (0.107, -1.65), (0, -1.706)], white, 0.008),
            ([(0.061, -1.587), (0.086, -1.567), (0.086, -1.096), (0.061, -1.111)], gunmetal, 0.004),
        ):
            sword.append(marking("Blade engraving", [(s * x, y, top_z(blade_outline, y) + lift)
                                                      for x, y in mark], color))
        sword.append(rail("Blade rib", (s * 0.043, -1.54, 0.249), (s * 0.043, -1.045, 0.28),
                           0.023, 0.018, steel, 0.004))
    for size, paint, height in ((0.046, gunmetal, 0.007), (0.03, trim if black else silver, 0.011)):
        sword.append(marking("Blade stamp", [(x, y, top_z(blade_outline, y) + height) for x, y in
                                               disc(0, -1.616, size, size * 1.24, 4)], paint))
    join_as("thrust_sword", sword)

    # Curved guards on cast hinges.
    def shield_x(y, z):
        return 0.518 + 0.119 * (y + 1.31) - 0.39 * (z - 0.24)

    guard = [(-1.041, 0.209), (-1.06, 0.351), (-1.146, 0.468), (-1.216, 0.499),
             (-1.359, 0.449), (-1.521, 0.365), (-1.677, 0.24), (-1.782, 0.113),
             (-1.611, 0.085), (-1.428, 0.089), (-1.229, 0.124), (-1.103, 0.158)]
    if black:
        guard = [(-1.04, 0.179), (-1.074, 0.367), (-1.177, 0.469), (-1.331, 0.434),
                 (-1.545, 0.314), (-1.797, 0.092), (-1.598, 0.086), (-1.297, 0.115)]
    for s in (-1, 1):
        cylinder("Guard hinge", (s * 0.196, -1.173, 0.309), 0.163, 0.112, gold, vertices=24, bevel=0.016)
        cylinder("Hinge boss", (s * 0.196, -1.173, 0.378), 0.109, 0.056, gold, vertices=12, bevel=0.006)
        rail("Guard fork", (s * 0.178, -1.129, 0.31), (s * 0.443, -1.225, 0.304), 0.119, 0.119, gold, 0.014)
        if black:
            cover = side_panel(s, "Black cheek", guard, shield_x, 0.079, shell, 0.015)
            cover(inset(guard, 0.865), gunmetal)
            cover(inset(guard, 0.816), trim, 2)
            cover([(-1.105, 0.245), (-1.193, 0.412), (-1.33, 0.378), (-1.516, 0.284),
                   (-1.704, 0.133), (-1.435, 0.178)], silver, 3)
            cover([(-1.317, 0.395), (-1.354, 0.368), (-1.419, 0.166), (-1.391, 0.171)], mask, 4)
            cover([(-1.116, 0.226), (-1.364, 0.17), (-1.312, 0.216)], ruby, 5)
            continue
        cover = side_panel(s, "Silver cheek", guard, shield_x, 0.087, silver, 0.018)
        cover(inset(guard, 0.863), gunmetal)
        cover(inset(guard, 0.811), gold, 2)
        cover(inset(guard, 0.772), ruby, 3)
        cover([(-1.16, 0.298), (-1.226, 0.436), (-1.368, 0.38), (-1.53, 0.286),
               (-1.636, 0.188), (-1.417, 0.237)], red, 4)
        cover([(-1.23, 0.422), (-1.382, 0.362), (-1.55, 0.264), (-1.371, 0.35)], silver, 5)
        cover([(-1.172, 0.322), (-1.324, 0.256), (-1.571, 0.208), (-1.381, 0.226),
               (-1.345, 0.143), (-1.347, 0.22), (-1.194, 0.28)], trim, 5)
        cover([(-1.312, 0.401), (-1.343, 0.247), (-1.382, 0.228)], trim, 5)
        for k, (radius, ink) in enumerate(((0.048, frame), (0.034, steel), (0.026, jewel))):
            cover(disc(-1.356, 0.247, radius, radius), ink, 6 + k)
        cover(disc(-1.363, 0.257, 0.008, 0.008), white, 9)
        side_panel(s, "Brass lining", inset(guard, 0.922),
                   lambda y, z: shield_x(y, z) - 0.08, 0.013, gold)
    cylinder("Blade lock", (0, -1.174, 0.403), 0.171, 0.087, gold, vertices=24, bevel=0.015)
    cylinder("Blade lock ring", (0, -1.174, 0.446), 0.141, 0.031, gunmetal, vertices=24, bevel=0.005)

    # A common slope keeps the chevrons, jewel and visor seated on the nose.
    def crown_z(y):
        return 1.18 + 0.465 * y

    def mask_x(y, z):
        return 0.555 + 0.38 * y - 0.49 * (z - 0.7)

    cowl = [(-1.398, 0.023, 0.476, 0.507, crown_z(-1.398), 0.011),
            (-1.204, 0.151, 0.469, 0.541, crown_z(-1.204), 0.107),
            (-1.035, 0.2, 0.476, 0.605, crown_z(-1.035), 0.179),
            (-0.702, 0.249, 0.548, 0.76, crown_z(-0.702), 0.226),
            (-0.315, 0.315, 0.561, 0.89, 0.965, 0.271),
            (-0.035, 0.338, 0.556, 0.981, 1.022, 0.253),
            (0.14, 0.367, 0.512, 0.924, 0.992, 0.219)]
    loft("Graphite nose fairing" if black else "Pearl nose fairing", cowl, mask, 0.014)
    chin = [(y + 0.016, w * 0.967, lo - 0.035, lo, lo + 0.051, hi * 0.92)
            for y, w, lo, mid, top, hi in cowl]
    loft("Recessed lower fairing", chin, trim, 0.011)

    def print_nose(name, points, ink, lift=0.006):
        return marking(name, [(x, y, crown_z(y) + lift) for x, y in points], ink)

    brow = [(0, -1.353), (0.099, -1.15), (0.143, -0.975), (0, -0.934),
            (-0.143, -0.975), (-0.099, -1.15)]
    for i, paint in enumerate((silver, trim, red) if black else (gunmetal, silver, trim)):
        print_nose("Beak outline", inset(brow, 1 - i * 0.064), paint, 0.006 + i * 0.003)
    # The jewel follows the nose plane, including the bevel on its bezel.
    normal = Vector((0, -0.465, 1)).normalized()
    origin = (0, -1.155, crown_z(-1.155))
    lathe("Lens socket", origin, normal, [(0.008, 0.064), (0.019, 0.064), (0.025, 0.054)], frame)
    lathe("Lens rim", origin, normal, [(0.022, 0.055), (0.029, 0.053), (0.029, 0.044)], steel)
    lathe("Ice beacon" if black else "Crimson beacon", origin, normal,
          [(0.027, 0.045), (0.038, 0.039), (0.046, 0.023)], jewel if black else red)
    if black:
        print_nose("Crown dart", [(0, -1.078), (-0.145, -0.95), (0, -0.884), (0.145, -0.95)], trim, 0.015)
        print_nose("Arrow edge", [(0, -1.046), (-0.108, -0.953), (0, -1.033), (0.108, -0.953)], steel, 0.017)

    # Raised canopy with separate transfers conforming to its facets.
    visor = [(-0.934, 0.012, 0.725, 0.744, 0.762, 0.006),
             (-0.746, 0.153, 0.807, 0.851, 0.909, 0.029),
             (-0.515, 0.243, 0.9, 0.957, 1.05, 0.062),
             (-0.279, 0.293, 0.954, 1.03, 1.148, 0.093),
             (-0.127, 0.306, 0.967, 1.066, 1.176, 0.094),
             (0.035, 0.296, 0.968, 1.068, 1.169, 0.083),
             (0.173, 0.205, 0.954, 1.018, 1.079, 0.049)]
    if black:
        visor = [(y, w, base, edge, top, flat * 0.44) for y, w, base, edge, top, flat in visor]
    loft("Smoked cockpit" if black else "Blue cockpit", visor, canopy, 0.022)
    for s in (-1, 1):
        def shoulder(index, t):
            y, width, _, z, top, flat = visor[index]
            return (s * (flat + t * (width - flat)), y, top + t * (z - top) + 0.007)

        # Break the feather graphic at the same stations as the canopy.
        flashes = [(0.79, 0.82), (0.56, 0.86), (0.53, 0.85), (0.23, 0.77),
                   (0.035, 0.46), (0.808, 0.837)]
        if black:
            flashes = [(0.96, 0.98), (0.61, 0.81), (0.72, 0.89), (0.57, 0.91),
                       (0.174, 0.74), (0.73, 0.756)]
            marking("Cockpit dart", [shoulder(2, 0.61), shoulder(2, 0.795), shoulder(3, 0.385)], red)
            marking("Visor glint", [shoulder(1, 0.03), shoulder(2, 0.21), shoulder(2, 0.265)], steel)
        for k in range(1, len(visor) - 1):
            left, right = flashes[k - 1]
            next_left, next_right = flashes[k]
            marking("Crimson lightning" if black else "Pearl lightning", [shoulder(k, left), shoulder(k, right),
                                        shoulder(k + 1, next_right), shoulder(k + 1, next_left)], red if black else white)
        tip = Vector(shoulder(2, 0.27)).lerp(Vector(shoulder(1, 0.27)), 0.105)
        marking("Visor slit", [shoulder(2, 0.018), shoulder(2, 0.335), tip], trim)
        print_nose("Beak pinstripe", [(s * x, y) for x, y in
                   [(0.06, -1.265), (0.164, -0.96), (0.096, -0.918), (0.152, -0.96)]],
                   red if black else gunmetal, 0.005)

        # Cut-out side armour surrounds a recessed air duct.
        vent = [(-0.979, 0.502), (-0.657, 0.646), (-0.431, 0.738), (-0.379, 0.565),
                (-0.737, 0.457)]
        inlet = side_panel(s, "Side intake", vent, lambda y, z: mask_x(y, z) - 0.049, 0.097, trim)
        inlet(inset(vent, 0.863), frame)
        inlet([(-0.882, 0.509), (-0.539, 0.622), (-0.553, 0.59), (-0.745, 0.504)], shell, 2)
        armour = [(-1.242, 0.511), (-1.008, 0.486), (-0.853, 0.588), (-0.493, 0.708),
                  (-0.58, 0.58), (-0.784, 0.499), (-0.752, 0.43), (-0.411, 0.521),
                  (-0.046, 0.801), (0.054, 1.017), (0.028, 1.066), (-0.719, 0.763), (-1.078, 0.607)]
        cheek = side_panel(s, "Carbon side mask" if black else "Pearl side mask", armour, mask_x, 0.049, trim, 0.008)
        # Inset along the winding contour to preserve the concave vent.
        enamel = [(-1.183, 0.523), (-1.003, 0.505), (-0.846, 0.603), (-0.463, 0.733),
                  (-0.575, 0.57), (-0.765, 0.492), (-0.743, 0.45), (-0.413, 0.54),
                  (-0.059, 0.812), (0.039, 1.018), (0.023, 1.046), (-0.718, 0.749), (-1.072, 0.593)]
        if black:
            cheek(enamel, steel)
            cheek(inset(enamel, 0.978), mask, 2)
        else:
            cheek(enamel, white)
        cheek([(-0.762, 0.64), (-0.136, 0.877), (0.012, 1.01),
               (-0.14, 0.888), (-0.718, 0.664)], gunmetal, 3 if black else 2)
        lettering(s, "CG-01S", -0.319, 0.861, 0.337, 0.059, 0.4, mask_x, red if black else frame, 0.008)
        for y, z in [(-0.727, 0.483), (-0.552, 0.534), (-0.421, 0.573), (-0.074, 0.95)]:
            cheek(disc(y, z, 0.01, 0.01, 10), gunmetal, 4)
        cheek([(-1.17, 0.525), (-0.995, 0.624), (-0.909, 0.659), (-1.065, 0.52)], red if black else trim, 3)
        cheek([(-1.027, 0.515), (-0.866, 0.681), (-0.763, 0.724), (-0.949, 0.546)], red if black else trim, 3)
        # Small swept canards cross the body diagonally above the front wheels.
        fin("Wing socket", [(-0.471, 0.536), (-0.34, 0.665), (0.102, 0.841), (0.829, 0.726),
                            (0.809, 0.538), (-0.012, 0.484)], s * 0.414, 0.085, trim, s * 0.047)
        rail("Wing spar", (s * 0.391, -0.203, 0.651), (s * 0.624, -0.191, 0.67),
             0.117, 0.079, shell, 0.013)
        wing = [(0.388, -0.557), (0.533, -0.493), (0.886, -0.121), (0.87, 0.131),
                (0.547, 0.03), (0.405, -0.146)]

        def wing_plane(outline, lift):
            return [(s * (0.453 + (x - 0.4) * 0.78), -0.507 + (y + 0.557) * 0.76,
                     0.82 - 0.27 * (x - 0.45) + 0.407 * (y + 0.08) + lift) for x, y in outline]

        panel("Swept winglet", wing_plane(wing, -0.048), shell, 0.048, 0.011)
        marking("Winglet rebate", wing_plane(inset(wing, 0.916), 0.003), trim)
        marking("Winglet panel", wing_plane(inset(wing, 0.855), 0.005), wing_ink)
        for i in range(2):
            if black:
                dy = i * 0.102
                bars = [(0.477, -0.436 + dy), (0.653, -0.254 + dy), (0.851, -0.12 + dy),
                        (0.85, -0.065 + dy), (0.63, -0.21 + dy), (0.476, -0.368 + dy)]
                marking("Silver chevron", wing_plane(bars, 0.009), white)
                continue
            dy = i * 0.087
            groove = [(0.506, -0.426 + dy), (0.635, -0.259 + dy), (0.809, -0.121 + dy),
                      (0.79, -0.169 + dy), (0.65, -0.3 + dy)]
            panel("Canard groove", wing_plane(groove, 0.006), trim, 0.008, 0.003)
        marking("Wingtip socket", wing_plane([(0.618, -0.039), (0.816, -0.007), (0.822, 0.068)],
                                              0.01), trim)
        for x, y, ink in ((0.77, 0.018, jewel if black else red), (0.716, -0.003, silver)):
            panel("Wingtip bolt", wing_plane(disc(x, y, 0.018, 0.017), 0.013), ink, 0.008, 0.002)

        # Staggered fins carry a red-to-gold transfer. Vertex colours follow the flame tips.
        vane = [(0, 0.49), (0.074, 0.734), (0.154, 0.857), (0.304, 0.923), (0.39, 1.105),
                (0.72, 1.178), (0.792, 0.975), (1.011, 0.951), (0.897, 0.783),
                (0.752, 0.651), (0.43, 0.529), (0.178, 0.479)]
        plume = [(0.063, 0.534), (0.158, 0.66), (0.281, 0.798), (0.371, 0.928),
                 (0.428, 1.058), (0.662, 1.111), (0.664, 1.045), (0.642, 0.981),
                 (0.592, 0.926), (0.513, 0.88), (0.418, 0.835), (0.556, 0.862),
                 (0.668, 0.888), (0.775, 0.886), (0.737, 0.825), (0.673, 0.772),
                 (0.589, 0.742), (0.357, 0.691), (0.471, 0.691), (0.632, 0.703),
                 (0.585, 0.65), (0.512, 0.614), (0.408, 0.585), (0.248, 0.559)]
        for start, stretch, x, rise in ((0.383, 0.95, 0.431, 0.062), (-0.193, 0.761, 0.529, 0)):
            def profile(points):
                return [(start + y * stretch, z + rise) for y, z in points]

            def fin_x(y, z):
                return x + 0.062 * (z - 0.55 - rise) + 0.068 * y

            if black:
                swept = vane[:4] + [(0.386, 1.118), (0.738, 1.222), (0.768, 0.963),
                                    (1.046, 1.016)] + vane[8:]
                transfer = side_panel(s, "Raked tail", profile(swept), fin_x, 0.066, shell, 0.012)
                transfer(profile(inset(swept, 0.927)), trim)
                transfer(profile(plume), mask, 2)
                # Trace each edge to keep a constant red keyline, even inside the flame forks.
                outline = profile(plume)
                for a, b in zip(outline, outline[1:] + outline[:1]):
                    v = (Vector(b) - Vector(a)).normalized() * 0.007
                    n = Vector((-v.y, v.x))
                    transfer([Vector(a) - v + n, Vector(b) + v + n, Vector(b) + v - n, Vector(a) - v - n],
                             red, 3)
                continue
            transfer = side_panel(s, "Flame vane", profile(vane), fin_x, 0.069, shell, 0.012)
            transfer(profile(inset(vane, 0.931)), trim)
            transfer(profile(plume), silver, 2)
            paint = transfer(profile(inset(plume, 0.929)), flame, 3)
            gradient = paint.data.color_attributes.new(name="Flame", type='FLOAT_COLOR', domain='POINT')
            for vertex in paint.data.vertices:
                t = max(0, min(1, (vertex.co.z - rise - 0.553) / 0.467))
                gradient.data[vertex.index].color = (0.86 - 0.22 * t, 0.017 + 0.57 * (1 - t)**2, 0.005, 1)

        box("Rear hinge", (s * 0.329, 0.594, 0.633), (0.107, 0.924, 0.314), frame, 0.022)
        box("Rear rail", (s * 0.332, 0.641, 0.796), (0.085, 0.834, 0.06), trim, 0.01)
        box("Tail lamp bezel", (s * 0.295, 1.036, 0.438), (0.258, 0.149, 0.121), frame, 0.023)
        box("Tail lamp", (s * 0.295, 1.112, 0.44), (0.19, 0.05, 0.066), ruby, 0.009)
        rail("Bridge pillar", (s * 0.326, 0.877, 0.756), (s * 0.421, 1.018, 0.928),
             0.117, 0.134, shell, 0.01)
        for y in (0.32, 0.746):
            cylinder("Deck bolt", (s * 0.331, y, 0.824), 0.026, 0.014, gunmetal, vertices=8, bevel=0.003)
    box("Rear motor", (0, 0.607, 0.576), (0.603, 0.98, 0.307), frame, 0.032)
    if black:
        # The open truss and V braces are visible through the gap between the swept fins.
        box("Deep intake", (0, 0.56, 0.742), (0.574, 0.78, 0.035), trim, 0.007)
        for y in (0.368, 0.722, 0.887):
            box("Intake crossbar", (0, y, 0.82), (0.619, 0.042, 0.047), mask, 0.005)
        for s in (-1, 1):
            rail("Deck truss", (s * 0.274, 0.235, 0.825), (-s * 0.158, 0.921, 0.825), 0.047, 0.048, mask, 0.006)
            rail("Inner grille", (s * 0.131, 0.197, 0.827), (0, 0.42, 0.827), 0.045, 0.048, mask, 0.005)
        box("Intake spine", (0, 0.523, 0.835), (0.045, 0.298, 0.047), mask, 0.005)
    else:
        cylinder("Fan ring", (0, 0.543, 0.735), 0.259, 0.046, gunmetal, vertices=36, bevel=0.009)
        cylinder("Air intake", (0, 0.543, 0.765), 0.232, 0.021, frame, vertices=36, bevel=0.006)
        for i in range(10):
            a = i * pi / 5
            vane = [(r * cos(a + t), 0.543 + r * sin(a + t), z) for r, t, z in
                    [(0.054, 0.09, 0.781), (0.223, 0.44, 0.802), (0.227, 0.61, 0.774), (0.061, 0.33, 0.774)]]
            panel("Fan blade", vane, gunmetal, 0.012)
        cylinder("Fan cap", (0, 0.543, 0.79), 0.074, 0.047, frame, vertices=18, bevel=0.008)
        cylinder("Fan bolt", (0, 0.543, 0.815), 0.033, 0.012, steel, vertices=6, bevel=0.002)
        for y in (0.34, 0.74):
            box("Motor brace", (0, y, 0.812), (0.602, 0.043, 0.038), frame, 0.007)
    box("Tail bridge", (0, 1.013, 0.934), (0.951, 0.216, 0.086), shell, 0.018)
    box("Bridge inset", (0, 1.015, 0.977), (0.712, 0.164, 0.01), trim, 0.005)
    bpy.ops.object.text_add(location=(0, 1.015, 0.984))
    logo = bpy.context.object
    logo.data.body = "CRUSH GEAR"
    logo.data.align_x = 'CENTER'
    logo.data.align_y = 'CENTER'
    logo.data.shear = 0.23
    logo.data.offset = 0.001
    logo.data.size = 0.088
    logo.data.resolution_u = 2
    bpy.ops.object.convert(target='MESH')
    finish(bpy.context.object, "Bridge lettering", red if black else silver)
    box("Canopy backplate", (0, 0.146, 0.862), (0.672, 0.046, 0.236), trim, 0.018)
    for z in (0.819, 0.879, 0.939):
        box("Cabin vents", (0, 0.174, z), (0.52, 0.045, 0.029), frame, 0.007)
    for z in (0.493, 0.548, 0.603, 0.658):
        box("Exhaust slots", (0, 1.098, z), (0.394, 0.026, 0.022), gunmetal, 0.006)
    finish_painted_model()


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
    bpy.context.scene["edge_segments"] = 1
    blue = material("Cobalt pearl", "#092da9", 0.44, 0.245, 0.42)
    edge = material("Blue facet", "#2653ce", 0.48, 0.23, 0.38)
    navy = material("Midnight wing", "#101944", 0.35, 0.33)
    silver = material("Satin silver", "#adb4c1", 0.70, 0.29, 0.18)
    bright = material("Blade edge", "#eef2fb", 0.58, 0.245)
    steel = material("Folded steel", "#666e81", 0.74, 0.29)
    black = material("Intake shadow", "#090b19", 0.10, 0.52)
    gold = material("Anodised gold", "#e7b732", 0.69, 0.25, 0.19)
    amber = material("Yellow enamel", "#ffc024", 0.28, 0.28)
    orange = material("Tail flame", "#f35a15", 0.28, 0.28)
    ruby = material("Ruby lacquer", "#b00e28", 0.37, 0.22, 0.52)
    scarlet = material("Ruby facet", "#ec2336", 0.28, 0.24, 0.31)
    burgundy = material("Claret rim", "#520f20", 0.32, 0.32)
    jade = material("Jade lens", "#008859", 0.42, 0.17, 0.48)
    chassis('talons', 0.759, (-0.304, 0.448), (silver, gold, steel), black, steel)

    # The sword slides through a fixed guide. Leave enough blade inside it for the full stroke.
    box("Scabbard", (0, -0.839, 0.26), (0.51, 0.39, 0.25), steel, 0.038)
    box("Scabbard throat", (0, -1.03, 0.26), (0.363, 0.045, 0.195), black, 0.013)
    sword = [(-2.39, 0.009, 0.095, 0.103, 0.109, 0.006),
             (-2.058, 0.144, 0.097, 0.145, 0.198, 0.042),
             (-1.925, 0.098, 0.117, 0.164, 0.206, 0.044),
             (-1.254, 0.127, 0.173, 0.227, 0.294, 0.055),
             (-1.141, 0.148, 0.177, 0.257, 0.329, 0.07),
             (-0.818, 0.15, 0.18, 0.26, 0.335, 0.07)]
    weapon = [loft("Falcon lance", sword, silver, 0.005),
              blade("Gilded fuller", [(0, -0.848, 0.337), (0, -1.146, 0.34), (0, -1.922, 0.211),
                                      (0, -2.069, 0.209), (0, -2.35, 0.122)],
                    [0.143, 0.155, 0.017, 0.125, 0.002], 0.04, gold)]
    for side in (-1, 1):
        for a, b in zip(sword, sword[1:]):
            outline = [(side * sec[1], sec[0], sec[3] + 0.002) for sec in (a, b)]
            outline += [(side * (sec[1] * 0.65 + sec[5] * 0.35), sec[0],
                         sec[3] * 0.65 + sec[4] * 0.35 + 0.002) for sec in (b, a)]
            weapon.append(marking("Honed edge", outline, bright))
        weapon.append(blade("Point channel", [(side * 0.143, -2.06, 0.132),
                                               (side * 0.016, -2.358, 0.109)],
                            [0.034, 0.006], 0.012, steel, (0, 0, 1)))
    join_as("thrust_lance", weapon)

    # The two red-and-gold bucklers hinge independently of the sword.
    for s, label in ((-1, "left"), (1, "right")):
        cylinder("Silver hinge", (s * 0.267, -0.835, 0.289), 0.134, 0.251, steel, True, 16, 0.013)
        pivot = cylinder("Jaw pin", (s * 0.294, -0.911, 0.289), 0.097, 0.285, gold, True, 12, 0.008)
        parts = [pivot, rail("Cheek arm", (s * 0.28, -0.899, 0.278), (s * 0.316, -1.159, 0.192),
                             0.13, 0.128, silver, 0.012)]
        shield = [(-1.291, 0.158), (-1.254, 0.302), (-1.178, 0.439), (-1.046, 0.564),
                  (-0.849, 0.613), (-0.722, 0.507), (-0.689, 0.29), (-0.766, 0.118),
                  (-0.951, 0.077), (-1.109, 0.086)]

        def cheek_x(y, z):
            return 0.563 + (y + 0.91) * 0.42 - (z - 0.29) * 0.245

        sticker = side_panel(s, "Cheek shield", shield, cheek_x, 0.096, silver, 0.015)
        parts.append(bpy.context.object)
        parts.append(sticker(inset(shield, 0.85), burgundy))
        parts.append(sticker(inset(shield, 0.78), ruby, 2))
        parts.append(sticker([(-1.212, 0.256), (-1.094, 0.419), (-0.874, 0.544),
                              (-0.789, 0.473), (-0.874, 0.386)], scarlet, 3))
        wing = [(-1.19, 0.237), (-1.038, 0.355), (-1.031, 0.457), (-0.983, 0.479),
                (-0.978, 0.443), (-0.942, 0.463), (-0.938, 0.498), (-0.891, 0.522),
                (-0.889, 0.467), (-0.855, 0.484), (-0.851, 0.511), (-0.813, 0.473),
                (-0.827, 0.388), (-0.946, 0.351)]
        for shape in (wing, [(y, 0.212 - (z - 0.237) * 0.43 + (y + 1.19) * 0.238) for y, z in wing]):
            parts.append(sticker(inset(shape, 1.05), burgundy, 4))
            parts.append(sticker(shape, gold, 5))
        parts.append(sticker([(-1.276, 0.176), (-0.727, 0.39), (-0.709, 0.285)], silver, 6))
        parts.append(sticker([(-1.238, 0.185), (-0.899, 0.296), (-0.899, 0.318)], ruby, 7))
        axis = (s, -0.42, 0.245)
        origin = (s * cheek_x(-0.917, 0.308), -0.917, 0.308)
        for r, t, mat in ((0.08, 0.016, steel), (0.067, 0.027, bright), (0.046, 0.038, jade)):
            parts.append(lathe("Jade medallion", origin, axis, [(t - 0.016, r), (t, r), (t + 0.012, r * 0.79)], mat, 16))
        guard = join_as("snap_" + label, parts)
        guard.location.y += 0.076

    # Dark recessed helmet under the open silver grille.
    loft("Helmet liner", [(-0.875, 0.043, 0.392, 0.432, 0.495, 0.025),
                          (-0.693, 0.086, 0.366, 0.698, 0.788, 0.051),
                          (-0.295, 0.313, 0.395, 0.824, 0.996, 0.216),
                          (-0.114, 0.397, 0.412, 0.96, 1.094, 0.241),
                          (0.207, 0.402, 0.426, 0.91, 1.023, 0.238),
                          (0.885, 0.321, 0.437, 0.608, 0.702, 0.255)], black, 0.014)
    for s in (-1, 1):
        def mask(u, v, layer=0):
            return (s * (0.029 + 0.338 * u + 0.017 * v + layer * 0.71),
                    -0.899 + 0.507 * u + 0.128 * v - layer * 0.54,
                    0.459 + 0.158 * u + v * (0.361 + 0.037 * u) + layer * 0.2)

        def frame(name, u0, u1, v0, v1, mat, layer=0):
            pts = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
            verts = [mask(u, v, d) for d in (layer - 0.045, layer) for u, v in pts]
            mesh_object(name, verts, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5),
                                       (2, 3, 7, 6), (3, 0, 4, 7)], mat, 0.005)

        frame("Recessed grille", 0, 1, 0, 1, black, -0.042)
        frame("Lower jaw", 0, 1, 0, 0.155, silver)
        frame("Visor rim", 0, 1, 0.838, 1, bright)
        for left, right in ((0, 0.117), (0.32, 0.439), (0.598, 0.713), (0.851, 1)):
            frame("Faceplate rib", left, right, 0.15, 0.848, silver)
        # Convex crimson lenses share the sloped upper edge of the mask.
        eye = [mask(0.005, 1.006, 0.012), mask(0.963, 1.006, 0.012),
               (s * 0.353, -0.139, 1.124), (s * 0.224, -0.213, 1.168),
               (s * 0.084, -0.393, 1.083)]
        panel("Visor gasket", eye, burgundy, 0.025, 0.006)
        center = Vector((s * 0.222, -0.432, 1.058))
        rim = [Vector(v) + Vector((0, 0, 0.027)) for v in eye]
        for i, p in enumerate(rim):
            q = rim[(i + 1) % len(rim)]
            marking("Faceted eye", [p, q, center], scarlet if i in (1, 2) else ruby, (s, -1, 1))
        for i in (0, 1):
            p, q = rim[i], rim[i + 1]
            up = Vector((s * 0.004, -0.004, 0.003))
            marking("White eye chevron", [p.lerp(center, 0.11) + up, q.lerp(center, 0.11) + up,
                                          q.lerp(center, 0.394 if i == 0 else 0.166) + up,
                                          p.lerp(center, 0.168 if i == 0 else 0.394) + up], bright, (s, -1, 1))
        panel("Temple armour", [mask(0.94, 0.06), mask(0.94, 0.94), (s * 0.341, -0.166, 1.124),
                                 (s * 0.404, 0.031, 0.747)], steel, 0.025)

    # Continuous central ridge, from the pointed beak to the split silver crest.
    keel = [(-1.017, 0.013, 0.415, 0.45, 0.476, 0.006),
            (-0.896, 0.041, 0.418, 0.538, 0.591, 0.011),
            (-0.763, 0.061, 0.573, 0.839, 0.917, 0.016),
            (-0.451, 0.083, 0.847, 1.069, 1.142, 0.021),
            (-0.148, 0.085, 1.032, 1.21, 1.285, 0.018),
            (0.315, 0.068, 1.116, 1.323, 1.411, 0.011),
            (0.714, 0.052, 1.251, 1.398, 1.461, 0.009),
            (1.141, 0.005, 1.523, 1.53, 1.539, 0.003)]
    loft("Silver fire crest", keel, silver, 0.007)
    blade("Gold beak", [(0, -1.015, 0.457), (0, -0.92, 0.595), (0, -0.78, 0.899)],
          [0, 0.036, 0.008], 0.03, gold)
    blade("Crown highlight", [(0, y, z + 0.003) for y, _, _, _, z, _ in keel[2:]],
          [0.03, 0.041, 0.039, 0.027, 0.022, 0.001], 0.018, bright)
    fin("Lower crest spur", [(0.222, 1.113), (0.594, 1.156), (1.106, 1.398),
                             (0.662, 1.309), (0.346, 1.289)], 0, 0.055, steel, bevel=0.004)
    fin("Crown support", [(-0.05, 0.974), (0.132, 1.186), (0.663, 1.268),
                          (0.509, 0.885)], 0, 0.134, navy, bevel=0.011)
    for y in (0.481, 0.592, 0.703, 0.814):
        box("Jet exhaust", (0, y, 0.954 - (y - 0.481) * 0.5), (0.546, 0.045, 0.068), steel, 0.009)
    for s in (-1, 1):
        outline = [(s * x, y, z) for x, y, z in [(0.082, -0.355, 1.121), (0.068, 0.317, 1.375),
                                                 (0.051, 0.721, 1.414), (0.013, 1.063, 1.512),
                                                 (0.055, 0.627, 1.283), (0.074, 0.038, 1.17)]]
        marking("Crest bevel", outline, steel, (s, 0, 0))
        cylinder("Crest pin", (s * 0.069, 0.271, 1.061), 0.051, 0.021, silver, True, 12, 0.005)
        side_panel(s, "Blue underwing", [(-0.89, 0.449), (-0.48, 0.85), (0.019, 0.977),
                                        (0.733, 0.879), (1.094, 0.733), (0.897, 0.472), (-0.57, 0.362)],
                   lambda y, z: 0.429 + 0.06 * z, 0.116, navy)
        # The high, very thin blue horns frame the mask. Their tips lean away from the visor.
        horn = [(-0.938, 0.498), (-0.927, 0.609), (-0.69, 0.769), (-0.436, 1.007),
                (-0.248, 1.239), (0.167, 1.435), (0.093, 1.126), (0.258, 1.176),
                (-0.072, 0.787), (-0.346, 0.612), (-0.621, 0.589)]
        def horn_x(y, z):
            return 0.383 + (z - 0.46) * 0.67 - (y + 0.99) * 0.269
        horn_paint = side_panel(s, "Swept face horn", horn, horn_x, 0.048, blue, 0.007)
        horn_paint([(-0.909, 0.573), (-0.71, 0.706), (-0.469, 0.927), (-0.248, 1.14),
                    (0.114, 1.388), (-0.22, 1.121), (-0.442, 0.898), (-0.712, 0.678)], edge)
        horn_paint([(-0.882, 0.535), (-0.662, 0.68), (-0.353, 0.89), (-0.148, 1.072),
                    (-0.226, 0.926), (-0.034, 1.054), (-0.313, 0.766), (-0.596, 0.629)], amber)
        # Long side feather and short upper spur have independent relief and paint.
        wing = [(-0.54, 0.474), (-0.352, 0.666), (-0.013, 0.849), (0.244, 1.061),
                (0.257, 0.965), (0.481, 1.225), (1.278, 1.352), (1.065, 1.094),
                (1.352, 1.201), (1.095, 0.886), (0.633, 0.722), (0.451, 0.576),
                (0.177, 0.557), (-0.101, 0.472)]
        paint = side_panel(s, "Phoenix wing", wing,
                           lambda y, z: 0.539 + (z - 0.5) * 0.22 - (y + 0.5) * 0.145,
                           0.063, blue, 0.009)
        paint([(-0.445, 0.509), (-0.076, 0.741), (0.194, 0.984), (0.207, 0.898),
               (0.573, 1.153), (0.432, 0.864), (0.114, 0.649), (-0.094, 0.564)], amber)
        paint([(0.368, 1.025), (0.509, 1.174), (1.162, 1.299), (1.006, 1.044),
               (0.506, 0.815), (0.681, 1.09)], orange)
        paint([(0.39, 0.769), (0.988, 1.042), (1.227, 1.137), (1.042, 0.948),
               (0.576, 0.755)], edge)
        paint([(0.464, 0.79), (1.165, 1.093), (1.033, 0.978), (0.638, 0.784)], amber, 2)
        # Low swept vanes above the axles, distinct from the upright wings.
        shard = [(-0.638, 0.455), (-0.284, 0.596), (0.373, 0.77), (1.157, 0.939),
                 (0.819, 0.708), (0.477, 0.533), (0.194, 0.429)]
        paint = side_panel(s, "Lower wing", shard, lambda y, z: 0.56 + 0.175 * (z - 0.53),
                           0.061, edge, 0.008)
        paint([(-0.432, 0.472), (-0.139, 0.59), (0.516, 0.751), (1.024, 0.886),
               (0.797, 0.749), (0.391, 0.571), (0.19, 0.489)], gold)
        paint([(-0.132, 0.551), (0.437, 0.69), (0.774, 0.774), (0.424, 0.648)], bright, 2)
        # Split spine over the black engine, under the crown.
        panel("Dorsal vane", [(s * 0.09, -0.348, 1.077), (s * 0.346, -0.115, 1.086),
                              (s * 0.377, 0.623, 0.959), (s * 0.135, 0.495, 1.084)],
              navy, 0.04, 0.005)
        panel("Fire inlay", [(s * 0.151, -0.213, 1.138), (s * 0.298, 0.003, 1.124),
                             (s * 0.309, 0.266, 1.098), (s * 0.201, 0.1, 1.129)],
              orange, 0.009)
        rail("Rear brace", (s * 0.367, 0.186, 0.773), (s * 0.272, 1.028, 0.901),
             0.117, 0.122, blue)
        panel("Tail cover", [(s * 0.069, 0.122, 1.006), (s * 0.321, 0.052, 0.952),
                             (s * 0.355, 0.855, 0.894), (s * 0.129, 1.074, 0.915)],
              blue, 0.052, 0.008)
        marking("Upper flame", [(s * x, y, 1.072 - y * 0.099 - x * 0.066) for x, y in
                [(0.141, 0.264), (0.27, 0.459), (0.307, 0.796), (0.158, 0.975),
                 (0.228, 0.71), (0.149, 0.783)]], amber)
        box("Tail lamp", (s * 0.284, 0.988, 0.43), (0.189, 0.098, 0.071), ruby, 0.009)
    finish_painted_model()


def cutter_link(name, enamel, black, graphite, pin, edge):
    # A whole crossbar shares one material and one draw call, including its three black teeth.
    parts = [cylinder("Chain pin", (0, 0, 0), 0.019, 0.493, pin, True, 10, 0.002)]
    for x in (-0.171, 0, 0.171):
        parts.append(box("Link", (x, 0, 0.004), (0.119, 0.097, 0.043), graphite, 0.009))
        parts.append(fin("Cutter", [(-0.033, 0.019), (-0.03, 0.047), (-0.044, 0.072),
                                    (0.005, 0.064), (0.041, 0.019)], x, 0.102, black, bevel=0.004))
        parts.append(fin("Cutting edge", [(-0.044, 0.066), (-0.045, 0.074), (-0.019, 0.07),
                                          (-0.021, 0.063)], x, 0.103, edge, bevel=0.001))
    for part in parts:
        tint = part.data.materials[0].diffuse_color
        paint = part.data.color_attributes.new(name="Finish", type='FLOAT_COLOR', domain='POINT')
        for point in paint.data:
            point.color = tint
        part.data.materials[0] = enamel
    return join_as(name, parts)


def jaw_chain(black, graphite, steel, ochre):
    """Three rows of cutters moving over the nose, around the tip and back under the jaw."""
    front, rear = Vector((0, -1.84, 0.18)), Vector((0, -1.045, 0.349))
    radius = 0.084
    axis = (rear - front).normalized()
    slope = atan2(axis.z, axis.y)
    span = (rear - front).length
    half = span + pi * radius
    rail("Chain guide", front, rear, 0.491, 0.116, black)
    for center in (front, rear):
        cylinder("Track roller", center, 0.06, 0.583, graphite, True, 20, 0.005)
    # Leave the full arc of the return sprocket clear under the mask.
    box("Throat", (0, -0.994, 0.564), (0.611, 0.25, 0.09), ochre, 0.017)
    for side in (-1, 1):
        box("Throat side", (side * 0.278, -0.993, 0.457), (0.055, 0.246, 0.19), ochre, 0.014)
        offset = Vector((side * 0.27, 0, 0))
        rail("Guide cheek", front + offset, rear + offset, 0.038, 0.096, graphite)

    enamel = material("Hardened chain", "#ffffff", 0.48, 0.31)
    colors = enamel.node_tree.nodes.new("ShaderNodeVertexColor")
    colors.layer_name = "Finish"
    enamel.node_tree.links.new(colors.outputs["Color"], enamel.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
    # Four brass pins make the travel readable even at speeds close to the display refresh rate.
    master = cutter_link("chain_00", enamel, black, graphite, ochre, steel)
    regular = cutter_link("chain_01", enamel, black, graphite, steel, graphite)

    scene = bpy.context.scene
    scene.render.fps = 30
    scene.frame_start, scene.frame_end = 0, 96
    count = 20
    for i in range(count):
        link = master if i % 5 == 0 else regular
        if i >= 2:
            link = bpy.data.objects.new(f"chain_{i:02d}", link.data)
            bpy.context.collection.objects.link(link)
        for frame in range(scene.frame_end + 1):
            # Each half consists of one straight run and a half-turn. Keep angles continuous at the seam.
            turn, distance = divmod((frame / scene.frame_end + i / count) * 2 * half, half)
            sign = -1 if turn % 2 else 1
            pivot = rear if sign < 0 else front
            angle = slope + turn * pi + max(0, distance - span) / radius
            normal = Vector((0, -sin(angle), cos(angle)))
            link.location = pivot + axis * (sign * max(0, span - distance)) + normal * radius
            link.rotation_euler.x = angle
            link.keyframe_insert(data_path="location", frame=frame)
            link.keyframe_insert(data_path="rotation_euler", index=0, frame=frame)
    scene.frame_set(0)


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

    jaw_chain(black, graphite, steel, ochre)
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


def onyx():
    """Black armour, a sliding spear with twin rollers and two sizes of claw drum."""
    black = material("Obsidian lacquer", "#0d0d13", 0.32, 0.255, 0.31)
    edge = material("Graphite ridges", "#202029", 0.47, 0.315, 0.19)
    iron = material("Blue gunmetal", "#3a424d", 0.64, 0.285, 0.18)
    rubber = material("Recesses and tires", "#09090d", 0.05, 0.63)
    red = material("Vermilion enamel", "#b22a10", 0.48, 0.39, 0.08)
    wine = material("Burgundy transfers", "#301c21", 0.31, 0.46)
    bronze = material("Burnished border", "#9c584a", 0.53, 0.325)
    silver = material("Satin nickel", "#bfc4cb", 0.54, 0.29)
    ivory = material("Printed lettering", "#f3e4d7", 0.09, 0.45)

    def mirror_pair(label, pieces):
        # One GLB mesh, two independent axle pivots. All rotations are local to the axle.
        right = join_as("spin_" + label + "_right", pieces)
        left = right.copy()
        left.name = "spin_" + label + "_left"
        left.location.x *= -1
        left.scale.x = -1
        bpy.context.collection.objects.link(left)
        return left, right

    # A narrow black spear passes between the rollers. Its raised silver dart meets the axle.
    spear = [(-2.08, 0.019, 0.07, 0.095, 0.108, 0.009), (-1.58, 0.229, 0.069, 0.168, 0.373, 0.079),
             (-1.46, 0.243, 0.081, 0.204, 0.412, 0.113), (-1.22, 0.168, 0.116, 0.29, 0.405, 0.144),
             (-0.91, 0.134, 0.14, 0.252, 0.331, 0.112)]
    ram = [loft("Piercing wedge", spear, black, 0.009),
           cylinder("Roller spindle", (0, -1.51, 0.234), 0.082, 0.68, iron, True, 12, 0)]
    # Split the inlay at the folds so it stays above the angled facets.
    inlay = [(-1.986, 0.003), (-1.58, 0.069), (-1.46, 0.107), (-1.25, 0.07)]
    for (y0, w0), (y1, w1) in zip(inlay, inlay[1:]):
        ram.append(marking("Arrow inlay", [(x, y, top_z(spear, y) + 0.006) for x, y in
                                           [(-w0, y0), (w0, y0), (w1, y1), (-w1, y1)]], silver))
    for s in (-1, 1):
        ram.append(marking("Blade grind", [(s * 0.038, -2.005, 0.121), (s * 0.216, -1.578, 0.197),
                                            (s * 0.161, -1.564, 0.28)], edge, (s, 0, 1)))
        ram.append(cylinder("Blade pivot", (s * 0.075, -1.477, 0.414), 0.017, 0.013, edge, False, 8, 0))
    slide = join_as("thrust_ram", ram)
    hub = (0.495, -1.51, 0.234)
    roller = [lathe("Roller core", hub, (1, 0, 0),
                    [(-0.237, 0.105), (-0.19, 0.156), (0.197, 0.156), (0.219, 0.145)], rubber, 16),
              lathe("Spindle collar", hub, (1, 0, 0),
                    [(-0.254, 0.105), (-0.247, 0.138), (-0.22, 0.143)], edge, 12)]
    for x in (-0.143, 0, 0.143):
        sleeve = lathe("Breaker sleeve", hub, (1, 0, 0),
                       [(x - 0.064, 0.167), (x - 0.053, 0.184), (x + 0.053, 0.187),
                        (x + 0.067, 0.17)], edge, 16)
        # Keep the shoulders crisp while rounding the rolling surface.
        for face in sleeve.data.polygons:
            face.use_smooth = abs(face.normal.x) < 0.2
        roller.append(sleeve)
    for i in range(3):
        a = 2 * pi * i / 3
        y, z = hub[1] + 0.091 * sin(a), hub[2] + 0.091 * cos(a)
        roller.append(lathe("Roller port", (0.712, y, z), (1, 0, 0),
                            [(-0.01, 0.075), (0.009, 0.069), (0.009, 0.056)], iron, 8))
        roller.append(cylinder("Port recess", (0.723, y, z), 0.054, 0.006, rubber, True, 8, 0))
    for drum_part in mirror_pair("roller", roller):
        drum_part.parent = slide

    # Rear wheels sit under the winglets. Front drums have longer two-prong jaws.
    for label, x, y, r, length in (("front", 0.548, -0.754, 0.264, 1.107),
                                   ("rear", 0.485, 0.263, 0.31, 1.012)):
        hub = (x, y, r)
        axis = (1, 0, 0)
        parts = [lathe("Tire", hub, axis, [(-0.05, r * 0.81), (-0.012, r), (0.045, r),
                                          (0.077, r * 0.93)], rubber, 20),
                 lathe("Flared bell", hub, axis, [(0.04, r * 0.95), (0.082, r * 0.96),
                                                  (0.261, r * 0.79), (0.282, r * 0.72),
                                                  (0.282, r * 0.56)], iron if label == "front" else edge, 16),
                 lathe("Drive hub", hub, axis, [(0.264, r * 0.66), (0.338, r * 0.64),
                                               (0.361, r * 0.54), (0.353, r * 0.38)], black, 12),
                 lathe("Hub recess", hub, axis, [(0.354, r * 0.4), (0.372, r * 0.38)], rubber, 10)]
        for i in range(8):
            a = i * pi / 4
            ridge = box("Cast rib", (x + 0.16, y + r * 0.88 * cos(a), r + r * 0.88 * sin(a)),
                        (0.209, 0.017, 0.019), edge if label == 'front' else black, 0)
            ridge.rotation_euler.order = "ZYX"
            ridge.rotation_euler = (a, 0, -atan2(r * 0.17, 0.179))
            parts.append(ridge)
        parts.append(lathe("Bell rim", hub, axis, [(0.031, r * 0.965), (0.039, r * 1.001),
                                                  (0.058, r * 1.001), (0.071, r * 0.949)], iron, 16))
        parts.append(lathe("Axle socket", hub, axis, [(0.367, 0.07), (0.385, 0.064), (0.385, 0.045)],
                           iron, 8))
        parts.append(cylinder("Axle recess", (x + 0.386, y, r), 0.043, 0.006, rubber, True, 6, 0))
        for sign in (-1, 1):
            # Hooked ends, with a step on the outer edge like a cast claw.
            profile = [(x + 0.289, 0.45), (x + 0.306, 0.71), (length - 0.109, 0.71),
                       (length, 0.458), (length - 0.011, 0.362), (length - 0.08, 0.48),
                       (x + 0.362, 0.35)]
            verts = [(u, y + v, r + sign * h * r) for v in (-0.061, 0.061) for u, h in profile]
            n = len(profile)
            faces = [tuple(range(n)), tuple(range(n, n * 2))]
            faces += [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
            parts.append(mesh_object("Hook", verts, faces, edge, 0.006))
            parts.append(box("Square dog", (x + 0.373, y + sign * 0.125, r), (0.085, 0.06, 0.218), black, 0))
        mirror_pair(label, parts)
        cylinder("Through axle", (0, y, r), 0.119, 2 * x, iron, True, 12, 0)

    frame = [(-1.235, 0.186, 0.174, 0.366, 0.48, 0.159), (-1.017, 0.38, 0.12, 0.457, 0.535, 0.32),
             (-0.352, 0.41, 0.093, 0.52, 0.634, 0.321), (0.397, 0.414, 0.11, 0.556, 0.69, 0.341),
             (0.947, 0.33, 0.27, 0.578, 0.667, 0.248)]
    loft("Drive case", frame, rubber, 0.013)
    box("Sliding guide", (0, -1.136, 0.334), (0.404, 0.365, 0.22), edge, 0.014)
    for s in (-1, 1):
        box("Front axle block", (s * 0.423, -0.792, 0.303), (0.157, 0.426, 0.348), black, 0.031)
        for y in (-0.464, -0.362, -0.26, -0.158):
            box("Crankcase rib", (s * 0.418, y, 0.378), (0.062, 0.049, 0.373), edge, 0)
        rail("Suspension link", (s * 0.24, -1.16, 0.203), (s * 0.408, -0.713, 0.344), 0.065, 0.094, iron, 0)
        rail("Damper sleeve", (s * 0.265, -1.101, 0.218), (s * 0.34, -0.912, 0.282),
             0.099, 0.128, black, 0.012)
        cylinder("Guide pin", (s * 0.256, -1.189, 0.344), 0.047, 0.051, iron, True, 8, 0)
        cylinder("Guide socket", (s * 0.282, -1.189, 0.344), 0.028, 0.008, rubber, True, 6, 0)

    # Central beak and its wrap-around red chevron.
    hood = [(-1.372, 0.028, 0.446, 0.489, 0.54, 0.019), (-1.18, 0.123, 0.474, 0.599, 0.677, 0.064),
            (-0.934, 0.198, 0.489, 0.727, 0.854, 0.116), (-0.364, 0.302, 0.535, 0.869, 1.095, 0.178),
            (0.015, 0.394, 0.613, 0.932, 1.052, 0.209), (0.731, 0.378, 0.62, 0.935, 1.019, 0.274),
            (1.112, 0.231, 0.659, 0.896, 0.956, 0.177)]
    loft("Swept cowl", hood, black, 0.014)
    for s in (-1, 1):
        marking("Vermilion mask", [(x * s, y, top_z(hood, y) + 0.007) for x, y in
                                    [(0, -1.305), (0.05, -1.245), (0.081, -1.10), (0, -1.161)]], red)
        marking("Mask return", [(s * 0.05, -1.245, 0.638), (s * 0.122, -1.179, 0.606),
                                (s * 0.201, -0.934, 0.735), (s * 0.118, -0.934, 0.861),
                                (s * 0.081, -1.1, 0.742)], red)
        marking("Mask side", [(s * 0.122, -1.179, 0.606), (s * 0.201, -0.934, 0.735),
                              (s * 0.201, -0.934, 0.655), (s * 0.158, -1.085, 0.584)], red, (s, 0, 0))
        rail("Jaw bevel", (s * 0.025, -1.358, 0.453), (s * 0.23, -0.82, 0.529), 0.036, 0.035, edge, 0)

    def badge(outline, paint, rise):
        return marking("Hood badge", [(x, y, top_z(hood, y) + rise) for x, y in outline], paint)

    shield = [(0, -0.928), (0.154, -0.477), (0.128, -0.38), (0, -0.444),
              (-0.128, -0.38), (-0.154, -0.477)]
    for k, paint in enumerate((silver, wine, bronze, black)):
        badge(inset(shield, 1 - k * 0.093), paint, 0.009 + 0.004 * k)
    for y, radius, paint, rise in ((-0.61, 0.071, bronze, 0.026), (-0.614, 0.049, silver, 0.031),
                                   (-0.626, 0.037, black, 0.035), (-0.757, 0.029, bronze, 0.031)):
        badge(disc(0, y, radius, radius * 1.19), paint, rise)
    for s in (-1, 1):
        badge([(s * x, y) for x, y in [(0.045, -0.654), (0.061, -0.577), (0.038, -0.525),
                                        (0.113, -0.465), (0.08, -0.58)]], silver, 0.034)
        blade("Cockpit ridge", [(s * 0.09, -0.952, 0.848), (s * 0.178, -0.526, 1.039),
                                 (s * 0.256, -0.183, 1.09), (s * 0.313, 0.137, 1.082)],
              [0.035, 0.047, 0.069, 0.017], 0.072, edge)
        for y in (-0.886, -0.727):
            x, z = 0.121 + (y + 0.95) * 0.194, 0.854 + (y + 0.95) * 0.448
            for radius, offset, ink in [(0.036, 0, iron), (0.023, 0.006, rubber)]:
                marking("Hood rivet", [(s * (x + dv * 0.8), y + du, z + du * 0.42 - dv + offset)
                                       for du, dv in disc(0, 0, radius, radius * 0.74, 10)], ink)
    fin("Forward horn", [(-0.492, 1.044), (-0.367, 1.177), (-0.067, 1.343), (-0.124, 1.153),
                         (-0.074, 1.053), (-0.336, 1.01)], 0, 0.082, black, bevel=0.007)

    def cheek_x(y, z):
        return 0.565 + 0.275 * y - 0.47 * (z - 0.74)

    def belt_x(y, z):
        return 0.579 + 0.071 * y - 0.18 * (z - 0.81)

    def tail_x(y, z):
        return 0.504 - 0.172 * y - 0.544 * (z - 0.98)

    cheek = [(-1.055, 0.553), (-0.943, 0.803), (-0.824, 0.871), (-0.442, 1.015),
             (-0.34, 0.994), (-0.258, 0.816), (-0.405, 0.631), (-0.782, 0.557)]
    belt = [(-0.456, 0.854), (-0.188, 0.749), (0.383, 0.739), (0.701, 0.931),
            (0.658, 1.024), (0.011, 0.911), (-0.262, 0.932)]
    nameplate = [(0.347, 1.008), (0.43, 1.181), (0.999, 1.251), (1.044, 1.064)]
    for s in (-1, 1):
        flank = side_panel(s, "Side armour", belt, belt_x, 0.242, black)
        foil = [(-0.28, 0.854), (-0.131, 0.779), (0.206, 0.78), (0.278, 0.92), (-0.099, 0.877)]
        flank(foil, bronze)
        flank(inset(foil, 0.912), wine, 2)
        lettering(s, "CRUSH", -0.024, 0.854, 0.253, 0.041, 0.052, belt_x, ivory)
        lettering(s, "GEAR", 0.01, 0.803, 0.195, 0.036, 0.043, belt_x, ivory)
        for radius, mat, layer in ((0.059, silver, 3), (0.043, black, 4), (0.017, iron, 5)):
            flank(disc(0.258, 0.856, radius, radius * 1.18), mat, layer)

        gill = side_panel(s, "Fluted cheek", cheek, cheek_x, 0.123, black)
        gill(inset(cheek, 0.936), bronze)
        gill(inset(cheek, 0.91), wine, 2)
        for i in range(4):
            dy = 0.144 * i
            stripe = [(-1.003 + dy, 0.578 + 0.016 * i), (-0.935 + dy, 0.775 + 0.045 * i),
                      (-0.807 + dy, 0.812 + 0.045 * i), (-0.891 + dy, 0.58 + 0.02 * i)]
            gill(stripe, black, 3)
            gill([stripe[0], stripe[1], (stripe[1][0] + 0.016, stripe[1][1]), (-0.992 + dy, stripe[0][1])],
                 iron, 4)
        gill([(-0.941, 0.77), (-0.834, 0.854), (-0.408, 0.99), (-0.356, 0.976),
              (-0.295, 0.868), (-0.573, 0.807)], bronze, 5)
        gill([(-0.914, 0.78), (-0.811, 0.852), (-0.43, 0.966), (-0.377, 0.953),
              (-0.342, 0.879), (-0.58, 0.82)], black, 6)
        for i, ink in enumerate((silver, bronze)):
            dz = i * 0.032
            gill([(-0.721, 0.824 + dz), (-0.542, 0.864 + dz), (-0.429, 0.918 + dz),
                  (-0.432, 0.895 + dz), (-0.553, 0.847 + dz)], ink, 7)
        for radius, ink, layer in ((0.082, silver, 8), (0.068, wine, 9), (0.049, silver, 10), (0.032, black, 11)):
            gill(disc(-0.719, 0.829, radius, radius * 0.755), ink, layer)
        gill([(-0.863, 0.787), (-0.784, 0.852), (-0.73, 0.878), (-0.773, 0.839)], silver, 8)
        gill([(-0.431, 0.963), (-0.372, 0.978), (-0.317, 0.887), (-0.379, 0.87)], silver, 8)
        gill(disc(-0.382, 0.93, 0.021, 0.024, 8), wine, 9)

        # Twin shoulder intakes, stepped winglets and exposed rear pivots.
        intake = [(-0.376, 0.932), (0.12, 1.162), (0.403, 1.165), (0.437, 0.938), (0.013, 0.864)]
        duct = side_panel(s, "Shoulder air box", intake, belt_x, 0.251, edge)
        duct(inset(intake, 0.88), black)
        duct([(-0.191, 0.949), (0.035, 1.055), (0.121, 0.947), (0.023, 0.909)], iron, 2)
        mouth = [(0.082, 1.075), (0.259, 1.132), (0.301, 0.992), (0.153, 0.946)]
        duct(mouth, iron, 3)
        duct(inset(mouth, 0.85), rubber, 4)
        rail("Shoulder rib", (s * 0.319, -0.31, 0.975), (s * 0.454, 0.233, 1.168), 0.083, 0.079, black, 0)
        for y in (0.15, 0.243, 0.336):
            box("Duct vane", (s * 0.454, y, 1.167), (0.176, 0.055, 0.021), black, 0)
        rail("Air scoop", (s * 0.259, -0.236, 1.022), (s * 0.303, 0.408, 1.152), 0.099, 0.071, edge, 0.011)
        fin("Winglet", [(0.012, 0.719), (0.397, 0.882), (0.82, 0.927), (0.931, 0.866),
                        (0.871, 0.787), (0.887, 0.623), (0.716, 0.731), (0.278, 0.643)],
            s * 0.631, 0.189, edge, bevel=0.009)
        fin("Lower flight", [(0.339, 0.611), (0.752, 0.787), (0.82, 0.678), (0.875, 0.511),
                             (0.691, 0.608), (0.52, 0.584)], s * 0.618, 0.117, black, bevel=0)
        rail("Wing root", (s * 0.437, 0.352, 0.788), (s * 0.635, 0.785, 0.896), 0.151, 0.146, black, 0)
        fin("Wing seam", [(0.354, 0.825), (0.824, 0.897), (0.756, 0.827), (0.488, 0.799)],
            s * 0.726, 0.01, black, bevel=0)
        lathe("Rear pivot", (s * 0.677, 0.251, 0.753), (s, 0, 0),
              [(-0.129, 0.118), (0.057, 0.145), (0.101, 0.111), (0.14, 0.109), (0.173, 0.078)], black, 12)
        cylinder("Pivot nut", (s * 0.863, 0.251, 0.753), 0.058, 0.057, iron, True, 6, 0)
        cylinder("Hex socket", (s * 0.894, 0.251, 0.753), 0.032, 0.009, rubber, True, 6, 0)

        number = side_panel(s, "Tail nameplate", nameplate, tail_x, 0.108, edge)
        number(inset(nameplate, 0.936), silver)
        number(inset(nameplate, 0.889), wine, 2)
        number(inset(nameplate, 0.782), bronze, 3)
        number(inset(nameplate, 0.741), wine, 4)
        lettering(s, 'GAIKI', 0.699, 1.13, 0.354, 0.069, 0.113, tail_x, ivory)

    # Rear of the gear is visible during the garage rotation.
    box("Motor cover", (0, 0.965, 0.509), (0.596, 0.147, 0.373), black, 0.045)
    for z in (0.389, 0.456, 0.523, 0.59):
        box("Cooling louvre", (0, 1.051, z), (0.477, 0.042, 0.028), edge, 0)
    for x in (-0.185, 0.185):
        box("Rear reflector", (x, 1.112, 0.801), (0.108, 0.021, 0.039), red, 0)

    # The central spine ends in a tall, vermilion-rimmed arrowhead.
    keel = [(-0.185, 0.094, 0.966, 1.023, 1.078, 0.056), (0.429, 0.225, 0.936, 1.126, 1.216, 0.174),
            (1.12, 0.218, 0.943, 1.203, 1.364, 0.158), (1.35, 0.029, 1.145, 1.279, 1.428, 0.019)]
    loft("Raised tail spine", keel, black, 0.012)
    fin("Dorsal blade", [(-0.231, 1.059), (0.421, 1.296), (1.107, 1.414), (1.235, 1.358), (0.424, 1.1)],
        0, 0.051, edge, bevel=0.008)
    # The two arms of the rim meet on a single plane above the spine.
    rim = [(0.201, 0.421), (0.232, 0.522), (0.22, 1.145), (0.031, 1.355),
           (-0.031, 1.355), (-0.22, 1.145), (-0.232, 0.522), (-0.201, 0.421),
           (-0.158, 0.53), (-0.137, 1.09), (0, 1.232), (0.137, 1.09), (0.158, 0.53)]
    panel("Swept red trim", [(x, y, 1.066 + 0.219 * y) for x, y in rim], red, 0.087, 0.006)
    for s in (-1, 1):
        blade("Tail stiffener", [(s * 0.112, 0.093, 1.121), (s * 0.096, 0.602, 1.286),
                                 (s * 0.077, 1.065, 1.389), (0, 1.198, 1.406)],
              [0.035, 0.057, 0.064, 0.027], 0.061, edge)
    for x, y in ((-0.164, 1.142), (0.164, 1.142), (0, 1.301)):
        screw = cylinder("Tail fastener", (x, y, 1.155 + 0.219 * y), 0.022, 0.012, silver, False, 8, 0)
        screw.rotation_euler.x = atan2(0.219, 1)

    finish_painted_model()


def whitetiger():
    bpy.context.scene["edge_segments"] = 1
    enamel = material("Pearl white", "#f6f5f2", .13, .29, .32)
    silver = material("Satin alloy", "#c1c3c9", .62, .32)
    gold = material("Tiger gold", "#f0b13b", .56, .32, .21)
    black = material("Motor black", "#17161c", .23, .41)
    ink = material("Tiger stripes", "#27242b", .14, .32)
    steel = material("Tungsten", "#625e64", .66, .36)
    edge = material("Blade ridge", "#958f93", .72, .31)
    red = material("Ruby", "#ad142a", .3, .17, .5)
    eye = glow("Ember", "#ff4813", .5)
    chassis('tiger', .785, (-.54, .53), (silver, gold, steel), black, steel)
    box("Black drive pack", (0, .065, .555), (.91, 1.86, .31), black, .068)

    # A low, pointed gearbox with a separate counter-rotating spindle on each side.
    loft("Prow", [(-1.56, .027, .15, .26, .31, .012), (-1.37, .22, .09, .38, .44, .065),
                  (-1.15, .515, .095, .387, .527, .16), (-.77, .48, .17, .4, .55, .28)], black)
    loft("Steel bridge", [(-1.54, .024, .26, .29, .332, .012), (-1.32, .292, .33, .411, .495, .067),
                          (-1.1, .546, .35, .47, .553, .16), (-.85, .45, .41, .49, .58, .205)], steel, .012)
    for s, label in [(-1, 'left'), (1, 'right')]:
        axis = (0, -1, 0)
        origin = (s*.411, -1.158, .276)
        lathe("Bore", origin, axis, [(-.33, .17), (-.222, .253), (.023, .252), (.094, .239)], black, 12)
        lathe("Bore ring", origin, axis, [(.018, .253), (.081, .251), (.101, .224)], steel, 12)
        parts = [lathe("Drill core", origin, axis,
                       [(.036, .198), (.168, .169), (.55, .111), (.96, .052), (1.245, .009)], black, 12)]
        # Segmented cutting edges and deep lengthwise channels.
        for i in range(6):
            a = i * pi / 3
            for start, end, r0, r1 in [(.087, .395, .235, .171), (.415, .697, .167, .109),
                                       (.715, .959, .106, .064), (.974, 1.246, .062, .014)]:
                verts = []
                for distance, r in [(start, r0), (end, r1)]:
                    for k, factor in [(-.48, .73), (-.445, .95), (0, 1.04), (.445, .95), (.48, .73)]:
                        verts.append((origin[0]+cos(a+k)*r*factor, origin[1]-distance,
                                      origin[2]+sin(a+k)*r*factor))
                faces = [tuple(range(5)), tuple(range(5, 10))]
                faces.extend((j, (j+1)%5, (j+1)%5+5, j+5) for j in range(5))
                parts.append(mesh_object("Cutting edge", verts, faces, edge if i % 3 == 0 else steel))
        join_as("drill_" + label, parts)
        blade("Eyebrow over drill", [(s*.041, -1.35, .442), (s*.37, -1.17, .554), (s*.66, -1.285, .361)],
              [.042, .168, .051], .062, steel, (0, 1, 0))
        for i in range(3):
            y = -.91 - i*.082
            rail("Chevron", (0, y-.056, .584-.018*i), (s*.166, y, .568-.017*i), .029, .022, edge, .003)

    # Helmet and raised white muzzle. The prints follow the slope of the crown.
    skull = [(-1.075, .167, .777, .881, .928, .122), (-.87, .274, .744, .927, 1.006, .211),
             (-.53, .344, .706, 1.004, 1.135, .283), (-.22, .36, .685, 1.018, 1.195, .274),
             (.18, .325, .734, .983, 1.104, .221), (.49, .247, .78, .935, .99, .196)]
    loft("Tiger helmet", skull, enamel, .037)
    loft("Muzzle", [(-1.128, .134, .793, .865, .909, .092), (-1.027, .21, .757, .895, .948, .145),
                    (-.845, .246, .765, .908, .992, .16)], enamel, .03)
    loft("Nose", [(-1.154, .071, .815, .858, .874, .048), (-1.119, .09, .809, .866, .89, .066),
                  (-1.094, .073, .82, .876, .901, .066)], ink, .01)
    loft("Chin", [(-1.088, .099, .686, .73, .766, .071), (-.855, .151, .669, .762, .782, .12)], silver, .017)
    for s in (-1, 1):
        def print_crown(name, points, paint, lift=.009):
            marking(name, [(s*x, y, top_z(skull, y)+lift) for x, y in points], paint)
        print_crown("Brow", [(0, -.889), (.19, -.801), (.268, -.53), (.204, -.53),
                             (.17, -.603), (.066, -.754), (0, -.776)], ink)
        print_crown("Brow tip", [(.268, -.53), (.254, -.326), (.204, -.53)], ink)
        print_crown("Crown stripe", [(.026, -.715), (.14, -.584), (.152, -.53), (.032, -.53)], ink)
        print_crown("Crown fork", [(.032, -.53), (.152, -.53), (.205, -.312), (.09, -.44), (.04, -.328)], ink)
        print_crown("Temple stripe", [(.238, -.186), (.172, .131), (.14, .059), (.166, -.141)], ink)
        print_crown("Crest", [(0, .157), (.14, .133), (.12, -.017), (0, .056)], ink)
        # Faceted dark sockets under the brow.
        socket = [(s*.099, -.947, 1.001), (s*.322, -.693, 1.072),
                  (s*.306, -.838, .974), (s*.196, -.965, .949)]
        facing = (s, -1, 1)
        marking("Eye socket", socket, black, facing)
        center = sum((Vector(p) for p in socket), Vector()) / 4
        for size, lift, paint in [(.74, .009, red), (.36, .017, eye)]:
            marking("Fiery eye", [tuple(center.lerp(Vector(p), size)+Vector(facing)*lift)
                                  for p in socket], paint, facing)
        blade("White brow ridge", [(s*.081, -.928, .989), (s*.265, -.724, 1.066),
                                   (s*.373, -.348, 1.19)], [.023, .092, .018], .068, enamel)
        # Small forward barrels beside the muzzle.
        gun = (s*.32, -.798, .842)
        lathe("Fang socket", gun, (0, -1, 0), [(0, .123), (.143, .107), (.182, .085)], silver, 12)
        lathe("Fang", gun, (0, -1, 0), [(.164, .072), (.227, .079), (.24, .058), (.405, .034)], steel, 10)
        for offset in (.258, .318, .365):
            lathe("Fang rib", gun, (0, -1, 0), [(offset, .059), (offset+.019, .055)], ink, 10)

        # Gold paw beneath each wraparound shoulder.
        paw = box("Gold paw", (s*.561, -.945, .697), (.275, .377, .242), gold, .041)
        paw.rotation_euler.x = .24
        for i in range(-2, 3):
            x = s*.561 + i*.049
            rail("Paw groove", (x, -1.152, .573), (x, -1.113, .741), .018, .014, steel, .003)
            rail("Paw ridge", (x, -1.106, .771), (x, -.93, .814), .03, .025, gold, .005)
        shoulder = [(-.978, .124, .682, .816, .856, .093), (-.72, .136, .635, .897, .99, .112),
                    (-.335, .126, .657, .963, 1.073, .106), (.114, .094, .719, .968, 1.055, .077)]
        shell = loft("Pouncing shoulder", shoulder, enamel, .026)
        shell.location.x = s*.55
        flank = [(-.952, .576), (-.91, .807), (-.684, .966), (-.3, 1.055), (.123, 1.046),
                 (.019, .801), (-.288, .711), (-.677, .646), (-.841, .551)]
        def guard_x(y, z):
            return .764 - .114 * (z - .68) - .066 * (y + .69)

        stripe = side_panel(s, "Shoulder guard", flank, guard_x, .101, enamel, .019)
        for y, z, slope in [(-.691, .946, .075), (-.433, 1.009, .027)]:
            top = [(s*x, v, top_z(shoulder, v) + .008) for x, v in
                   [(.45, y-.057), (.649, y-.141), (.643, y-.024), (.497, y+.053)]]
            seam = [(y-.125, z-slope), (y-.009, z)]
            marking("Shoulder slash", top, ink)
            ridge = [(s*guard_x(v, h), v, h+.023) for v, h in seam]
            marking("Wraparound stripe", top[1:3] + ridge[::-1], ink, (s, 0, 1))
            marking("Stripe edge", ridge + [(s*(guard_x(v, h)+.002), v, h)
                    for v, h in reversed(seam)], ink, (s, 0, 0))
            stripe([(y-.138, .705), *seam,
                    (y+.016, .858), (y+.025, .755), (y-.059, .81)], ink)
        stripe([(-.194, .792), (-.118, .994), (.046, 1.013), (-.064, .95), (-.071, .869)], ink)

        # The narrow twin fins frame a recessed red-and-gold drive cap.
        box("Spine socket", (s*.381, .478, .765), (.208, 1.053, .247), ink, .04)
        flank = [(-.281, .795), (-.071, 1.028), (.354, 1.159), (.742, 1.194),
                 (1.226, 1.244), (1.098, 1.061), (.91, .926), (.732, .738), (.223, .696)]
        stripe = side_panel(s, "Rear fairing", flank, lambda y, z: .551+.122*(z-.861)-.102*y,
                            .115, enamel, .019)
        stripe([(-.081, .873), (.143, 1.064), (.283, 1.09), (.244, .98), (.317, .804),
                (.145, .849), (.108, .966)], ink)
        stripe([(.346, 1.097), (.553, 1.119), (.666, .987), (1.133, 1.154), (.977, 1.004),
                (.619, .854), (.508, .871), (.578, .958), (.523, 1.072)], ink)
        fin("Dorsal fin", [(.121, .85), (.297, 1.163), (.57, 1.234), (1.431, 1.423),
                          (1.13, 1.137), (.98, .862)], s*.335, .057, enamel, s*.077)
        fin("Inset", [(.509, 1.166), (1.309, 1.364), (1.154, 1.222), (.712, 1.114)],
            s*.371, .008, ink, s*.077, 0, base=.85)
        lathe("Rear jet", (s*.472, .765, .898), (0, 1, 0), [(0, .16), (.281, .153), (.542, .063)], gold, 10)
        for dz in (-.084, .084):
            blade("Jet vane", [(s*.492, .886, .904+dz), (s*.519, 1.106, .904+dz),
                              (s*.51, 1.391, .904+dz)], [.239, .201, .034], .061, gold)
        for i in range(4):
            box("Engine louvre", (s*.5, .115+i*.09, .63), (.055, .046, .129), steel, .005)
    box("Rear deck", (0, .728, .902), (.75, .828, .178), enamel, .047)
    box("Rear diffuser", (0, 1.009, .487), (.824, .098, .283), steel, .023)
    for i in range(-3, 4):
        box("Cooling slot", (i*.105, 1.061, .486), (.063, .016, .187), black, .006)
    for s in (-1, 1):
        box("Tail reflector", (s*.273, 1.082, .77), (.181, .035, .061), red, .012)
        cylinder("Diffuser screw", (s*.38, 1.061, .488), .021, .014, silver, False, 8, 0).rotation_euler.x = pi/2
    for y in (.859, .944, 1.029):
        box("Exhaust slot", (0, y, .993), (.471, .04, .013), ink, .005)
    for r, z, paint in [(.268, 1.012, ink), (.242, 1.039, gold), (.185, 1.059, steel), (.153, 1.079, red)]:
        cylinder("Drive medallion", (0, .514, z), r, .052, paint, False, 16, .009)
    for i in range(12):
        a = i*pi/6
        box("Cap tooth", (.214*cos(a), .514+.214*sin(a), 1.075), (.059, .056, .04), gold, .006).rotation_euler.z = a
    fin("Tail keel", [(.764, .901), (.972, 1.079), (1.453, 1.184), (1.221, .898)],
        0, .044, enamel)
    finish_painted_model()


GEARS = {"lincah": skyfang, "black-skyfang": lambda: skyfang(black=True), "genta": vortex,
         "nadi": raijin, "phoenix": phoenix, "tyrex": tyrex, "mantis": mantis, "onyx": onyx,
         "whitetiger": whitetiger}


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
