/* WebXR stage (ES module, loaded on demand). A presentation client only: the practice and drill engines keep
   running in the page, and this module mirrors their state (prompt, clock, signals, audience) into a 3D scene.
   Controllers: trigger = main action, grip = second action. Headsets only: desktop and phones use the 2D audience view (js/stage.js). */
import * as THREE from './three.module.js';

// Timing lights (green / amber / red), as on a club timing box
const LIGHT = { g: 0x57db84, a: 0xeeba52, r: 0xf06d6d };
const LIGHT_CSS = { g: '#57db84', a: '#eeba52', r: '#f06d6d' };
const lightsFor = (signal) => ({ g: signal === 'green', a: signal === 'amber', r: signal === 'red' });
const clockCss = (signal) => (signal === 'red' ? LIGHT_CSS.r : signal === 'amber' ? LIGHT_CSS.a : signal === 'green' ? LIGHT_CSS.g : '#ffffff');
const SKIN = [0xcb987a, 0xe5b38f, 0x9d6d52, 0xf0ceb6];
const SHIRT = [0x5d94c2, 0xb779ae, 0x4c9589, 0xb6a169, 0x6876a8];

let App, renderer, scene, camera, world, hall, panel, panelCtx, panelTex, overlay;
let monitor, wallLights = {}, seatSpots = [];
let avatars = [], audienceKey = '', lastPanelKey = '', lastRead = 0, state = null, mode = null, session = null;
const reduced = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (id) => document.getElementById(id);
const visible = (el) => !!el && !el.closest('.hidden') && el.offsetParent !== null;
const txt = (id) => ($(id)?.textContent || '').trim();

/* ---------- Reading the current Play screen (single source of truth stays in the 2D engines) ---------- */
function signalFrom(fill) {
  if (!fill) return 'idle';
  for (const c of ['red', 'amber', 'green', 'prep', 'neutral']) if (fill.classList.contains(c)) return c;
  return 'idle';
}
function action(id, label) { const el = $(id); return el && visible(el) && !el.disabled ? { el, label: label || el.textContent.trim().replace(/^[▶■↺✓🎲]\s*/u, '') } : null; }

export function readState() {
  const route = (location.hash || '#/home').split('/');
  const area = route[1] || 'home', tab = route[2] || 'play';
  const s = { title: txt('area-title') || 'Impromptu Studio', sub: '', prompt: '', extra: '', clock: '', label: '', status: '', cue: '', buzz: '', signal: 'idle', primary: null, secondary: null, audienceEl: null, big: '' };
  if (tab !== 'play' || area === 'home' || area === 'settings') {
    s.prompt = 'Open a Play screen to practise in VR.'; s.sub = 'Take off the headset, choose an activity, then press Enter VR.';
    return s;
  }
  if (area === 'impromptu') {
    s.audienceEl = $('audience-view');
    s.sub = [txt('cat-chip'), txt('level-chip'), visible($('round-chip')) ? txt('round-chip') : ''].filter(Boolean).join(' · ');
    s.prompt = txt('topic');
    s.clock = txt('clock'); s.label = txt('timing-label'); s.status = txt('status');
    s.cue = txt('live-cue') || txt('live-caption');
    const running = !!action('finish'), result = visible($('result-panel'));
    s.signal = running ? signalFrom($('timer-fill')) : 'idle';
    s.primary = running ? action('finish', 'Finish') : result ? (action('next-round') || action('retry', 'Try again')) : action('start', 'Start');
    s.secondary = running ? null : action('new', 'New question');
    if (visible($('result-panel')) && !action('finish')) {
      const m = (id) => $(id)?.querySelector('strong')?.textContent || '—';
      s.extra = `First word ${m('m-first')} · Pauses ${m('m-pauses')} · Time ${m('m-time')}`;
    }
    return s;
  }
  s.audienceEl = $('drill-audience-view');
  if (visible($('drill-run-view'))) {
    s.sub = txt('drill-round-label');
    s.prompt = txt('drill-prompt'); s.extra = [txt('drill-stage-title'), txt('drill-extra')].filter(Boolean).join(' — ');
    s.clock = txt('drill-clock'); s.label = txt('drill-timing-label'); s.status = txt('drill-status');
    s.cue = txt('drill-cue') || txt('drill-caption'); s.buzz = txt('drill-buzz'); s.signal = signalFrom($('drill-fill'));
    s.primary = action('drill-done', 'Done speaking'); s.secondary = action('drill-stop', 'Stop');
  } else if (visible($('drill-between-view'))) {
    s.sub = txt('between-label'); s.big = txt('between-points'); s.prompt = txt('between-headline'); s.extra = txt('between-next');
    s.primary = action('between-go'); s.secondary = action('between-end', 'End session');
  } else if (visible($('drill-result-view'))) {
    s.sub = txt('drill-result-name'); s.big = txt('drill-points'); s.prompt = txt('drill-headline'); s.extra = txt('drill-points-label');
    s.primary = action('drill-again', 'Play again'); s.secondary = action('drill-back', 'Back to start');
  } else {
    const landed = visible($('roulette-landed'));
    s.sub = 'Ready'; s.prompt = landed ? `Landed on ${txt('roulette-landed').split('\n')[0]}` : txt('drill-intro-summary');
    s.extra = txt('drill-intro-settings');
    s.primary = landed ? action('landed-play') : action('drill-start');
  }
  return s;
}

