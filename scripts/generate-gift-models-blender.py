import bpy
import json
import math
import os
import sys
from mathutils import Vector

ROOT = os.getcwd()
MANIFEST = os.path.join(ROOT, "artifacts", "gift-catalog-manifest.json")
OUT = os.path.join(ROOT, "public", "gifts", "models")
os.makedirs(OUT, exist_ok=True)

SPECIAL = {
    "Couronne dorée", "Éléphant royal", "Phénix flamboyant",
    "Dragon de cristal", "Hypercar légendaire", "Baleine géante",
    "Banquet royal", "Banquet légendaire Moshi", "Collection automobile Moshi"
}
PALETTES = {
    "animaux": ((.88,.52,.28,1),(.96,.80,.56,1),(.24,.56,.76,1),(.96,.68,.72,1)),
    "royal": ((.90,.64,.16,1),(.66,.20,.44,1),(.14,.25,.48,1),(.88,.82,.64,1)),
    "vehicules": ((.78,.10,.20,1),(.06,.36,.70,1),(.90,.66,.14,1),(.13,.16,.20,1)),
    "nourriture": ((.86,.20,.22,1),(.96,.62,.20,1),(.38,.64,.28,1),(.94,.82,.62,1)),
    "maisons": ((.86,.68,.50,1),(.70,.24,.34,1),(.22,.50,.58,1),(.90,.84,.70,1)),
    "amour": ((.90,.14,.38,1),(.98,.58,.68,1),(.80,.68,.84,1),(.94,.80,.60,1)),
    "fin_annee": ((.70,.10,.18,1),(.10,.40,.26,1),(.90,.68,.18,1),(.80,.88,.96,1)),
    "ceremonies": ((.84,.58,.14,1),(.70,.18,.34,1),(.20,.30,.58,1),(.90,.84,.70,1)),
    "nature": ((.18,.54,.30,1),(.94,.58,.64,1),(.12,.52,.70,1),(.88,.74,.30,1)),
    "fantaisie": ((.44,.24,.80,1),(.14,.62,.82,1),(.88,.26,.62,1),(.80,.70,.96,1)),
    "musique": ((.10,.12,.18,1),(.80,.60,.18,1),(.58,.16,.34,1),(.70,.76,.84,1)),
}

def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for material in list(bpy.data.materials):
        bpy.data.materials.remove(material)

def make_material(name, color, metallic=.18, roughness=.32, emission=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.diffuse_color = color
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = color
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
        if "Emission" in bsdf.inputs:
            bsdf.inputs["Emission"].default_value = color if emission else (0,0,0,1)
        elif "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = color if emission else (0,0,0,1)
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = emission
    return mat

def finish(obj, name, mat, smooth=False, bevel=0.0):
    obj.name = name
    if mat:
        obj.data.materials.append(mat)
    if smooth and hasattr(obj.data, "polygons"):
        for poly in obj.data.polygons:
            poly.use_smooth = True
    if bevel and obj.type == "MESH":
        mod = obj.modifiers.new("Soft crafted edges", "BEVEL")
        mod.width = bevel
        mod.segments = 3
        obj.modifiers.new("Weighted corner normals", "WEIGHTED_NORMAL")
    return obj

def sphere(name, loc, scale, mat, segments=32):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=24, location=loc)
    obj=bpy.context.object
    obj.scale=scale
    return finish(obj,name,mat,True)

def cube(name, loc, scale, mat, bevel=.06):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    obj=bpy.context.object
    obj.scale=scale
    return finish(obj,name,mat,False,bevel)

def cylinder(name, loc, radius, depth, mat, bevel=.025, vertices=40):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=loc)
    return finish(bpy.context.object,name,mat,True,bevel)

def cone(name, loc, radius, depth, mat, vertices=32):
    bpy.ops.mesh.primitive_cone_add(vertices=vertices, radius1=radius, radius2=.015, depth=depth, location=loc)
    return finish(bpy.context.object,name,mat,True)

def torus(name, loc, major, minor, mat, rotation=(0,0,0)):
    bpy.ops.mesh.primitive_torus_add(major_segments=48, minor_segments=16, major_radius=major, minor_radius=minor, location=loc, rotation=rotation)
    return finish(bpy.context.object,name,mat,True)

def rod(name, a, b, radius, mat):
    start,end=Vector(a),Vector(b)
    direction=end-start
    mid=(start+end)*.5
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=radius, depth=direction.length, location=mid)
    obj=bpy.context.object
    obj.rotation_mode="QUATERNION"
    obj.rotation_quaternion=direction.to_track_quat("Z","Y")
    return finish(obj,name,mat,True)

def eye_pair(z=1.35, y=.42, spacing=.18, white=None, pupil=None):
    sphere("Eye left",(-spacing,y,z),(.09,.07,.09),white)
    sphere("Eye right",(spacing,y,z),(.09,.07,.09),white)
    sphere("Pupil left",(-spacing,y+.055,z),(.04,.025,.05),pupil)
    sphere("Pupil right",(spacing,y+.055,z),(.04,.025,.05),pupil)

def wheel(name, x, y, z, radius, rubber, hub):
    torus(name,(x,y,z),radius*.78,radius*.22,rubber,(0,math.pi/2,0))
    cylinder(name+" hub",(x*1.006,y,z),radius*.48,.09,hub,vertices=32).rotation_euler[1]=math.pi/2

def crown(gold, gem, scale=1.0):
    torus("Crown band",(0,0,1.05*scale),.72*scale,.13*scale,gold)
    for i in range(5):
        a=2*math.pi*i/5
        x,y=math.cos(a)*.62*scale,math.sin(a)*.62*scale
        cone("Crown point",(x,y,1.42*scale),.17*scale,.7*scale,gold,24)
        sphere("Crown jewel",(x,y,1.70*scale),(.12*scale,)*3,gem,24)
    sphere("Crown center jewel",(0,-.72*scale,1.12*scale),(.2*scale,.1*scale,.2*scale),gem)

def heart_shape(red, gold):
    sphere("Heart lobe left",(-.28,0,1.0),(.48,.28,.48),red)
    sphere("Heart lobe right",(.28,0,1.0),(.48,.28,.48),red)
    cone("Heart point",(0,0,.62),.62,.9,red,48)
    torus("Heart halo",(0,-.32,1.02),.82,.045,gold,(math.pi/2,0,0))

def flower(stem, petal, center, height=1.25):
    rod("Flower stem",(0,0,.05),(0,0,height-.28),.055,stem)
    for i in range(8):
        a=2*math.pi*i/8
        sphere("Flower petal",(math.cos(a)*.36,math.sin(a)*.36,height),(.28,.16,.14),petal)
    sphere("Flower center",(0,0,height),(.22,.22,.18),center)

def gift_box(primary, ribbon, accent):
    cube("Gift body",(0,0,.72),(1.35,1.05,1.05),primary,.1)
    cube("Gift vertical ribbon",(0,-.01,.74),(.22,1.09,1.1),ribbon,.025)
    cube("Gift cross ribbon",(0,0,1.25),(1.38,1.08,.2),ribbon,.025)
    torus("Gift bow left",(-.2,0,1.48),.22,.07,accent,(math.pi/2,0,0))
    torus("Gift bow right",(.2,0,1.48),.22,.07,accent,(math.pi/2,0,0))

