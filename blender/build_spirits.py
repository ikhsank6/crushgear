"""Build the guardian spirit meshes used by the jurus effects.

Run from the repository root with:
    blender -b --python-exit-code 1 --python blender/build_spirits.py

Every object is named ``<group>__<role>``. A group is authored in the local space of the pivot that
src/spirits.js (and the other rig files) animates, and the role picks the material there. All
coordinates below are three.js coordinates: x sideways, y up, z forward.
"""
from math import cos, pi, sin, radians
from pathlib import Path
import random

import bmesh
import bpy
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parent.parent
random.seed(7)

PARTS = {}  # group -> role -> list of (vertices, faces)


def add(group, role, mesh):
    PARTS.setdefault(group, {}).setdefault(role, []).append(mesh)


def V(*p):
    return Vector(p)


# ---------------------------------------------------------------- shape builders

def evaluated(vertices, faces, modifiers):
    """Run Blender modifiers over a raw mesh and return the result."""
    mesh = bpy.data.meshes.new("work")
    mesh.from_pydata([tuple(v) for v in vertices], [], faces)
    mesh.update()
    obj = bpy.data.objects.new("work", mesh)
    bpy.context.collection.objects.link(obj)
    for kind, settings in modifiers:
        modifier = obj.modifiers.new(kind, kind)
        for key, value in settings.items():
            setattr(modifier, key, value)
    graph = bpy.context.evaluated_depsgraph_get()
    result = bpy.data.meshes.new_from_object(obj.evaluated_get(graph))
    out = ([v.co.copy() for v in result.vertices], [tuple(p.vertices) for p in result.polygons])
    bpy.data.objects.remove(obj)
    bpy.data.meshes.remove(mesh)
    bpy.data.meshes.remove(result)
    return out


def from_bmesh(bm):
    bm.verts.ensure_lookup_table()
    out = ([v.co.copy() for v in bm.verts], [tuple(v.index for v in f.verts) for f in bm.faces])
    bm.free()
    return out


def ellipsoid(center, radii, subdivisions=3, turn=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=1)
    rotation = Matrix.Rotation(turn[2], 4, "Z") @ Matrix.Rotation(turn[1], 4, "Y") @ Matrix.Rotation(turn[0], 4, "X")
    matrix = Matrix.Translation(center) @ rotation @ Matrix.Diagonal((*radii, 1))
    bm.transform(matrix)
    return from_bmesh(bm)


def merged(meshes):
    vertices, faces = [], []
    for points, polys in meshes:
        offset = len(vertices)
        vertices += points
        faces += [tuple(i + offset for i in f) for f in polys]
    return vertices, faces


def spline(points, steps):
    """Catmull-Rom samples through ``points``."""
    p = [V(*q) for q in points]
    p = [p[0] * 2 - p[1]] + p + [p[-1] * 2 - p[-2]]
    out = []
    for i in range(1, len(p) - 2):
        for s in range(steps):
            t = s / steps
            out.append(0.5 * ((2 * p[i]) + (-p[i - 1] + p[i + 1]) * t
                              + (2 * p[i - 1] - 5 * p[i] + 4 * p[i + 1] - p[i + 2]) * t * t
                              + (-p[i - 1] + 3 * p[i] - 3 * p[i + 1] + p[i + 2]) * t ** 3))
    out.append(p[-2])
    return out


def lerp_list(values, t):
    x = t * (len(values) - 1)
    i = min(int(x), len(values) - 2)
    return values[i] + (values[i + 1] - values[i]) * (x - i)


def limb(points, radii):
    """Chain of spheres along a curve; voxel remeshing turns it into a smooth tapered limb."""
    path = spline(points, 12)
    out = []
    last = None
    for i, point in enumerate(path):
        radius = lerp_list(radii, i / (len(path) - 1))
        if last is not None and (point - last).length < radius * 0.3 and i < len(path) - 1:
            continue
        last = point
        out.append(ellipsoid(point, (radius,) * 3, 2))
    return merged(out)


def organic(shapes, voxel, keep, smooth=6):
    """Fuse overlapping shapes into one smooth skin."""
    return evaluated(*merged(shapes), [
        ("REMESH", {"mode": "VOXEL", "voxel_size": voxel, "use_smooth_shade": True}),
        ("SMOOTH", {"factor": 0.55, "iterations": smooth}),
        ("DECIMATE", {"ratio": keep}),
    ])


def sweep(points, radii, sides=8, steps=6, rings=0.0, flat=1.0):
    """Tapered tube along a curve: horns, whiskers, claws, tails."""
    path = spline(points, steps)
    vertices, faces = [], []
    previous = None
    for i, point in enumerate(path):
        t = i / (len(path) - 1)
        tangent = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        if previous is None:
            previous = tangent.orthogonal().normalized()
        normal = (previous - tangent * previous.dot(tangent)).normalized()
        previous = normal
        binormal = tangent.cross(normal)
        radius = max(lerp_list(radii, t), 0.004) * (1 + rings * sin(t * 60))
        for k in range(sides):
            a = k / sides * 2 * pi
            vertices.append(point + normal * cos(a) * radius + binormal * sin(a) * radius * flat)
    for i in range(len(path) - 1):
        for k in range(sides):
            a, b = i * sides + k, i * sides + (k + 1) % sides
            faces.append((a, b, b + sides, a + sides))
    faces.append(tuple(reversed(range(sides))))
    faces.append(tuple(range((len(path) - 1) * sides, len(path) * sides)))
    return vertices, faces


def blade(points, widths, thickness, face=(0, 0, 1), steps=8):
    """Diamond cross section along a curve: feathers, sword edges, fins, leaves."""
    path = spline(points, steps)
    vertices, faces = [], []
    for i, point in enumerate(path):
        t = i / (len(path) - 1)
        tangent = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        across = tangent.cross(V(*face)).normalized()
        out = across.cross(tangent).normalized()
        width = max(lerp_list(widths, t), 0.006) / 2
        thick = max(thickness * min(1, width * 3), 0.004) / 2
        vertices += [point + across * width, point + out * thick, point - across * width, point - out * thick]
    for i in range(len(path) - 1):
        for k in range(4):
            a, b = i * 4 + k, i * 4 + (k + 1) % 4
            faces.append((a, b, b + 4, a + 4))
    faces.append((3, 2, 1, 0))
    faces.append(tuple(range((len(path) - 1) * 4, len(path) * 4)))
    return vertices, faces


def lathe(profile, segments=32, squash=1.0, center=(0, 0, 0)):
    """Solid of revolution around the upright axis; ``profile`` is (radius, height) pairs."""
    cx, cy, cz = center
    vertices, faces = [], []
    for radius, height in profile:
        for k in range(segments):
            a = k / segments * 2 * pi
            vertices.append(V(cx + sin(a) * radius, cy + height, cz + cos(a) * radius * squash))
    for i in range(len(profile) - 1):
        for k in range(segments):
            a, b = i * segments + k, i * segments + (k + 1) % segments
            faces.append((a, b, b + segments, a + segments))
    faces.append(tuple(reversed(range(segments))))
    faces.append(tuple(range((len(profile) - 1) * segments, len(profile) * segments)))
    return vertices, faces


def slab(outline, z, depth, bevel=0.05):
    """Extruded outline in the x/y plane with rounded edges: shield, plates."""
    count = len(outline)
    vertices = [V(x, y, z + d) for d in (0, depth) for x, y in outline]
    faces = [tuple(reversed(range(count))), tuple(range(count, count * 2))]
    faces += [(i, (i + 1) % count, (i + 1) % count + count, i + count) for i in range(count)]
    return evaluated(vertices, faces, [("BEVEL", {"width": bevel, "segments": 3, "limit_method": "ANGLE"})])


def mirror(mesh):
    vertices, faces = mesh
    return [V(-v.x, v.y, v.z) for v in vertices], [tuple(reversed(f)) for f in faces]


def transform(mesh, matrix):
    return [matrix @ v for v in mesh[0]], mesh[1]


def both(group, role, maker):
    for side in (-1, 1):
        add(group, role, maker(side))


def bezier_quad(a, b, c, steps=10):
    return [tuple(V(*a) * (1 - t) ** 2 + V(*b) * 2 * t * (1 - t) + V(*c) * t * t)[:2]
            for t in (i / steps for i in range(steps))]


# ---------------------------------------------------------------- knight (Skyfang)