/* ---------- Scene ---------- */
function canvasTexture(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return { ctx: c.getContext('2d'), tex: t };
}

function box(w, h, d, material, x, y, z, parent) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z); parent.add(m);
  return m;
}
function buildScene() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0f16);
  camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 60);
  camera.position.set(0, 1.6, 0);
  world = new THREE.Group(); scene.add(world);

  // Warm theatre lighting: soft fill, a spot on the stage and house lights over the seats
  scene.add(new THREE.HemisphereLight(0xfff1dd, 0x1a1420, 2.2));
  const stageSpot = new THREE.SpotLight(0xfff0d0, 30, 12, 0.6, 0.5, 1.2); stageSpot.position.set(0, 4.2, -2.5); stageSpot.target.position.set(0, 0, 0);
  world.add(stageSpot, stageSpot.target);
  const house = new THREE.PointLight(0xffd9a8, 24, 16, 1.3); house.position.set(0, 3.6, -5); world.add(house);

  // The hall. You stand on the stage at the origin (y = 0 is the stage top); the hall floor sits 0.45 m lower.
  hall = new THREE.Group(); hall.position.y = -0.45; world.add(hall);
  box(12, 0.1, 14, lam(0x3a2230), 0, -0.05, -5, hall);   // carpet
  box(12, 0.1, 14, lam(0x14161d), 0, 4.95, -5, hall);    // ceiling
  box(12, 5, 0.2, lam(0x2a3142), 0, 2.5, -9.6, hall);    // back wall
  box(0.2, 5, 14, lam(0x283040), -6, 2.5, -5, hall);     // side walls
  box(0.2, 5, 14, lam(0x283040), 6, 2.5, -5, hall);
  box(12, 5, 0.2, lam(0x6e1b26), 0, 2.5, 2.2, hall);     // curtain behind you
  box(7, 0.45, 3.4, lam(0x6b4a2f), 0, 0.225, 0.3, hall); // stage
  box(7, 0.04, 0.06, lam(0xd8b26a), 0, 0.45, -1.4, hall); // gold stage edge

  // Raked theatre seating: four rows, each a little higher than the one in front
  const ROWS = [{ z: -2.9, n: 6 }, { z: -4.0, n: 8 }, { z: -5.1, n: 8 }, { z: -6.2, n: 10 }];
  const seatMat = lam(0x7a2f3a), backMat = lam(0x5d222b), riserMat = lam(0x32202a);
  const seatGeo = new THREE.BoxGeometry(0.46, 0.08, 0.44), backGeo = new THREE.BoxGeometry(0.46, 0.55, 0.06);
  seatSpots = [];
  ROWS.forEach((row, r) => {
    const rise = r * 0.3;
    if (rise) box(11.6, rise, 1.1, riserMat, 0, rise / 2, row.z, hall);
    for (let i = 0; i < row.n; i++) {
      const x = (i - (row.n - 1) / 2) * 0.8;
      const seat = new THREE.Mesh(seatGeo, seatMat); seat.position.set(x, rise + 0.45, row.z); hall.add(seat);
      const back = new THREE.Mesh(backGeo, backMat); back.position.set(x, rise + 0.75, row.z - 0.22); hall.add(back);
      seatSpots.push({ x, y: rise, z: row.z, r });
    }
  });
  // Listeners fill the front row first, from the centre outwards
  seatSpots.sort((p, q) => p.r - q.r || Math.abs(p.x) - Math.abs(q.x));

  // Timing lights on the back wall, above the audience, so they never hide anyone
  box(3.6, 1.1, 0.08, lam(0x161a22), 0, 3.0, -9.52, hall);
  ['g', 'a', 'r'].forEach((k, i) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.4, 40), new THREE.MeshBasicMaterial({ color: LIGHT[k] }));
    m.position.set((i - 1) * 1.1, 3.0, -9.47); hall.add(m); wallLights[k] = m;
  });
  setWallLights('idle');

  // The lectern top only (no stand): a wooden slab with the control panel on it, tilted towards you and
  // low enough that you look over it to the audience.
  const p = canvasTexture(1600, 1000); panelCtx = p.ctx; panelTex = p.tex;
  // Its top edge sits about 22° below eye level, under your line of sight to the front row's faces.
  monitor = new THREE.Group(); monitor.position.set(0, 0.98, -0.6); monitor.rotation.x = -0.75; world.add(monitor);
  box(1.12, 0.74, 0.04, lam(0x4a3220), 0, 0, -0.03, monitor);                 // wooden top
  box(1.12, 0.02, 0.05, lam(0xd8b26a), 0, -0.37, -0.02, monitor);            // brass lip at the front edge
  panel = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.625), new THREE.MeshBasicMaterial({ map: panelTex, transparent: true, toneMapped: false }));
  monitor.add(panel);
}
function setWallLights(signal) {
  const on = lightsFor(signal);
  for (const k of ['g', 'a', 'r']) wallLights[k].material.color.set(LIGHT[k]).multiplyScalar(on[k] ? 1 : 0.07);
}

