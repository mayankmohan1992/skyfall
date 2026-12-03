# Development

Everything needed to run, modify, verify and publish SKYFALL.

## Requirements

| Tool | Version | Purpose |
|---|---|---|
| Node.js | ≥ 18 (20+ recommended) | build + package |
| npm | ≥ 9 | dependencies (three, esbuild) |
| Python 3 or any static server | optional | serving the dev shell |
| Chrome / Edge / Vivaldi | WebGL2 | testing |

No global installs. `three` and `esbuild` are local dev dependencies.

## Setup

```bash
npm install
```

## Development build

```bash
npm run build:dev     # esbuild → bundle.js (unminified, sourcemap)
```

Serve the repository root and open **`dev.html`** (not `SKYFALL.html`):

```bash
npx serve .           # or: python -m http.server 8123
```

`dev.html` is a 15-line shell that loads `bundle.js`; all UI is injected by `src/hud.js`. Changes require a rebuild + refresh (no HMR). A full rebuild is ~150 ms.

## Production build / packaging

```bash
npm run pack
```

This runs esbuild (minified, three bundled) and inlines the result into `dev.html`, producing:

- `SKYFALL.html` — the distributable
- `docs/index.html` — the GitHub Pages copy

Verify the package:

```bash
grep -c "<script" SKYFALL.html          # must be 1
grep -c "bundle.js" SKYFALL.html        # must be 0
ls -lh SKYFALL.html                     # ~913 KB
```

Open `SKYFALL.html` from `file://` and confirm it plays with no network.

## Verification loop

The game exposes hooks specifically for automated QA:

| Hook | Meaning |
|---|---|
| `window.__skyfall` | scene, camera, renderer, terrain, sky, ocean, scatter, aircraft, flight, game, composer, bloom, audio |
| `window.THREE` | the bundled three namespace |
| `window.__errs` | populated if the error trap below was installed before load |
| `?cam=px,py,pz,tx,ty,tz` | fixed camera for repeatable screenshots |

### 1. Load with an error trap

```js
// CDP: Page.addScriptToEvaluateOnNewDocument
window.__errs = [];
addEventListener('error', e => window.__errs.push(e.message + ' @' + e.filename + ':' + e.lineno));
addEventListener('unhandledrejection', e => window.__errs.push('REJ ' + String(e.reason)));
```

Then load, wait for the loading overlay to disappear, and read `window.__errs`. Expect `[]`.

### 2. Assert the world exists

```js
JSON.stringify({
  three: THREE.REVISION,               // "187"
  state: __skyfall.game.state,          // "menu"
  rings: __skyfall.game.rings.length,   // 14
  maxHeight: __skyfall.terrain.maxHeight
});
```

### 3. Drive the simulation

Headless tabs often report `document.hidden === true`, which stops `requestAnimationFrame`. Step the game manually instead:

```js
const s = window.__skyfall, g = s.game, T = window.THREE;
document.getElementById('btnStart').click();
const input = { pitch: 0, roll: 0, yaw: 0, boost: false, brake: false };

for (let i = 0; i < 700 && g.state === 'flying'; i++) {
  const r = g.rings[g.nextRing];
  const t = r.pos.clone().sub(s.flight.pos).normalize();
  const fwd = s.flight.forward(new T.Vector3());
  const right = new T.Vector3(1, 0, 0).applyQuaternion(s.flight.quat);
  input.roll = Math.max(-1, Math.min(1, Math.atan2(t.dot(right), t.dot(fwd)) * 2.2));
  input.pitch = Math.max(-1, Math.min(1, (t.y - fwd.y) * 5));
  s.flight.throttle = 0.8;
  g.update(1 / 60, input);
}
s.composer.render();
```

Assert `g.nextRing` advanced, `g.crashes === 0`, and `g.raceTime > 0`.

### 4. Exercise the failure paths

```js
// water crash + respawn
flight.pos.y = 0.5;
game.update(1/60, input);           // state === 'crashed'
for (let i = 0; i < 110; i++) game.update(1/60, input);  // back to 'flying'

// finish (teleport through every gate)
for (const r of game.rings) { flight.pos.copy(r.pos); game.update(1/60, input); }
// state === 'finished', finish overlay visible, localStorage best written
```

