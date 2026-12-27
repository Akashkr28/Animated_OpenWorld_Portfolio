"""Packs the ground's textures: grass, clover, soil, path dirt, sand and shells.

    python3 scripts/build-ground.py <folder with one sub-folder per source>

Sources, all CC0 (see public/textures/SOURCES.md):
    Grass005                                              ambientCG     *_1K-JPG_*.jpg
    dirt, gravelly_sand, damp_beach_sand, shell_floor_01  Poly Haven    Diffuse, nor_gl, Rough, Displacement .jpg
Clover is drawn here, one leaf at a time.

`ground-*-color` is colour relative to its own average, so the game sets the tone. `ground-*-detail` has
the normal map in red and green, height in blue. The height decides which layer shows where two meet.
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

SRC, OUT, SIZE = Path(sys.argv[1]), Path(__file__).parent.parent / 'public/textures', 1024
def load(path, mode='RGB'): return np.asarray(Image.open(SRC / path).convert(mode).resize((SIZE, SIZE), Image.LANCZOS), np.float32) / 255
to_linear = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
to_srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-6) ** (1 / 2.4) - .055)

def blur(a, r):
    """Wrapping blur, so tiles still meet."""
    f = np.fft.rfft2(a); y = np.fft.fftfreq(SIZE)[:, None]; x = np.fft.rfftfreq(SIZE)[None]
    return np.fft.irfft2(f * np.exp(-2 * (np.pi * r) ** 2 * (x * x + y * y)), (SIZE, SIZE)).astype(np.float32)

def relative(color, hue):
    c = to_linear(color)
    # Broad light and dark patches are what give a repeat away, so they're evened out first.
    grey = c.mean(2)
    c = c / (blur(grey, 90) / grey.mean())[..., None]
    grey = c.mean(2, keepdims=True)
    c = c / c.mean((0, 1)) * hue + grey / grey.mean() * (1 - hue)
    return to_srgb(np.clip(c * .4, 0, 1))

def level(h):
    h = h - blur(h, 90)
    lo, hi = np.percentile(h, [2, 98])
    return np.clip((h - lo) / (hi - lo), 0, 1)

def save(name, color, normal, height, hue=.7, quality=(62, 60)):
    for kind, a, q in [('color', relative(color, hue), quality[0]), ('detail', np.dstack([normal[..., 0], normal[..., 1], level(height)]), quality[1])]:
        path = OUT / f'ground-{name}-{kind}.webp'
        Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(path, 'WEBP', quality=q, method=6)
        print(path.name, path.stat().st_size // 1024, 'KB')

def clover():
    """Three round leaflets to a leaf, each with a pale chevron, laid over one another from the bottom up."""
    rand = np.random.default_rng(5)
    color = np.zeros((SIZE, SIZE, 3), np.float32) + to_srgb(np.array([.02, .045, .012]))
    height = np.zeros((SIZE, SIZE), np.float32)
    count = 2300
    for n in range(count):
        depth = n / count
        cx, cy, turn, size = rand.random() * SIZE, rand.random() * SIZE, rand.random() * 6.28, 17 + rand.random() * 15
        tone = (.45 + depth * .75) * (.85 + rand.random() * .3)
        lean = rand.random(2) * .5 - .25
        for k in range(3):
            a = turn + k * 2.094 + (rand.random() - .5) * .2
            mx, my, r = cx + np.cos(a) * size * .82, cy + np.sin(a) * size * .82, size * .92
            xs, ys = np.arange(int(mx - r) - 1, int(mx + r) + 2), np.arange(int(my - r) - 1, int(my + r) + 2)
            X, Y = np.meshgrid(xs - mx, ys - my)
            u, v = (X * np.cos(a) + Y * np.sin(a)) / r, (-X * np.sin(a) + Y * np.cos(a)) / r
            # An egg shape, notched at the tip.
            edge = np.sqrt((u * 1.02) ** 2 + (v * (1.12 - u * .22)) ** 2) + .16 * np.exp(-(v / .16) ** 2) * np.clip(u, 0, 1)
            inside = np.clip((.93 - edge) * r * .6, 0, 1)
            vein = np.exp(-(v / .05) ** 2) * .5
            mark = np.exp(-((u + .05 + abs(v) * .75 - .12) / .15) ** 2) * (edge < .8)
            green = np.stack([.085 + mark * .05, .27 + mark * .09, .05 + mark * .035], 2) * (tone * (1 - .25 * vein) * (.82 + .25 * (1 - edge)))[..., None]
            iy, ix = np.ix_(ys % SIZE, xs % SIZE)
            under = to_linear(color[iy, ix]) * (1 - .45 * np.clip(1.25 - edge, 0, 1)[..., None] * (1 - inside[..., None])) # a soft shade round each leaf
            color[iy, ix] = to_srgb(under * (1 - inside[..., None]) + green * inside[..., None])
            tall = depth * .75 + .25 * (1 - edge ** 2) - vein * .05 + (X * lean[0] + Y * lean[1]) / r * .12
            height[iy, ix] = height[iy, ix] * (1 - inside) + tall * inside
    h = blur(height, 1.2) * 26
    dx, dy = np.roll(h, -1, 1) - np.roll(h, 1, 1), np.roll(h, -1, 0) - np.roll(h, 1, 0)
    n = np.dstack([-dx, dy, np.full_like(h, 2.)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return color, n * .5 + .5, height

g = lambda k, m='RGB': load(f'Grass005/Grass005_1K-JPG_{k}.jpg', m)
save('grass', g('Color'), g('NormalGL'), g('Displacement', 'L'))
save('clover', *clover(), hue=.75)
for name, folder, hue in [('soil', 'dirt', .6), ('path', 'gravelly_sand', .75), ('sand', 'damp_beach_sand', .6), ('shell', 'shell_floor_01', .9)]:
    save(name, load(f'{folder}/Diffuse.jpg'), load(f'{folder}/nor_gl.jpg'), load(f'{folder}/Displacement.jpg', 'L'), hue=hue)