def knight():
    body = "knight_body"
    add(body, "body", lathe([(0.55, 2.55), (0.8, 2.75), (1.08, 3.15), (1.42, 3.75), (1.5, 4.15),
                             (1.28, 4.45), (0.55, 4.62)], 40, 0.66))
    for i, radius in enumerate((0.9, 0.84, 0.78)):
        y = 2.45 - i * 0.24
        add(body, "dark", lathe([(radius - 0.12, y - 0.14), (radius, y - 0.09), (radius - 0.04, y + 0.08),
                                 (radius - 0.16, y + 0.12)], 36, 0.7))
    add(body, "gold", lathe([(0.9, 2.46), (1.02, 2.55), (1.0, 2.72), (0.88, 2.78)], 40, 0.74))
    add(body, "gold", ellipsoid((0, 2.6, 0.78), (0.24, 0.24, 0.1)))
    # Lapisan pelindung pinggang dan pusaran energi di bawahnya.
    for i in range(10):
        a = i / 10 * 2 * pi
        x, z = sin(a), cos(a)
        add(body, "body" if i % 2 == 0 else "dark", blade(
            [(x * 0.86, 2.5, z * 0.62), (x * 1.12, 1.9, z * 0.84), (x * 1.18, 1.2 - (i % 2) * 0.2, z * 0.9)],
            [0.62, 0.66, 0.06], 0.12, (x, 0.2, z)))
    add(body, "dark", lathe([(0.02, -0.9), (0.18, 0.1), (0.42, 1.0), (0.72, 1.9), (0.6, 2.3)], 28, 0.75))
    for i in range(3):
        points = []
        for s in range(9):
            a = i * 2 * pi / 3 + s * 0.75
            r = 0.1 + s * 0.12
            points.append((sin(a) * r, -0.9 + s * 0.37, cos(a) * r * 0.8))
        add(body, "glow", sweep(points, [0.02, 0.1, 0.03], 6, 4))
    # Dada: lambang permata, sayap dada, dan kerah.
    add(body, "gold", slab([(0, 3.02), (0.42, 3.55), (0, 4.12), (-0.42, 3.55)], 0.92, 0.14, 0.04))
    add(body, "hot", ellipsoid((0, 3.56, 1.12), (0.17, 0.27, 0.09)))
    for side in (-1, 1):
        add(body, "white", blade([(side * 0.3, 3.75, 1.02), (side * 0.82, 4.08, 0.9), (side * 1.25, 4.3, 0.6)],
                                 [0.3, 0.26, 0.04], 0.14, (0, 0, 1)))
        add(body, "gold", sweep([(side * 0.22, 3.1, 0.82), (side * 0.75, 3.35, 0.82), (side * 1.15, 3.95, 0.66)],
                                [0.05, 0.06, 0.035], 6, 8))
        add(body, "gold", sweep([(side * 0.15, 4.55, 0.55), (side * 0.7, 4.62, 0.4), (side * 1.0, 4.45, 0.05)],
                                [0.12, 0.13, 0.08], 8, 8))
        # Pelindung bahu berlapis.
        for layer, (r, drop) in enumerate(((1.0, 0), (0.88, 0.3), (0.74, 0.56))):
            add(body, "body", transform(
                lathe([(r, -0.12), (r * 0.94, 0.14), (r * 0.66, 0.42), (r * 0.25, 0.56), (0.02, 0.6)], 28, 0.95),
                Matrix.Translation((side * (1.72 + layer * 0.12), 4.34 - drop, 0))
                @ Matrix.Rotation(-side * (0.36 + layer * 0.14), 4, "Z")))
            add(body, "gold", transform(
                lathe([(r - 0.04, -0.18), (r + 0.06, -0.13), (r - 0.02, -0.07)], 28, 0.95),
                Matrix.Translation((side * (1.72 + layer * 0.12), 4.34 - drop, 0))
                @ Matrix.Rotation(-side * (0.36 + layer * 0.14), 4, "Z")))
        add(body, "white", sweep([(side * 1.9, 4.7, 0), (side * 2.45, 5.15, -0.05), (side * 2.75, 5.85, -0.15)],
                                 [0.24, 0.14, 0.005], 8, 10, flat=0.55))

    helm = "knight_helmet"
    add(helm, "body", lathe([(0.3, -0.62), (0.62, -0.38), (0.72, 0.02), (0.66, 0.42), (0.45, 0.68), (0.02, 0.8)], 36, 1.05))
    add(helm, "dark", ellipsoid((0, -0.06, 0.5), (0.55, 0.3, 0.3)))
    add(helm, "hot", sweep([(-0.42, 0.02, 0.72), (0, -0.04, 0.82), (0.42, 0.02, 0.72)], [0.02, 0.065, 0.02], 8, 10))
    add(helm, "gold", blade([(0, -0.02, 0.74), (0, -0.38, 0.76), (0, -0.78, 0.52)], [0.34, 0.22, 0.02], 0.2))
    add(helm, "gold", sweep([(-0.62, 0.22, 0.42), (0, 0.3, 0.8), (0.62, 0.22, 0.42)], [0.06, 0.09, 0.06], 8, 12))
    add(helm, "red", blade([(0, 0.62, 0.42), (0, 1.55, 0.2), (0, 1.75, -0.5), (0, 1.1, -1.35), (0, 0.45, -1.7)],
                           [0.14, 0.55, 0.62, 0.45, 0.02], 0.12, (1, 0, 0)))
    add(helm, "gold", blade([(0, 0.6, 0.55), (0, 1.3, 0.55), (0, 2.1, 0.2)], [0.2, 0.14, 0.01], 0.09))
    for side in (-1, 1):
        add(helm, "gold", sweep([(side * 0.55, 0.3, 0.3), (side * 1.15, 0.75, 0.2), (side * 1.42, 1.45, 0.02), (side * 1.3, 2.2, -0.15)],
                                [0.19, 0.14, 0.08, 0.004], 8, 10, rings=0.05, flat=0.6))
        add(helm, "white", blade([(side * 0.62, 0.0, 0.2), (side * 1.05, 0.28, -0.2), (side * 1.35, 0.75, -0.75)],
                                 [0.34, 0.24, 0.02], 0.08, (side, 0, 0.4)))

    for name, side in (("knight_arm_left", -1), ("knight_arm_right", 1)):
        add(name, "dark", sweep([(0, 0, 0), (side * 0.04, -0.75, 0), (0, -1.45, 0)], [0.4, 0.3, 0.3], 14, 6))
        add(name, "body", ellipsoid((side * 0.04, -0.35, 0), (0.46, 0.55, 0.46)))
        add(name, "gold", ellipsoid((0, -1.42, -0.08), (0.36, 0.3, 0.42)))
        add(name, "body", lathe([(0.34, -2.5), (0.52, -2.3), (0.56, -1.85), (0.42, -1.55), (0.3, -1.5)], 24, 0.95))
        add(name, "gold", lathe([(0.44, -2.5), (0.52, -2.43), (0.44, -2.34)], 24, 0.95))
        add(name, "white", blade([(side * 0.4, -2.25, 0), (side * 0.72, -1.8, -0.1), (side * 0.82, -1.15, -0.3)],
                                 [0.3, 0.22, 0.01], 0.1, (side, 0, 0.3)))
        add(name, "dark", ellipsoid((0, -2.74, 0.02), (0.36, 0.34, 0.4)))
        for k in range(4):
            add(name, "body", sweep([((k - 1.5) * 0.17, -2.62, 0.3), ((k - 1.5) * 0.17, -2.86, 0.4), ((k - 1.5) * 0.17, -2.98, 0.14)],
                                    [0.085, 0.085, 0.06], 8, 4))

    # Pedang: pangkal di genggaman, bilah mengarah ke +z, ujung di z = 4.95.
    sword = "knight_sword"
    add(sword, "dark", sweep([(0, 0, -0.75), (0, 0, -0.1), (0, 0, 0.45)], [0.14, 0.15, 0.14], 16, 8, rings=0.09))
    add(sword, "gold", ellipsoid((0, 0, -0.88), (0.25, 0.25, 0.22)))
    add(sword, "red", ellipsoid((0.2, 0, -0.88), (0.09, 0.14, 0.14)))
    add(sword, "red", ellipsoid((-0.2, 0, -0.88), (0.09, 0.14, 0.14)))
    for side in (-1, 1):
        add(sword, "gold", sweep([(0, 0, 0.55), (0, side * 0.55, 0.62), (0, side * 1.05, 0.95), (0, side * 1.12, 1.35)],
                                 [0.2, 0.14, 0.09, 0.005], 12, 10, flat=0.8))
        add(sword, "gold", sweep([(side * 0.085, 0, 0.75), (side * 0.09, 0, 2.4), (side * 0.05, 0, 4.0)],
                                 [0.045, 0.04, 0.006], 6, 8))
    add(sword, "gold", ellipsoid((0, 0, 0.55), (0.24, 0.3, 0.26)))
    add(sword, "hot", ellipsoid((0.22, 0, 0.55), (0.06, 0.12, 0.12)))
    add(sword, "hot", ellipsoid((-0.22, 0, 0.55), (0.06, 0.12, 0.12)))
    add(sword, "white", blade([(0, 0, 0.7), (0, 0, 1.4), (0, 0, 2.6), (0, 0, 3.9), (0, 0, 4.5), (0, 0, 4.95)],
                              [0.66, 0.78, 0.7, 0.74, 0.5, 0.0], 0.16, (1, 0, 0), 10))
    add(sword, "glow", blade([(0, 0, 0.7), (0, 0, 2.6), (0, 0, 4.4), (0, 0, 5.15)],
                             [1.05, 1.15, 0.85, 0.0], 0.06, (1, 0, 0), 10))

    shield = "knight_shield"
    outline = (bezier_quad((-1.45, 1.5, 0), (0, 2.15, 0), (1.45, 1.5, 0))
               + bezier_quad((1.45, 1.5, 0), (1.45, -0.8, 0), (0, -2.4, 0))
               + bezier_quad((0, -2.4, 0), (-1.45, -0.8, 0), (-1.45, 1.5, 0)))
    for role, scale, z, depth in (("dark", 1.09, 0, 0.14), ("white", 1.0, 0.1, 0.14),
                                  ("red", 0.8, 0.2, 0.14), ("body", 0.52, 0.3, 0.14)):
        add(shield, role, slab([(x * scale, y * scale) for x, y in outline], z, depth, 0.055))
    add(shield, "gold", sweep([(x * 1.04, y * 1.04, 0.26) for x, y in outline] + [(outline[0][0] * 1.04, outline[0][1] * 1.04, 0.26)],
                              [0.07, 0.07], 8, 2))
    add(shield, "gold", blade([(0, 1.2, 0.52), (0, 0, 0.54), (0, -1.45, 0.5)], [0.24, 0.26, 0.02], 0.12))
    add(shield, "gold", blade([(-0.85, 0.5, 0.52), (0, 0.5, 0.56), (0.85, 0.5, 0.52)], [0.02, 0.28, 0.02], 0.12))
    add(shield, "hot", ellipsoid((0, 0.5, 0.62), (0.14, 0.14, 0.09)))
    for x, y in ((-1.08, 1.45), (1.08, 1.45), (-1.02, 0.1), (1.02, 0.1), (0, -1.82)):
        add(shield, "gold", ellipsoid((x, y, 0.27), (0.09, 0.09, 0.08)))


