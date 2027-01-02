# Akash's Island

An interactive 3D portfolio. Setup, structure and features are in `README.md`.

## Prop standard

The finished cabin (`src/game/zones/cabin/`) is the quality bar. Every prop must look like it was
built by the same hands: signs, lamps, bridges, tents, towers, benches, boats, all of it. Put a new
or changed prop next to the cabin before calling it done.

Every prop has:

1. **Real thickness.** Boards, cloth, roofs and panels are solid, with visible edges. No single-sided
   planes standing in for objects.
2. **Bevelled edges.** Nothing ends in a razor-sharp corner. Vary sizes, tilts and gaps slightly, so
   parts look made and not stamped.
3. **PBR textures** at a believable scale: colour, normal, roughness and AO. Grain runs along each
   board. Edges are worn, and wood near the ground is darker and damp.
4. **Snow on upward faces** in winter, with real depth, crumbly edges and sparkle. None underneath or
   on steep sides. It melts away in the other seasons.
5. **Icicles where they make sense:** eaves, ledges and rails that snow melts off. Not on thin poles,
   anything hot, or anything without snow above it.
6. **Contact shadows.** It darkens where parts meet and where it meets the ground, casts a shadow and
   receives them.
7. **A base that sinks into the ground.** Posts and stones carry on below the surface, following the
   slope. Snow or soil gathers round the foot. Nothing rests on top or floats.

**No raw cones, boxes or pyramids.** A bare `<boxGeometry>`, `<coneGeometry>`, `<cylinderGeometry>`
or polyhedron is never a finished prop. Exceptions: physics colliders, light beams, sky, particles,
interface markers, and the farthest level of detail.

## Reuse the cabin's materials

Don't create a new material or download a texture when one of these fits.

| Need | Use |
|---|---|
| Bevelled, textured parts | `Mesher` and `chamfered` in `cabin/Mesher.js`. Set its `surfaceOf` to the one in `cabin/cabin.js`, and add new colours to `SURFACES` there. |
| Wood, painted wood, shingles, stone, brick, iron, brass | `timber` in `cabin/materials.js`, with `WOOD`, `SHAKE`, `STONE`, `METAL` or `BARK` from `world/textures.js` |
| Round timber, rope, logs, turned pots | `rod`, `rope`, `log` and `lathe` in `zones/shapes.js`, with a `mesher` that knows the shared colours |
| Boulders | `rockGeometries` and `rockMaterial` in `zones/Yard.jsx` |
| Snow | `snow` in `cabin/materials.js`, shaped with `buildCap` for flat tops or `drape` for curved ones, in `cabin/snow.js` |
| Cloth | `canvas` in `camp/canvas.js`, with two-sided sheets from `Cloth` in `camp/camp.js` |
| Icicles | `hangIcicles` with `straightEdge` in `cabin/snow.js`, wearing `ice` from `cabin/materials.js` |
| Window glass | `glass` in `cabin/materials.js` |
| Lanterns | `lanternBody` in `cabin/cabin.js`, with the flame and glass from `lamps/flame.js`. Every lantern is this one, scaled. No halo sprites. |
| Lit windows and other glowing shapes | `bulb` or `shaped` in `world/glow.js` |
| Cracked plaster over brick | `plaster` in `cabin/materials.js` (shader in `mill/plaster.js`), as on the windmill |
| Mossy stone | Any stone colour in `mesher`'s extra colours with a paint value above 0, which says how mossy it is |
| Old rock with cracks, lichen, shaded moss and a damp foot | `stoneSkin` in `grove/skin.js`, on shapes from `hew` in `grove/stones.js` |
| Cut limestone: columns, carved tops, mouldings, squared blocks | `turned` and `block` in `ruins/blocks.js`, with `stoneSkin({ built: true })`. `jagged` breaks an end off |
| Ivy | `vine`, `climb` and `hang` in `ruins/ivy.js`, with `leafMaterial` |
| Snow on any lumpy shape | `capOn` in `grove/stones.js` |
| Anything inside the cabin | `surfaceSkin` and `clothSkin` in `cabin/roomSkins.js`, built in `cabin/furnish.js` |
| Clear crystal | `crystalMaterial` in `grove/crystal.js`. It traces light through its own planes, so change the shape there |
| Smooth painted brick | `paintedBrick` in `cabin/materials.js`, as on the lighthouse |

