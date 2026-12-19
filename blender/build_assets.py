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
    """Low blue shell with split bronze skids, vented fins and blue rollers."""
    cobalt = material("Lincah cobalt plastic", "#1954d1", 0.37, 0.25)
    navy = material("Lincah navy plastic", "#13254e", 0.2, 0.34)
    azure = material("Lincah anodized blue", "#1f87d7", 0.58, 0.3)
    ivory = material("Lincah ivory trim", "#e6edf1", 0.16, 0.28)
    silver = material("Lincah milled alloy", "#a9bccd", 0.76, 0.27)
    bronze = material("Lincah bronze", "#c38a42", 0.7, 0.29)
    coral = material("Lincah coral markings", "#f26543", 0.22, 0.3)
    rubber = material("Lincah rubber", "#181e26", 0, 0.74)
    glass = material("Lincah smoke blue visor", "#17384c", 0.42, 0.16)

    loft("Lower deck", [(-1.20, 0.30, 0.18, 0.37, 0.46, 0.22), (-0.60, 0.55, 0.18, 0.42, 0.54, 0.42),
                        (0.60, 0.58, 0.18, 0.42, 0.54, 0.42), (1.24, 0.42, 0.21, 0.39, 0.47, 0.30)], navy, 0.04)
    hidden_wheels(0.53, 0.68, 0.19, rubber, navy)
    drums(0.85, 0.28, 0.31, (azure, cobalt, silver), front=-0.58, rear=0.68)

    shell = [(-1.29, 0.21, 0.43, 0.49, 0.60, 0.15), (-0.86, 0.43, 0.43, 0.62, 0.77, 0.30),
             (-0.34, 0.54, 0.43, 0.74, 0.93, 0.36), (0.20, 0.46, 0.44, 0.79, 0.91, 0.34),
             (0.71, 0.46, 0.43, 0.64, 0.73, 0.31), (1.22, 0.32, 0.44, 0.56, 0.65, 0.21)]
    loft("Cobalt shell", shell, cobalt, 0.035)
    loft("Canopy", [(-0.71, 0.16, 0.81, 0.86, 0.89, 0.11), (-0.32, 0.32, 0.91, 1.03, 1.09, 0.23),
                    (0.16, 0.26, 0.88, 0.98, 1.01, 0.17), (0.37, 0.14, 0.83, 0.88, 0.90, 0.10)], glass, 0.032)
    box("Front bridge", (0, -1.23, 0.38), (0.86, 0.27, 0.19), navy, 0.035)
    plate("Bridge reinforcement", [(-0.44, -1.22), (-0.29, -1.50), (0.29, -1.50), (0.44, -1.22)],
          0.31, 0.45, bronze, 0.032)

    for side in (-1, 1):
        # Two separate skids sit below the shell, leaving a clear slot at the nose.
        arm = [(side * 0.26, -1.22, 0.39), (side * 0.39, -1.53, 0.37),
               (side * 0.51, -1.96, 0.30), (side * 0.45, -2.30, 0.23)]
        blade("Twin skid", arm, [0.28, 0.39, 0.26, 0.14], 0.19, bronze)
        blade("Skid wear strip", [(side * 0.29, -1.41, 0.46), (side * 0.42, -1.69, 0.44),
                                  (side * 0.50, -1.97, 0.36), (side * 0.44, -2.24, 0.27)],
              [0.13, 0.22, 0.15, 0.10], 0.045, silver)
        cylinder("Skid bolt", (side * 0.29, -1.39, 0.49), 0.060, 0.028, navy, vertices=6, bevel=0.008)
        plate("Front fender", [(side * 0.31, -1.15), (side * 0.61, -0.96), (side * 0.72, -0.65),
                               (side * 0.54, -0.43), (side * 0.44, -0.63)],
              0.48, 0.62, cobalt, 0.028)
        plate("Fender stripe", [(side * 0.36, -1.06), (side * 0.55, -0.91), (side * 0.64, -0.71),
                                (side * 0.53, -0.78)], 0.622, 0.64, ivory, 0.006)
        decal("Bonnet marker", shell, [(side * 0.08, -1.23), (side * 0.16, -1.14), (side * 0.23, -0.89),
                                       (side * 0.16, -0.91)], coral)
        lean = side * 0.30
        x = side * 0.48
        fin("Swept tail panel", [(-0.11, 0.57), (0.22, 0.85), (0.70, 1.06), (1.35, 1.20),
                                (1.14, 0.87), (1.24, 0.59), (0.65, 0.51)], x, 0.12, cobalt, lean, base=0.52)
        fin("Tail inlay", [(0.50, 0.82), (0.74, 0.99), (1.20, 1.12), (1.10, 0.99), (0.73, 0.92)],
            x + side * 0.064, 0.014, ivory, lean, base=0.52, bevel=0)
        for index in range(3):
            y = 0.48 + index * 0.14
            fin("Tail vents", [(y, 0.65), (y + 0.10, 0.65), (y + 0.22, 0.80), (y + 0.12, 0.80)],
                x + side * 0.065, 0.015, coral, lean, base=0.52, bevel=0.003)
        tube("Tail exhaust collar", (side * 0.25, 1.17, 0.55), 0.10, 0.20, silver)
        tube("Tail exhaust inset", (side * 0.25, 1.28, 0.55), 0.065, 0.040, navy, vertices=12)
    for y in (0.53, 0.70, 0.85):
        box("Rear cooling slot", (0, y, top_z(shell, y) + 0.008), (0.26, 0.047, 0.035), navy, 0.007)


