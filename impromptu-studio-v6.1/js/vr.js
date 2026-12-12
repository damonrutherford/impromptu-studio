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
let monitor, wallLights = { g: [], a: [], r: [] }, seatSpots = [], room = null, roomLayout = '', houseLight = null, crowd = null;
const DETAIL = 66; // the nearest listeners are fully modelled; the rest of a big crowd is drawn in batches (instancing)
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
  const house = new THREE.PointLight(0xffd9a8, 30, 24, 1.1); house.position.set(0, 3.9, -6); world.add(house);

  // The hall. You stand on the stage at the origin (y = 0 is the stage top); the hall floor sits 0.45 m lower.
  // Its shape depends on the audience size (see buildRoom).
  hall = new THREE.Group(); hall.position.y = -0.45; world.add(hall);
  houseLight = house;
  buildRoom('hall');

  // The lectern top only (no stand): a wooden slab with the control panel on it, tilted towards you and
  // low enough that you look over it to the audience.
  const p = canvasTexture(...BOARD.wide); panelCtx = p.ctx; panelTex = p.tex;
  // Its top edge sits about 22° below eye level, under your line of sight to the front row's faces.
  monitor = new THREE.Group(); monitor.position.set(0, 0.98, -0.6); monitor.rotation.x = -0.75; world.add(monitor);
  const PW = 1.3, PH = PW * BOARD.wide[1] / BOARD.wide[0];                 // panel matches the board canvas
  box(PW + 0.12, PH + 0.11, 0.04, lam(0x4a3220), 0, 0, -0.03, monitor);      // wooden top
  box(PW + 0.12, 0.02, 0.05, lam(0xd8b26a), 0, -(PH + 0.11) / 2, -0.02, monitor); // brass lip at the front edge
  panel = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), new THREE.MeshBasicMaterial({ map: panelTex, transparent: true, toneMapped: false }));
  monitor.add(panel);
  // Handle along the top edge: point at the board and hold grip to pick it up
  const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.42, 4, 12), lam(0xd8b26a));
  const hy = (PH + 0.11) / 2 + 0.025;
  handle.rotation.z = Math.PI / 2; handle.position.set(0, hy, 0.01); monitor.add(handle);
  for (const x of [-0.23, 0.23]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.04, 8), lam(0xd8b26a)); post.position.set(x, hy - 0.015, 0.01); monitor.add(post); }
  applyBoardPose();
}
function setWallLights(signal) {
  const on = lightsFor(signal);
  for (const k of ['g', 'a', 'r']) for (const m of wallLights[k]) m.material.color.set(LIGHT[k]).multiplyScalar(on[k] ? 1 : 0.07);
}