# ---------------------------------------------------------------- dragon (Vortex)

def dragon():
    head = "dragon_head"
    skin = [ellipsoid((0, 0.05, -0.05), (0.8, 0.68, 0.95), 3),
            limb([(0, 0.12, 0.35), (0, 0.06, 1.2), (0, 0.02, 1.95), (0, 0.1, 2.3)], [0.56, 0.4, 0.31, 0.2]),
            limb([(0, -0.2, -0.2), (0, -0.15, -0.9)], [0.62, 0.55])]
    for side in (-1, 1):
        skin.append(limb([(side * 0.18, 0.4, 1.0), (side * 0.56, 0.5, 0.55), (side * 0.68, 0.36, -0.15)], [0.13, 0.25, 0.14]))
        skin.append(ellipsoid((side * 0.5, -0.14, 0.15), (0.4, 0.34, 0.62), 2))
        skin.append(ellipsoid((side * 0.2, 0.2, 2.12), (0.17, 0.15, 0.24), 2))
    add(head, "body", organic(skin, 0.055, 0.2, 5))
    add(head, "dark", sweep([(0, 0.62, -0.3), (0, 0.56, 0.6), (0, 0.38, 1.5), (0, 0.34, 2.05)], [0.14, 0.17, 0.1, 0.02], 10, 8, rings=0.12))
    add(head, "gold", sweep([(0, 0.42, 1.95), (0, 0.85, 2.0), (0, 1.15, 1.7)], [0.14, 0.09, 0.004], 8, 8))
    for side in (-1, 1):
        add(head, "dark", sweep([(side * 0.3, 0.46, 1.02), (side * 0.6, 0.58, 0.66), (side * 0.82, 0.5, 0.15)], [0.04, 0.11, 0.02], 8, 8))
        add(head, "hot", ellipsoid((side * 0.6, 0.29, 0.83), (0.13, 0.105, 0.19), 2, (0, side * 0.3, side * 0.25)))
        add(head, "dark", ellipsoid((side * 0.71, 0.29, 0.87), (0.035, 0.1, 0.045), 2))
        add(head, "dark", ellipsoid((side * 0.25, 0.3, 2.24), (0.06, 0.05, 0.1), 2))
        # Tanduk bercabang, sirip pipi, kumis, dan surai.
        add(head, "gold", sweep([(side * 0.42, 0.55, -0.05), (side * 0.78, 1.15, -0.55), (side * 0.95, 1.48, -1.25), (side * 0.85, 1.75, -2.05)],
                                [0.2, 0.15, 0.09, 0.004], 10, 10, rings=0.06))
        add(head, "gold", sweep([(side * 0.77, 1.14, -0.55), (side * 1.18, 1.62, -0.62), (side * 1.38, 2.08, -0.9)],
                                [0.1, 0.06, 0.003], 8, 8, rings=0.05))
        add(head, "white", sweep([(side * 0.3, 0.02, 2.14), (side * 0.95, 0.28, 2.05), (side * 1.62, 0.55, 1.35), (side * 2.05, -0.05, 0.35),
                                  (side * 2.45, 0.2, -0.7), (side * 2.75, 0.55, -1.55)], [0.075, 0.065, 0.05, 0.035, 0.02, 0.003], 6, 10))
        for k, (y, z, long) in enumerate(((0.35, -0.55, 1.25), (0.05, -0.62, 1.45), (-0.28, -0.55, 1.2))):
            add(head, "white", blade([(side * 0.55, y, z + 0.1), (side * 0.95, y + 0.1, z - long * 0.45), (side * 1.05, y + 0.42, z - long)],
                                     [0.36, 0.28, 0.0], 0.07, (side, 0, 0.3)))
        add(head, "red", blade([(side * 0.66, 0.0, -0.3), (side * 1.12, 0.12, -0.75), (side * 1.5, 0.5, -1.2)],
                               [0.62, 0.45, 0.0], 0.04, (side, 0, 0.6)))
        for k in range(4):
            z = 0.95 + k * 0.32
            add(head, "white", sweep([(side * (0.38 - k * 0.035), -0.2, z), (side * (0.4 - k * 0.035), -0.42, z + 0.03),
                                      (side * (0.37 - k * 0.035), -0.56 + (k % 2) * 0.1, z - 0.02)], [0.075, 0.045, 0.003], 7, 6))
        add(head, "white", sweep([(side * 0.2, -0.16, 2.15), (side * 0.24, -0.5, 2.24), (side * 0.2, -0.75, 2.14)], [0.1, 0.06, 0.003], 8, 8))

    jaw = "dragon_jaw"
    add(jaw, "body", organic([limb([(0, -0.08, 0.0), (0, -0.14, 0.8), (0, -0.1, 1.55), (0, -0.02, 1.78)], [0.4, 0.25, 0.17, 0.1])], 0.05, 0.2))
    add(jaw, "red", blade([(0, 0.02, 0.1), (0, 0.1, 0.9), (0, 0.06, 1.55), (0, 0.22, 1.85)], [0.45, 0.32, 0.16, 0.01], 0.07, (0, 1, 0)))
    add(jaw, "white", sweep([(0, -0.34, 1.15), (0, -0.62, 1.0), (0, -0.72, 0.6)], [0.09, 0.05, 0.003], 7, 8))
    for side in (-1, 1):
        for k in range(4):
            z = 0.6 + k * 0.33
            add(jaw, "white", sweep([(side * (0.3 - k * 0.035), -0.02, z), (side * (0.3 - k * 0.035), 0.2 + (k == 3) * 0.14, z + 0.02)],
                                    [0.062, 0.003], 7, 6))

    # Satu ruas badan berjari-jari 1: sisik bertumpuk, perut berpelat, dan duri punggung.
    segment = "dragon_segment"
    add(segment, "body", ellipsoid((0, 0, 0), (0.93, 0.9, 1.3), 3))
    for row in range(3):
        for k in range(11):
            a = radians(-108 + k * 21.6 + (row % 2) * 10.8)
            x, y = sin(a), cos(a)
            z = 0.55 - row * 0.62
            swell = (1 - (z / 1.45) ** 2) ** 0.5
            add(segment, "dark" if row % 2 else "body", blade(
                [(x * 0.9 * swell, y * 0.88 * swell, z + 0.34), (x * 1.0 * swell, y * 0.98 * swell, z - 0.02),
                 (x * 1.02 * swell, y * 1.0 * swell, z - 0.42)], [0.3, 0.42, 0.02], 0.09, (x, y, 0), 4))
    for k, z in enumerate((0.55, 0.0, -0.55)):
        add(segment, "white", ellipsoid((0, -0.62 + abs(z) * 0.1, z), (0.6, 0.34, 0.34), 2))
    add(segment, "gold", blade([(0, 0.72, 0.45), (0, 1.35, 0.05), (0, 1.85, -0.75)], [0.6, 0.36, 0.0], 0.13, (1, 0, 0)))
    add(segment, "gold", blade([(0, 0.82, -0.3), (0, 1.15, -0.65), (0, 1.35, -1.15)], [0.36, 0.22, 0.0], 0.1, (1, 0, 0)))

    fin = "dragon_fin"
    for side in (-1, 1):
        for k in range(3):
            add(fin, "white", sweep([(side * 0.75, -0.2, 0.1), (side * (1.5 + k * 0.18), -0.05 - k * 0.14, -0.35 - k * 0.42),
                                     (side * (2.0 + k * 0.1), -0.1 - k * 0.22, -1.05 - k * 0.5)], [0.09, 0.055, 0.004], 6, 8))
        add(fin, "red", blade([(side * 0.8, -0.24, 0.0), (side * 1.45, -0.22, -0.55), (side * 1.85, -0.34, -1.6)],
                              [0.8, 0.95, 0.02], 0.03, (0, 1, 0)))


