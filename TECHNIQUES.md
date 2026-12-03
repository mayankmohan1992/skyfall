# Techniques

The interesting part of SKYFALL is that nothing is loaded. This is a tour of the algorithms behind that claim, with the constants that actually ship.

## 1. Island heightfield

`src/terrain.js`

```js
// domain warp: coasts stop being circles
const wx = x + 420 * fbm(x*0.00027 + 13.7, z*0.00027 - 4.2, 3);
const wz = z + 420 * fbm(x*0.00027 - 8.1, z*0.00027 + 19.3, 3);

let d = length((wx - isl.x)/isl.r, (wz - isl.z)/isl.r);
d += 0.30 * fbm(wx*0.0021 + seed, wz*0.0021 - seed, 3);   // bays, headlands
d += 0.09 * fbm(wx*0.0085 - seed, wz*0.0085 + seed, 2);   // sea stacks

const fall   = smoothstep(1.18, 0.02, d);
const ridge  = ridged(x*0.00108, z*0.00108, 6);
const massif = pow(fall, 1.85) * peak * (0.30 + 0.80*ridge + 0.30*ridge2);
const summit = pow(fall, 6.0) * peak * 0.22;
const valley = smoothstep(0.52, 0.92, fbm(x*0.0024, z*0.0024, 3)*0.5 + 0.5);

h = max(h, shelf + massif + summit + detail - fall*valley*peak*0.16);
```

Why each term exists:

- **Warp** breaks radial symmetry; without it every island is a cone.
- **Two coastal noise octaves** produce bays at ~500 m and sea stacks at ~120 m.
- **Ridged noise** gives sharp ridge lines; plain fBm gives rolling hills.
- **`pow(fall, 1.85)`** keeps flanks steep near the coast and flattens the summit.
- **Valley subtraction** creates gullies that catch the low sun.
- **Beach compression** (`h = mix(h, 4.2, t)` for `-6 < h < 16`) produces the flat sand platform.

Small islands (radius ~130 m) are erased by a 420 m warp. The lighthouse therefore sits on its own generated rock islet instead of relying on the heightfield.

Baked AO samples eight neighbours at radii 2, 5 and 11 cells and stores `1 - mean(positive Δh / distance)`. It darkens gullies without a GTAO pass.

## 2. Terrain shading

`src/terrain.js`, fragment shader

- Palette is selected by **height and slope**, then broken up with three noise scales:
  - grass/dry grass by macro noise
  - rock where `slope + mid*0.10 > 0.26`
  - sand where `height < 11 m` and slope is gentle
  - wet sand in a 3 m band at the waterline
  - ash above 250 m on the volcano
- Strata: `sin(height*0.22 + macro*6 + mid*3)` modulates rock colour.
- Normals: two detail-texture gradient samples at 0.021 and 0.075 uv/m are added to the vertex normal. This is what makes a 20 m terrain cell read as ground at 50 m distance.
- Lighting: `ambient(N.y) * AO + sun * NdotL * (0.55 + 0.45*AO)`, plus a wet sheen at the shoreline.
- Fog: `1 - exp(-pow(dist*density, 1.55))`, tinted toward the sun with `pow(dot(-V, L), 4)`.

## 3. Shoreline depth map

A 512² `DataTexture` is baked from the height grid:

```
R = clamp(-height / 90) * 255   // water depth
G = clamp( height / 450) * 255  // land height
```

The ocean uses R for shallow colour, wave attenuation and foam; the terrain uses nothing from it (it has analytic height), but the map keeps water and coast consistent and costs one texture fetch.

## 4. Ocean

`src/water.js`

Five waves, each `(dirX, dirZ, amplitude, wavelength)`:

```
( 0.86,  0.51, 1.35, 235)
( 0.94, -0.34, 0.70, 121)
( 0.62,  0.78, 0.34,  64)
(-0.30,  0.95, 0.16,  31)
( 0.99,  0.12, 0.07,  17)
```

Vertex: `y += A * sin(dot(dir, p) * k + sqrt(g*k) * t)`, damped by depth (shoaling).

Fragment normal: derivative of the same sum,

```
n.x -= dir.x * A * k * cos(phase)
n.z -= dir.y * A * k * cos(phase)
```

High-frequency waves fade with distance to avoid aliasing, then two detail-noise gradient layers add metre-scale chop (the finer one fades beyond 420 m).

Colour:

```
deep   = #021016
mid    = #05262f
shallow= #1f544f
water  = mix(deep, mid, depth) → mix(water, shallow, shallowMask)
fresnel= 0.02 + 0.98 * (1 - NdotV)^5
skyRef = mix(horizonFog, zenith, R.y^0.55) + sunLobe
col    = mix(water, skyRef, fresnel)
```

Foam is two masks: a crest term driven by the summed wave height (storm only) and a shore term driven by depth plus scrolling noise. Specular uses `pow(NdotH, 620)` with a distance fade; this removes the "white blobs" that a low-exponent specular produces on a flat normal field.

## 5. Sky, clouds and IBL

`src/sky.js`

- Preetham `Sky` at scale 14,000; `turbidity` 5.5–16, `rayleigh` 2.4–1.1, `mie` 0.0045–0.022 depending on storm.
- r187's Sky includes a cloud deck: `cloudCoverage` 0.42 clear / 0.72 storm, `cloudDensity` 0.68, `cloudElevation` 0.42, `cloudScale` 0.00022, plus `time`. It already implements Beer-powder shading and a Henyey-Greenstein silver lining.
- PMREM: a second scene with a second mesh sharing the sky material; `fromScene(envScene)`; the old render target is disposed on change. This is what gives the aircraft and lighthouse real reflections.
- Sun glow: a 760-unit additive sprite at 9,000 m plus a 4,200-unit halo at 5% opacity. Large glows wash the frame out; the glow is deliberately small.
- Fog colour is keyed to sun elevation (warm at the horizon, cool high) and desaturated in storms.

