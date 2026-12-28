# Akash's Island

An interactive 3D portfolio. A friendly guide robot leads visitors around an open-world island to read about Akash Kumar Singh, or skip to a normal scrolling page with the same content.

Built with React, Vite, Three.js (`@react-three/fiber`, `drei`), Rapier physics, Zustand, Framer Motion and Tailwind CSS.

## Setup and run

Requires Node 20 or newer.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/
npm run preview    # serve the production build
```

Useful URLs:

| URL | Result |
|---|---|
| `/` | Island, or classic view on low-end devices |
| `/#island` | Forces the island on a device that would auto-switch |
| `/#classic` | Forces the classic page |

## Editing your content

Everything visitors read is in [`src/data/portfolio.js`](src/data/portfolio.js): bio, education, skills, projects, milestones and contact links. Both views read from it.

- **Add a project:** add an entry to `projects`. A pedestal appears on the gallery arc automatically.
- **Add a milestone:** add an entry to `milestones`. Stones re-space along the road automatically, and each new one gets its own shape and carved number (`zones/journey/standingStone.js`).
- **Hide a link:** set a project's `github` or `demo` to `null`.
- **Use real screenshots:** put images in `public/projects/` and update each project's `image` and `imageAlt`. The current images are placeholder illustrations.

- **Update your resume:** replace the PDF in `public/resume/`. If the filename changes, update `contact.resume`.
- **Rename a hidden place:** edit `discoveries`. Each key must match a landmark `id` in `src/game/world/layout.js`.

## The living world

Beyond the six portfolio zones there's a wider island with a mountain, a river and waterfall, trails, bridges and eight hidden places to discover.