/* Audience: same count, colours and reactions as the 2D audience on the current screen, seated in the hall */
function seatPositions(n) {
  return seatSpots.slice(0, n).map((p) => new THREE.Vector3(p.x, p.y, p.z));
}
/* Original characters for each audience type (same seat-by-seat mix and colours as the 2D view). */
const lam = (c) => new THREE.MeshLambertMaterial({ color: c });
const glow = (c) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1 });
function addEyes(head, n, z, y = 0.025, size = 0.022, iris = 0x15151c, white = 0xffffff) {
  const xs = n === 1 ? [0] : n === 2 ? [-0.045, 0.045] : [-0.06, 0, 0.06];
  for (const x of xs) {
    const s = n === 1 ? size * 1.9 : size;
    const w = new THREE.Mesh(new THREE.SphereGeometry(s, 12, 8), lam(white)); w.position.set(x, y + (n === 3 && x === 0 ? 0.03 : 0), z); head.add(w);
    const p = new THREE.Mesh(new THREE.SphereGeometry(s * 0.5, 10, 6), lam(iris)); p.position.set(0, 0, s * 0.75); w.add(p);
  }
}
function buildCharacter(seat, i) {
  const c = App.audience.colours(seat, i), skin = new THREE.Color(c.skin), shirt = new THREE.Color(c.shirt);
  const parts = { g: new THREE.Group(), head: new THREE.Group(), bodyMat: lam(shirt), shirt, blink: null };
  const { g, head } = parts;
  // Seated legs (the hall provides the seat itself)
  const legMat = lam(0x262a35);
  const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.38), legMat); thigh.position.set(0, 0.54, 0.14); g.add(thigh);
  const shin = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.42, 0.12), legMat); shin.position.set(0, 0.27, 0.31); g.add(shin);
  head.position.y = 1.13; g.add(head);
  switch (seat.variant) {
    case 'alien': { // round visitor with antennae and one to three eyes
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 18, 12), parts.bodyMat); body.scale.set(1, 1.3, 0.95); body.position.y = 0.74; g.add(body);
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 14), lam(skin.clone().offsetHSL(0, 0, 0.06))); h.scale.set(1.1, 0.95, 1); head.add(h);
      addEyes(head, seat.eyes, 0.135, 0.02, 0.026);
      for (const s of [-1, 1]) {
        const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.012, 0.18, 6), lam(skin)); stalk.position.set(s * 0.07, 0.2, 0); stalk.rotation.z = -s * 0.35; head.add(stalk);
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), glow(0xfff36b)); tip.position.set(s * 0.105, 0.29, 0); head.add(tip);
      }
      break;
    }
    case 'robots': { // boxy and friendly, screen face, blinking antenna light
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.45, 0.26), parts.bodyMat); body.position.y = 0.7; g.add(body);
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.01), lam(0x2b3340)); plate.position.set(0, 0.74, 0.135); g.add(plate);
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.24, 0.24), lam(skin)); head.add(h);
      const screen = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.15, 0.01), lam(0x0d1b2a)); screen.position.z = 0.125; head.add(screen);
      for (const x of [-0.05, 0.05]) { const e = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.01), glow(0x4cf2ff)); e.position.set(x, 0.02, 0.132); head.add(e); }
      const smile = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.012, 0.01), glow(0x4cf2ff)); smile.position.set(0, -0.035, 0.132); head.add(smile);
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.12, 6), lam(0x77808d)); ant.position.y = 0.18; head.add(ant);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), glow(0xff5d5d)); bulb.position.y = 0.25; head.add(bulb);
      parts.blink = bulb;
      break;
    }
    case 'penguin': {
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 18, 12), parts.bodyMat); body.scale.set(1, 1.35, 0.9); body.position.y = 0.74; g.add(body);
      const belly = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 10), lam(0xf4f4f4)); belly.scale.set(0.9, 1.25, 0.5); belly.position.set(0, 0.72, 0.12); g.add(belly);
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.13, 18, 12), lam(0x1f2430)); head.add(h);
      addEyes(head, 2, 0.115, 0.03, 0.02);
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.08, 8), lam(0xff9f1c)); beak.rotation.x = Math.PI / 2; beak.position.set(0, -0.015, 0.15); head.add(beak);
      break;
    }
    case 'cat': case 'bear': {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.21, 0.52, 14), parts.bodyMat); body.position.y = 0.72; g.add(body);
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.14, 18, 12), lam(skin)); head.add(h);
      if (seat.variant === 'cat') {
        for (const s of [-1, 1]) { const ear = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.09, 4), lam(skin)); ear.position.set(s * 0.08, 0.13, 0); ear.rotation.z = -s * 0.25; head.add(ear); }
        addEyes(head, 2, 0.12, 0.02, 0.022, 0x111111, 0xb7f171);
        const nose = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 6), lam(0xff8fa3)); nose.position.set(0, -0.025, 0.138); head.add(nose);
      } else {
        for (const s of [-1, 1]) { const ear = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), lam(skin)); ear.position.set(s * 0.1, 0.11, 0); head.add(ear); }
        const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), lam(0xe7c9a4)); muzzle.scale.set(1, 0.75, 0.7); muzzle.position.set(0, -0.04, 0.115); head.add(muzzle);
        addEyes(head, 2, 0.12, 0.035, 0.018);
      }
      break;
    }
    case 'monsters': { // round, fuzzy-coloured, little horns, one big eye and a grin
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 12), parts.bodyMat); body.scale.set(1.05, 1.2, 1); body.position.y = 0.72; g.add(body);
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.17, 20, 14), lam(skin)); head.add(h);
      for (const s of [-1, 1]) { const horn = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.09, 8), lam(0xfff4d6)); horn.position.set(s * 0.09, 0.17, 0); horn.rotation.z = -s * 0.3; head.add(horn); }
      addEyes(head, 1, 0.14, 0.04, 0.03);
      const grin = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.025, 0.02), lam(0x1b1b1b)); grin.position.set(0, -0.06, 0.155); head.add(grin);
      for (const x of [-0.025, 0.025]) { const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.015, 0.012), lam(0xffffff)); tooth.position.set(x, -0.05, 0.165); head.add(tooth); }
      break;
    }
    default: { // people
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.21, 0.55, 14), parts.bodyMat); body.position.y = 0.72; g.add(body);
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 14), lam(skin)); head.add(h);
      addEyes(head, 2, 0.112, 0.025, 0.016, 0x1a1a22, 0x1a1a22);
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.135, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2.4), lam([0x2b1d14, 0x5a3a22, 0x111111, 0x8a6a3a][i % 4])); hair.rotation.x = -0.35; head.add(hair);
    }
  }
  return parts;
}
function buildAudience(n, type) {
  for (const a of avatars) hall.remove(a.group);
  avatars = [];
  seatPositions(n).forEach((pos, i) => {
    const p = buildCharacter(App.audience.seatKind(type, i), i);
    p.g.position.copy(pos);
    p.g.lookAt(0, pos.y, 0.4); // face the speaker
    hall.add(p.g);
    avatars.push({ group: p.g, head: p.head, bodyMat: p.bodyMat, shirt: p.shirt, blink: p.blink, phase: Math.random() * 6, nodUntil: 0, distracted: false });
  });
}
function syncAudience(el, now) {
  const people = el ? [...el.querySelectorAll('.person')] : [];
  const type = App.audience.typeOf();
  const key = people.length + ':' + type;
  if (key !== audienceKey) { audienceKey = key; buildAudience(people.length, type); }
  const grey = new THREE.Color(0x55606f);
  avatars.forEach((a, i) => {
    const p = people[i]; if (!p) return;
    a.distracted = p.classList.contains('distracted');
    if (p.classList.contains('nod') && !a.wasNod) a.nodUntil = now + 1200;
    a.wasNod = p.classList.contains('nod');
    a.bodyMat.color.copy(a.distracted ? a.shirt.clone().lerp(grey, 0.7) : a.shirt);
  });
}
function animateAudience(now) {
  const still = reduced();
  for (const a of avatars) {
    const nod = now < a.nodUntil ? Math.sin((a.nodUntil - now) / 120) * 0.25 : 0;
    a.head.rotation.x = (a.distracted ? 0.55 : 0) + nod;
    a.head.rotation.y = a.distracted ? 0.6 : 0;
    // Seats stay fixed (comfort); only heads move a little.
    if (!still) a.head.position.y = 1.13 + Math.sin(now / 1400 + a.phase) * 0.006;
    if (a.blink) a.blink.visible = still || a.distracted ? true : Math.floor(now / 800 + a.phase) % 2 === 0;
    if (a.blink) a.blink.material.emissive.setHex(a.distracted ? 0xffb13b : 0xff5d5d);
  }
}