# ---------------------------------------------------------------- bull (Raijin)

def bull():
    body = "bull_body"
    skin = [ellipsoid((0, 2.7, -0.45), (1.28, 1.22, 1.95)), ellipsoid((0, 3.45, 0.62), (1.55, 1.5, 1.28)),
            ellipsoid((0, 2.7, -2.05), (1.12, 1.18, 1.18)),
            limb([(0, 3.3, 0.9), (0, 3.15, 1.75), (0, 2.95, 2.3)], [1.2, 0.86, 0.66]),
            limb([(0, 2.5, 1.0), (0, 1.9, 1.75), (0, 2.05, 2.25)], [0.7, 0.36, 0.2])]
    for side in (-1, 1):
        skin += [ellipsoid((side * 0.92, 2.95, 0.72), (0.62, 0.95, 0.74), 2),
                 ellipsoid((side * 0.82, 2.55, -1.95), (0.55, 0.85, 0.72), 2),
                 ellipsoid((side * 0.55, 2.5, 1.35), (0.55, 0.62, 0.62), 2)]
    add(body, "dark", organic(skin, 0.085, 0.16, 7))
    for side in (-1, 1):
        add(body, "body", blade([(side * 1.45, 4.0, 1.05), (side * 1.66, 3.35, 0.75), (side * 1.48, 2.55, 0.35)],
                                [0.3, 0.85, 0.04], 0.16, (side, 0, 0)))
        add(body, "gold", sweep([(side * 1.5, 4.08, 1.12), (side * 1.76, 3.4, 0.82), (side * 1.55, 2.55, 0.4)], [0.05, 0.06, 0.02], 6, 8))
        for k, zig in enumerate((((-0.2, 3.35), (-0.75, 2.95), (-0.55, 2.75), (-1.2, 2.35)),
                                 ((-1.35, 3.35), (-1.9, 2.95), (-1.7, 2.75), (-2.4, 2.3)))):
            add(body, "hot", sweep([(side * (1.29 - k * 0.1), y, z) for z, y in zig], [0.055, 0.06, 0.012], 5, 1))
    # Surai petir dari tengkuk sampai pinggul.
    for i in range(11):
        along = i / 10
        y = 4.82 - along * along * 1.05 - along * 0.35
        z = 1.35 - along * 3.45
        tall = 1.25 - along * 0.7
        for dx, lean in ((0, 0), (0.32, 0.35), (-0.32, -0.35)):
            if dx and i % 2:
                continue
            add(body, "body" if i % 3 else "hot", blade(
                [(dx, y - 0.25, z), (dx + lean * 0.4, y + tall * 0.45, z - tall * 0.25), (dx + lean * 0.8, y + tall * 0.55, z - tall * 0.85)],
                [0.42, 0.24, 0.0], 0.14, (1, 0, 0), 6))
    tail = [(0, 3.3, -2.95), (0, 3.95, -3.7), (0, 3.25, -4.35), (0, 2.2, -4.45)]
    add(body, "dark", sweep(tail, [0.22, 0.13, 0.09, 0.08], 8, 8))
    for k in range(7):
        a = k / 7 * 2 * pi
        add(body, "body", sweep([(0, 2.35, -4.45), (sin(a) * 0.3, 1.85, -4.45 + cos(a) * 0.3), (sin(a) * 0.14, 1.15 - (k % 2) * 0.2, -4.5 + cos(a) * 0.14)],
                                [0.14, 0.13, 0.004], 6, 6))

    head = "bull_head"
    skull = [ellipsoid((0, 0.05, 0.55), (0.9, 0.9, 0.78)),
             limb([(0, 0.1, 0.8), (0, -0.4, 1.3), (0, -0.66, 1.72)], [0.7, 0.52, 0.46]),
             limb([(-0.62, 0.45, 0.75), (0, 0.56, 1.0), (0.62, 0.45, 0.75)], [0.2, 0.28, 0.2]),
             limb([(0, 0, 0.3), (0, -0.05, -0.45)], [0.75, 0.66])]
    for side in (-1, 1):
        skull.append(ellipsoid((side * 0.5, -0.22, 0.8), (0.42, 0.48, 0.5), 2))
        skull.append(ellipsoid((side * 0.23, -0.72, 1.86), (0.25, 0.2, 0.22), 2))
    add(head, "dark", organic(skull, 0.055, 0.17, 5))
    add(head, "body", ellipsoid((0, -0.76, 1.9), (0.5, 0.33, 0.3), 3, (0.3, 0, 0)))
    ring_points = [(sin(a) * 0.34, -1.12 + cos(a) * 0.3, 2.05) for a in (i / 14 * 2 * pi for i in range(15))]
    add(head, "gold", sweep(ring_points, [0.075, 0.075], 8, 4))
    add(head, "gold", blade([(0, 0.4, 1.3), (0, 0.85, 1.12), (0, 1.42, 0.72)], [0.5, 0.42, 0.01], 0.2))
    add(head, "hot", ellipsoid((0, 0.72, 1.33), (0.1, 0.19, 0.07), 2, (-0.45, 0, 0)))
    for side in (-1, 1):
        add(head, "dark", ellipsoid((side * 0.24, -0.7, 2.14), (0.11, 0.08, 0.08), 2))
        add(head, "hot", ellipsoid((side * 0.54, 0.2, 1.31), (0.2, 0.085, 0.09), 2, (0, side * 0.4, side * 0.38)))
        add(head, "dark", sweep([(side * 0.2, 0.38, 1.4), (side * 0.6, 0.44, 1.3), (side * 0.92, 0.6, 0.92)], [0.09, 0.14, 0.04], 8, 8))
        add(head, "body", blade([(side * 0.8, 0.05, 0.3), (side * 1.3, -0.08, 0.22), (side * 1.72, -0.35, 0.3)],
                                [0.3, 0.45, 0.01], 0.16, (0, 0, 1)))
        horn = [(side * 0.6, 0.5, 0.55), (side * 1.65, 0.4, 0.35), (side * 2.45, 0.95, 0.45),
                (side * 2.65, 1.95, 0.95), (side * 2.2, 2.75, 1.95)]
        add(head, "white", sweep(horn, [0.43, 0.34, 0.25, 0.15, 0.004], 14, 12, rings=0.035))
        add(head, "gold", sweep([(side * 0.68, 0.49, 0.54), (side * 1.12, 0.43, 0.46)], [0.49, 0.45], 16, 2))
        add(head, "gold", sweep([(side * 1.34, 0.41, 0.4), (side * 1.55, 0.39, 0.37)], [0.43, 0.41], 16, 2))

    leg = "bull_leg"
    add(leg, "dark", organic([limb([(0, 0.15, 0), (0, -0.55, 0.08), (0, -1.05, -0.06), (0, -1.55, 0.02), (0, -2.0, 0.05)],
                                   [0.66, 0.44, 0.27, 0.23, 0.25])], 0.06, 0.2))
    add(leg, "gold", lathe([(0.47, -2.36), (0.4, -2.12), (0.3, -1.93), (0.22, -1.9)], 20, 1.1, (0, 0, 0.06)))
    add(leg, "body", lathe([(0.3, -1.95), (0.38, -1.84), (0.28, -1.72)], 18, 1.0, (0, 0, 0.04)))
    for side in (-1, 1):
        add(leg, "body", sweep([(side * 0.3, -1.6, -0.05), (side * 0.42, -1.2, -0.25), (side * 0.34, -0.75, -0.5)], [0.14, 0.09, 0.004], 6, 6))


# ---------------------------------------------------------------- phoenix

def plume(group, role, base, angle, length, width, depth, shaft="gold"):
    """One feather in the wing plane, from ``base`` toward ``angle``."""
    bx, by = base
    dx, dy = cos(angle), sin(angle)
    nx, ny = -dy, dx
    bend = length * 0.09
    points = [(bx, by, depth), (bx + dx * length * 0.45 + nx * bend, by + dy * length * 0.45 + ny * bend, depth),
              (bx + dx * length, by + dy * length, depth - 0.06)]
    add(group, role, blade(points, [width * 0.4, width, width * 0.72, 0.0], 0.07, (0, 0, 1), 6))
    add(group, shaft, sweep([(x, y, z + 0.05) for x, y, z in points], [0.035, 0.02, 0.003], 5, 5))