def genta():
    """Wide violet shell with copper channels, cyan windows and hooked jaws."""
    violet = material("Genta aubergine armor", "#533587", 0.40, 0.23)
    lavender = material("Genta violet trim", "#866bb3", 0.46, 0.30)
    graphite = material("Genta graphite", "#282532", 0.41, 0.40)
    copper = material("Genta orange castings", "#e46830", 0.36, 0.32)
    cyan = material("Genta cyan glazing", "#58c6dd", 0.38, 0.14)
    silver = material("Genta brushed steel", "#b1becb", 0.75, 0.31)
    gold = material("Genta warm brass", "#dfae4a", 0.58, 0.29)
    rubber = material("Genta rubber", "#1a1920", 0, 0.78)

    loft("Armor carrier", [(-1.10, 0.60, 0.17, 0.39, 0.50, 0.45), (-0.58, 0.79, 0.17, 0.47, 0.61, 0.63),
                          (0.65, 0.77, 0.17, 0.45, 0.60, 0.62), (1.27, 0.59, 0.22, 0.40, 0.53, 0.45)],
         graphite, 0.05)
    hidden_wheels(0.72, 0.68, 0.21, rubber, graphite)
    drums(1.0, 0.31, 0.37, (rubber, graphite, silver), front=-0.52, rear=0.67)
    box("Jaw mount", (0, -1.08, 0.48), (1.30, 0.26, 0.27), graphite, 0.060)
    box("Guard crosspiece", (0, -1.40, 0.43), (0.54, 0.20, 0.18), copper, 0.038)

    body = [(-1.28, 0.29, 0.53, 0.64, 0.72, 0.22), (-0.82, 0.55, 0.56, 0.78, 0.91, 0.40),
            (-0.34, 0.67, 0.55, 0.88, 1.04, 0.49), (0.26, 0.67, 0.54, 0.85, 1.04, 0.51),
            (0.86, 0.62, 0.54, 0.78, 0.90, 0.45), (1.18, 0.38, 0.54, 0.70, 0.79, 0.29)]
    loft("Main violet armor", body, violet, 0.035)
    loft("Canopy surround", [(-0.91, 0.22, 0.81, 0.93, 0.95, 0.16), (-0.56, 0.35, 0.88, 1.02, 1.11, 0.29),
                             (-0.25, 0.37, 0.94, 1.10, 1.22, 0.30), (0.04, 0.29, 0.95, 1.08, 1.12, 0.23)],
         graphite, 0.027)
    for side in (-1, 1):
        panel("Split canopy", [(side * 0.031, -0.80, 0.99), (side * 0.18, -0.78, 1.01),
                               (side * 0.28, -0.26, 1.227), (side * 0.031, -0.31, 1.221)],
              cyan, 0.022, 0.012)
        jaw = [(side * 0.45, -1.01, 0.51), (side * 0.70, -1.32, 0.51),
               (side * 0.76, -1.75, 0.44), (side * 0.51, -2.07, 0.33)]
        blade("Offset hooked jaw", jaw, [0.26, 0.38, 0.33, 0.095], 0.23, silver)
        blade("Jaw outer reinforcement", [(side * 0.56, -1.19, 0.55), (side * 0.79, -1.44, 0.56),
                                          (side * 0.86, -1.76, 0.46), (side * 0.66, -1.94, 0.39)],
              [0.16, 0.22, 0.16, 0.05], 0.10, graphite)
        tube("Compression sleeve", (side * 0.43, -1.22, 0.61), 0.105, 0.34, graphite, vertices=10)
        tube("Sleeve end", (side * 0.43, -1.39, 0.61), 0.082, 0.095, gold, vertices=10)
        fin("Side armor panel", [(-0.66, 0.58), (-0.51, 0.78), (0.33, 0.89), (0.80, 0.77),
                                 (0.65, 0.56)], side * 0.66, 0.10, lavender, bevel=0.023)
        for y in (-0.48, -0.26, -0.04):
            fin("Side intake slot", [(y, 0.64), (y + 0.12, 0.65), (y + 0.18, 0.76), (y + 0.07, 0.75)],
                side * 0.715, 0.016, graphite, bevel=0.004)
        decal("Copper flank rail", body, [(side * 0.19, 0.31), (side * 0.43, 0.31), (side * 0.41, 0.79),
                                          (side * 0.29, 0.65)], copper)
        wing = [(side * 0.15, 0.74, 1.11), (side * 0.53, 0.91, 1.17),
                (side * 0.93, 1.15, 1.23), (side * 0.78, 1.30, 1.16)]
        blade("Divided rear wing", wing, [0.14, 0.34, 0.31, 0.12], 0.10, lavender, across=(0, 1, 0))
        fin("Wing bracket", [(0.74, 0.85), (0.83, 1.10), (1.12, 1.19), (1.15, 0.78)],
            side * 0.42, 0.11, violet, bevel=0.025)
        tube("Rear metallic port", (side * 0.27, 1.15, 0.62), 0.13, 0.22, silver)
        tube("Rear port insert", (side * 0.27, 1.27, 0.62), 0.091, 0.036, graphite, vertices=12)
    for y in (0.40, 0.52, 0.64):
        box("Bridge rib", (0, y, top_z(body, y) + 0.037), (0.49, 0.064, 0.065), copper, 0.011)


