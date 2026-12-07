/* WebXR stage (ES module, loaded on demand). A presentation client only: the practice and drill engines keep
   running in the page, and this module mirrors their state (prompt, clock, signals, audience) into a 3D scene.
   Controllers: trigger = main action, grip = second action. Headsets only: desktop and phones use the 2D audience view (js/stage.js). */
import * as THREE from './three.module.js';

const COLOURS = { idle: 0x5b6b85, prep: 0x7294b8, neutral: 0x8a9ab5, green: 0x34d27a, amber: 0xf2b13c, red: 0xef5350 };
const CSS = { idle: '#5b6b85', prep: '#7294b8', neutral: '#8a9ab5', green: '#34d27a', amber: '#f2b13c', red: '#ef5350' };
const SKIN = [0xcb987a, 0xe5b38f, 0x9d6d52, 0xf0ceb6];
const SHIRT = [0x5d94c2, 0xb779ae, 0x4c9589, 0xb6a169, 0x6876a8];

let App, renderer, scene, camera, world, panel, panelCtx, panelTex, light, lightLabel, lightLabelCtx, lightLabelTex, overlay;
let lectern, monitor;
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
    s.sub = `${txt('drill-name')} · ${txt('drill-round-label')}`;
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

function buildScene() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1220);
  scene.fog = new THREE.Fog(0x0b1220, 9, 22);
  camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 60);
  camera.position.set(0, 1.6, 0);
  world = new THREE.Group(); scene.add(world);

  scene.add(new THREE.HemisphereLight(0xe4ecff, 0x26304a, 1.9));
  const key = new THREE.DirectionalLight(0xffffff, 1.2); key.position.set(1, 4, 2); scene.add(key);
  const spot = new THREE.PointLight(0xfff1d6, 6, 6, 1.6); spot.position.set(0, 3.2, 0.4); world.add(spot);

  const mat = (c) => new THREE.MeshLambertMaterial({ color: c });
  // Hall floor (audience level) and stage (you stand on top, at height 0)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), mat(0x1b2436)); floor.rotation.x = -Math.PI / 2; floor.position.y = -0.45; world.add(floor);
  const stage = new THREE.Mesh(new THREE.BoxGeometry(5, 0.45, 3), mat(0x3a2f2a)); stage.position.set(0, -0.225, 0.2); world.add(stage);
  const edge = new THREE.Mesh(new THREE.BoxGeometry(5.02, 0.04, 0.04), mat(0xc9a86a)); edge.position.set(0, 0, -1.3); world.add(edge);
  // Back wall behind the audience, side walls, curtain behind you
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(30, 8), mat(0x182033)); wall.position.set(0, 3.5, -11); world.add(wall);
  for (const x of [-7.5, 7.5]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(24, 8), mat(0x151c2c)); w.position.set(x, 3.5, -1); w.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2; world.add(w); }
  const curtain = new THREE.Mesh(new THREE.PlaneGeometry(8, 6), mat(0x5a1f2c)); curtain.position.set(0, 2.6, 2.2); curtain.rotation.y = Math.PI; world.add(curtain);
  // Lectern
  lectern = new THREE.Group();
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.98, 0.4), mat(0x5b4232)); post.position.y = 0.49; lectern.add(post);
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.04, 0.62), mat(0x7a5a43)); top.position.set(0, 1.02, -0.06); top.rotation.x = 0.62; lectern.add(top);
  lectern.position.set(0, 0, -0.78); world.add(lectern);

  // Prompt panel ("confidence monitor") in front of you, slightly below eye level
  const p = canvasTexture(1280, 800); panelCtx = p.ctx; panelTex = p.tex;
  // Sits on the lectern, tilted up towards you like a confidence monitor: glance down to read, look up to see the audience.
  monitor = new THREE.Group(); monitor.position.set(0, 1.14, -0.72); monitor.rotation.x = -0.62; world.add(monitor);
  panel = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 0.55), new THREE.MeshBasicMaterial({ map: panelTex, toneMapped: false }));
  monitor.add(panel);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.59, 0.02), lam(0x0a0f1a)); frame.position.z = -0.012; monitor.add(frame);

  // Timing light on a stand, to the right of the audience
  // Beside the panel, in front of the audience, so it is always in view and never hides a listener.
  const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.045, 1.75, 12), mat(0x444c5c)); stand.position.set(1.25, 0.43, -1.6); world.add(stand);
  light = new THREE.Mesh(new THREE.SphereGeometry(0.2, 32, 16), new THREE.MeshStandardMaterial({ color: COLOURS.idle, emissive: COLOURS.idle, emissiveIntensity: 0.5 }));
  light.position.set(1.25, 1.42, -1.6); world.add(light);
  const ll = canvasTexture(512, 128); lightLabelCtx = ll.ctx; lightLabelTex = ll.tex;
  lightLabel = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.2), new THREE.MeshBasicMaterial({ map: lightLabelTex, transparent: true, toneMapped: false }));
  lightLabel.position.set(1.25, 1.8, -1.6); lightLabel.lookAt(0, 1.6, 0); world.add(lightLabel);
}

