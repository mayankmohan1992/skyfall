# Changelog

All notable changes to SKYFALL. Format: [Keep a Changelog](https://keepachangelog.com/), versioning: [SemVer](https://semver.org/).

## [1.0.1] — 2026-12-03

### Fixed

- NaN vertices in the palm-crown geometry (a negative `Math.pow` base) caused a `computeBoundingSphere` warning and broken fronds.
- Sun-glow sprites now ride with the camera and respect terrain depth, so they no longer parallax away from the analytic sun or shine through mountains.
- Rudder input was inverted: `E` now yaws right and `Q` yaws left.
- Muting audio was undone by pausing and resuming; the master gain now respects both flags.
- Compass cardinal labels inherited the menu-card CSS (760 px wide, pushed off-screen); the class is now `cardinal` and the tape has its own background.
- The minimap lighthouse marker was never drawn because `Game` has no `scatter` reference.
- Returning to the main menu now resets the aircraft to the start vista instead of orbiting the last crash or finish point.

### Changed

- Gate bulbs are merged into one mesh per gate (140 → 42 ring draw calls, 112 → 1 bulb geometry).
- Forest canopy fillers are low-poly, palm fronds/trunks use fewer segments, and the lighthouse boulders are merged: triangles 1.89 M → 1.31 M.
- Removed per-frame allocations from the flight model, chase camera, bird flock, ocean colour and storm palette.
- HUD element lookups are cached and speed/altitude no longer reparse `innerHTML` every tick.
- The loading overlay now paints before the synchronous world build; PMREM is generated once instead of twice.
- Propeller spin is frame-rate independent.

### Removed

- Dead no-op rotations in the flight model and a zero-weight mix in the ocean shader.

## [1.0.0] — 2026-12-03

### Added

- Procedural archipelago: 7 islands, domain-warped ridged fBm heightfield, baked vertex AO, 512² shoreline depth map.
- Terrain shader with slope/height palette, two-scale normal detail, sun + hemisphere lighting and aerial haze.
- Analytic five-wave ocean with depth-based shallows, shore foam, storm whitecaps, sun glitter and haze.
- Preetham sky, r187 cloud deck, PMREM environment, sun glow; day/twilight slider and storm mode.
- 2,000 instanced palms with vertex wind, 2,100 clustered trees, 300 rocks, 54 birds, lighthouse on a generated islet, three sailboats.
- Procedural seaplane with animated control surfaces, spinning propeller, nav lights and blob shadow.
- Energy flight model with stall, bank-to-turn, boost cell, airbrake, wind and crash/respawn.
- 14-gate time trial with projected gate marker, beacon, minimap, timer and local best time.
- Chase and cockpit cameras with speed FOV and buffet shake.
- Synthesized engine, wind, gate bells, splash and thunder.
- DOM HUD and menus: title/briefing, pause/settings, results; responsive layout.
- Single-file packaging (`SKYFALL.html`, ~910 KB) with three.js inlined; GitHub Pages build in `docs/`.
- Adaptive quality (pixel ratio, then bloom) based on a 3.5 s frame sample.
- Documentation: README, architecture, techniques, development, credits, contributing.

### Fixed

- Bloom black-frame caused by Inf/NaN from the analytic sun — added an HDR clamp pass.
- White vegetation caused by PBR/custom-shader light mismatch — matched intensities and environment.
- Course gates placed in the sea by a transposed `[x, z, altitude]` tuple.
- Packaged page loading twice due to `$&` substitution in `String.replace` — replaced with a replacer function.
- Start button unresponsive when duplicate HUD roots were injected by the broken package.
- Lighthouse floating over deep water — rebuilt on a displaced rock islet.

### Known limitations

- Desktop keyboard only; no touch or gamepad support.
- Cockpit view hides the airframe rather than modelling an interior.
- Stylised-realistic rendering, not photogrammetry.
- No replay, ghost or leaderboard; best time is local only.
