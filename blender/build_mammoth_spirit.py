"""Mammoth Purba, roh jurus Gading Gempa. Jalankan blender -b --python blender/build_mammoth_spirit.py.
Sumbu desain mengikuti Three.js (Y naik, Z maju), lantai di y = 0, dan setiap sendi punya pivot
lokal. Badan berputar pada pinggul belakang supaya bisa berdiri dengan dua kaki."""
from pathlib import Path
from math import cos, sin, pi
import sys
import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_assets import material, glow, reset, ROOT
from build_spirits import V, ellipsoid, sweep, blade, slab
from build_tiger import joint, add, rod, assemble, bones
from build_mammoth import compact, studio

SIDES = [(-1, "left"), (1, "right")]
# Pinggul belakang, poros badan saat mammoth berdiri.
HIND = (0, 2.5, -1.7)


def hinge(bone, pos, radius, paints=('gunmetal', 'silver', 'copper', 'gold')):
    """Cakram engsel pada sumbu X."""
    x, y, z = pos
    for half, r, paint in zip((.9, .96, 1.0, 1.05), (1, .8, .56, .28), paints):
        rod(bone, paint, (x - radius * half, y, z), (x + radius * half, y, z), radius * r, sides=12)


def body():
    joint("mammoth")
    bone = joint("body", "mammoth", HIND)
    # z, setengah lebar, setengah tinggi, tinggi pusat (relatif terhadap pinggul belakang)
    sections = [(-.85, .35, .42, .42), (-.5, .93, .92, .36), (.25, 1.18, 1.12, .42), (1.2, 1.2, 1.16, .56),
                (2.1, 1.36, 1.42, .84), (2.9, 1.42, 1.52, .96), (3.5, 1.1, 1.16, .88), (3.9, .5, .6, .8)]

    def point(z, w, h, lift, a):
        return V(sin(a) * w, cos(a) * h + lift, z)

    rings = 18
    verts = [point(*section, i * 2 * pi / rings) for section in sections for i in range(rings)]
    faces = [(k + i, k + (i + 1) % rings, k + rings + (i + 1) % rings, k + rings + i)
             for k in range(0, len(verts) - rings, rings) for i in range(rings)]
    faces += [tuple(range(rings)), tuple(range(len(verts) - rings, len(verts)))]
    add(bone, 'gunmetal', (verts, faces))
    # Pelat tembaga melengkung di punggung, tiap ruas diberi tepi perak.
    for i, (z, w, h, lift) in enumerate(sections[1:-1]):
        for offset, paint, thick, grow in [(0, 'copper', .15, .045), (.3, 'silver', .05, .07)]:
            path = [point(z + offset, w + grow, h + grow, lift, -2.05 + j * 4.1 / 10) for j in range(11)]
            add(bone, paint, sweep(path, [thick * .35, thick, thick, thick, thick * .35], 6, 1, flat=.6))
        add(bone, 'blue' if i % 2 else 'silver', ellipsoid((0, h + lift + .09, z + .12), (.24, .13, .3), 2))
        add(bone, 'gold', ellipsoid((0, h + lift + .2, z + .12), (.1, .08, .13), 1))
    # Pelat dada dan perut menutup rangka hitam di bagian bawah.
    add(bone, 'silver', ellipsoid((0, .12, 3.3), (.86, .6, .56), 2))
    add(bone, 'blue', ellipsoid((0, .1, 3.78), (.46, .36, .14), 2))
    add(bone, 'gold', ellipsoid((0, .1, 3.9), (.15, .15, .08), 2))
    for z, w, h, lift in sections[2:6]:
        add(bone, 'bronze', ellipsoid((0, lift - h + .02, z), (w * .55, .13, .34), 2))
    for s, _ in SIDES:
        # Panel samping biru bergaris es.
        add(bone, 'blue', ellipsoid((s * 1.2, .72, 1.95), (.3, .62, .95), 2))
        add(bone, 'ice', sweep([(s * 1.5, .66, 1.2), (s * 1.55, .86, 1.95), (s * 1.45, 1.04, 2.7)], [.045, .06, .02], 6, 3))
        # Surai mekanis menggantung di sisi perut.
        for i in range(8):
            z = -.3 + i * .5
            top = V(s * (1.05 + .25 * min(1, i / 5)), .02 + .03 * i, z)
            tip = top + V(s * .16, -.78 - .12 * (i % 2), -.3)
            add(bone, 'copper' if i % 2 else 'bronze', blade([top, top.lerp(tip, .55) + V(s * .12, 0, 0), tip],
                                                            [.46, .34, .02], .16, (s, 0, 0), 3))
    # Ekor pendek berujung sikat baja.
    add(bone, 'gunmetal', sweep([(0, .75, -.78), (0, .35, -1.3), (0, -.35, -1.38)], [.17, .12, .08], 8, 3))
    for x in (-.12, 0, .12):
        add(bone, 'copper', blade([(x * .4, -.3, -1.37), (x, -.7, -1.45), (x * 1.6, -1.05, -1.36)], [.16, .2, .02], .08, (0, 0, 1), 3))