def phoenix():
    body = "phoenix_body"
    skin = [ellipsoid((0, 0, 0), (0.72, 0.76, 1.35), 3, (0.25, 0, 0)),
            limb([(0, 0.25, 0.8), (0, 0.95, 1.3), (0, 1.35, 1.35), (0, 1.62, 1.78)], [0.55, 0.3, 0.24, 0.3]),
            ellipsoid((0, 1.64, 1.9), (0.37, 0.36, 0.52), 2),
            limb([(0, -0.1, -0.9), (0, -0.05, -1.75)], [0.45, 0.14])]
    add(body, "body", organic(skin, 0.055, 0.2, 5))
    add(body, "gold", ellipsoid((0, -0.24, 0.6), (0.56, 0.62, 0.95), 3, (0.25, 0, 0)))
    add(body, "hot", ellipsoid((0, -0.14, 1.5), (0.17, 0.22, 0.13)))
    add(body, "gold", sweep([(0, 1.66, 2.3), (0, 1.62, 2.75), (0, 1.45, 3.05), (0, 1.2, 3.12)], [0.19, 0.13, 0.08, 0.003], 10, 10))
    add(body, "gold", sweep([(0, 1.46, 2.3), (0, 1.33, 2.68), (0, 1.3, 2.92)], [0.12, 0.07, 0.003], 8, 8))
    for k in range(4):
        for i in range(9):
            a = radians(-100 + i * 25 + (k % 2) * 12)
            x, y = sin(a), cos(a)
            z = 0.75 - k * 0.42
            add(body, "red" if k % 2 else "body", blade(
                [(x * 0.62, y * 0.68 + 0.02, z + 0.3), (x * 0.74, y * 0.82, z - 0.12), (x * 0.72, y * 0.84, z - 0.6)],
                [0.26, 0.3, 0.0], 0.06, (x, y, 0), 4))
    for side in (-1, 1):
        add(body, "hot", ellipsoid((side * 0.3, 1.74, 2.16), (0.09, 0.07, 0.13), 2, (0, side * 0.4, 0)))
        add(body, "gold", blade([(side * 0.24, 1.88, 2.12), (side * 0.42, 2.02, 1.72), (side * 0.6, 2.28, 1.1)], [0.14, 0.16, 0.0], 0.06, (side, 0.3, 0)))
        add(body, "gold", sweep([(side * 0.34, -0.68, 0.25), (side * 0.38, -1.15, 0.35), (side * 0.4, -1.3, 0.7)], [0.14, 0.09, 0.06], 8, 8))
        for toe in (-0.18, 0, 0.18):
            add(body, "gold", sweep([(side * 0.4, -1.3, 0.7), (side * 0.4 + toe, -1.4, 0.95), (side * 0.4 + toe, -1.62, 1.02)],
                                    [0.055, 0.035, 0.003], 6, 6))
    for k, (role, length, tilt) in enumerate((("gold", 2.3, 0.55), ("red", 1.95, 0.85), ("gold", 1.55, 1.15))):
        add(body, role, blade([(0, 1.9, 1.75), (0, 1.9 + sin(tilt) * length * 0.62, 1.75 - cos(tilt) * length * 0.45),
                               (0, 1.9 + sin(tilt) * length * 0.8, 1.75 - cos(tilt) * length)],
                              [0.1, 0.3, 0.22, 0.0], 0.06, (1, 0, 0)))

    # Sayap kanan; sayap kiri dicerminkan di three.js. Bahu lalu siku.
    inner = "phoenix_wing_inner"
    add(inner, "body", sweep([(0, 0, 0.05), (1.2, 0.55, 0.14), (2.5, 0.7, 0.05)], [0.3, 0.2, 0.14], 10, 10, flat=0.55))
    plume(inner, "gold", (0, 0.02), radians(16), 2.9, 0.62, 0.16, "hot")
    for i, angle in enumerate((-72, -64, -56, -50, -44, -39, -34)):
        x, y = 0.2 + i * 0.37, 0.06 + i * 0.1
        plume(inner, "red" if i % 2 else "body", (x, y), radians(angle), 2.25 + i * 0.13, 0.58, -0.018 * i)
        plume(inner, "gold", (x, y + 0.04), radians(angle + 4), 1.05, 0.46, 0.14 - 0.004 * i)
    outer = "phoenix_wing_outer"
    add(outer, "body", sweep([(0, 0, 0.05), (0.7, 0.55, 0.1), (1.7, 0.75, 0.02)], [0.17, 0.11, 0.02], 8, 8, flat=0.6))
    for i, (angle, length) in enumerate(((66, 2.9), (52, 3.4), (39, 3.9), (26, 4.15), (14, 4.0), (2, 3.7), (-11, 3.2), (-25, 2.7))):
        plume(outer, "body" if i % 2 else "red", (0.08 * (i < 4), 0.02 * i), radians(angle), length, 0.56, -0.035 * i)
        plume(outer, "gold", (0, 0), radians(angle + 3), length * 0.44, 0.45, 0.15 - 0.006 * i, "hot")

    link = "phoenix_plume"
    add(link, "body", blade([(0, 0, 0.62), (0, 0.04, 0.0), (0, 0, -0.66)], [0.12, 0.66, 0.1], 0.1, (0, 1, 0)))
    add(link, "gold", sweep([(0, 0.07, 0.62), (0, 0.1, 0), (0, 0.06, -0.66)], [0.045, 0.035, 0.02], 6, 6))
    eye = "phoenix_plume_tip"
    add(eye, "gold", blade([(0, 0, 0.7), (0, 0.03, 0.0), (0, 0, -0.55), (0, 0, -1.0)], [0.14, 1.15, 0.8, 0.0], 0.1, (0, 1, 0)))
    add(eye, "red", ellipsoid((0, 0.08, -0.12), (0.3, 0.07, 0.4), 2))
    add(eye, "hot", ellipsoid((0, 0.13, -0.12), (0.15, 0.06, 0.2), 2))


# ---------------------------------------------------------------- wolf (Tyrex)

