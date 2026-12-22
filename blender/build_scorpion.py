"""Scorpion: gear hijau bermoncong panjang, beroda capit, dengan dua cakram gerigi di depan.

    blender -b --python blender/build_scorpion.py
Tambahkan ``-- --preview <folder>`` untuk merender lima sudut pandang dari adegan studio.
"""

from math import cos, pi, sin
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_assets import (  # noqa: E402
    ROOT, decal, export, finish_painted_model, glow, inset, join_as, lettering, loft, material, mesh_object,
    plate, reset, top_z,
)
from build_mammoth import (  # noqa: E402
    VIEWS, box, compact, cylinder, lathe, panel, pose_camera, rail, studio, sweep,
)

# Penampang loft: (y, half_width, z_bottom, z_shoulder, z_top, top_half_width). Depan = -Y.
BEAK = [
    (-1.42, 0.075, 0.40, 0.44, 0.49, 0.035),
    (-1.22, 0.130, 0.40, 0.53, 0.63, 0.070),
    (-0.80, 0.170, 0.44, 0.71, 0.82, 0.095),
    (-0.30, 0.195, 0.52, 0.87, 0.98, 0.115),
    (0.02, 0.190, 0.58, 0.94, 1.03, 0.120),
]
# Dinding samping: (y, x_bawah, z_bawah, x_atas, z_atas).
FRONT_WALL = [
    (-1.16, 0.325, 0.44, 0.345, 0.54),
    (-0.95, 0.400, 0.41, 0.450, 0.69),
    (-0.60, 0.455, 0.42, 0.560, 0.86),
    (-0.20, 0.475, 0.44, 0.625, 1.00),
    (0.10, 0.480, 0.52, 0.650, 1.11),
    (0.30, 0.530, 0.78, 0.670, 1.19),
    (0.46, 0.650, 1.17, 0.685, 1.24),
]
REAR_WALL = [
    (0.02, 0.440, 0.44, 0.500, 0.80),
    (0.40, 0.450, 0.46, 0.520, 0.88),
    (0.80, 0.450, 0.50, 0.525, 0.95),
    (1.10, 0.440, 0.56, 0.530, 1.02),
    (1.30, 0.420, 0.66, 0.520, 1.05),
]


def on_wall(wall, side, y, t, lift=0.0):
    """Titik pada dinding melengkung: t = 0 di tepi bawah, 1 di tepi atas."""
    y = min(max(y, wall[0][0]), wall[-1][0])
    for a, b in zip(wall, wall[1:]):
        if y <= b[0]:
            f = (y - a[0]) / (b[0] - a[0])
            xb, zb, xt, zt = (p + (q - p) * f for p, q in zip(a[1:], b[1:]))
            break
    bulge = 0.055 * sin(pi * t)
    return side * (xb + (xt - xb) * t + bulge + lift), y, zb + (zt - zb) * t


def wall_mesh(name, wall, side, surface, thickness=0.05):
    ys = [a[0] + (b[0] - a[0]) * i / 2 for a, b in zip(wall, wall[1:]) for i in range(2)] + [wall[-1][0]]
    ts = (0, 0.33, 0.67, 1)
    vertices = []
    for y in ys:
        vertices += [on_wall(wall, side, y, t) for t in ts]
        vertices += [on_wall(wall, side, y, t, -thickness) for t in reversed(ts)]
    n = len(ts) * 2
    faces = [tuple(range(n)), tuple(range(len(vertices) - n, len(vertices)))]
    for r in range(len(ys) - 1):
        faces += [(r * n + i, r * n + (i + 1) % n, (r + 1) * n + (i + 1) % n, (r + 1) * n + i) for i in range(n)]
    obj = mesh_object(name, vertices, faces, surface)
    for polygon in obj.data.polygons:
        polygon.use_smooth = len(polygon.vertices) == 4 and abs(polygon.normal.x) > 0.5
    return obj


def flame(name, wall, side, keys, surface, lift):
    """Pita api pada dinding. ``keys`` berisi (y, t_bawah, t_atas) dan boleh bergerigi tajam."""
    vertices = []
    for y, low, high in keys:
        vertices += [on_wall(wall, side, y, low + (high - low) * i / 3, lift) for i in range(4)]
    faces = [
        (r * 4 + i, r * 4 + i + 1, r * 4 + i + 5, r * 4 + i + 4) for r in range(len(keys) - 1) for i in range(3)
    ]
    obj = mesh_object(name, vertices, faces, surface)
    if sum(p.normal.x * p.area for p in obj.data.polygons) * side < 0:
        obj.data.flip_normals()
    return obj