def make_animal(slug, mats):
    body,accent,dark,light=mats
    aquatic=any(x in slug for x in ("poisson","dauphin","requin","baleine","koi"))
    bird=any(x in slug for x in ("perroquet","aigle","phenix","paon","flamant"))
    reptile=any(x in slug for x in ("dragon","tigre"))
    if aquatic:
        if "dauphin" in slug:
            sphere("Dolphin streamlined torso",(0,0,1.0),(1.05,.36,.42),body)
            sphere("Dolphin forehead",(0,.26,1.12),(.42,.3,.34),body)
            cone("Dolphin long beak",(0,.57,1.03),.18,.72,body,32).rotation_euler[0]=math.pi/2
            sphere("Dolphin melon",(0,.42,1.25),(.3,.2,.18),light)
            cone("Dolphin crescent tail",(0,-.88,1.0),.38,.62,accent,3).rotation_euler[1]=math.pi/2
            sphere("Dolphin dorsal fin",(0,-.05,1.48),(.13,.24,.3),accent)
            for x in (-.34,.34):
                sphere("Dolphin pectoral fin",(x,.02,.72),(.16,.38,.08),accent)
            eye_pair(1.2,.52,.19,light,dark)
        elif "requin" in slug:
            sphere("Shark fusiform body",(0,0,1.0),(1.12,.38,.42),body)
            sphere("Shark pointed snout",(0,.52,1.02),(.42,.32,.27),body)
            cone("Shark dorsal fin",(0,-.02,1.48),.34,.68,accent,3)
            cone("Shark tail upper lobe",(0,-.92,1.25),.3,.7,accent,3).rotation_euler[1]=math.pi/2
            cone("Shark tail lower lobe",(0,-.9,.78),.2,.48,accent,3).rotation_euler[1]=math.pi/2
            for x in (-.42,.42):
                cone("Shark pectoral fin",(x,-.05,.78),.22,.58,accent,3).rotation_euler[1]=math.pi/2
            for i in range(5):
                rod("Shark gill slit",(-.28+i*.1,.32,.9),(-.28+i*.1,.32,1.16),.018,dark)
            eye_pair(1.18,.42,.19,light,dark)
        elif "koi" in slug:
            sphere("Koi long elegant body",(0,0,1.0),(1.08,.38,.38),light)
            sphere("Koi head",(0,.43,1.08),(.38,.31,.32),light)
            cone("Koi split tail",(0,-.98,1.0),.32,.62,accent,4).rotation_euler[1]=math.pi/2
            sphere("Koi dorsal fin",(0,-.12,1.36),(.48,.12,.12),accent)
            for x in (-.55,-.18,.24,.58):
                sphere("Koi red scale marking",(x,-.22,1.18),(.17,.035,.16),accent)
            for x in (-.3,.3):
                sphere("Koi pectoral fin",(x,.0,.72),(.28,.12,.09),body)
                rod("Koi barbel",(x*.55,.68,1.02),(x*.8,.82,.98),.025,dark)
            eye_pair(1.22,.42,.18,dark,accent)
        else:
            sphere("Goldfish deep body",(0,0,1.0),(.78,.42,.58),body)
            sphere("Goldfish cheek",(0,.35,1.12),(.36,.28,.32),body)
            cone("Goldfish flowing tail",(0,-.82,1.0),.42,.72,accent,4).rotation_euler[1]=math.pi/2
            sphere("Goldfish dorsal fin",(0,-.08,1.52),(.16,.24,.28),accent)
            for x in (-.38,.38):
                sphere("Goldfish flowing pectoral fin",(x,-.08,.86),(.32,.1,.24),accent)
            for x in (-.16,.16):
                sphere("Goldfish gill plate",(x,.36,.98),(.12,.035,.22),light)
            eye_pair(1.22,.43,.2,light,dark)
    elif bird:
        sphere("Bird body",(0,0,.9),(.55,.42,.72),body)
        sphere("Bird head",(0,.06,1.58),(.36,.34,.38),body)
        sphere("Wing left",(-.58,-.02,1.02),(.42,.16,.52),accent)
        sphere("Wing right",(.58,-.02,1.02),(.42,.16,.52),accent)
        if "flamant" in slug:
            rod("Flamingo long neck",(0,.18,1.35),(0,.3,2.12),.105,body)
            sphere("Flamingo head",(0,.3,2.16),(.2,.22,.2),body)
            cone("Flamingo hooked beak",(0,.52,2.12),.09,.3,dark,24)
            for x in (-.18,.18):
                rod("Flamingo long leg",(x,0,.48),(x,-.02,.05),.035,dark)
                rod("Flamingo foot",(x,-.02,.05),(x,.2,.05),.03,dark)
        elif "paon" in slug:
            for i in range(9):
                a=math.pi*(i/8)
                x=math.cos(a)*.9
                z=1.0+math.sin(a)*1.05
                rod("Peacock tail shaft",(0,-.12,.75),(x,-.12,z),.035,accent)
                sphere("Peacock eye feather",(x,-.14,z),(.14,.06,.2),light)
                sphere("Peacock feather jewel",(x,-.205,z),(.07,.035,.1),dark)
            cone("Peacock beak",(0,.42,1.52),.13,.35,accent,24).rotation_euler[0]=math.pi/2
        elif "perroquet" in slug:
            cone("Parrot curved upper beak",(0,.45,1.5),.2,.38,dark,24).rotation_euler[0]=math.pi/2
            cone("Parrot lower beak",(0,.43,1.34),.12,.22,light,24).rotation_euler[0]=math.pi/2
            for i in range(4):
                sphere("Parrot tail feather",(-.24+i*.16,-.04,.25),(.07,.09,.48),accent)
        else:
            cone("Eagle hooked beak",(0,.45,1.5),.18,.42,dark,24).rotation_euler[0]=math.pi/2
            for x in (-.25,.25):
                sphere("Bird brow",(x,.36,1.72),(.18,.08,.08),light)
        if "flamant" not in slug:
            cone("Crest",(0,0,1.98),.14,.35,light)
            rod("Leg left",(-.2,0,.48),(-.2,0,.12),.055,dark)
            rod("Leg right",(.2,0,.48),(.2,0,.12),.055,dark)
        eye_pair(1.62,.35,.16,light,dark)
    else:
        sphere("Animal torso",(0,0,.9),(.78,.46,.48),body)
        sphere("Animal head",(0,.35,1.42),(.43,.38,.42),body)
        for x in (-.48,.48):
            for y in (-.22,.25):
                rod("Leg",(x,y,.72),(x,y,.12),.13,accent)
        if "panda" in slug:
            for x in (-.22,.22):
                sphere("Panda black eye patch",(x,.69,1.53),(.16,.055,.19),dark)
                sphere("Panda eye",(x,.75,1.55),(.055,.035,.065),light)
            sphere("Panda nose",(0,.78,1.28),(.09,.05,.07),dark)
            sphere("Panda shoulder patch left",(-.55,.1,.95),(.2,.12,.25),dark)
            sphere("Panda shoulder patch right",(.55,.1,.95),(.2,.12,.25),dark)
        elif "chat" in slug:
            cone("Cat ear left",(-.25,.35,1.83),.16,.48,accent)
            cone("Cat ear right",(.25,.35,1.83),.16,.48,accent)
            for x in (-.16,.16):
                sphere("Cat eye",(x,.72,1.5),(.055,.035,.075),dark)
            for z in (1.22,1.3):
                rod("Cat whisker left",(-.18,.72,z),(-.62,.72,z+.05),.012,light)
                rod("Cat whisker right",(.18,.72,z),(.62,.72,z+.05),.012,light)
            rod("Cat tail",(.65,-.05,.95),(1.0,-.05,1.5),.07,accent)
        elif "chiot" in slug or "chien" in slug:
            sphere("Puppy floppy ear left",(-.42,.28,1.42),(.22,.16,.38),accent)
            sphere("Puppy floppy ear right",(.42,.28,1.42),(.22,.16,.38),accent)
            sphere("Puppy muzzle",(0,.72,1.28),(.28,.18,.2),light)
            sphere("Puppy nose",(0,.87,1.32),(.09,.06,.08),dark)
            rod("Puppy wagging tail",(.65,-.05,.98),(1.0,-.05,1.45),.09,accent)
        elif "lapin" in slug:
            sphere("Long ear left",(-.22,.34,2.0),(.14,.17,.52),accent)
            sphere("Long ear right",(.22,.34,2.0),(.14,.17,.52),accent)
        elif "elephant" in slug:
            sphere("Elephant ear left",(-.48,.15,1.45),(.35,.15,.42),accent)
            sphere("Elephant ear right",(.48,.15,1.45),(.35,.15,.42),accent)
            rod("Trunk",(0,.6,1.35),(0,.78,.62),.13,body)
        elif "lion" in slug or "tigre" in slug:
            for i in range(12):
                a=2*math.pi*i/12
                cone("Mane spike",(math.cos(a)*.42,.3,1.42+math.sin(a)*.42),.14,.38,accent)
        elif "cheval" in slug:
            sphere("Mane",(0,.28,1.62),(.18,.22,.58),dark)
            rod("Tail",(.62,0,.98),(.92,0,.35),.07,dark)
        elif "dragon" in slug:
            sphere("Dragon wing left",(-.78,0,1.35),(.52,.12,.55),accent)
            sphere("Dragon wing right",(.78,0,1.35),(.52,.12,.55),accent)
            cone("Horn left",(-.2,.32,1.85),.13,.42,dark)
            cone("Horn right",(.2,.32,1.85),.13,.42,dark)
        else:
            sphere("Ear left",(-.28,.35,1.82),(.16,.16,.26),accent)
            sphere("Ear right",(.28,.35,1.82),(.16,.16,.26),accent)
        sphere("Muzzle",(0,.68,1.25),(.24,.16,.18),light)
        eye_pair(1.52,.68,.17,light,dark)
        sphere("Nose",(0,.82,1.26),(.08,.05,.07),dark)

