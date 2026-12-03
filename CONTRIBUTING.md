# Contributing

SKYFALL is a compact, dependency-light project. Contributions are welcome, especially to the procedural systems, flight feel and performance.

## Ground rules

1. **No binary assets.** Models, textures, HDRIs and audio samples are out of scope by design. Generate geometry, paint textures to a canvas, synthesize audio. A pull request that adds a `.glb`, `.png` or `.mp3` will be declined unless it is documentation imagery.
2. **Keep it one file.** The deliverable is `SKYFALL.html`; new code must survive `npm run pack` with no network requests.
3. **Measure before optimizing.** Say which metric changed and by how much (draw calls, triangles, ms/frame, KB).

## Workflow

```bash
npm install
npm run build:dev      # bundle.js
npx serve .            # open dev.html
```

1. Fork and branch: `feat/storm-turbulence`, `fix/gate-marker-wrap`.
2. Make the change in `src/`, rebuild, and verify in the browser.
3. Run the checks in [DEVELOPMENT.md](DEVELOPMENT.md#verification-loop): no console errors, one gate flown, crash/respawn, resize.
4. `npm run pack` and open the packaged file from `file://`.
5. Commit with a clear subject and a short body explaining the "why".
6. Open a pull request describing the change, the verification you ran, and any performance impact.

## Style

- ES modules, 2-space indent, semicolons, single quotes in JS.
- Metres and seconds; document coordinate assumptions.
- Seeded randomness only (`mulberry32`, `Noise`) so the world stays reproducible.
- Shader constants that must agree between vertex and fragment are shared through one GLSL snippet.
- Avoid per-frame allocation in hot paths (flight update, scatter update, HUD update).
- File headers explain the subsystem in one sentence.

## Scope ideas

- Wind gusts and thermals with visible dust/spray.
- A second aircraft with different wing loading.
- Replay ghosts (record position/quaternion at 20 Hz).
- Mobile touch controls (currently desktop-only).
- Photo mode with a free camera and hidden HUD.

## Reporting bugs

Include browser + GPU, the URL or build (hosted / `SKYFALL.html` / dev), steps, expected vs actual, and a screenshot if visual. Console errors are gold.