/* ---------- Rooms: hall (Small/Medium), wide hall (Wide), theatre in the round (Surround, VR) ---------- */
const dummy = new THREE.Object3D(), dummyChild = new THREE.Object3D(); dummy.add(dummyChild);
function buildRoom(layout) {
  if (room) { hall.remove(room); room.traverse((o) => { o.geometry?.dispose?.(); }); }
  room = new THREE.Group(); hall.add(room); roomLayout = layout;
  wallLights = { g: [], a: [], r: [] };
  const L = App.audience.LAYOUTS, riserMat = lam(0x32202a);
  const spots = []; // { x, y (rise), z, order, face: [x, z] }
  let width, front, back, ceil, lightY;
  if (layout === 'surround') {
    const rings = L.surround.rings, outer = rings[rings.length - 1] + 1.6;
    width = outer * 2; front = outer; back = -outer; ceil = 5; lightY = 3.6;
    // Round stage in the middle and a stepped bowl of seating all the way round
    const stage = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.45, 48), lam(0x6b4a2f)); stage.position.y = 0.225; room.add(stage);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.03, 6, 64), lam(0xd8b26a)); rim.rotation.x = Math.PI / 2; rim.position.y = 0.45; room.add(rim);
    const prof = [new THREE.Vector2(rings[0] - 0.6, 0)];
    rings.forEach((r, k) => { prof.push(new THREE.Vector2(r - 0.55, k * 0.3), new THREE.Vector2(r + 0.55, k * 0.3)); if (k < rings.length - 1) prof.push(new THREE.Vector2(r + 0.55, (k + 1) * 0.3)); });
    prof.push(new THREE.Vector2(rings[rings.length - 1] + 0.55, 0));
    const bowl = new THREE.Mesh(new THREE.LatheGeometry(prof, 72), riserMat); bowl.material.side = THREE.DoubleSide; room.add(bowl);
    rings.forEach((r, k) => {
      const n = App.audience.ringSeats(r), off = k % 2 ? Math.PI / n : 0;
      for (let i = 0; i < n; i++) {
        const a = off + (i / n) * Math.PI * 2, x = r * Math.sin(a), z = -r * Math.cos(a);
        // fill the ring in front of you first, then round the sides to behind you
        const ang = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
        spots.push({ x, y: k * 0.3, z, order: k * 10 + ang, face: [0, 0] });
      }
    });
  } else {
    const rows = layout === 'wide' ? L.wide.rows : L.hall.rows, curve = layout === 'wide' ? 0.022 : 0;
    width = layout === 'wide' ? 22 : 12; front = 2.3; back = -2.9 - rows.length * 1.1 - (layout === 'wide' ? 0.6 : 0.4);
    ceil = layout === 'wide' ? 6.2 : 5; lightY = layout === 'wide' ? 5.1 : 3.9;
    box(width, 5, 0.2, lam(0x6e1b26), 0, 2.5, 2.2, room);        // curtain behind you
    box(7, 0.45, 3.4, lam(0x6b4a2f), 0, 0.225, 0.3, room);       // stage
    box(7, 0.04, 0.06, lam(0xd8b26a), 0, 0.45, -1.4, room);      // gold stage edge
    rows.forEach((n, r) => {
      const rise = r * 0.3, z0 = -2.9 - r * 1.1, spread = (n - 1) * 0.8;
      if (rise) {
        // Raised step under each row (curved rows get a few segments)
        const segs = curve ? 7 : 1, segW = (spread + 1.8) / segs;
        for (let sgi = 0; sgi < segs; sgi++) { const sx = -(spread + 1.8) / 2 + segW * (sgi + 0.5); box(segW + 0.02, rise, 1.1, riserMat, sx, rise / 2, z0 + curve * sx * sx, room); }
      }
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * 0.8;
        spots.push({ x, y: rise, z: z0 + curve * x * x, order: r * 100 + Math.abs(x), face: [0, 0.4] });
      }
    });
  }
  const mid = (front + back) / 2, depth = front - back;
  box(width, 0.1, depth, lam(0x3a2230), 0, -0.05, mid, room);          // carpet
  box(width, 0.1, depth, lam(0x14161d), 0, ceil - 0.05, mid, room);    // ceiling
  box(width, ceil, 0.2, lam(0x2a3142), 0, ceil / 2, back, room);      // back wall
  box(0.2, ceil, depth, lam(0x283040), -width / 2, ceil / 2, mid, room); // side walls
  box(0.2, ceil, depth, lam(0x283040), width / 2, ceil / 2, mid, room);
  if (layout === 'surround') box(width, ceil, 0.2, lam(0x2a3142), 0, ceil / 2, front, room); // wall behind you too

  // Seats: two batched meshes for every seat in the room
  spots.sort((p, q) => p.order - q.order);
  const seatGeo = new THREE.BoxGeometry(0.46, 0.08, 0.44), backGeo = new THREE.BoxGeometry(0.46, 0.55, 0.06);
  const seats = new THREE.InstancedMesh(seatGeo, lam(0x7a2f3a), spots.length), backs = new THREE.InstancedMesh(backGeo, lam(0x5d222b), spots.length);
  dummyChild.position.set(0, 0.3, -0.22);
  spots.forEach((sp, i) => {
    dummy.position.set(sp.x, sp.y + 0.45, sp.z); dummy.lookAt(sp.face[0], sp.y + 0.45, sp.face[1]); dummy.updateMatrixWorld(true);
    seats.setMatrixAt(i, dummy.matrix); backs.setMatrixAt(i, dummyChild.matrixWorld);
  });
  room.add(seats, backs);
  seatSpots = spots.map((sp) => ({ x: sp.x, y: sp.y, z: sp.z, face: sp.face, r: Math.floor(sp.order / (layout === 'surround' ? 10 : 100)) }));

  // Timing lights on the wall facing you (and behind you in the round), above every head
  const addLights = (z, dir) => {
    box(3.6, 1.1, 0.08, lam(0x161a22), 0, lightY, z + dir * 0.08, room);
    ['g', 'a', 'r'].forEach((k, i) => {
      const m = new THREE.Mesh(new THREE.CircleGeometry(0.4, 40), new THREE.MeshBasicMaterial({ color: LIGHT[k] }));
      m.position.set((i - 1) * 1.1 * dir, lightY, z + dir * 0.13); if (dir < 0) m.rotation.y = Math.PI; room.add(m); wallLights[k].push(m);
    });
  };
  addLights(back, 1);
  if (layout === 'surround') addLights(front, -1);
  wallLights.top = new THREE.Vector3(0, lightY - 0.45 + 0.55, back);
  if (houseLight) houseLight.position.set(0, ceil - 1.1, layout === 'surround' ? 0 : (back - 2.9) / 2);
  setWallLights(state?.signal || 'idle');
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
    case 'business': { // suit, white shirt and tie
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.21, 0.55, 14), parts.bodyMat); body.position.y = 0.72; g.add(body);
      const shirt = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 3), lam(0xf4f4f6)); shirt.rotation.x = Math.PI; shirt.position.set(0, 0.9, 0.17); g.add(shirt);
      const tie = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.22, 0.02), lam([0xc0392b, 0x2e86de, 0x8e44ad][i % 3])); tie.position.set(0, 0.86, 0.195); g.add(tie);
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 14), lam(skin)); head.add(h);
      addEyes(head, 2, 0.112, 0.025, 0.016, 0x1a1a22, 0x1a1a22);
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.134, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2.6), lam([0x2b1d14, 0x555555, 0x111111, 0x8a6a3a][i % 4])); hair.rotation.x = -0.3; head.add(hair);
      break;
    }
    case 'student': { // hoodie (hood up or down) and headphones
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.55, 14), parts.bodyMat); body.position.y = 0.72; g.add(body);
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 14), lam(skin)); head.add(h);
      addEyes(head, 2, 0.112, 0.025, 0.016, 0x1a1a22, 0x1a1a22);
      if (seat.hood) { const hood = new THREE.Mesh(new THREE.SphereGeometry(0.155, 20, 12, 0, Math.PI * 2, 0, Math.PI / 1.7), parts.bodyMat); hood.rotation.x = -0.55; hood.position.z = -0.02; head.add(hood); }
      else {
        const hair = new THREE.Mesh(new THREE.SphereGeometry(0.135, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2.4), lam([0x2b1d14, 0x5a3a22, 0x111111, 0xb5651d][i % 4])); hair.rotation.x = -0.35; head.add(hair);
        const band = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.012, 6, 20, Math.PI), lam(0x222222)); head.add(band);
        for (const x of [-0.145, 0.145]) { const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 12), lam(0x222222)); cup.rotation.z = Math.PI / 2; cup.position.x = x; head.add(cup); }
      }
      break;
    }
    case 'kid': { // smaller, bright clothes, backpack straps, sometimes a cap
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.5, 14), parts.bodyMat); body.position.y = 0.7; g.add(body);
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.14, 20, 14), lam(skin)); head.add(h);
      addEyes(head, 2, 0.12, 0.02, 0.02, 0x1a1a22, 0xffffff);
      if (seat.cap) { const cap = new THREE.Mesh(new THREE.SphereGeometry(0.147, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2.3), lam(0xe63946)); head.add(cap); const peak = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.015, 0.1), lam(0xe63946)); peak.position.set(0, 0.06, 0.14); head.add(peak); }
      else { const hair = new THREE.Mesh(new THREE.SphereGeometry(0.146, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2.4), lam([0x5a3a22, 0xd4a017, 0x111111, 0xb5651d][i % 4])); hair.rotation.x = -0.35; head.add(hair); }
      for (const x of [-0.08, 0.08]) { const strap = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.45, 0.02), lam(0x333a4a)); strap.position.set(x, 0.74, 0.18); g.add(strap); }
      g.scale.setScalar(0.8); // kids are smaller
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
  if (crowd) { hall.remove(crowd.bodies, crowd.heads); crowd = null; }
  n = Math.min(n, seatSpots.length);
  const near = Math.min(n, DETAIL);
  seatPositions(near).forEach((pos, i) => {
    const p = buildCharacter(App.audience.seatKind(type, i), i, i >= 32);
    p.g.position.copy(pos);
    const f = seatSpots[i].face; p.g.lookAt(f[0], pos.y, f[1]); // face the speaker
    hall.add(p.g);
    avatars.push({ group: p.g, head: p.head, bodyMat: p.bodyMat, shirt: p.shirt, blink: p.blink, hands: p.hands, tail: p.tail, eyes: p.head.userData.eyes || [],
      baseRot: p.g.rotation.clone(), basePos: p.g.position.clone(), phase: Math.random() * 6, nodUntil: 0, distracted: false, gesture: '', applaud: false, blinking: false, yaw: 0, roll: 0, pitch: 0, lean: 0 });
  });
  if (n > near) buildCrowd(near, n, type);
}
/* The rest of a big crowd: simple seated figures drawn in two batches (bodies and heads), still turning,
   nodding and greying out with the same reactions as everyone else. */
