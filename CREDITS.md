# Credits

## Engine and libraries

- **[three.js](https://threejs.org/) r187** — MIT. The entire renderer, scene graph, math and addons. Bundled into `SKYFALL.html`.
- Addons used: `Sky`, `EffectComposer`, `RenderPass`, `UnrealBloomPass`, `ShaderPass`, `OutputPass`, `SMAAPass`, `BufferGeometryUtils`.
- **[esbuild](https://esbuild.github.io/)** — MIT. Bundling and minification.

## Algorithms and techniques

- **Preetham analytic sky** — A. J. Preetham, Peter Shirley, Brian Smits, *A Practical Analytic Model for Daylight* (1999), via three.js `Sky`.
- **Unreal Bloom** — derived from Unreal Engine 4's bloom by Epic Games, via three.js addons.
- **SMAA** — Enhanced Subpixel Morphological Antialiasing, Jimenez et al., via three.js addons.
- **Gerstner-style swell** — classic oceanographic wave model; the implementation here is analytic (normals computed in the fragment shader from the same wave sum).
- **Value-noise fBm / ridged noise** — standard procedural terrain techniques; the seeded permutation and tileable variant in `src/util.js` are original implementations.
- **Energy flight model** — a deliberately simplified arcade model informed by glider physics (lift vector, induced drag, stall), not a rigid-body simulation.

## Inspiration

The bar for browser-native 3D, and the projects studied while building this:

- **Lacoste Ace Breaker** — a branded three.js arcade game; proof that game feel beats content.
- **Pond Cast** — calm fishing loop built on water and patience.
- **Rift Hunter** — third-person exploration in a small procedural arena.
- **Explore Primland** — cinematic landscape flythrough; atmosphere as the product.
- **Oryzo** (Lusion) — one object rendered with film-grade weight.
- **IVRESS** — WebGPU + TSL with a WebGL fallback.
- **procedural-env-threejs** (impossible-inc) — an environment generated from one seed with no art assets.
- **threejs-worldgen** — modular procedural terrain/biome/water packages.

## Tools

- Built and tested with Chrome/Chromium and Vivaldi on Windows 11.
- Screenshots captured at 1600×900 from the live build.

## Author

**Mayank Mohan** — design, code, world, aircraft, HUD, audio.

## License

MIT. See [LICENSE](LICENSE).