## 6. Vegetation

`src/scatter.js`

Palm:
- trunk: 6-sided cylinder, 8 height segments, bent by `x += (y/10)^1.7 * 2.2`.
- crown: 11 fronds (tapered planes with a parabolic droop) + 4 dead fronds, merged with `mergeGeometries`.
- leaf texture: a canvas-painted lanceolate blade with serrated edges, veins punched out with `destination-out`, used as `alphaTest` with `DoubleSide`.
- wind: `onBeforeCompile` displaces vertices by `sin(uTime*1.15 + instanceWorldX)` times `pow(y - 8, 1.3)`, so the crown moves and the trunk does not.

Forest:
- trunk cylinder + 4 noisy icosahedra merged.
- clustered placement: 210 stand centres, 6–18 trees each, within 75 m.
- per-instance HSL greens via `setColorAt` (material colour must be white).

Birds are three InstancedMeshes (body, left wing, right wing); wing flap is a per-frame matrix Euler rotation, 54 birds for three draw calls.

## 7. Flight model

`src/flight.js`

```js
speed += (thrust - drag - 9.81*forward.y) * dt;
drag   = 0.00205 * speed² * (1 + |bank|*0.25 + aoa*0.35 + airbrake*3);
thrust = 3.3 + throttle*14.5 + boost*17;
yawRate = -(9.81 / max(speed,26)) * tan(clamp(bank,-1.2,1.2)) * 0.92;
```

- Pitch about local X, roll about local Z (negative = right wing down), yaw about local Y.
- Inputs are damped (`damp(input, target, 7..8, dt)`), authority scales `smoothstep(26,48,speed)`.
- World yaw is pre-multiplied; body rates are post-multiplied; the quaternion is normalised each frame.
- Stall: below 44 m/s authority fades to 18%, a nose-down torque is added, and the aircraft sinks.
- The `bank` angle is measured from the world-up projection of the aircraft's right/up vectors, so inverted flight is not special-cased.

Camera:
- chase spring `pos.lerp(desired, 1 - exp(-5.2*dt))`, look target `1 - exp(-9*dt)`, FOV `58 + speed*0.105`.
- shake = sine at 19–27 Hz scaled by buffeting, g-load, storm and crash impulse.
- cockpit hides the airframe (otherwise the fuselage fills the lower half of the frame).

## 8. Procedural audio

`src/audio.js`

- Engine: sawtooth + square at half frequency, summed into a lowpass (`320 + throttle*780 + speed*3` Hz). Frequency `46 + throttle*76 + speed*0.34`.
- Wind: 3 s looping noise buffer, bandpass `380 + (speed/150)*1500` Hz, gain `(speed/150)² * 0.22`.
- Gate chime: eight-note scale indexed by gate number; sine + detuned partials with exponential decay; a full chord on the final gate.
- Splash: noise burst with a 900→120 Hz lowpass sweep and a low sine thump.
- Thunder: 3.5 s noise through a 220→60 Hz lowpass, delayed 0.5 s after the flash.

Autoplay policy: `init()` is called from the start button; gains ramp; pause mutes the master.

## 9. HUD maths

`src/hud.js`

- **Compass:** each tick has a bearing `deg`; per update `d = ((deg - heading + 540) % 360) - 180`, then `translateX(d * 4.2px)`. Fade `|d| > 62°`. This avoids a giant scrolling strip and stays correct across the 0/360 wrap.
- **Gate marker:** project `gate.pos` with the camera. If `z > 1` (behind) or outside the safe inset, flip the direction, compute the bearing, clamp to an ellipse, rotate the chevron by `atan2 + π/4`.
- **Minimap:** bake a 170² terrain image once, then each update draw rings, lighthouse, an aircraft triangle rotated by `atan2(fwd.x, -fwd.z)`, and a north label.

## 10. Packaging a single file

`pack.mjs`

1. esbuild → minified IIFE (three bundled).
2. Escape `</script>` inside the JS.
3. Inline into `dev.html` at the `<script src>` marker **using a replacer function**.
4. Write `SKYFALL.html` and `docs/index.html`.

The replacer function is not optional. `String.replace(marker, payload)` treats `$&`, `$1` and `$$` in `payload` as substitution patterns. A minified bundle can contain `$&` as an identifier; the result is corrupted JavaScript that also injects a literal `<script>` tag, which closes the inline script early. That bug shipped once during development and is documented in `DEVELOPMENT.md`.

## 11. Post-processing guard

`src/main.js`

```glsl
if (isnan(c.r) || ... || isinf(c.b)) c.rgb = vec3(0.0);
c.rgb = clamp(c.rgb, vec3(0.0), vec3(60.0));
```

The Preetham sun disc and the additive glow can exceed half-float range; UnrealBloom's blur then spreads a single Inf across the entire mip chain, producing a black frame. Clamping before bloom fixed it on the test GPU.

## 12. Adaptive quality

After 3.5 s the loop computes average FPS once:

- `< 42` → pixel ratio 1.0
- `< 30` → bloom disabled

It never oscillates back, which avoids resolution pumping during a flight.
