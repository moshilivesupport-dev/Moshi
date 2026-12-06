from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import math

MODEL_DIR = Path("public/gifts/models")
RENDER_DIR = Path("/tmp/moshi-gift-renders")
OUT = Path("artifacts/gift-visual-audit")
OUT.mkdir(parents=True, exist_ok=True)

files = sorted(MODEL_DIR.glob("*.gltf"))
if len(files) != 242:
    raise SystemExit(f"Expected 242 models, got {len(files)}")

groups = {}
for path in files:
    category = path.name.split("-")[0]
    groups.setdefault(category, []).append(path)

font = ImageFont.load_default()
errors = []
for category, group in sorted(groups.items()):
    cols = 4
    cell_w, image_h, label_h = 360, 340, 34
    rows = math.ceil(len(group) / cols)
    sheet = Image.new("RGB", (cols * cell_w, rows * (image_h + label_h) + 58), (17, 17, 24))
    draw = ImageDraw.Draw(sheet)
    heading = f"MOSHI  |  {category.upper()}  |  {len(group)} cadeaux"
    draw.text((18, 16), heading, fill=(245, 242, 250), font=font)
    for index, path in enumerate(sorted(group)):
        x = (index % cols) * cell_w
        y = 52 + (index // cols) * (image_h + label_h)
        render_path = RENDER_DIR / (path.stem + ".png")
        if not render_path.exists():
            errors.append(f"{path.name}: missing Blender render")
            draw.text((x + 18, y + 150), "RENDU MANQUANT", fill=(255, 80, 80), font=font)
        else:
            with Image.open(render_path) as source:
                thumb = source.convert("RGB")
                thumb.thumbnail((cell_w - 24, image_h - 16), Image.Resampling.LANCZOS)
                px = x + (cell_w - thumb.width) // 2
                py = y + (image_h - thumb.height) // 2
                sheet.paste(thumb, (px, py))
        label = path.stem.split("-", 2)[-1].replace("-", " ")
        draw.text((x + 12, y + image_h + 8), label[:48], fill=(230, 224, 238), font=font)
    sheet.save(OUT / f"{category}.png", optimize=True)

blender_errors = RENDER_DIR / "render-errors.txt"
if blender_errors.exists():
    errors_text = blender_errors.read_text().strip()
    if errors_text != "Aucune erreur de rendu Blender.":
        errors.extend(errors_text.splitlines())
(OUT / "render-errors.txt").write_text("\n".join(errors) if errors else "Aucune erreur de chargement/rendu Blender.")
print(f"Rendered visual audit sheets for {len(files)} models across {len(groups)} groups; errors={len(errors)}")
if errors:
    raise SystemExit("\n".join(errors[:30]))