def make_vehicle(slug, mats):
    body,glass,metal,rubber=mats
    if any(x in slug for x in ("moto","velo","scooter","kart")):
        wheel("Front wheel",-.8,0,.48,.43,rubber,metal)
        wheel("Rear wheel",.8,0,.48,.43,rubber,metal)
        rod("Frame",(-.8,0,.48),(0,0,.9),.09,metal)
        rod("Frame",(0,0,.9),(.8,0,.48),.09,metal)
        rod("Frame",(-.25,0,.58),(.5,0,.58),.08,body)
        cube("Seat",(.15,0,1.0),(.62,.3,.13),rubber,.08)
        rod("Handlebar",(-.55,0,.9),(-.62,0,1.35),.055,metal)
        rod("Handlebar",(-.85,0,1.35),(-.38,0,1.35),.05,metal)
        if "moto" in slug:
            sphere("Fuel tank",(-.05,0,1.0),(.42,.32,.26),body)
    elif any(x in slug for x in ("jet","avion","helicoptere","vaisseau")):
        cylinder("Fuselage",(0,0,1.0),.28,2.5,body).rotation_euler[1]=math.pi/2
        sphere("Cockpit",(.78,0,1.15),(.4,.27,.25),glass)
        cube("Main wings",(0,0,.92),(.45,2.5,.1),metal,.06)
        cube("Tail wings",(-1.0,0,1.0),(.35,1.0,.08),body,.04)
        if "helicoptere" in slug:
            cube("Helicopter cabin",(.05,0,1.05),(.9,.55,.58),body,.16)
            rod("Rotor mast",(0,0,1.4),(0,0,1.95),.06,metal)
            cube("Rotor blade",(0,0,1.98),(2.2,.08,.035),metal,.02)
            cube("Rotor blade cross",(0,0,1.98),(.08,2.2,.035),metal,.02)
        if "vaisseau" in slug:
            for x in (-.7,.7):
                sphere("Engine",(x,0,.75),(.28,.3,.28),metal)
    elif "yacht" in slug:
        cube("Yacht hull",(0,0,.45),(2.5,.9,.55),body,.22)
        cube("Deck",(0,0,.82),(2.0,.82,.16),metal,.06)
        cube("Cabin",(0,0,1.18),(.95,.65,.58),glass,.1)
        for x in (-.55,.55):
            cube("Window",(x,-.34,1.22),(.32,.035,.22),metal,.02)
        rod("Mast",(-.3,0,1.45),(-.3,0,2.25),.035,metal)
    elif "voiture-compacte" in slug:
        # Compact hatchback: short rear, upright cabin, small wheels and a visible hatch.
        cube("Hatchback lower shell",(0,0,.72),(1.95,1.02,.48),body,.2)
        cube("Hatchback cabin",(-.12,0,1.12),(1.08,.86,.58),glass,.18)
        cube("Hatchback rear hatch",(-.83,0,1.02),(.12,.84,.5),metal,.06)
        for x in (-.62,.62):
            for y in (-.54,.54):
                wheel("Compact alloy wheel",x,y,.48,.29,rubber,metal)
        cube("Compact front bumper",(1.0,0,.56),(.16,.96,.14),metal,.06)
        for y in (-.34,.34):
            sphere("Compact LED headlamp",(1.02,y,.82),(.1,.1,.08),glass)
    elif "sportive-rose" in slug:
        # Low two-seat coupe with a long bonnet and sculpted side intakes.
        cube("Rose coupe floor",(0,0,.56),(2.55,1.16,.24),metal,.12)
        cube("Rose coupe bonnet",(.62,0,.68),(1.2,1.12,.28),body,.22)
        sphere("Rose coupe rear haunch",(-.78,0,.72),(.62,.62,.34),body)
        cube("Rose coupe cockpit",(-.12,0,1.0),(.92,.84,.42),glass,.22)
        for x in (-.82,.82):
            for y in (-.61,.61):
                wheel("Rose forged wheel",x,y,.46,.34,rubber,metal)
        for y in (-.48,.48):
            cube("Rose side intake",(-.18,y,.68),(.52,.035,.2),metal,.05)
            sphere("Rose headlamp",(1.22,y,.78),(.18,.1,.07),glass)
        cube("Rose front splitter",(1.32,0,.42),(.42,1.32,.06),metal,.025)
        cube("Rose rear spoiler",(-1.08,0,1.18),(.12,1.38,.1),metal,.035)
        for y in (-.48,.48):
            rod("Rose spoiler support",(-1.08,y,.82),(-1.08,y,1.15),.035,metal)
    elif "cabriolet" in slug:
        # Open-top luxury roadster: no closed cabin, with a raked windscreen and seats.
        cube("Cabriolet sculpted body",(0,0,.62),(2.5,1.14,.38),body,.22)
        cube("Cabriolet bonnet",(.68,0,.82),(.95,1.08,.22),metal,.18)
        for x in (-.82,.82):
            for y in (-.61,.61):
                wheel("Cabriolet chrome wheel",x,y,.46,.34,rubber,metal)
        for y in (-.38,.38):
            rod("Cabriolet windscreen pillar",(.42,y,.86),(.12,y,1.42),.045,metal)
        cube("Cabriolet windscreen",(.16,0,1.18),(.08,.82,.48),glass,.06)
        for y in (-.25,.25):
            cube("Cabriolet leather seat",(-.35,y,.98),(.34,.32,.42),rubber,.12)
            cube("Cabriolet headrest",(-.38,y,1.24),(.28,.28,.16),metal,.08)
        cube("Cabriolet rear deck",(-.88,0,.88),(.42,.94,.16),body,.1)
    elif "supercar-bleue" in slug:
        # Wedge-shaped supercar with a low canopy, pronounced splitter and rear diffuser.
        cube("Blue supercar chassis",(0,0,.58),(2.7,1.22,.28),body,.18)
        cube("Blue supercar wedge nose",(.82,0,.68),(1.05,1.18,.24),body,.18)
        cube("Blue panoramic canopy",(-.12,0,.98),(.92,.9,.42),glass,.22)
        for x in (-.86,.86):
            for y in (-.64,.64):
                wheel("Blue forged turbine wheel",x,y,.44,.35,rubber,metal)
                cylinder("Blue wheel center",(x,y-.02,.44),.13,.08,metal)
        for y in (-.5,.5):
            cube("Blue side blade",(-.22,y,.68),(.7,.05,.12),metal,.04)
            sphere("Blue laser headlamp",(1.26,y,.72),(.18,.08,.06),glass)
        cube("Blue front splitter",(1.42,0,.42),(.36,1.42,.06),metal,.02)
        cube("Blue rear diffuser",(-1.4,0,.4),(.28,1.05,.12),metal,.04)
        cube("Blue rear wing",(-1.1,0,1.12),(.1,1.5,.1),metal,.025)
    elif "voiture-de-course" in slug:
        # Purpose-built track racer: wide fenders, exposed aero and racing wing.
        cube("Race car tub",(0,0,.56),(2.65,1.18,.3),body,.12)
        cube("Race car nose",(.92,0,.62),(.88,1.12,.24),body,.18)
        cube("Race car cockpit",(-.12,0,.94),(.72,.82,.34),glass,.16)
        for x in (-.88,.88):
            for y in (-.68,.68):
                wheel("Race slick tire",x,y,.42,.37,rubber,metal)
                torus("Race tire sidewall",(x,y,.42),.34,.035,metal,(0,math.pi/2,0))
        cube("Race front splitter",(1.4,0,.38),(.38,1.48,.07),metal,.02)
        cube("Race rear wing",(-1.18,0,1.22),(.12,1.62,.12),metal,.025)
        for y in (-.55,.55):
            rod("Race wing mount",(-1.18,y,.72),(-1.18,y,1.18),.035,metal)
            cube("Race fender flare",(-.78,y,.68),(.5,.08,.28),body,.08)
        for x in (-.2,.2):
            cylinder("Race exhaust",( -1.34,x,.58),.07,.18,metal).rotation_euler[1]=math.pi/2
    else:
        cube("Car lower body",(0,0,.72),(2.45,1.08,.48),body,.16)
        cube("Car cabin",(-.1,0,1.12),(1.25,.88,.52),glass,.14)
        cube("Front bumper",(1.22,0,.58),(.18,1.0,.16),metal,.04)
        cube("Rear bumper",(-1.22,0,.58),(.18,1.0,.16),metal,.04)
        for x in (-.78,.82):
            for y in (-.56,.56):
                wheel("Car wheel",x,y,.48,.36,rubber,metal)
        for y in (-.38,.38):
            sphere("Headlight",(1.27,y,.82),(.09,.12,.1),metal)
            cube("Tail light",(-1.28,y,.8),(.06,.16,.12),glass,.02)
        cube("Front grille",(1.33,0,.63),(.04,.38,.16),metal,.02)

    # Gift-specific vehicle identity: upgrade the shared base with a distinct
    # silhouette and recognizable engineering details for each named model.
    if "limousine" in slug:
        cube("Limousine extended chassis",(0,0,.72),(3.35,1.12,.5),body,.2)
        cube("Limousine passenger cabin",(-.05,0,1.18),(2.15,.9,.52),glass,.16)
        for x in (-1.05,-.35,.55,1.2):
            for y in (-.59,.59):
                wheel("Limousine wheel",x,y,.48,.32,rubber,metal)
        for x in (-.72,-.18,.36,.88):
            cube("Limousine side window",(x,-.47,1.25),(.42,.035,.25),glass,.035)
        cube("Limousine roof",(0,0,1.48),(2.25,.96,.12),metal,.06)
    elif "4x4" in slug:
        cube("Offroad raised chassis",(0,0,.95),(2.5,1.35,.62),body,.2)
        cube("Offroad cabin",(-.05,0,1.48),(1.25,1.05,.62),glass,.16)
        for x in (-.82,.82):
            for y in (-.7,.7):
                wheel("Offroad all-terrain tire",x,y,.58,.48,rubber,metal)
                torus("Offroad tire tread",(x,y,.58),.46,.035,metal,(0,math.pi/2,0))
        cube("Front bull bar",(1.35,0,.78),(.16,1.42,.22),metal,.06)
        cube("Roof rack",(0,0,1.85),(1.45,1.12,.08),metal,.04)
        for x in (-.55,-.18,.18,.55):
            cylinder("Roof auxiliary lamp",(x,-.5,1.9),.075,.08,glass)
    elif "voiture-compacte" in slug or "sportive-rose" in slug or "cabriolet" in slug or "supercar-bleue" in slug or "voiture-de-course" in slug:
        # These five cars now have independent body plans above; only add restrained
        # model-specific finishing details here rather than a second generic shell.
        if "sportive-rose" in slug:
            for y in (-.42,.42):
                cube("Rose racing stripe",(.1,y,.83),(.9,.018,.025),glass,.01)
        elif "supercar-bleue" in slug:
            for y in (-.28,.28):
                cube("Blue bonnet accent",(.78,y,.82),(.52,.025,.025),glass,.01)
        elif "voiture-de-course" in slug:
            cube("Race number panel",(-.1,-.43,1.13),(.28,.025,.18),glass,.02)
            for y in (-.48,.48):
                cube("Race side sponsor panel",(-.25,y,.72),(.45,.025,.12),metal,.02)
    elif "voiture-en-or" in slug:
        cube("Gold grand touring body",(0,0,.72),(2.8,1.22,.48),body,.18)
        cube("Gold panoramic cabin",(-.1,0,1.12),(1.35,.94,.5),metal,.16)
        for x in (-.82,.82):
            for y in (-.62,.62):
                wheel("Gold forged wheel",x,y,.48,.37,rubber,metal)
                cylinder("Gold wheel medallion",(x*1.01,y*1.01,.48),.18,.11,metal)
        cube("Gold grille",(1.42,0,.68),(.05,.5,.2),metal,.02)
    elif "carrosse" in slug:
        cube("Royal carriage cabin",(0,0,1.0),(1.45,1.05,1.15),body,.28)
        for x in (-.95,.95):
            for y in (-.62,.62):
                torus("Carriage ornamental wheel",(x,y,.62),.48,.075,metal,(0,math.pi/2,0))
                cylinder("Carriage wheel hub",(x,y,.62),.12,.12,metal)
        cube("Carriage roof",(0,0,1.7),(1.65,1.2,.16),metal,.12)
        cone("Carriage crown finial",(0,0,2.0),.18,.42,metal)
        for y in (-.42,.42):
            cube("Carriage window",(0,y,1.2),(.62,.035,.42),glass,.07)
    elif "convoi" in slug or "flotte" in slug or "collection" in slug or "palais-automobile" in slug:
        # A miniature procession/display: several individually modeled vehicles
        # rather than one generic car standing in for a fleet or collection.
        for i, offset in enumerate((-.92,0,.92)):
            cube("Convoy vehicle chassis "+str(i),(offset,0,.48),( .72,.54,.3),body if i!=1 else metal,.1)
            cube("Convoy vehicle cabin "+str(i),(offset-.04,0,.76),(.38,.46,.25),glass,.08)
            for wx in (offset-.22,offset+.22):
                for wy in (-.29,.29):
                    wheel("Convoy vehicle wheel "+str(i),wx,wy,.34,.16,rubber,metal)
        if "palais" in slug:
            for x in (-.7,0,.7):
                cylinder("Automotive palace column",(x,0,1.15),.07,.7,metal)
            cube("Automotive palace canopy",(0,0,1.55),(2.5,.7,.12),metal,.06)
    elif "yacht" in slug:
        for x in (-.72,.72):
            cube("Yacht panoramic window",(x,-.35,1.22),(.38,.04,.24),glass,.04)
        torus("Yacht bow ornament",(1.22,0,.56),.16,.045,metal,(0,math.pi/2,0))
        cube("Yacht sun deck",( -.15,0,1.58),(1.25,.72,.08),metal,.04)
    elif "jet" in slug or "avion" in slug:
        for x in (-.95,.95):
            cylinder("Jet engine nacelle",(x,0,.78),.22,.82,metal).rotation_euler[1]=math.pi/2
            torus("Jet intake rim",(x+.42,0,.78),.19,.045,glass,(0,math.pi/2,0))
        cube("Tail fin",(-1.0,0,1.45),(.34,.12,.82),body,.06)
    elif "helicoptere" in slug:
        sphere("Helicopter cockpit",( .35,0,1.2),(.55,.42,.42),glass)
        for x in (-.42,.42):
            rod("Helicopter landing skid",(x,-.5,.3),(x,.5,.3),.045,metal)
        for x in (-.28,.28):
            rod("Landing gear strut",(x,0,.65),(x,0,.32),.04,metal)
    elif "vaisseau" in slug:
        cone("Spacecraft nose",(1.55,0,1.0),.34,.9,body,48).rotation_euler[1]=math.pi/2
        for x in (-.8,.8):
            sphere("Spacecraft engine glow",(x,0,.7),(.32,.28,.32),glass)
            cube("Spacecraft stabilizer",(x,-.05,.45),(.75,.12,.12),metal,.04)
    elif "scooter" in slug:
        cube("Scooter footboard",(0,0,.62),(1.0,.34,.14),body,.12)
        cube("Scooter front fairing",(.52,0,1.0),(.38,.4,.75),body,.16)
        cube("Scooter rear body",(-.45,0,.82),(.45,.38,.35),body,.12)
        rod("Scooter steering stem",(.55,0,1.25),(.68,0,1.75),.06,metal)
        rod("Scooter handlebar",(.42,0,1.75),(.94,0,1.75),.05,metal)
    elif "velo" in slug:
        for x in (-.82,.82):
            torus("Bicycle rim",(x,0,.55),.46,.035,metal,(math.pi/2,0,0))
            for spoke in range(12):
                a=spoke*math.pi/6
                rod("Bicycle spoke",(x,0,.55),(x+math.cos(a)*.43,0,.55+math.sin(a)*.43),.009,metal)
        rod("Bicycle top tube",(-.82,0,.55),(0,0,.95),.035,body)
        rod("Bicycle down tube",(0,0,.95),(.82,0,.55),.035,body)
        rod("Bicycle seat post",(-.12,0,.9),(-.12,0,1.18),.035,metal)
        cube("Bicycle saddle",(-.12,0,1.2),(.38,.2,.08),rubber,.06)
    elif "kart" in slug:
        cube("Kart low chassis",(0,0,.48),(1.55,.95,.22),body,.12)
        cube("Kart nose",( .82,0,.5),(.42,.58,.18),metal,.12)
        cube("Kart steering wheel",(.18,-.18,.82),(.22,.08,.22),metal,.07)
        for x in (-.55,.55):
            for y in (-.55,.55):
                wheel("Kart racing slick",x,y,.4,.29,rubber,metal)

