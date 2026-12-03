# Architecture

SKYFALL is a single-page WebGL application. This document describes how the modules fit together, what owns what, and why the expensive parts are shaped the way they are.

## 1. Coordinate system and units

| Property | Value |
|---|---|
| Units | metres |
| Up | `+Y` |
| Sea level | `y = 0` |
| Axes | `+X` east, `+Z` south, `-Z` north |
| Terrain extent | 8,000 × 8,000 m (`WORLD.half = 4000`) |
| Ocean plane | 16,000 × 16,000 m |
| Sky dome | 14,000 m box, follows the camera |
| Camera | `near 0.4`, `far 26000`, FOV 58–80 |
| Start | `(40, 205, 2520)`, heading π (north) |

Course gates are authored as `[x, z, altitude]` in `src/config.js` and raised to `terrainHeight + 75` if a ridge would intersect them. A gate has a 19 m radius; passing is detected at `distance < 23 m`.

## 2. Module graph

```
main.js
├── terrain.js ── util.js (Noise, detail texture)
├── water.js   ── terrain.depthTex
├── sky.js     ── three/addons/objects/Sky.js, PMREMGenerator
├── scatter.js ── terrain (height/slope queries), util.js
├── aircraft.js── util.js (radial texture)
├── flight.js  ── terrain.heightAt
├── game.js    ── terrain, sky, flight, aircraft, audio, hud
├── hud.js     ── terrain, game (read-only), THREE projection
├── audio.js   ── WebAudio only
└── config.js  ── world constants (imported everywhere)
```

`main.js` constructs the world in dependency order, owns the renderer/composer/input, and calls `game.update(dt, input)` once per frame. `Game` owns simulation state; modules never read the DOM directly except `HUD`.

## 3. Startup sequence

1. Renderer, scene, camera, fog.
2. `makeDetailTexture(512)` — one shared tileable RGBA noise canvas used by terrain, water and clouds.
3. `Terrain` — bakes the 385² height grid, builds the mesh/AO, builds the shoreline depth texture.
4. `SkySystem` — Preetham sky, PMREM environment, cloud dome, sun sprites. `setSun()` is called once and the environment is captured.
5. `Ocean` — plane geometry, shader, depth texture reference.
6. `Scatter` — palms, forest, rocks, birds, lighthouse, boats.
7. `Aircraft` + `FlightModel`, audio, HUD, `Game`.
8. Post-processing chain and input bindings.
9. Loading overlay removed, loop starts.

Terrain generation is the long pole (roughly 0.7–1.5 s on a laptop). It runs synchronously before the first frame; `main.js` yields one frame first so the loading overlay can paint, and the overlay is removed only after the first render.

## 4. Frame loop

```
dt = min(clock.getDelta(), 0.05)
input = readInput(dt)                     // keyboard → pitch/roll/yaw/boost/brake/throttle
game.update(dt, input)                    // state machine, flight, gates, camera, weather
shadow transform under aircraft           // sample terrain height + normal
sky.update(dt, camera)                    // advance clouds, keep dome centred
scatter.update(dt, elapsed)               // bird flight, wind, lighthouse beam, boats
ocean.update(...)                         // uniforms: time, sun, fog, storm, camera height
terrain.updateUniforms(...)               // sun, ambient, fog, time
storm grading                             // sun intensity, exposure, sun disc
composer.render()
adaptive-quality check (first 3.5 s)
requestAnimationFrame(frame)
```

`dt` is clamped so a background tab or a long stall cannot teleport the aircraft through terrain.

## 5. Game state machine

```
menu ──start()──▶ flying ──crash──▶ crashed ──1.5 s──▶ flying
                    │
                    ├── last gate ──▶ finished ──"Fly again"──▶ flying
                    └── Esc ──▶ paused ──Resume──▶ flying
```

| State | Simulation | Camera | HUD |
|---|---|---|---|
| `menu` | only `time` advances | slow orbit around the parked aircraft | hidden, menu overlay |
| `flying` | full flight + gates + weather | chase or cockpit | live |
| `crashed` | no flight; splash ring expands | chase on the crash point | live, dimmed by damage flash |
| `finished` | glide-only autopilot | chase | results overlay |
| `paused` | frozen | frozen | pause/settings overlay |

`Game.raceTime` starts at launch. `localStorage["skyfall.best"]` stores the best completed time.

## 6. Terrain pipeline

1. `heightAnalytic(x, z)` — domain warp, per-island radial falloff, ridged + fBm detail, summit term, valley carving, beach compression.
2. Baked into `heights: Float32Array(385²)`.
3. Bilinear `heightAt(x, z)` is the single source of truth for collisions, scatter placement, camera clamping and the minimap.
4. `normalAt(x, z)` uses ±14 m finite differences (cheap slope queries for placement).
5. `_buildMesh()` — manual position/UV/index buffers, `computeVertexNormals`, baked vertex AO by sampling 8 neighbours at 3 radii.
6. `_buildDepthTexture()` — 512² `DataTexture`, `R = depth / 90`, `G = land height / 450`.
7. The terrain `ShaderMaterial` samples the shared detail texture at three scales for albedo and two scales for normal perturbation.

Shoreline data is baked once and reused by the ocean and the terrain shader, which keeps the two in visual agreement without a second heightfield sample.

## 7. Ocean pipeline