def wolf():
    body = "wolf_body"
    skin = [ellipsoid((0, 0.2, 0.68), (0.9, 1.0, 1.12)), ellipsoid((0, 0.02, -0.9), (0.6, 0.66, 1.22)),
            limb([(0, 0.5, 1.15), (0, 1.15, 1.7), (0, 1.6, 2.0)], [0.82, 0.56, 0.46])]
    for side in (-1, 1):
        skin += [ellipsoid((side * 0.62, 0.0, 1.0), (0.44, 0.66, 0.5), 2), ellipsoid((side * 0.56, 0.02, -1.35), (0.44, 0.62, 0.55), 2)]
    add(body, "body", organic(skin, 0.06, 0.15, 6))
    add(body, "white", organic([ellipsoid((0, -0.3, 1.28), (0.62, 0.72, 0.66)), limb([(0, -0.3, 1.5), (0, 0.6, 2.05)], [0.5, 0.25])], 0.06, 0.12))

    def tuft(group, role, base, tip, width, facing):
        a, b = V(*base), V(*tip)
        mid = a.lerp(b, 0.5) + V(0, 0.12, 0)
        add(group, role, blade([tuple(a), tuple(mid), tuple(b)], [width, width * 0.7, 0.0], width * 0.42, facing, 4))

    for i in range(17):
        along = i / 16
        y = 1.95 - along * 1.3
        z = 1.5 - along * 2.9
        for side in (-0.42, -0.14, 0.14, 0.42):
            jitter = random.uniform(-0.1, 0.1)
            x = side * (1.1 - along * 0.35)
            tall = (0.75 - along * 0.35) * (1 - abs(side) * 0.6)
            tuft(body, "dark" if abs(side) < 0.3 else "body", (x, y - abs(side) * 0.35, z + jitter),
                 (x * 1.35, y + tall - abs(side) * 0.2, z - 0.85 + jitter), 0.36, (1, 0.2, 0))
    for side in (-1, 1):
        for k in range(8):
            tuft(body, "white", (side * random.uniform(0.1, 0.5), -0.1 - k * 0.09, 1.72 - k * 0.04),
                 (side * random.uniform(0.3, 0.7), -0.75 - k * 0.07, 1.6 - k * 0.12), 0.3, (0, 0, 1))

    head = "wolf_head"
    skull = [ellipsoid((0, 0.08, -0.02), (0.66, 0.58, 0.68)),
             limb([(0, 0.08, 0.4), (0, 0.04, 1.1), (0, 0.06, 1.68)], [0.4, 0.27, 0.2]),
             limb([(0, -0.1, -0.2), (0, -0.3, -0.75)], [0.52, 0.45])]
    for side in (-1, 1):
        skull += [limb([(side * 0.14, 0.34, 0.85), (side * 0.42, 0.42, 0.45), (side * 0.6, 0.22, -0.05)], [0.12, 0.2, 0.12]),
                  ellipsoid((side * 0.45, -0.12, 0.1), (0.32, 0.3, 0.45), 2),
                  ellipsoid((side * 0.15, -0.12, 1.45), (0.17, 0.2, 0.34), 2)]
    add(head, "body", organic(skull, 0.048, 0.18, 5))
    add(head, "dark", ellipsoid((0, 0.17, 1.82), (0.19, 0.15, 0.16), 3))
    add(head, "dark", sweep([(0, 0.62, -0.1), (0, 0.45, 0.6), (0, 0.29, 1.2), (0, 0.27, 1.65)], [0.12, 0.1, 0.055, 0.02], 8, 8))
    for side in (-1, 1):
        add(head, "dark", sweep([(side * 0.2, 0.32, 0.88), (side * 0.42, 0.46, 0.6), (side * 0.66, 0.42, 0.22)], [0.035, 0.085, 0.015], 8, 8))
        add(head, "hot", ellipsoid((side * 0.39, 0.25, 0.7), (0.14, 0.065, 0.11), 2, (0, side * 0.35, side * 0.45)))
        add(head, "body", blade([(side * 0.36, 0.44, -0.05), (side * 0.55, 1.0, -0.2), (side * 0.66, 1.52, -0.45)],
                                [0.52, 0.34, 0.0], 0.2, (0, 0, 1)))
        add(head, "white", blade([(side * 0.39, 0.55, 0.08), (side * 0.53, 0.95, -0.07), (side * 0.62, 1.34, -0.3)],
                                 [0.25, 0.17, 0.0], 0.07, (0, 0, 1)))
        for k in range(5):
            add(head, "white" if k % 2 else "body", blade(
                [(side * 0.52, -0.05 - k * 0.09, 0.05 - k * 0.14), (side * 0.9, -0.12 - k * 0.13, -0.28 - k * 0.14),
                 (side * (1.08 - k * 0.06), 0.02 - k * 0.2, -0.82 - k * 0.1)], [0.3, 0.22, 0.0], 0.09, (side, 0, 0.3), 4))
        add(head, "white", sweep([(side * 0.23, -0.2, 1.48), (side * 0.25, -0.55, 1.56), (side * 0.22, -0.9, 1.45)], [0.115, 0.075, 0.003], 8, 8))
        for k, z in enumerate((0.7, 0.92, 1.14)):
            add(head, "white", sweep([(side * (0.3 - k * 0.025), -0.18, z), (side * (0.3 - k * 0.025), -0.36, z)], [0.052, 0.003], 6, 4))

    jaw = "wolf_jaw"
    add(jaw, "body", organic([limb([(0, -0.1, 0.0), (0, -0.14, 0.7), (0, -0.08, 1.42)], [0.33, 0.19, 0.12])], 0.042, 0.2))
    add(jaw, "red", blade([(0, 0.02, 0.1), (0, 0.08, 0.85), (0, 0.06, 1.3), (0, 0.16, 1.5)], [0.34, 0.25, 0.13, 0.01], 0.05, (0, 1, 0)))
    for side in (-1, 1):
        add(jaw, "white", sweep([(side * 0.17, -0.02, 1.3), (side * 0.19, 0.3, 1.36), (side * 0.17, 0.56, 1.3)], [0.09, 0.055, 0.003], 8, 8))
        for z in (0.55, 0.82, 1.06):
            add(jaw, "white", sweep([(side * 0.22, -0.04, z), (side * 0.22, 0.17, z)], [0.048, 0.003], 6, 4))

    leg = "wolf_leg"
    add(leg, "body", organic([limb([(0, 0.15, 0), (0, -0.35, 0.02), (0, -0.85, 0)], [0.46, 0.3, 0.2])], 0.05, 0.2))
    shin = "wolf_shin"
    add(shin, "body", organic([limb([(0, 0.05, 0), (0, -0.55, -0.08), (0, -1.0, 0.02)], [0.22, 0.14, 0.15])], 0.038, 0.2))
    add(shin, "white", organic([ellipsoid((0, -1.1, 0.16), (0.27, 0.18, 0.38))] +
                               [ellipsoid((t, -1.14, 0.45), (0.09, 0.09, 0.15), 2) for t in (-0.16, 0, 0.16)], 0.034, 0.2, 3))
    for toe in (-0.16, 0, 0.16):
        add(shin, "gold", sweep([(toe, -1.14, 0.55), (toe, -1.18, 0.68), (toe, -1.3, 0.72)], [0.045, 0.028, 0.002], 6, 6))

    tail = "wolf_tail"
    spine = [(0, 0.0, 0.05), (0, 0.15, -0.8), (0, 0.6, -1.7), (0, 1.35, -2.45), (0, 2.1, -2.8)]
    add(tail, "body", organic([limb(spine, [0.3, 0.46, 0.55, 0.4, 0.08])], 0.055, 0.18))
    path = spline(spine, 8)
    for i in range(3, len(path), 2):
        p, q = path[i], path[i - 3]
        for k in range(5):
            a = k / 5 * 2 * pi + i
            offset = V(cos(a), sin(a), 0) * (0.46 - abs(i / len(path) - 0.45) * 0.45)
            tuft(tail, "white" if i > len(path) * 0.68 else "body", tuple(q + offset * 0.7), tuple(p + offset * 1.25 + V(0, 0.05, -0.35)), 0.26, tuple(offset))


# ---------------------------------------------------------------- mantis

def mantis():
    body = "mantis_body"
    for i in range(6):
        size = 0.86 - i * 0.105
        add(body, "dark" if i % 2 else "body", ellipsoid((0, 2.1 + i * 0.12, -0.7 - i * 0.6), (size, size * 0.7, 0.55), 3, (0.2, 0, 0)))
        add(body, "gold", sweep([(sin(a) * size * 0.98, 2.1 + i * 0.12 + cos(a) * size * 0.69, -0.7 - i * 0.6 + 0.12)
                                 for a in (radians(-75 + k * 25) for k in range(7))], [0.02, 0.045, 0.02], 6, 4))
    add(body, "gold", sweep([(0, 2.75, -3.9), (0, 2.95, -4.5), (0, 3.25, -4.95)], [0.2, 0.11, 0.003], 8, 8))
    add(body, "body", organic([limb([(0, 2.2, -0.55), (0, 3.0, -0.12), (0, 3.9, 0.25), (0, 4.35, 0.45)], [0.62, 0.48, 0.42, 0.3])], 0.055, 0.2))
    add(body, "gold", blade([(0, 2.65, 0.42), (0, 3.4, 0.68), (0, 4.15, 0.66)], [0.05, 0.6, 0.02], 0.14))
    add(body, "hot", ellipsoid((0, 3.45, 0.78), (0.11, 0.3, 0.09), 2, (0.35, 0, 0)))
    for side, z, reach in ((1, 0.1, 1.5), (-1, 0.1, 1.5), (1, -1.3, -1.8), (-1, -1.3, -1.8)):
        hip = (side * 0.45, 2.35, z)
        knee = (side * 1.75, 3.0, z + reach * 0.35)
        foot = (side * 2.15, 0.15, z + reach)
        add(body, "body", sweep([hip, tuple((V(*hip) + V(*knee)) / 2 + V(0, 0.1, 0)), knee], [0.2, 0.15, 0.1], 8, 6))
        add(body, "dark", sweep([knee, tuple((V(*knee) + V(*foot)) / 2 + V(side * 0.12, 0, 0)), foot], [0.11, 0.08, 0.045], 8, 6))
        add(body, "gold", ellipsoid(knee, (0.15, 0.15, 0.15), 2))
        for k in range(5):
            p = V(*knee).lerp(V(*foot), 0.15 + k * 0.16)
            add(body, "white", sweep([tuple(p), tuple(p + V(side * 0.28, -0.12, 0))], [0.035, 0.002], 5, 3))

    head = "mantis_head"
    add(head, "body", organic([ellipsoid((0, 0.12, 0.05), (0.62, 0.45, 0.4)), limb([(0, 0.15, 0.1), (0, -0.35, 0.25), (0, -0.72, 0.3)], [0.42, 0.24, 0.1])], 0.038, 0.18, 4))
    add(head, "leaf", blade([(0, 0.35, 0.3), (0, 0.85, 0.28), (0, 1.3, 0.05)], [0.2, 0.34, 0.0], 0.1))
    add(head, "gold", sweep([(-0.45, 0.42, 0.35), (0, 0.2, 0.52), (0.45, 0.42, 0.35)], [0.03, 0.05, 0.03], 6, 8))
    for side in (-1, 1):
        add(head, "gold", ellipsoid((side * 0.78, 0.45, 0.12), (0.4, 0.55, 0.4), 3, (0, 0, side * 0.5)))
        add(head, "hot", ellipsoid((side * 0.92, 0.5, 0.45), (0.11, 0.17, 0.09), 2, (0, side * 0.6, side * 0.5)))
        add(head, "leaf", sweep([(side * 0.25, 0.6, 0.2), (side * 0.9, 1.9, 0.4), (side * 1.9, 2.4, -0.5), (side * 2.55, 2.1, -1.4)], [0.06, 0.045, 0.028, 0.004], 6, 10, rings=0.14))
        add(head, "white", sweep([(side * 0.2, -0.55, 0.3), (side * 0.34, -0.86, 0.42), (side * 0.1, -1.04, 0.5)], [0.09, 0.05, 0.003], 7, 8))

    for name, side in (("mantis_arm_left", -1), ("mantis_arm_right", 1)):
        add(name, "dark", sweep([(0, 0, 0), (side * 0.6, -0.45, 0.15), (side * 1.15, -1.05, 0.4)], [0.27, 0.22, 0.16], 10, 8))
        add(name, "gold", ellipsoid((0, 0, 0), (0.3, 0.3, 0.3), 2))
    for name, side in (("mantis_claw_left", -1), ("mantis_claw_right", 1)):
        add(name, "body", organic([limb([(0, 0, 0), (0, 0.9, 0.25), (0, 1.9, 0.48), (0, 2.2, 0.55)], [0.2, 0.34, 0.24, 0.14])], 0.04, 0.2, 4))
        add(name, "white", blade([(0, 2.15, 0.5), (0, 2.85, 1.0), (0, 3.05, 1.75), (0, 2.6, 2.3)], [0.42, 0.5, 0.34, 0.0], 0.13, (1, 0, 0)))
        add(name, "gold", sweep([(0, 2.1, 0.45), (0, 2.95, 0.98), (0, 3.22, 1.72), (0, 2.75, 2.3)], [0.13, 0.08, 0.05, 0.003], 7, 8))
        for i in range(7):
            y = 0.35 + i * 0.27
            add(name, "white", sweep([(-side * 0.18, y, 0.3 + i * 0.05), (-side * 0.46, y + 0.1, 0.55 + i * 0.05), (-side * 0.5, y + 0.22, 0.72 + i * 0.05)],
                                     [0.075, 0.035, 0.002], 6, 4))
        add(name, "gold", ellipsoid((0, 0, 0), (0.25, 0.25, 0.25), 2))

    # Sayap daun ke arah +x dengan tulang daun.
    wing = "mantis_wing"
    outline_top = [(0, 0.05, 0), (1.3, 0.75, 0), (2.9, 0.95, 0), (4.8, 0.3, 0)]
    mid = [(0, 0, 0), (1.5, 0.22, 0), (3.1, 0.3, 0), (4.8, 0.3, 0)]
    add(wing, "leaf", blade(mid, [0.1, 1.15, 1.35, 0.0], 0.045, (0, 0, 1)))
    add(wing, "gold", sweep([(x, y, 0.03) for x, y, _ in mid], [0.06, 0.045, 0.03, 0.004], 6, 8))
    add(wing, "gold", sweep(outline_top, [0.04, 0.03, 0.02, 0.003], 5, 8))
    for k in range(1, 7):
        x = k * 0.62
        for up in (-1, 1):
            add(wing, "white", sweep([(x, 0.05 + x * 0.075, 0.03), (x + 0.45, 0.14 + x * 0.06 + up * 0.28, 0.03),
                                      (x + 0.85, 0.2 + x * 0.04 + up * 0.46, 0.02)], [0.018, 0.012, 0.002], 4, 4))

    saw = "mantis_saw"
    teeth = 14
    outline = []
    for i in range(teeth):
        for turn, reach in ((0, 0.74), (0.22, 1.0), (0.45, 0.86), (0.82, 0.73)):
            a = (i + turn) * 2 * pi / teeth
            outline.append((cos(a) * 1.35 * reach, sin(a) * 1.35 * reach))
    flat = Matrix.Rotation(-pi / 2, 4, "X")
    add(saw, "gold", transform(slab(outline, -0.08, 0.16, 0.025), flat))
    for y in (-0.11, 0.11):
        add(saw, "body", sweep([(cos(a) * 0.68, y, sin(a) * 0.68) for a in (i / 24 * 2 * pi for i in range(25))], [0.09, 0.09], 6, 2))
    add(saw, "body", lathe([(0.3, -0.16), (0.5, -0.11), (0.5, 0.11), (0.3, 0.16)], 24))
    add(saw, "hot", lathe([(0.1, -0.21), (0.21, -0.17), (0.21, 0.17), (0.1, 0.21)], 20))