def ring(name, center, outer, inner, bottom, top, surface):
    """Cincin datar berlubang; ``outer`` adalah daftar jari-jari luar, jadi bisa bergerigi."""
    count = len(outer)
    angles = [i * 2 * pi / count for i in range(count)]
    vertices = [
        (r * cos(a), r * sin(a), z)
        for radii, z in ((outer, bottom), (outer, top), ([inner] * count, top), ([inner] * count, bottom))
        for r, a in zip(radii, angles)
    ]
    faces = [
        (k * count + i, k * count + (i + 1) % count, (k + 1) % 4 * count + (i + 1) % count, (k + 1) % 4 * count + i)
        for k in range(4) for i in range(count)
    ]
    obj = mesh_object(name, vertices, faces, surface)
    obj.location = center
    return obj


def claw_wheel(silver, steel, black, yellow):
    """Mangkuk perak bersegi dengan bibir bulat, lalu capit C hitam di ujungnya."""
    x, y, z = hub = (0.84, -0.46, 0.31)
    parts = [
        lathe("Flange", hub, (1, 0, 0), [(-0.05, 0.27), (-0.035, 0.29), (0.005, 0.29), (0.02, 0.27)], silver, 28),
        lathe("Cup", hub, (1, 0, 0), [(0.0, 0.25), (0.03, 0.243), (0.185, 0.222), (0.205, 0.20)], silver, 9),
        lathe("Cup face", hub, (1, 0, 0), [(0.20, 0.17), (0.212, 0.165)], steel, 9),
        lathe("Axle root", hub, (1, 0, 0), [(-0.22, 0.12), (-0.04, 0.12)], black, 12),
        box("Claw block", (x + 0.225, y, z), (0.06, 0.22, 0.13), black, 0.012),
    ]
    for i in range(9):
        a = (i + 0.5) * 2 * pi / 9
        parts.append(rail(
            "Cup rib",
            (x + 0.03, y + 0.25 * cos(a), z + 0.25 * sin(a)),
            (x + 0.185, y + 0.226 * cos(a), z + 0.226 * sin(a)),
            0.032, 0.03, steel, 0,
        ))
    prong = [
        (0.22, 0.0), (0.275, 0.0), (0.30, 0.085), (0.36, 0.155), (0.45, 0.17), (0.505, 0.135), (0.50, 0.095),
        (0.555, 0.075), (0.585, 0.105), (0.575, 0.19), (0.51, 0.245), (0.345, 0.235), (0.25, 0.16), (0.22, 0.10),
    ]
    lining = [
        (0.27, 0.0), (0.292, 0.0), (0.315, 0.078), (0.368, 0.138), (0.445, 0.152), (0.488, 0.125), (0.495, 0.137),
        (0.45, 0.172), (0.358, 0.158), (0.298, 0.088),
    ]
    for side in (-1, 1):
        for name, shape, depth, paint, bevel in (
            ("Prong", prong, 0.055, black, 0.01), ("Prong lining", lining, 0.036, yellow, 0),
        ):
            parts.append(plate(name, [(x + u, y + side * v) for u, v in shape], z - depth, z + depth, paint, bevel))
    wheel = join_as("spin_right_front", parts)
    for name, px, py in (
        ("spin_left_front", -x, y), ("spin_right_rear", x, 0.66), ("spin_left_rear", -x, 0.66),
    ):
        copy = wheel.copy()
        copy.name = name
        copy.location = (px, py, z)
        copy.scale.x = 1 if px > 0 else -1
        bpy.context.collection.objects.link(copy)


