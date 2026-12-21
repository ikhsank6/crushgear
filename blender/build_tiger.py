"""Harimau mekanis White Tiger. Jalankan blender -b --python blender/build_tiger.py.
Sumbu desain mengikuti Three.js (Y naik, Z maju). Setiap sendi punya pivot lokal."""
from pathlib import Path
from math import cos, sin, pi
import sys
import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_assets import material, glow, reset, ROOT
from build_spirits import V, ellipsoid, sweep, blade, organic, merged, spline, slab
from build_mammoth import studio

parts = {}
bones = {}


def joint(name, parent=None, at=(0,0,0)):
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    obj.parent = bones.get(parent)
    x,y,z = at
    obj.location = (x,-z,y)
    obj.empty_display_size = .12
    bones[name] = obj
    parts[name] = {}
    return name


def add(bone, surface, shape):
    parts[bone].setdefault(surface,[]).append(shape)


def rod(bone, surface, a, b, radius, end=None, sides=10):
    add(bone,surface,sweep([a,b],[radius, radius if end is None else end],sides,1))


def pivot(bone, pos, radius):
    x,y,z = pos
    for start,end,r,surface in [(-.89,.89,1,'carbon'),(-.93,.93,.82,'steel'),
                (-1,1,.66,'copper'),(-1.045,1.045,.54,'black'),(-1.068,1.068,.31,'brass'),
                (-1.08,1.08,.17,'carbon')]:
        rod(bone,surface,(x+radius*start,y,z),(x+radius*end,y,z),radius*r,sides=6 if surface=='brass' else 16)


def torso():
    root = joint("tiger")
    # Rusuk pelindung mengikuti penampang melintang badan.
    sections = [(-2.35,.14,.23,.02),(-2.13,.596,.69,.05),(-1.65,.855,.941,.075),
                (-1.17,.78,.904,.059),(-.56,.73,.817,.02),(.04,.81,.91,.04),
                (.71,.928,1.083,.077),(1.18,1.013,1.197,.132),(1.65,.81,1.02,.161),(1.97,.29,.57,.245)]
    def point(z,w,h,lift,a):
        return V(sin(a)*w,cos(a)*h+lift,z)
    rings = 28
    verts = [point(*section,i*2*pi/rings) for section in sections for i in range(rings)]
    faces = [(k+i,k+(i+1)%rings,k+rings+(i+1)%rings,k+rings+i)
             for k in range(0,len(verts)-rings,rings) for i in range(rings)]
    faces += [tuple(range(rings)),tuple(range(len(verts)-rings,len(verts)))]
    add(root,'carbon',(verts,faces))
    for i,(z,w,h,lift) in enumerate(sections[1:-1]):
        for s in (-1,1):
            for offset,paint,thick in [(0,'pearl',.107),(.115,'copper',.049)]:
                path = []
                for j in range(9):
                    t = j/8
                    a = s*(.042+t*2.36)
                    path.append(point(z+offset+.22*sin(t*pi)-.11*t,w+.042,h+.04,lift,a))
                add(root,paint,sweep(path,[thick*.76,thick,thick*1.14,thick,thick*.21],9,2))
        add(root,'steel',ellipsoid((0,h+lift+.035,z),(.161,.077,.182),2))
        add(root,'brass',ellipsoid((0,h+lift+.083,z),(.079,.069,.105),2))
    for s in (-1,1):
        for y in [-.49,-.67]:
            add(root,'steel',sweep([(s*.64,y,-1.64),(s*.53,y,-.53),(s*.756,y-.136,.954)],
                                   [.062,.08,.089],8,5))
        add(root,'pearl',blade([(s*.65,-.3,1.77),(s*.54,-.63,1.87),(s*.26,-1.12,1.292)],
                                [.37,.53,.025],.226,(s,0,1)))
    # Leher beruas menyangga kepala dan dua piston samping.
    a,b=V(0,.44,1.36),V(0,1.324,2.08)
    rod(root,'black',a,b,.711,.624,24)
    for i in range(8):
        t=i/8
        r=.79-.125*t+.046*cos(t*pi*2)
        rod(root,['steel','copper','carbon','pearl'][i%4],a.lerp(b,t),a.lerp(b,t+.096),r,r-.029,24)
    for s in [-1,1]:
        rod(root,'brass',(s*.47,-.634,1.95),(s*.68,.64,2.048),.09)
        rod(root,'steel',(s*.47,-.634,1.95),(s*.57,.045,1.986),.133,.114)
    add(root,'pearl',slab([(-.502,.07),(-.435,-.53),(0,-.98),(.435,-.53),(.502,.07),(0,-.116)],1.854,.133))
    add(root,'copper',slab([(-.235,-.261),(0,-.75),(.235,-.261),(0,-.348)],1.986,.05,.018))


