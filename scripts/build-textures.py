"""Packs CC0 texture sets into the few WebP files the game loads.

    python3 scripts/build-textures.py <folder with one sub-folder per source>

Sources, all CC0 (see public/textures/SOURCES.md):
    weathered_brown_planks (2K), rough_wood, pine_bark    Poly Haven    Diffuse, nor_gl, Rough, AO .jpg
    Rock020, Metal021, Fabric066, Snow009A, Scratches003  ambientCG     *_1K-JPG_*.jpg
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

SRC, OUT, SIZE = Path(sys.argv[1]), Path(__file__).parent.parent / 'public/textures', 1024
ROWS = 13  # planks in the plank texture

def load(path, mode='RGB'):
    return np.asarray(Image.open(SRC / path).convert(mode), np.float32) / 255

def save(name, a, quality):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))
    im.save(OUT / name, 'WEBP', quality=quality, method=6)
    print(name, im.size, (OUT / name).stat().st_size // 1024, 'KB')

to_linear = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
to_srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-6) ** (1 / 2.4) - .055)

def detail(color, hue=.6):
    """Colour relative to the average, stored around 0.4, so it can tint the model's own colours."""
    c = to_linear(color)
    grey = c.mean(2, keepdims=True)
    c = c / c.mean((0, 1)) * hue + grey / grey.mean() * (1 - hue)
    return to_srgb(np.clip(c * .4, 0, 1))

def resize(a, w, h):
    f = lambda x: np.asarray(Image.fromarray(x).resize((w, h), Image.LANCZOS))
    return f(a) if a.ndim == 2 else np.stack([f(a[..., i]) for i in range(a.shape[2])], 2)

def strips(a):
    """Cuts each plank out from between its gaps, so every modelled board can use a whole one."""
    row, out = a.shape[0] / ROWS, []
    for i in range(ROWS):
        y0, y1 = int((i + .5 + SHIFT) * row - row * .41), int((i + .5 + SHIFT) * row + row * .41)
        out.append(resize(np.take(a, range(y0, y1), 0, mode='wrap'), SIZE, SIZE // ROWS + 1))
    return resize(np.concatenate(out), SIZE, SIZE)

planks = 'weathered_brown_planks/'
# The gaps are the darkest rows in the AO map. Find where they sit.
ao = load(planks + 'AO.jpg', 'L').mean(1)
row = len(ao) / ROWS
phase = min(np.linspace(0, 1, 60, False), key=lambda p: sum(ao[int((i + p) * row) % len(ao)] for i in range(ROWS)))
SHIFT = phase
turn = lambda a: np.rot90(a).copy()  # rough_wood's grain runs up the image. Ours runs along it.
def turn_normal(a):
    b = turn(a)
    return np.stack([1 - b[..., 1], b[..., 0], b[..., 2]], 2)

pack = lambda n, r: np.dstack([n[..., 0], n[..., 1], r])
rock = lambda k, m='RGB': load(f'Rock020/Rock020_1K-JPG_{k}.jpg', m)
save('wood-color.webp', detail(strips(load(planks + 'Diffuse.jpg'))), 82)
save('wood-normal.webp', pack(strips(load(planks + 'nor_gl.jpg')), strips(load(planks + 'Rough.jpg', 'L'))), 84)
save('shake-color.webp', detail(turn(load('rough_wood/Diffuse.jpg'))), 78)
save('shake-normal.webp', pack(turn_normal(load('rough_wood/nor_gl.jpg')), turn(load('rough_wood/Rough.jpg', 'L'))), 80)
save('stone-color.webp', detail(rock('Color')), 72)
save('stone-normal.webp', pack(rock('NormalGL'), rock('Roughness', 'L')), 76)
metal = lambda k, m='RGB': load(f'Metal021/Metal021_1K-JPG_{k}.jpg', m)
save('metal-color.webp', detail(metal('Color'), .85), 76)
save('metal-normal.webp', pack(metal('NormalGL'), metal('Roughness', 'L')), 80)
# This set has no AO map, so wear stands in for it: rust sits in the pits, where metalness is low.
shine = metal('Metalness', 'L')
save('bark-color.webp', detail(turn(load('pine_bark/Diffuse.jpg')), .8), 78)
save('bark-normal.webp', pack(turn_normal(load('pine_bark/nor_gl.jpg')), turn(load('pine_bark/Rough.jpg', 'L'))), 80)
save('metal-mask.webp', np.dstack([.72 + .28 * shine, shine, turn(load('pine_bark/AO.jpg', 'L'))]), 70)
cloth = lambda k, m='RGB': load(f'Fabric066/Fabric066_1K-JPG_{k}.jpg', m)
weave = to_linear(cloth('Color', 'L'))
save('canvas.webp', pack(cloth('NormalGL'), np.clip(weave / weave.mean() * .5, 0, 1)), 80)
save('occlusion.webp', np.dstack([strips(load(planks + 'AO.jpg', 'L')), turn(load('rough_wood/AO.jpg', 'L')), rock('AmbientOcclusion', 'L')]), 72)
snow = lambda k, m='RGB': load(f'Snow009A/Snow009A_1K-JPG_{k}.jpg', m)
save('snow.webp', pack(snow('NormalGL'), snow('Displacement', 'L') * snow('AmbientOcclusion', 'L')), 84)
save('scratches.webp', resize(load('Scratches003/Scratches003_1K-JPG_Opacity.jpg', 'L'), 1024, 1024), 70)
