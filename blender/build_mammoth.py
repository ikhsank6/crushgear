"""Mammoth: gear bertema gajah purba dengan capit gading dan roda mahkota.

Dipisah dari build_assets.py dan hanya meminjam fungsi bantunya.
    blender -b --python blender/build_mammoth.py
Tambahkan ``-- --preview <folder>`` untuk merender empat sudut pandang dari adegan studio.
"""

from math import cos, pi, sin
import json
import struct
import sys
from pathlib import Path

import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_assets import (  # noqa: E402
    ROOT,
    box,
    cylinder,
    decal,
    export,
    fin,
    finish_painted_model,
    glow,
    join_as,
    inset,
    lathe,
    lettering,
    loft,
    material,
    mesh_object,
    panel,
    plate,
    rail,
    reset,
    side_panel,
)

# Penghematan berkas: komponen mungil tidak perlu tepi membulat dan segmennya cukup sedikit.
# Bentuk besarnya tidak berubah, tetapi model jadi seringan Skyfang.
TINY = 0.06
FEWER = {28: 18, 24: 16, 20: 14, 16: 12, 14: 10, 12: 10, 10: 8}
_box, _rail, _panel, _lathe, _cylinder = box, rail, panel, lathe, cylinder


def box(name, position, size, surface, bevel=0.035):
    return _box(name, position, size, surface, 0 if min(size) < TINY else bevel)


def rail(name, start, end, width, height, surface, edge=0.008):
    return _rail(name, start, end, width, height, surface, 0 if min(width, height) < TINY else edge)


def panel(name, points, surface, thickness=0.02, bevel=0):
    return _panel(name, points, surface, thickness, 0 if thickness < TINY else bevel)


def lathe(name, origin, axis, profile, surface, segments=24):
    obj = _lathe(name, origin, axis, profile, surface, FEWER.get(segments, segments))
    if segments >= 10:
        smooth_sides(obj)
    return obj


def cylinder(name, position, radius, depth, surface, axle=False, vertices=24, bevel=0.02):
    if radius < 0.05:
        vertices, bevel = 6, 0
    obj = _cylinder(name, position, radius, depth, surface, axle, FEWER.get(vertices, vertices), bevel)
    if vertices >= 10:
        smooth_sides(obj)
    return obj


def smooth_sides(obj):
    """Permukaan halus berbagi verteks antar sisi, jadi lebih ringan sekaligus tetap bulat."""
    for polygon in obj.data.polygons:
        if len(polygon.vertices) == 4:
            polygon.use_smooth = True


def compact(path):
    """Simpan normal sebagai byte (KHR_mesh_quantization, didukung langsung oleh three.js)."""
    data = path.read_bytes()
    json_length = struct.unpack_from("<I", data, 12)[0]
    scene = json.loads(data[20 : 20 + json_length])
    start = 20 + json_length
    blob = data[start + 8 : start + 8 + struct.unpack_from("<I", data, start)[0]]
    normals = {p["attributes"]["NORMAL"] for mesh in scene["meshes"] for p in mesh["primitives"]}
    packed = bytearray()
    for index, view in enumerate(scene["bufferViews"]):
        offset = view.get("byteOffset", 0)
        chunk = blob[offset : offset + view["byteLength"]]
        owners = [i for i, item in enumerate(scene["accessors"]) if item.get("bufferView") == index]
        if len(owners) == 1 and owners[0] in normals:
            accessor = scene["accessors"][owners[0]]
            assert accessor["componentType"] == 5126 and not accessor.get("byteOffset")
            values = struct.unpack(f"<{accessor['count'] * 3}f", chunk)
            chunk = b"".join(
                struct.pack("<3bx", *(round(max(-1.0, min(1.0, v)) * 127) for v in values[i : i + 3]))
                for i in range(0, len(values), 3)
            )
            accessor.update(componentType=5120, normalized=True)
            view["byteStride"] = 4
        view.update(byteOffset=len(packed), byteLength=len(chunk))
        packed += chunk + bytes(-len(chunk) % 4)
    scene["buffers"][0]["byteLength"] = len(packed)
    for key in ("extensionsUsed", "extensionsRequired"):
        scene[key] = sorted({*scene.get(key, []), "KHR_mesh_quantization"})
    text = json.dumps(scene, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    path.write_bytes(
        struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(packed))
        + struct.pack("<I4s", len(text), b"JSON")
        + text
        + struct.pack("<I4s", len(packed), b"BIN\0")
        + packed
    )


