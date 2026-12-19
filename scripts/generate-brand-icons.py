"""Resize the Kardexia master mark into PWA and favicon sizes.

sharp is not a project dependency. Pillow is available, so this script
keeps the 1024 master composition (centered, uncropped) and downsamples
with Lanczos.
"""

from pathlib import Path

from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "public" / "brand" / "kardexia-icon.png"

OUTPUTS: dict[Path, int] = {
    ROOT / "public" / "icons" / "icon-192.png": 192,
    ROOT / "public" / "icons" / "icon-512.png": 512,
    ROOT / "public" / "apple-touch-icon.png": 180,
    ROOT / "public" / "favicon-32x32.png": 32,
    # Legacy public paths still ship with Vite. Keep them on the new mark.
    ROOT / "public" / "icon-192.png": 192,
    ROOT / "public" / "icon-512.png": 512,
}


def square(master: Image.Image) -> Image.Image:
    if master.width == master.height:
        return master
    side = max(master.size)
    canvas = Image.new("RGBA", (side, side), (16, 20, 16, 255))
    canvas.paste(master, ((side - master.width) // 2, (side - master.height) // 2), master)
    return canvas


def render(master: Image.Image, size: int) -> Image.Image:
    image = master.resize((size, size), Image.Resampling.LANCZOS)
    if size <= 48:
        image = image.filter(ImageFilter.UnsharpMask(radius=0.7, percent=130, threshold=2))
    return image


def main() -> None:
    master = square(Image.open(SOURCE).convert("RGBA"))
    for path, size in OUTPUTS.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        image = render(master, size)
        image.save(path, format="PNG", optimize=True)
        print(f"{path.relative_to(ROOT).as_posix()} {image.size[0]}x{image.size[1]}")


if __name__ == "__main__":
    main()
