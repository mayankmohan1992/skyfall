# Changelog

All notable changes to SKYFALL. Format: [Keep a Changelog](https://keepachangelog.com/), versioning: [SemVer](https://semver.org/).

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