def head():
    bone = joint("head", "body", (0, 1.25, 3.7))
    add(bone, 'copper', ellipsoid((0, .34, .02), (.98, 1.12, .9), 3))
    add(bone, 'gunmetal', ellipsoid((0, -.22, .35), (.78, .66, .78), 2))
    # Dahi perak berlian biru, senada dengan gear.
    add(bone, 'silver', ellipsoid((0, .56, .66), (.56, .82, .34), 3))
    add(bone, 'blue', ellipsoid((0, .66, .93), (.3, .52, .12), 2))
    add(bone, 'gold', slab([(0, 1.0), (.17, .72), (0, .44), (-.17, .72)], 1.0, .09, .025))
    add(bone, 'ice', slab([(0, .87), (.085, .72), (0, .57), (-.085, .72)], 1.07, .05, .012))
    for i in range(3):
        add(bone, 'silver', ellipsoid((0, 1.42 - i * .03, .2 - i * .36), (.3 - i * .04, .14, .2), 2))
    for s, side in SIDES:
        add(bone, 'black', ellipsoid((s * .66, .16, .76), (.25, .15, .17), 2))
        add(bone, 'ember', ellipsoid((s * .7, .15, .89), (.13, .07, .07), 2))
        add(bone, 'silver', sweep([(s * .24, .28, 1.02), (s * .7, .45, .86), (s * 1.04, .44, .36)], [.07, .13, .04], 8, 4))
        add(bone, 'copper', ellipsoid((s * .72, -.3, .42), (.3, .42, .45), 2))
        hinge(bone, (s * .93, .28, -.18), .22)
        ear = joint("ear_" + side, bone, (s * .95, .5, -.34))
        outline = [(0, .55), (.8, .86), (1.22, .12), (.9, -.85), (.22, -.66)]
        add(ear, 'gunmetal', slab([(s * x, y) for x, y in outline], -.08, .14, .05))
        add(ear, 'blue', slab([(s * (.12 + x * .76), y * .72) for x, y in outline], .05, .07, .02))
        add(ear, 'gold', sweep([(s * x, y, .05) for x, y in outline], [.045] * 5, 6, 3))
        for y in (-.3, .05, .4):
            add(ear, 'copper', sweep([(s * .2, y * .4, .14), (s * .95, y, .12)], [.05, .02], 6, 1))
        # Gading gading besar melengkung ke depan lalu naik.
        path = [(s * .5, -.3, .72), (s * 1.08, -1.2, 1.45), (s * 1.24, -1.36, 2.25), (s * .92, -.82, 2.82), (s * .56, -.12, 2.92)]
        add(bone, 'ivory', sweep(path, [.29, .25, .2, .12, .015], 10, 5))
        glowline = [(x, y + r, z) for (x, y, z), r in zip(path[1:4], [.24, .19, .11])]
        add(bone, 'ice', sweep(glowline, [.035, .045, .015], 5, 4))
        a, b = V(*path[0]), V(*path[1])
        for t, r, paint in [(.18, .34, 'gunmetal'), (.42, .32, 'bronze'), (.55, .31, 'gold')]:
            rod(bone, paint, a.lerp(b, t), a.lerp(b, t + .1), r, r * .96, 12)


def trunk():
    steps = [(0, -.55, .34), (0, -.6, .16), (0, -.58, .03), (0, -.5, .12), (0, -.27, .34)]
    parent, at = "head", V(0, -.32, .95)
    for i, step in enumerate(steps):
        parent = joint("trunk_" + str(i), parent, at)
        end = V(*step)
        r = .43 - .056 * i
        add(parent, 'black', sweep([(0, 0, 0), end], [r * .82, r * .72], 10, 1))
        add(parent, 'black', ellipsoid((0, 0, 0), (r * .84,) * 3, 2))
        rod(parent, 'silver' if i % 2 else 'copper', end * .08, end * .7, r, r * .9, 12)
        rod(parent, 'gunmetal', end * .72, end * .86, r * .93, r * .9, 12)
        at = end
    add(parent, 'gold', sweep([at * .92, at * 1.12], [.17, .19], 10, 1))
    for s in (-1, 1):
        add(parent, 'black', ellipsoid(at * 1.14 + V(s * .07, 0, 0), (.06, .06, .06), 1))