Clear test state afterwards: `localStorage.removeItem('skyfall.best')`.

### 5. Look at the frame

Capture a screenshot and inspect it: gate visible, HUD legible, aircraft readable against haze, no black frame, no clipped card. For text, crop and upscale 2–2.5× — 9 px type at 764 px is not representative of 1080p.

## Code conventions

- **Units are metres and seconds.** No arbitrary scale factors.
- **Coordinates:** `+X` east, `+Z` south, `-Z` north, `+Y` up. Course rows are `[x, z, altitude]`.
- **Determinism:** all world randomness comes from `mulberry32` / `Noise` seeds. Only weather timing and audio noise are non-deterministic.
- **No per-frame allocation in hot loops.** Reuse scratch vectors (`this._tmp`, `_q`) where the profiler showed pressure; ordinary code may allocate.
- **Shaders are strings in the module that owns them.** Shared wave/lighting constants are interpolated from one GLSL snippet so vertex and fragment cannot drift.
- **State lives in `Game`.** Modules may read terrain/sky/audio but should not reach into the DOM (HUD is the exception).
- **Never load an asset.** If a feature seems to need a texture, paint it to a canvas or compute it in GLSL. That constraint is the project.

## Performance budgets

| Metric | Budget | Current |
|---|---|---|
| Scene draw calls | < 150 | ~126 |
| Full frame (with post stack) | < 160 | ~136 |
| Triangles | < 1.5 M | ~1.31 M |
| JS heap | < 250 MB | ~120 MB |
| Load (cold, file://) | < 3 s | ~1–2 s on a laptop |
| Frame (1080p, discrete) | 16.6 ms | ~8–12 ms |
| Package | < 1.5 MB | ~913 KB |

Check with `renderer.info.render`, `performance.memory`, and a 3.5 s frame sample.

## Common problems

| Symptom | Cause | Fix |
|---|---|---|
| Black frame after adding bloom | NaN/Inf from the sky poisoning the blur | keep the clamp pass before `UnrealBloomPass` |
| Aircraft/palms appear white | PBR lights much brighter than the custom terrain shader | match sun intensity (~1.5), set `scene.environmentIntensity` ~0.3 |
| Everything is a flat white sky | exposure too high / glow sprite too large | exposure 0.44, glow ≤ 760 units, bloom threshold ≈ 1.9 |
| Course gates float in the sea | course rows authored as `[x, altitude, z]` | rows are `[x, z, altitude]` |
| Trees are invisible sticks | mismatched attribute sets in `mergeGeometries` | check all merged geometries have position/normal/uv |
| `file://` page does nothing | ES module imports blocked from local files | use the bundled `SKYFALL.html` or a local server |
| Packaged file loads a second `bundle.js` | `String.replace` `$&` substitution corrupted the inline script | pass a replacer function in `pack.mjs` |
| Start button does nothing | duplicated HUD (two `#ui` roots) hiding the bound button | verify one `<script>` and one `#btnStart` |
| Animation frozen but page alive | `document.hidden` pauses `requestAnimationFrame` | drive `game.update(dt)` manually in QA |

## Deployment (GitHub Pages)

Pages serves the `docs/` folder on `main`:

```
docs/index.html      the self-contained game
docs/screenshot.jpg  README/preview image
docs/.nojekyll       skip Jekyll
```

One-time setup:

```bash
gh api repos/mayankmohan1992/skyfall/pages \
  -X POST -f "source[branch]=main" -f "source[path]=/docs"
```

Update: rewrite `docs/index.html` via `npm run pack` and push. Pages rebuilds in under a minute.

## Release checklist

1. `npm run pack`
2. `grep -c "<script" SKYFALL.html` → 1
3. Open `SKYFALL.html` from `file://`, fly one gate, check console
4. `localStorage.removeItem('skyfall.best')`
5. Screenshot at 1600×900 (hide the toast for the hero)
6. Commit, push, wait for Pages, open the public URL, play one gate
7. Tag the version (`git tag v1.0.0`)