def sweep(name, points, widths, heights, surface, lift=0.0, shift=0.0, origin=(0, 0, 0)):
    """Batang membulat (penampang segi delapan) yang mengikuti ``points``: gading dan selang."""
    points = [Vector(point) for point in points]
    origin = Vector(origin)
    vertices = []
    for index, (point, width, height) in enumerate(zip(points, widths, heights)):
        ahead = (points[min(index + 1, len(points) - 1)] - points[max(index - 1, 0)]).normalized()
        side = ahead.cross(Vector((0, 0, 1))).normalized()
        up = side.cross(ahead).normalized()
        w, h = width / 2, height / 2
        center = point + up * lift + side * shift - origin
        for u, v in (
            (-w, -h * 0.45),
            (-w * 0.6, -h),
            (w * 0.6, -h),
            (w, -h * 0.45),
            (w, h * 0.45),
            (w * 0.6, h),
            (-w * 0.6, h),
            (-w, h * 0.45),
        ):
            vertices.append(tuple(center + side * u + up * v))
    faces = [tuple(range(8)), tuple(range((len(points) - 1) * 8, len(points) * 8))]
    for ring in range(len(points) - 1):
        a, b = ring * 8, (ring + 1) * 8
        faces += [(a + i, a + (i + 1) % 8, b + (i + 1) % 8, b + i) for i in range(8)]
    obj = mesh_object(name, vertices, faces, surface)
    obj.location = origin
    smooth_sides(obj)
    return obj


def half_disc(radius, center_y=-1.22, steps=18):
    return [
        (radius * cos(pi + i * pi / steps), center_y + radius * sin(pi + i * pi / steps)) for i in range(steps + 1)
    ]


def slope(sections, side, y, t, lift=0.0):
    """Titik pada bidang miring loft: t = 0 di bahu, 1 di tepi atas."""
    for a, b in zip(sections, sections[1:]):
        if y <= b[0]:
            break
    f = (y - a[0]) / (b[0] - a[0])
    half, shoulder, top, top_half = (a[i] + (b[i] - a[i]) * f for i in (1, 3, 4, 5))
    dx, dz = half - top_half, top - shoulder
    length = (dx * dx + dz * dz) ** 0.5
    return (
        side * (half - dx * t + lift * dz / length),
        y,
        shoulder + dz * t + lift * dx / length,
    )


def crown_wheel(silver, gunmetal, black, blue):
    """Lonceng perak berbibir lebar yang berujung mahkota lima duri pipih."""
    hub = (0.93, -0.57, 0.31)
    side = (1, 0, 0)
    parts = [
        lathe("Axle root", hub, side, [(-0.13, 0.15), (-0.05, 0.15)], black, 12),
        lathe("Bell lip", hub, side, [(-0.06, 0.27), (-0.035, 0.30), (0.0, 0.30), (0.018, 0.272)], silver, 28),
        lathe("Bell", hub, side, [(0.01, 0.268), (0.05, 0.252), (0.195, 0.188), (0.21, 0.172)], silver, 24),
        lathe("Bell seam", hub, side, [(0.205, 0.166), (0.222, 0.166)], black, 16),
        lathe("Crown base", hub, side, [(0.218, 0.178), (0.27, 0.172), (0.285, 0.13)], silver, 10),
        lathe("Crown core", hub, side, [(0.28, 0.085), (0.31, 0.075)], blue, 10),
    ]
    for i in range(5):
        a = i * 2 * pi / 5 + pi / 2
        c, s = cos(a), sin(a)

        def at(offset, radius, across=0.0):
            return (hub[0] + offset, hub[1] + radius * c - across * s, hub[2] + radius * s + across * c)

        # Duri berpunggung tajam: segitiga lebar di pangkal, satu titik di ujung.
        base = [at(0.235, 0.172, -0.098), at(0.235, 0.198), at(0.235, 0.172, 0.098), at(0.235, 0.11)]
        parts.append(
            mesh_object(
                "Crown spike", [*base, at(0.475, 0.15)], [(0, 1, 2, 3), (0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)], silver
            )
        )
        b = a + pi / 5
        for j in range(3):
            o = 0.066 + j * 0.036
            r = 0.254 - (o - 0.05) * 0.44
            w = 0.045 - j * 0.006
            parts.append(
                rail(
                    "Bell vent",
                    (hub[0] + o, hub[1] + r * cos(b) + w * sin(b), hub[2] + r * sin(b) - w * cos(b)),
                    (hub[0] + o, hub[1] + r * cos(b) - w * sin(b), hub[2] + r * sin(b) + w * cos(b)),
                    0.015,
                    0.02,
                    gunmetal,
                )
            )
    wheel = join_as("spin_right_front", parts)
    for name, x, y in (("spin_left_front", -0.93, -0.57), ("spin_right_rear", 0.93, 0.50), ("spin_left_rear", -0.93, 0.50)):
        copy = wheel.copy()
        copy.name = name
        copy.location = (x, y, 0.31)
        copy.scale.x = 1 if x > 0 else -1
        bpy.context.collection.objects.link(copy)


