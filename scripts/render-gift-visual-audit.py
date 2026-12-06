from pathlib import Path
import math, re
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from mpl_toolkits.mplot3d.art3d import Poly3DCollection
import numpy as np
import trimesh

ROOT = Path("public/gifts/models")
OUT = Path("artifacts/gift-visual-audit")
OUT.mkdir(parents=True, exist_ok=True)
files = sorted(ROOT.glob("*.gltf"))
if len(files) != 242:
    raise SystemExit(f"Expected 242 models, got {len(files)}")

def load_mesh(path):
    scene = trimesh.load(path, force="scene", process=False)
    if isinstance(scene, trimesh.Trimesh):
        mesh = scene
    else:
        mesh = scene.dump(concatenate=True)
    if not isinstance(mesh, trimesh.Trimesh) or len(mesh.faces) == 0:
        raise ValueError("empty mesh")
    mesh.remove_unreferenced_vertices()
    return mesh

errors=[]
groups={}
for path in files:
    category=path.name.split("-")[0]
    groups.setdefault(category,[]).append(path)

for category, group in sorted(groups.items()):
    group=sorted(group)
    cols=4
    rows=math.ceil(len(group)/cols)
    fig=plt.figure(figsize=(cols*3.1, rows*3.2), facecolor="#111118")
    for idx,path in enumerate(group):
        ax=fig.add_subplot(rows,cols,idx+1,projection="3d")
        ax.set_facecolor("#111118")
        try:
            mesh=load_mesh(path)
            # glTF is Y-up; Matplotlib is Z-up. Re-map axes for upright previews.
            verts=mesh.vertices[:, [0, 2, 1]]
            faces=mesh.faces
            # Keep preview responsive while preserving overall silhouette.
            if len(faces)>6000:
                step=max(1,len(faces)//6000)
                faces=faces[::step]
            # Preserve the actual glTF material colors in the contact sheet.
            face_colors=np.asarray(mesh.visual.face_colors) if hasattr(mesh.visual,"face_colors") else np.empty((0,4))
            if len(face_colors)==len(mesh.faces):
                if len(faces)!=len(mesh.faces):
                    face_colors=face_colors[::max(1,len(mesh.faces)//len(faces))][:len(faces)]
                face_colors=np.clip(face_colors.astype(float)/255.0,0,1)
                face_colors[:,3]=np.maximum(face_colors[:,3],0.88)
            else:
                face_colors=(0.72,0.57,0.83,0.95)
            poly=Poly3DCollection(verts[faces], linewidths=0.08, edgecolors=(0.12,0.10,0.16,0.38), facecolors=face_colors)
            ax.add_collection3d(poly)
            bounds=np.array([verts.min(axis=0), verts.max(axis=0)])
            center=bounds.mean(axis=0)
            radius=max((bounds[1]-bounds[0]).max()/2,0.5)
            ax.set_xlim(center[0]-radius,center[0]+radius)
            ax.set_ylim(center[1]-radius,center[1]+radius)
            ax.set_zlim(center[2]-radius,center[2]+radius)
            ax.set_box_aspect((1,1,1))
            ax.view_init(elev=22,azim=-55)
            ax.set_axis_off()
            title=path.stem.split("-",2)[-1].replace("-"," ")
            ax.set_title(title[:28],color="white",fontsize=7,pad=1)
        except Exception as exc:
            errors.append(f"{path.name}: {exc}")
            ax.text2D(.1,.5,"RENDER ERROR",transform=ax.transAxes,color="red")
            ax.set_axis_off()
    fig.suptitle(f"MOSHI · {category.upper()} · {len(group)} modèles",color="white",fontsize=16)
    fig.tight_layout(rect=[0,0,1,.97])
    fig.savefig(OUT/f"{category}.png",dpi=110,facecolor=fig.get_facecolor())
    plt.close(fig)

(OUT/"render-errors.txt").write_text("\n".join(errors) if errors else "Aucune erreur de chargement/rendu.")
print(f"Rendered {len(files)} models across {len(groups)} categories; errors={len(errors)}")
if errors:
    raise SystemExit("\n".join(errors[:20]))