`zones/camp/`, `zones/bridges/`, `zones/lamps/`, `zones/falls/`, `zones/journey/` (carved stones), `zones/grove/` (standing stones and crystal), `zones/ruins/` (temple), `zones/summit/` (cairn and mountain top), `zones/travel/` (office, car and signpost) and `zones/mill/` (windmill) are full worked examples outside the cabin, and `zones/Yard.jsx` (the fence) a small one.

Good to know:

- `timber` and `snow` measure height from the ground, and the snow on it, right below each point. Damp
  wood and contact shade work anywhere on the island with nothing to set.
- Light from a fire or lamp away from the cabin goes in the shaders of what it falls on. `campLight` in
  `world/campfire.js` shows how: snow, ground, rocks, props and the robot all call it.
- Cliffs use `cliffMaterial` in `falls/rock.js`, with blocks from `slab` in `falls/cliffShape.js`. It's laid from world axes, so
  neighbouring blocks match at any size. Ice columns use `columnIce`.
- A new lamp goes in `LAMPS` in `world/lamps.js`. That alone gives it a flame, glass, a warm pool on snow,
  ground, grass, rock and timber, a reflection if it's near water, and a turn at the real lights.
- In shaders, clamp anything before `pow`. One negative turns the whole screen black through the bloom.
- `timber` soaks itself dark near sea level when it stands in the sea. Use `afloat` for anything that
  rides on the water. `waveHeight` in `world/waves.js` gives the height of the waves you can see.
- Foam and reflections of timber over water are worked out in the water's shader, from
  `bridges/frame.js`. A new bridge or pier in `WALKWAYS` gets both once its id is in `decksGLSL`.
- Don't name two files alike apart from capitals (`Boat.jsx`, `boat.js`). Macs can't tell them apart.
- Name tags in the world use `Label` in `zones/Label.jsx`. It keeps them whole, on screen and clear of anything
  with the `hud` class or a `data-cover` attribute, so mark new overlays with one of those.
- Trees are see-through to the camera and clear themselves away from the robot, so their colliders go in `seeThrough`.
- The ground outside winter comes from `freshGround` in `world/ground.js`. `paintGround` in `Terrain.jsx` only shows through
  winter's snow, so changing it changes winter.
- Check phones from a fresh load at 375x812 with touch on. Switching quality after loading isn't the same test:
  whatever high quality switched on stays on, and hides what phones are missing.
- `ice` and `glass` must go on layer `NOT_REFLECTED` (`world/mirror.js`). They read the picture of the
  surroundings, so being in it too makes the browser report a feedback loop.
- Metal only shines at high quality. Phones have no sky for it to reflect, so there it looks painted.

- The sea takes its waves, wash and wet sand from `world/waves.js`, so change them there and the boat follows.
  Foam follows the real outline of the boulders in `SEA_ROCKS` and `RIVER_ROCKS` (`world/seaMaps.js`). Lamps near water shine in
  it by being in `LAMPS` there.
- `env.time` is the clock and `env.solar` is the sun's own time, with sunrise always at 0.25 and sunset at 0.75. Day length
  changes with the season, so anything about light reads `env.solar`, and `clockAt` turns it back into a clock time.
- `env.seasonMix` holds all four seasons and always adds up to 1. A change takes `SEASON_SECONDS`, and the maps fade over the
  same time. New seasonal things grow with `uSpring`, `uSummer`, `uAutumn` or `uSnow`, never switch on. Most live in
  `world/SeasonLife.jsx`. Map colours are `PALETTE` in `ui/Minimap.jsx`.
- Anything the wind carries moves by `uBlown`, the distance blown so far. Multiplying wind by `uTime` throws everything
  sideways whenever the wind changes. A flake's fall speed can't depend on its starting height, or they bunch into layers.
- Fog and the blizzard are painted over the finished frame in `PostEffects.jsx` (`fogged`), from `env.murk` and `env.gale`.
  Trees lean by `uGale`, not a stronger `uWind`, because wind also raises the waves.