# ---------------------------------------------------------------- black dragon (Onyx)

def black_dragon():
    head = "onyx_head"
    skin = [ellipsoid((0, 0.08, -0.1), (0.66, 0.6, 0.84), 3),
            limb([(0, 0.14, 0.3), (0, 0.06, 1.05), (0, 0.0, 1.7), (0, 0.08, 2.05)], [0.46, 0.33, 0.27, 0.19]),
            limb([(0, -0.15, -0.2), (0, -0.1, -0.95)], [0.54, 0.5])]
    for side in (-1, 1):
        skin.append(limb([(side * 0.14, 0.42, 0.95), (side * 0.48, 0.52, 0.5), (side * 0.58, 0.36, -0.2)], [0.11, 0.21, 0.13]))
        skin.append(ellipsoid((side * 0.42, -0.12, 0.1), (0.33, 0.3, 0.55), 2))
        skin.append(ellipsoid((side * 0.17, 0.17, 1.9), (0.14, 0.13, 0.2), 2))
    add(head, "obsidian", organic(skin, 0.06, 0.15, 5))
    # Kilau emas: garis hidung, alis, dan sisik dahi.
    add(head, "ember", sweep([(0, 0.62, -0.1), (0, 0.48, 0.65), (0, 0.33, 1.35), (0, 0.3, 1.9)], [0.07, 0.085, 0.05, 0.012], 6, 6, rings=0.2))
    for k, (y, z, w) in enumerate(((0.72, 0.28, 0.26), (0.76, -0.04, 0.3), (0.72, -0.38, 0.24))):
        add(head, "ember", blade([(0, y - 0.06, z + 0.22), (0, y, z), (0, y - 0.02, z - 0.26)], [0.04, w, 0.01], 0.07, (0, 1, 0), 3))
    for side in (-1, 1):
        add(head, "ember", sweep([(side * 0.2, 0.47, 1.0), (side * 0.5, 0.63, 0.62), (side * 0.72, 0.62, 0.12)], [0.035, 0.085, 0.01], 6, 6))
        add(head, "hot", ellipsoid((side * 0.5, 0.33, 0.8), (0.1, 0.085, 0.17), 2, (0, side * 0.32, side * 0.3)))
        add(head, "obsidian", ellipsoid((side * 0.59, 0.33, 0.85), (0.026, 0.085, 0.035), 1))
        add(head, "obsidian", ellipsoid((side * 0.21, 0.25, 2.01), (0.05, 0.04, 0.08), 1))
        # Tanduk rusa pucat: batang tinggi dengan tiga cabang, seperti ranting tulang.
        add(head, "ivory", sweep([(side * 0.3, 0.55, 0.0), (side * 0.75, 1.15, -0.25), (side * 1.3, 1.6, -0.55),
                                  (side * 1.45, 2.35, -0.72), (side * 1.25, 3.05, -0.95)], [0.17, 0.13, 0.11, 0.075, 0.004], 7, 7, rings=0.05))
        add(head, "ivory", sweep([(side * 0.74, 1.13, -0.24), (side * 0.72, 1.62, 0.08), (side * 0.5, 2.0, 0.2)], [0.09, 0.055, 0.003], 6, 6))
        add(head, "ivory", sweep([(side * 1.28, 1.6, -0.54), (side * 1.85, 1.95, -0.5), (side * 2.1, 2.5, -0.55)], [0.085, 0.05, 0.003], 6, 6))
        add(head, "ivory", sweep([(side * 1.43, 2.33, -0.72), (side * 1.8, 2.75, -1.0), (side * 1.82, 3.15, -1.25)], [0.055, 0.035, 0.002], 6, 5))
        # Kumis panjang yang menjuntai ke belakang.
        add(head, "ember", sweep([(side * 0.24, 0.02, 1.95), (side * 0.9, 0.18, 1.9), (side * 1.55, -0.15, 1.15),
                                  (side * 1.85, -0.75, 0.2), (side * 2.4, -0.7, -0.8), (side * 2.6, -0.25, -1.6)],
                                 [0.05, 0.042, 0.032, 0.022, 0.012, 0.003], 4, 7))
        add(head, "obsidian", sweep([(side * 0.28, -0.16, 1.6), (side * 0.7, -0.5, 1.45), (side * 0.82, -1.1, 0.9)], [0.035, 0.022, 0.002], 4, 6))
        for k in range(4):
            z = 0.85 + k * 0.3
            add(head, "ivory", sweep([(side * (0.31 - k * 0.03), -0.17, z), (side * (0.31 - k * 0.03), -0.4 + (k % 2) * 0.09, z + 0.01)],
                                     [0.052, 0.003], 5, 3))
        add(head, "ivory", sweep([(side * 0.17, -0.15, 1.92), (side * 0.21, -0.45, 2.0), (side * 0.18, -0.68, 1.9)], [0.08, 0.048, 0.003], 6, 5))
    # Surai hitam lebat: berlapis di tengkuk, pipi, dan dahi, menyapu ke belakang.
    for ring, (z, radius, long, count) in enumerate(((0.05, 0.58, 1.25, 13), (-0.35, 0.62, 1.6, 15), (-0.75, 0.55, 1.85, 13))):
        for k in range(count):
            a = radians(-150 + k * 300 / (count - 1)) + random.uniform(-0.08, 0.08)
            x, y = sin(a), cos(a)
            base = V(x * radius * 0.82, y * radius * 0.8 + 0.06, z)
            tip = V(x * (radius + 0.55), y * (radius + 0.45) + 0.06, z - long * random.uniform(0.8, 1.15))
            mid = base.lerp(tip, 0.45) + V(x * 0.22, y * 0.22, 0)
            add(head, "fur", blade([tuple(base), tuple(mid), tuple(tip)], [0.34, 0.24, 0.0], 0.09, (x, y, 0), 3))

    jaw = "onyx_jaw"
    add(jaw, "obsidian", organic([limb([(0, -0.08, 0.0), (0, -0.13, 0.75), (0, -0.09, 1.45), (0, -0.01, 1.66)], [0.33, 0.21, 0.14, 0.085])], 0.055, 0.18))
    add(jaw, "ember", blade([(0, 0.02, 0.15), (0, 0.08, 0.9), (0, 0.05, 1.45), (0, 0.18, 1.7)], [0.36, 0.26, 0.13, 0.01], 0.06, (0, 1, 0), 4))
    for side in (-1, 1):
        for k in range(3):
            z = 0.65 + k * 0.34
            add(jaw, "ivory", sweep([(side * (0.23 - k * 0.028), -0.03, z), (side * (0.23 - k * 0.028), 0.17 + (k == 2) * 0.12, z + 0.02)],
                                    [0.048, 0.003], 5, 3))
    # Janggut.
    for k in range(9):
        x = (k - 4) * 0.075
        z = 0.35 + (k % 3) * 0.3
        add(jaw, "fur", blade([(x, -0.22, z), (x * 1.5, -0.62, z - 0.3), (x * 2.0, -0.82 - (k % 2) * 0.22, z - 0.85)], [0.2, 0.14, 0.0], 0.06, (1, 0, 0), 3))

    # Satu ruas badan berjari-jari 1: sisik hitam bertepi emas dan punggung berbulu.
    segment = "onyx_segment"
    add(segment, "obsidian", ellipsoid((0, 0, 0), (0.9, 0.88, 1.15), 2))
    for row in range(2):
        for k in range(9):
            a = radians(-160 + k * 40 + row * 20)
            x, y = sin(a), cos(a)
            if y > 0.72:
                continue
            z = 0.45 - row * 0.78
            swell = (1 - (z / 1.3) ** 2) ** 0.5
            add(segment, "ember" if (row + k) % 3 == 0 else "obsidian", blade(
                [(x * 0.9 * swell, y * 0.88 * swell, z + 0.36), (x * 1.04 * swell, y * 1.02 * swell, z - 0.04),
                 (x * 1.01 * swell, y * 0.99 * swell, z - 0.46)], [0.2, 0.5, 0.01], 0.07, (x, y, 0), 3))
    for k, (x, long, high) in enumerate(((0.0, 1.5, 1.75), (0.34, 1.25, 1.35), (-0.34, 1.25, 1.35), (0.14, 1.7, 1.45),
                                         (-0.18, 1.9, 1.3), (0.55, 1.0, 0.95), (-0.55, 1.0, 0.95))):
        z = 0.55 - (k % 3) * 0.4
        add(segment, "fur", blade([(x, 0.7, z), (x * 1.3, high, z - long * 0.45), (x * 1.6, high * 0.92, z - long)],
                                  [0.42, 0.3, 0.0], 0.1, (1, 0, 0), 3))

    # Kaki depan/belakang untuk sisi kanan (+x); sisi kiri dicerminkan di three.js.
    claw = "onyx_claw"
    add(claw, "obsidian", organic([limb([(0, 0, 0), (0.55, -0.25, 0.25), (0.95, -0.75, 0.05)], [0.34, 0.25, 0.17]),
                                   limb([(0.95, -0.75, 0.05), (1.25, -1.0, 0.55), (1.5, -1.25, 0.85)], [0.17, 0.12, 0.14])], 0.05, 0.14))
    for k, spread in enumerate((-0.42, -0.14, 0.14, 0.42)):
        knuckle = (1.55 + spread * 0.5, -1.4, 1.15 - abs(spread) * 0.3)
        tip = (1.62 + spread * 0.85, -1.85, 1.3 - abs(spread) * 0.45)
        add(claw, "obsidian", sweep([(1.5, -1.25, 0.85), knuckle], [0.09, 0.06], 5, 3))
        add(claw, "ivory", sweep([knuckle, ((knuckle[0] + tip[0]) / 2, -1.55, tip[2] + 0.14), tip], [0.06, 0.04, 0.002], 5, 4))
    add(claw, "ember", sweep([(0.15, 0.22, 0.1), (0.65, -0.08, 0.3), (0.98, -0.55, 0.14)], [0.05, 0.07, 0.01], 5, 5))
    for k in range(5):
        add(claw, "fur", blade([(0.9, -0.7 + (k - 2) * 0.05, 0.0), (1.05, -0.55 + (k - 2) * 0.22, -0.55),
                                (1.0 + k * 0.04, -0.6 + (k - 2) * 0.3, -1.15 - (k % 2) * 0.3)], [0.24, 0.17, 0.0], 0.07, (1, 0, 0), 3))

    # Ujung ekor: jumbai bulu panjang ke belakang.
    tail = "onyx_tail"
    for k in range(17):
        a = k * 2.39996
        out = 0.15 + (k % 4) * 0.12
        long = 1.7 + (k % 5) * 0.42
        add(tail, "fur", blade([(cos(a) * 0.12, sin(a) * 0.12, 0.2), (cos(a) * (out + 0.25), sin(a) * (out + 0.25), -long * 0.45),
                                (cos(a) * out, sin(a) * out + (k % 3) * 0.14, -long)], [0.34, 0.3, 0.0], 0.09, (cos(a), sin(a), 0), 4))