function buildCrowd(from, to, type) {
  const count = to - from;
  const bodies = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.2, 0.55, 8), new THREE.MeshLambertMaterial(), count);
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshLambertMaterial(), count);
  const items = [];
  for (let j = 0; j < count; j++) {
    const i = from + j, sp = seatSpots[i], seat = App.audience.seatKind(type, i), c = App.audience.colours(seat, i);
    dummy.position.set(sp.x, sp.y, sp.z); dummy.rotation.set(0, 0, 0); dummy.lookAt(sp.face[0], sp.y, sp.face[1]); dummy.updateMatrix();
    const base = dummy.matrix.clone();
    dummyChild.position.set(0, 0.72, 0); dummyChild.rotation.set(0, 0, 0); dummy.updateMatrixWorld(true);
    bodies.setMatrixAt(j, dummyChild.matrixWorld);
    const shirt = new THREE.Color(c.shirt), skin = new THREE.Color(c.skin);
    bodies.setColorAt(j, shirt); heads.setColorAt(j, skin);
    items.push({ base, shirt, phase: Math.random() * 6, yaw: 0, pitch: 0, roll: 0, gesture: '', distracted: false, wasGrey: false, nodUntil: 0, wasNod: false });
  }
  hall.add(bodies, heads);
  crowd = { bodies, heads, items, from };
}
const crowdM = new THREE.Matrix4(), crowdQ = new THREE.Quaternion(), crowdE = new THREE.Euler(), crowdP = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), GREY = new THREE.Color(0x55606f);
const crowdBodyM = new THREE.Matrix4();
function animateCrowd(now, level, mode = '') {
  if (!crowd) return;
  const still = level === 'still', k = still ? 1 : 0.12;
  const bodiesMove = !!mode || crowd.bodiesMoved;
  crowd.items.forEach((a, j) => {
    let yaw = 0, roll = 0, pitch = 0, lift = 0;
    if (mode) { crowdP.setFromMatrixPosition(a.base); const cp = crowdPose(mode, now, a.phase, crowdP.x, crowdP.z); yaw = cp.yaw; roll = cp.roll; pitch = cp.pitch; lift = cp.lift; }
    if (mode) { /* pose from the crowd mode */ }
    else if (a.distracted) { pitch = 0.55; yaw = 0.6; }
    else if (a.gesture === 'g-left' || a.gesture === 'g-whisper-l') yaw = 0.55;
    else if (a.gesture === 'g-right' || a.gesture === 'g-whisper-r') yaw = -0.55;
    else if (a.gesture === 'g-tilt') roll = 0.3;
    a.yaw += (yaw - a.yaw) * k; a.pitch += (pitch - a.pitch) * k; a.roll += (roll - a.roll) * k;
    const nod = now < a.nodUntil ? Math.sin((a.nodUntil - now) / 120) * 0.25 : 0;
    const breath = still ? 0 : Math.sin(now / 1100 + a.phase) * 0.01;
    crowdQ.setFromEuler(crowdE.set(a.pitch + nod, a.yaw, a.roll));
    crowdM.compose(crowdP.set(0, 1.13 + breath + lift, 0), crowdQ, ONE).premultiply(a.base);
    crowd.heads.setMatrixAt(j, crowdM);
    if (bodiesMove) { crowdBodyM.makeTranslation(0, 0.72 + lift, 0).premultiply(a.base); crowd.bodies.setMatrixAt(j, crowdBodyM); }
    if (a.distracted !== a.wasGrey) { crowd.bodies.setColorAt(j, a.distracted ? a.shirt.clone().lerp(GREY, 0.7) : a.shirt); a.wasGrey = a.distracted; crowd.bodies.instanceColor.needsUpdate = true; }
  });
  crowd.heads.instanceMatrix.needsUpdate = true;
  if (bodiesMove) { crowd.bodies.instanceMatrix.needsUpdate = true; crowd.bodiesMoved = !!mode; }
}
function syncAudience(el, now) {
  const people = el ? [...el.querySelectorAll('.person')] : [];
  const type = App.audience.typeOf(), layout = App.audience.layoutFor(App.audience.current().size, mode === 'vr');
  const key = people.length + ':' + type + ':' + layout;
  if (key !== audienceKey) {
    audienceKey = key;
    if (layout !== roomLayout) buildRoom(layout);
    buildAudience(people.length, type);
    fixedCount = -1; // re-frame the camera on a flat screen
  }
  if (crowd) crowd.items.forEach((a, j) => {
    const p = people[crowd.from + j]; if (!p) return;
    a.distracted = p.classList.contains('distracted');
    a.gesture = ['g-left', 'g-right', 'g-tilt', 'g-whisper-l', 'g-whisper-r'].find((c) => p.classList.contains(c)) || '';
    if (p.classList.contains('nod') && !a.wasNod) a.nodUntil = now + 1200;
    a.wasNod = p.classList.contains('nod');
  });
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
/* Whole-crowd movement modes (cartoon style), shared by detailed listeners and the batched crowd */
function crowdPose(mode, now, phase, x, z) {
  const t = now / 1000;
  switch (mode) {
    case 'moshing': { const b = Math.abs(Math.sin(t * 9 + phase)); return { lift: b * 0.08, pitch: Math.sin(t * 9 + phase) * 0.45, roll: 0, yaw: 0, sway: 0, hands: 0.5 }; }
    case 'rioting': return { lift: Math.abs(Math.sin(t * 7 + phase)) * 0.04, pitch: -0.1, roll: Math.sin(t * 11 + phase) * 0.12, yaw: Math.sin(t * 3 + phase) * 0.3, sway: Math.sin(t * 14 + phase) * 0.05, hands: 1, shake: true };
    case 'partying': return { lift: Math.abs(Math.sin(t * 4 + phase)) * 0.05, pitch: 0, roll: Math.sin(t * 2.2 + phase) * 0.2, yaw: Math.sin(t * 1.3 + phase) * 0.35, sway: Math.sin(t * 2.2 + phase) * 0.16, hands: 0.8 };
    case 'wave': {
      const pos = z > 1 || roomLayout === 'surround' ? Math.atan2(x, -z) * 3 : x; // round the room in the round, else across
      const peak = Math.pow(Math.max(0, Math.sin(t * 2.6 - pos * 0.55)), 6);
      return { lift: peak * 0.4, pitch: -peak * 0.2, roll: 0, yaw: 0, sway: 0, hands: peak > 0.25 ? 1 : 0 };
    }
  }
  return null;
}
let planes = [], nextPlane = 0;
const planeGeo = new THREE.ConeGeometry(0.05, 0.22, 3), planeMat = new THREE.MeshLambertMaterial({ color: 0xf4f4f0 });
function animatePlanes(now, mode) {
  // Rioting: paper planes sail from the crowd towards the stage (and fall short)
  if (mode === 'rioting' && now > nextPlane && avatars.length) {
    nextPlane = now + 350 + Math.random() * 500;
    const a = avatars[Math.floor(Math.random() * avatars.length)], m = new THREE.Mesh(planeGeo, planeMat);
    m.position.copy(a.group.position).add(new THREE.Vector3(0, 1.2, 0));
    const target = new THREE.Vector3((Math.random() - 0.5) * 3, 0.5, -1.8);
    m.userData = { from: m.position.clone(), to: target, born: now };
    m.rotation.x = -Math.PI / 2; hall.add(m); planes.push(m);
  }
  planes = planes.filter((m) => {
    const k = (now - m.userData.born) / 1600;
    if (k >= 1) { hall.remove(m); return false; }
    m.position.lerpVectors(m.userData.from, m.userData.to, k); m.position.y += Math.sin(k * Math.PI) * 0.8;
    m.lookAt(m.userData.to.x, m.position.y - 0.2, m.userData.to.z); m.rotateX(Math.PI / 2);
    return true;
  });
}
function animateAudience(now) {
  const level = App.audience.motionLevel ? App.audience.motionLevel() : (reduced() ? 'still' : 'lively');
  const mode = level === 'still' ? '' : (App.audience.crowdMode?.() || '');
  animatePlanes(now, mode);
  animateCrowd(now, level, mode);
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
    const cp = mode ? crowdPose(mode, now, a.phase, a.basePos.x, a.basePos.z) : null;
    if (cp) { yaw = cp.yaw; roll = cp.roll; pitch = cp.pitch; sway = cp.sway; }
    a.yaw += (yaw - a.yaw) * k; a.roll += (roll - a.roll) * k; a.pitch += (pitch - a.pitch) * k; a.lean += (lean - a.lean) * k;
    a.group.position.y = a.basePos.y + (cp ? cp.lift : 0);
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
      if (cp && cp.hands && !clap) {
        // hands up: fists shaking (rioting), waving (partying, wave), punching the air (moshing)
        a.hands.forEach((h, i) => { const s = i ? 1 : -1, w = Math.sin(now / (cp.shake ? 60 : 160) + a.phase + i * 1.5) * 0.06;
          h.position.set(s * (0.2 + w), 0.6 + 0.55 * cp.hands + (cp.shake ? w : Math.abs(w)), 0.12); });
      } else a.hands.forEach((h, i) => { const s = i ? 1 : -1; h.position.set(s * open, clap ? 0.9 : 0.6, clap ? 0.24 : 0.2); });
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
const BOARD = { wide: [2400, 1000], tall: [1000, 1300], strip: [2240, 700] };
/* A settings cell: ‹ and › step through the options; the middle opens the pop-up of every option. */
function drawCell(c, text, cell, x, y, w, h, size, hover, regions) {
  const aw = Math.min(74, w * 0.2), id = 's:' + cell.id, mid = w - aw * 2;
  rr(c, x, y, w, h, 18, '#1b2a42');
  if (cell.enabled) {
    const zones = [[id + ':prev', x, aw], [id, x + aw, mid], [id + ':next', x + w - aw, aw]];
    for (const [zid, zx, zw] of zones) {
      if (hover === zid) rr(c, zx, y, zw, h, 18, '#2c4466');
      regions.push({ id: zid, x: zx, y, w: zw, h });
    }
    text('‹', x + aw / 2, y + h / 2, size.arrow, '#79ddb8', 700, 'center');
    text('›', x + w - aw / 2, y + h / 2, size.arrow, '#79ddb8', 700, 'center');
  }
  text(cell.label, x + aw + 4, y + h * 0.3, size.label, '#9dacc4', 700, 'left', mid - 8);
  text(cell.value, x + aw + 4, y + h * 0.68, size.value, cell.enabled ? '#ffffff' : '#7d8aa0', 750, 'left', mid - 8);
}
/* In VR the option pop-up is drawn on the board itself (on flat screens it is a page pop-up). */
function drawPopup(c, text, W, H, pop, hover) {
  const regions = [];
  c.fillStyle = 'rgba(5,9,18,0.72)'; c.fillRect(0, 0, W, H);
  const cw = W - 160, chh = H - 120, x0 = 80, y0 = 60;
  rr(c, x0, y0, cw, chh, 32, '#132033');
  c.strokeStyle = '#2f4560'; c.lineWidth = 5; c.beginPath(); c.roundRect(x0, y0, cw, chh, 32); c.stroke();
  text('Choose ' + pop.label.toLowerCase(), x0 + 40, y0 + 64, 54, '#79ddb8', 800, 'left', cw - 80);
  const n = pop.options.length, cols = n > 8 ? 4 : n > 4 ? 3 : 2, rows = Math.ceil(n / cols);
  const gx = 24, bw = (cw - 80 - (cols - 1) * gx) / cols, bh = Math.min(190, (chh - 280 - (rows - 1) * gx) / rows);
  pop.options.forEach((o, i) => {
    const bx = x0 + 40 + (i % cols) * (bw + gx), by = y0 + 110 + Math.floor(i / cols) * (bh + gx), cur = i === pop.index, id = 'o:' + i;
    rr(c, bx, by, bw, bh, 20, cur ? '#57ca9c' : hover === id ? '#2c4466' : '#1b2a42');
    text((cur ? '✓ ' : '') + o, bx + bw / 2, by + bh / 2, 58, cur ? '#08251b' : '#ffffff', 800, 'center', bw - 30);
    regions.push({ id, x: bx, y: by, w: bw, h: bh });
  });
  const cx = x0 + 40, cy = y0 + chh - 120, cwid = cw - 80;
  rr(c, cx, cy, cwid, 90, 20, hover === 'o:cancel' ? '#2c4466' : '#24344c');
  text('Cancel', cx + cwid / 2, cy + 45, 46, '#bfcfe8', 750, 'center');
  regions.push({ id: 'o:cancel', x: cx, y: cy, w: cwid, h: 90 });
  return regions;
}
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

  // Header: ⌂ Home, then the activity name (large). In VR, Reset position sits at the right; round numbers as chips.
  let right = W - pad;
  if (opts.vr) {
    const label = '↺  Reset position'; c.font = font(30, 750); const bw = c.measureText(label).width + 48;
    rr(c, right - bw, 34, bw, 66, 33, hover === 'vr-reset' ? '#36507a' : '#24344c');
    text(label, right - bw / 2, 67, 30, '#e9edf7', 750, 'center');
    regions.push({ id: 'vr-reset', x: right - bw, y: 34, w: bw, h: 66 }); right -= bw + 16;
  }
  for (const chip of [...m.chips].reverse().slice(0, 1)) {
    c.font = font(32, 650); const w = c.measureText(chip).width + 44;
    rr(c, right - w, 38, w, 58, 29, '#24344c'); text(chip, right - w / 2, 67, 32, '#bfcfe8', 650, 'center'); right -= w + 16;
  }
  const hb = 92;
  rr(c, pad, 26, hb, 82, 24, hover === 'home' ? '#36507a' : '#24344c');
  text('⌂', pad + hb / 2, 70, 58, '#e9edf7', 700, 'center');
  regions.push({ id: 'home', x: pad, y: 26, w: hb, h: 82 });
  text(m.title, pad + hb + 22, 68, tall ? 46 : 54, '#79ddb8', 850, 'left', right - pad - hb - 36);
  if (m.buzz) text(m.buzz, W - pad, tall ? 170 : 150, 44, '#f06d6d', 800, 'right');

  // Prompt (with the score above it between rounds)
  let y = tall ? 190 : 175;
  if (m.big) { text(m.big, pad, y + 30, tall ? 100 : 110, '#79ddb8', 800); y += tall ? 110 : 120; }
  // The question, as large as fits
  let size = tall ? 70 : 82; c.font = font(size, 750);
  const maxLines = tall ? 4 : 2;
  let lines = wrap(c, m.prompt || ' ', W - pad * 2);
  while (lines.length > maxLines && size > 44) { size -= 4; c.font = font(size, 750); lines = wrap(c, m.prompt, W - pad * 2); }
  lines.slice(0, maxLines + 1).forEach((l, i) => text(l, pad, y + i * size * 1.2, size, '#e9edf7', 750));
  y += Math.min(maxLines + 1, lines.length) * size * 1.2;
  if (m.extra) text(m.extra, pad, y + 6, tall ? 34 : 38, '#f2c66b', 650, 'left', W - pad * 2);

  // Clock, status and the three timing lights
  const clockY = tall ? 660 : 500, lr = tall ? 40 : 46, gap = tall ? 100 : 125, lightsX = W - pad - (tall ? 290 : 2 * lr + 2 * gap + 20);
  if (m.clock) text(m.clock, pad - 6, clockY - 10, tall ? 130 : 130, clockCss(m.signal), 800);
  text(m.status, pad, clockY + (tall ? 100 : 98), tall ? 34 : 38, '#81dcb7', 700, 'left', tall ? W - pad * 2 : W - pad * 2 - 380);
  if (m.cue) text(m.cue, pad, clockY + (tall ? 146 : 140), tall ? 28 : 30, '#ffe3a3', 600, 'left', tall ? W - pad * 2 : W - pad * 2 - 380);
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
    const ch = tall ? 112 : 136, size = tall ? { label: 24, value: 34, arrow: 48 } : { label: 28, value: 42, arrow: 58 };
    rows.forEach((row, ri) => {
      const cy = (tall ? 860 : 672) + ri * (ch + 14);
      const cw = (W - pad * 2 - (row.length - 1) * 16) / row.length;
      row.forEach((cell, i) => drawCell(c, text, cell, pad + i * (cw + 16), cy, cw, ch, size, hover, regions));
    });
  }

  // Actions
  const acts = m.actions.length ? m.actions : [{ id: '', label: 'Follow the timing lights', enabled: false, bg: '#26324a', ink: '#9dacc4' }];
  const by = tall ? H - 170 : 828, bh = tall ? 125 : 146;
  const bw = (W - pad * 2 - (acts.length - 1) * 20) / acts.length;
  acts.forEach((a, i) => {
    const x = pad + i * (bw + 20), id = 'a:' + a.id, hot = a.enabled && hover === id;
    rr(c, x, by, bw, bh, 22, a.enabled ? (hot ? lighten(a.bg) : a.bg) : '#26324a');
    text(a.label, x + bw / 2, by + bh / 2, tall ? 40 : 54, a.enabled ? a.ink : '#5d6b82', 750, 'center', bw - 30);
    if (a.enabled) regions.push({ id, x, y: by, w: bw, h: bh });
  });
  if (opts.vr && m.popup) return drawPopup(c, text, W, H, m.popup, hover); // only the pop-up can be pressed while it is open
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
  rr(c, L, 22, 88, 80, 22, hover === 'home' ? '#36507a' : '#24344c'); text('⌂', L + 44, 64, 56, '#e9edf7', 700, 'center');
  regions.push({ id: 'home', x: L, y: 22, w: 88, h: 80 });
  text(m.title, L + 106, 62, 50, '#79ddb8', 850, 'left', 640);
  let cx = L + 770;
  for (const chip of m.chips.slice(0, 1)) {
    c.font = font(32, 650); const w = Math.min(LW - (cx - L), c.measureText(chip).width + 44);
    if (w < 120) break;
    rr(c, cx, 34, w, 56, 28, '#24344c'); text(chip, cx + w / 2, 62, 32, '#bfcfe8', 650, 'center', w - 26); cx += w + 14;
  }
  let size = 74; c.font = font(size, 750);
  let lines = wrap(c, m.prompt || ' ', LW);
  while (lines.length > 2 && size > 46) { size -= 4; c.font = font(size, 750); lines = wrap(c, m.prompt, LW); }
  const top = m.big ? 205 : 160;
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
  cells.forEach((cell, i) => drawCell(c, text, cell, R + (i % cols) * (cw + gap), 40 + Math.floor(i / cols) * (ch + gap), cw, ch, { label: 30, value: 40, arrow: 60 }, hover, regions));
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
      state.settings.map((c) => [c.label, c.value, c.enabled]), state.actions.map((a) => [a.label, a.enabled]), hoverId, mode, boardLayout, state.popup ? [state.popup.id, state.popup.index] : null]);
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
  if (r && (r.id === 'a:settings' || r.id === 'vr-settings')) { pulse(); stop(); App.stage.press('settings'); window.scrollTo(0, 0); return true; } // leave VR for the set-up page
  if (r && r.id === 'home') { pulse(); stop(); App.stage.press('home'); return true; }
  if (r && r.id === 'vr-reset') { pulse(); resetBoardPose(); return true; }
  if (r && r.id !== 'settings') { App.stage.press(r.id); pulse(); lastRead = 0; return true; }
  const a = which === 'primary' ? state?.primary : state?.secondary;
  if (!a || !a.enabled) return false;
  if (a.run) a.run(); else a.el?.click(); pulse();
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
  const seen = avatars.length + (crowd ? crowd.items.length : 0);
  if (seen !== fixedCount) { fixedCount = seen; fitFixed(); } // re-frame when the audience changes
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
  const tilt = tall ? 0.3 : strip ? 0.5 : 0.48, maxShare = tall ? 0.6 : strip ? 0.58 : 0.52;
  // The strip leaves the bottom-right corner free for ⚙ Settings (by shifting left) instead of rising above it
  const reserve = 0; // ⚙ Settings is on the plinth now, so the board can use the full width
  // Widest board whose top stays within maxShare of the screen height
  let w = 2 * camera.aspect * (strip ? 0.985 : 0.97) - reserve, top = 1;
  for (let i = 0; i < 60; i++) {
    const h = w * board.ratio;
    top = (-1 + h * Math.cos(tilt)) / (1 + h * Math.sin(tilt));
    if ((top + 1) / 2 <= maxShare) break;
    w *= 0.97;
  }
  // Keep the bottom-right corner clear for the ⚙ Settings button: if the board's bottom edge reaches it, raise the board.
  const lift = 0;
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
  const n = avatars.length + (crowd ? crowd.items.length : 0);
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
  // Search camera height, distance and field of view for the closest fit (no wider than 90°, so nothing looks
  // stretched). Lower viewpoints stack the raked rows more tightly, which helps big crowds fit above the board.
  let best = null;
  for (const y of [1.6, 1.35, 1.1]) {
    for (let fov = 46; fov <= 90; fov += 4) {
      for (let z = 0; z <= 1.9; z += 0.25) {
        camera.fov = fov; camera.position.set(0, y, z); camera.lookAt(target);
        camera.updateProjectionMatrix(); camera.updateMatrixWorld();
        for (let i = 0; i < 80; i++) { const bb = bounds(); if (bb.lo >= floor || bb.hi >= 0.86) break; camera.rotateX(-0.01); camera.updateMatrixWorld(); }
        const bb = bounds();
        const over = Math.max(0, floor - bb.lo) + Math.max(0, bb.hi - 0.86) + Math.max(0, bb.wide - 0.94);
        // prefer a fit; then the natural eye height; then a narrower view (bigger listeners)
        const score = over * 100 + (y === 1.6 ? 0 : 0.3) + fov / 200;
        if (!best || score < best.score) best = { score, y, fov, z, q: camera.quaternion.clone() };
      }
    }
    if (best && best.score < 1) break; // fits at this height
  }
  camera.fov = best.fov; camera.position.set(0, best.y, best.z); camera.quaternion.copy(best.q);
  camera.updateProjectionMatrix(); camera.updateMatrixWorld();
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
/** Test helper: which room is built and how many listeners it shows. */
export const roomInfo = () => ({ layout: roomLayout, seats: seatSpots.length, detailed: avatars.length, batched: crowd ? crowd.items.length : 0, lift: avatars.slice(0, 8).map((a) => +(a.group.position.y - a.basePos.y).toFixed(2)), handY: avatars[0]?.hands ? +avatars[0].hands[0].position.y.toFixed(2) : null, planes: planes.length });
