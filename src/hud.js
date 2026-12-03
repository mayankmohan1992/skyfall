/* ============================================================
   HUD — glass flight instruments, compass tape, gate marker,
   minimap, menus. Plain DOM + canvas, no assets.
   ============================================================ */
import * as THREE from 'three';
import { clamp } from './util.js';

const CSS = `
:root{
  --ink:#e9f4f7; --dim:#8fa6ad; --cyan:#5fe3ff; --amber:#ffb24a;
  --red:#ff5a45; --glass:rgba(8,16,20,.52); --line:rgba(150,220,235,.20);
}
#ui, #ui *{box-sizing:border-box}
#ui{position:fixed;inset:0;pointer-events:none;font-family:"Bahnschrift","DIN Alternate","Segoe UI",system-ui,sans-serif;color:var(--ink);user-select:none}
#ui button{font-family:inherit;cursor:pointer;pointer-events:auto}
.mono{font-family:"Cascadia Mono","SF Mono",Consolas,ui-monospace,monospace;font-variant-numeric:tabular-nums}
.hidden{display:none!important}

/* ---------- flight HUD ---------- */
#hud{position:absolute;inset:0;opacity:0;transition:opacity .6s ease}
#hud.on{opacity:1}
.panel{background:linear-gradient(180deg,rgba(7,14,18,.82),rgba(4,10,13,.66));border:1px solid rgba(150,220,235,.28);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.07),0 8px 28px rgba(0,0,0,.35);backdrop-filter:blur(9px)}
#topbar{position:absolute;top:18px;left:22px;display:flex;gap:14px;align-items:flex-start}
.chip{padding:9px 13px 8px;border-radius:2px}
.chip .k{font-size:9px;letter-spacing:.22em;color:#a7c2ca;text-transform:uppercase;text-shadow:0 1px 2px rgba(0,0,0,.6)}
.chip .v{font-size:19px;letter-spacing:.06em;margin-top:2px;line-height:1;color:#f5fdff;text-shadow:0 1px 3px rgba(0,0,0,.55)}
.chip .v small{font-size:10px;color:var(--dim);letter-spacing:.12em;margin-left:3px}
#bestBox{position:absolute;top:18px;right:22px;text-align:right}
#bestBox .v{color:var(--amber)}

#compassWrap{position:absolute;top:16px;left:50%;transform:translateX(-50%);width:min(520px,46vw);height:44px;overflow:hidden;
  background:linear-gradient(180deg,rgba(7,14,18,.62),rgba(4,10,13,.26));
  border-top:1px solid rgba(150,220,235,.10);
  -webkit-mask-image:linear-gradient(90deg,transparent,#000 18%,#000 82%,transparent);mask-image:linear-gradient(90deg,transparent,#000 18%,#000 82%,transparent)}
#compass{position:absolute;top:0;left:50%;height:100%;will-change:transform}
#compass .t{position:absolute;top:26px;width:1px;background:rgba(190,235,245,.45)}
#compass .t.maj{top:20px;height:16px;background:rgba(225,248,252,.8)}
#compass .l{position:absolute;top:0;transform:translateX(-50%);font-size:9px;letter-spacing:.14em;color:rgba(180,215,225,.85)}
#compass .l.cardinal{color:var(--ink);font-size:11px}
#compass .needle{position:absolute;left:50%;top:34px;width:0;height:0;transform:translateX(-50%);
  border-left:5px solid transparent;border-right:5px solid transparent;border-bottom:7px solid var(--amber)}
#hdgNum{position:absolute;left:50%;top:3px;transform:translateX(-50%);font-size:10px;letter-spacing:.18em;color:var(--amber)}

#marker{position:absolute;width:74px;height:74px;transform:translate(-50%,-50%);transition:opacity .2s}
#marker .diamond{position:absolute;inset:22px;border:1.5px solid var(--amber);transform:rotate(45deg);box-shadow:0 0 14px rgba(255,178,74,.35)}
#marker .d{position:absolute;left:50%;bottom:-11px;transform:translateX(-50%);font-size:9px;letter-spacing:.12em;color:var(--amber);white-space:nowrap}
#marker .chev{position:absolute;left:50%;top:50%;width:20px;height:20px;margin:-10px;border-top:2px solid var(--amber);border-right:2px solid var(--amber);transform-origin:center}
#marker.edge .diamond{inset:26px}
#marker.edge .chev{display:block}
#marker:not(.edge) .chev{display:none}

#gauges{position:absolute;left:22px;bottom:22px;display:flex;gap:12px;align-items:flex-end}
.gauge{padding:11px 14px 10px;min-width:118px;border-radius:2px}
.gauge .k{font-size:9px;letter-spacing:.2em;color:#a7c2ca}
.gauge .v{font-size:30px;line-height:1.02;letter-spacing:.02em;color:#f7feff;text-shadow:0 1px 3px rgba(0,0,0,.55)}
.gauge .v small{font-size:10px;color:var(--dim);margin-left:4px;letter-spacing:.1em}
.gauge .bar{height:2px;margin-top:8px;background:rgba(140,200,215,.18);position:relative;overflow:hidden}
.gauge .bar i{position:absolute;left:0;top:0;bottom:0;background:var(--cyan);width:50%}
.gauge.t .bar i{background:var(--amber)}

#rightGauges{position:absolute;right:22px;bottom:22px;display:flex;flex-direction:column;gap:10px;align-items:flex-end}
#rightGauges .gauge{min-width:158px}
#rightGauges .gauge .v{font-size:20px}
.thr{display:flex;align-items:center;gap:8px;margin-top:6px}
.thr .bar{flex:1;height:3px;background:rgba(140,200,215,.18);position:relative}
.thr .bar i{position:absolute;left:0;top:0;bottom:0;background:var(--amber)}
.thr span{font-size:9px;color:var(--dim);letter-spacing:.14em;width:34px;text-align:right}

#minimapWrap{position:absolute;right:22px;top:78px;width:186px;padding:8px;border-radius:2px}
#minimap{display:block;width:170px;height:170px}
#mmLabel{display:flex;justify-content:space-between;font-size:8px;letter-spacing:.2em;color:var(--dim);margin-top:5px}

#hint{position:absolute;left:50%;bottom:22px;transform:translateX(-50%);font-size:9px;letter-spacing:.16em;color:rgba(180,210,220,.55);text-align:center}
#hint b{color:rgba(220,240,245,.8);font-weight:500}

#warn{position:absolute;left:50%;top:58%;transform:translate(-50%,-50%);text-align:center;opacity:0;transition:opacity .18s}
#warn.on{opacity:1}
#warn div{font-size:15px;letter-spacing:.42em;color:var(--red);text-shadow:0 0 18px rgba(255,60,40,.55)}
#warn small{display:block;font-size:9px;letter-spacing:.22em;color:rgba(255,160,140,.8);margin-top:6px}

#toast{position:absolute;left:50%;top:22%;transform:translateX(-50%);padding:8px 18px;font-size:11px;letter-spacing:.32em;
  color:#dff6fb;background:rgba(6,16,20,.55);border-top:1px solid rgba(120,220,240,.35);border-bottom:1px solid rgba(120,220,240,.35);
  opacity:0;transition:opacity .3s;white-space:nowrap}
#toast.on{opacity:1}

#flash{position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at center,transparent 40%,rgba(255,255,255,.85) 140%);opacity:0}
#damage{position:absolute;inset:0;pointer-events:none;box-shadow:inset 0 0 140px rgba(255,40,20,0);transition:box-shadow .5s}
#damage.on{box-shadow:inset 0 0 160px rgba(255,40,20,.55);transition:box-shadow .06s}

/* ---------- overlays ---------- */
.overlay{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:auto;
  background:radial-gradient(ellipse at 50% 40%,rgba(4,10,12,.10),rgba(3,8,10,.64));backdrop-filter:blur(2px)}
.overlay.hidden{display:none}
.card{width:min(760px,88vw);max-height:92vh;overflow:auto;padding:38px 42px 34px;background:linear-gradient(160deg,rgba(10,20,24,.80),rgba(5,11,14,.72));
  border:1px solid rgba(140,220,235,.22);box-shadow:0 30px 90px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,255,255,.08)}
.kicker{font-size:9px;letter-spacing:.5em;color:var(--cyan);text-transform:uppercase}
h1.title{font-size:clamp(46px,7.4vw,82px);line-height:.92;margin:12px 0 8px;font-weight:300;letter-spacing:.24em}
h1.title b{font-weight:600;color:#fff}
.sub{font-size:12px;letter-spacing:.26em;color:var(--dim);text-transform:uppercase}
.rule{height:1px;background:linear-gradient(90deg,rgba(120,220,240,.55),rgba(120,220,240,.04));margin:22px 0}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:26px}
.ctrl{display:flex;justify-content:space-between;font-size:10.5px;letter-spacing:.12em;color:var(--dim);padding:5px 0;border-bottom:1px solid rgba(140,200,215,.09)}
.ctrl b{color:var(--ink);font-weight:500}
.note{font-size:10px;line-height:1.7;letter-spacing:.06em;color:rgba(170,200,210,.7);max-width:420px}
.note em{color:var(--cyan);font-style:normal}
.actions{display:flex;gap:12px;align-items:center;margin-top:26px}
.btn{background:transparent;border:1px solid rgba(140,220,235,.4);color:var(--ink);padding:12px 22px;font-size:10px;
  letter-spacing:.26em;text-transform:uppercase;transition:.18s;position:relative;overflow:hidden}
.btn:hover{background:rgba(120,220,240,.10);border-color:rgba(160,240,255,.8)}
.btn.primary{background:var(--amber);border-color:var(--amber);color:#100a02;font-weight:700}
.btn.primary:hover{background:#ffc266}
.btn.ghost{border-color:rgba(140,200,215,.18);color:var(--dim)}
.best{font-size:10px;letter-spacing:.2em;color:var(--dim);margin-left:auto}
.best b{color:var(--amber);font-weight:500}
.settings{display:grid;grid-template-columns:1fr 1fr;gap:18px 26px;margin-top:6px}
.setting label{display:block;font-size:9px;letter-spacing:.22em;color:var(--dim);margin-bottom:7px;text-transform:uppercase}
.setting input[type=range]{width:100%;accent-color:#ffb24a;height:2px}
.seg{display:flex;border:1px solid rgba(140,200,215,.2)}
.seg button{flex:1;background:transparent;border:0;color:var(--dim);padding:8px 4px;font-size:9px;letter-spacing:.16em}
.seg button.on{background:rgba(120,220,240,.14);color:var(--ink)}
.result{display:flex;gap:36px;align-items:flex-end;margin:20px 0 8px}
.result .big{font-size:64px;line-height:1;letter-spacing:.02em}
.result .lbl{font-size:9px;letter-spacing:.26em;color:var(--dim);margin-bottom:6px}
.newbest{color:var(--amber);font-size:10px;letter-spacing:.3em;margin-top:6px}
@media (max-width:700px){.cols{grid-template-columns:1fr}#minimapWrap{display:none}.gauge{min-width:92px}}
@media (max-height:760px){
  .card{padding:22px 26px 20px;max-height:94vh}
  h1.title{font-size:clamp(34px,5.2vw,52px);margin:6px 0 6px}
  .rule{margin:12px 0}
  .actions{margin-top:14px}
  .sub{font-size:10px}
  .ctrl{font-size:9.5px;padding:3px 0}
  .note{font-size:9.5px;line-height:1.6}
}
`;