- **Arrival:** the first visit of the day opens with the robot falling through the sky like a comet and landing on the plaza. Any click, tap or key skips it, and it never plays with reduced motion on. Tune the flight paths and timing in `Arrival.jsx`.
- **Greeting:** when the island opens, the robot turns to the visitor, waves with happy eyes and says a greeting for their local time. `G` waves again. Edit the wording in `greetings` in `portfolio.js`.
- **Day and night:** the island starts at the visitor's real time of day, then one day lasts 6 minutes (`DAY_SECONDS` in `environment.js`). The sun and moon move across the sky, stars come out, lanterns light up and the lighthouse beam switches on.
- **Weather:** clear, cloudy, windy, rain, storm and fog change on their own every 1–2.5 minutes, or from the HUD. Add or tune a state in `WEATHER` in `environment.js`. A rainbow can follow the rain, and storms bring lightning. Rain slants with the wind, soaks and darkens the ground, and fills puddles that reflect the sky. In winter, rain falls as snow and a storm becomes a blizzard with driving snow, bending trees and very little to see by. Fog lies thick on the ground and hides the distance. Snowy paths show footprints, slush and a dirt track down the middle.
- **Wind:** one wind value drives gusts rolling through trees and grass, drifting leaves, air streaks, flags, the windmill, cloud speed and wave height.
- **Grass:** `Grass.jsx` grows a thick meadow only around the robot, reusing ground cells as it walks. Blades catch the same gusts as the trees and part around the robot. Density is set in `SIZES`, with a lighter version on phones and low quality.
- **Trees:** trunks lean with gusts, branches swing on their own beat and leaves shiver (`addTreeSway` in `uniforms.js`). Sunlight glows through the leaves, and petals and leaves fall from the trees (`FallingLeaves.jsx`).
- **Picture:** `PostEffects.jsx` adds film-style colour handling, a colour mood for each time of day, soft glow on lamps, flames and the robot's lights, and a light vignette, and low mist that gathers in the distance around dawn and after dark. Phones and low quality skip the glow and edge smoothing. Lamps that brighten at night use `bulb()` from `glow.js`.
- **Interface:** the game-style look comes from a small kit in `index.css` (`.hud` panels, `.hud-icon`, `.btn-primary`, `.meter`, `.chip`, `.keycap`) and the line icons in `src/ui/icons.jsx`. The classic page uses the same pieces.
- **Find me online:** stone monuments for LinkedIn, GitHub, email and the resume stand in a circle beside the Contact Tower (`SocialStones.jsx`). Pressing E opens the link. Add a profile to `socialStones` in `layout.js` and a logo shape to `LOGOS`.
- **Seasons:** the island starts in the visitor's real season (northern hemisphere) and the HUD dial changes it, blending over about 3.6 seconds (`SEASON_SECONDS`). Spring is pale green, with blossom, fallen petals, drifts of flowers, puddles and butterflies. Summer is deep green, with tall grass, a stronger sun and fireflies at night. Autumn has orange and red trees, dry grass, mushrooms, low mist and leaf piles that scatter as you run through. Winter brings snow, frosted plants and ice along the river. Summer days last about 16 hours of the clock and winter days about 8. The minimap and world map change colour too. See `world/SeasonLife.jsx`, `environment.js` and `uniforms.js`.
- **Cabin:** the About house is built in code in `src/game/zones/cabin/`: `cabin.js` for timber, roof, windows and porch, `snow.js` for the winter layer, and `materials.js` for its warm window light. Its walls match the colliders in `AboutHouse.jsx`, so keep `HOUSE` in `layout.js` as the single source for size and position.
- **Cabin life** (`zones/cabin/life.js`, `CabinLife.jsx`): a swaying lantern, a door that opens as the robot nears, chimney smoke, firelight, someone passing the curtains, and snow sliding off the roof. No extra real-time lights: `materials.js` works out the window, door and lantern light only on the cabin and the ground around it.
- **Night light:** surfaces use physically based materials with ACES film tone mapping. One moon stays north of the cabin and plaza (`placeSun` in `environment.js`) so shadows fall toward the viewer. `SkyLight.jsx` bakes an HDR sky for the fill, `occlusion.js` darkens creases, and the island's only point light is the robot's jets.
- **Surface textures:** CC0 sets from Poly Haven and ambientCG, listed in `public/textures/SOURCES.md` and packed by `scripts/build-textures.py`. `world/textures.js` loads them in the background. `cabin/Mesher.js` maps each board along its own grain. `world/Reflections.jsx` takes the small picture of the surroundings that the robot, windows and icicles reflect.
- **Placing things:** use `openGround`, `nearWalkway` and `slopeAt` from `world/heightfield.js` before putting anything on the island, so it can't grow through a bridge, stand in water or float off a cliff. Trail lamps come ready-placed from `TRAIL_LAMPS`. Keep unlit colours at or below 1, or they blow out to white.
- **Ground:** `world/ground.js` works out lawn, clover, soil, paths, paving and beach per pixel, for every season but winter. Paved areas and their stone are `FLOORS` in `layout.js`. `Beach.jsx` scatters the shells and pebbles.
- **Winter ground:** `world/snowCover.js` decides how deep the snow lies (drifts, cleared paths, river), for both the shader and the robot. `SnowGround.jsx` draws it around the visitor. Movement still uses the plain terrain underneath.
- **Pines:** `world/pines.js` builds five kinds at three levels of detail, and `PineForest.jsx` swaps them by distance. The bands around the cabin are set in `Scatter.jsx`. The fence, rocks, dry grass and twigs are in `zones/Yard.jsx`.
- **Kaanha Travels:** `zones/travel/` builds the office, the car, the tempo traveller and the signpost, in a file of its own that loads after the island. Its text and links come from the `kaanha` project in `portfolio.js`.
- **Campsite:** `zones/camp/` builds the tent, fire, log seat, kettle, mug and firewood. Its position and size are `CAMP` in `layout.js`. Heavy rain puts the fire out until it passes.
- **Lamps and lighthouse:** `LAMPS` in `world/lamps.js` lists every lantern and works out the light they cast. `zones/lamps/` builds the posts, the lantern tower and the lighthouse with its beam. The three lamps nearest the visitor also get real lights at high quality.
- **Waterfall and river:** `zones/falls/` builds the cliff, the ice and the falling sheets, all placed in the frame in `place.js`. `RIVER_ROCKS` in `world/seaMaps.js` lists the boulders, and the river's foam follows their real outlines.
- **Bridges and pier:** `zones/bridges/` builds all three from `WALKWAYS` in `heightfield.js`, along with the rowing boat and the flags. Only the plain blocks in `Walkway.jsx` can be stood on, so the look never changes the path.
- **Light:** a warm sun that stays low (`placeSun` in `environment.js`), a cooler, weaker sky fill, and an environment map baked from the live sky (`SkyLight.jsx`, high quality only). `KEYS` sets `sunI` against `skyI`: that gap is what separates light sides from dark ones. Shadows follow the player on the shadow map's own grid and refresh every second frame.
- **Water:** the sea uses Gerstner waves with depth-based colour, sky reflections, sun glitter, caustics, whitecaps and shore foam. The river flows downhill along its bed, faster in mid-channel and white on the falls.
- **Trees:** pines, oaks, cherry blossoms and palms are generated in `src/game/world/trees.js` from one painted texture atlas, so they add nothing to the download. Foliage between the camera and the character dissolves so the forest stays playable.
- **Small screens:** on phones the map, time and progress are icons that open one at a time (`PocketHud` in `ui/Hud.jsx`).
- **HUD controls:** visitors can click the clock to skip through the day and click Weather to change it.

`layout.js` holds the trail, river and landmark positions, and the terrain shapes itself around them.

## Contact form

