"""Mammoth: gear bertema gajah purba dengan capit gading dan roda duri.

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
    flush_screw,
    glow,
    join_as,
    inset,
    lathe,
    lettering,
    loft,
    marking,
    material,
    mesh_object,
    panel,
    plate,
    rail,
    reset,
    side_panel,
    top_z,
)

# Penampang loft: (y, half_width, z_bottom, z_shoulder, z_top, top_half_width). Depan = -Y.
BODY = [
    (-0.74, 0.40, 0.40, 0.56, 0.68, 0.24),
    (-0.36, 0.54, 0.40, 0.66, 0.80, 0.30),
    (0.34, 0.58, 0.40, 0.70, 0.86, 0.34),
    (1.04, 0.52, 0.42, 0.68, 0.82, 0.30),
    (1.28, 0.40, 0.46, 0.62, 0.72, 0.22),
]
HEAD = [
    (-1.50, 0.19, 0.42, 0.60, 0.72, 0.13),
    (-1.36, 0.31, 0.39, 0.70, 0.92, 0.18),
    (-1.02, 0.41, 0.38, 0.84, 1.10, 0.25),
    (-0.77, 0.34, 0.39, 0.76, 1.03, 0.22),
    (-0.56, 0.27, 0.42, 0.68, 0.83, 0.17),
]
TURRET = [
    (0.20, 0.20, 0.80, 0.89, 0.95, 0.11),
    (0.54, 0.27, 0.80, 1.06, 1.20, 0.14),
    (0.98, 0.27, 0.78, 1.14, 1.33, 0.13),
    (1.26, 0.20, 0.70, 1.00, 1.15, 0.10),
]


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


def bezier(a, b, c, count):
    return [
        tuple((1 - t) ** 2 * p + 2 * (1 - t) * t * q + t**2 * r for p, q, r in zip(a, b, c))
        for t in (i / (count - 1) for i in range(count))
    ]


def mammoth():
    bpy.context.scene["edge_segments"] = 1
    silver = material("Mammoth silver", "#b7c1d0", 0.72, 0.31, 0.16)
    gunmetal = material("Mammoth gunmetal", "#353e50", 0.64, 0.35, 0.12)
    bronze = material("Mammoth bronze", "#b86329", 0.65, 0.32, 0.27)
    umber = material("Mammoth umber", "#532c20", 0.54, 0.39, 0.18)
    black = material("Mammoth rubber", "#121318", 0.05, 0.66)
    blue = material("Mammoth cobalt", "#1045a2", 0.44, 0.27, 0.35)
    red = material("Mammoth red", "#d2382d", 0.3, 0.34, 0.2)
    gold = material("Machined brass", "#eca548", 0.72, 0.28, 0.2)
    ivory = material("Ceramic edge", "#fff1d3", 0.24, 0.28, 0.23)
    ice = glow("Arc light", "#47dfff", 2.4)
    white = material("Mammoth print", "#eef1f5", 0.1, 0.45)
    ember = glow("Mammoth eye", "#ff5114", 3.2)

    # Rangka dan gandar.
    box("Floor pan", (0, 0.16, 0.21), (0.88, 1.92, 0.18), black, 0.035)
    box("Motor housing", (0, 0.2, 0.38), (0.98, 1.84, 0.24), gunmetal, 0.05)
    box("Neck block", (0, -0.78, 0.44), (0.56, 0.42, 0.30), gunmetal, 0.05)
    for side in (-1, 1):
        for y in (-0.42, 0.72):
            cylinder("Drive tyre", (side * 0.625, y, 0.31), 0.31, 0.204, black, True, 28, 0.021)
            cylinder("Drive rim", (side * 0.717, y, 0.31), 0.24, 0.048, gunmetal, True, 20, 0)
            cylinder("Gearbox", (side * 0.60, y, 0.31), 0.16, 0.34, gunmetal, True, 14, 0)
            cylinder("Axle", (side * 0.74, y, 0.31), 0.085, 0.14, silver, True, 10, 0)

    # Roda duri: satu duri panjang di poros, enam duri pendek mengelilinginya.
    # Keempatnya berbagi satu mesh (sisi kiri dicerminkan) supaya berkas model tetap ringan.
    hub = (0.86, -0.42, 0.31)
    parts = [
        lathe("Tire", hub, (1, 0, 0), [(-0.10, 0.21), (-0.08, 0.285), (0.02, 0.285), (0.04, 0.24)], black, 20),
        lathe("Collar", hub, (1, 0, 0), [(0.02, 0.27), (0.035, 0.30), (0.075, 0.30), (0.09, 0.27)], gunmetal, 20),
        lathe(
            "Bell",
            hub,
            (1, 0, 0),
            [(0.07, 0.266), (0.088, 0.28), (0.12, 0.267), (0.19, 0.224), (0.25, 0.165)],
            silver,
            24,
        ),
        lathe("Blue bearing", hub, (1, 0, 0), [(0.206, 0.21), (0.239, 0.201), (0.272, 0.147)], blue, 24),
        lathe("Retainer", hub, (1, 0, 0), [(0.263, 0.157), (0.285, 0.151), (0.299, 0.134)], gold, 12),
        lathe("Hub cap", hub, (1, 0, 0), [(0.282, 0.119), (0.31, 0.125), (0.335, 0.095)], gunmetal, 10),
        lathe("Center spike", hub, (1, 0, 0), [(0.31, 0.095), (0.37, 0.082), (0.54, 0.004)], silver, 8),
    ]
    for i in range(18):
        a = i * pi / 9
        cleat = box(
            "Tread", (0.829, hub[1] + 0.286 * cos(a), 0.31 + 0.286 * sin(a)), (0.134, 0.042, 0.067), black, 0.006
        )
        cleat.rotation_euler.x = a
        parts.append(cleat)
    for i in range(6):
        a = i * pi / 3
        root = (hub[0] + 0.16, hub[1] + 0.17 * cos(a), 0.31 + 0.17 * sin(a))
        aim = (1, 0.5 * cos(a), 0.5 * sin(a))
        parts.append(lathe("Spike socket", root, aim, [(-0.02, 0.078), (0.075, 0.07)], gunmetal, 6))
        parts.append(lathe("Lock ring", root, aim, [(0.054, 0.077), (0.076, 0.076), (0.088, 0.055)], bronze, 12))
        parts.append(lathe("Spike", root, aim, [(0.07, 0.058), (0.12, 0.048), (0.27, 0.003)], silver, 6))
    wheel = join_as("spin_right_front", parts)
    for name, x, y in (
        ("spin_left_front", -0.86, -0.42),
        ("spin_right_rear", 0.86, 0.72),
        ("spin_left_rear", -0.86, 0.72),
    ):
        copy = wheel.copy()
        copy.name = name
        copy.location = (x, y, 0.31)
        copy.scale.x = 1 if x > 0 else -1
        bpy.context.collection.objects.link(copy)

    # Inti daya dan kisi pendingin di antara dua selang hidraulis.
    loft("Body shell", BODY, bronze, 0.025)
    decal("Service hatch", BODY, [(-0.22, -0.36), (0.22, -0.36), (0.225, 0.23), (-0.225, 0.23)], gunmetal)
    for y in (-0.291, -0.231, 0.108, 0.168):
        box("Deck grille", (0, y, top_z(BODY, y) + 0.023), (0.31, 0.032, 0.015), black, 0.003)
    axis = (0, -0.085, 1)
    core = (0, -0.053, 0.843)
    lathe("Drive socket", core, axis, [(0, 0.193), (0.05, 0.193), (0.069, 0.161)], black, 12)
    lathe("Ratchet", core, axis, [(0.05, 0.177), (0.09, 0.166), (0.093, 0.151)], gold, 12)
    lathe("Inductor", core, axis, [(0.089, 0.13), (0.111, 0.126)], blue, 24)
    lathe("Ion ring", core, axis, [(0.109, 0.093), (0.12, 0.09)], ice, 24)
    lathe("Rotor", core, axis, [(0.118, 0.066), (0.126, 0.055)], gunmetal, 6)

    # Pelindung roda bertingkat dengan pelat sisi, sirip dan garis balap.
    for y in (-0.42, 0.72):
        for side in (-1, 1):

            def wing(x, dy, rise=0):
                return (
                    side * x,
                    y + (0.083 if y < 0 else 0) + dy * (0.62 if y < 0 else 0.78),
                    0.735 - (x - 0.46) * 0.19 + rise,
                )

            def shield(name, outline, height, thickness, paint, bevel=0.008):
                panel(name, [wing(x, v, height) for x, v in outline], paint, thickness, bevel)

            fender = [
                (0.414, -0.43),
                (0.775, -0.389),
                (1.036, -0.179),
                (1.044, 0.187),
                (0.93, 0.34),
                (0.69, 0.432),
                (0.435, 0.34),
            ]
            shield("Fender skirt", fender, -0.042, 0.061, gunmetal)
            shield("Copper fender", fender, 0.012, 0.062, bronze, 0.014)
            shield("Black reveal", inset(fender, 0.88), 0.074, 0.019, black)
            shield("Shoulder armour", inset(fender, 0.823), 0.091, 0.035, umber)
            shield(
                "Cobalt sweep",
                [(0.492, -0.29), (0.624, -0.275), (0.914, 0.029), (0.923, 0.168), (0.791, 0.12)],
                0.126,
                0.009,
                blue,
                0,
            )
            shield(
                "Pinstripe",
                [(0.651, -0.256), (0.689, -0.251), (0.928, -0.008), (0.929, 0.038)],
                0.126,
                0.008,
                ivory,
                0,
            )
            for j in range(3):
                v = 0.015 + j * 0.081
                shield(
                    "Sunken vent",
                    [(0.529, v), (0.695, v + 0.02), (0.739, v + 0.081), (0.549, v + 0.06)],
                    0.127,
                    0.011,
                    black,
                    0.003,
                )
                rail(
                    "Louvre",
                    wing(0.55, v + 0.055, 0.143),
                    wing(0.73, v + 0.075, 0.143),
                    0.023,
                    0.022,
                    bronze,
                    0.003,
                )
            for a, b in zip(fender[1:4], fender[2:5]):
                rail("Armour binding", wing(*a, 0.044), wing(*b, 0.044), 0.039, 0.056, silver, 0.006)
            for x, v in ((0.82, -0.19), (0.845, 0.226)):
                lathe("Stud", wing(x, v, 0.125), (side * 0.19, 0, 1), [(0, 0.032), (0.018, 0.029)], silver, 6)
            rail("Marker bezel", wing(1.045, -0.132, 0.045), wing(1.045, 0.111, 0.045), 0.046, 0.056, black)
            rail(
                "Marker light",
                wing(1.072, -0.111, 0.045),
                wing(1.072, 0.086, 0.045),
                0.009,
                0.019,
                ice if y < 0 else red,
                0.002,
            )

    # Pelat nama di celah antara dua roda.
    for side in (-1, 1):
        box("Step", (side * 0.631, 0.15, 0.423), (0.218, 0.432, 0.154), black, 0.025)
        for i in range(4):
            box("Step rib", (side * 0.731, 0.006 + 0.092 * i, 0.422), (0.03, 0.046, 0.11), gunmetal, 0.005)
        badge = [(-0.092, 0.495), (0.328, 0.495), (0.392, 0.579), (0.359, 0.676), (-0.056, 0.676), (-0.129, 0.602)]
        face = lambda y, z: 0.799
        badge_print = side_panel(side, "Maker plate", badge, face, 0.22, bronze, 0.012)
        badge_print(inset(badge, 0.9), black)
        lettering(side, "MAMMOTH", 0.13, 0.585, 0.397, 0.074, 0, face, ivory, 0.005)

    # Pelindung dahi mengapit lensa yang menghadap serong ke depan.
    loft("Cranium", HEAD, gunmetal, 0.026)
    crown = [
        (-1.53, 0.16, 0.632, 0.704, 0.759, 0.089),
        (-1.36, 0.269, 0.716, 0.88, 0.967, 0.157),
        (-1.02, 0.379, 0.878, 1.055, 1.16, 0.223),
        (-0.77, 0.324, 0.784, 0.959, 1.09, 0.189),
        (-0.626, 0.231, 0.675, 0.781, 0.897, 0.148),
    ]
    loft("Steel crown", crown, silver, 0.019)
    for a, b in zip(crown, crown[1:]):
        for factor, paint, lift in [(1, gunmetal, 0.008), (0.84, blue, 0.018)]:
            w, v = (section[5] * factor for section in (a, b))
            decal("Crown enamel", crown, [(-w, a[0]), (w, a[0]), (v, b[0]), (-v, b[0])], paint, lift)
    for size, paint, lift in [(1, gold, 0.032), (0.72, black, 0.043), (0.39, ice, 0.053)]:
        decal(
            "Power diamond",
            crown,
            [(x * size, -1.188 + y * size) for x, y in [(0, -0.151), (0.124, 0), (0, 0.145), (-0.124, 0)]],
            paint,
            lift,
        )
    for side in (-1, 1):

        def visor(x, z, depth=0):
            return (side * x, -1.53 + 0.68 * (x - 0.18) + 0.21 * (z - 0.7) - depth, z)

        lens = [(0.155, 0.713), (0.431, 0.821), (0.387, 0.655), (0.225, 0.621)]
        for ratio, depth, paint in [(1.14, 0, bronze), (1, 0.012, black), (0.71, 0.025, ember)]:
            panel("Eye", [visor(x, z, depth) for x, z in inset(lens, ratio)], paint, 0.009)
        marking(
            "Pupil",
            [visor(x, z, 0.028) for x, z in [(0.285, 0.728), (0.306, 0.738), (0.302, 0.666), (0.282, 0.665)]],
            black,
            (side, -1, 0),
        )
        sweep(
            "Heavy brow",
            [visor(0.139, 0.74, 0.015), visor(0.411, 0.852, 0.022), (side * 0.457, -1.024, 1.042)],
            [0.059, 0.121, 0.037],
            [0.057, 0.089, 0.024],
            silver,
        )
        sweep(
            "Malar plate",
            [visor(0.155, 0.572), visor(0.377, 0.609), (side * 0.425, -1.064, 0.746)],
            [0.106, 0.128, 0.064],
            [0.133, 0.118, 0.056],
            bronze,
        )
        for j in range(3):
            y = -1.245 + 0.064 * j
            rail(
                "Temple vent",
                (side * 0.372, y, 0.697 + 0.022 * j),
                (side * 0.416, y + 0.073, 0.801 + 0.022 * j),
                0.023,
                0.034,
                black,
                0.004,
            )
        # Telinga berupa pelat kipas berengsel, dengan bingkai kuningan.
        ear = [
            (-1.076, 0.505),
            (-0.807, 0.394),
            (-0.354, 0.545),
            (-0.237, 1.015),
            (-0.402, 1.284),
            (-0.648, 1.356),
            (-0.948, 1.046),
        ]

        def ear_x(v, h):
            return 0.405 + 0.424 * (h - 0.5) + 0.084 * (v + 0.98)

        for factor, depth, paint in [
            (1, 0, gunmetal),
            (0.946, 0.019, gold),
            (0.88, 0.037, bronze),
            (0.747, 0.056, umber),
            (0.668, 0.068, blue),
        ]:
            side_panel(side, "Auricle", inset(ear, factor), lambda v, h: ear_x(v, h) + depth, 0.089, paint, 0.01)
        for v, h in [(-0.748, 1.057), (-0.591, 1.156), (-0.423, 1.035), (-0.471, 0.811)]:
            rail(
                "Fan rib",
                (side * (ear_x(-0.79, 0.672) + 0.081), -0.79, 0.672),
                (side * (ear_x(v, h) + 0.081), v, h),
                0.037,
                0.029,
                gold,
                0.005,
            )
        hinge = (side * 0.445, -0.821, 0.617)
        for radius, end, paint in [
            (0.144, 0.188, gunmetal),
            (0.116, 0.203, silver),
            (0.087, 0.214, black),
            (0.059, 0.225, ice),
        ]:
            lathe(
                "Ear pivot",
                hinge,
                (side, 0, 0),
                [(end - 0.047, radius), (end - 0.009, radius), (end, radius * 0.89)],
                paint,
                12,
            )
        for y, z in [(-0.622, 1.284), (-0.323, 1.014)]:
            cylinder("Ear screw", (side * (ear_x(y, z) + 0.039), y, z), 0.027, 0.049, silver, True, 6, 0.002)

    # Belalai baja dengan sambungan lentur dan dua lubang di ujungnya.
    trunk = [
        (-1.431, 0.637),
        (-1.544, 0.648),
        (-1.654, 0.632),
        (-1.748, 0.579),
        (-1.817, 0.503),
        (-1.885, 0.441),
        (-1.974, 0.424),
        (-2.059, 0.452),
        (-2.117, 0.505),
    ]
    for i, (a, b) in enumerate(zip(trunk, trunk[1:])):
        start = Vector((0, *a))
        d = Vector((0, *b)) - start
        r = 0.171 - 0.009 * i
        lathe("Flex joint", start, d, [(-0.047, r * 0.84), (d.length + 0.026, r * 0.81)], black, 10)
        lathe(
            "Trunk armour",
            start,
            d,
            [(0, r * 0.91), (0.012, r), (d.length - 0.019, r * 0.966), (d.length - 0.008, r * 0.834)],
            silver if i not in (0, 5) else bronze,
            12,
        )
        lathe("Gasket", start, d, [(-0.009, r * 0.937), (0.003, r * 0.948)], gunmetal, 12)
    nozzle = (0, *trunk[-1])
    lathe("Nozzle", nozzle, (0, -1, 0.7), [(-0.04, 0.098), (0, 0.127), (0.061, 0.12), (0.07, 0.095)], gunmetal, 12)
    for s in (-1, 1):
        p = (s * 0.048, -2.117, 0.505)
        lathe("Nostril lip", p, (0, -1, 0.7), [(0.06, 0.044), (0.079, 0.042)], gold, 10)
        lathe("Nostril", p, (0, -1, 0.7), [(0.078, 0.032), (0.081, 0.029)], black, 10)

    # Rahang setengah lingkaran di bawah belalai.
    cylinder("Jaw bearing", (0, -1.27, 0.352), 0.252, 0.113, black, False, 24, 0.006)
    cylinder("Jaw mount", (0, -1.27, 0.378), 0.23, 0.142, bronze, False, 12, 0.008)
    plate("Jaw ring", half_disc(0.55), 0.13, 0.27, silver, 0.022)
    plate("Jaw stripe", half_disc(0.562), 0.185, 0.215, red, 0.004)
    plate("Jaw deck", half_disc(0.46), 0.27, 0.305, gunmetal, 0.01)
    plate("Jaw core", half_disc(0.24), 0.305, 0.335, silver, 0.008)
    for x, y in half_disc(0.36, steps=8)[1:-1]:
        cylinder("Jaw stud", (x, y, 0.31), 0.028, 0.026, silver, False, 8, 0.004)

    # Gading melengkung naik. Semua lapisan memakai garis tengah dan engsel yang sama.
    for side, tag in ((-1, "left"), (1, "right")):
        hinge = (side * 0.52, -0.98, 0.303)
        rail("Tusk arm", (side * 0.188, -0.78, 0.334), hinge, 0.208, 0.163, gunmetal, 0.019)
        rail("Hydraulic rod", (side * 0.218, -0.79, 0.425), (side * 0.523, -0.98, 0.405), 0.066, 0.049, silver)
        if side < 0:
            continue
        arc = bezier(hinge, (side * 1.125, -1.516, 0.097), (side * 0.839, -1.939, 0.251), 9)
        arc += bezier(arc[-1], (side * 0.645, -2.223, 0.37), (side * 0.325, -2.35, 0.658), 8)[1:]
        widths, heights = [], []
        for i in range(len(arc)):
            t = i / (len(arc) - 1)
            widths.append(0.009 + (0.238 + 0.104 * sin(t * pi)) * (1 - t**2.34))
            heights.append(0.008 + 0.23 * (1 - t**1.71))

        parts = [sweep("Ivory", arc, widths, heights, ivory, origin=hinge)]
        # Alur dipasang pada bidang atas tiap ruas, termasuk di bagian yang menanjak.
        for name, start, stop, frac, thickness, lift, paint in [
            ("Blade back", 0, 13, 1.065, 0.46, 0, silver),
            ("Blade channel", 0, 15, 0.465, 0.10, 0.487, gunmetal),
            ("Enamel", 1, 14, 0.267, 0.07, 0.526, blue),
            ("Light guide", 3, 12, 0.064, 0.05, 0.559, ice),
        ]:
            path = []
            for i in range(start, stop):
                forward = Vector(arc[i + 1]) - Vector(arc[max(i - 1, 0)])
                across = forward.cross(Vector((0, 0, 1))).normalized()
                up = across.cross(forward).normalized()
                path.append(Vector(arc[i]) + up * heights[i] * lift)
            parts.append(
                sweep(
                    name,
                    path,
                    [w * frac for w in widths[start:stop]],
                    [h * thickness for h in heights[start:stop]],
                    paint,
                    origin=hinge,
                )
            )
        for i in (2, 3, 4):
            direction = Vector(arc[i + 1]) - Vector(arc[i - 1])
            r = widths[i] * 0.58
            parts.append(
                lathe(
                    "Tusk cuff",
                    arc[i],
                    direction,
                    [(-0.056, r * 0.97), (-0.043, r), (0.039, r), (0.048, r * 0.96)],
                    bronze if i != 3 else gunmetal,
                    12,
                )
            )
            parts.append(lathe("Cuff trim", arc[i], direction, [(0.022, r * 1.01), (0.037, r * 1.01)], gold, 12))
        for r, lo, hi, paint in [
            (0.181, -0.157, 0.139, gunmetal),
            (0.162, 0.119, 0.164, bronze),
            (0.129, 0.149, 0.18, gold),
            (0.103, 0.172, 0.199, black),
            (0.066, 0.183, 0.213, silver),
        ]:
            parts.append(
                lathe("Claw pivot", hinge, (0, 0, 1), [(lo, r), (hi - 0.009, r), (hi, r * 0.92)], paint, 12)
            )
        parts.append(box("Drive slot", (hinge[0], hinge[1], 0.518), (0.085, 0.019, 0.009), black, 0.002))
        right = join_as("snap_" + tag, parts)
        left = right.copy()
        left.name = "snap_left"
        left.location.x = -right.location.x
        left.scale.x = -1
        bpy.context.collection.objects.link(left)

    # Sirip punggung, kisi udara dan knalpot ganda.
    loft("Turret", TURRET, gunmetal, 0.026)
    for a, b in zip(TURRET, TURRET[1:]):
        for width, paint, rise in [(1, bronze, 0.009), (0.81, black, 0.019)]:
            u, v = a[5] * width, b[5] * width
            decal("Backbone", TURRET, [(-u, a[0]), (u, a[0]), (v, b[0]), (-v, b[0])], paint, rise)
    for y in (0.59, 0.665, 0.74, 0.815, 0.89):
        rail(
            "Turbine vane",
            (-0.105, y, top_z(TURRET, y) + 0.041),
            (0.105, y, top_z(TURRET, y) + 0.041),
            0.036,
            0.034,
            silver,
            0.003,
        )
    for s in (-1, 1):
        side_panel(
            s,
            "Turret vent",
            [(0.404, 0.94), (0.55, 1.041), (0.991, 1.115), (1.167, 0.965), (0.986, 0.86), (0.574, 0.866)],
            lambda y, z: 0.294,
            0.083,
            black,
        )
        for i in range(4):
            y = 0.56 + 0.112 * i
            rail(
                "Intake fin",
                (s * 0.309, y, 0.903),
                (s * 0.309, y + 0.081, 1.018 + 0.014 * i),
                0.033,
                0.042,
                bronze,
                0.005,
            )
        edge = [(0.789, 0.89), (0.912, 1.08), (1.415, 1.44), (1.366, 1.131), (1.23, 0.91)]
        vane = side_panel(s, "Tail wing", edge, lambda y, z: 0.359 + 0.24 * (z - 0.85), 0.058, silver, 0.011)
        vane(inset(edge, 0.84), blue)
        vane([(1.08, 1.131), (1.343, 1.356), (1.288, 1.202)], ivory, 2)
        vane([(0.899, 0.933), (1.266, 1.083), (1.205, 0.965)], bronze, 2)
        p = (s * 0.209, 1.175, 0.677)
        for name, profile, paint in [
            ("Exhaust shroud", [(0, 0.147), (0.161, 0.162), (0.187, 0.146)], gunmetal),
            ("Exhaust trim", [(0.177, 0.147), (0.22, 0.143), (0.233, 0.127)], silver),
            ("Hot ring", [(0.231, 0.11), (0.236, 0.106)], ember),
            ("Exhaust throat", [(0.233, 0.089), (0.238, 0.083)], black),
        ]:
            lathe(name, p, (0, 1, 0), profile, paint, 16)
        # Selang beruas dari kepala ke menara.
        hose = bezier((s * 0.24, -0.72, 0.74), (s * 0.50, -0.34, 1.12), (s * 0.21, 0.30, 0.90), 10)
        sweep("Hose core", hose, [0.085] * len(hose), [0.085] * len(hose), black)
        for i in range(1, len(hose) - 1):
            lathe(
                "Hose rib",
                hose[i],
                tuple(Vector(hose[i + 1]) - Vector(hose[i - 1])),
                [(-0.03, 0.05), (-0.013, 0.068), (0.013, 0.068), (0.03, 0.05)],
                silver,
                8,
            )
    box("Turret intake", (0, 0.20, 0.87), (0.30, 0.07, 0.13), silver, 0.02)
    for x in (-0.08, 0, 0.08):
        box("Intake slot", (x, 0.162, 0.87), (0.035, 0.012, 0.085), black, 0.003)
    box("Rear bumper", (0, 1.34, 0.40), (0.84, 0.11, 0.20), silver, 0.035)
    for x in (-0.29, 0.29):
        box("Tail lamp", (x, 1.40, 0.41), (0.16, 0.014, 0.065), red, 0.004)

    finish_painted_model()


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
    bpy.ops.wm.save_as_mainfile(filepath=source, compress=True)
    if "--preview" in args:
        folder = Path(args[args.index("--preview") + 1])
        folder.mkdir(parents=True, exist_ok=True)
        scene = bpy.context.scene
        for view in VIEWS:
            pose_camera(scene, view)
            scene.render.filepath = str(folder / (view[0] + ".png"))
            bpy.ops.render.render(write_still=True)