def tusks(silver, pale, gunmetal, black, blue):
    """Dua gading perak pipih yang rebah di kiri kanan cakram; pangkalnya engsel capit."""
    hinge = (0.665, -1.10, 0.30)
    path = [
        (0.655, -1.00, 0.29), (0.675, -1.10, 0.295), (0.695, -1.30, 0.30), (0.695, -1.52, 0.305),
        (0.655, -1.74, 0.31), (0.58, -1.95, 0.32), (0.475, -2.14, 0.335), (0.34, -2.34, 0.355),
    ]
    parts = [
        sweep("Tusk", path, [0.23, 0.285, 0.30, 0.275, 0.24, 0.195, 0.13, 0.012],
              [0.17, 0.22, 0.235, 0.225, 0.20, 0.165, 0.115, 0.012], silver, origin=hinge),
        sweep("Tusk keel", path[1:7], [0.31, 0.325, 0.30, 0.262, 0.212, 0.14], [0.05, 0.055, 0.055, 0.05, 0.045, 0.03],
              gunmetal, origin=hinge),
    ]

    def face(points, lift):
        # Koordinat (menyamping, sepanjang) terhadap garis tengah gading.
        out = []
        for u, y in points:
            for a, b in zip(path, path[1:]):
                if y >= b[1]:
                    break
            f = (y - a[1]) / (b[1] - a[1])
            top = [0.085, 0.11, 0.1175, 0.1125, 0.10, 0.0825, 0.0575, 0.006]
            k = path.index(a)
            out.append((a[0] + (b[0] - a[0]) * f + u, y, a[2] + (b[2] - a[2]) * f + top[k] + (top[k + 1] - top[k]) * f + lift))
        return out

    plate_outline = [(-0.055, -1.05), (0.055, -1.05), (0.088, -1.13), (0.088, -1.44), (0.0, -1.56), (-0.088, -1.44), (-0.088, -1.13)]
    parts.append(panel("Tusk recess", face(plate_outline, -0.004), black, 0.012))
    parts.append(panel("Tusk plate", face(inset(plate_outline, 0.86), 0.006), pale, 0.012))
    for u in (-0.03, 0.03):
        parts.append(panel("Tusk slot", face([(u - 0.012, -1.12), (u + 0.012, -1.12), (u + 0.012, -1.28), (u - 0.012, -1.28)], 0.019), black, 0.004))
    for y, paint, lift, w in ((-1.33, black, 0.019, 0.05), (-1.40, black, 0.019, 0.05), (-1.60, gunmetal, 0.003, 0.085), (-1.68, gunmetal, 0.003, 0.08), (-1.76, gunmetal, 0.003, 0.07)):
        for s in (-1, 1):
            parts.append(panel("Chevron", face([(0, y - 0.045), (s * w, y), (s * w, y + 0.026), (0, y - 0.019)], lift), paint, 0.006))
    gem = [(0, -1.86), (0.05, -1.95), (0.005, -2.07), (-0.045, -1.97)]
    parts.append(panel("Tip bezel", face(gem, 0.0), gunmetal, 0.01))
    parts.append(panel("Tip facet", face(inset(gem, 0.66), 0.009), blue, 0.006))
    right = join_as("snap_right", parts)
    left = right.copy()
    left.name = "snap_left"
    left.location.x = -right.location.x
    left.scale.x = -1
    bpy.context.collection.objects.link(left)