/* Audience: same count, colours and reactions as the 2D audience on the current screen */
function seatPositions(n) {
  const perRow = n <= 6 ? n : 5, out = [];
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / perRow), col = i % perRow, inRow = Math.min(perRow, n - row * perRow);
    out.push(new THREE.Vector3((col - (inRow - 1) / 2) * 1.0 + (row % 2) * 0.25, -0.45 + row * 0.22, -3.2 - row * 1.3));
  }
  return out;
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
  const chair = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.45, 0.5), lam(0x2a3245)); chair.position.y = 0.225; g.add(chair);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.55, 0.06), lam(0x2a3245)); back.position.set(0, 0.7, -0.25); g.add(back);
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
  for (const a of avatars) world.remove(a.group);
  avatars = [];
  seatPositions(n).forEach((pos, i) => {
    const p = buildCharacter(App.audience.seatKind(type, i), i);
    p.g.position.copy(pos);
    p.g.lookAt(0, pos.y, 0.4); // face the speaker
    world.add(p.g);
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
function drawPanel(s) {
  const c = panelCtx, W = 1280, H = 800;
  c.fillStyle = '#121b2c'; c.fillRect(0, 0, W, H);
  c.fillStyle = CSS[s.signal] || CSS.idle; c.fillRect(0, 0, W, 16);
  const font = (px, w = 600) => `${w} ${px}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  c.textBaseline = 'top';
  c.fillStyle = '#74dbb5'; c.font = font(30, 800); c.fillText(s.title.toUpperCase(), 56, 44);
  c.fillStyle = '#9dacc4'; c.font = font(28, 500); c.fillText(s.sub.slice(0, 80), 56, 88);
  let y = 150;
  if (s.big) { c.fillStyle = '#74dbb5'; c.font = font(150, 800); c.fillText(s.big, 56, y - 10); y += 160; }
  let size = 64; c.font = font(size, 750);
  let lines = wrap(c, s.prompt || ' ', W - 112);
  while (lines.length > 3 && size > 38) { size -= 6; c.font = font(size, 750); lines = wrap(c, s.prompt, W - 112); }
  c.fillStyle = '#ffffff';
  lines.slice(0, 4).forEach((l, i) => c.fillText(l, 56, y + i * size * 1.15));
  y += Math.min(4, lines.length) * size * 1.15 + 14;
  if (s.extra) { c.fillStyle = '#f2c66b'; c.font = font(32, 600); wrap(c, s.extra, W - 112).slice(0, 2).forEach((l, i) => c.fillText(l, 56, y + i * 40)); y += 90; }
  if (s.clock) {
    c.fillStyle = '#ffffff'; c.font = font(130, 800); c.fillText(s.clock, 56, 520);
    c.fillStyle = CSS[s.signal]; c.font = font(32, 700); c.fillText(s.label.slice(0, 60), 470, 548);
    c.fillStyle = '#9dacc4'; c.font = font(28, 500); c.fillText((s.status + (s.cue ? ' · ' + s.cue : '')).slice(0, 70), 470, 598);
  }
  if (s.buzz) { c.fillStyle = '#ef5350'; c.font = font(56, 800); c.fillText(s.buzz, W - 56 - c.measureText(s.buzz).width, 44); }
  c.fillStyle = '#0b1220'; c.fillRect(0, H - 86, W, 86);
  c.font = font(30, 600);
  const hint = [s.primary ? `Trigger: ${s.primary.label}` : '', s.secondary ? `Grip: ${s.secondary.label}` : ''].filter(Boolean).join('     ');
  c.fillStyle = '#cfe0ff'; c.fillText(hint || 'Follow the timing light', 56, H - 62);
  panelTex.needsUpdate = true;
}
function drawLightLabel(signal) {
  const c = lightLabelCtx; c.clearRect(0, 0, 512, 128);
  const names = { idle: 'READY', prep: 'THINK', neutral: 'SPEAK', green: 'GREEN', amber: 'AMBER', red: 'RED' };
  c.fillStyle = '#ffffff'; c.font = '800 72px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(names[signal] || '', 256, 64);
  lightLabelTex.needsUpdate = true;
}

function update(now) {
  if (now - lastRead > 100) {
    lastRead = now;
    state = readState();
    const key = JSON.stringify([state.title, state.sub, state.prompt, state.extra, state.clock, state.label, state.status, state.cue, state.buzz, state.signal, state.big, state.primary?.label, state.secondary?.label]);
    if (key !== lastPanelKey) {
      if (state.signal !== JSON.parse(lastPanelKey || '[]')[9]) { const col = COLOURS[state.signal]; light.material.color.setHex(col); light.material.emissive.setHex(col); light.material.emissiveIntensity = state.signal === 'idle' ? 0.25 : 0.9; drawLightLabel(state.signal); }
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
  monitor.visible = true; lectern.visible = true;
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
function fixedFrame() { update(performance.now()); renderer.render(scene, camera); }
function fitFixed() {
  if (!fixedHost) return;
  const w = fixedHost.clientWidth || 1, h = fixedHost.clientHeight || 1;
  camera.aspect = w / h;
  const portrait = camera.aspect < 1;
  // The camera stands a step behind the VR spot, so the whole audience and the timing light are in view.
  // The lectern is left out here because, seen on a flat screen, it hides the middle of the audience.
  // Tall phone screens step further back and widen the view; short wide screens look a little lower
  // so the audience sits above the clock and buttons.
  const short = camera.aspect >= 1.8;
  camera.fov = portrait ? 100 : 62;
  lectern.visible = false;
  camera.position.set(0, portrait ? 1.7 : 1.6, portrait ? 2.0 : 1.0);
  camera.rotation.set(portrait ? -0.22 : short ? -0.3 : -0.14, 0, 0, 'YXZ');
  camera.updateProjectionMatrix();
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
  lastPanelKey = ''; lastRead = 0; audienceKey = '';
  world.userData.baseY = 0; world.position.y = 0;
  monitor.visible = false; // the question and clock are shown as page text over the room instead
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
export const debugState = () => ({ mode, presenting: !!renderer?.xr?.isPresenting, avatars: avatars.length, signal: state?.signal, primary: state?.primary?.label || null, secondary: state?.secondary?.label || null, prompt: state?.prompt || '' });
