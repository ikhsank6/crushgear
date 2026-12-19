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


def spin_pod(name, position, radius, length, surfaces):
    """Side roller. ``surfaces`` is (body, collar, tip); the four vanes make the spin visible."""
    body, collar, tip = surfaces
    x, y, z = position
    half = length / 2
    parts = [tube(name, position, radius * 0.82, length, body)]
    for offset in (-half + 0.05, half - 0.05):
        parts.append(tube(name, (x, y + offset, z), radius, 0.09, collar))
    parts.append(spike(name, (x, y - half, z), (x, y - half - length * 0.42, z), radius * 0.78, tip, sides=8))
    for index in range(4):
        angle = index * pi / 2 + pi / 4
        vane = box(name, (x + cos(angle) * radius, y, z + sin(angle) * radius),
                   (radius * 0.34, length * 0.72, radius * 0.16), tip, 0.008)
        vane.rotation_euler.y = -angle
        parts.append(vane)
    return join_as("spin_" + name, parts)


def hidden_wheels(x, y, radius, rubber, hub):
    for side in (-1, 1):
        for front in (-1, 1):
            cylinder("Tire", (side * x, front * y, radius), radius, 0.2, rubber, axle=True, bevel=0.025)
            cylinder("Hub", (side * (x + 0.105), front * y, radius), radius * 0.55, 0.04, hub, axle=True, vertices=8)


def lincah():
    """Slim sword gear: long blade, shield cheeks, yellow core and two tall swept wings."""
    blue = material("Lincah blue armor", "#1b5fd0", 0.45, 0.3)
    sky = material("Lincah sky trim", "#4fc3ff", 0.35, 0.3)
    white = material("Lincah white armor", "#e9eef2", 0.2, 0.32)
    yellow = material("Lincah yellow core", "#f6b81e", 0.3, 0.32)
    red = material("Lincah red crest", "#d8303f", 0.25, 0.34)
    steel = material("Lincah blade steel", "#c3d0d9", 0.85, 0.22)
    gun = material("Lincah gunmetal", "#59646f", 0.75, 0.34)
    frame = material("Lincah dark frame", "#1c2430", 0.4, 0.45)
    rubber = material("Lincah rubber", "#141920", 0, 0.75)
    gem = material("Lincah green gem", "#38d39f", 0.3, 0.12)

    # Rangka terbuka dan roda tersembunyi di bawah armor.
    plate("Keel", [(-0.34, 1.05), (-0.40, -0.55), (-0.16, -1.05), (0.16, -1.05), (0.40, -0.55), (0.34, 1.05)],
          0.22, 0.38, frame, 0.03)
    for y in (-0.72, 0.74):
        box("Axle", (0, y, 0.2), (1.2, 0.1, 0.09), gun, 0.015)
    hidden_wheels(0.52, 0.74, 0.2, rubber, gun)
    for side in (-1, 1):
        box("Rail", (side * 0.36, 0.32, 0.5), (0.09, 1.3, 0.12), gun, 0.02)
    for y in (-0.02, 0.32, 0.66):
        box("Lattice", (0, y, 0.5), (0.72, 0.075, 0.075), gun, 0.014)
    for side in (-1, 1):
        brace = box("Cross brace", (0, 0.32, 0.47), (0.055, 0.92, 0.055), steel, 0.01)
        brace.rotation_euler.z = side * 0.72

    # Pedang di moncong.
    plate("Blade", [(-0.13, -1.12), (-0.19, -1.32), (-0.115, -1.9), (0.0, -2.25),
                    (0.115, -1.9), (0.19, -1.32), (0.13, -1.12)], 0.42, 0.49, steel, 0.018)
    plate("Blade ridge", [(-0.028, -1.15), (0.0, -2.02), (0.028, -1.15)], 0.49, 0.515, gun, 0.004)
    box("Blade guard", (0, -1.11, 0.45), (0.56, 0.11, 0.14), gun, 0.025)

    # Tudung depan bertingkat dengan inti kuning.
    plate("Nose hood", [(-0.40, -0.30), (-0.30, -0.78), (0.0, -1.38), (0.30, -0.78), (0.40, -0.30), (0.0, -0.46)],
          0.66, 0.80, blue, 0.035)
    plate("Nose stripe", [(-0.09, -0.52), (0.0, -1.24), (0.09, -0.52)], 0.80, 0.822, white, 0.006)
    plate("Brow", [(-0.46, -0.06), (-0.36, -0.40), (0.0, -0.54), (0.36, -0.40), (0.46, -0.06), (0.0, -0.20)],
          0.76, 0.90, white, 0.03)
    cylinder("Core", (0, -0.98, 0.56), 0.17, 0.2, yellow, vertices=8, bevel=0.025)
    spike("Core gem", (0, -0.98, 0.65), (0, -0.98, 0.79), 0.095, gem, sides=8)

    for side in (-1, 1):
        # Perisai pipi: tepi putih, isi merah, lambang kuning.
        plate("Cheek rim", [(side * x, y) for x, y in
                            ((0.20, -1.22), (0.34, -0.55), (0.66, -0.42), (0.60, -0.90), (0.36, -1.26))],
              0.44, 0.60, white, 0.028)
        plate("Cheek crest", [(side * x, y) for x, y in
                              ((0.27, -1.10), (0.37, -0.65), (0.57, -0.55), (0.52, -0.87), (0.37, -1.11))],
              0.60, 0.625, red, 0.006)
        plate("Cheek mark", [(side * 0.41, -0.93), (side * 0.47, -0.66), (side * 0.51, -0.84)], 0.625, 0.64, yellow, 0.003)
        spike("Cheek horn", (side * 0.52, -0.60, 0.56), (side * 0.80, -1.12, 0.50), 0.09, steel)

        # Sayap tinggi menyapu ke belakang, dengan bidang kuning.
        lean = side * 0.30
        fin("Main wing", [(-0.12, 0.52), (0.22, 1.12), (0.46, 1.04), (1.35, 1.42), (1.05, 0.96), (1.28, 0.78),
                          (0.90, 0.68), (0.98, 0.50), (0.24, 0.46)], side * 0.47, 0.085, blue, lean=lean, base=0.46)
        for face in (-1, 1):
            fin("Wing patch", [(0.20, 0.66), (0.36, 0.95), (0.56, 0.87), (0.96, 1.05), (0.80, 0.78), (0.66, 0.60)],
                side * 0.47 + face * 0.047, 0.012, yellow, lean=lean, bevel=0, base=0.46)
        fin("Wing edge", [(-0.14, 0.54), (0.22, 1.16), (0.46, 1.08), (1.33, 1.45), (0.46, 1.13), (0.20, 1.22)],
            side * 0.47, 0.10, sky, lean=lean, bevel=0.006, base=0.46)
        fin("Tail fin", [(0.55, 0.42), (1.32, 0.86), (1.08, 0.50), (1.20, 0.36)], side * 0.24, 0.06, white,
            lean=side * 0.12)

        for y in (-0.42, 0.56):
            box("Pod arm", (side * 0.60, y, 0.38), (0.44, 0.13, 0.10), gun, 0.02)
        plate("Side shoulder", [(side * 0.38, -0.34), (side * 0.72, -0.12), (side * 0.64, 0.30), (side * 0.40, 0.16)],
              0.54, 0.66, blue, 0.025)

    for side, label in ((-1, "left"), (1, "right")):
        spin_pod(label + "_front", (side * 0.88, -0.42, 0.34), 0.15, 0.62, (gun, steel, steel))
        spin_pod(label + "_rear", (side * 0.86, 0.56, 0.34), 0.15, 0.62, (gun, steel, steel))


