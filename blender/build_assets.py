"""Build the editable Blender scenes and browser GLB assets.

Run from the repository root with:
    blender -b --python blender/build_assets.py
"""
from math import cos, pi, sin
from pathlib import Path

import bpy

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
    groups = {}
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH":
            groups.setdefault(obj.data.materials[0].name, []).append(obj)
    for objects in groups.values():
        bpy.ops.object.select_all(action="DESELECT")
        for obj in objects:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = objects[0]
        if len(objects) > 1:
            bpy.ops.object.join()
    bpy.ops.export_scene.gltf(filepath=str(target), export_format="GLB")


def vehicle(name):
    reset()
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
    width, tire, span = {"lincah": (0.83, 0.31, 0.96), "genta": (0.97, 0.38, 0.93), "nadi": (0.86, 0.33, 0.91)}[name]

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

    if name == "lincah":
        plate("Arrow shell", [(-0.65, 1.18), (-0.81, 0.46), (-0.52, -0.67), (-0.26, -1.15),
                              (0.26, -1.15), (0.52, -0.67), (0.81, 0.46), (0.65, 1.18)], 0.55, 0.73, paint, 0.065)
        plate("Raked canopy", [(-0.34, 0.50), (-0.39, 0.05), (-0.19, -0.60), (0.19, -0.60),
                               (0.39, 0.05), (0.34, 0.50)], 0.71, 0.93, glass, 0.075)
        plate("Arc bumper", [(-0.99, -1.19), (-0.83, -1.51), (-0.43, -1.73), (0.43, -1.73),
                              (0.83, -1.51), (0.99, -1.19), (0.72, -1.23), (0.35, -1.45),
                              (-0.35, -1.45), (-0.72, -1.23)], 0.30, 0.54, steel, 0.05)
        for side in (-1, 1):
            plate("Swept shoulder", [(side * 0.48, -0.30), (side * 0.81, 0.64),
                                      (side * 0.74, 1.26), (side * 0.44, 0.93)], 0.70, 0.91, paint, 0.04)
            plate("Shoulder stripe", [(side * 0.51, -0.20), (side * 0.58, 0.58),
                                       (side * 0.65, 0.95), (side * 0.60, 0.48)], 0.91, 0.926, accent, 0.009)
        box("Spoiler brace", (0, 1.06, 0.81), (0.81, 0.13, 0.24), dark)
        box("Rear wing", (0, 1.09, 0.98), (1.58, 0.31, 0.10), paint)
    elif name == "genta":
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
    for vehicle_name in PALETTE:
        vehicle(vehicle_name)
    arena()