const COMPASS_LABELS = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };

export function fmtTime(t, dash = true) {
  if (t == null || t < 0) return '--:--.--';
  if (!t && dash) return '--:--.--';
  const m = Math.floor(t / 60);
  const s = t % 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
}

export class HUD {
  constructor() {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);

    this.root = document.createElement('div');
    this.root.id = 'ui';
    this.root.innerHTML = `
      <div id="flash"></div>
      <div id="damage"></div>
      <div id="hud">
        <div id="topbar">
          <div class="panel chip"><div class="k">Gate</div><div class="v mono" id="ringV">01<small>/14</small></div></div>
          <div class="panel chip"><div class="k">Elapsed</div><div class="v mono" id="timeV">--:--.--</div></div>
        </div>
        <div id="bestBox" class="panel chip"><div class="k">Best run</div><div class="v mono" id="bestV">--:--.--</div></div>
        <div id="compassWrap"><div id="compass"><div class="needle"></div></div></div>
        <div id="marker"><div class="diamond"></div><div class="chev"></div><div class="d"></div></div>
        <div id="gauges">
          <div class="panel gauge"><div class="k">Airspeed</div><div class="v mono" id="spdV">0<small>KM/H</small></div><div class="bar"><i id="spdBar"></i></div></div>
          <div class="panel gauge"><div class="k">Altitude</div><div class="v mono" id="altV">0<small>M</small></div><div class="bar"><i id="altBar"></i></div></div>
        </div>
        <div id="minimapWrap" class="panel"><canvas id="minimap" width="340" height="340"></canvas><div id="mmLabel"><span>ARCHIPELAGO</span><span id="mmHdg">N 000</span></div></div>
        <div id="rightGauges">
          <div class="panel gauge"><div class="k">Throttle</div><div class="thr"><div class="bar"><i id="thrBar"></i></div><span id="thrV">60%</span></div>
            <div class="k" style="margin-top:11px">Boost</div><div class="thr"><div class="bar"><i id="boostBar" style="background:var(--cyan)"></i></div><span id="boostV">100%</span></div>
            <div class="k" style="margin-top:11px">G-load</div><div class="v mono" style="font-size:15px;margin-top:3px" id="gV">1.0 G</div>
          </div>
        </div>
        <div id="warn"><div id="warnT">STALL</div><small id="warnS">NOSE DOWN · ADD POWER</small></div>
        <div id="hint"><b>W/S</b> pitch · <b>A/D</b> roll · <b>Q/E</b> rudder · <b>SHIFT</b> boost · <b>SPACE</b> airbrake · <b>C</b> camera · <b>ESC</b> pause</div>
      </div>
      <div id="toast"></div>

      <div id="menu" class="overlay">
        <div class="card">
          <div class="kicker">Procedural flight trial</div>
          <h1 class="title">SKY<b>FALL</b></h1>
          <div class="sub">Fourteen gates · one archipelago · no assets</div>
          <div class="rule"></div>
          <div class="cols">
            <div>
              <div class="ctrl"><span>Pitch</span><b>W / S · ↑ ↓</b></div>
              <div class="ctrl"><span>Roll</span><b>A / D · ← →</b></div>
              <div class="ctrl"><span>Rudder</span><b>Q / E</b></div>
              <div class="ctrl"><span>Throttle</span><b>R / F</b></div>
              <div class="ctrl"><span>Boost</span><b>Shift</b></div>
              <div class="ctrl"><span>Airbrake</span><b>Space</b></div>
              <div class="ctrl"><span>Camera</span><b>C</b></div>
              <div class="ctrl"><span>Pause</span><b>Esc</b></div>
            </div>
            <div class="note">
              Every cliff, palm, wave and cloud in this world is generated by code at load time —
              no models, no image textures, no audio files. Fly the amber gate, then thread the
              chain around the volcano and out to the north-east islet.
              <br><br>
              <em>Keep your speed above 45 m/s.</em> Bank to turn; the aircraft is a glider with an engine.
            </div>
          </div>
          <div class="actions">
            <button class="btn primary" id="btnStart">Begin flight</button>
            <div class="best">BEST <b id="menuBest">--:--.--</b></div>
          </div>
        </div>
      </div>

      <div id="pause" class="overlay hidden">
        <div class="card">
          <div class="kicker">Flight suspended</div>
          <h1 class="title" style="font-size:clamp(34px,4.6vw,54px)">PAUSED</h1>
          <div class="rule"></div>
          <div class="settings">
            <div class="setting"><label>Sun elevation <span id="sunV">10°</span></label>
              <input type="range" id="sunSlider" min="2" max="55" step="0.5" value="10.5"></div>
            <div class="setting"><label>Camera</label>
              <div class="seg"><button data-cam="chase" class="on">Chase</button><button data-cam="cockpit">Cockpit</button></div></div>
            <div class="setting"><label>Weather</label>
              <div class="seg"><button data-weather="clear" class="on">Clear</button><button data-weather="storm">Storm</button></div></div>
            <div class="setting"><label>Bloom</label>
              <div class="seg"><button data-bloom="on" class="on">On</button><button data-bloom="off">Off</button></div></div>
          </div>
          <div class="actions">
            <button class="btn primary" id="btnResume">Resume</button>
            <button class="btn ghost" id="btnRestart">Restart run</button>
            <button class="btn ghost" id="btnQuit">Main menu</button>
          </div>
        </div>
      </div>

      <div id="finish" class="overlay hidden">
        <div class="card">
          <div class="kicker">Course complete</div>
          <h1 class="title" style="font-size:clamp(34px,4.6vw,54px)">LANDED</h1>
          <div class="rule"></div>
          <div class="result">
            <div><div class="lbl">Final time</div><div class="big mono" id="finTime">--:--.--</div><div class="newbest hidden" id="finBest">NEW COURSE RECORD</div></div>
            <div><div class="lbl">Best</div><div class="mono" style="font-size:22px" id="finBestT">--:--.--</div></div>
            <div><div class="lbl">Splashdowns</div><div class="mono" style="font-size:22px" id="finCrash">0</div></div>
          </div>
          <div class="actions">
            <button class="btn primary" id="btnAgain">Fly again</button>
            <button class="btn ghost" id="btnMenu">Main menu</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(this.root);
    // memoise lookups: updateFlight calls $() dozens of times per tick
    const cache = new Map();
    this.$ = (id) => {
      let el = cache.get(id);
      if (!el) { el = this.root.querySelector('#' + id); if (el) cache.set(id, el); }
      return el;
    };

    this.game = null;
    this._buildCompass();
    this._bind();
    this._toastTimer = 0;
    this._flash = 0;
    this._flashShown = -1;
    this._fwd = new THREE.Vector3();
    this._proj = new THREE.Vector3();
    this._markerChev = this.root.querySelector('#marker .chev');
    this._markerD = this.root.querySelector('#marker .d');
    this._mmCtx = null;
  }

  setGame(game) {
    this.game = game;
    this.$('menuBest').textContent = fmtTime(game.bestTime);
    this.$('bestV').textContent = fmtTime(game.bestTime);
    this.$('ringV').innerHTML = `01<small>/${game.rings.length}</small>`;
    this._buildMinimap();
  }

  _bind() {
    this.$('btnStart').addEventListener('click', () => {
      this.$('menu').classList.add('hidden');
      this.game.start();
    });
    this.$('btnResume').addEventListener('click', () => this.game.resume());
    this.$('btnRestart').addEventListener('click', () => {
      this.showPause(false);
      this.game.start();
    });
    this.$('btnQuit').addEventListener('click', () => {
      this.game.toMenu();
      this.$('menu').classList.remove('hidden');
    });
    this.$('btnAgain').addEventListener('click', () => {
      this.$('finish').classList.add('hidden');
      this.game.start();
    });
    this.$('btnMenu').addEventListener('click', () => {
      this.$('finish').classList.add('hidden');
      this.game.toMenu();
      this.$('menu').classList.remove('hidden');
    });

    const slider = this.$('sunSlider');
    slider.addEventListener('input', () => {
      this.$('sunV').textContent = `${parseFloat(slider.value).toFixed(0)}°`;
      this.game.setTimeOfDay(parseFloat(slider.value), false);
    });
    slider.addEventListener('change', () => {
      this.game.setTimeOfDay(parseFloat(slider.value), true);
    });

    this.root.querySelectorAll('[data-cam]').forEach(b => b.addEventListener('click', () => {
      this.root.querySelectorAll('[data-cam]').forEach(x => x.classList.remove('on'));
      b.classList.add('on');
      this.game.cameraMode = b.dataset.cam;
    }));
    this.root.querySelectorAll('[data-weather]').forEach(b => b.addEventListener('click', () => {
      this.root.querySelectorAll('[data-weather]').forEach(x => x.classList.remove('on'));
      b.classList.add('on');
      this.game.setStorm(b.dataset.weather === 'storm');
    }));
    this.root.querySelectorAll('[data-bloom]').forEach(b => b.addEventListener('click', () => {
      this.root.querySelectorAll('[data-bloom]').forEach(x => x.classList.remove('on'));
      b.classList.add('on');
      if (this.game.bloom) this.game.bloom.enabled = b.dataset.bloom === 'on';
    }));

    addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.game) {
        if (this.game.state === 'flying') this.game.pause();
        else if (this.game.state === 'paused') this.game.resume();
      }
    });
  }

  _buildCompass() {
    const c = this.$('compass');
    this.compassTicks = [];
    for (let deg = 0; deg < 360; deg += 5) {
      const t = document.createElement('div');
      t.className = 't' + (deg % 30 === 0 ? ' maj' : '');
      t.style.left = '50%';
      t.style.top = deg % 30 === 0 ? '20px' : '26px';
      t.style.height = deg % 30 === 0 ? '16px' : '9px';
      t.dataset.deg = deg;
      c.appendChild(t);
      this.compassTicks.push(t);
      if (deg % 45 === 0) {
        const l = document.createElement('div');
        const norm = ((deg % 360) + 360) % 360;
        l.className = 'l' + (norm % 90 === 0 ? ' cardinal' : '');
        l.style.left = '50%';
        l.textContent = COMPASS_LABELS[norm] ?? String(norm).padStart(3, '0');
        l.dataset.deg = deg;
        c.appendChild(l);
        this.compassTicks.push(l);
      }
    }
    const num = document.createElement('div');
    num.id = 'hdgNum';
    num.className = 'mono';
    num.textContent = '000°';
    c.appendChild(num);
    this.$('hdgNum') || c.appendChild(num);
    c.style.width = '0px';
    this.compassScale = 4.2; // px per degree
  }

  _buildMinimap() {
    const game = this.game;
    if (!game) return;
    const S = 170;
    const off = document.createElement('canvas');
    off.width = off.height = S;
    const c = off.getContext('2d');
    c.fillStyle = '#0a1a20';
    c.fillRect(0, 0, S, S);
    const img = c.createImageData(S, S);
    const t = game.terrain;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const wx = (x / S) * 9000 - 4500;
        const wz = (y / S) * 9000 - 4500;
        const h = t.heightAt(wx, wz);
        const i = (y * S + x) * 4;
        if (h > 1) {
          const v = Math.min(1, h / 420);
          img.data[i] = 26 + v * 60;
          img.data[i + 1] = 46 + v * 70;
          img.data[i + 2] = 40 + v * 54;
          img.data[i + 3] = 255;
        } else {
          img.data[i] = 8; img.data[i + 1] = 26; img.data[i + 2] = 34;
          img.data[i + 3] = 255;
        }
      }
    }
    c.putImageData(img, 0, 0);
    this._mmBase = off;
    // paint once now so the panel is never blank before the first HUD tick
    this._drawMinimap();
  }

  setCameraUI(mode) {
    this.root.querySelectorAll('[data-cam]').forEach(x => x.classList.toggle('on', x.dataset.cam === mode));
  }

  showHud(on) {
    this.$('hud').classList.toggle('on', on);
    if (!on) this.$('warn').classList.remove('on');
  }

  showPause(on) {
    this.$('pause').classList.toggle('hidden', !on);
  }

  showFinish(t, best, isBest, crashes) {
    this.$('finish').classList.remove('hidden');
    this.$('finTime').textContent = fmtTime(t);
    this.$('finBestT').textContent = fmtTime(best);
    this.$('finCrash').textContent = String(crashes);
    this.$('finBest').classList.toggle('hidden', !isBest);
    this.$('bestV').textContent = fmtTime(best);
    this.$('menuBest').textContent = fmtTime(best);
  }

  ringCollected(n, total) {
    this.$('ringV').innerHTML = `${String(Math.min(n + 1, total)).padStart(2, '0')}<small>/${total}</small>`;
    this.toast(`GATE ${String(n).padStart(2, '0')} CLEARED`, 1100);
  }

  toast(text, ms = 1800) {
    const el = this.$('toast');
    el.textContent = text;
    el.classList.add('on');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.classList.remove('on'), ms);
  }

  flashDamage() {
    const d = this.$('damage');
    d.classList.add('on');
    setTimeout(() => d.classList.remove('on'), 160);
  }

  setFlash(v) {
    if (Math.abs(v - this._flashShown) < 0.002) return;
    this._flashShown = v;
    this.$('flash').style.opacity = v.toFixed(3);
  }

  updateFlight(res, nextRing, raceTime) {
    if (!res || !this.game) return;
    const f = this.game.flight;
    const kmh = Math.round(f.speed * 3.6);
    const spdEl = this.$('spdV');
    if (spdEl.firstChild) spdEl.firstChild.nodeValue = String(kmh);
    this.$('spdBar').style.width = `${clamp(kmh / 550, 0, 1) * 100}%`;
    const alt = Math.max(0, Math.round(f.pos.y));
    const altEl = this.$('altV');
    if (altEl.firstChild) altEl.firstChild.nodeValue = alt.toLocaleString('en-US');
    this.$('altBar').style.width = `${clamp(alt / 1200, 0, 1) * 100}%`;
    this.$('thrBar').style.width = `${Math.round(f.throttle * 100)}%`;
    this.$('thrV').textContent = `${Math.round(f.throttle * 100)}%`;
    this.$('boostBar').style.width = `${Math.round(f.boost)}%`;
    this.$('boostV').textContent = `${Math.round(f.boost)}%`;
    this.$('gV').textContent = `${f.gLoad.toFixed(1)} G`;
    this.$('timeV').textContent = fmtTime(raceTime, false);
    this.$('bestV').textContent = fmtTime(this.game.bestTime);

    // compass
    const fwd = f.forward(this._fwd);
    let hdg = Math.atan2(fwd.x, -fwd.z) * 180 / Math.PI;
    if (hdg < 0) hdg += 360;
    const scale = this.compassScale;
    for (const el of this.compassTicks) {
      const deg = parseFloat(el.dataset.deg);
      let d = ((deg - hdg + 540) % 360) - 180;
      const base = el.classList.contains('l') ? 'translateX(-50%) ' : '';
      el.style.transform = `${base}translateX(${(d * scale).toFixed(1)}px)`;
      el.style.opacity = Math.abs(d) > 62 ? 0 : String(Math.min(1, (62 - Math.abs(d)) / 16));
    }
    const hdgNum = this.$('hdgNum');
    if (hdgNum) hdgNum.textContent = `${String(Math.round(hdg)).padStart(3, '0')}°`;
    this.$('mmHdg').textContent = `${COMPASS_LABELS[Math.round(hdg / 45) * 45 % 360] || ''} ${String(Math.round(hdg)).padStart(3, '0')}`;

    // warnings
    const warn = this.$('warn');
    let w = null, s = '';
    if (f.stall > 0.25 && f.speed < 46) { w = 'STALL'; s = 'NOSE DOWN · ADD POWER'; }
    else if (alt < 60 && fwd.y < -0.05) { w = 'PULL UP'; s = 'TERRAIN PROXIMITY'; }
    if (w) {
      if (this.$('warnT').textContent !== w) this.$('warnT').textContent = w;
      this.$('warnS').textContent = s;
      warn.classList.add('on');
    } else warn.classList.remove('on');

    // gate marker projection
    const marker = this.$('marker');
    if (nextRing) {
      const p = this._proj.copy(nextRing.pos).project(this.game.camera);
      const behind = p.z > 1;
      let sx = (p.x * 0.5 + 0.5) * innerWidth;
      let sy = (-p.y * 0.5 + 0.5) * innerHeight;
      let edge = false;
      if (behind || sx < 70 || sx > innerWidth - 70 || sy < 90 || sy > innerHeight - 90) {
        edge = true;
        const cx = innerWidth / 2, cy = innerHeight / 2;
        let dx = sx - cx, dy = sy - cy;
        if (behind) { dx = -dx; dy = -dy; }
        const ang = Math.atan2(dy, dx);
        const rx = (innerWidth / 2 - 90) / Math.max(Math.abs(Math.cos(ang)), 0.001);
        const ry = (innerHeight / 2 - 110) / Math.max(Math.abs(Math.sin(ang)), 0.001);
        const r = Math.min(rx, ry);
        sx = cx + Math.cos(ang) * r;
        sy = cy + Math.sin(ang) * r;
        this._markerChev.style.transform = `rotate(${ang + Math.PI / 4}rad)`;
      }
      marker.style.left = sx + 'px';
      marker.style.top = sy + 'px';
      marker.classList.toggle('edge', edge);
      marker.style.opacity = 1;
      const dist = this.game.flight.pos.distanceTo(nextRing.pos);
      this._markerD.textContent = `${Math.round(dist)} M`;
    } else {
      marker.style.opacity = 0;
    }

    this._mmTick = (this._mmTick || 0) + 1;
    if (this._mmTick % 3 === 0) this._drawMinimap();
  }

  updateFlightInfo(flight, storm) {
    this._storm = storm;
  }

  _drawMinimap() {
    const cv = this.$('minimap');
    if (!cv || !this._mmBase) return;
    const c = this._mmCtx || (this._mmCtx = cv.getContext('2d'));
    const S = cv.width;
    c.clearRect(0, 0, S, S);
    c.drawImage(this._mmBase, 0, 0, S, S);

    const toMap = (x, z) => [((x + 4500) / 9000) * S, ((z + 4500) / 9000) * S];
    // gates
    const g = this.game;
    for (let i = 0; i < g.rings.length; i++) {
      const r = g.rings[i];
      const [mx, my] = toMap(r.pos.x, r.pos.z);
      c.beginPath();
      c.arc(mx, my, i === g.nextRing ? 5.5 : 3, 0, Math.PI * 2);
      c.fillStyle = i === g.nextRing ? '#ffb24a' : 'rgba(120,220,240,.55)';
      c.fill();
      if (i === g.nextRing) {
        c.strokeStyle = 'rgba(255,178,74,.5)';
        c.lineWidth = 2;
        c.beginPath(); c.arc(mx, my, 10, 0, Math.PI * 2); c.stroke();
      }
    }
    // lighthouse
    const [lx, ly] = toMap(1380, 980);
    c.fillStyle = '#ffdcaa';
    c.fillRect(lx - 2, ly - 2, 4, 4);
    // aircraft
    const f = g.flight;
    const [px, py] = toMap(f.pos.x, f.pos.z);
    const fwd = f.forward(this._fwd);
    const ang = Math.atan2(fwd.x, -fwd.z);
    c.save();
    c.translate(px, py);
    c.rotate(ang);
    c.beginPath();
    c.moveTo(0, -9); c.lineTo(6, 7); c.lineTo(0, 4); c.lineTo(-6, 7); c.closePath();
    c.fillStyle = '#eaf8fb';
    c.shadowColor = 'rgba(120,240,255,.8)';
    c.shadowBlur = 8;
    c.fill();
    c.restore();
    // north marker
    c.fillStyle = 'rgba(180,220,230,.6)';
    c.font = '16px monospace';
    c.fillText('N', 8, 22);
  }
}