def build_gift(gift):
    category=gift["category"]
    palette=PALETTES[category]
    seed=sum((i+1)*ord(ch) for i,ch in enumerate(gift["slug"]))
    variant=(seed%4)
    mats=[make_material(gift["slug"]+"-mat-"+str(i),palette[(i+variant)%4],metallic=(.72 if i==2 else .28),roughness=(.22 if i==2 else .34),emission=(.12 if category=="fantaisie" and i==2 else 0)) for i in range(4)]
    name=gift["slug"]
    if category=="animaux":
        make_animal(name,mats)
    elif category=="vehicules":
        make_vehicle(name,mats)
    elif category=="royal":
        if "sceptre" in name:
            cylinder("Sceptre shaft",(0,0,.85),.07,1.7,mats[0])
            sphere("Sceptre jewel",(0,0,1.8),(.28,.28,.28),mats[2])
            crown(mats[0],mats[2],.42)
        elif any(x in name for x in ("trone","salle","palais","royaume","empire","dynastie")):
            cube("Throne seat",(0,0,.72),(1.2,.85,.3),mats[0],.12)
            cube("Throne back",(0,-.36,1.45),(1.15,.25,1.45),mats[1],.12)
            cube("Throne arm left",(-.58,0,1.0),(.18,.8,.7),mats[2],.08)
            cube("Throne arm right",(.58,0,1.0),(.18,.8,.7),mats[2],.08)
            crown(mats[0],mats[2],.45)
        elif "medaille" in name:
            torus("Medal ring",(0,0,1.0),.65,.16,mats[0])
            cylinder("Medal face",(0,-.08,1.0),.53,.12,mats[1])
            cone("Medal ribbon left",(-.24,0,.25),.18,.65,mats[2],4)
            cone("Medal ribbon right",(.24,0,.25),.18,.65,mats[2],4)
            sphere("Medal gem",(0,-.18,1.0),(.22,.08,.22),mats[3])
        else:
            crown(mats[0],mats[2],1.0)
            torus("Royal halo",(0,0,.55),.92,.035,mats[3])
    elif category=="nourriture":
        if "donut" in name:
            torus("Donut",(0,0,.9),.66,.3,mats[0])
            for i in range(9):
                a=2*math.pi*i/9
                sphere("Sprinkle",(math.cos(a)*.68,math.sin(a)*.68,1.18),(.08,.035,.035),mats[2])
        elif "pizza" in name:
            cylinder("Pizza crust",(0,0,.45),1.0,.22,mats[3])
            cylinder("Cheese",(0,0,.59),.9,.08,mats[1])
            for i in range(10):
                a=2*math.pi*i/10
                sphere("Topping",(math.cos(a)*.58,math.sin(a)*.58,.68),(.13,.13,.07),mats[0])
        elif "burger" in name:
            sphere("Top bun",(0,0,1.2),(.9,.85,.36),mats[1])
            cylinder("Patty",(0,0,.75),.82,.2,mats[0])
            cylinder("Cheese",(0,0,.9),.9,.09,mats[2])
            cylinder("Bottom bun",(0,0,.53),.84,.18,mats[3])
            for i in range(8):
                a=2*math.pi*i/8
                sphere("Sesame",(math.cos(a)*.48,math.sin(a)*.38,1.48),(.04,.03,.02),mats[3])
        elif "sushi" in name:
            for i in range(5):
                a=2*math.pi*i/5
                sphere("Sushi piece",(math.cos(a)*.5,math.sin(a)*.5,.7),(.28,.24,.22),mats[i%4])
        elif "fontaine" in name:
            cylinder("Chocolate fountain base",(0,0,.25),.8,.3,mats[0])
            cylinder("Fountain column",(0,0,.9),.16,1.2,mats[1])
            for z,r in ((.55,.65),(1.0,.48),(1.42,.3)):
                torus("Chocolate tier",(0,0,z),r,.13,mats[0])
        else:
            cylinder("Dessert base",(0,0,.45),.82,.35,mats[3])
            cylinder("Dessert layer",(0,0,.82),.72,.42,mats[0])
            sphere("Frosting",(0,0,1.18),(.76,.76,.28),mats[1])
            for i in range(6):
                a=2*math.pi*i/6
                sphere("Decoration",(math.cos(a)*.48,math.sin(a)*.48,1.4),(.11,.11,.12),mats[2])
    elif category=="maisons":
        cube("Main building",(0,0,.72),(1.65,1.25,1.35),mats[0],.08)
        bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=1.18, radius2=.05, depth=.85, location=(0,0,1.82), rotation=(0,0,math.pi/4))
        finish(bpy.context.object,"Roof",mats[1],False)
        cube("Front door",(0,-.64,.45),(.34,.06,.78),mats[2],.03)
        for x in (-.48,.48):
            for z in (.75,1.15):
                cube("Window",(x,-.66,z),(.3,.045,.25),mats[3],.025)
        if any(x in name for x in ("chateau","palais","royaume","empire")):
            for x in (-.9,.9):
                cylinder("Tower",(x,0,1.25),.24,2.1,mats[2])
                cone("Tower roof",(x,0,2.55),.34,.65,mats[1])
        if "piscine" in name or "ile" in name:
            cube("Pool",(0,.95,.18),(1.6,.65,.12),mats[3],.05)
    elif category=="amour":
        if "bague" in name:
            torus("Ring",(0,0,.8),.58,.13,mats[0])
            sphere("Diamond",(0,0,1.45),(.25,.25,.28),mats[2])
            for x in (-.2,.2):
                sphere("Side stone",(x,0,1.18),(.1,.1,.1),mats[3])
        elif "rose" in name or "bouquet" in name:
            for i in range(5):
                a=2*math.pi*i/5
                x,y=math.cos(a)*.3,math.sin(a)*.3
                rod("Rose stem",(x,y,.1),(x,y,1.05),.035,mats[2])
                for j in range(6):
                    q=j*math.pi/3
                    sphere("Rose petal",(x+math.cos(q)*.12,y+math.sin(q)*.12,1.2),(.15,.12,.1),mats[0])
            cube("Bouquet wrap",(0,0,.55),(.75,.65,.55),mats[3],.12)
        else:
            heart_shape(mats[0],mats[2])
            if "fleche" in name:
                rod("Cupid arrow",(-1,-.05,1.1),(1,-.05,1.1),.035,mats[2])
                cone("Arrow head",(1.05,-.05,1.1),.16,.4,mats[2]).rotation_euler[1]=math.pi/2
    elif category=="fin_annee":
        if "sapin" in name or "noel" in name:
            cylinder("Tree trunk",(0,0,.25),.13,.5,mats[0])
            for z,r in ((.65,.8),(1.15,.62),(1.62,.42)):
                bpy.ops.mesh.primitive_cone_add(vertices=48,radius1=r,radius2=.03,depth=.85,location=(0,0,z))
                finish(bpy.context.object,"Evergreen tier",mats[1],True)
            sphere("Tree topper",(0,0,2.12),(.22,.22,.22),mats[2])
        elif "bonhomme" in name:
            sphere("Snow body",(0,0,.65),(.62,.62,.62),mats[3])
            sphere("Snow head",(0,0,1.55),(.43,.43,.43),mats[3])
            cone("Carrot nose",(0,-.42,1.55),.12,.42,mats[1]).rotation_euler[0]=math.pi/2
            cylinder("Hat",(0,0,2.0),.3,.35,mats[0])
            eye_pair(1.65,-.4,.16,mats[0],mats[0])
        elif "flocon" in name:
            for i in range(6):
                a=i*math.pi/3
                rod("Snowflake arm",(0,0,1.0),(math.cos(a)*.95,math.sin(a)*.95,1.0),.055,mats[3])
                for side in (-1,1):
                    p=(math.cos(a)*.62,math.sin(a)*.62,1.0)
                    q=(p[0]+math.cos(a+side*.7)*.28,p[1]+math.sin(a+side*.7)*.28,1.0)
                    rod("Snowflake branch",p,q,.035,mats[2])
        else:
            gift_box(mats[0],mats[2],mats[1])
    elif category=="ceremonies":
        if "ballon" in name:
            sphere("Balloon",(0,0,1.35),(.52,.48,.68),mats[0])
            cone("Balloon knot",(0,0,.65),.1,.2,mats[2])
            rod("Balloon string",(0,0,.55),(0,0,.05),.018,mats[3])
        elif "troph" in name or "medaille" in name:
            cylinder("Trophy base",(0,0,.2),.48,.25,mats[2])
            cylinder("Trophy stem",(0,0,.55),.13,.5,mats[0])
            torus("Trophy cup",(0,0,1.0),.48,.18,mats[0])
            for x in (-.45,.45):
                rod("Trophy handle",(x,0,1.0),(x*.65,0,1.35),.08,mats[2])
            sphere("Trophy jewel",(0,0,1.3),(.18,.18,.18),mats[3])
        else:
            cube("Event stage",(0,0,.3),(1.8,1.2,.35),mats[2],.08)
            for x in (-.7,0,.7):
                cylinder("Stage column",(x,0,.95),.12,1.0,mats[0])
            torus("Event arch",(0,0,1.75),.95,.08,mats[3])
    elif category=="nature":
        if any(x in name for x in ("fleur","marguerite","tulipe","hibiscus","tournesol","lotus")):
            flower(mats[2],mats[1],mats[0],1.45)
        elif "papillon" in name:
            sphere("Butterfly body",(0,0,1.0),(.12,.16,.65),mats[2])
            for x in (-.48,.48):
                sphere("Butterfly upper wing",(x,0,1.25),(.5,.14,.42),mats[1])
                sphere("Butterfly lower wing",(x*.72,0,.72),(.34,.13,.32),mats[0])
            rod("Antenna left",(-.08,0,1.55),(-.28,0,1.9),.025,mats[2])
            rod("Antenna right",(.08,0,1.55),(.28,0,1.9),.025,mats[2])
        elif any(x in name for x in ("arbre","foret","jardin")):
            cylinder("Tree trunk",(0,0,.55),.16,1.1,mats[2])
            for z,r in ((1.2,.75),(1.65,.58),(2.0,.38)):
                sphere("Tree canopy",(0,0,z),(r,r,.48),mats[0])
        else:
            cube("Landscape base",(0,0,.25),(1.9,1.3,.25),mats[2],.16)
            for i in range(5):
                x=-.8+i*.4
                sphere("Landscape hill",(x,0,.62+(.2 if i%2 else 0)),(.48,.42,.55),mats[0])
            torus("Water ripple",(0,-.15,.48),.72,.055,mats[3])
    elif category=="fantaisie":
        if "potion" in name:
            sphere("Potion bottle",(0,0,.8),(.46,.46,.65),mats[1])
            cylinder("Bottle neck",(0,0,1.42),.18,.25,mats[3])
            cylinder("Bottle cork",(0,0,1.62),.2,.18,mats[0])
            torus("Bottle glow",(0,0,.8),.52,.035,mats[2])
        elif "portail" in name or "dimension" in name:
            torus("Magic portal",(0,0,1.0),.88,.16,mats[2],(math.pi/2,0,0))
            torus("Inner portal ring",(0,-.04,1.0),.64,.07,mats[1],(math.pi/2,0,0))
            sphere("Portal core",(0,-.08,1.0),(.48,.12,.48),mats[3])
        elif "griffon" in name or "dragon" in name:
            make_animal(name,mats)
        else:
            cone("Crystal spire",(0,0,1.05),.55,2.1,mats[2],6)
            for x,y,z in ((-.5,0,.65),(.5,0,.75),(0,.4,.55)):
                cone("Crystal shard",(x,y,z),.25,1.2,mats[1],6)
            torus("Magic orbit",(0,0,.9),.9,.045,mats[3],(math.pi/2,0,0))
    elif category=="musique":
        # Bespoke instrument silhouettes: each family has its own recognizable
        # proportions and construction instead of sharing one generic instrument.
        if "guitare" in name:
            sphere("Guitar lower bout",(0,0,.62),(.48,.22,.58),mats[0])
            sphere("Guitar upper bout",(0,0,1.12),(.34,.2,.38),mats[0])
            cube("Guitar waist",(0,0,.91),(.42,.24,.34),mats[0],.12)
            cube("Guitar neck",(0,0,1.82),(.13,.14,1.35),mats[2],.035)
            cube("Guitar fretboard",(0,-.09,1.82),(.105,.025,1.28),mats[1],.01)
            cube("Guitar headstock",(0,0,2.58),(.25,.18,.3),mats[2],.07)
            cylinder("Guitar sound hole",(0,-.225,.94),.13,.025,mats[3],vertices=48).rotation_euler[0]=math.pi/2
            for i in range(6):
                x=-.045+i*.018
                rod("Guitar string "+str(i),(x,-.12,.42),(x,-.12,2.55),.006,mats[3])
            for z in (1.28,1.42,1.56,1.70,1.84,1.98,2.12,2.26):
                cube("Guitar fret",(0,-.11,z),(.12,.018,.012),mats[3],.003)
            for x in (-.17,.17):
                for z in (2.5,2.68):
                    cylinder("Tuning peg",(x,0,z),.045,.12,mats[1])
        elif "violon" in name:
            sphere("Violin lower bout",(0,0,.62),(.4,.16,.48),mats[0])
            sphere("Violin upper bout",(0,0,1.18),(.3,.15,.34),mats[0])
            cube("Violin waist",(0,0,.91),(.38,.18,.28),mats[0],.13)
            cube("Violin fingerboard",(0,-.11,1.75),(.09,.045,1.05),mats[2],.025)
            cube("Violin neck",(0,0,1.72),(.12,.12,1.08),mats[0],.035)
            sphere("Violin scroll",(0,0,2.34),(.13,.12,.15),mats[1])
            for i in range(4):
                x=-.045+i*.03
                rod("Violin string "+str(i),(x,-.13,.35),(x,-.13,2.32),.006,mats[3])
            for x in (-.16,.16):
                # Curved f-holes are represented by slender dark inlays.
                sphere("Violin f-hole",(x,-.17,.92),(.035,.012,.16),mats[2])
            rod("Violin bow",(-.5,-.28,.35),(.5,-.28,2.2),.018,mats[3])
        elif "saxophone" in name or "sax" in name:
            rod("Saxophone body",(0,0,.45),(0,0,1.65),.12,mats[0])
            sphere("Saxophone bell",(0,0,.42),(.3,.3,.2),mats[1])
            rod("Saxophone curved neck",(0,0,1.62),(.25,0,1.95),.09,mats[0])
            sphere("Saxophone mouthpiece",(.32,0,2.02),(.13,.12,.1),mats[2])
            for z in (.72,.98,1.24,1.48):
                sphere("Saxophone key",(.13,-.1,z),(.09,.045,.09),mats[3])
            for z in (.82,1.1,1.38):
                rod("Saxophone key arm",(.08,-.08,z),(.2,-.12,z+.08),.025,mats[1])
        elif "trompette" in name or "trompette" in name or "cornet" in name:
            rod("Trumpet lead pipe",(-.65,0,.9),(.72,0,.9),.075,mats[0])
            cone("Trumpet bell",(.9,0,.9),.34,.7,mats[1],48).rotation_euler[1]=math.pi/2
            for x in (-.28,0,.28):
                cylinder("Trumpet valve",(x,0,1.12),.075,.32,mats[2])
                cylinder("Trumpet valve button",(x,0,1.31),.11,.06,mats[3])
            rod("Trumpet tuning slide",(-.42,0,.9),(-.42,0,.55),.045,mats[0])
        elif "piano" in name or "clavier" in name:
            cube("Grand piano body",(0,0,.78),(1.95,1.2,.42),mats[0],.16)
            cube("Piano lid",( -.05,.05,1.08),(1.8,1.1,.08),mats[1],.08)
            cube("Piano keyboard",(0,-.62,1.02),(1.58,.16,.08),mats[3],.025)
            for i in range(21):
                x=-.76+i*.076
                cube("Piano white key "+str(i),(x,-.72,1.08),(.07,.19,.055),mats[3],.008)
            for i in range(20):
                if i%7 not in (2,6):
                    x=-.72+i*.076
                    cube("Piano black key "+str(i),(x,-.79,1.12),(.042,.11,.06),mats[2],.006)
            for x in (-.72,.72):
                rod("Piano leg",(x,.35,.6),(x,.35,.08),.055,mats[2])
            rod("Piano lid prop",(.65,.35,1.08),(.78,.2,1.48),.025,mats[2])
        elif "microphone" in name or "micro" in name:
            cylinder("Microphone handle",(0,0,.72),.105,1.18,mats[2])
            sphere("Microphone capsule",(0,0,1.42),(.22,.22,.3),mats[3])
            torus("Microphone grille ring",(0,0,1.42),.2,.025,mats[1])
            for z in (1.32,1.42,1.52):
                torus("Microphone grille wire",(0,0,z),.18,.012,mats[2])
            cube("Microphone switch",(0,-.11,.82),(.07,.025,.16),mats[1],.02)
        elif "batterie" in name or "drum" in name:
            cylinder("Bass drum",(0,.1,.55),.55,.38,mats[0])
            for x,y,r,z in ((-.68,0,.34,.92),(.68,0,.34,.92),(0,.42,.27,1.35)):
                cylinder("Drum shell",(x,y,z),r,.42,mats[1])
                torus("Drum chrome rim",(x,y,z+.22),r,.035,mats[3])
            for x in (-.68,.68):
                rod("Drum stand",(x,0,.5),(x,0,.08),.035,mats[2])
            for x in (-.22,.22):
                rod("Drum stick",(x,-.35,1.42),(x+.38,-.35,1.85),.025,mats[3])
        elif "casque" in name or "headphone" in name:
            torus("Headphone arch",(0,0,1.35),.68,.11,mats[2],(math.pi/2,0,0))
            for x in (-.68,.68):
                cube("Headphone cup",(x,-.02,1.18),(.28,.34,.48),mats[0],.12)
                cylinder("Headphone speaker",(x,-.21,1.18),.16,.05,mats[1])
                torus("Headphone cushion",(x,-.24,1.18),.17,.035,mats[3])
        elif "enceinte" in name or "speaker" in name:
            cube("Speaker cabinet",(0,0,.92),(.95,.58,1.65),mats[0],.12)
            for z,r in ((.48,.25),(1.18,.18)):
                cylinder("Speaker driver",(0,-.31,z),r,.07,mats[2])
                torus("Speaker surround",(0,-.36,z),r*.88,.035,mats[1])
            sphere("Speaker tweeter",(0,-.36,1.62),(.07,.035,.07),mats[3])
        elif "dj" in name or "platine" in name:
            cube("DJ controller",(0,0,.62),(1.85,1.0,.22),mats[0],.1)
            for x in (-.58,.58):
                cylinder("DJ jog wheel",(x,0,.78),.34,.09,mats[2])
                torus("DJ jog rim",(x,0,.84),.29,.025,mats[3])
            for x in (-.18,0,.18):
                cube("DJ fader",(x,-.22,.78),(.045,.38,.035),mats[1],.01)
            for x in (-.72,.72):
                for y in (-.32,.32):
                    cylinder("DJ control knob",(x,y,.79),.07,.09,mats[3])
        elif any(token in name for token in ("scene", "concert", "festival", "orchestre", "tournee", "stade", "superstar", "legende", "enregistrement")):
            # Stage gifts are intentionally different architectural miniatures.
            cube("Stage deck",(0,0,.28),(2.0,1.25,.22),mats[2],.08)
            if "scene" in name or "stade" in name:
                for x in (-.82,-.42,0,.42,.82):
                    cylinder("Stage truss column",(x,0,.92),.055,1.15,mats[2])
                cube("Stage overhead truss",(0,0,1.55),(2.0,.12,.12),mats[1],.04)
                for x in (-.68,-.22,.22,.68):
                    cylinder("Moving head spotlight",(x,-.08,1.38),.13,.18,mats[3])
                cube("LED backdrop",(0,.48,1.0),(1.55,.08,.72),mats[0],.05)
            elif "concert" in name or "festival" in name:
                cube("Festival LED wall",(0,.45,1.0),(1.65,.1,.95),mats[0],.06)
                for x in (-.72,.72):
                    cylinder("Line array speaker",(x,-.25,1.05),.22,.82,mats[3])
                for x in (-.55,-.18,.18,.55):
                    cone("Concert beam",(x,-.05,1.75),.18,.72,mats[1])
            elif "orchestre" in name:
                for row in range(2):
                    for i in range(4):
                        x=(i-1.5)*.42
                        z=.65+row*.34
                        sphere("Orchestra instrument body",(x,.18+row*.18,z),(.15,.13,.2),mats[(i+row)%4])
                        rod("Orchestra instrument neck",(x,.18+row*.18,z+.12),(x,.18+row*.18,z+.48),.025,mats[2])
                cube("Conductor podium",(0,-.42,.48),(.42,.34,.42),mats[1],.06)
            elif "tournee" in name:
                cube("Tour bus body",(0,0,.85),(1.75,.68,.85),mats[0],.16)
                for x in (-.62,-.2,.22,.64):
                    cube("Tour bus window",(x,-.35,1.02),(.28,.035,.28),mats[3],.03)
                for x in (-.55,.55):
                    torus("Tour bus wheel",(x,-.05,.3),.18,.07,mats[2],(math.pi/2,0,0))
            else:
                cylinder("Music hall pedestal",(0,0,.24),.72,.28,mats[2])
                cube("Recording console",(0,0,.72),(1.5,.62,.35),mats[0],.08)
                for x in (-.52,.52):
                    cylinder("Studio monitor",(x,.1,1.12),.18,.42,mats[3])
                for x in (-.32,-.1,.1,.32):
                    cube("Studio fader",(x,-.34,.93),(.045,.22,.025),mats[1],.01)
        else:
            # Distinct sculptural award rather than reusing the scene-stage archetype.
            cylinder("Music award pedestal",(0,0,.22),.58,.3,mats[2])
            torus("Music award ring",(0,0,1.0),.55,.12,mats[1])
            sphere("Music award center",(0,0,1.0),(.3,.18,.3),mats[0])
            for x in (-.38,.38):
                cone("Music award flourish",(x,0,1.35),.16,.55,mats[3])

    if not bpy.context.scene.objects:
        sphere("Gift core",(0,0,1),(.6,.6,.6),mats[0])
    # Keep the object centered and avoid oversized floating display bases.
    bpy.ops.object.select_all(action="SELECT")
    for obj in bpy.context.selected_objects:
        obj.select_set(True)
    filepath=os.path.join(OUT,name+".gltf")
    bpy.ops.export_scene.gltf(filepath=filepath, export_format="GLTF_SEPARATE", export_yup=True, export_apply=True, export_normals=True, export_materials="EXPORT")
    return filepath

with open(MANIFEST,"r",encoding="utf-8") as handle:
    catalog=json.load(handle)
generated=0
try:
    for gift in catalog:
        if gift["name"] in SPECIAL:
            continue
        clear_scene()
        build_gift(gift)
        generated+=1
        if generated%25==0:
            print("Blender gift models:",generated,"/ 233",flush=True)
except Exception as exc:
    print("FATAL Blender gift generation error:",repr(exc),flush=True)
    sys.exit(1)
if generated != 233:
    print("FATAL expected 233 Blender models, got",generated,flush=True)
    sys.exit(1)
print("Blender 3D catalog complete:",generated,"generated; 9 handcrafted assets preserved.")