def cutter(side, silver, steel, black, yellow):
    """Cakram perak bergerigi dengan roda gigi kuning berlubang di atasnya."""
    center = Vector((side * 0.44, -1.47, 0.27))
    teeth = 18
    rim = [0.355 if i % 3 == 0 else 0.325 if i % 3 == 1 else 0.33 for i in range(teeth * 3)]
    parts = [
        ring("Cutter disc", center, rim, 0.07, -0.045, 0.03, silver),
        lathe("Cutter dish", center, (0, 0, 1), [(-0.07, 0.24), (0.028, 0.30), (0.045, 0.285)], silver, 28),
    ]
    for i in range(12):
        # Alur miring membuat putarannya terbaca.
        a = i * pi / 6
        points = [(0.18, 0.0), (0.275, side * 0.24), (0.33, side * 0.25), (0.335, side * 0.33), (0.265, side * 0.34), (0.175, side * 0.10)]
        parts.append(panel(
            "Swirl groove",
            [tuple(center + Vector((r * cos(a + t), r * sin(a + t), 0.047 if r < 0.28 else 0.031))) for r, t in points],
            steel, 0.004,
        ))
    gear = []
    for i in range(30):
        phase = i % 6
        gear.append((0.205, 0.205, 0.135, 0.128, 0.128, 0.135)[phase])
    parts += [
        ring("Gear plate", center, gear, 0.074, 0.045, 0.115, yellow),
        ring("Gear collar", center, [0.112] * 20, 0.074, 0.11, 0.14, yellow),
        lathe("Gear bore", center, (0, 0, 1), [(0.04, 0.078), (0.052, 0.076)], steel, 16),
    ]
    for i in range(5):
        a = (i * 6 + 0.5) * 2 * pi / 30
        parts.append(box("Tooth cap", tuple(center + Vector((0.18 * cos(a), 0.18 * sin(a), 0.09))), (0.05, 0.05, 0.09), yellow, 0))
    join_as("saw_" + ("left" if side < 0 else "right"), parts)


