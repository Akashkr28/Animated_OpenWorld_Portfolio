# The Island: design brief

**Project:** an interactive 3D portfolio for Akash Kumar Singh, full-stack developer and MCA (AI & ML) student
**Live:** https://animated-openworld-portfolio.vercel.app

---

## 1. The idea in one line

A small island you explore with a friendly robot guide, where every place you visit tells part of my story: who I am, what I've built, how I got here and where to find me.

## 2. Why an island

Most portfolios are a page you scroll past. This one is a place you spend time in. The island gives the work a sense of journey that suits my own path, from commerce and accounting to software. It also shows, without saying so, the skills a recruiter is checking for: real-time 3D, performance work, interface design, accessibility and shipping a finished product.

**The feeling to aim for:** calm, warm and a little playful. A small world that's pleasant to wander, not a game that demands skill.

## 3. Audience and goals

| Who | What they need | How the island serves them |
|---|---|---|
| **Recruiters and hiring managers** | My skills, projects and contact details in under a minute | Clear zone signs, the world map, a one-click resume and a **Classic view** that skips the 3D entirely |
| **Developers and technical leads** | Evidence of craft | Shaders, physics, post-processing, seasons, a live guestbook, all running smoothly in a browser |
| **Anyone curious** | Something delightful to explore | Hidden places, weather, day and night, and a robot that waves back |

**Success means:** a visitor finds my projects and contact details without help, remembers the site, and either gets in touch or downloads my resume.

## 4. The first 30 seconds

1. **Loading:** my name, a short tip and a progress bar on a warm night-sky background.
2. **Arrival:** the island appears from high above, at the visitor's real time of day. The robot falls like a comet, brakes with its jets and lands on the plaza in a puff of dust.
3. **Greeting:** the camera settles behind the robot, which turns, waves and says hello for the visitor's time of day.
4. **Learning the controls:** keycaps set into the plaza floor (W A S D, Shift, Space, E, M and G) light up in turn, then glow as the visitor presses them.
5. **Invitation:** a few seconds later, an optional prompt invites the visitor to leave their name in the guestbook.

The arrival plays once a day per browser, any key or tap skips it, and it never plays when the visitor has asked their device to reduce motion.

## 5. The world

| Place | Purpose | Signature detail |
|---|---|---|
| **Welcome Plaza** | Arrival, greeting and controls | Paved rings, lanterns, the welcome sign and the guestbook board |
| **About Me** | Who I am | A small house to walk into, with a laptop, a bookshelf of skills, a framed certificate and a bed that sleeps until morning |
| **Projects Gallery** | My work | A floating screen above each pedestal shows the project's real screenshot and turns to face the visitor |
| **Kaanha Travels** | My major client project | A roadside travel office with a car, a tempo traveller, a signpost and a robot guide to talk to |
| **Journey Path** | My story | Seven stones along a winding trail, each unrolling a parchment scroll as you pass |
| **Contact Tower** | Getting in touch | A lit tower and a mailbox that opens the contact form |
| **Find me online** | My profiles | LinkedIn, GitHub, email and resume, each carved as a stone monument; pressing E opens the link |

**Beyond the zones:** a mountain, a river with a waterfall, bridges, a windmill and a lighthouse, plus **eight hidden places** to discover: Cloudtop Summit, Silver Falls, Meadow Windmill, Whispering Grove, Forgotten Ruins, Campfire Cove, Sunset Pier and Lantern Isle.

**Visitors leave a mark:** anyone can sign the guestbook. Their name stays on the board, and their own small robot wanders the island for 24 hours with their name above it.

## 6. The guide

A small, round, hovering robot with a dark visor and glowing cyan eyes, coral and teal trim, and jets instead of feet.

- **Personality:** curious, warm and a little shy. It waves hello, mutters to itself when left alone and looks happy when you find something.
- **Movement:** it floats rather than walks, bobbing gently and leaning into turns. It hovers over water instead of swimming.
- **Voice:** short synthesised chirps instead of words, so it never needs subtitles.

## 7. Art direction

**Style:** stylised and hand-made, not photorealistic. Soft low-poly shapes, painted textures, warm light and rounded forms. The look should reward a closer look, but always read clearly from the default camera.

**Palette**

| Name | Hex | Use |
|---|---|---|
| Night | `#1b1838` | Backgrounds, panel base |
| Dusk | `#2e2c5c` | Lamp posts, keycaps, secondary surfaces |
| Coral | `#ff7a59` | Main actions, highlights |
| Apricot | `#ffc27a` | Labels, warm glows, progress |
| Lagoon | `#2fb7a8` | Completed states, water accents |
| Cream | `#fff4e3` | Text on dark backgrounds |

