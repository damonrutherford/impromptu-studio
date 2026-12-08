/* WebXR stage (ES module, loaded on demand). A presentation client only: the practice and drill engines keep
   running in the page, and this module mirrors their state (prompt, clock, signals, audience) into a 3D scene.
   Controllers: trigger = main action, grip = second action. Headsets only: desktop and phones use the 2D audience view (js/stage.js). */
import * as THREE from './three.module.js';

// Timing lights: green while you speak, orange for the final stretch, red at time ('amber' is orange's internal name)
const LIGHT = { g: 0x57db84, a: 0xf39a3d, r: 0xf06d6d };
const LIGHT_CSS = { g: '#57db84', a: '#f39a3d', r: '#f06d6d' };
const lightsFor = (signal) => ({ g: signal === 'green', a: signal === 'amber', r: signal === 'red' });
const clockCss = (signal) => (signal === 'red' ? LIGHT_CSS.r : signal === 'amber' ? LIGHT_CSS.a : signal === 'green' ? LIGHT_CSS.g : '#ffffff');
const SKIN = [0xcb987a, 0xe5b38f, 0x9d6d52, 0xf0ceb6];
const SHIRT = [0x5d94c2, 0xb779ae, 0x4c9589, 0xb6a169, 0x6876a8];

let App, renderer, scene, camera, world, hall, panel, panelCtx, panelTex, overlay;
let monitor, wallLights = {}, seatSpots = [];
let avatars = [], audienceKey = '', lastPanelKey = '', lastRead = 0, state = null, mode = null, session = null;
const reduced = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (id) => document.getElementById(id);