def genta():
    """Heavy horn gear: two thick horns, armoured brow, big side rollers and short broad fins."""
    orange = material("Genta orange armor", "#ec6a1f", 0.4, 0.32)
    maroon = material("Genta maroon armor", "#6a2420", 0.4, 0.38)
    gold = material("Genta gold trim", "#f4b52e", 0.65, 0.28)
    white = material("Genta white armor", "#ece6de", 0.2, 0.34)
    steel = material("Genta horn steel", "#cbd2d8", 0.85, 0.24)
    gun = material("Genta gunmetal", "#545c66", 0.75, 0.36)
    frame = material("Genta dark frame", "#22262e", 0.4, 0.46)
    rubber = material("Genta rubber", "#141920", 0, 0.75)
    gem = material("Genta cyan gem", "#45d8e8", 0.3, 0.12)

    plate("Keel", [(-0.56, 1.10), (-0.66, -0.60), (-0.36, -1.02), (0.36, -1.02), (0.66, -0.60), (0.56, 1.10)],
          0.20, 0.44, frame, 0.04)
    for y in (-0.70, 0.74):
        box("Axle", (0, y, 0.22), (1.7, 0.12, 0.1), gun, 0.018)
    hidden_wheels(0.74, 0.74, 0.23, rubber, gun)

    # Rahang dan tanduk ganda.
    box("Jaw", (0, -1.07, 0.40), (1.34, 0.24, 0.30), gun, 0.06)
    for x in (-0.36, -0.12, 0.12, 0.36):
        spike("Jaw tooth", (x, -1.17, 0.36), (x, -1.45, 0.32), 0.095, steel)
    for side in (-1, 1):
        spike("Horn root", (side * 0.55, -0.82, 0.55), (side * 0.80, -1.50, 0.62), 0.21, maroon, sides=6)
        cylinder("Horn collar", (side * 0.57, -0.90, 0.56), 0.22, 0.14, gold, vertices=6, bevel=0.025)
        spike("Horn tip", (side * 0.72, -1.30, 0.60), (side * 0.46, -1.95, 0.55), 0.14, steel, sides=6)

        plate("Shoulder", [(side * 0.34, -0.92), (side * 0.86, -0.62), (side * 0.92, 0.34), (side * 0.66, 0.92),
                           (side * 0.34, 0.66)], 0.52, 0.78, orange, 0.075)
        plate("Shoulder plate", [(side * 0.50, -0.56), (side * 0.78, -0.40), (side * 0.80, 0.22), (side * 0.52, 0.34)],
              0.78, 0.86, maroon, 0.03)
        plate("Shoulder stripe", [(side * 0.66, -0.36), (side * 0.73, -0.30), (side * 0.74, 0.20), (side * 0.66, 0.22)],
              0.86, 0.88, gold, 0.004)

        # Sirip belakang pendek dan lebar.
        lean = side * 0.34
        fin("Broad fin", [(0.20, 0.66), (0.54, 1.14), (0.74, 1.00), (1.30, 1.22), (1.14, 0.84), (1.26, 0.62),
                          (0.70, 0.56)], side * 0.62, 0.13, orange, lean=lean, base=0.6)
        for face in (-1, 1):
            fin("Fin patch", [(0.52, 0.72), (0.66, 0.92), (1.08, 1.04), (0.96, 0.74)],
                side * 0.62 + face * 0.069, 0.012, white, lean=lean, bevel=0, base=0.6)
        fin("Fin edge", [(0.18, 0.68), (0.54, 1.19), (0.74, 1.05), (1.28, 1.26), (0.74, 1.11), (0.52, 1.25)],
            side * 0.62, 0.15, gold, lean=lean, bevel=0.008, base=0.6)

        tube("Exhaust", (side * 0.24, 1.02, 0.56), 0.13, 0.42, steel, vertices=10)
        tube("Exhaust bore", (side * 0.24, 1.22, 0.56), 0.085, 0.07, frame, vertices=10)
        for y in (-0.44, 0.54):
            box("Pod arm", (side * 0.78, y, 0.40), (0.46, 0.17, 0.13), gun, 0.025)

    plate("Brow", [(-0.52, -0.46), (-0.30, -0.98), (0.0, -0.82), (0.30, -0.98), (0.52, -0.46), (0.0, -0.20)],
          0.62, 0.84, orange, 0.05)
    plate("Crest", [(-0.20, -0.56), (0.0, -0.90), (0.20, -0.56), (0.0, -0.40)], 0.84, 0.87, gold, 0.008)
    spike("Crest gem", (0, -0.62, 0.86), (0, -0.62, 1.01), 0.10, gem, sides=8)
    box("Cabin", (0, 0.10, 0.76), (0.62, 0.74, 0.28), maroon, 0.09)
    box("Cabin band", (0, -0.20, 0.90), (0.48, 0.09, 0.06), gem, 0.015)
    box("Engine block", (0, 0.72, 0.68), (0.58, 0.40, 0.30), gun, 0.05)
    for index in range(4):
        box("Cooling slat", (0, 0.57 + index * 0.10, 0.85), (0.46, 0.045, 0.04), steel, 0.008)

    for side, label in ((-1, "left"), (1, "right")):
        spin_pod(label + "_front", (side * 1.08, -0.42, 0.38), 0.20, 0.66, (maroon, gold, steel))
        spin_pod(label + "_rear", (side * 1.08, 0.56, 0.38), 0.20, 0.66, (maroon, gold, steel))