- 300² plane, positioned at `y = -0.06`.
- Vertex shader displaces five sine swells, attenuated in shallow water from the depth map.
- Fragment shader reconstructs the normal analytically from the same wave parameters (no normal map), adds two detail-noise normal layers (one only within 420 m), computes depth colour, Fresnel sky reflection, sun specular, crest/shore foam and fog.
- Wave phase/frequency are shared through a GLSL snippet string so vertex and fragment cannot drift apart.

## 8. Sky and lighting

- `Sky` mesh at 14,000, moved to the camera each frame; `toneMapped = false` because the composer owns tone mapping.
- A second scene contains a second mesh sharing the same material; `PMREMGenerator.fromScene(envScene)` produces the IBL environment. The render target is disposed and regenerated when the sun changes (slider release, storm change).
- Directional sun (`1.55`), hemisphere (`0.55`), a cool fill from the anti-sun side (`0.5`), `scene.environmentIntensity = 0.3`.
- Exposure `0.44` ACES. Storm reduces sun intensity, exposure and the sun disc, and thickens fog.
- The optional custom cloud dome is hidden in clear weather; r187's Sky cloud deck handles the default look.

## 9. Scatter

| Object | Draw calls | Notes |
|---|---|---|
| Palms | 2 | trunk + crown InstancedMesh, 2,000 instances, wind in `onBeforeCompile` |
| Forest | 2 | trunk + canopy InstancedMesh, ~2,100 instances, clustered |
| Rocks | 1 | 300 instances, flat-shaded deformed icosahedra |
| Birds | 3 | body + two wings, per-frame matrices |
| Lighthouse | ~15 | tower, bands texture, gallery, lamp, roof, beam, islet, boulders, foam collar |
| Boats | 3 × 5 | hull extrude, mast, sail; gentle bob |

Placement uses rejection sampling on height bands and slope; palms favour the coastal belt, trees favour inland stands.

## 10. Flight model

State: position, quaternion, scalar airspeed, throttle, boost cell, smoothed control inputs.

- Body rates: pitch about local X, roll about local Z, yaw about local Y.
- Coordinated turn: `yawRate = -(g / speed) · tan(bank) · 0.92` applied in the world frame.
- Energy: `speed += (thrust − k·speed²·(1 + bank·0.25 + aoa·0.35 + airbrake) − g·forward.y) · dt`.
- Stall below ~44 m/s: authority fades, nose drops, extra sink.
- Collision: `y < 1.2` water, `y < terrain + 3.2` ground.
- Respawn: 120 m behind the last cleared gate, heading along the course.

No physics engine. The model is intentionally arcade-stable while still rewarding energy management.

## 11. Camera

- **Chase:** spring-damped position 13.5 m behind and 4.2 m above, look target 32 m ahead, up-vector blended 35% toward the aircraft, FOV 58→80 with speed, sine buffet from g-load/storm.
- **Cockpit:** eye point `(0, 1.3, 0.4)` in aircraft space, airframe hidden to avoid the nose filling the frame.
- Camera position is clamped above terrain and sea.

## 12. HUD

- DOM/CSS overlay, no canvas text.
- Compass: 80 ticks/labels positioned at `left: 50%` and translated by the wrapped bearing delta (±180°), faded outside ±62°. A numeric heading sits above.
- Gate marker: world → NDC projection; behind-camera and off-screen cases clamp to a safe rectangle and rotate a chevron.
- Minimap: 170×170 terrain mask baked once at startup, rings/aircraft redrawn at 20 Hz.
- HUD instrument updates are throttled to every third simulation step.

## 13. Audio graph

```
osc1 (saw) ─┐
osc2 (square, -1 oct) ─┴─▶ engineGain ─▶ lowpass ─┐
noise buffer ─▶ bandpass ─▶ windGain ──────────────┼─▶ master ─▶ destination
bells / splash / thunder (one-shots) ──────────────┘
```

`startEngine()` runs on the first user gesture; gains ramp with `setTargetAtTime`; pause mutes the master. All sound is synthesized; there are no samples.

## 14. Rendering and post

```
RenderPass(HalfFloat)
  → ClampPass        NaN/Inf → 0, clamp to 60
  → UnrealBloom      0.15 strength, 0.45 radius, 1.9 threshold
  → GradePass        vignette, saturation, grain
  → OutputPass       ACES tone map + sRGB
  → SMAAPass
```

The clamp exists because the analytic sky's sun disc can reach very large values; a single Inf in the bloom blur turns the frame black. This was observed and fixed during development.

## 15. Performance model

- Draw calls are dominated by the 14 gate rings (42: torus + glow + merged bulbs), the aircraft (~35), the lighthouse (~10) and the three boats (12), not the world (2 terrain/ocean + 4 vegetation + 3 birds + 1 rocks).
- Triangles are dominated by the vegetation: palms ~440k, forest ~338k, terrain 295k, ocean 180k — about 1.31M total.
- Terrain normals/AO are baked; nothing is recomputed per frame.
- The camera and scatter updates are O(instances) but only birds and boats do per-frame matrix writes.
- Adaptive quality samples the first 3.5 s of unclamped frame time: below 42 fps it drops pixel ratio to 1.0; below 30 fps it disables bloom.
- The HUD runs at 20 Hz, the minimap every third HUD tick.

## 16. QA hooks

`window.__skyfall` exposes the scene, renderer, terrain, sky, ocean, scatter, aircraft, flight, game, composer, bloom and audio. `window.THREE` is exposed for console experiments. `?cam=px,py,pz,tx,ty,tz` pins a camera for repeatable screenshots. See `DEVELOPMENT.md` for the verification loop.