def scorpion():
    bpy.context.scene["edge_segments"] = 1
    green = material("Scorpion green", "#1c5a2c", 0.28, 0.27, 0.4)
    moss = material("Scorpion moss", "#4d8a35", 0.25, 0.34, 0.2)
    pine = material("Scorpion pine", "#103a20", 0.28, 0.36, 0.2)
    silver = material("Scorpion silver", "#c9cfd8", 0.68, 0.3, 0.12)
    steel = material("Scorpion steel", "#7b8491", 0.66, 0.36)
    black = material("Scorpion black", "#14161b", 0.2, 0.42, 0.15)
    yellow = material("Scorpion yellow", "#ffc800", 0.0, 0.32, 0.25)
    orange = material("Scorpion flame", "#f0691c", 0.08, 0.36, 0.2)
    amber = glow("Scorpion eye", "#ffb21c", 2.6)
    core = glow("Scorpion core", "#8dff5a", 1.5)

    # Rangka hitam rendah.
    box("Floor pan", (0, 0.10, 0.22), (0.86, 2.0, 0.17), black, 0.03)
    box("Motor block", (0, 0.42, 0.45), (0.78, 1.45, 0.34), black, 0.04)
    for y in (-0.46, 0.66):
        box("Axle carrier", (0, y, 0.32), (1.3, 0.24, 0.17), black, 0.025)
        for side in (-1, 1):
            lathe("Drive collar", (side * 0.62, y, 0.31), (side, 0, 0), [(0, 0.22), (0.1, 0.22), (0.13, 0.18)], steel, 16)
    for side in (-1, 1):
        for i in range(5):
            box("Side rib", (side * 0.455, -0.06 + i * 0.085, 0.36), (0.09, 0.04, 0.2), steel, 0)

    # Lembah hijau di kiri kanan moncong.
    floor = [
        (-1.18, 0.20, 0.38, 0.44, 0.47, 0.17), (-0.90, 0.36, 0.39, 0.53, 0.57, 0.31),
        (-0.40, 0.44, 0.42, 0.66, 0.71, 0.39), (0.10, 0.46, 0.44, 0.74, 0.79, 0.41),
    ]
    loft("Valley", floor, pine, 0.012)
    for side in (-1, 1):
        def lay(name, points, paint, lift=0.012):
            decal(name, floor, [(side * u, v) for u, v in points], paint, lift)
        lay("Valley plate", [(0.225, -0.39), (0.375, -0.37), (0.395, -0.10), (0.33, 0.02), (0.23, 0.02)], green)
        lay("Valley inlay", [(0.25, -0.33), (0.345, -0.32), (0.36, -0.14), (0.30, -0.05), (0.25, -0.05)], pine, 0.024)
        lay("Valley port", [(0.265, 0.045), (0.385, 0.045), (0.385, 0.085), (0.265, 0.085)], steel)
        lathe("Valley boss", (side * 0.30, -0.19, top_z(floor, -0.19) + 0.03), (0, 0, 1),
              [(0, 0.045), (0.018, 0.045), (0.028, 0.032)], green, 12)
        for y in (-0.80, -0.68, -0.56):
            lay("Valley groove", [(0.20, y), (0.34, y + 0.10), (0.34, y + 0.125), (0.20, y + 0.025)], black)

    # Moncong panjang berpunggung pipih, dengan kubus kecil di pangkalnya.
    loft("Beak", BEAK, green, 0.014)
    box("Command cube", (0, 0.115, 0.955), (0.235, 0.20, 0.20), moss, 0.012)
    box("Cube cap", (0, 0.115, 1.062), (0.17, 0.135, 0.02), moss, 0.004)
    for side in (-1, 1):
        rail("Beak lip", (side * 0.085, -1.39, 0.415), (side * 0.185, -0.78, 0.50), 0.045, 0.05, steel, 0)
        # Mata sipit di kedua sisi moncong.
        for size, depth, paint in ((1.0, 0.0, black), (0.66, 0.009, amber)):
            eye = inset([(-1.16, 0.545), (-0.93, 0.665), (-0.90, 0.625), (-1.08, 0.525)], size)
            panel("Slit eye", [(side * (0.142 + 0.095 * (y + 1.16) + depth), y, z) for y, z in eye], paint, 0.004)

    # Dinding samping bermotif api.
    for side in (-1, 1):
        wall_mesh("Front wall", FRONT_WALL, side, green)
        wall_mesh("Rear wall", REAR_WALL, side, green, 0.07)
        flame("Ember", FRONT_WALL, side, [
            (-1.04, 0.42, 0.50), (-0.90, 0.20, 0.62), (-0.84, 0.30, 0.52), (-0.70, 0.12, 0.74), (-0.64, 0.24, 0.56),
            (-0.48, 0.12, 0.80), (-0.42, 0.26, 0.58), (-0.24, 0.16, 0.84), (-0.18, 0.30, 0.60), (0.00, 0.24, 0.84),
            (0.06, 0.40, 0.62), (0.24, 0.62, 0.76),
        ], yellow, 0.006)
        flame("Flame", FRONT_WALL, side, [
            (-0.94, 0.36, 0.46), (-0.86, 0.28, 0.54), (-0.80, 0.34, 0.48), (-0.66, 0.20, 0.66), (-0.60, 0.30, 0.50),
            (-0.44, 0.20, 0.72), (-0.38, 0.32, 0.54), (-0.20, 0.24, 0.76), (-0.14, 0.36, 0.56), (0.03, 0.34, 0.76),
            (0.18, 0.58, 0.68),
        ], orange, 0.012)
        for y in (-0.72, -0.50, -0.27, -0.04):
            flame("Flame slit", FRONT_WALL, side,
                  [(y - 0.10, 0.36, 0.37), (y, 0.40, 0.46), (y + 0.12, 0.52, 0.53)], black, 0.017)
        flame("Rear flame", REAR_WALL, side, [
            (0.34, 0.50, 0.58), (0.50, 0.36, 0.74), (0.56, 0.46, 0.60), (0.74, 0.30, 0.80), (0.80, 0.44, 0.62),
            (1.00, 0.32, 0.82), (1.06, 0.46, 0.62), (1.22, 0.60, 0.72),
        ], orange, 0.008)
        for y in (0.62, 0.90):
            flame("Rear slit", REAR_WALL, side,
                  [(y - 0.09, 0.46, 0.47), (y, 0.50, 0.57), (y + 0.10, 0.62, 0.63)], black, 0.013)
        lettering(side, "SCORPION", 0.17, 0.475, 0.42, 0.06, 0, lambda y, z: 0.535, silver, 0.004)
        box("Name bar", (side * 0.495, 0.17, 0.475), (0.075, 0.50, 0.10), black, 0.01)

        # Enam duri kuning: depan mengarah maju, tengah dan belakang mengarah mundur.
        for name, points, widths in (
            ("Front spike", [(0.555, -0.66, 0.90), (0.53, -0.84, 0.86), (0.475, -1.04, 0.74), (0.42, -1.22, 0.60)],
             [0.045, 0.115, 0.10, 0.03]),
            ("Middle spike", [(0.515, 0.36, 0.90), (0.525, 0.50, 0.99), (0.535, 0.64, 1.07), (0.545, 0.74, 1.12)],
             [0.11, 0.13, 0.11, 0.05]),
            ("Tail spike", [(0.515, 1.00, 1.03), (0.525, 1.12, 1.15), (0.535, 1.27, 1.29), (0.545, 1.39, 1.39)],
             [0.13, 0.15, 0.125, 0.065]),
        ):
            sweep(name, [(side * px, py, pz) for px, py, pz in points], widths, [w * 1.05 for w in widths], yellow)
        sweep("Spike socket", [(side * 0.51, 0.94, 0.98), (side * 0.52, 1.05, 1.08)], [0.17, 0.165], [0.16, 0.15], green)

        # Daun kecil di antara dua roda.
        leaf = [(0.50, -0.05), (0.72, 0.02), (0.90, 0.20), (0.74, 0.22), (0.50, 0.34)]
        def leaf_at(points, lift):
            return [(side * u, v, 0.60 + 0.12 * (u - 0.5) + lift) for u, v in points]
        panel("Side leaf", leaf_at(leaf, 0), green, 0.045)
        panel("Leaf flame", leaf_at([(0.56, 0.05), (0.70, 0.08), (0.83, 0.18), (0.68, 0.17), (0.56, 0.24)], 0.047), orange, 0.006)

        # Sayap sabit di buritan.
        def wing_at(points, lift):
            return [(side * u, v, 0.86 + 0.55 * (u - 0.45) + 0.18 * max(0, v - 1.1) + lift) for u, v in points]
        arm = [(0.45, 0.94), (0.70, 0.99), (0.80, 1.00), (0.80, 1.28), (0.66, 1.25), (0.45, 1.30)]
        blade = [(0.80, 1.00), (0.90, 0.90), (0.95, 0.72), (1.05, 0.92), (1.12, 1.15), (1.20, 1.52), (1.05, 1.40),
                 (0.95, 1.34), (0.89, 1.36), (0.80, 1.28)]
        panel("Wing arm", wing_at(arm, 0), green, 0.075, 0.012)
        panel("Wing blade", wing_at(blade, 0), green, 0.065, 0.012)
        panel("Wing inlay", wing_at([(0.52, 1.04), (0.72, 1.07), (0.72, 1.20), (0.52, 1.22)], 0.077), pine, 0.006)
        panel("Wing ember", wing_at([(0.88, 1.06), (0.97, 0.95), (1.06, 1.16), (1.16, 1.45), (1.02, 1.28), (0.97, 1.30), (0.95, 1.20)], 0.067), yellow, 0.005)
        panel("Wing flame", wing_at([(0.91, 1.07), (0.97, 1.00), (1.04, 1.18), (1.11, 1.36), (1.01, 1.24), (0.96, 1.22)], 0.074), orange, 0.005)

    # Sarang mesin: rangka segi enam hitam di atas ruang yang menyala redup.
    box("Bay floor", (0, 0.62, 0.66), (0.80, 0.86, 0.08), black, 0)
    cylinder("Bay motor", (0, 0.62, 0.71), 0.20, 0.10, steel, vertices=20, bevel=0.01)
    cylinder("Bay core", (0, 0.62, 0.765), 0.10, 0.02, core, vertices=20, bevel=0)
    def cage(u, v):
        return u, v, 0.875 + 0.06 * (v - 0.62) - 0.16 * u * u
    cell = [(0, 0.40), (0.13, 0.50), (0.13, 0.74), (0, 0.84), (-0.13, 0.74), (-0.13, 0.50)]
    frame = [(0.17, 0.23), (0.41, 0.24), (0.42, 0.62), (0.42, 1.0), (0.17, 1.02), (-0.17, 1.02), (-0.42, 1.0),
             (-0.42, 0.62), (-0.41, 0.24), (-0.17, 0.23)]
    struts = list(zip(cell, cell[1:] + cell[:1])) + list(zip(frame, frame[1:] + frame[:1]))
    for s in (-1, 1):
        node_front, node_rear = (s * 0.27, 0.42), (s * 0.27, 0.82)
        struts += [
            ((s * 0.13, 0.50), node_front), (node_front, (s * 0.17, 0.23)), (node_front, (s * 0.42, 0.62)),
            ((s * 0.13, 0.74), node_rear), (node_rear, (s * 0.17, 1.02)), (node_rear, (s * 0.42, 0.62)),
        ]
    struts += [((0, 0.40), (0, 0.23)), ((0, 0.84), (0, 1.02))]
    for a, b in struts:
        rail("Cage strut", cage(*a), cage(*b), 0.048, 0.05, black)

    # Geladak dan buritan.
    deck = [(1.0, 0.46, 0.60, 0.84, 0.90, 0.42), (1.16, 0.46, 0.60, 0.88, 0.95, 0.42), (1.32, 0.42, 0.62, 0.84, 0.89, 0.36)]
    loft("Tail deck", deck, green, 0.014)
    decal("Deck inlay", deck, [(-0.26, 1.05), (0.26, 1.05), (0.22, 1.15), (-0.22, 1.15)], pine)
    box("Rear bumper", (0, 1.22, 0.42), (0.72, 0.16, 0.24), black, 0.03)
    for side in (-1, 1):
        lathe("Exhaust", (side * 0.2, 1.24, 0.45), (0, 1, 0), [(0, 0.09), (0.12, 0.095), (0.14, 0.08)], silver, 16)
        lathe("Exhaust mouth", (side * 0.2, 1.24, 0.45), (0, 1, 0), [(0.13, 0.06), (0.146, 0.055)], orange, 12)

    # Dudukan perak, cakram, dan capit tengah.
    box("Nose carrier", (0, -1.08, 0.31), (0.62, 0.42, 0.16), black, 0.03)
    box("Nose bridge", (0, -1.42, 0.30), (0.20, 0.42, 0.17), silver, 0.02)
    box("Bridge cap", (0, -1.56, 0.395), (0.15, 0.13, 0.05), silver, 0.012)
    for side in (-1, 1):
        box("Cutter arm", (side * 0.43, -1.10, 0.35), (0.28, 0.17, 0.15), silver, 0.022)
        box("Arm slot", (side * 0.43, -1.10, 0.43), (0.15, 0.07, 0.012), steel, 0)
        rail("Cutter link", (side * 0.30, -1.10, 0.20), (side * 0.44, -1.47, 0.18), 0.13, 0.07, steel)
        cutter(side, silver, steel, black, yellow)
        claw = [
            lathe("Claw pivot", (side * 0.065, -1.64, 0.30), (0, 0, 1), [(-0.08, 0.075), (0.08, 0.075), (0.095, 0.06)], black, 14),
            sweep("Claw blade",
                  [(side * 0.065, -1.62, 0.30), (side * 0.125, -1.78, 0.30), (side * 0.15, -1.96, 0.28),
                   (side * 0.115, -2.14, 0.255), (side * 0.03, -2.31, 0.235)],
                  [0.10, 0.10, 0.085, 0.06, 0.012], [0.16, 0.18, 0.16, 0.11, 0.03], black),
            sweep("Claw ridge",
                  [(side * 0.075, -1.68, 0.388), (side * 0.125, -1.80, 0.396), (side * 0.148, -1.97, 0.366), (side * 0.112, -2.13, 0.315)],
                  [0.03, 0.035, 0.03, 0.01], [0.02, 0.025, 0.02, 0.01], steel),
            box("Claw tooth", (side * 0.085, -1.98, 0.285), (0.06, 0.04, 0.07), black, 0),
            lathe("Pivot pin", (side * 0.065, -1.64, 0.30), (0, 0, 1), [(0.09, 0.034), (0.108, 0.03)], silver, 10),
        ]
        claw = join_as("snap_" + ("left" if side < 0 else "right"), claw)
        # Poros buka-tutup sedikit di luar pin supaya kedua capit tidak saling menembus.
        shift = Vector((side * 0.10, 0, 0))
        claw.data.transform(Matrix.Translation(-shift))
        claw.location += shift

    claw_wheel(silver, steel, black, yellow)
    finish_painted_model()