/* ---------- What to show: the page's shared board model (js/stage.js) ---------- */
const plain = (l) => String(l || '').replace(/^[▶■↻✓]\s+/u, '');
export function readState() { return App.stage.model(); }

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
  const house = new THREE.PointLight(0xffd9a8, 30, 20, 1.2); house.position.set(0, 3.9, -6); world.add(house);

  // The hall. You stand on the stage at the origin (y = 0 is the stage top); the hall floor sits 0.45 m lower.
  hall = new THREE.Group(); hall.position.y = -0.45; world.add(hall);
  const rows = App.audience.HALL_ROWS, backZ = -2.9 - rows.length * 1.1 - 0.4; // seven rows: back wall at about -11
  const depth = 2.3 - backZ, midZ = (2.3 + backZ) / 2;
  box(12, 0.1, depth, lam(0x3a2230), 0, -0.05, midZ, hall);   // carpet
  box(12, 0.1, depth, lam(0x14161d), 0, 4.95, midZ, hall);    // ceiling
  box(12, 5, 0.2, lam(0x2a3142), 0, 2.5, backZ, hall);        // back wall
  box(0.2, 5, depth, lam(0x283040), -6, 2.5, midZ, hall);     // side walls
  box(0.2, 5, depth, lam(0x283040), 6, 2.5, midZ, hall);
  box(12, 5, 0.2, lam(0x6e1b26), 0, 2.5, 2.2, hall);     // curtain behind you
  box(7, 0.45, 3.4, lam(0x6b4a2f), 0, 0.225, 0.3, hall); // stage
  box(7, 0.04, 0.06, lam(0xd8b26a), 0, 0.45, -1.4, hall); // gold stage edge

  // Raked theatre seating: four rows, each a little higher than the one in front
  const ROWS = rows.map((n, r) => ({ z: -2.9 - r * 1.1, n })); // shared with the 2D audience (App.audience.HALL_ROWS)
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
  box(3.6, 1.1, 0.08, lam(0x161a22), 0, 3.9, backZ + 0.08, hall);
  ['g', 'a', 'r'].forEach((k, i) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.4, 40), new THREE.MeshBasicMaterial({ color: LIGHT[k] }));
    m.position.set((i - 1) * 1.1, 3.9, backZ + 0.13); hall.add(m); wallLights[k] = m;
  });
  wallLights.top = new THREE.Vector3(0, 3.9 - 0.45 + 0.55, backZ); // world-space top of the lights, for camera framing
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
  // Handle along the top edge: point at the board and hold grip to pick it up
  const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.42, 4, 12), lam(0xd8b26a));
  handle.rotation.z = Math.PI / 2; handle.position.set(0, 0.395, 0.01); monitor.add(handle);
  for (const x of [-0.23, 0.23]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.04, 8), lam(0xd8b26a)); post.position.set(x, 0.38, 0.01); monitor.add(post); }
  applyBoardPose();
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
  head.userData.eyes = head.userData.eyes || [];
  for (const x of xs) {
    const s = n === 1 ? size * 1.9 : size;
    const w = new THREE.Mesh(new THREE.SphereGeometry(s, 12, 8), lam(white)); w.position.set(x, y + (n === 3 && x === 0 ? 0.03 : 0), z); head.add(w);
    const p = new THREE.Mesh(new THREE.SphereGeometry(s * 0.5, 10, 6), lam(iris)); p.position.set(0, 0, s * 0.75); w.add(p);
    head.userData.eyes.push(w);
  }
}
function buildCharacter(seat, i, far = false) {
  const c = App.audience.colours(seat, i), skin = new THREE.Color(c.skin), shirt = new THREE.Color(c.shirt);
  const parts = { g: new THREE.Group(), head: new THREE.Group(), bodyMat: lam(shirt), shirt, blink: null };
  const { g, head } = parts;
  // Seated legs (the hall provides the seat itself)
  const legMat = lam(0x262a35);
  if (!far) {
  const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.38), legMat); thigh.position.set(0, 0.54, 0.14); g.add(thigh);
  const shin = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.42, 0.12), legMat); shin.position.set(0, 0.27, 0.31); g.add(shin);
  } // far rows: legs are hidden by the seats in front, so they are not built
  head.position.y = 1.13; g.add(head);
  // Hands rest on the lap; they come together to applaud
  const handMat = seat.variant === 'robots' ? lam(0x77808d) : seat.variant === 'penguin' ? lam(0x1f2430) : seat.variant === 'vampire' ? lam(skin) : lam(skin.clone().offsetHSL(0, 0, -0.04));
  parts.hands = far ? null : [-1, 1].map((s) => { const h = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), handMat); h.position.set(s * 0.13, 0.6, 0.2); g.add(h); return h; });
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
        const tail = new THREE.Group(); tail.position.set(0.16, 0.55, -0.12); g.add(tail);
        const t = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.42, 8), lam(skin)); t.position.y = 0.21; tail.add(t);
        tail.rotation.z = -0.35; parts.tail = tail;
      } else {
        for (const s of [-1, 1]) { const ear = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), lam(skin)); ear.position.set(s * 0.1, 0.11, 0); head.add(ear); }
        const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), lam(0xe7c9a4)); muzzle.scale.set(1, 0.75, 0.7); muzzle.position.set(0, -0.04, 0.115); head.add(muzzle);
        addEyes(head, 2, 0.12, 0.035, 0.018);
      }
      break;
    }
    case 'vampire': { // pale and very polite: slicked hair with a widow's peak, red eyes, little fangs, high-collared cape
      const cape = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.26, 0.58, 16), parts.bodyMat); cape.position.y = 0.72; g.add(cape);
      const vest = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.4, 0.02), lam(0xa3172f)); vest.position.set(0, 0.76, 0.19); vest.rotation.x = -0.12; g.add(vest);
      for (const s of [-1, 1]) { const collar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.26, 0.02), lam(0xa3172f)); collar.position.set(s * 0.13, 1.06, -0.06); collar.rotation.set(-0.2, s * 0.5, s * 0.35); g.add(collar); }
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 14), lam(skin)); h.scale.set(0.95, 1.08, 1); head.add(h);
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.137, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2.3), lam(0x141018)); hair.rotation.x = -0.3; head.add(hair);
      const peak = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.07, 4), lam(0x141018)); peak.rotation.x = Math.PI; peak.position.set(0, 0.075, 0.115); head.add(peak);
      addEyes(head, 2, 0.112, 0.02, 0.017, 0xb3122a);
      for (const x of [-0.025, 0.025]) { const fang = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.03, 6), lam(0xffffff)); fang.rotation.x = Math.PI; fang.position.set(x, -0.065, 0.11); head.add(fang); }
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
    const p = buildCharacter(App.audience.seatKind(type, i), i, i >= 32);
    p.g.position.copy(pos);
    p.g.lookAt(0, pos.y, 0.4); // face the speaker
    hall.add(p.g);
    avatars.push({ group: p.g, head: p.head, bodyMat: p.bodyMat, shirt: p.shirt, blink: p.blink, hands: p.hands, tail: p.tail, eyes: p.head.userData.eyes || [],
      baseRot: p.g.rotation.clone(), phase: Math.random() * 6, nodUntil: 0, distracted: false, gesture: '', applaud: false, blinking: false, yaw: 0, roll: 0, pitch: 0, lean: 0 });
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
    a.gesture = ['g-left', 'g-right', 'g-tilt', 'g-fidget', 'g-whisper-l', 'g-whisper-r', 'g-lean'].find((c) => p.classList.contains(c)) || '';
    a.applaud = p.classList.contains('applaud');
    a.blinking = p.classList.contains('blink');
    if (p.classList.contains('nod') && !a.wasNod) a.nodUntil = now + 1200;
    a.wasNod = p.classList.contains('nod');
    a.bodyMat.color.copy(a.distracted ? a.shirt.clone().lerp(grey, 0.7) : a.shirt);
  });
}
function animateAudience(now) {
  const level = App.audience.motionLevel ? App.audience.motionLevel() : (reduced() ? 'still' : 'lively');
  const still = level === 'still', k = still ? 1 : 0.12; // ease towards each pose
  for (const a of avatars) {
    // Target pose from the shared gesture (set by audience.js) or distraction
    let yaw = 0, roll = 0, pitch = 0, lean = 0, sway = 0;
    if (a.distracted) { pitch = 0.55; yaw = 0.6; }
    else switch (a.gesture) {
      case 'g-left': yaw = 0.55; break;
      case 'g-right': yaw = -0.55; break;
      case 'g-tilt': roll = 0.3; break;
      case 'g-lean': lean = 0.12; break;
      case 'g-whisper-l': yaw = 0.7; roll = 0.12; lean = 0.05; sway = 0.12; break;
      case 'g-whisper-r': yaw = -0.7; roll = -0.12; lean = 0.05; sway = -0.12; break;
      case 'g-fidget': sway = Math.sin(now / 70) * 0.06; break;
    }
    a.yaw += (yaw - a.yaw) * k; a.roll += (roll - a.roll) * k; a.pitch += (pitch - a.pitch) * k; a.lean += (lean - a.lean) * k;
    const nod = now < a.nodUntil ? Math.sin((a.nodUntil - now) / 120) * 0.25 : 0;
    a.head.rotation.set(a.pitch + nod, a.yaw, a.roll);
    // Body: lean forward / towards a neighbour, and gentle breathing (seats stay fixed for comfort)
    a.group.rotation.set(a.baseRot.x - a.lean, a.baseRot.y, a.baseRot.z + sway * (still ? 0 : 1));
    const breath = still ? 0 : Math.sin(now / (level === 'lively' ? 1000 : 1300) + a.phase) * (level === 'lively' ? 0.012 : 0.008);
    a.head.position.y = 1.13 + breath;
    for (const e of a.eyes) e.scale.y = a.blinking ? 0.12 : 1;
    if (a.tail && !still) a.tail.rotation.z = -0.35 + Math.sin(now / (level === 'lively' ? 380 : 700) + a.phase) * 0.35;
    // Applause: hands up together, clapping
    if (a.hands) {
      const clap = a.applaud && !still, open = clap ? 0.05 + Math.abs(Math.sin(now / 55 + a.phase)) * 0.06 : 0.13;
      a.hands.forEach((h, i) => { const s = i ? 1 : -1; h.position.set(s * open, clap ? 0.9 : 0.6, clap ? 0.24 : 0.2); });
    }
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
function lighten(hex) {
  const n = parseInt(hex.slice(1), 16), f = (v) => Math.min(255, Math.round(v * 1.18 + 12));
  return '#' + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => f(v).toString(16).padStart(2, '0')).join('');
}
/* The information board, laid out like a club timing board. 'wide' for landscape screens and VR, 'tall' for
   phones held upright. Returns the clickable regions (canvas pixels). */
const BOARD = { wide: [1600, 1000], tall: [1000, 1300], strip: [2240, 700] };
function drawBoard(c, layout, m, hover, opts = {}) {
  if (layout === 'strip') return drawStrip(c, m, hover);
  const [W, H] = BOARD[layout], tall = layout === 'tall', regions = [];
  const font = (px, w = 600) => `${w} ${px}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  const text = (t, x, y, px, colour, w = 600, align = 'left', maxW = 0) => {
    t = String(t || ''); c.font = font(px, w);
    if (maxW) { let size = px; while (c.measureText(t).width > maxW && size > px * 0.62) { size -= 2; c.font = font(size, w); } while (c.measureText(t).width > maxW && t.length > 4) t = t.slice(0, -2).trimEnd() + '…'; }
    c.fillStyle = colour; c.textAlign = align; c.textBaseline = 'middle'; c.fillText(t, x, y);
  };
  const pad = tall ? 50 : 60;
  c.clearRect(0, 0, W, H);
  rr(c, 0, 0, W, H, 40, '#132033');
  c.strokeStyle = '#2f4560'; c.lineWidth = 5; c.beginPath(); c.roundRect(3, 3, W - 6, H - 6, 38); c.stroke();

  // Header: activity name and chips. On a flat screen ⚙ Settings is a page button in the corner;
  // in VR the board carries its own Settings (leaves VR) and Reset position buttons.
  let right = W - pad;
  if (opts.vr) {
    for (const [id, label] of [['vr-settings', '⚙  Settings'], ['vr-reset', '↺  Reset position']]) {
      c.font = font(28, 750); const bw = c.measureText(label).width + 44;
      rr(c, right - bw, 36, bw, 56, 28, hover === id ? '#36507a' : '#24344c');
      text(label, right - bw / 2, 64, 28, '#e9edf7', 750, 'center');
      regions.push({ id, x: right - bw, y: 36, w: bw, h: 56 });
      right -= bw + 14;
    }
  }
  text(m.title.toUpperCase(), pad, 64, 30, '#79ddb8', 800, 'left', tall ? right - pad - 10 : 560);
  const chipY = tall ? 130 : 64;
  let cx = tall ? pad : right;
  for (const chip of (tall ? m.chips : [...m.chips].reverse()).slice(0, 3)) {
    c.font = font(28, 600); const w = Math.min(tall ? 420 : 360, c.measureText(chip).width + 40);
    if (!tall && cx - w < pad + 600) break;
    const x = tall ? cx : cx - w;
    rr(c, x, chipY - 24, w, 48, 24, '#24344c');
    text(chip, x + w / 2, chipY, 28, '#bfcfe8', 600, 'center', w - 24);
    cx = tall ? cx + w + 12 : cx - w - 14;
  }
  if (m.buzz) text(m.buzz, W - pad, tall ? 190 : 130, 40, '#f06d6d', 800, 'right');

  // Prompt (with the score above it between rounds)
  let y = tall ? 220 : 160;
  if (m.big) { text(m.big, pad, y + 30, tall ? 100 : 110, '#79ddb8', 800); y += tall ? 110 : 120; }
  let size = tall ? 54 : 60; c.font = font(size, 750);
  const maxLines = tall ? 4 : 3;
  let lines = wrap(c, m.prompt || ' ', W - pad * 2);
  while (lines.length > maxLines && size > 36) { size -= 4; c.font = font(size, 750); lines = wrap(c, m.prompt, W - pad * 2); }
  lines.slice(0, maxLines + 1).forEach((l, i) => text(l, pad, y + i * size * 1.2, size, '#e9edf7', 750));
  y += Math.min(maxLines + 1, lines.length) * size * 1.2;
  if (m.extra) text(m.extra, pad, y + 4, tall ? 30 : 32, '#f2c66b', 600, 'left', W - pad * 2);

  // Clock, status and the three timing lights
  const clockY = tall ? 640 : 480, lightsX = tall ? W - pad - 290 : 1180, lr = tall ? 40 : 46, gap = tall ? 100 : 125;
  if (m.clock) text(m.clock, pad - 6, clockY, tall ? 140 : 150, clockCss(m.signal), 800);
  text(m.status, pad, clockY + (tall ? 110 : 120), tall ? 36 : 40, '#81dcb7', 700, 'left', tall ? W - pad * 2 : 1040);
  if (m.cue) text(m.cue, pad, clockY + (tall ? 160 : 172), tall ? 28 : 30, '#ffe3a3', 600, 'left', tall ? W - pad * 2 : 1040);
  const on = lightsFor(m.signal);
  ['g', 'a', 'r'].forEach((k, i) => {
    c.save();
    if (on[k]) { c.shadowColor = LIGHT_CSS[k]; c.shadowBlur = 40; }
    c.globalAlpha = on[k] ? 1 : 0.22;
    c.beginPath(); c.arc(lightsX + lr + i * gap, clockY - 10, lr, 0, Math.PI * 2); c.fillStyle = LIGHT_CSS[k]; c.fill();
    c.restore();
  });
  text('green · orange · red', lightsX + lr + gap, clockY + lr + 28, 26, '#9dacc4', 600, 'center');

  // Settings row: tap a cell to step through its choices (locked while you speak)
  const cells = m.settings;
  if (cells.length) {
    const rows = tall ? (cells.length > 3 ? [cells.slice(0, 3), cells.slice(3)] : [cells]) : [cells];
    const ch = tall ? 112 : 120;
    rows.forEach((row, ri) => {
      const cy = (tall ? 860 : 670) + ri * (ch + 14);
      const cw = (W - pad * 2 - (row.length - 1) * 16) / row.length;
      row.forEach((cell, i) => {
        const x = pad + i * (cw + 16), id = 's:' + cell.id, hot = cell.enabled && hover === id;
        rr(c, x, cy, cw, ch, 18, hot ? '#2c4466' : '#1b2a42');
        text(cell.label, x + 22, cy + 32, 24, '#9dacc4', 700, 'left', cw - 60);
        text(cell.value, x + 22, cy + 80, tall ? 34 : 36, cell.enabled ? '#ffffff' : '#7d8aa0', 700, 'left', cw - 64);
        if (cell.enabled) { text('›', x + cw - 30, cy + ch / 2, 50, '#79ddb8', 700, 'center'); regions.push({ id, x, y: cy, w: cw, h: ch }); }
      });
    });
  }

  // Actions
  const acts = m.actions.length ? m.actions : [{ id: '', label: 'Follow the timing lights', enabled: false, bg: '#26324a', ink: '#9dacc4' }];
  const by = tall ? H - 170 : 840, bh = tall ? 125 : 120;
  const bw = (W - pad * 2 - (acts.length - 1) * 20) / acts.length;
  acts.forEach((a, i) => {
    const x = pad + i * (bw + 20), id = 'a:' + a.id, hot = a.enabled && hover === id;
    rr(c, x, by, bw, bh, 22, a.enabled ? (hot ? lighten(a.bg) : a.bg) : '#26324a');
    text(a.label, x + bw / 2, by + bh / 2, tall ? 40 : 44, a.enabled ? a.ink : '#5d6b82', 750, 'center', bw - 30);
    if (a.enabled) regions.push({ id, x, y: by, w: bw, h: bh });
  });
  return regions;
}

/* Landscape phones: a full-width, two-column board with large text and buttons.
   Left: activity, question, clock, lights and status. Right: settings cells and the actions. */
function drawStrip(c, m, hover) {
  const [W, H] = BOARD.strip, regions = [];
  const font = (px, w = 600) => `${w} ${px}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  const text = (t, x, y, px, colour, w = 600, align = 'left', maxW = 0) => {
    t = String(t || ''); c.font = font(px, w);
    if (maxW) { let size = px; while (c.measureText(t).width > maxW && size > px * 0.62) { size -= 2; c.font = font(size, w); } while (c.measureText(t).width > maxW && t.length > 4) t = t.slice(0, -2).trimEnd() + '…'; }
    c.fillStyle = colour; c.textAlign = align; c.textBaseline = 'middle'; c.fillText(t, x, y);
  };
  c.clearRect(0, 0, W, H);
  rr(c, 0, 0, W, H, 44, '#132033');
  c.strokeStyle = '#2f4560'; c.lineWidth = 6; c.beginPath(); c.roundRect(3, 3, W - 6, H - 6, 42); c.stroke();
  const L = 50, LW = 1060, R = 1150, RW = W - R - 50;
  c.strokeStyle = '#24344c'; c.lineWidth = 4; c.beginPath(); c.moveTo(R - 45, 40); c.lineTo(R - 45, H - 40); c.stroke();

  // Left column
  text(m.title.toUpperCase(), L, 62, 36, '#79ddb8', 800, 'left', 520);
  let cx = L + 560;
  for (const chip of m.chips.slice(0, 2)) {
    c.font = font(32, 650); const w = Math.min(LW - (cx - L), c.measureText(chip).width + 44);
    if (w < 120) break;
    rr(c, cx, 34, w, 56, 28, '#24344c'); text(chip, cx + w / 2, 62, 32, '#bfcfe8', 650, 'center', w - 26); cx += w + 14;
  }
  let size = 64; c.font = font(size, 750);
  let lines = wrap(c, m.prompt || ' ', LW);
  while (lines.length > 2 && size > 44) { size -= 4; c.font = font(size, 750); lines = wrap(c, m.prompt, LW); }
  const top = m.big ? 200 : 150;
  if (m.big) text(m.big, L, 140, 84, '#79ddb8', 850);
  lines.slice(0, 3).forEach((l, i) => text(l, L, top + i * size * 1.16, size, '#e9edf7', 750));
  if (m.extra) text(m.extra, L, top + Math.min(3, lines.length) * size * 1.16 + 4, 36, '#f2c66b', 650, 'left', LW);
  if (m.clock) text(m.clock, L - 6, 520, 150, clockCss(m.signal), 850);
  const on = lightsFor(m.signal);
  ['g', 'a', 'r'].forEach((k, i) => {
    c.save(); if (on[k]) { c.shadowColor = LIGHT_CSS[k]; c.shadowBlur = 40; }
    c.globalAlpha = on[k] ? 1 : 0.22; c.beginPath(); c.arc(L + 640 + i * 130, 515, 50, 0, Math.PI * 2); c.fillStyle = LIGHT_CSS[k]; c.fill(); c.restore();
  });
  text(m.buzz || m.status, L, 640, 40, m.buzz ? '#f06d6d' : '#81dcb7', 750, 'left', LW);

  // Right column: settings cells (up to two rows of three), then big buttons
  const cells = m.settings.slice(0, 6), cols = Math.min(3, Math.max(1, cells.length)), ch = 128, gap = 16;
  const cw = (RW - (cols - 1) * gap) / cols;
  cells.forEach((cell, i) => {
    const x = R + (i % cols) * (cw + gap), y = 40 + Math.floor(i / cols) * (ch + gap), id = 's:' + cell.id, hot = cell.enabled && hover === id;
    rr(c, x, y, cw, ch, 20, hot ? '#2c4466' : '#1b2a42');
    text(cell.label, x + 24, y + 36, 30, '#9dacc4', 700, 'left', cw - 64);
    text(cell.value, x + 24, y + 88, 40, cell.enabled ? '#ffffff' : '#7d8aa0', 750, 'left', cw - 70);
    if (cell.enabled) { text('›', x + cw - 32, y + ch / 2, 58, '#79ddb8', 700, 'center'); regions.push({ id, x, y, w: cw, h: ch }); }
  });
  if (!cells.length && m.cue) text(m.cue, R, 120, 36, '#ffe3a3', 650, 'left', RW);
  const acts = m.actions.length ? m.actions : [{ id: '', label: 'Follow the timing lights', enabled: false, bg: '#26324a', ink: '#9dacc4' }];
  const by = H - 200, bh = 160, bw = (RW - (acts.length - 1) * 20) / acts.length;
  acts.forEach((a, i) => {
    const x = R + i * (bw + 20), id = 'a:' + a.id, hot = a.enabled && hover === id;
    rr(c, x, by, bw, bh, 26, a.enabled ? (hot ? lighten(a.bg) : a.bg) : '#26324a');
    text(a.label, x + bw / 2, by + bh / 2, 56, a.enabled ? a.ink : '#5d6b82', 800, 'center', bw - 36);
    if (a.enabled) regions.push({ id, x, y: by, w: bw, h: bh });
  });
  return regions;
}

let boardKey = '', hoverId = null, panelRegions = [], grabbedBy = null;
/* Where the board sits in VR: remembered after you move it (prefs 'vrBoardPose', in room coordinates). */
const BOARD_HOME = { p: [0, 0.98, -0.6], r: [-0.75, 0, 0] };
function applyBoardPose() {
  const pose = App.ui.prefs.get('vrBoardPose');
  if (pose && Array.isArray(pose.p) && pose.p.length === 3 && Array.isArray(pose.q) && pose.q.length === 4 && pose.p.concat(pose.q).every(Number.isFinite)) {
    monitor.position.fromArray(pose.p); monitor.quaternion.fromArray(pose.q);
  } else { monitor.position.fromArray(BOARD_HOME.p); monitor.rotation.set(...BOARD_HOME.r); }
}
function saveBoardPose() { App.ui.prefs.set('vrBoardPose', { p: monitor.position.toArray().map((v) => +v.toFixed(3)), q: monitor.quaternion.toArray().map((v) => +v.toFixed(4)) }); }
export function resetBoardPose() { App.ui.prefs.set('vrBoardPose', null); if (monitor) applyBoardPose(); }
function update(now) {
  if (now - lastRead > 100) {
    lastRead = now;
    state = App.stage.model();
    const key = JSON.stringify([state.title, state.chips, state.prompt, state.extra, state.big, state.clock, state.status, state.cue, state.buzz, state.signal,
      state.settings.map((c) => [c.label, c.value, c.enabled]), state.actions.map((a) => [a.label, a.enabled]), hoverId, mode, boardLayout]);
    if (key !== boardKey) {
      const was = boardKey ? JSON.parse(boardKey)[9] : null;
      if (state.signal !== was) setWallLights(state.signal);
      boardKey = key;
      if (mode === 'vr') { panelRegions = drawBoard(panelCtx, 'wide', state, hoverId, { vr: true }); panelTex.needsUpdate = true; }
      if (mode === 'fixed' && board) { board.regions = drawBoard(board.ctx, boardLayout, state, hoverId); board.tex.needsUpdate = true; }
    }
    syncAudience(state.audienceEl, now);
  }
  animateAudience(now);
}

/* ---------- Actions: the board's buttons, or trigger = main action / grip = second action ---------- */
const raycaster = new THREE.Raycaster(), rayMatrix = new THREE.Matrix4();
function regionAt(hit, regions, layout) {
  if (!hit || !hit.uv) return null;
  const [W, H] = BOARD[layout];
  const x = hit.uv.x * W, y = (1 - hit.uv.y) * H;
  return regions.find((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) || null;
}
function aim(ctrl) {
  rayMatrix.identity().extractRotation(ctrl.matrixWorld);
  raycaster.ray.origin.setFromMatrixPosition(ctrl.matrixWorld);
  raycaster.ray.direction.set(0, 0, -1).applyMatrix4(rayMatrix);
}
function controllerRegion(ctrl) {
  aim(ctrl);
  return regionAt(raycaster.intersectObject(panel, false)[0], panelRegions, 'wide');
}
function doAction(which, source, ctrl) {
  const r = which === 'primary' && ctrl ? controllerRegion(ctrl) : null;
  const pulse = () => { try { source?.gamepad?.hapticActuators?.[0]?.pulse?.(0.5, 60); } catch { /* no haptics */ } };
  if (r && r.id === 'vr-settings') { pulse(); stop(); App.stage.press('settings'); window.scrollTo(0, 0); return true; } // leave VR for the set-up page
  if (r && r.id === 'vr-reset') { pulse(); resetBoardPose(); return true; }
  if (r && r.id !== 'settings') { App.stage.press(r.id); pulse(); lastRead = 0; return true; }
  const a = which === 'primary' ? state?.primary : state?.secondary;
  if (!a || !a.enabled) return false;
  a.el.click(); pulse();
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
    c.addEventListener('select', () => doAction('primary', c.userData.source, c)); // pointing at the board presses what you point at
    // Grip: pointing at the board picks it up (release to drop it there); otherwise grip does the second action.
    c.addEventListener('squeezestart', () => {
      aim(c);
      if (!grabbedBy && raycaster.intersectObject(monitor, true).length) {
        grabbedBy = c; c.userData.grabbed = true; c.attach(monitor);
        try { c.userData.source?.gamepad?.hapticActuators?.[0]?.pulse?.(0.4, 40); } catch { /* no haptics */ }
      }
    });
    c.addEventListener('squeezeend', () => { if (grabbedBy === c) { world.attach(monitor); grabbedBy = null; saveBoardPose(); } });
    c.addEventListener('squeeze', () => { if (c.userData.grabbed) { c.userData.grabbed = false; return; } doAction('secondary', c.userData.source); });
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
  mode = 'vr'; boardKey = '';
  monitor.visible = true; applyBoardPose();
  if (board) board.rig.visible = false;
  lastRead = 0; audienceKey = '';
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
let fixedHost = null, fixedRO = null, fixedCount = -1, board = null, boardLayout = 'wide', boardTopNdc = -1;
function fixedFrame() {
  update(performance.now());
  if (avatars.length !== fixedCount) { fixedCount = avatars.length; fitFixed(); } // re-frame when the audience changes
  renderer.render(scene, camera);
}
/* The board hangs from the camera, so it stays anchored to the bottom of the screen whatever the camera does.
   It is built at distance 1 for a view half-height of 1, then x and y are scaled by tan(fov/2): same place on screen at any fov.
   Its bottom edge spans the screen; it tilts back like a lectern top, so its top edge is narrower. */
function layoutBoard(pxW = 1000, pxH = 800) {
  // Short landscape screens (phones on their side) get the full-width two-column board
  const layout = pxH < 520 && camera.aspect > 1.45 ? 'strip' : camera.aspect < 0.95 ? 'tall' : 'wide';
  if (!board || boardLayout !== layout) {
    if (board) { board.rig.remove(board.pivot); board.tex.dispose(); }
    boardLayout = layout; boardKey = '';
    const [W, H] = BOARD[layout];
    const t = canvasTexture(W, H); t.tex.anisotropy = 8;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, H / W), new THREE.MeshBasicMaterial({ map: t.tex, transparent: true, toneMapped: false, depthTest: false, depthWrite: false }));
    mesh.renderOrder = 999;
    const pivot = new THREE.Group(); pivot.add(mesh);
    const rig = board?.rig || new THREE.Group();
    rig.add(pivot);
    if (!rig.parent) camera.add(rig);
    if (!camera.parent) scene.add(camera);
    board = { rig, pivot, mesh, ctx: t.ctx, tex: t.tex, regions: [], ratio: H / W };
  }
  const tall = layout === 'tall', strip = layout === 'strip';
  const tilt = tall ? 0.3 : strip ? 0.5 : 0.42, maxShare = tall ? 0.6 : strip ? 0.58 : 0.52;
  // The strip leaves the bottom-right corner free for ⚙ Settings (by shifting left) instead of rising above it
  const reserve = strip ? (175 / pxW) * 2 * camera.aspect : 0;
  // Widest board whose top stays within maxShare of the screen height
  let w = 2 * camera.aspect * (strip ? 0.985 : 0.97) - reserve, top = 1;
  for (let i = 0; i < 60; i++) {
    const h = w * board.ratio;
    top = (-1 + h * Math.cos(tilt)) / (1 + h * Math.sin(tilt));
    if ((top + 1) / 2 <= maxShare) break;
    w *= 0.97;
  }
  // Keep the bottom-right corner clear for the ⚙ Settings button: if the board's bottom edge reaches it, raise the board.
  const halfW = w / 2 / camera.aspect, gapPx = (1 - halfW) * pxW / 2 + (strip ? 175 / 2 : 0), lift = gapPx < 170 ? (64 / pxH) * 2 : 0;
  board.pivot.position.set(-reserve / 2, -1.01 + lift, -1); board.pivot.rotation.x = -tilt;
  top = (-1 + lift + w * board.ratio * Math.cos(tilt)) / (1 + w * board.ratio * Math.sin(tilt));
  board.mesh.scale.set(w, w, 1); board.mesh.position.set(0, (w * board.ratio) / 2, 0);
  boardTopNdc = top;
  board.rig.visible = true;
}
const tmpV = new THREE.Vector3();
/* Frame the listeners: the camera stays on the stage (where you would stand) and widens or steps back
   until every occupied seat, head to knees, fits in the space above the board. */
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
  layoutBoard(w, h);
  const floor = boardTopNdc + 0.05; // nobody sits behind the board
  const pts = framingPoints();
  const centre = pts.reduce((acc, p) => acc.add(p), new THREE.Vector3()).multiplyScalar(1 / pts.length);
  const target = new THREE.Vector3(centre.x, centre.y + 0.1, centre.z);
  const bounds = () => { let lo = 9, hi = -9, wide = 0; for (const p of pts) { tmpV.copy(p).project(camera); lo = Math.min(lo, tmpV.y); hi = Math.max(hi, tmpV.y); wide = Math.max(wide, Math.abs(tmpV.x)); } return { lo, hi, wide }; };
  let best = null;
  for (let fov = 46; fov <= 110 && !best; fov += 3) {
    for (let z = 0; z <= 1.9 && !best; z += 0.25) {
      camera.fov = fov; camera.position.set(0, 1.6, z); camera.lookAt(target);
      camera.updateProjectionMatrix(); camera.updateMatrixWorld();
      // Tilt down until the lowest listener clears the board, then check the fit
      for (let i = 0; i < 80; i++) { const b = bounds(); if (b.lo >= floor || b.hi >= 0.86) break; camera.rotateX(-0.01); camera.updateMatrixWorld(); }
      const b = bounds();
      if (b.wide <= 0.9 && b.lo >= floor && b.hi <= 0.86) best = true;
    }
  }
  // Spare room above (tall screens): tilt up so the audience sits just above the board, showing the hall and its lights
  for (let i = 0; i < 60; i++) {
    const b = bounds();
    if (b.lo <= floor + 0.02 || b.hi >= 0.72) break;
    if (tmpV.copy(wallLights.top).project(camera).y <= 0.92) break;
    camera.rotateX(0.01); camera.updateMatrixWorld();
  }
  // Scaling x and y (not z) by tan(fov/2) makes the board project exactly as laid out for a half-height of 1.
  const t = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2); board.rig.scale.set(t, t, 1);
  renderer.setSize(w, h, false);
  renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%';
}
/* Mouse and touch on the board */
const pointer = new THREE.Vector2();
function boardRegionAt(e) {
  if (mode !== 'fixed' || !board) return null;
  const r = renderer.domElement.getBoundingClientRect();
  pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  scene.updateMatrixWorld();
  raycaster.setFromCamera(pointer, camera);
  return regionAt(raycaster.intersectObject(board.mesh, false)[0], board.regions, boardLayout);
}
function onBoardMove(e) {
  const r = boardRegionAt(e);
  renderer.domElement.style.cursor = r ? 'pointer' : 'default';
  const id = e.pointerType === 'mouse' ? (r?.id || null) : null;
  if (id !== hoverId) { hoverId = id; lastRead = 0; }
}
function onBoardClick(e) {
  const r = boardRegionAt(e);
  if (r) { App.stage.press(r.id); lastRead = 0; }
}
/** Show the theatre inside host (the full-screen theatre view). Returns false while a headset session is running. */
export function mountFixed(app, host) {
  App = app;
  ensureRenderer();
  if (mode === 'vr') return false;
  mode = 'fixed'; fixedHost = host;
  host.append(renderer.domElement);
  renderer.domElement.setAttribute('aria-hidden', 'true');
  renderer.domElement.addEventListener('pointermove', onBoardMove);
  renderer.domElement.addEventListener('click', onBoardClick);
  lastRead = 0; audienceKey = ''; fixedCount = -1; boardKey = ''; hoverId = null;
  world.userData.baseY = 0; world.position.y = 0;
  monitor.visible = false; // on a flat screen the board hangs from the camera instead (anchored to the bottom)
  fixedRO = new ResizeObserver(fitFixed); fixedRO.observe(host);
  fitFixed();
  renderer.setAnimationLoop(fixedFrame);
  return true;
}
export function unmountFixed() {
  if (mode !== 'fixed') return;
  renderer.setAnimationLoop(null);
  if (fixedRO) fixedRO.disconnect();
  renderer.domElement.removeEventListener('pointermove', onBoardMove);
  renderer.domElement.removeEventListener('click', onBoardClick);
  renderer.domElement.style.cursor = '';
  if (board) board.rig.visible = false;
  fixedRO = null; fixedHost = null; mode = null;
  overlay.prepend(renderer.domElement);
}
export const debugState = () => ({ mode, fov: camera ? Math.round(camera.fov) : null, camZ: camera ? +camera.position.z.toFixed(2) : null, presenting: !!renderer?.xr?.isPresenting, avatars: avatars.length, signal: state?.signal, primary: state?.primary?.enabled ? plain(state.primary.label) : null, secondary: state?.secondary?.enabled ? plain(state.secondary.label) : null, prompt: state?.prompt || '', boardTop: +boardTopNdc.toFixed(2), layout: boardLayout, boardPos: monitor ? monitor.getWorldPosition(new THREE.Vector3()).toArray().map((v) => +v.toFixed(2)) : null, grabbed: !!grabbedBy, vrRegions: panelRegions.map((r) => r.id) });

/** Test helper: where on the page a board region's centre is (client pixels), so tests can click it. */
export function boardRegionScreen(id) {
  if (mode !== 'fixed' || !board) return null;
  const r = board.regions.find((x) => x.id === id); if (!r) return null;
  const [W, H] = BOARD[boardLayout];
  const u = (r.x + r.w / 2) / W, v = 1 - (r.y + r.h / 2) / H;
  scene.updateMatrixWorld();
  const p = new THREE.Vector3(u - 0.5, (v - 0.5) * board.ratio, 0).applyMatrix4(board.mesh.matrixWorld).project(camera);
  const rect = renderer.domElement.getBoundingClientRect();
  return { x: rect.left + (p.x + 1) / 2 * rect.width, y: rect.top + (1 - p.y) / 2 * rect.height };
}
export const boardRegions = () => (board ? board.regions.map((r) => r.id) : []);