def legs():
    for s, side in SIDES:
        for front, suffix in [(True, "front"), (False, "back")]:
            key = suffix + "_" + side
            if front:
                upper = joint("leg_" + key, "body", (s * 1.12, 0, 2.9))
            else:
                upper = joint("leg_" + key, "mammoth", (s * 1.06, HIND[1], HIND[2]))
            knee = V(0, -1.15, .12 if front else -.2)
            ankle = V(0, -1.0, -.12 if front else .2)
            shin = joint("shin_" + key, upper, knee)
            foot = joint("foot_" + key, shin, ankle)
            hinge(upper, (s * .12, 0, 0), .46)
            add(upper, 'copper', ellipsoid((s * .14, -.34, knee.z * .3), (.5, .72, .62), 2))
            add(upper, 'blue', ellipsoid((s * .48, -.36, knee.z * .3), (.2, .5, .34), 2))
            rod(upper, 'gunmetal', (0, -.3, knee.z * .26), knee, .42, .34, 12)
            hinge(shin, (0, 0, 0), .34)
            rod(shin, 'gunmetal', (0, 0, 0), ankle, .34, .36, 12)
            rod(shin, 'silver', ankle * .3, ankle * .82, .42, .46, 12)
            rod(shin, 'bronze', ankle * .3, ankle * .4, .45, .45, 12)
            rod(shin, 'copper', (s * .42, -.05, 0), ankle * .7 + V(s * .42, 0, 0), .08, .07, 8)
            # Telapak: alasnya tepat 0,35 di bawah pergelangan, yaitu di lantai saat berdiri.
            rod(foot, 'silver', (0, .06, 0), (0, -.2, 0), .47, .54, 14)
            rod(foot, 'black', (0, -.2, 0), (0, -.345, 0), .56, .54, 14)
            rod(foot, 'gold', (0, .06, 0), (0, .15, 0), .42, .4, 14)
            for x in (-.3, 0, .3):
                add(foot, 'ivory', ellipsoid((x, -.19, .5 - abs(x) * .25), (.13, .14, .13), 1))


def mammoth_materials():
    materials = {key: material(key, color, metal, roughness, .18) for key, color, metal, roughness in [
        ("copper", "#c2611f", .65, .31), ("bronze", "#7d4020", .7, .36), ("silver", "#aeb8c6", .78, .3),
        ("blue", "#1f4fae", .55, .28), ("gunmetal", "#2b3040", .68, .36), ("black", "#111118", .2, .48),
        ("gold", "#e2a634", .75, .28), ("ivory", "#efe6cf", .15, .34)]}
    materials['ember'] = glow("ember", "#ff4a32", 2.6)
    materials['ice'] = glow("ice", "#8fe0ff", 2.2)
    return materials


if __name__ == "__main__":
    reset()
    bpy.context.preferences.filepaths.save_version = 0
    body()
    head()
    trunk()
    legs()
    assemble(mammoth_materials())
    target = ROOT / "public" / "models" / "mammoth-spirit.glb"
    bpy.ops.export_scene.gltf(filepath=str(target), export_format='GLB', export_texcoords=False)
    compact(target)
    # Adegan berkas .blend menampilkan pose berdiri dengan dua kaki.
    bones["body"].rotation_euler.x = -.4
    for side in ("left", "right"):
        bones["leg_front_" + side].rotation_euler.x = -.3
        bones["shin_front_" + side].rotation_euler.x = 1.1
    for i in range(5):
        bones["trunk_" + str(i)].rotation_euler.x = -.3
    studio()
    scene = bpy.context.scene
    eye = scene.camera
    eye.location = (-10.5, -12.5, 6.4)
    eye.rotation_euler = (eye.location - Vector((0, -.8, 2.9))).to_track_quat("Z", "Y").to_euler()
    eye.data.lens = 60
    scene.render.resolution_x, scene.render.resolution_y = 1120, 960
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "blender" / "mammoth-spirit.blend"), compress=True)
    if "--preview" in sys.argv:
        scene.render.filepath = sys.argv[sys.argv.index("--preview") + 1]
        bpy.ops.render.render(write_still=True)