# ---------------------------------------------------------------- debris

def debris():
    """One jagged rock, reused for every chunk thrown up by an impact."""
    vertices, faces = ellipsoid((0, 0, 0), (1, 0.75, 0.9), 2)
    rough = [v * (1 + noise.noise(v * 2.3) * 0.55 + random.uniform(-0.12, 0.12)) for v in vertices]
    add("debris_rock", "stone", (rough, faces))


# ---------------------------------------------------------------- shading and export

ORGANIC = {"body", "dark", "white", "stone", "red", "leaf", "obsidian", "fur", "ember", "ivory"}
SAMPLES = 18
DETAIL = 0.66


def hemisphere(normal):
    """Fixed, evenly spread directions on the side of ``normal``."""
    out = []
    for i in range(SAMPLES * 2):
        y = 1 - (i + 0.5) / SAMPLES
        r = (1 - y * y) ** 0.5
        a = i * 2.39996
        d = V(cos(a) * r, y, sin(a) * r)
        if d.dot(normal) > 0.15:
            out.append(d)
    return out


def shade(mesh, tree, role):
    """Bake creases into vertex brightness so the forms read without textures."""
    colors = []
    normals = [v.normal for v in mesh.vertices]
    for vertex, normal in zip(mesh.vertices, normals):
        p = Vector((vertex.co.x, vertex.co.z, -vertex.co.y))
        n = Vector((normal.x, normal.z, -normal.y))
        rays = hemisphere(n)
        blocked = sum(1 for d in rays if tree.ray_cast(p + n * 0.025, d, 0.9)[0] is not None)
        light = 1 - 0.62 * blocked / max(1, len(rays))
        if role in ORGANIC:
            light *= 1 + noise.noise(p * 3.1) * 0.14 + noise.noise(p * 9.0) * 0.07
        light = max(0.3, min(1.0, light))
        colors += [light, light, light, 1]
    return colors


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for maker in (knight, dragon, bull, phoenix, wolf, mantis, black_dragon, debris):
        maker()
    total = 0
    for group, roles in PARTS.items():
        everything = merged([mesh for meshes in roles.values() for mesh in meshes])
        tree = BVHTree.FromPolygons(everything[0], everything[1])
        for role, meshes in roles.items():
            vertices, faces = merged(meshes)
            # Rincian halus tidak terlihat pada jarak kamera duel; pangkas supaya unduhan kecil.
            if len(faces) > 400:
                vertices, faces = evaluated(vertices, faces, [("DECIMATE", {"ratio": DETAIL})])
            mesh = bpy.data.meshes.new(f"{group}__{role}")
            mesh.from_pydata([(v.x, -v.z, v.y) for v in vertices], [], faces)
            mesh.update()
            bm = bmesh.new()
            bm.from_mesh(mesh)
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            bmesh.ops.triangulate(bm, faces=bm.faces)
            bm.to_mesh(mesh)
            bm.free()
            for polygon in mesh.polygons:
                polygon.use_smooth = True
            mesh.set_sharp_from_angle(angle=radians(48))
            total += len(mesh.polygons)
            if role not in ("hot", "glow"):
                attribute = mesh.color_attributes.new("Color", "BYTE_COLOR", "POINT")
                attribute.data.foreach_set("color_srgb", shade(mesh, tree, role))
                mesh.color_attributes.active_color = attribute
            obj = bpy.data.objects.new(f"{group}__{role}", mesh)
            bpy.context.collection.objects.link(obj)
        print(f"{group}: {sum(len(f) for m in roles.values() for _, f in m)} faces")
    print("triangles", total)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "blender" / "spirits.blend"), compress=True)
    bpy.ops.export_scene.gltf(filepath=str(ROOT / "public" / "models" / "spirits.glb"), export_format="GLB",
                              export_materials="NONE", export_texcoords=False, export_vertex_color="ACTIVE")


if __name__ == "__main__":
    build()
