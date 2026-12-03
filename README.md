# SKYFALL

### A procedural island flight trial — every cliff, palm, wave, cloud and engine note is generated in code.

**[▶ Play in your browser](https://mayankmohan1992.github.io/skyfall/)** · [Single-file build](SKYFALL.html) · [Architecture](ARCHITECTURE.md) · [Techniques](TECHNIQUES.md) · [Development](DEVELOPMENT.md)

[![SKYFALL — flying the first gate over the archipelago](docs/screenshot.jpg)](https://mayankmohan1992.github.io/skyfall/)

No models. No image textures. No audio files. Three.js r187, ~3,500 lines of JavaScript, and one 913 KB HTML file.

## The run

Launch at 240 m over the southern channel and thread **14 gates** around the volcano, along the coast, and out to the north-east islet. The clock starts at launch. Splashing down costs a respawn at the last gate; your best time is stored in `localStorage`.

The aircraft is a floatplane with a glider's energy model: dive to gain speed, climb to bleed it. Below **45 m/s** the wing stalls, control authority collapses, and the nose drops. Bank to turn — the turn comes from the lift vector, not a rudder animation.

## Controls

| Input | Action |
|---|---|
| `W` / `S` or `↑` / `↓` | Pitch (climb / dive) |
| `A` / `D` or `←` / `→` | Roll |
| `Q` / `E` | Rudder |
| `R` / `F` | Throttle up / down |
| `Shift` | Boost (drains the boost cell, recharges in level flight) |
| `Space` | Airbrake |
| `C` | Chase / cockpit camera |
| `M` | Mute |
| `Esc` | Pause — sun elevation, weather, bloom |

## What is generated at runtime

| System | Technique |
|---|---|
| **Archipelago** | Domain-warped ridged fBm heightfield, per-island coastal noise, sea shelf, beach compression, baked vertex AO, 512² shoreline depth map. |
| **Terrain shading** | Custom GLSL: slope + height + noise palette (sand, wet sand, grass, dry grass, strata rock, ash), two-scale normal detail, sun + hemisphere light, distance haze. |
| **Ocean** | Five analytic swell waves, fragment-space wave normals, depth-based turquoise shallows, shore foam, storm whitecaps, sun glitter, sun-tinted haze. |
| **Sky** | Preetham analytic atmosphere, r187's built-in cloud deck, PMREM environment captured from a second sky scene, sun glow sprites. |
| **Vegetation** | 2,000 instanced palms (bent trunks, 11 merged fronds, alpha-tested canvas leaf, vertex wind) and 2,100 clustered broadleaf trees. |
| **Landmark** | Striped lighthouse on a displaced rock islet with a foam collar and rotating beam. |
| **Aircraft** | Lathe fuselage, extruded wings, floats, animated ailerons/elevator/rudder, spinning prop + blur disc, nav lights, blob shadow. |
| **Weather** | Storm blend darkens the sun, thickens fog, raises the sea, adds GPU rain and lightning with synthesized thunder. |
| **Audio** | WebAudio: detuned oscillator engine, filtered noise wind, gate bells, splash, thunder. |
| **HUD** | DOM/CSS instruments, sliding compass, projected gate marker, baked minimap, menus and results. |

Everything is deterministic from a seed except weather timing and audio noise, so the archipelago is identical on every load.

## Performance

- One draw call for terrain, one for the ocean, two for the palms, two for the forest.
- 385² terrain grid (~296k triangles), 300² ocean grid.
- Target: 60 fps at 1080p on a discrete GPU; adaptive pixel ratio and bloom fallback for integrated graphics.
- Post stack: `RenderPass → NaN/Inf clamp → UnrealBloom → grade → ACES OutputPass → SMAA`.

## Quick start

Play the hosted build: **https://mayankmohan1992.github.io/skyfall/**

Or open `SKYFALL.html` locally — it is fully self-contained (three.js inlined), no server or network required.

To build from source:

```bash
npm install
node build.mjs       # dev bundle (bundle.js)
node pack.mjs        # self-contained SKYFALL.html + docs/index.html
```

See [DEVELOPMENT.md](DEVELOPMENT.md) for the dev server, QA hooks, packaging and deployment.

## Repository map

```
.
├─ SKYFALL.html          built, self-contained game (docs/index.html is the Pages copy)
├─ dev.html              development shell (loads bundle.js)
├─ src/                  source modules — see ARCHITECTURE.md
├─ docs/                 GitHub Pages root: game, screenshot, .nojekyll
├─ build.mjs             esbuild dev bundle
├─ pack.mjs              esbuild minify + inline into one HTML
├─ ARCHITECTURE.md       module responsibilities, data flow, frame loop
├─ TECHNIQUES.md         the procedural recipes in detail
├─ DEVELOPMENT.md        setup, QA loop, packaging, deployment
└─ CREDITS.md            libraries and references
```

## Browser support

WebGL2 required (Chrome/Edge/Vivaldi 110+, Firefox 110+, Safari 16.4+). Keyboard and mouse only; designed for desktop. No external requests at runtime.

## License

MIT — see [LICENSE](LICENSE). three.js is MIT and is bundled into the single-file build.

---

Built as the demonstration piece for the `threejs-procedural-games` skill. If you fly it, post your best time — the target is under two minutes.
