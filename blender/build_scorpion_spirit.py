"""Ratu Kalajengking, roh jurus Sengat Racun. Jalankan blender -b --python blender/build_scorpion_spirit.py.
Sumbu desain mengikuti Three.js (Y naik, Z maju), lantai di y = 0. Ruas ekor lurus ke belakang di
pose dasar; src/scorpion.js yang melengkungkannya ke atas dan ke depan."""
from pathlib import Path
from math import cos, sin, pi
import sys
import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_assets import material, glow, reset, ROOT
from build_spirits import V, ellipsoid, sweep, blade
from build_tiger import joint, add, rod, assemble, bones
from build_mammoth import compact, studio
from build_mammoth_spirit import hinge

SIDES = [(-1, "left"), (1, "right")]
DISC = ('steel', 'silver', 'green', 'yellow')
TAIL = 7
LINK = .85


def body():
    joint("scorpion")
    bone = joint("body", "scorpion", (0, 1.3, 0))
    # Punggung berlapis: enam pelat bertumpuk dari kepala ke pangkal ekor.
    for i in range(6):
        z = 1.25 - i * .6
        w = [.86, 1.08, 1.16, 1.08, .9, .66][i]
        add(bone, 'green', ellipsoid((0, .1 - i * .015, z), (w, .5 - abs(i - 2) * .04, .5), 2, (-.16, 0, 0)))
        add(bone, 'yellow', sweep([(-w * .82, .32, z - .3), (0, .62 - abs(i - 2) * .04, z - .3), (w * .82, .32, z - .3)],
                                  [.02, .06, .02], 6, 4))
        for s, _ in SIDES:
            add(bone, 'orange', ellipsoid((s * w * .62, .38, z), (.2, .07, .17), 1, (0, 0, -s * .5)))
    add(bone, 'black', ellipsoid((0, -.18, -.2), (.88, .4, 2.0), 2))
    # Kepala bermoncong dengan mata menyala, senada dengan gear.
    add(bone, 'green', ellipsoid((0, .14, 1.95), (.62, .4, .72), 3))
    add(bone, 'pine', blade([(0, .5, 1.5), (0, .5, 2.1), (0, .2, 2.72)], [.3, .26, .03], .12, (0, 1, 0), 3))
    for s, _ in SIDES:
        add(bone, 'black', ellipsoid((s * .36, .3, 2.36), (.2, .12, .2), 2, (0, s * .4, s * .3)))
        add(bone, 'amber', ellipsoid((s * .39, .32, 2.44), (.12, .06, .14), 2, (0, s * .4, s * .3)))
        add(bone, 'yellow', sweep([(s * .5, .4, 1.8), (s * .72, .72, 1.5), (s * .8, 1.05, 1.0)], [.12, .1, .01], 8, 3))
        add(bone, 'silver', sweep([(s * .2, -.1, 2.5), (s * .27, -.24, 2.8), (s * .08, -.3, 2.96)], [.1, .07, .01], 7, 3))


def claws():
    for s, side in SIDES:
        arm = joint("arm_" + side, "body", (s * .72, 0, 1.45))
        elbow = V(s * .95, .1, .62)
        hinge(arm, (0, 0, 0), .26, DISC)
        rod(arm, 'black', (0, 0, 0), elbow, .19, .16, 10)
        rod(arm, 'silver', elbow * .22, elbow * .8, .25, .21, 9)
        fore = joint("fore_" + side, arm, elbow)
        add(fore, 'steel', ellipsoid((0, 0, 0), (.25, .27, .25), 2))
        wrist = V(-s * .1, .02, .7)
        rod(fore, 'silver', wrist * .2, wrist, .19, .25, 9)
        # Telapak penjepit dan jari luar yang diam.
        add(fore, 'green', ellipsoid((-s * .08, .04, 1.2), (.46, .33, .66), 2))
        add(fore, 'orange', ellipsoid((s * .05, .3, 1.2), (.2, .09, .38), 1))
        add(fore, 'black', sweep([(s * .2, .02, 1.5), (s * .44, .02, 2.1), (s * .3, 0, 2.75), (-s * .06, -.03, 3.1)],
                                 [.24, .2, .13, .01], 8, 4, flat=1.3))
        add(fore, 'yellow', sweep([(s * .2, .2, 1.62), (s * .42, .19, 2.1), (s * .3, .13, 2.62)], [.05, .06, .01], 6, 3))
        jaw = joint("jaw_" + side, fore, (-s * .3, .02, 1.55))
        hinge(jaw, (0, 0, 0), .17, DISC)
        add(jaw, 'black', sweep([(0, 0, 0), (-s * .2, 0, .55), (-s * .08, -.02, 1.1), (s * .2, -.05, 1.48)],
                                [.19, .17, .11, .01], 8, 4, flat=1.3))
        for z in (.45, .75, 1.02):
            add(jaw, 'silver', ellipsoid((-s * .03, 0, z), (.09, .06, .06), 1))