/* Panel drawing */
function wrap(ctx, text, maxW) {
  const words = String(text).split(/\s+/), lines = []; let line = '';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line);
  return lines;
}
function rr(c, x, y, w, h, r, fill) { c.beginPath(); c.roundRect(x, y, w, h, r); c.fillStyle = fill; c.fill(); }
function drawPanel(s) {
  const c = panelCtx, W = 1600, H = 1000;
  const font = (px, w = 600) => `${w} ${px}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  const text = (t, x, y, px, colour, w = 600, align = 'left') => { c.font = font(px, w); c.fillStyle = colour; c.textAlign = align; c.textBaseline = 'middle'; c.fillText(t, x, y); };
  c.clearRect(0, 0, W, H);
  rr(c, 0, 0, W, H, 40, '#132033');
  c.strokeStyle = '#2f4560'; c.lineWidth = 5; c.beginPath(); c.roundRect(3, 3, W - 6, H - 6, 38); c.stroke();

  // Header and chips
  text(s.title.toUpperCase().slice(0, 34), 60, 64, 30, '#79ddb8', 800);
  let right = W - 60;
  for (const chip of s.sub.split(' · ').filter(Boolean).reverse().slice(0, 3)) {
    c.font = font(28, 600);
    const w = Math.min(420, c.measureText(chip).width + 40);
    rr(c, right - w, 40, w, 48, 24, '#24344c');
    text(chip, right - w / 2, 64, 28, '#bfcfe8', 600, 'center');
    right -= w + 14;
  }
  if (s.buzz) text(s.buzz, W - 60, 130, 44, LIGHT_CSS.r, 800, 'right');

  // Prompt (or the big number between rounds)
  let y = 160;
  if (s.big) { text(s.big, 60, y + 40, 120, '#79ddb8', 800); y += 130; }
  let size = 60; c.font = font(size, 750);
  let lines = wrap(c, s.prompt || ' ', W - 120);
  while (lines.length > 3 && size > 40) { size -= 6; c.font = font(size, 750); lines = wrap(c, s.prompt, W - 120); }
  lines.slice(0, 4).forEach((l, i) => text(l, 60, y + i * size * 1.2, size, '#e9edf7', 750));
  if (s.extra) text(s.extra.slice(0, 90), 60, y + Math.min(4, lines.length) * size * 1.2 + 6, 32, '#f2c66b', 600);

  // Clock, status and the three timing lights
  if (s.clock) {
    text(s.clock, 60, 520, 150, clockCss(s.signal), 800);
    text((s.label || s.status).slice(0, 52), 60, 640, 40, '#81dcb7', 700);
    if (s.cue) text(s.cue.slice(0, 70), 60, 700, 30, '#ffe3a3', 600);
  }
  const on = lightsFor(s.signal);
  ['g', 'a', 'r'].forEach((k, i) => {
    c.save();
    if (on[k]) { c.shadowColor = LIGHT_CSS[k]; c.shadowBlur = 40; }
    c.globalAlpha = on[k] ? 1 : 0.22;
    c.beginPath(); c.arc(1180 + i * 125, 500, 46, 0, Math.PI * 2); c.fillStyle = LIGHT_CSS[k]; c.fill();
    c.restore();
  });
  text('green · amber · red', 1305, 585, 26, '#9dacc4', 600, 'center');

  // Controller actions, drawn as the lectern's buttons
  const acts = [s.primary && ['Trigger', s.primary.label, '#57ca9c', '#08251b'], s.secondary && ['Grip', s.secondary.label, '#36578a', '#ffffff']].filter(Boolean);
  if (!acts.length) acts.push(['', 'Follow the timing lights', '#26324a', '#9dacc4']);
  const bw = (W - 120 - (acts.length - 1) * 20) / acts.length;
  acts.forEach(([hint, label, bg, fg], i) => {
    const x = 60 + i * (bw + 20);
    rr(c, x, 820, bw, 130, 22, bg);
    if (hint) text(hint.toUpperCase(), x + bw / 2, 855, 24, fg, 800, 'center');
    text(label.slice(0, 28), x + bw / 2, hint ? 905 : 885, 44, fg, 750, 'center');
  });
  panelTex.needsUpdate = true;
}

function update(now) {
  if (now - lastRead > 100) {
    lastRead = now;
    state = readState();
    const key = JSON.stringify([state.title, state.sub, state.prompt, state.extra, state.clock, state.label, state.status, state.cue, state.buzz, state.signal, state.big, state.primary?.label, state.secondary?.label]);
    if (key !== lastPanelKey) {
      if (state.signal !== JSON.parse(lastPanelKey || '[]')[9]) setWallLights(state.signal);
      lastPanelKey = key; drawPanel(state);
    }
    syncAudience(state.audienceEl, now);
  }
  animateAudience(now);
}

/* ---------- Actions (controller trigger / grip) ---------- */
function doAction(which, source) {
  const a = which === 'primary' ? state?.primary : state?.secondary;
  if (!a) return false;
  a.el.click();
  try { source?.gamepad?.hapticActuators?.[0]?.pulse?.(0.5, 60); } catch { /* no haptics */ }
  lastRead = 0;
  return true;
}

/* ---------- Renderer / loop (headsets only) ---------- */
function ensureRenderer() {
  if (renderer) return;
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.xr.enabled = true;
  renderer.domElement.id = 'vr-canvas';
  buildScene();
  // While the headset is in use, the page shows a short notice and a way out.
  overlay = document.createElement('div');
  overlay.id = 'vr-overlay';
  overlay.innerHTML = '<div class="vr-toolbar"><span class="vr-tip">VR session in progress. Use the controllers: trigger = main action, grip = second action.</span>'
    + '<button class="secondary" id="vr-p-exit">Exit VR</button></div>';
  overlay.prepend(renderer.domElement);
  document.body.append(overlay);
  $('vr-p-exit').onclick = () => stop();
  // Controllers: trigger (select) and grip (squeeze); hand-tracking pinch also fires select.
  for (let i = 0; i < 2; i++) {
    const c = renderer.xr.getController(i);
    c.addEventListener('connected', (e) => { c.userData.source = e.data; });
    c.addEventListener('select', () => doAction('primary', c.userData.source));
    c.addEventListener('squeeze', () => doAction('secondary', c.userData.source));
    const ray = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]), new THREE.LineBasicMaterial({ color: 0x74dbb5 }));
    ray.scale.z = 2; c.add(ray);
    scene.add(c);
  }
}
function frame() {
  update(performance.now());
  renderer.render(scene, camera);
}
function applySeated() {
  // Seated mode lowers the room so the panel sits at a seated eye line.
  const seated = !!App.ui.prefs.get('vrSeated');
  world.position.y = (world.userData.baseY || 0) - (seated ? 0.4 : 0);
}

/** Start an immersive VR session that the click handler has already requested. */
export async function start(app, newMode, xrSession) {
  App = app;
  if (newMode !== 'vr' || !xrSession) throw new Error('The 3D stage is only available in a VR headset.');
  ensureRenderer();
  if (mode === 'fixed') unmountFixed();
  mode = 'vr';
  monitor.visible = true;
  lastPanelKey = ''; lastRead = 0; audienceKey = '';
  camera.position.set(0, 1.6, 0);
  session = xrSession;
  const local = session.enabledFeatures ? !session.enabledFeatures.includes('local-floor') : false;
  renderer.xr.setReferenceSpaceType(local ? 'local' : 'local-floor');
  world.userData.baseY = local ? -1.6 : 0; // 'local' starts at head height, so lower the room
  applySeated();
  await renderer.xr.setSession(session);
  session.addEventListener('end', () => { session = null; stop(); });
  overlay.classList.add('open', 'vr-live');
  document.body.classList.add('vr-open');
  App.stage?.close();
  renderer.setAnimationLoop(frame);
}

export function stop() {
  if (!renderer) return;
  if (session) { const s = session; session = null; s.end().catch(() => {}); }
  renderer.setAnimationLoop(null);
  overlay.classList.remove('open', 'vr-live');
  document.body.classList.remove('vr-open');
  mode = null;
}

export const isOpen = () => mode === 'vr';

/* ---------- Fixed view for computers and phones: the same room as VR, camera locked on the audience ---------- */
let fixedHost = null, fixedRO = null;
let fixedCount = -1;
function fixedFrame() {
  update(performance.now());
  if (avatars.length !== fixedCount) { fixedCount = avatars.length; fitFixed(); } // re-frame when the audience changes
  renderer.render(scene, camera);
}
const tmpV = new THREE.Vector3();
/* Frame the listeners: the camera stays on the stage (where you would stand) and widens or steps back
   until every occupied seat, head to knees, fits inside the view above the lectern panel. */
function framingPoints() {
  const n = avatars.length;
  const spots = n ? seatSpots.slice(0, n) : seatSpots.filter((p) => p.r < 2);
  const pts = [];
  for (const p of spots) for (const dy of [0.2, 1.38]) for (const dx of [-0.32, 0.32]) pts.push(new THREE.Vector3(p.x + dx, p.y - 0.45 + dy, p.z));
  return pts;
}
function fitFixed() {
  if (!fixedHost) return;
  const w = fixedHost.clientWidth || 1, h = fixedHost.clientHeight || 1;
  camera.aspect = w / h;
  const pts = framingPoints();
  const centre = pts.reduce((acc, p) => acc.add(p), new THREE.Vector3()).multiplyScalar(1 / pts.length);
  const target = new THREE.Vector3(centre.x, centre.y + 0.1, centre.z);
  const bounds = () => { let lo = 9, hi = -9, wide = 0; for (const p of pts) { tmpV.copy(p).project(camera); lo = Math.min(lo, tmpV.y); hi = Math.max(hi, tmpV.y); wide = Math.max(wide, Math.abs(tmpV.x)); } return { lo, hi, wide }; };
  let done = false;
  for (let fov = 50; fov <= 100 && !done; fov += 3) {
    for (let z = 0; z <= 1.9 && !done; z += 0.25) {
      camera.fov = fov; camera.position.set(0, 1.6, z); camera.lookAt(target);
      camera.updateProjectionMatrix(); camera.updateMatrixWorld();
      const b = bounds();
      done = b.wide <= 0.84 && b.lo >= -0.8 && b.hi <= 0.74;
    }
  }
  // When there is room to spare above and below (tall screens), tilt up so the listeners and the timing
  // lights sit in the middle of the frame rather than above a wide strip of bare stage.
  for (let i = 0; i < 40; i++) {
    const b = bounds();
    if (b.lo <= -0.82 || b.hi >= 0.6) break;
    const top = tmpV.set(0, 3.2, -9.5).project(camera).y; // top of the back-wall timing lights
    if (top <= 0.9 || (b.lo + Math.max(b.hi, top)) / 2 <= 0) break; // lights at the edge, or audience and lights centred
    camera.rotateX(0.01); camera.updateMatrixWorld();
  }
  renderer.setSize(w, h, false);
  renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%';
}
/** Show the room inside host (the full-screen audience view). Returns false while a headset session is running. */
export function mountFixed(app, host) {
  App = app;
  ensureRenderer();
  if (mode === 'vr') return false;
  mode = 'fixed'; fixedHost = host;
  host.append(renderer.domElement);
  renderer.domElement.setAttribute('aria-hidden', 'true');
  lastPanelKey = ''; lastRead = 0; audienceKey = ''; fixedCount = -1;
  world.userData.baseY = 0; world.position.y = 0;
  monitor.visible = false; // on a flat screen the lectern panel is part of the page, anchored to the bottom
  fixedRO = new ResizeObserver(fitFixed); fixedRO.observe(host);
  fitFixed();
  renderer.setAnimationLoop(fixedFrame);
  return true;
}
export function unmountFixed() {
  if (mode !== 'fixed') return;
  renderer.setAnimationLoop(null);
  if (fixedRO) fixedRO.disconnect();
  fixedRO = null; fixedHost = null; mode = null;
  overlay.prepend(renderer.domElement);
}
export const debugState = () => ({ mode, fov: camera ? Math.round(camera.fov) : null, camZ: camera ? +camera.position.z.toFixed(2) : null, presenting: !!renderer?.xr?.isPresenting, avatars: avatars.length, signal: state?.signal, primary: state?.primary?.label || null, secondary: state?.secondary?.label || null, prompt: state?.prompt || '' });