def nadi():
    """Balanced fork gear: U-shaped twin spear, rounded canopy and medium wings."""
    green = material("Nadi green armor", "#3f9e3a", 0.4, 0.32)
    lime = material("Nadi lime trim", "#c4ee4e", 0.3, 0.32)
    white = material("Nadi white armor", "#e8eee6", 0.2, 0.34)
    dark = material("Nadi forest armor", "#1f4d36", 0.4, 0.4)
    steel = material("Nadi spear steel", "#c6d2d4", 0.85, 0.22)
    gun = material("Nadi gunmetal", "#566069", 0.75, 0.34)
    frame = material("Nadi dark frame", "#1c252b", 0.4, 0.45)
    rubber = material("Nadi rubber", "#141920", 0, 0.75)
    amber = material("Nadi amber gem", "#ffb52e", 0.3, 0.14)

    plate("Keel", [(-0.42, 1.06), (-0.50, -0.56), (-0.24, -1.02), (0.24, -1.02), (0.50, -0.56), (0.42, 1.06)],
          0.22, 0.40, frame, 0.03)
    for y in (-0.72, 0.74):
        box("Axle", (0, y, 0.2), (1.4, 0.1, 0.09), gun, 0.015)
    hidden_wheels(0.61, 0.74, 0.21, rubber, gun)

    # Tombak bercabang berbentuk U.
    box("Fork bridge", (0, -1.14, 0.46), (0.82, 0.18, 0.16), gun, 0.04)
    cylinder("Fork gem", (0, -1.20, 0.56), 0.10, 0.09, amber, vertices=8, bevel=0.015)
    for side in (-1, 1):
        plate("Prong", [(side * 0.24, -1.14), (side * 0.22, -1.62), (side * 0.29, -2.05),
                        (side * 0.46, -1.60), (side * 0.43, -1.14)], 0.42, 0.51, steel, 0.018)
        plate("Prong ridge", [(side * 0.30, -1.18), (side * 0.31, -1.82), (side * 0.36, -1.18)], 0.51, 0.535, green, 0.004)
        spike("Prong barb", (side * 0.44, -1.30, 0.46), (side * 0.72, -1.52, 0.46), 0.075, steel)

        plate("Cheek", [(side * 0.22, -1.08), (side * 0.56, -0.96), (side * 0.72, -0.30), (side * 0.34, -0.40)],
              0.46, 0.64, white, 0.04)
        plate("Cheek inlay", [(side * 0.33, -0.95), (side * 0.52, -0.87), (side * 0.60, -0.46), (side * 0.41, -0.52)],
              0.64, 0.665, green, 0.006)
        plate("Flank", [(side * 0.36, -0.34), (side * 0.74, -0.14), (side * 0.70, 0.66), (side * 0.40, 0.92)],
              0.50, 0.68, green, 0.045)
        plate("Flank stripe", [(side * 0.56, -0.12), (side * 0.66, -0.06), (side * 0.63, 0.60), (side * 0.56, 0.62)],
              0.68, 0.70, lime, 0.004)

        # Sayap sedang yang membuka ke samping.
        lean = side * 0.55
        fin("Wing", [(0.02, 0.58), (0.42, 1.00), (0.66, 0.90), (1.30, 1.12), (1.02, 0.78), (1.16, 0.62),
                     (0.60, 0.52)], side * 0.46, 0.085, green, lean=lean, base=0.52)
        for face in (-1, 1):
            fin("Wing patch", [(0.38, 0.66), (0.54, 0.84), (1.02, 0.96), (0.88, 0.70)],
                side * 0.46 + face * 0.047, 0.012, lime, lean=lean, bevel=0, base=0.52)
        fin("Wing edge", [(0.00, 0.60), (0.42, 1.05), (0.66, 0.95), (1.28, 1.16), (0.66, 1.01), (0.40, 1.10)],
            side * 0.46, 0.10, white, lean=lean, bevel=0.006, base=0.52)

        for y in (-0.42, 0.56):
            box("Pod arm", (side * 0.70, y, 0.38), (0.44, 0.13, 0.10), gun, 0.02)

    plate("Hood", [(-0.34, -0.34), (-0.26, -1.02), (0.26, -1.02), (0.34, -0.34)], 0.54, 0.74, green, 0.07)
    plate("Hood stripe", [(-0.07, -0.42), (-0.05, -0.98), (0.05, -0.98), (0.07, -0.42)], 0.74, 0.762, lime, 0.006)
    plate("Canopy rim", [(-0.38, 0.54), (-0.42, 0.06), (-0.26, -0.40), (0.26, -0.40), (0.42, 0.06), (0.38, 0.54)],
          0.62, 0.76, white, 0.05)
    plate("Canopy", [(-0.29, 0.44), (-0.32, 0.08), (-0.19, -0.29), (0.19, -0.29), (0.32, 0.08), (0.29, 0.44)],
          0.76, 0.96, dark, 0.09)
    box("Tail deck", (0, 0.80, 0.62), (0.56, 0.44, 0.16), dark, 0.05)
    for index in range(3):
        box("Tail vent", (0, 0.68 + index * 0.12, 0.72), (0.42, 0.05, 0.035), steel, 0.008)
    spike("Tail spike", (0, 0.98, 0.62), (0, 1.30, 0.80), 0.10, white)

    for side, label in ((-1, "left"), (1, "right")):
        spin_pod(label + "_front", (side * 0.97, -0.42, 0.35), 0.16, 0.62, (dark, lime, steel))
        spin_pod(label + "_rear", (side * 0.97, 0.56, 0.35), 0.16, 0.62, (dark, lime, steel))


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