def legs():
    for s, side in SIDES:
        for i in range(4):
            spread = (.62, .2, -.24, -.7)[i]
            hip = V(s * .82, 1.2, .85 - i * .55)
            bone = joint(f"leg_{side}_{i}", "scorpion", hip)
            knee = V(s * 1.0, .72, spread * .6)
            ankle = V(s * 1.72, -.35, spread * 1.3)
            tip = V(s * 1.98, -1.19, spread * 1.6)
            add(bone, 'steel', ellipsoid((0, 0, 0), (.21, .21, .21), 2))
            rod(bone, 'black', (0, 0, 0), knee, .13, .1, 8)
            rod(bone, 'green', knee * .2, knee * .85, .19, .15, 8)
            add(bone, 'yellow', ellipsoid(knee, (.16, .16, .16), 2))
            rod(bone, 'silver', knee, ankle, .13, .1, 8)
            add(bone, 'steel', ellipsoid(ankle, (.12, .12, .12), 1))
            add(bone, 'black', sweep([ankle, tip], [.1, .01], 7, 1))


def tail():
    parent, at = "body", V(0, .12, -2.1)
    for i in range(TAIL):
        parent = joint("tail_" + str(i), parent, at)
        r = .42 - .03 * i
        end = V(0, 0, -LINK)
        add(parent, 'black', ellipsoid((0, 0, 0), (r * .8,) * 3, 2))
        rod(parent, 'black', (0, 0, 0), end, r * .55, r * .5, 8)
        add(parent, 'green', ellipsoid((0, 0, -LINK * .52), (r, r * .92, LINK * .42), 2))
        add(parent, 'yellow', sweep([(0, -r * .7, -LINK * .3), (0, -r * 1.3, -LINK * .62), (0, -r * 1.5, -LINK * .95)],
                                    [.09, .07, .008], 7, 3))
        for s, _ in SIDES:
            add(parent, 'orange', ellipsoid((s * r * .82, .02, -LINK * .52), (.08, .13, .22), 1))
        at = end
    # Kantong bisa yang menyala dan sengat melengkung.
    sting = joint("sting", parent, at)
    add(sting, 'pine', ellipsoid((0, 0, -.28), (.36, .36, .42), 2))
    for s, _ in SIDES:
        add(sting, 'venom', ellipsoid((s * .25, 0, -.3), (.16, .2, .26), 2))
    add(sting, 'black', sweep([(0, .02, -.55), (0, -.04, -.95), (0, .2, -1.4)], [.19, .14, .006], 9, 5))
    add(sting, 'venom', ellipsoid((0, .19, -1.36), (.05, .05, .07), 1))


def scorpion_materials():
    materials = {key: material(key, color, metal, roughness, .18) for key, color, metal, roughness in [
        ("green", "#1f6a33", .4, .3), ("pine", "#103a20", .4, .36), ("silver", "#bcc5d0", .75, .3),
        ("steel", "#76808d", .7, .34), ("black", "#15181e", .35, .4), ("yellow", "#ffc800", .1, .32),
        ("orange", "#f0691c", .15, .34)]}
    materials['amber'] = glow("amber", "#ffb21c", 2.6)
    materials['venom'] = glow("venom", "#b9ff2e", 2.2)
    return materials


if __name__ == "__main__":
    reset()
    bpy.context.preferences.filepaths.save_version = 0
    body()
    claws()
    legs()
    tail()
    assemble(scorpion_materials())
    target = ROOT / "public" / "models" / "scorpion-spirit.glb"
    bpy.ops.export_scene.gltf(filepath=str(target), export_format='GLB', export_texcoords=False)
    compact(target)
    for i in range(TAIL):
        bones["tail_" + str(i)].rotation_euler.x = .5
    studio()
    scene = bpy.context.scene
    eye = scene.camera
    eye.location = (-9.5, -12, 7)
    eye.rotation_euler = (eye.location - Vector((0, -.6, 1.7))).to_track_quat("Z", "Y").to_euler()
    eye.data.lens = 60
    scene.render.resolution_x, scene.render.resolution_y = 1120, 900
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "blender" / "scorpion-spirit.blend"), compress=True)
    if "--preview" in sys.argv:
        scene.render.filepath = sys.argv[sys.argv.index("--preview") + 1]
        bpy.ops.render.render(write_still=True)
