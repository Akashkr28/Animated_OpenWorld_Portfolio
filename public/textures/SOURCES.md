# Texture sources

All CC0 (public domain). Packed by `scripts/build-textures.py`.

| Files here | Source | Used for |
|---|---|---|
| `wood-*` | [Weathered Brown Planks](https://polyhaven.com/a/weathered_brown_planks), Poly Haven (Dimitrios Savva, Rico Cilliers), 2K | Boards, beams, shutters, door |
| `shake-*` | [Rough Wood](https://polyhaven.com/a/rough_wood), Poly Haven (Rob Tuytel), 1K | Shingles, firewood |
| `stone-*` | [Rock020](https://ambientcg.com/a/Rock020), ambientCG, 1K | Stone base, steps, bricks |
| `bark-*` | [Pine Bark](https://polyhaven.com/a/pine_bark), Poly Haven (Dimitrios Savva), 1K | Logs and firewood |
| `canvas.webp` | [Fabric066](https://ambientcg.com/a/Fabric066), ambientCG, 1K | Tent, sleeping bag, the cabin's curtains, rug and bedding |
| `metal-*` | [Metal021](https://ambientcg.com/a/Metal021), ambientCG, 1K | Iron and brass |
| `snow.webp` | [Snow009A](https://ambientcg.com/a/Snow009A), ambientCG, 1K | All snow, window frost |
| `scratches.webp` | [Scratches003](https://ambientcg.com/a/Scratches003), ambientCG, 1K | The robot, window frost |
| `ground-grass-*` | [Grass005](https://ambientcg.com/a/Grass005), ambientCG, 1K | Lawn |
| `ground-clover-*` | Drawn by `scripts/build-ground.py` | Clover patches |
| `ground-soil-*` | [Dirt](https://polyhaven.com/a/dirt), Poly Haven, 1K | Bare earth |
| `ground-path-*` | [Gravelly Sand](https://polyhaven.com/a/gravelly_sand), Poly Haven, 1K | Paths |
| `ground-sand-*` | [Damp Beach Sand](https://polyhaven.com/a/damp_beach_sand), Poly Haven, 1K | Beaches |
| `ground-shell-*` | [Shell Floor 01](https://polyhaven.com/a/shell_floor_01), Poly Haven, 1K | Tide line |

The `ground-*` files are packed by `scripts/build-ground.py`. Their `-detail` files hold the normal map in red
and green and height in blue.

`*-color` is colour, and `*-normal` holds the normal map in red and green and roughness in blue.
`occlusion.webp` holds the AO of wood, shake and stone in its three channels. `metal-mask.webp` holds
the metal's shade in red (worked out from its rust, because that set has no AO map), its metalness in
green, and the bark's AO in blue. `snow.webp` has the normal map in red and green, and height times AO
in blue. `canvas.webp` has the normal map in red and green, and the weave's brightness in blue.
