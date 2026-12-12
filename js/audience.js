/* Shared virtual audience: renders listeners and reacts to live pause/flow events.
   Used by Impromptu Studio, every drill and (via the same settings) the 3D/VR stage.
   Settings: per activity in prefs 'audienceByArea' (type, movement, size; see below) and app-wide 'liveReactions'.
   All characters are original designs made for this app. */
'use strict';
(function () {
  const App = window.App;

  const TYPES = {
    people: { label: 'People', noun: 'people',
      pause: ['A listener glances at their phone. Pick up your next point.', 'Someone shifts in their seat. Give them a concrete example.', 'Two people exchange a look. Restate your main point and carry on.', 'A listener looks towards the door. Bring the energy back with a story.'],
      flow: ['Several people nod along.', 'A listener leans forward with interest.', 'The room is attentive and quiet.', 'You see a smile in the front row.'],
      resume: 'Attention returns as you continue.' },
    business: { label: 'Business people', noun: 'business people',
      pause: ['An executive checks their watch. Get to the point.', 'Someone opens their laptop. Give them a concrete example.', 'Two managers exchange a look. Restate your main point.', 'A director glances at the agenda. What is the takeaway?'],
      flow: ['Several people jot down notes.', 'The CEO nods slowly.', 'Someone whispers “good point” to a colleague.', 'Pens stop. Everyone is listening.'],
      resume: 'Laptops close. You have the room again.' },
    students: { label: 'University students', noun: 'university students',
      pause: ['A student slides one headphone back in. Win them back with a story.', 'Someone is clearly scrolling. Give them an example they care about.', 'Two students whisper. Restate your main point.', 'A student yawns after a late night. Bring the energy up.'],
      flow: ['A student takes a photo of your point for later.', 'Someone types notes furiously.', 'Hoods come down. They are listening.', 'A student nods: “that is actually useful”.'],
      resume: 'Phones go down and eyes come back to you.' },
    kids: { label: 'Elementary school students', noun: 'school kids',
      pause: ['A child starts picking at their shoelaces. Ask them a question!', 'Two kids giggle at something. Win them back with a story.', 'Someone’s hand shoots up: “Is it nearly lunchtime?” Keep going!', 'A child wriggles in their seat. Use a fun example.'],
      flow: ['The kids are wide-eyed and quiet.', 'A child gasps: “Whoa!”', 'Several kids bounce excitedly in their seats.', 'A little hand waves to show they are listening.'],
      resume: 'Every small face turns back to you.' },
    aliens: { label: 'Friendly aliens', noun: 'friendly aliens',
      pause: ['An alien’s antennae droop. Pick up your next point.', 'Two aliens blink at each other in confusion. Give them an example from Earth.', 'An alien starts doodling a star map. Win it back with a story.', 'The three-eyed visitor closes one eye. Restate your main point.'],
      flow: ['The aliens’ antennae wiggle with delight.', 'An alien takes notes in glowing symbols.', 'The whole row of visitors blinks in approval.', 'An alien whispers “fascinating” in seven languages.'],
      resume: 'Antennae spring back up. They are listening again.' },
    robots: { label: 'Robots', noun: 'robots',
      pause: ['A robot’s screen flickers: BUFFERING… Keep going.', 'A robot runs a quick self-check. Give it a clear example to process.', 'One robot’s antenna light turns amber. Restate your point.', 'A robot quietly calculates pi. Bring it back with a story.'],
      flow: ['The robots’ screens show smiley faces.', 'A robot beeps approvingly.', 'Antenna lights blink green across the room.', 'A robot saves your point to long-term memory.'],
      resume: 'Screens refresh. The robots are back online.' },
    animals: { label: 'Animals', noun: 'animals',
      pause: ['A penguin waddles off for a snack. Pick up your next point.', 'A cat starts washing its paw. Give it something interesting.', 'A bear yawns enormously. Bring the energy back with a story.', 'Two penguins start a quiet argument. Restate your main point.'],
      flow: ['The penguins flap their flippers in applause.', 'A cat purrs loudly at your example.', 'A bear nods slowly and wisely.', 'The whole zoo is paying attention.'],
      resume: 'Ears perk up again. The animals are back with you.' },
    monsters: { label: 'Monsters', noun: 'friendly monsters',
      pause: ['A monster yawns, showing all its tiny teeth. Keep going!', 'One monster starts counting its horns. Give it an example.', 'A fuzzy monster looks for snacks under its seat. Restate your point.', 'Two monsters play rock, paper, scissors. Win them back with a story.'],
      flow: ['The monsters wave their fuzzy arms.', 'A monster grins from horn to horn.', 'A one-eyed monster gives you a big wink.', 'The monsters stomp gently in approval.'],
      resume: 'Big eyes swivel back to you. The monsters are listening.' },
    vampires: { label: 'Vampires', noun: 'very polite vampires',
      pause: ['A vampire checks the time: it is nearly sunrise. Pick up your next point.', 'Two vampires adjust their capes and exchange a look. Give them an example.', 'A vampire gazes at the ceiling bats. Win it back with a story.', 'One vampire stifles an enormous, fangy yawn. Restate your main point.'],
      flow: ['The vampires applaud with a polite swish of capes.', 'A vampire leans in, utterly captivated.', 'Fangs flash in a row of delighted smiles.', 'A vampire nods slowly: “Ah, excellent.”'],
      resume: 'Capes settle and every pale face turns back to you.' },
    cats: { label: 'Cats', noun: 'cats',
      pause: ['A cat starts washing its paw. Give it something interesting.', 'Two cats stare at a dust speck. Win them back with a story.', 'A cat flicks its tail impatiently. Pick up your next point.', 'One cat curls up for a nap. Restate your main point.'],
      flow: ['Several cats purr loudly.', 'A cat’s ears swivel towards you with interest.', 'The cats blink slowly at you: a sign of approval.', 'A kitten in the front row is utterly transfixed.'],
      resume: 'Ears prick up. The cats are with you again.' },
    mixed: { label: 'Mixed party', noun: 'guests from all over the galaxy', pause: [], flow: [], resume: 'Everyone turns back to you, antennae, ears and screens included.' }
  };
  const MIX = ['people', 'aliens', 'robots', 'business', 'vampires', 'animals', 'students', 'monsters', 'cats', 'kids'];
  TYPES.mixed.pause = MIX.map((k, i) => TYPES[k].pause[i % 4]);
  TYPES.mixed.flow = MIX.map((k, i) => TYPES[k].flow[i % 4]);

  /* ---------- Per-activity audience settings ----------
     Each activity (Impromptu Studio, each drill, Roulette) keeps its own { type, motion, size }.
     type: an audience type or 'random'; motion: 'lively' | 'subtle' | 'distracted'; size: '0' | 'small' | 'large'.
     'random' picks a new type, movement and size every round (App.audience.reroll). */
  // Rooms for each size (js/vr.js builds the same seats, so counts match exactly):
  //   hall (Small, Medium): seven raked rows; wide: ten longer, curved rows in a wider, deeper hall;
  //   surround: theatre in the round, rings of seats all the way round you (VR; flat screens show the wide hall).
  const LAYOUTS = {
    hall: { rows: [6, 8, 8, 10, 10, 12, 12] },
    wide: { rows: [10, 12, 14, 14, 16, 16, 16, 18, 16, 18] },
    surround: { rings: [3.0, 4.1, 5.2, 6.3, 7.4, 8.5], spacing: 0.85 }
  };
  const ringSeats = (r) => Math.floor((2 * Math.PI * r) / LAYOUTS.surround.spacing);
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const HALL_ROWS = LAYOUTS.hall.rows, HALL_SEATS = sum(HALL_ROWS);
  const SIZES = { 0: 0, small: 6, medium: HALL_SEATS, wide: sum(LAYOUTS.wide.rows), surround: sum(LAYOUTS.surround.rings.map(ringSeats)) };
  const SIZE_WORDS = { small: 'small', medium: 'full-house', wide: 'large, wall-to-wall', surround: 'surrounding' };
  const SIZE_LABELS = { 0: 'No audience', small: 'Small', medium: 'Medium', wide: 'Large', surround: 'Surround (VR)' };
  // Surround needs a VR headset (App.vrSupported is set when one is detected); elsewhere it is not offered
  const sizeChoices = () => ['0', 'small', 'medium', 'wide'].concat(App.vrSupported ? ['surround'] : []);
  /** Which room a size uses. Surround needs a headset to turn around in; flat screens show the wide hall. */
  const layoutFor = (size, vr) => (size === 'wide' ? 'wide' : size === 'surround' ? (vr ? 'surround' : 'wide') : 'hall');
  // Movement: how the audience behaves. The last four are whole-crowd, cartoon-style modes.
  const MOTIONS = ['lively', 'subtle', 'distracted', 'moshing', 'rioting', 'partying', 'wave'];
  const MOTION_LABELS = { lively: 'Lively', subtle: 'Subtle', distracted: 'Distracted', moshing: 'Moshing', rioting: 'Rioting', partying: 'Partying', wave: 'Stadium wave' };
  const CROWD_MODES = ['moshing', 'rioting', 'partying', 'wave'];
  let area = 'impromptu';
  const rolled = {}, listeners = [];
  function defaults() {
    // First run after the update: start from the old app-wide choices
    const p = App.ui.prefs, old = String(p.get('audience') || '6');
    return { type: TYPES[p.get('audienceType')] ? p.get('audienceType') : 'people',
      motion: old.endsWith('c') ? 'distracted' : p.get('audienceMotion') === 'subtle' ? 'subtle' : 'lively',
      size: old === '0' ? '0' : parseInt(old, 10) > 10 ? 'medium' : 'small' };
  }
  function settingsFor(a = area) {
    const all = App.ui.prefs.get('audienceByArea') || {}, s = { ...defaults(), ...(all[a] || {}) };
    if (s.type !== 'random' && !TYPES[s.type]) s.type = 'people';
    if (!MOTIONS.includes(s.motion)) s.motion = 'lively';
    if (s.size === 'large') s.size = 'medium'; // 5.9's Large is now Medium
    if (!(s.size in SIZES)) s.size = 'small';
    return s;
  }
  const notify = () => listeners.forEach((f) => { try { f(); } catch (e) { console.error(e); } });
  function setSetting(key, value, a = area) {
    const all = { ...(App.ui.prefs.get('audienceByArea') || {}) };
    all[a] = { ...settingsFor(a), [key]: value };
    App.ui.prefs.set('audienceByArea', all);
    if (key === 'type' && value === 'random') reroll(a, true); else notify();
  }
  /** A new random audience for this round (only when the activity's type is 'random'). */
  function reroll(a = area, force = false) {
    if (settingsFor(a).type !== 'random') return false;
    const pick = (list) => list[Math.floor(Math.random() * list.length)];
    const prev = rolled[a];
    let next;
    do next = { type: pick(Object.keys(TYPES)), motion: pick(MOTIONS), size: pick(sizeChoices().filter((x) => x !== '0')) };
    while (prev && !force && next.type === prev.type && next.size === prev.size);
    rolled[a] = next;
    if (a === area) notify();
    return true;
  }
  /** The audience actually shown now: the activity's choices, or this round's random roll. */
  function current(a = area) {
    const s = settingsFor(a);
    let cur;
    if (s.type !== 'random') cur = { ...s, random: false };
    else { if (!rolled[a]) { const save = area; reroll(a, true); area = save; } cur = { ...rolled[a], random: true }; }
    if (cur.size === 'surround' && !App.vrSupported) cur.size = 'wide'; // no headset: the Large hall instead
    return cur;
  }
  function setArea(a) { if (a && a !== area) { area = a; notify(); } }
  const onChange = (f) => listeners.push(f);
  const typeOf = () => current().type;
  const countOf = () => SIZES[current().size] || 0;
  /** Which character sits in seat i (also used by the 3D stage so both views match). */
  function seatKind(type, i) {
    const kind = type === 'mixed' ? MIX[i % MIX.length] : type;
    const n = type === 'mixed' ? Math.floor(i / MIX.length) + i : i;
    if (kind === 'animals') return { kind, variant: ['penguin', 'cat', 'bear'][n % 3] };
    if (kind === 'aliens') return { kind, variant: 'alien', eyes: [1, 2, 3][n % 3] };
    if (kind === 'cats') return { kind, variant: 'cat' };
    if (kind === 'vampires') return { kind, variant: 'vampire' };
    if (kind === 'business') return { kind, variant: 'business' };
    if (kind === 'students') return { kind, variant: 'student', hood: n % 2 === 0 };
    if (kind === 'kids') return { kind, variant: 'kid', cap: n % 3 === 0 };
    return { kind, variant: kind };
  }
  const PALETTE = {
    skin: ['#cb987a', '#e5b38f', '#9d6d52', '#f0ceb6'], shirt: ['#5d94c2', '#b779ae', '#4c9589', '#b6a169', '#6876a8'],
    alien: ['#8ee06a', '#f08bd0', '#7cc8ff', '#ffd166', '#b69cff'], robot: ['#b8c2cf', '#7fb7c9', '#c9b27f', '#9aa7ff'],
    monster: ['#a46cff', '#2ec4b6', '#ff8c42', '#ef476f', '#06d6a0'], cat: ['#e39b4f', '#8d8d93', '#3a3a3f', '#f2efe9', '#9b6b43'],
    paleSkin: ['#ece6f2', '#e2dcea', '#f1e9e2'], suit: ['#2d3546', '#3b3f4a', '#1f2a3d', '#4a4a52'], hoodie: ['#6b7fd1', '#d1676b', '#4fa37d', '#8a8f99', '#c79a3e'],
    kid: ['#ff6b6b', '#ffd93d', '#6bcB77', '#4d96ff', '#c77dff'], cape: ['#1c1520', '#2a1220', '#161b2b'], bear: ['#8a5a3b', '#6b4630', '#a87a52']
  };

  function personHTML(seat, i) {
    const eyes = (n) => '<span class="eyes">' + '<i class="eye"></i>'.repeat(n) + '</span>';
    switch (seat.variant) {
      case 'alien': return `<div class="head"><i class="antenna l"></i><i class="antenna r"></i>${eyes(seat.eyes)}</div><div class="torso"></div>`;
      case 'robots': return '<div class="head"><i class="antenna"></i><span class="screen"><i class="eye"></i><i class="eye"></i></span></div><div class="torso"><i class="chest"></i></div>';
      case 'penguin': return `<div class="head">${eyes(2)}<i class="beak"></i></div><div class="torso"><i class="belly"></i></div>`;
      case 'cat': return `<div class="head"><i class="ear l"></i><i class="ear r"></i>${eyes(2)}</div><div class="torso"><i class="tail"></i></div>`;
      case 'business': return `<div class="head"><i class="hair"></i></div><div class="torso"><i class="shirt"></i><i class="tie"></i></div>`;
      case 'student': return `<div class="head">${seat.hood ? '<i class="hood"></i>' : '<i class="hair"></i><i class="phones"></i>'}</div><div class="torso"><i class="pocket"></i></div>`;
      case 'kid': return `<div class="head">${seat.cap ? '<i class="cap"></i>' : '<i class="hair"></i>'}${eyes(2)}</div><div class="torso"><i class="strap l"></i><i class="strap r"></i></div>`;
      case 'bear': return `<div class="head"><i class="ear l"></i><i class="ear r"></i>${eyes(2)}<i class="muzzle"></i></div><div class="torso"></div>`;
      case 'vampire': return `<div class="head"><i class="hair"></i>${eyes(2)}<i class="fang l"></i><i class="fang r"></i></div><div class="torso"><i class="collar l"></i><i class="collar r"></i></div>`;
      case 'monsters': return `<div class="head"><i class="horn l"></i><i class="horn r"></i>${eyes(1)}<i class="grin"></i></div><div class="torso"></div>`;
      default: return '<div class="head"></div><div class="torso"></div>';
    }
  }
  function colours(seat, i) {
    const P = PALETTE, pick = (a) => a[i % a.length];
    switch (seat.variant) {
      case 'alien': { const c = pick(P.alien); return { skin: c, shirt: c }; }
      case 'robots': { const c = pick(P.robot); return { skin: c, shirt: c }; }
      case 'penguin': return { skin: '#1f2430', shirt: '#1f2430' };
      case 'cat': { const c = pick(P.cat); return { skin: c, shirt: c }; }
      case 'bear': { const c = pick(P.bear); return { skin: c, shirt: c }; }
      case 'monsters': { const c = pick(P.monster); return { skin: c, shirt: c }; }
      case 'vampire': return { skin: pick(P.paleSkin), shirt: pick(P.cape) };
      case 'business': return { skin: pick(P.skin), shirt: pick(P.suit) };
      case 'student': return { skin: pick(P.skin), shirt: pick(P.hoodie) };
      case 'kid': return { skin: P.skin[(i + 1) % P.skin.length], shirt: pick(P.kid) };
      default: return { skin: pick(P.skin), shirt: pick(P.shirt) };
    }
  }

  /* Movement. 'lively': glances, head tilts, fidgets, whispers to a neighbour, nods and applause.
     'subtle': breathing, blinks and the odd glance. Devices set to reduce motion get 'still' (no idle movement).
     Gestures are classes on each listener, so the 3D stage reads and mirrors the same moves. */
  const reducedMotion = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  function motionLevel() {
    if (reducedMotion()) return 'still';
    return current().motion === 'subtle' ? 'subtle' : 'lively'; // a distracted audience still moves like a lively one
  }
  /** Whole-crowd mode ('moshing', 'rioting', 'partying', 'wave') or '' — none when reduce motion is on. */
  function crowdMode() {
    if (reducedMotion()) return '';
    const m = current().motion;
    return CROWD_MODES.includes(m) ? m : '';
  }
  const GESTURES = { lively: ['g-left', 'g-right', 'g-tilt', 'g-fidget', 'g-whisper', 'g-left', 'g-right', 'g-lean'], subtle: ['g-left', 'g-right'] };
  const GESTURE_CLASSES = ['g-left', 'g-right', 'g-tilt', 'g-fidget', 'g-whisper-l', 'g-whisper-r', 'g-lean'];

  /** ids: { view, caption, message } element ids. */
  function create(ids) {
    const { $, prefs } = App.ui;
    let idx = 0, timer = null, clapTimer = null;
    // Every ~0.4 s (lively) or ~1.2 s (subtle) one listener starts a short gesture; blinks run on their own.
    let lastGesture = 0;
    setInterval(() => {
      const view = $(ids.view);
      if (!view) return;
      const level = motionLevel(), mode = crowdMode();
      view.dataset.motion = level; view.dataset.crowd = mode;
      // Runs while the panel is on screen, or while the theatre shows this audience in 3D
      if (level === 'still' || !view.children.length || (!view.getClientRects().length && !view.closest('.stage-view.open'))) return;
      const now = Date.now(), people = [...view.querySelectorAll('.person')];
      // Cartoon crowd effects in the 2D panel: paper planes and boos (rioting), confetti and music (partying)
      if ((mode === 'rioting' || mode === 'partying') && view.getClientRects().length && Math.random() < 0.3) {
        const fx = document.createElement('span'), from = people[Math.floor(Math.random() * people.length)];
        fx.className = 'aud-fx ' + mode;
        fx.textContent = (mode === 'rioting' ? ['✈️', '👎', '💢', '✈️'] : ['🎉', '🎶', '✨', '🎊'])[Math.floor(Math.random() * 4)];
        fx.style.left = from.offsetLeft + from.offsetWidth / 2 + 'px'; fx.style.top = from.offsetTop + 'px';
        view.append(fx); setTimeout(() => fx.remove(), 1600);
      }
      if (mode) return; // whole-crowd modes replace the small individual gestures
      // Blinks
      people.forEach((p) => { if (Math.random() < 0.025) { p.classList.add('blink'); setTimeout(() => p.classList.remove('blink'), 140); } });
      if (now - lastGesture < (level === 'lively' ? 400 : 1200) || Math.random() < 0.35) return;
      lastGesture = now;
      const i = Math.floor(Math.random() * people.length), p = people[i];
      if (p.classList.contains('distracted') || GESTURE_CLASSES.some((c) => p.classList.contains(c))) return;
      let g = GESTURES[level][Math.floor(Math.random() * GESTURES[level].length)];
      if (g === 'g-whisper') {
        // Lean towards a neighbour, who glances back
        const j = i + (i + 1 < people.length && (i === 0 || Math.random() < 0.5) ? 1 : -1), q = people[j];
        if (!q) return;
        g = j > i ? 'g-whisper-r' : 'g-whisper-l';
        const back = j > i ? 'g-left' : 'g-right';
        if (!GESTURE_CLASSES.some((c) => q.classList.contains(c))) { q.classList.add(back); setTimeout(() => q.classList.remove(back), 1800); }
      }
      p.classList.add(g);
      setTimeout(() => p.classList.remove(g), g === 'g-fidget' ? 1000 : 1300 + Math.random() * 900);
    }, 200);
    function render() {
      const cur = current(), n = SIZES[cur.size] || 0, view = $(ids.view), distracted = cur.motion === 'distracted';
      if (!view) return;
      const type = cur.type, T = TYPES[type];
      view.innerHTML = ''; view.classList.toggle('off', n === 0); view.classList.toggle('crowd', n > 15); view.classList.toggle('mega', n > HALL_SEATS);
      view.dataset.type = type;
      const size = SIZE_WORDS[cur.size] || 'small';
      const MODE_TEXT = { moshing: 'is moshing to your every word (friendly head-banging only)', rioting: 'is staging a cartoon riot: win them over with your best point', partying: 'is partying', wave: 'is doing a stadium wave' };
      $(ids.caption).textContent = (cur.random && n ? '🎲 This round: ' : '') + (n === 0 ? 'Audience hidden'
        : MODE_TEXT[cur.motion] ? `A ${size} audience of ${T.noun} ${MODE_TEXT[cur.motion]}!`
        : distracted ? `A ${size} audience of ${T.noun}; some are already distracted. Win them over!`
          : type === 'people' ? `A ${size}, friendly audience is listening.` : `A ${size} audience of ${T.noun} is listening.`);
      for (let i = 0; i < n; i++) {
        const seat = seatKind(type, i), c = colours(seat, i);
        const p = document.createElement('div');
        p.className = `person k-${seat.variant}` + (distracted && i % 4 === 1 ? ' distracted' : '');
        p.style.setProperty('--skin', c.skin);
        p.style.setProperty('--shirt', c.shirt);
        p.style.animationDelay = i * 0.21 + 's';
        p.style.setProperty('--i', i % 15); p.style.setProperty('--r', (i * 37) % 10); // wave order and random stagger
        p.innerHTML = personHTML(seat, i);
        view.append(p);
      }
    }
    function react(kind) {
      if (!prefs.get('liveReactions') || !countOf()) return;
      const T = TYPES[typeOf()];
      const people = [...$(ids.view).children], msg = $(ids.message);
      clearTimeout(timer);
      if (kind === 'pause') {
        people.forEach((p, i) => p.classList.toggle('distracted', i % 3 === idx % 3 || p.classList.contains('distracted')));
        msg.textContent = T.pause[idx++ % T.pause.length];
      } else if (kind === 'resume') {
        render();
        msg.textContent = T.resume;
      } else if (kind === 'flow') {
        people.forEach((p, i) => { if (i % 2 === idx % 2) { p.classList.remove('nod'); void p.offsetWidth; p.classList.add('nod'); } });
        msg.textContent = T.flow[idx++ % T.flow.length];
      } else return;
      timer = setTimeout(() => (msg.textContent = ''), 6000);
    }
    function clear() { clearTimeout(timer); const m = $(ids.message); if (m) m.textContent = ''; render(); }
    /** Applause when a speech ends (not for 'still'). */
    function applaud(ms = 2600) {
      const view = $(ids.view);
      if (!view || motionLevel() === 'still' || !countOf()) return;
      [...view.children].forEach((p, i) => { if (!p.classList.contains('distracted') || i % 2) p.classList.add('applaud'); });
      clearTimeout(clapTimer);
      clapTimer = setTimeout(() => [...view.children].forEach((p) => p.classList.remove('applaud')), ms);
    }
    onChange(render);
    return { render, react, clear, applaud };
  }

  /** Pickers: <select data-audience-pref="type|motion|size"> in each activity's audience panel edit that activity's audience. */
  function bindPickers() {
    document.querySelectorAll('select[data-audience-pref="type"]').forEach((s) => { if (!s.options.length) s.innerHTML = typeOptions(); });
    document.querySelectorAll('select[data-audience-pref="motion"]').forEach((s) => { s.innerHTML = MOTIONS.map((m) => `<option value="${m}">${MOTION_LABELS[m]}</option>`).join(''); });
    const sizeOpts = () => sizeChoices().map((k) => `<option value="${k}">${SIZE_LABELS[k]}</option>`).join('');
    let sizeKey = '';
    const sync = () => {
      const key = sizeChoices().join();
      if (key !== sizeKey) { sizeKey = key; document.querySelectorAll('select[data-audience-pref="size"]').forEach((el) => { el.innerHTML = sizeOpts(); }); }
      const s = settingsFor(), cur = current();
      document.querySelectorAll('[data-audience-pref]').forEach((el) => {
        const k = el.dataset.audiencePref;
        el.value = String(k === 'type' ? s.type : s.type === 'random' || k === 'size' ? cur[k] : s[k]); // with Random, show this round's roll
        el.disabled = k !== 'type' && s.type === 'random'; // Random sets movement and size too
        el.title = el.disabled ? 'Random picks the movement and size each round' : '';
      });
    };
    document.addEventListener('change', (e) => {
      const el = e.target.closest && e.target.closest('[data-audience-pref]');
      if (el) setSetting(el.dataset.audiencePref, el.value);
    });
    onChange(sync);
    App.ui.prefs.onChange((name) => { if (name === 'audienceByArea' || name === '*') sync(); });
    sync();
  }

  const typeOptions = () => Object.entries(TYPES).map(([k, t]) => `<option value="${k}">${t.label}</option>`).join('') + '<option value="random">🎲 Random (type, movement and size)</option>';

  App.audience = { create, TYPES, MIX, seatKind, colours, typeOf, countOf, bindPickers, typeOptions, motionLevel,
    HALL_ROWS, HALL_SEATS, SIZES, LAYOUTS, ringSeats, layoutFor, settingsFor, crowdMode, MOTIONS, refresh: () => notify(), setSetting, current, reroll, setArea, onChange, area: () => area };
})();