def face():
    head = joint("head","tiger",(0,1.39,2.014))
    shapes=[ellipsoid((0,.062,-.043),(.941,.902,.977)),ellipsoid((0,-.058,.622),(.586,.516,.63)),
            ellipsoid((0,-.138,1.017),(.38,.352,.449))]
    for s in (-1,1):
        shapes.extend([ellipsoid((s*.591,-.135,.371),(.488,.521,.563)),
                       ellipsoid((s*.471,.406,.564),(.579,.241,.459),3,(0,0,s*.36))])
    skin = organic(shapes,.048,.36,5)
    add(head,'pearl',skin)
    tree = BVHTree.FromPolygons(*skin)
    # Loreng mengikuti kulit wajah, termasuk tonjolan alis dan tulang pipi.
    def stripe(path, widths, paint="black"):
        points = spline(path,6)
        strip=[]
        for i,p in enumerate(points):
            normal = p.normalized()
            tangent = points[min(len(points)-1,i+1)]-points[max(0,i-1)]
            across=normal.cross(tangent).normalized()
            section=min(i//6,len(widths)-2)
            t=i/6-section
            width=widths[section]*(1-t)+widths[section+1]*t
            for sign in [-1,-.5,0,.5,1]:
                direction=(p+across*sign*width).normalized()
                hit,n,_,_=tree.ray_cast(direction*3,-direction)
                strip.append(hit+n*(.021+.011*(1-abs(sign))))
        add(head,paint,(strip,[(j,j+1,j+6,j+5) for j in range(len(strip)-5) if j%5!=4]))
    for s in [-1,1]:
        stripe([(0,.907,-.45),(s*.24,.907,.035),(s*.32,.741,.45),(s*.093,.572,.84)],
               [.019,.095,.061,.004])
        stripe([(s*.225,.88,-.46),(s*.57,.752,.121),(s*.72,.606,.43),(s*.525,.488,.794)],
               [.036,.139,.059,.015])
        stripe([(s*.079,.673,.574),(s*.286,.569,.856),(s*.75,.564,.696),(s*.994,.41,.15)],
               [.01,.045,.086,.025])
        for j in range(3):
            x=.989-.041*j
            y=.321-.249*j
            stripe([(s*x,y+.177,-.349),(s*x,y,.22),(s*.94,y-.19,.396),(s*.704,y-.154,.82)],
                   [.033,.112,.068,.008])
        stripe([(s*.225,.317,1.003),(s*.461,.422,.938),(s*.774,.46,.685),(s*.994,.244,.436)],
               [.019,.096,.106,.012])
        # Mata dalam soket hitam, pupil sempit, dan garis cahaya di bawah alis.
        turn = (0,s*.531,s*.32)
        for name,loc,size in [('black',(.492,.208,.91),(.357,.178,.144)),
                              ('brass',(.487,.21,.961),(.268,.123,.121)),
                              ('amber',(.465,.198,1.005),(.135,.113,.105)),
                              ('black',(.487,.203,1.103),(.026,.094,.022))]:
            add(head,name,ellipsoid((loc[0]*s,*loc[1:]),size,3,turn))
        add(head,'pearl',sweep([(s*.164,.216,1.134),(s*.49,.384,1.011),(s*.839,.55,.612)],
                               [.035,.102,.033],9,5))
        # Telinga dan rumah engsel, diikuti lapisan surai.
        ear=[(s*.44,.676),(s*.658,.99),(s*1.127,1.243),(s*1.059,.764),(s*.852,.392)]
        add(head,'pearl',slab(ear,-.353,.26,.076))
        add(head,'black',slab([(s*.61,.735),(s*.992,1.088),(s*.916,.568)],-.113,.051,.021))
        pivot(head,(s*.886,.008,-.103),.231)
        for i in range(6):
            y=.53-i*.193
            x=.726+.093*sin(i*.748)
            tip=(s*(1.056+.145*sin(i*.763)),y-.273-.071*i,-.977+i*.102)
            curve=[(s*x,y,-.008),(s*(x+.242),y-.026,-.37),tip]
            add(head,'pearl',sweep(curve,[.117,.239,.006],10,5,flat=.554))
            add(head,'steel',sweep([(s*x,y-.139,-.099),(s*(x+.227),y-.161,-.404),tip],
                                   [.069,.106,.006],7,3))
        add(head,'pearl',ellipsoid((s*.305,-.273,1.101),(.408,.312,.394),3,(0,s*.22,0)))
        add(head,'black',sweep([(s*.658,-.338,1.045),(s*.525,-.507,1.214),(s*.034,-.456,1.448)],
                                [.019,.044,.022],7,4))
        for i in range(4):
            a=(s*(.497+i*.028),-.23-.055*i,1.406-.054*i)
            add(head,'carbon',ellipsoid(a,(.034,.03,.025),2))
            add(head,'steel',sweep([a,(s*.985,-.15-.117*i,1.417),(s*(1.54-.075*i),-.313-.19*i,1.302)],
                                   [.019,.012,.002],5,4))
        add(head,'brass',sweep([(s*.416,-.418,1.288),(s*.449,-.759,1.311),(s*.429,-1.088,1.16)],
                                [.144,.092,.004],12,5))
    stripe([(0,.831,.505),(0,.763,.741),(0,.548,.867),(0,.414,1.039)],[.005,.104,.054,.009],"copper")
    add(head,'black',slab([(-.329,-.079),(-.234,-.239),(0,-.368),(.234,-.239),(.329,-.079),(0,-.041)],1.379,.146,.056))
    add(head,'black',ellipsoid((0,-.461,.691),(.645,.243,.565)))
    jaw=joint("jaw",head,(0,-.489,.325))
    add(jaw,'pearl',ellipsoid((0,-.173,.474),(.543,.249,.706)))
    add(jaw,'black',ellipsoid((0,-.037,.529),(.49,.171,.653)))
    add(jaw,'copper',ellipsoid((0,.053,.68),(.34,.104,.39)))
    for s in (-1,1):
        add(jaw,'pearl',sweep([(s*.334,-.066,.89),(s*.337,.265,.953)], [.088,.003],9,3))
        for i in range(3):
            rod(head,'pearl',(s*.518,-.433,.609+.165*i),(s*.489,-.674,.629+.165*i),.074,.004)
    bones[head].scale=(.92,.92,.92)


def legs():
    for s, side in [(-1,"left"),(1,"right")]:
        for front, suffix in [(True,"front"),(False,"back")]:
            key=side+"_"+suffix
            upper=joint("hip_"+key,"tiger",(s*.858,.09,1.169 if front else -1.549))
            knee=(0,-1.142,-.261 if front else .49)
            ankle=(0,-1.085,.42 if front else -.449)
            shin=joint("knee_"+key,upper,knee)
            pad=joint("paw_"+key,shin,ankle)
            pivot(upper,(0,0,0),.463)
            pivot(shin,(0,0,0),.258)
            pivot(pad,(0,0,0),.211)
            # Pelat bahu dan paha mengikuti poros di tengah cakram.
            for i,(paint,width) in enumerate([('carbon',.384),('copper',.28),('pearl',.225)]):
                add(upper,paint,ellipsoid((s*(-.084+.174*i),-.139,.013),
                    (width,.944-i*.068,.695-i*.067),3, (.245 if front else -.371,0,0)))
            for j in range(3):
                y=.416-j*.239
                add(upper,'carbon',sweep([(s*.245,y+.186,-.431),(s*.44,y,-.257),(s*.48,y-.16,.03),
                         (s*.412,y-.192,.304)],[.009,.067,.065,.006],7,3))
            for bone,endpoint,r in [(upper,knee,.223),(shin,ankle,.174)]:
                rod(bone,'black',(0,0,0),endpoint,r,r*.86,12)
                for z in [-1,1]:
                    a=V(s*.124,-.068,z*.152)
                    b=V(s*.125,endpoint[1]+.085,endpoint[2]+z*.121)
                    rod(bone,'steel',a,b,.06)
                    rod(bone,'copper',a,a.lerp(b,.583),.097,.083)
                    rod(bone,'brass',a.lerp(b,.542),a.lerp(b,.606),.091)
            z=ankle[2]
            add(shin,'pearl',sweep([(s*.035,-.154,.17),(s*.053,-.575,z*.55+.165),(s*.039,-.96,z+.149)],
                                   [.204,.132,.195],12,4))
            rod(shin,'carbon',(s*.012,-.876,z*.83),(s*.013,-.991,z*.95),.255,.249,12)
            rod(shin,'steel',(s*.024,-.936,z*.91),(s*.024,-1.04,z*.94),.267,.252,12)
            rod(shin,'steel',(s*.237,-.163,.018),(s*.237,-.932,z*.865),.063)
            rod(shin,'brass',(s*.237,-.263,z*.153),(s*.237,-.61,z*.539),.081)
            for j in range(3):
                t=.572+.058*j
                rod(shin,'carbon',(s*.237,-t,z*t*.91),(s*.237,-t-.036,z*(t+.036)*.91),.093)
            for h in (.245,.849):
                pivot(shin,(s*.186,-h,z*h+.159),.088)
            add(pad,'carbon',ellipsoid((0,-.22,.154),(.409,.172,.523),3))
            add(pad,'pearl',ellipsoid((0,-.138,.143),(.382,.227,.495),3))
            for x in [-.275,-.091,.091,.275]:
                dz=.088 if abs(x)<.15 else 0
                add(pad,'steel',ellipsoid((x,-.211,.469+dz),(.125,.158,.231),2))
                add(pad,'pearl',ellipsoid((x,-.175,.512+dz),(.11,.139,.18),2))
                add(pad,'brass',sweep([(x,-.211,.58+dz),(x,-.232,.724+dz),(x*1.08,-.39,.84+dz)],
                                 [.089,.064,.005],8,3))


def tail():
    path=spline([(0,.061,-2.009),(0,-.357,-2.807),(.312,-1.288,-3.403),
                 (1.297,-1.624,-3.89),(1.912,-1.285,-3.701)],4)
    base=V(0,0,0)
    parent="tiger"
    for i in range(4):
        p=path[i*4]
        parent=joint("tail_"+str(i),parent,p-base)
        base=p
        segment=[q-p for q in path[i*4:i*4+5]]
        add(parent,'carbon',sweep(segment,[.162-.017*i,.14-.015*i],10,2))
        for j,(a,b) in enumerate(zip(segment,segment[1:])):
            r=.202-.02*i
            rod(parent,'pearl' if j%2==0 else 'steel',a.lerp(b,.036),a.lerp(b,.816),r,r*.898,10)
            rod(parent,'copper',a.lerp(b,.737),a.lerp(b,.83),r*.937,sides=10)
    add(parent,'carbon',ellipsoid(segment[-1],(.164,.138,.147),2))


def tiger_materials():
    materials={key: material(key,hex_code,metal,roughness,.18) for key,hex_code,metal,roughness in [
        ("pearl","#f1eee4",.242,.32), ("carbon","#272d3c",.674,.338), ("black","#100f15",.154,.46),
        ("steel","#798594",.773,.316), ("copper","#cd6423",.625,.319), ("brass","#eba336",.682,.287)]}
    materials['amber']=glow("amber","#ff9a14",2.4)
    return materials


def assemble(materials=None):
    materials=materials or tiger_materials()
    for name,groups in parts.items():
        verts,faces=merged([merged(shapes) for shapes in groups.values()])
        mesh=bpy.data.meshes.new(name)
        mesh.from_pydata([(x,-z,y) for x,y,z in verts],[],faces)
        first=0
        for index,(paint,shapes) in enumerate(groups.items()):
            mesh.materials.append(materials[paint])
            end=first+sum(len(f) for _,f in shapes)
            for poly in mesh.polygons[first:end]:
                poly.material_index=index
                poly.use_smooth=True
            first=end
        bm=bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()
        mesh.set_sharp_from_angle(angle=.83)
        shell=bpy.data.objects.new(name+"_shell",mesh)
        shell.parent=bones[name]
        bpy.context.collection.objects.link(shell)


if __name__=="__main__":
    reset()
    bpy.context.preferences.filepaths.save_version = 0
    torso()
    face()
    legs()
    tail()
    assemble()
    bpy.ops.export_scene.gltf(filepath=str(ROOT/"public/models/tiger.glb"), export_format='GLB', export_texcoords=False)
    bones["tiger"].location.z=2.536
    bones["jaw"].rotation_euler.x=.22
    studio()
    scene=bpy.context.scene
    eye=scene.camera
    eye.location=(-9.86,-10.85,5.96)
    eye.rotation_euler=(eye.location-Vector((0,.12,2.38))).to_track_quat("Z","Y").to_euler()
    eye.data.lens=62
    scene.render.resolution_x,scene.render.resolution_y=1120,960
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=="VIEW_3D":
                view=area.spaces.active.region_3d
                view.view_rotation=eye.rotation_euler.to_quaternion()
                view.view_location=(0,0,2.36)
                view.view_distance=10
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/"blender/tiger.blend"), compress=True)
    if "--preview" in sys.argv:
        scene.render.filepath=sys.argv[sys.argv.index("--preview")+1]
        bpy.ops.render.render(write_still=True)