- Snowy paths come from `trodden` in `world/trodden.js`. The snow sheet and the ground below both call it, so they always match.
- In winter the names on the weather menu change (`weatherLabel`): rain is Snowfall and a storm is a Blizzard.
- The windmill's sails pass just outside its balcony. Lengthening them, widening the balcony or flattening `HUB.tilt` makes them hit.
  Its yard is laid out in `MILL` in `world/layout.js`, which also keeps the grass and snow off it.
- The grove's crystal lights its surroundings through `groveLight` in `world/lamps.js`, which `campLight` and the grass already call.
  The bare soil under its stones assumes they stay evenly spaced (`GROVE` in `world/layout.js`).
- The temple is laid out in `RUINS` in `world/layout.js`, which its stones, grass, soil and snow all read. The island is raised under it
  (`heightfield.js`), so what grows or settles between the slabs needs nothing special. Its floor is 7 cm above that ground.
- The altar's fire and the grove's crystal share one light, `uGrove`. Each sets it only within `GLOW_REACH`, so a third needs to be 70 m from both.
- The mountain and every steep bank are rock from `Terrain.jsx`, laid from three sides so it can't stretch. Snow on it has a height of its own
  (`CRAG`), so change what `held` adds up to and never fade one into the other.
- Snow lies on the mountain top all year. In shaders use `snowAt(y)` in place of `uSnow` for anything that could stand up there, and
  `lastingSnow` in code. `loftyDepth` in `snowCover.js` is where the wind has stripped it, and has a twin in `fullCover`.
- Gusts up there come from `world/summit.js`: the flag, the sound and the blowing snow all follow `summit.gust`.
- A path marked `late` in `PATHS` doesn't move trees or boulders. An ordinary new path reshuffles the whole island's.
- The project village is driven by `src/data/village.js`. A project listed there gets a building and a keeper and loses its kiosk. A new kind of building
  also needs a plan in `PLANS` (`world/layout.js`) and a model in `zones/village/models.js`, which lists the parts a model returns. `factory.js` and `tailor.js` are the examples.
- A plan's `mown` keeps the grass short that many metres round its building (`mownGrass`). All four village plots are laid out; a fifth needs a new angle in `VILLAGE.plots`.
- What a keeper says comes from the project's entry in `portfolio.js` (`ui/panels/Talk.jsx`), so never write project text anywhere else. What he wears comes from
  `zones/village/kit.js`, and his colours from the `body` and `trim` of `paintRobot`.
- Trees in the village are cleared in `villageGreen`, after everything has been scattered. Clearing them any earlier moves every tree on the island.
- The cabin's room lights itself, in `zones/cabin/indoors.js`. Anything in there wears `indoor(material)`, which shuts out the sky, lanterns and fog and adds
  the fire, two lamps, window light and soft shadows. The sun and moon only get in through `sunGate`. Moving or adding furniture (`furnish.js`) means updating the
  flat plates that cast its shadow there. The robot switches to the same light by himself. None of these are real lights, and nothing outdoors pays for them.
- The room loads only when someone comes within 8 m of the door (`cabin/LazyInterior.jsx`), and is built a step a frame. Stepping inside goes through `enter()` in
  `game/enter.js`, which waits for it. So nothing outside the room may import `furnish.js`, `roomSkins.js` or `HouseInterior.jsx`, or it all comes back to the first load.
- Each piece of furniture has a number and a box in `PIECES` (`furnish.js`), which is how it fades out of the robot's way and glows when he can use it. Its collider goes in
  `FURNITURE` in `AboutHouse.jsx`, which the camera looks past. Walls do stop the camera, which stays low, over his shoulder (`INDOOR` in `FollowCamera.jsx`).
- `camera.inside` is the camera being in the cabin and `player.indoors` the robot. Anything to do with what's seen goes by the camera.
- Its surfaces are in `zones/cabin/roomSkins.js`: `surfaceSkin` wears the same wood, stone and metal as outside plus plaster and leather, and `clothSkin` the tent's
  weave. In `furnish.js`, flat parts go in the `mesher`, round ones in `Smooth` and cloth in `Fabric`, which keeps each down to one mesh. New colours go in `SURFACES`.
