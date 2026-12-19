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
PALETTE = {
    "lincah": ("#13adc5", "#91f9fa", "#164a65"),
    "genta": ("#e96736", "#ffb750", "#5d2b28"),
    "nadi": ("#8eae3d", "#def47d", "#36523b"),
}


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


def ring(name, radius, width, z, surface, segments=96):
    vertices = [
        (r * cos(i * 2 * pi / segments), r * sin(i * 2 * pi / segments), z)
        for r in (radius - width, radius)
        for i in range(segments)
    ]
    faces = [(i, i + segments, (i + 1) % segments + segments, (i + 1) % segments) for i in range(segments)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(surface)
    bpy.context.collection.objects.link(obj)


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


def vehicle(name):
    reset()
    if name == "lincah":
        lincah()
        export(name)
        return
    paint, accent, dark = PALETTE[name]
    paint = material("Molded armor", paint, 0.25)
    accent = material("High visibility inserts", accent, 0.15)
    dark = material("Secondary armor", dark, 0.25)
    rubber = material("Tire rubber", "#171d24", 0, 0.72)
    tread = material("Tread blocks", "#292f36", 0, 0.65)
    steel = material("Brushed alloy", "#8796a1", 0.64, 0.34)
    frame = material("Reinforced frame", "#293740", 0.35)
    glass = material("Smoked canopy", "#172c40", 0.48, 0.18)
    rear = material("Red reflector", "#f45342", 0.12)
    width, tire, span = {"genta": (0.97, 0.38, 0.93), "nadi": (0.86, 0.33, 0.91)}[name]

    box("Chassis", (0, 0.05, 0.42), (width * 1.67, 2.36, 0.24), frame, 0.07)
    box("Front axle", (0, -span, tire), (width * 2.25, 0.17, 0.16), steel)
    box("Rear axle", (0, span, tire), (width * 2.25, 0.17, 0.16), steel)
    for side in (-1, 1):
        for front in (-1, 1):
            x, y = side * width, front * span
            tire_width = 0.33 if name == "genta" else 0.27
            cylinder("Tire", (x, y, tire), tire, tire_width, rubber, axle=True, vertices=28, bevel=0.035)
            for index in range(12):
                angle = index * pi / 6
                block = box(
                    "Tread", (x, y + sin(angle) * tire * 0.96, tire - cos(angle) * tire * 0.96),
                    (tire_width * 0.80, 0.10, 0.06), tread, 0.012
                )
                block.rotation_euler.x = angle
            rim_x = x + side * (tire_width / 2 + 0.003)
            cylinder("Machined rim", (rim_x, y, tire), tire * 0.64, 0.07, steel, axle=True, vertices=16)
            cylinder("Hub insert", (rim_x + side * 0.04, y, tire), tire * 0.43, 0.03, dark, axle=True, vertices=12)
            cylinder("Hub nut", (rim_x + side * 0.06, y, tire), tire * 0.19, 0.038, accent, axle=True, vertices=6)
        box("Side guard", (side * width, 0, 0.46), (0.29, 0.91, 0.24), dark, 0.067)
        for offset in (-0.25, 0, 0.25):
            box("Side vent", (side * (width + 0.148), offset, 0.48), (0.03, 0.11, 0.07), steel, 0.012)
        box("Rear lamp", (side * 0.53, 1.22, 0.55), (0.33, 0.08, 0.12), rear, 0.025)
        for y in (-0.62, 0.91):
            cylinder("Panel screw", (side * (width - 0.19), y, 0.71), 0.05, 0.04, steel, vertices=6, bevel=0.005)

    if name == "genta":
        box("Square armor", (0, 0.06, 0.65), (1.78, 2.10, 0.33), paint, 0.14)
        box("Armored hood", (0, -0.54, 0.83), (1.09, 0.82, 0.23), dark, 0.075)
        box("Driver pod", (0, 0.32, 0.89), (0.78, 0.91, 0.32), paint, 0.115)
        box("Visor", (0, 0, 0.99), (0.66, 0.13, 0.15), glass, 0.047)
        box("Front ram", (0, -1.35, 0.43), (2.19, 0.34, 0.43), dark, 0.082)
        box("Ram impact plate", (0, -1.53, 0.43), (1.80, 0.13, 0.27), steel, 0.05)
        for x in (-0.68, -0.34, 0, 0.34, 0.68):
            box("Ram tooth", (x, -1.57, 0.42), (0.15, 0.25, 0.31), frame, 0.03)
        for side in (-1, 1):
            box("Fender armor", (side * 0.78, -0.72, 0.78), (0.50, 0.73, 0.24), paint, 0.05)
            box("Fender stripe", (side * 0.90, -0.71, 0.905), (0.10, 0.55, 0.02), accent, 0.008)
            cylinder("Exhaust cap", (side * 0.62, 0.87, 0.84), 0.13, 0.28, steel, vertices=12)
        box("Hood accent", (0, -0.55, 0.95), (0.14, 0.57, 0.018), accent, 0.007)
    else:
        plate("Compact shell", [(-0.67, 1.12), (-0.77, 0.74), (-0.64, -0.77), (-0.40, -1.13),
                                (0.40, -1.13), (0.64, -0.77), (0.77, 0.74), (0.67, 1.12)], 0.55, 0.78, paint, 0.085)
        plate("Canopy", [(-0.43, 0.56), (-0.48, 0.25), (-0.33, -0.55), (0.33, -0.55),
                         (0.48, 0.25), (0.43, 0.56)], 0.75, 1.01, glass, 0.09)
        box("Rear radiator", (0, 0.79, 0.83), (0.80, 0.62, 0.18), dark, 0.065)
        for index in range(5):
            box("Radiator slat", (0, 0.55 + index * 0.11, 0.93), (0.60, 0.042, 0.025), steel, 0.008)
        box("Bumper crossbar", (0, -1.45, 0.45), (1.74, 0.24, 0.25), steel, 0.073)
        box("Crossbar insert", (0, -1.58, 0.45), (0.91, 0.05, 0.13), dark, 0.022)
        for side in (-1, 1):
            box("Bumper cheek", (side * 0.79, -1.26, 0.45), (0.25, 0.63, 0.27), steel, 0.07)
            box("Upper marker", (side * 0.59, 0.05, 0.80), (0.13, 0.78, 0.04), accent, 0.016)
            box("Downturned guard", (side * 0.84, -1.47, 0.37), (0.25, 0.25, 0.22), paint, 0.04)
    for side in (-1, 1):
        box("Front light", (side * 0.46, -1.15, 0.65), (0.28, 0.10, 0.09), accent, 0.02)
    export(name)


def arena():
    reset()
    base = material("Steel base", "#202831", 0.42)
    surface = material("Scuffed blue steel", "#334653", 0.23, 0.57)
    paint = material("Muted track paint", "#4b6470", 0.12)
    dark = material("Black warning paint", "#202a29", 0.15)
    lime = material("Warning paint", "#c5db5e", 0.08)
    metal = material("Rim fasteners", "#84949f", 0.62)
    cylinder("Bench platter", (0, 0, -0.37), 10.8, 0.60, base, vertices=96, bevel=0.075)
    cylinder("Duel surface", (0, 0, -0.08), 10.77, 0.16, surface, vertices=96, bevel=0.022)
    ring("Outer border", 10.77, 0.49, 0.012, dark)
    ring("Inner perimeter", 10.22, 0.052, 0.012, lime)
    ring("Center target", 2.1, 0.045, 0.012, paint)
    ring("Outer track marker", 7.4, 0.023, 0.012, paint)
    for index in range(40):
        angle = index * pi / 20
        stripe = box("Perimeter warning stripe", (10.52 * cos(angle), 10.52 * sin(angle), 0.013),
                     (0.44, 0.22, 0.012), lime, 0.008)
        stripe.rotation_euler.z = angle + 0.31
    for index in range(16):
        angle = (index + 0.5) * pi / 8
        cylinder("Steel fastener", (9.96 * cos(angle), 9.96 * sin(angle), 0.016), 0.095, 0.026, metal,
                 vertices=6, bevel=0.007)
    for index in range(4):
        angle = index * pi / 2
        for offset in (-0.17, 0.17):
            mark = box("Starting grid mark", (4.95 * cos(angle) - offset * sin(angle),
                                               4.95 * sin(angle) + offset * cos(angle), 0.012),
                       (0.68, 0.055, 0.011), paint, 0.005)
            mark.rotation_euler.z = angle
    for index in range(2):
        mark = box("Center crosshair", (0, 0, 0.013), (0.065, 0.82, 0.01), paint, 0.004)
        mark.rotation_euler.z = index * pi / 2
    export("arena")


if __name__ == "__main__":
    wanted = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [*PALETTE, "arena"]
    for asset in wanted:
        arena() if asset == "arena" else vehicle(asset)