def mammoth():
    bpy.context.scene["edge_segments"] = 1
    silver = material("Mammoth silver", "#858e9c", 0.7, 0.3, 0.16)
    pale = material("Mammoth plate", "#c3cad3", 0.35, 0.34, 0.12)
    gunmetal = material("Mammoth gunmetal", "#4b5361", 0.64, 0.35, 0.12)
    bronze = material("Mammoth bronze", "#65402a", 0.62, 0.31, 0.25)
    umber = material("Mammoth umber", "#40291c", 0.5, 0.4, 0.15)
    black = material("Mammoth rubber", "#14151a", 0.05, 0.6)
    blue = material("Mammoth cobalt", "#1259b8", 0.3, 0.28, 0.3)
    pink = material("Mammoth trim", "#e83f77", 0.12, 0.34, 0.2)
    amber = material("Mammoth caution", "#ffae1a", 0.1, 0.35)
    ice = glow("Arc light", "#47dfff", 2.4)
    ember = glow("Mammoth eye", "#ff5114", 3.2)

    # Rangka, gandar, dan badan tengah.
    box("Floor pan", (0, 0.16, 0.22), (0.86, 1.98, 0.18), black, 0.03)
    box("Motor housing", (0, 0.24, 0.42), (0.98, 1.72, 0.26), umber, 0.04)
    box("Neck block", (0, -0.78, 0.42), (0.60, 0.44, 0.30), gunmetal, 0.04)
    for side in (-1, 1):
        for y in (-0.57, 0.50):
            box("Axle carrier", (side * 0.60, y, 0.31), (0.44, 0.27, 0.22), gunmetal, 0.03)
            lathe("Axle collar", (side * 0.76, y, 0.31), (side, 0, 0), [(0, 0.19), (0.08, 0.19), (0.11, 0.16)], silver, 16)
        for i in range(5):
            box("Side rib", (side * 0.51, -0.21 + 0.09 * i, 0.37), (0.06, 0.045, 0.15), gunmetal, 0)
        lettering(side, "MAMMOTH", 0.38, 0.612, 0.38, 0.085, 0, lambda y, z: 0.885, pale, 0.004)

    crown_wheel(silver, gunmetal, black, blue)

    # Pelat telinga: badan perunggu tebal, muka perak berkisi yang landai ke luar.
    def ear(side, points, lift):
        return [(side * u, v, 0.865 - 0.38 * (u - 0.40) + 0.20 * (v + 0.5) + lift) for u, v in points]

    shield = [(0.38, -0.06), (0.885, -0.10), (0.875, -0.33), (0.80, -0.58), (0.68, -0.78), (0.52, -0.95), (0.38, -0.95)]
    rear_face = [(0.40, -0.10), (0.845, -0.135), (0.835, -0.32), (0.812, -0.415), (0.40, -0.40)]
    front_face = [(0.40, -0.425), (0.803, -0.44), (0.765, -0.57), (0.65, -0.76), (0.515, -0.90), (0.40, -0.90)]
    for side in (-1, 1):
        panel("Ear armour", ear(side, shield, -0.30), bronze, 0.30, 0.022)
        panel("Ear skirt", ear(side, inset(shield, 0.95), -0.36), umber, 0.08)
        panel("Ear reveal", ear(side, inset(shield, 0.955), -0.004), black, 0.012)
        panel("Ear rear plate", ear(side, rear_face, 0.006), pale, 0.02)
        panel("Ear front plate", ear(side, front_face, 0.006), pale, 0.02)
        for i in range(4):
            v = -0.172 - 0.058 * i
            panel("Ear slot", ear(side, [(0.49, v), (0.77, v - 0.012), (0.77, v - 0.036), (0.49, v - 0.024)], 0.027), black, 0.004)
        patch = [(0.46, -0.54), (0.66, -0.55), (0.60, -0.70), (0.52, -0.80), (0.46, -0.80)]
        panel("Rivet seam", ear(side, inset(patch, 1.09), 0.026), black, 0.003)
        panel("Rivet patch", ear(side, patch, 0.027), pale, 0.007)
        for u, v in ((0.435, -0.13), (0.80, -0.165), (0.435, -0.37), (0.79, -0.385), (0.485, -0.57), (0.625, -0.575), (0.485, -0.77)):
            lathe("Rivet", ear(side, [(u, v)], 0.026)[0], (side * 0.40, 0, 1), [(0, 0.014), (0.013, 0.012)], gunmetal, 6)
        # Kisi samping di sudut depan telinga.
        for i in range(4):
            drop = -0.085 - 0.048 * i
            a, b = ear(side, [(0.795, -0.61), (0.69, -0.785)], drop)
            rail("Ear grille", a, b, 0.03, 0.02, black)

    # Kepala perak; pelat biru di dahi dan kaca samping berbingkai merah muda.
    head = [
        (-1.04, 0.17, 0.46, 0.62, 0.74, 0.10),
        (-0.84, 0.29, 0.44, 0.74, 0.91, 0.155),
        (-0.50, 0.375, 0.44, 0.83, 1.06, 0.195),
        (-0.12, 0.40, 0.46, 0.87, 1.17, 0.215),
        (0.05, 0.37, 0.52, 0.86, 1.17, 0.205),
    ]
    loft("Cranium", head, silver, 0.02)

    def crest(name, outline, paint, lift):
        # Potong pada batas penampang supaya decal menempel di dua kemiringan.
        for low, high in ((-1.04, -0.84), (-0.84, -0.50), (-0.50, -0.12)):
            piece = clip(outline, low, high)
            if len(piece) > 2:
                decal(name, head, piece, paint, lift)

    crest("Brow enamel", [(-0.15, -0.14), (0.15, -0.14), (0.125, -0.62), (0.085, -0.80), (-0.085, -0.80), (-0.125, -0.62)], blue, 0.004)
    crest("Brow plate", [(-0.105, -0.18), (0.105, -0.18), (0.10, -0.36), (0.06, -0.39), (0.06, -0.47), (0.10, -0.51),
                         (0.082, -0.72), (-0.082, -0.72), (-0.10, -0.51), (-0.06, -0.47), (-0.06, -0.39), (-0.10, -0.36)], pale, 0.013)
    for y in (-0.225, -0.27, -0.315):
        crest("Brow slot", [(-0.055, y), (0.055, y), (0.055, y - 0.022), (-0.055, y - 0.022)], black, 0.021)
    crest("Caution bezel", [(-0.058, -0.565), (0.058, -0.565), (0, -0.675)], black, 0.021)
    crest("Caution", [(-0.038, -0.576), (0.038, -0.576), (0, -0.652)], amber, 0.028)
    for side in (-1, 1):
        def glass(name, points, paint, lift):
            panel(name, [slope(head, side, y, t, lift) for y, t in points], paint, 0.004)

        # Tiap panel dibelah di y = -0.50 karena bidang kepala menekuk di sana.
        for name, scale, paint, lift in (("Window trim", 1.0, pink, 0.005), ("Window", 0.80, blue, 0.012)):
            rear = [(-0.16, 0.84), (-0.13, 0.30), (-0.22, 0.12), (-0.50, 0.16), (-0.50, 0.80)]
            mid = 0.47
            glass(name, [(-0.33 + (y + 0.33) * (scale if y > -0.49 else 1), mid + (t - mid) * scale) for y, t in rear], paint, lift)
            glass(name, [(-0.50, mid + 0.33 * scale), (-0.50, mid - 0.31 * scale), (-0.50 - 0.12 * scale, 0.56)], paint, lift)
        for i in range(2):
            y = -0.27 - 0.07 * i
            glass("Glass glint", [(y, 0.62), (y - 0.03, 0.62), (y - 0.09, 0.34), (y - 0.06, 0.34)], ice, 0.018)
        # Mata jingga memanjang di pelipis, tepat di atas tepi pelat telinga.
        lens = [(-0.825, 0.14), (-0.79, 0.42), (-0.60, 0.40), (-0.545, 0.10), (-0.64, 0.05)]
        glass("Eye socket", lens, black, 0.004)
        glass("Eye", inset(lens, 0.78), ember, 0.012)
        box("Crest post", (side * 0.155, -0.015, 1.19), (0.10, 0.15, 0.10), silver, 0)
        # Pipi berbuku yang mengapit pangkal belalai.
        cheek = [(side * 0.25, -0.86, 0.66), (side * 0.325, -1.00, 0.63), (side * 0.335, -1.14, 0.56), (side * 0.27, -1.27, 0.46)]
        sweep("Cheek", cheek, [0.13, 0.17, 0.155, 0.05], [0.15, 0.20, 0.17, 0.05], silver)
        sweep("Cheek band", [(side * 0.33, -1.045, 0.612), (side * 0.337, -1.085, 0.59)], [0.182, 0.18], [0.21, 0.205], gunmetal)
    box("Crest notch", (0, -0.0, 1.165), (0.21, 0.13, 0.045), black, 0)
    crown = [(-0.15, -0.79), (0.15, -0.79), (0.115, -0.838), (-0.115, -0.838)]
    decal("Bridge star", head, crown, blue, 0.006)
    decal("Bridge star", head, [(-0.115, -0.845), (0.115, -0.845), (0.13, -0.93), (0, -1.02), (-0.13, -0.93)], blue, 0.006)

    # Belalai tebal beruas yang turun dan rebah di atas cakram.
    trunk = [(0, -0.94, 0.70), (0, -1.06, 0.685), (0, -1.20, 0.625), (0, -1.34, 0.545), (0, -1.47, 0.475), (0, -1.60, 0.445)]
    widths = [0.27, 0.33, 0.30, 0.245, 0.185, 0.10]
    heights = [0.22, 0.27, 0.25, 0.21, 0.16, 0.08]
    sweep("Trunk", trunk, widths, heights, silver)
    for t in (1.0, 1.65, 2.2, 2.75, 3.3, 3.85):
        i = int(t)
        a, b = Vector(trunk[i]), Vector(trunk[i + 1])
        f = t - i
        p, d = a.lerp(b, f), (b - a).normalized() * 0.018
        w = widths[i] + (widths[i + 1] - widths[i]) * f
        h = heights[i] + (heights[i + 1] - heights[i]) * f
        sweep("Trunk seam", [p - d, p + d], [w * 1.035] * 2, [h * 1.05] * 2, gunmetal)
    for s in (-1, 1):
        lathe("Nostril", (s * 0.022, -1.595, 0.452), (0, -1, 0.1), [(0, 0.016), (0.012, 0.013)], black, 8)

    # Cakram lonjong dengan garis merah di bibir depan dan paku di permukaannya.
    def stadium(radius, back=-0.94):
        return half_disc(radius, -1.33, 14) + [(radius, back), (-radius, back)]

    plate("Disc base", stadium(0.375), 0.13, 0.20, black, 0.01)
    plate("Disc rim", stadium(0.405), 0.20, 0.285, gunmetal, 0.016)
    plate("Disc groove", stadium(0.375), 0.285, 0.305, black, 0)
    plate("Disc deck", stadium(0.365), 0.305, 0.385, silver, 0.022)
    arc = [(0.378 * cos(a), -1.33 + 0.378 * sin(a)) for a in (pi * 1.2 + i * pi * 0.6 / 10 for i in range(11))]
    arc += [(x * 0.93, -1.33 + (y + 1.33) * 0.93) for x, y in reversed(arc)]
    plate("Disc stripe", arc, 0.325, 0.362, pink, 0)
    for i in range(9):
        a = pi * 0.98 + i * pi * 1.04 / 8
        p = Vector((0.27 * cos(a), -1.33 + 0.27 * sin(a), 0.388))
        d = Vector((cos(a + i % 2 * 1.2), sin(a + i % 2 * 1.2), 0)) * 0.028
        rail("Deck cleat", p - d, p + d, 0.018, 0.016, gunmetal)

    # Gading rebah di kiri kanan cakram.
    for side in (-1, 1):
        rail("Tusk arm", (side * 0.26, -0.98, 0.27), (side * 0.64, -1.09, 0.28), 0.17, 0.10, gunmetal, 0.012)
        cylinder("Tusk pin", (side * 0.665, -1.10, 0.18), 0.09, 0.05, black, vertices=14, bevel=0)
    tusks(silver, pale, gunmetal, black, blue)

    # Geladak tengah berusuk, inti daya, dan dua pasang selang ke kepala.
    box("Spine deck", (0, 0.20, 0.70), (0.80, 0.46, 0.30), umber, 0.02)
    for y in (0.075, 0.125, 0.175, 0.225, 0.275):
        box("Spine rib", (0, y, 0.862), (0.40, 0.024, 0.03), black, 0)
    lathe("Core bezel", (0, 0.175, 0.862), (0, 0, 1), [(0, 0.082), (0.03, 0.078)], bronze, 16)
    lathe("Core", (0, 0.175, 0.875), (0, 0, 1), [(0, 0.05), (0.024, 0.045)], ice, 14)
    for side in (-1, 1):
        for x in (0.285, 0.36):
            hose = [(side * x, 0.0, 0.865), (side * x, 0.16, 0.90), (side * x, 0.33, 0.885)]
            sweep("Hose core", hose, [0.05] * 3, [0.05] * 3, black)
            for i in range(7):
                y = 0.03 + i * 0.044
                lathe("Hose bead", (side * x, y, 0.872 + 0.028 * sin(pi * (y / 0.33))), (0, 1, 0),
                      [(-0.017, 0.026), (-0.006, 0.038), (0.006, 0.038), (0.017, 0.026)], silver, 8)

    # Fender belakang perunggu, pelat biru berbaut, dan paket kisi di atasnya.
    fender = [(0.42, -0.03), (0.76, -0.03), (0.85, 0.03), (0.885, 0.14), (0.885, 0.62), (0.84, 0.96), (0.42, 0.96)]
    for side in (-1, 1):
        def flat(points):
            return [(side * u, v) for u, v in points]

        plate("Rear fender", flat(fender), 0.49, 0.73, bronze, 0.035)
        plate("Fender sill", flat(inset(fender, 0.97)), 0.43, 0.50, umber, 0.01)
        bracket = [(0.49, 0.05), (0.70, 0.01), (0.82, 0.07), (0.862, 0.17), (0.862, 0.44), (0.775, 0.44), (0.765, 0.27), (0.70, 0.23), (0.49, 0.23)]
        plate("Blue bracket", flat(bracket), 0.72, 0.757, blue, 0.008)
        for i in range(4):
            box("Bracket slot", (side * 0.818, 0.24 + 0.05 * i, 0.758), (0.05, 0.016, 0.006), black, 0)
        lathe("Bracket bolt", (side * 0.605, 0.135, 0.755), (0, 0, 1), [(0, 0.05), (0.016, 0.046)], silver, 14)
        lathe("Bolt socket", (side * 0.605, 0.135, 0.77), (0, 0, 1), [(0, 0.026), (0.005, 0.025)], black, 6)
        box("Louvre pack", (side * 0.655, 0.615, 0.79), (0.225, 0.68, 0.15), umber, 0.014)
        for i in range(6):
            box("Louvre", (side * 0.655, 0.425 + 0.09 * i, 0.868), (0.165, 0.064, 0.05), bronze, 0)
        box("Louvre mouth", (side * 0.655, 0.32, 0.867), (0.15, 0.06, 0.006), black, 0)
        for i in range(3):
            box("Tail louvre", (side * 0.832, 0.80 + 0.055 * i, 0.735), (0.055, 0.022, 0.012), black, 0)

    # Menara buritan: punuk perunggu, pelat depan berbaut, dua pendorong, dan mahkota ekor.
    turret = [
        (0.30, 0.17, 0.72, 0.84, 0.92, 0.09),
        (0.46, 0.27, 0.70, 0.98, 1.13, 0.14),
        (0.74, 0.31, 0.68, 1.06, 1.33, 0.165),
        (1.04, 0.31, 0.64, 1.04, 1.39, 0.165),
        (1.25, 0.28, 0.60, 0.98, 1.33, 0.15),
    ]
    loft("Turret", turret, bronze, 0.026)
    box("Turret bed", (0, 0.78, 0.70), (0.82, 0.96, 0.22), umber, 0.03)
    for name, scale, paint, lift in (("Dorsal trim", 1, pink, 0.004), ("Dorsal plate", 0.84, pale, 0.011)):
        for low, high in ((0.46, 0.74), (0.74, 1.04), (1.04, 1.25)):
            outline = [(0, 0.64), (0.10, 0.75), (0.14, 0.92), (0.14, 1.22), (-0.14, 1.22), (-0.14, 0.92), (-0.10, 0.75)]
            piece = clip([(x * scale, 0.95 + (y - 0.95) * (scale if y < 1.2 else 0.96)) for x, y in outline], low, high)
            decal(name, turret, piece, paint, lift)
    for i, w in enumerate((0.075, 0.066, 0.057, 0.048)):
        y = 1.02 - i * 0.05
        decal("Dorsal slot", turret, [(-w, y), (w, y), (w, y - 0.02), (-w, y - 0.02)], black, 0.019)
    for side in (-1, 1):
        fork = [(side * 0.05, 0.315, 0.90), (side * 0.27, 0.315, 0.885), (side * 0.29, 0.47, 0.96), (side * 0.20, 0.45, 0.965)]
        panel("Fork trim", [(x, y, z - 0.012) for x, y, z in ((fork[0][0], 0.302, 0.885), (side * 0.285, 0.302, 0.872), (side * 0.305, 0.485, 0.955), fork[3])], pink, 0.012)
        panel("Fork plate", fork, pale, 0.014)
        lathe("Fork bolt", (side * 0.225, 0.375, 0.93), (0, -0.4, 1), [(0, 0.024), (0.014, 0.021)], gunmetal, 8)
        rail("Turret strake", (side * 0.335, 0.42, 0.90), (side * 0.335, 1.26, 1.02), 0.035, 0.05, umber, 0)
        jet = (side * 0.435, 1.16, 0.93)
        lathe("Booster", jet, (0, -1, -0.06), [(0, 0.085), (0.03, 0.105), (0.16, 0.112), (0.38, 0.085), (0.80, 0.006)], silver, 14)
        lathe("Booster mouth", jet, (0, 1, 0.06), [(-0.01, 0.075), (0.012, 0.07)], black, 14)
        for i in range(2):
            rail("Booster line", (side * (0.50 - 0.05 * i), 1.06, 1.01 + 0.025 * i), (side * (0.475 - 0.035 * i), 0.80, 0.975 + 0.015 * i), 0.014, 0.014, gunmetal)
        fin("Turret vent", [(0.62, 0.86), (0.70, 0.99), (1.10, 0.98), (1.16, 0.86)], side * 0.312, 0.03, black, bevel=0)
        for i in range(4):
            box("Turret slat", (side * 0.329, 0.74 + 0.10 * i, 0.92), (0.014, 0.045, 0.10), silver, 0)
        box("Tail lamp", (side * 0.27, 1.275, 0.55), (0.17, 0.02, 0.055), ember, 0)
    box("Rear bumper", (0, 1.17, 0.42), (0.84, 0.20, 0.22), gunmetal, 0.03)
    for x, length in ((-0.19, 0.17), (0, 0.21), (0.19, 0.17)):
        panel("Tail crown", [(x - 0.095, 1.20, 1.0), (x + 0.095, 1.20, 1.0), (x, 1.24 + length, 1.10)], gunmetal, 0.07)

    finish_painted_model()