- The room is drawn nearest first and before the island (`renderOrder` in `HouseInterior.jsx`). Losing that order costs about 2 ms a frame.
- The room's windows are real openings, so weather must stay out by itself: use `sheltered` in `Weather.jsx`, never hide things while `player.indoors`.
- Occlusion has separate settings for indoors (`INSIDE` in `occlusion.js`).
- Kaanha Travels is a project with a `zone`: it stands at that zone's `site` in `ZONES`, but gets its keeper and conversation like the village's. It's in
  `zones/travel/`, loaded on its own after the island. Its builders are generators, and every `yield` lets a frame go by, so keep one between heavy steps.
- A zone marked `late` in `ZONES` can't reshape ground or move trees elsewhere. `Scatter.jsx` places everything by `heightBefore`, the ground before the travel stop.
- Vehicles come from `buildVehicle` in `travel/vehicle.js`, drawn from a side view, in the robot's paint with `vehicle` set. An alpha of 1 in the colour means rubber.
- In `LAMPS` the posts must stay first, and a building's lamps last: `LampPosts.jsx` pairs posts up by number.
- What a visitor has explored is kept in their browser as `island-progress`, by zone name. Add zones to `ZONE_IDS` freely, but never rename one.
- The factory's signal, the grove's crystal and the altar's fire share `uGrove`. Only one light within 34 m of another may use it.
- Rain all follows `env.rain`. `env.wet` is how soaked surfaces are (seconds) and `env.pool` how full puddles are (minutes to dry). Rings come from
  `dripRings` in `world/rain.js`, which the sea and river use too. They only lean the surface, so never draw them as colour.
- Puddles exist twice: in `ground.js`, and in `splashOn` in `rain.js` so splashes know where they are. Change both together.
- Splashes and drips are one instanced mesh (`world/Splashes.jsx`). A new roof or ledge that drips goes in `SOURCES` there.
- The ground reads the picture of the surroundings, and is in it, so `Reflections.jsx` switches that off while taking it. Anything bright and
  small (fireflies, sparks) must be on layer `NOT_REFLECTED`, or wet floors glare. The ground's shader is at 15 of the 16 textures allowed.
- The robot is made by `npm run build:character`. Never edit the `.glb` by hand. His paint, seams, wear and raindrops are in `player/paint.js`, and wear only
  shows where the script's `wear` option (saved in the colour's alpha) allows it. `player/motion.js` lays springs over his clips, so change the lean, arms and head there.
- Flames, sparks, shimmer and the light on the ground all follow `thrust.power` in `player/thrust.js`.
- Palms grow on the small island only, and pines never do (`onIslet` in `Scatter.jsx`).
- Snow under about 10 cm glows blue in the `snow` material. On something small, scale up `thick` as `stoneCap` does.
- A storm crest passes just under the pier's deck. Raising the waves puts the sea through the planks.

New textures must be CC0 (Poly Haven or ambientCG), packed with `scripts/build-textures.py` and
listed in `public/textures/SOURCES.md`.

## Placing props

- Check `openGround`, `nearWalkway`, `slopeAt` and `waterLevelAt` in `world/heightfield.js`.
- Get ground height from `heightAt`. Add `coverDepth` from `world/snowCover.js` for anything that
  should ride on the snow.
- Keep positions, sizes, colliders and interactions as they are unless asked to change them.

## Lighting and speed

- Add no real-time lights. The limit is what we have: sun or moon, sky, the robot, and three that move to
  the lanterns nearest the visitor. Everything else is worked out in shaders.
- Stone is a warm, neutral grey-brown, and the sky fill in `KEYS` (`environment.js`) stays close to grey. A purple stone or
  a strongly blue fill turns every shaded rock purple. Warm horizons are for dawn and dusk only.
- Keep unlit colours at or below 1, or they blow out to pure white.
- Merge a prop into one mesh per material. Instance anything that repeats.
- Compare frame time before and after, and report it.

## Before calling a prop done

- Look at it close up and from normal play distance, in winter and summer, by day and by night.
- Check that low quality still works.
- Walk into it and use it, to confirm collisions and interactions still work.
- Send before and after screenshots from the same camera.