# Sudut "photo" meniru foto acuan: dari atas depan, moncong ke kanan bawah.
PHOTO = ("photo", (-4.4, -4.6, 7.4), 66, 1050, 1130)

if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    reset()
    scorpion()
    export("scorpion")
    compact(ROOT / "public" / "models" / "scorpion.glb")
    source = str(ROOT / "blender" / "scorpion.blend")
    bpy.ops.wm.open_mainfile(filepath=source)
    studio()
    # AgX memucatkan kuning dan jingga; tampilan standar mempertahankan warna cat.
    view = bpy.context.scene.view_settings
    view.look, view.view_transform, view.exposure = "None", "Standard", -0.55
    pose_camera(bpy.context.scene, PHOTO)
    bpy.ops.wm.save_as_mainfile(filepath=source, compress=True)
    if "--preview" in args:
        folder = Path(args[args.index("--preview") + 1])
        folder.mkdir(parents=True, exist_ok=True)
        # Sayap dan capitnya lebih panjang dari Mammoth, jadi lensa sedikit dilebarkan.
        for view in (PHOTO, *((name, eye, lens * 0.88, w, h) for name, eye, lens, w, h in VIEWS)):
            pose_camera(bpy.context.scene, view)
            bpy.context.scene.render.filepath = str(folder / (view[0] + ".png"))
            bpy.ops.render.render(write_still=True)