**Type:** Bricolage Grotesque for display and titles, and Figtree for body text and interface labels.

**Light and mood**
- **Time of day:** real dawn, day, dusk and night, with one full day lasting six minutes. Each has its own colour mood: rosy dawns, golden dusks and cool blue nights.
- **Weather:** clear, cloudy, windy, rain, storm and fog, changing on their own every few minutes.
- **Seasons:** the island opens in the visitor's real season. Spring blooms pink, autumn turns the trees amber and red, and winter brings bare branches, settled snow and falling flakes.
- **Glow:** lanterns, lit windows, flames and the robot's eyes glow softly, mostly after dark.

**Living details:** grass that bends in the wind and parts around the robot, trees whose trunks, branches and leaves each move differently, petals and leaves drifting down, fireflies at night, and mist gathering in the distance.

## 8. Interface

The interface should feel like a carefully made game HUD, never a website pasted over a game.

- **Panels:** frosted crystal with a lit top edge, a hairline border that catches the light and small bracket corners.
- **Labels:** small uppercase captions with wide letter spacing.
- **Controls:** icon buttons and 3D keycaps, and a warm, glowing primary button for every main action.
- **HUD contents:** a player badge, an exploration log with progress bars, a round minimap with a compass, a clock with weather and season controls, and buttons for the world map and resume.
- **Moments:** cinematic zone titles, a pulsing interaction prompt, achievement pop-ups and a guestbook prompt.
- **Project pages:** a framed screenshot, a short description, "Built with" tags, and Live demo and GitHub buttons.

## 9. Controls

| Desktop | Phone and tablet |
|---|---|
| W A S D or arrow keys to walk, Shift to run, Space to jump | On-screen joystick |
| E to interact, M for the map, G to wave | Jump and Interact buttons |
| Drag to look, scroll to zoom | Swipe to look |

## 10. Content

- **Projects:** Kaanha Tours and Travels (a live website and billing system for a car hire and tour company in Jamshedpur, with its own zone), CheckGrid (a real-time grid of 1 million checkboxes), D.I.K.S.H.A (a voice AI assistant portfolio page), Shopfloor Sentinel (a cyber health dashboard for factories) and Resume Tailor (a web app that fits a resume to a job without making things up, with the evals that check it).
- **Journey:** commerce and finance studies, accounting work at Phoenix Engineers, full-stack training, freelance projects, the MCA, hackathons and what I'm working towards now.
- **Contact:** a contact form that sends straight to my inbox, plus email, LinkedIn, GitHub and a downloadable resume.

## 11. Technical approach

| Area | Choice |
|---|---|
| **App** | React 19 and Vite, with Tailwind CSS and Framer Motion for the interface |
| **3D** | Three.js through React Three Fiber and drei, with custom shaders for water, grass, wind, seasons and the sky |
| **Physics** | Rapier, for the robot's movement and collisions |
| **Picture** | Post-processing for film-style colour, bloom, mist and a vignette |
| **Sound** | Web Audio: synthesised robot voice and weather, plus one recorded rain loop |
| **State** | Zustand |
| **Hosting** | Vercel, with serverless functions and Upstash Redis for the guestbook |

**Budgets**
- **Download:** about 1.5 MB before the island is playable, with no large textures. Grass, trees and the ground are generated in the browser.
- **Frame rate:** 60 fps on a normal laptop. Every new effect is measured, and effects that don't visibly earn their cost are cut.
- **Phones:** a lighter version of the grass, trees and effects, plus automatic quality reduction if the frame rate drops.

## 12. Accessibility and fallbacks

- **Classic view:** a one-click plain page with all the same content, also used automatically when a device can't run 3D or loses its graphics context.
- **Reduced motion:** respected throughout. The arrival is skipped and camera and interface motion are kept calm.
- **Keyboard and screen readers:** all controls are keyboard-accessible with visible focus, panels keep focus inside and close with Escape, and every button and link has a readable name.
- **Sound:** off by default, with captions or text for anything important.

## 13. Principles

1. **Content first.** The island is the frame, and the work is the picture. A visitor should never get lost on the way to my projects or contact details.
2. **Every effect earns its place.** Measured, not assumed. If it isn't visible or costs too much, it goes.
3. **Original, not borrowed.** My own character, palette and world, inspired by games I love but copying none of them.
4. **Respect the visitor's time and device.** Fast to load, skippable, accessible, and just as useful on a phone or as a plain page.