def nadi():
    """Yellow exoskeleton around a graphite shell and a broad steel plow."""
    black = material("Nadi black plastic", "#191e26", 0.28, 0.26)
    graphite = material("Nadi graphite frame", "#39444b", 0.46, 0.34)
    yellow = material("Nadi amber yellow", "#f6bf23", 0.33, 0.26)
    silver = material("Nadi satin silver", "#c0cbd2", 0.73, 0.30)
    bronze = material("Nadi warm orange", "#c77331", 0.53, 0.34)
    cream = material("Nadi warm white", "#e7e8dc", 0.2, 0.34)
    glass = material("Nadi dark blue canopy", "#253c4b", 0.43, 0.16)
    rubber = material("Nadi rubber", "#171a20", 0, 0.77)

    loft("Underside rails", [(-1.14, 0.38, 0.18, 0.41, 0.48, 0.29), (-0.55, 0.57, 0.18, 0.43, 0.56, 0.42),
                             (0.66, 0.61, 0.18, 0.43, 0.56, 0.46), (1.29, 0.49, 0.21, 0.38, 0.49, 0.36)],
         graphite, 0.035)
    hidden_wheels(0.55, 0.67, 0.18, rubber, graphite)
    drums(0.89, 0.28, 0.32, (silver, graphite, silver), front=-0.56, rear=0.65)
    body = [(-1.25, 0.30, 0.44, 0.54, 0.71, 0.20), (-0.72, 0.46, 0.45, 0.70, 0.86, 0.32),
            (-0.20, 0.49, 0.45, 0.79, 1.00, 0.37), (0.33, 0.51, 0.44, 0.76, 0.93, 0.33),
            (0.79, 0.48, 0.44, 0.68, 0.83, 0.30), (1.23, 0.34, 0.43, 0.60, 0.70, 0.26)]
    loft("Center armor", body, black, 0.036)
    loft("Center canopy", [(-0.86, 0.13, 0.79, 0.84, 0.88, 0.10), (-0.57, 0.28, 0.84, 0.94, 1.04, 0.21),
                            (-0.20, 0.30, 0.91, 1.06, 1.15, 0.19), (0.14, 0.20, 0.88, 0.98, 1.03, 0.14)],
         glass, 0.028)
    # The leading edge is a wide plow with an open notch and separate side mounts.
    panel("Notched steel plow", [(-0.42, -1.03, 0.44), (0.42, -1.03, 0.44), (0.70, -1.67, 0.35),
                                 (0.48, -2.10, 0.22), (0.19, -2.10, 0.22), (0.06, -1.86, 0.27),
                                 (-0.06, -1.86, 0.27), (-0.19, -2.10, 0.22), (-0.48, -2.10, 0.22),
                                 (-0.70, -1.67, 0.35)], silver, 0.10, 0.035)
    box("Plow load bar", (0, -1.09, 0.44), (1.12, 0.22, 0.22), graphite, 0.045)
    box("Rear heat sink", (0, 0.70, 0.84), (0.52, 0.59, 0.15), graphite, 0.040)
    for y in (0.50, 0.63, 0.76, 0.89):
        box("Heat sink vane", (0, y, 0.926), (0.42, 0.055, 0.035), bronze, 0.008)
    for side in (-1, 1):
        blade("Plow ridge", [(side * 0.29, -1.18, 0.55), (side * 0.49, -1.65, 0.47),
                              (side * 0.39, -2.04, 0.33)], [0.11, 0.15, 0.08], 0.055, graphite)
        blade("Armored shoulder", [(side * 0.42, -0.91, 0.54), (side * 0.58, -0.51, 0.78),
                                    (side * 0.74, -0.18, 1.03), (side * 0.65, 0.04, 0.98)],
              [0.25, 0.30, 0.24, 0.14], 0.16, silver, across=(1, 0, 0))
        panel("Shoulder cap", [(side * 0.52, -0.62, 0.79), (side * 0.73, -0.27, 0.99),
                               (side * 0.61, -0.23, 1.01), (side * 0.48, -0.57, 0.82)], yellow, 0.029, 0.012)
        decal("Deck marker", body, [(side * 0.18, 0.39), (side * 0.29, 0.42), (side * 0.24, 0.70),
                                     (side * 0.16, 0.62)], cream)
        x = side * 0.54
        fin("Rear buttress", [(0.12, 0.51), (0.22, 0.80), (0.70, 1.04), (0.90, 1.17), (1.28, 1.15),
                              (1.23, 0.99), (0.80, 0.91), (0.61, 0.60)], x, 0.17, yellow,
            lean=side * 0.22, base=0.52, bevel=0.035)
        fin("Rear buttress recess", [(0.43, 0.72), (0.77, 0.99), (1.13, 1.07), (0.83, 0.94), (0.67, 0.74)],
            x + side * 0.092, 0.015, graphite, lean=side * 0.22, base=0.52, bevel=0)
        box("Rear wing mount", (side * 0.29, 1.16, 0.74), (0.37, 0.22, 0.30), black, 0.04)
        cylinder("Rear shoulder fastener", (side * 0.52, 1.11, 1.05), 0.058, 0.050, silver, vertices=6)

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