def clip(outline, low, high):
    """Potong poligon (x, y) cembung-atau-lekuk pada low <= y <= high (Sutherland-Hodgman)."""
    for limit, keep in ((low, lambda y: y >= low), (high, lambda y: y <= high)):
        result = []
        for a, b in zip(outline, outline[1:] + outline[:1]):
            if keep(a[1]):
                result.append(a)
            if keep(a[1]) != keep(b[1]):
                f = (limit - a[1]) / (b[1] - a[1])
                result.append((a[0] + (b[0] - a[0]) * f, limit))
        outline = result
        if not outline:
            break
    return outline


VIEWS = (
    ("hero", (-5.85, -5.41, 4.42), 64, 1300, 1050),
    ("top", (0, -0.451, 9.5), 77, 780, 1050),
    ("side", (-9.0, -0.46, 2.54), 75, 920, 525),
    ("rear", (5.1, 6.0, 4.6), 59, 920, 525),
)


def pose_camera(scene, view):
    name, position, lens, width, height = view
    target = Vector((0, -0.45, 0.49))
    eye = scene.camera
    eye.location = position
    eye.rotation_euler = (eye.location - target).to_track_quat("Z", "Y").to_euler()
    eye.data.lens = lens
    scene.render.resolution_x, scene.render.resolution_y = width, height