The form uses [EmailJS](https://www.emailjs.com). Until it's configured, the button opens the visitor's mail app with the message filled in.

1. Create a free EmailJS account, add an email service and create a template.
2. Use `{{from_name}}`, `{{reply_to}}` and `{{message}}` in the template.
3. Copy `.env.example` to `.env.local` and fill in the three keys.
4. Add the same three variables in Vercel under Project Settings → Environment Variables.

## Deploy to Vercel

1. Push this folder to a GitHub repository.
2. In Vercel, choose **Add New → Project** and import the repository. Vercel detects Vite, so the defaults work (`npm run build`, output `dist`).
3. Add the EmailJS variables if you use them, then deploy.

Or from the command line:

```bash
npx vercel --prod
```

## Swapping the character

The default character is an original hovering robot generated by `scripts/build-character.mjs`, so it's free to use. To restyle it, change the palette in the `C` object at the top of that file (shell, accent, visor and so on), then run `npm run build:character`.

To use a different model:

1. Get a rigged GLB with idle, walk, run and jump clips (and ideally a wave):
   - [Quaternius](https://quaternius.com): free CC0 animated characters, the easiest drop-in.
   - [Kenney](https://kenney.nl/assets): free CC0 assets, including animated characters.
   - [Mixamo](https://www.mixamo.com): free rigs and animations with an Adobe account. Export FBX and convert to GLB, for example in Blender. Check the licence terms for your use.
2. Compress it:

   ```bash
   npx @gltf-transform/cli meshopt input.glb public/models/character.glb
   ```

3. Update [`src/game/player/characterConfig.js`](src/game/player/characterConfig.js) with the file's `url`, `scale`, `rotationY` and clip names. A wave clip is optional; without one, the character stands idle during the greeting. The character should be about 1.8 units tall with its feet at y = 0.

## Project structure

```
scripts/build-character.mjs   Generates the rigged, animated character GLB
src/
  data/portfolio.js           All site content
  store/useGameStore.js       Game state: panels, visited zones, milestones
  game/
    GameCanvas.jsx            Canvas, physics world and scene assembly
    Systems.jsx               Proximity checks for prompts, zones and milestones
    teleport.js               Minimap travel
    player/                   Controller, camera, input, model, dust, shadow
    world/                    Layout, terrain, environment, water, river, sky, weather, scenery
    zones/                    One component per zone, landmarks, and the shared ZoneMarker
  ui/                         HUD, loading screen, panels, minimap, joystick
  classic/ClassicView.jsx     Scrollable fallback page
  lib/                        Audio, contact form, device detection
```

Zone positions, paths and pedestal layout are in `src/game/world/layout.js`. The terrain is shaped around them automatically.

## Controls

| Action | Desktop | Mobile |
|---|---|---|
| Move | WASD or arrow keys | Joystick |
| Run | Hold Shift | Push the joystick to its edge |
| Jump | Space | Jump button |
| Interact | E | Interact button, or tap the prompt |
| Look | Drag the mouse, scroll to zoom | Swipe |
| Close a panel | Esc or ✕ | ✕ |
| World map | M, or the World map button | World map button |
| Wave | G | Not available |

## Accessibility and fallbacks

- The classic view is available from the loading screen and the HUD. It opens automatically without WebGL, with software rendering, on devices with 2 or fewer CPU cores or 2 GB or less memory, with data saver on, or if the 3D scene crashes or loses its GPU context.
- Panels trap focus, return it on close, and close with Esc.
- Minimap destinations are keyboard-focusable buttons.
- With `prefers-reduced-motion`, camera lag, wind, waves, birds, the day cycle, automatic weather, lightning flashes and confetti are turned off.

## The house

The About zone is a real room. The door opens as you approach, and the door wall hides while you're inside so the camera can look in from the porch. Rain stops at the roof and outdoor sound is muffled by the walls.

- Laptop: the About panel.
- Bed: sleep until morning.
- Bookshelf: skills.
- Certificate: education and certification.

Furniture positions live in `ROOM` in `src/game/world/layout.js`.

## Visitor bots and the guestbook

Visitors can leave their name when they arrive. Their bot stays where they last stood for 24 hours, and their name stays on the board by the plaza for good. The board also counts everyone who visited, signed or not.

This needs a database. On Vercel, connect Upstash Redis in the Storage tab, which sets the environment variables. Until then, or whenever the database can't be reached, the feature hides itself in production and the reason goes to the function's log. During local development it uses memory, which empties when the dev server restarts.

No IP addresses are stored, and browsers are only known by a random id. Names are filtered in `api/_lib/names.js`, but no filter is perfect, so check the board now and then.

To remove a name, set `VISITORS_ADMIN_KEY` in Vercel, then run:

```bash
curl -X DELETE https://your-site.vercel.app/api/visitors -H "x-admin-key: YOUR_KEY" -d '{"name":"The name"}'
```
