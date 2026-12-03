import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { Terrain } from './terrain.js';
import { Ocean } from './water.js';
import { SkySystem } from './sky.js';
import { Scatter } from './scatter.js';
import { Aircraft } from './aircraft.js';
import { FlightModel } from './flight.js';
import { Game } from './game.js';
import { HUD } from './hud.js';
import { AudioSystem } from './audio.js';
import { makeDetailTexture, makeSoftShadowTexture, clamp } from './util.js';
import { WORLD } from './config.js';

function boot() {
  const canvas = document.getElementById('c');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  renderer.setClearColor(0x0a0d10, 1);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.44;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x9aa8b4, WORLD.fogDensity);

  const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.4, 26000);

  const detailTex = makeDetailTexture(512);
  const terrain = new Terrain(detailTex);
  scene.add(terrain.mesh);

  const sky = new SkySystem(scene, renderer, detailTex);
  const ocean = new Ocean(detailTex, terrain.depthTex, terrain);
  scene.add(ocean.mesh);

  const scatter = new Scatter(terrain, detailTex);
  scene.add(scatter.group);

  const aircraft = new Aircraft();
  scene.add(aircraft.group);

  const sunLight = new THREE.DirectionalLight(0xffffff, 1.55);
  sunLight.position.copy(sky.sunDir).multiplyScalar(4000);
  scene.add(sunLight);
  const hemi = new THREE.HemisphereLight(0x93b4d8, 0x2a2418, 0.55);
  scene.add(hemi);
  // cool fill from the side opposite the sun keeps shadowed flanks readable
  const fillLight = new THREE.DirectionalLight(0xa9c8e8, 0.5);
  scene.add(fillLight);
  scene.environmentIntensity = 0.30;

  // soft contact shadow under the aircraft
  const shadowMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(20, 13),
    new THREE.MeshBasicMaterial({
      map: makeSoftShadowTexture(128), transparent: true, depthWrite: false,
      opacity: 0.4, color: 0x000000, toneMapped: false,
    })
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.renderOrder = 2;
  scene.add(shadowMesh);

  const flight = new FlightModel(terrain);
  const audio = new AudioSystem();
  const hud = new HUD();
  const game = new Game(scene, camera, terrain, sky, flight, aircraft, audio, hud);

  function applySky() {
    sunLight.color.copy(sky.sunColor);
    sunLight.position.copy(sky.sunDir).multiplyScalar(4000);
    fillLight.position.copy(sky.sunDir).multiplyScalar(-2600).setY(900);
    hemi.color.copy(sky.ambSky);
    hemi.groundColor.copy(sky.ambGround);
    scene.fog.color.copy(sky.fogColor);
    terrain.updateUniforms({
      sunDir: sky.sunDir, sunColor: sky.sunColor, ambSky: sky.ambSky,
      ambGround: sky.ambGround, fogColor: sky.fogColor, fogDensity: WORLD.fogDensity,
    });
    ocean.update(0, 0, sky.sunDir, sky.sunColor, sky.fogColor, WORLD.fogDensity, 0, camera.position.y);
  }
  applySky();

  /* ---------------- post-processing ---------------- */
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));

  const ClampShader = {
    uniforms: { tDiffuse: { value: null } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tDiffuse;
      varying vec2 vUv;
      void main(){
        vec4 c = texture2D(tDiffuse, vUv);
        if (isnan(c.r) || isnan(c.g) || isnan(c.b) || isinf(c.r) || isinf(c.g) || isinf(c.b)) c.rgb = vec3(0.0);
        c.rgb = clamp(c.rgb, vec3(0.0), vec3(60.0));
        gl_FragColor = c;
      }
    `,
  };
  composer.addPass(new ShaderPass(ClampShader));

  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.15, 0.45, 1.9);
  composer.addPass(bloom);
  game.bloom = bloom;

  const GradeShader = {
    uniforms: {
      tDiffuse: { value: null }, uTime: { value: 0 }, uVignette: { value: 0.9 },
      uGrain: { value: 0.035 }, uSat: { value: 1.05 },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tDiffuse; uniform float uTime, uVignette, uGrain, uSat;
      varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
      void main(){
        vec4 c = texture2D(tDiffuse, vUv);
        vec2 q = vUv - 0.5;
        c.rgb *= 1.0 - dot(q,q) * uVignette * 0.8;
        float l = dot(c.rgb, vec3(0.2126,0.7152,0.0722));
        c.rgb = mix(vec3(l), c.rgb, uSat);
        c.rgb += (hash(vUv * 1024.0 + uTime) - 0.5) * uGrain * 0.035;
        gl_FragColor = c;
      }
    `,
  };
  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);
  composer.addPass(new OutputPass());
  composer.addPass(new SMAAPass(innerWidth, innerHeight));

  /* ---------------- input ---------------- */
  const keys = new Set();
  const input = { pitch: 0, roll: 0, yaw: 0, boost: false, brake: false };

  addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    keys.add(e.code);
    if (e.code === 'KeyC') {
      game.cameraMode = game.cameraMode === 'chase' ? 'cockpit' : 'chase';
      hud.setCameraUI(game.cameraMode);
      hud.toast(game.cameraMode === 'cockpit' ? 'COCKPIT VIEW' : 'CHASE VIEW', 1400);
    }
    if (e.code === 'KeyM') {
      const m = audio.toggleMute();
      hud.toast(m ? 'AUDIO MUTED' : 'AUDIO ON', 1200);
    }
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  function readInput(dt) {
    const k = (c) => keys.has(c);
    input.pitch = (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0);
    input.roll = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0);
    // Q = left rudder, E = right rudder (E maps to a negative local-Y yaw)
    input.yaw = (k('KeyQ') ? 1 : 0) - (k('KeyE') ? 1 : 0);
    input.boost = k('ShiftLeft') || k('ShiftRight');
    input.brake = k('Space');
    let thr = 0;
    if (k('KeyR')) thr += 1;
    if (k('KeyF')) thr -= 1;
    flight.throttle = clamp(flight.throttle + thr * dt * 0.55, 0, 1);
    return input;
  }

  /* ---------------- resize ---------------- */
  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    composer.setSize(innerWidth, innerHeight);
  });

  /* ---------------- fixed QA view ---------------- */
  let fixedView = null;
  const camParam = new URLSearchParams(location.search).get('cam');
  if (camParam) {
    const v = camParam.split(',').map(Number);
    if (v.length === 6 && v.every(n => !isNaN(n))) fixedView = v;
  }

  /* ---------------- loop ---------------- */
  const timer = new THREE.Timer();
  timer.connect(document);
  const UP = new THREE.Vector3(0, 1, 0);
  const shadowNormal = new THREE.Vector3();
  let elapsed = 0;
  let fpsAcc = 0, fpsFrames = 0, qualityChecked = false;

  function frame() {
    timer.update();
    const rawDt = timer.getDelta();
    const dt = Math.min(0.05, rawDt);
    elapsed += dt;

    const inp = readInput(dt);
    game.update(dt, inp);

    if (fixedView) {
      camera.position.set(fixedView[0], fixedView[1], fixedView[2]);
      camera.lookAt(fixedView[3], fixedView[4], fixedView[5]);
      camera.fov = 62;
      camera.updateProjectionMatrix();
    }

    // contact shadow: sits on the terrain under the aircraft
    const p = flight.pos;
    const ground = terrain.heightAt(p.x, p.z);
    const alt = p.y - ground;
    shadowMesh.position.set(p.x, Math.max(ground, 0.15) + 0.5, p.z);
    terrain.normalAt(p.x, p.z, shadowNormal);
    shadowMesh.quaternion.setFromUnitVectors(UP, shadowNormal);
    shadowMesh.rotateX(-Math.PI / 2);
    shadowMesh.material.opacity = clamp(1 - alt / 320, 0, 1) * (alt > 0 ? 0.5 : 0);
    shadowMesh.scale.setScalar(1 + alt * 0.004);

    sky.update(dt, camera);
    scatter.update(dt, elapsed);
    const fogDensity = game.fogDensity();
    ocean.update(dt, elapsed, sky.sunDir, sky.sunColor, sky.fogColor, fogDensity, game.storm, camera.position.y);
    terrain.updateUniforms({
      sunDir: sky.sunDir, sunColor: sky.sunColor, fogColor: sky.fogColor,
      ambSky: sky.ambSky, ambGround: sky.ambGround,
      fogDensity, time: elapsed,
    });
    sky.clouds.visible = game.storm > 0.05;
    sky.cloudMat.uniforms.uStorm.value = game.storm;

    // storm grading: dim the sun, thicken the air, pull exposure down
    sunLight.intensity = 1.55 * (1 - game.storm * 0.55);
    fillLight.intensity = 0.5 * (1 - game.storm * 0.3);
    renderer.toneMappingExposure = 0.44 * (1 - game.storm * 0.22);
    sky.sky.material.uniforms.showSunDisc.value = 1 - game.storm * 0.9;

    grade.uniforms.uTime.value = elapsed;
    composer.render();

    // adaptive quality: drop resolution once if the GPU is struggling.
    // use the unclamped delta so a 15 fps frame cannot look like 20 fps
    fpsAcc += Math.min(rawDt, 0.25); fpsFrames++;
    if (!qualityChecked && fpsAcc > 3.5) {
      qualityChecked = true;
      const fps = fpsFrames / fpsAcc;
      if (fps < 42) {
        renderer.setPixelRatio(Math.min(devicePixelRatio, 1.0));
        composer.setSize(innerWidth, innerHeight);
        if (fps < 30) bloom.enabled = false;
      }
    }

    requestAnimationFrame(frame);
  }

  frame();
  document.getElementById('loading')?.remove();

  window.__skyfall = { scene, camera, renderer, terrain, sky, ocean, scatter, aircraft, flight, game, hud, composer, bloom, audio };
  window.THREE = THREE;
}

// Let the loading overlay paint before the synchronous world build starts;
// otherwise the main thread blocks on terrain generation and the screen
// stays black for the first second or two.
setTimeout(boot, 40);