def studio():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 12
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 4
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    world = bpy.data.worlds.new("Softbox")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.29, 0.34, 0.42, 1)
    scene.world = world
    rig = bpy.data.collections.new("Studio")
    scene.collection.children.link(rig)
    for name, position, power, size, color in [
        ("Key", (-3, -4, 6), 550, 4.5, (1, 0.9, 0.81)),
        ("Fill", (4, -2, 4), 305, 3, (0.66, 0.84, 1)),
        ("Rim", (1, 4, 3), 600, 3, (0.63, 0.8, 1)),
        ("Strip", (-5, 1, 1.2), 180, 2.8, (1, 0.68, 0.43)),
    ]:
        light = bpy.data.lights.new(name, "AREA")
        light.energy, light.size, light.color = power, size, color
        light.shape = "RECTANGLE"
        light.size_y = size * 0.48
        obj = bpy.data.objects.new(name, light)
        obj.location = position
        obj.rotation_euler = Vector(position).to_track_quat("Z", "Y").to_euler()
        rig.objects.link(obj)
    scene.camera = bpy.data.objects.new("Product", bpy.data.cameras.new("Product"))
    rig.objects.link(scene.camera)
    floor = box("Studio floor", (0, 0, -0.055), (200, 200, 0.1), material("Slate", "#344051", 0.18, 0.51), 0)
    floor.users_collection[0].objects.unlink(floor)
    rig.objects.link(floor)
    for obj in rig.objects:
        obj.hide_set(True)
    pose_camera(scene, VIEWS[0])
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                space = area.spaces.active
                space.shading.color_type = "MATERIAL"
                space.overlay.show_overlays = False
                space.region_3d.view_rotation = scene.camera.rotation_euler.to_quaternion()
                space.region_3d.view_distance = 5.9
                space.region_3d.view_location = (0, -0.45, 0.49)


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    reset()
    mammoth()
    export("mammoth")
    compact(ROOT / "public" / "models" / "mammoth.glb")
    # Tambahkan studio pada adegan yang masih bisa diedit setelah GLB khusus gear selesai.
    source = str(ROOT / "blender" / "mammoth.blend")
    bpy.ops.wm.open_mainfile(filepath=source)
    studio()
    # Tampilan standar mempertahankan warna cat; AgX memucatkannya.
    view = bpy.context.scene.view_settings
    view.look, view.view_transform, view.exposure = "None", "Standard", -0.4
    bpy.ops.wm.save_as_mainfile(filepath=source, compress=True)
    if "--preview" in args:
        folder = Path(args[args.index("--preview") + 1])
        folder.mkdir(parents=True, exist_ok=True)
        scene = bpy.context.scene
        for view in VIEWS:
            pose_camera(scene, view)
            scene.render.filepath = str(folder / (view[0] + ".png"))
            bpy.ops.render.render(write_still=True)
