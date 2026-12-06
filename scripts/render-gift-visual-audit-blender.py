import os
import sys
from pathlib import Path

# Blender's bundled Python does not always inherit the runner's user site-packages.
# Inject the isolated dependency directory before the glTF importer loads NumPy.
numpy_path = os.environ.get("BLENDER_NUMPY_PATH")
if numpy_path and numpy_path not in sys.path:
    sys.path.insert(0, numpy_path)
print("Moshi audit Python:", sys.version)
print("Moshi audit NumPy path:", numpy_path)

import bpy
import math
from mathutils import Vector

MODEL_DIR = Path("public/gifts/models")
OUTPUT_DIR = Path("/tmp/moshi-gift-renders")
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for datablocks in (bpy.data.meshes, bpy.data.curves, bpy.data.cameras, bpy.data.lights, bpy.data.materials):
        for block in list(datablocks):
            if block.users == 0:
                datablocks.remove(block)

def add_area_light(name, location, energy, size, color):
    data = bpy.data.lights.new(name, type="AREA")
    data.energy = energy
    data.shape = "DISK"
    data.size = size
    data.color = color
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    return obj

def setup_studio(center, radius):
    world = bpy.data.worlds.new("Moshi Studio World") if not bpy.data.worlds else bpy.data.worlds[0]
    bpy.context.scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.018, 0.016, 0.03, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.35

    cam_data = bpy.data.cameras.new("Audit Camera")
    cam = bpy.data.objects.new("Audit Camera", cam_data)
    bpy.context.collection.objects.link(cam)
    cam.location = center + Vector((radius * 2.7, -radius * 3.7, radius * 2.25))
    direction = center - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = radius * 2.65
    bpy.context.scene.camera = cam

    add_area_light("Key softbox", center + Vector((radius*2, -radius*2, radius*3)), 950, radius*2.2, (1.0, .88, .78))
    add_area_light("Fill softbox", center + Vector((-radius*2, -radius, radius*1.4)), 650, radius*2.5, (.62, .72, 1.0))
    add_area_light("Rim softbox", center + Vector((0, radius*2, radius*2.5)), 1100, radius*1.8, (1.0, .55, .82))

def render_one(path):
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=str(path))
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    if not meshes:
        raise RuntimeError("No mesh objects imported")
    corners = [obj.matrix_world @ Vector(corner) for obj in meshes for corner in obj.bound_box]
    mins = Vector((min(v.x for v in corners), min(v.y for v in corners), min(v.z for v in corners)))
    maxs = Vector((max(v.x for v in corners), max(v.y for v in corners), max(v.z for v in corners)))
    center = (mins + maxs) * .5
    radius = max((maxs - mins).length * .5, .5)
    setup_studio(center, radius)

    scene = bpy.context.scene
    # Workbench renders are deterministic and much faster on CPU-only CI runners.
    # Material colors and silhouette details remain visible for visual curation.
    scene.render.engine = "BLENDER_WORKBENCH"
    shading = scene.display.shading
    shading.light = "STUDIO"
    shading.color_type = "MATERIAL"
    shading.show_shadows = True
    shading.show_cavity = True
    shading.cavity_type = "BOTH"
    shading.background_type = "WORLD"
    shading.studiolight_rotate_z = math.radians(25)
    shading.studiolight_intensity = 0.8
    shading.show_specular_highlight = True
    scene.render.resolution_x = 256
    scene.render.resolution_y = 256
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.film_transparent = False
    scene.render.filepath = str(OUTPUT_DIR / (path.stem + ".png"))
    bpy.ops.render.render(write_still=True)

files = sorted(MODEL_DIR.glob("*.gltf"))
if len(files) != 242:
    raise SystemExit(f"Expected 242 glTF models, found {len(files)}")
errors = []
for index, path in enumerate(files, 1):
    try:
        render_one(path)
    except Exception as exc:
        errors.append(f"{path.name}: {exc}")
    if index % 20 == 0:
        print(f"Rendered {index}/{len(files)} gift models", flush=True)
(OUTPUT_DIR / "render-errors.txt").write_text("\n".join(errors) if errors else "Aucune erreur de rendu Blender.")
print(f"Blender studio render complete: {len(files)} models, errors={len(errors)}")
if errors:
    raise SystemExit("\n".join(errors[:20]))
