/* Shared virtual audience: renders listeners and reacts to live pause/flow events.
   Used by Impromptu Studio, every drill and (via the same settings) the 3D/VR stage.
   Settings: prefs 'audience' (size), 'audienceType' (who is watching) and 'liveReactions'.
   All characters are original designs made for this app. */
'use strict';
(function () {
  const App = window.App;

  const TYPES = {
    people: { label: 'People', noun: 'people',
      pause: ['A listener glances at their phone. Pick up your next point.', 'Someone shifts in their seat. Give them a concrete example.', 'Two people exchange a look. Restate your main point and carry on.', 'A listener looks towards the door. Bring the energy back with a story.'],
      flow: ['Several people nod along.', 'A listener leans forward with interest.', 'The room is attentive and quiet.', 'You see a smile in the front row.'],
      resume: 'Attention returns as you continue.' },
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
  const MIX = ['people', 'aliens', 'robots', 'vampires', 'animals', 'monsters', 'cats'];
  TYPES.mixed.pause = MIX.map((k, i) => TYPES[k].pause[i % 4]);
  TYPES.mixed.flow = MIX.map((k, i) => TYPES[k].flow[i % 4]);

  const typeOf = () => (TYPES[App.ui.prefs.get('audienceType')] ? App.ui.prefs.get('audienceType') : 'people');
  /** Which character sits in seat i (also used by the 3D stage so both views match). */
  function seatKind(type, i) {
    const kind = type === 'mixed' ? MIX[i % MIX.length] : type;
    const n = type === 'mixed' ? Math.floor(i / MIX.length) + i : i;
    if (kind === 'animals') return { kind, variant: ['penguin', 'cat', 'bear'][n % 3] };
    if (kind === 'aliens') return { kind, variant: 'alien', eyes: [1, 2, 3][n % 3] };
    if (kind === 'cats') return { kind, variant: 'cat' };
    if (kind === 'vampires') return { kind, variant: 'vampire' };
    return { kind, variant: kind };
  }
  const PALETTE = {
    skin: ['#cb987a', '#e5b38f', '#9d6d52', '#f0ceb6'], shirt: ['#5d94c2', '#b779ae', '#4c9589', '#b6a169', '#6876a8'],
    alien: ['#8ee06a', '#f08bd0', '#7cc8ff', '#ffd166', '#b69cff'], robot: ['#b8c2cf', '#7fb7c9', '#c9b27f', '#9aa7ff'],
    monster: ['#a46cff', '#2ec4b6', '#ff8c42', '#ef476f', '#06d6a0'], cat: ['#e39b4f', '#8d8d93', '#3a3a3f', '#f2efe9', '#9b6b43'],
    paleSkin: ['#ece6f2', '#e2dcea', '#f1e9e2'], cape: ['#1c1520', '#2a1220', '#161b2b'], bear: ['#8a5a3b', '#6b4630', '#a87a52']
  };

  function personHTML(seat, i) {
    const eyes = (n) => '<span class="eyes">' + '<i class="eye"></i>'.repeat(n) + '</span>';
    switch (seat.variant) {
      case 'alien': return `<div class="head"><i class="antenna l"></i><i class="antenna r"></i>${eyes(seat.eyes)}</div><div class="torso"></div>`;
      case 'robots': return '<div class="head"><i class="antenna"></i><span class="screen"><i class="eye"></i><i class="eye"></i></span></div><div class="torso"><i class="chest"></i></div>';
      case 'penguin': return `<div class="head">${eyes(2)}<i class="beak"></i></div><div class="torso"><i class="belly"></i></div>`;
      case 'cat': return `<div class="head"><i class="ear l"></i><i class="ear r"></i>${eyes(2)}</div><div class="torso"><i class="tail"></i></div>`;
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
      default: return { skin: pick(P.skin), shirt: pick(P.shirt) };
    }
  }

  /* Movement. 'lively': glances, head tilts, fidgets, whispers to a neighbour, nods and applause.
     'subtle': breathing, blinks and the odd glance. Devices set to reduce motion get 'still' (no idle movement).
     Gestures are classes on each listener, so the 3D stage reads and mirrors the same moves. */
  const reducedMotion = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  function motionLevel() {
    if (reducedMotion()) return 'still';
    const m = App.ui.prefs.get('audienceMotion');
    return m === 'subtle' ? 'subtle' : 'lively';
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
      const level = motionLevel();
      view.dataset.motion = level;
      // Runs while the panel is on screen, or while the theatre shows this audience in 3D
      if (level === 'still' || !view.children.length || (!view.getClientRects().length && !view.closest('.stage-view.open'))) return;
      const now = Date.now(), people = [...view.children];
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
      const val = String(prefs.get('audience')), n = parseInt(val, 10) || 0, view = $(ids.view);
      if (!view) return;
      const type = typeOf(), T = TYPES[type];
      view.innerHTML = ''; view.classList.toggle('off', n === 0);
      view.dataset.type = type;
      $(ids.caption).textContent = n === 0 ? 'Audience hidden'
        : val.endsWith('c') ? `Challenging audience: some of the ${T.noun} are already distracted.`
          : type === 'people' ? `A ${n > 10 ? 'large' : 'small'}, friendly audience is listening.` : `A ${n > 10 ? 'large' : 'small'} audience of ${T.noun} is listening.`;
      for (let i = 0; i < n; i++) {
        const seat = seatKind(type, i), c = colours(seat, i);
        const p = document.createElement('div');
        p.className = `person k-${seat.variant}` + (val.endsWith('c') && i % 4 === 1 ? ' distracted' : '');
        p.style.setProperty('--skin', c.skin);
        p.style.setProperty('--shirt', c.shirt);
        p.style.animationDelay = i * 0.21 + 's';
        p.innerHTML = personHTML(seat, i);
        view.append(p);
      }
    }
    function react(kind) {
      if (!prefs.get('liveReactions') || (parseInt(prefs.get('audience'), 10) || 0) === 0) return;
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
      if (!view || motionLevel() === 'still' || (parseInt(prefs.get('audience'), 10) || 0) === 0) return;
      [...view.children].forEach((p, i) => { if (!p.classList.contains('distracted') || i % 2) p.classList.add('applaud'); });
      clearTimeout(clapTimer);
      clapTimer = setTimeout(() => [...view.children].forEach((p) => p.classList.remove('applaud')), ms);
    }
    return { render, react, clear, applaud };
  }

  /** Every <select data-audience-pref="audience|audienceType"> stays in step with the saved setting. */
  function bindPickers() {
    const { prefs } = App.ui;
    document.querySelectorAll('select[data-audience-pref="audienceType"]').forEach((s) => { if (!s.options.length) s.innerHTML = typeOptions(); });
    const sync = () => document.querySelectorAll('[data-audience-pref]').forEach((s) => { s.value = String(prefs.get(s.dataset.audiencePref)); });
    document.addEventListener('change', (e) => {
      const s = e.target.closest && e.target.closest('[data-audience-pref]');
      if (s) prefs.set(s.dataset.audiencePref, s.value);
    });
    prefs.onChange((name) => { if (name === 'audience' || name === 'audienceType' || name === 'audienceMotion' || name === '*') sync(); });
    sync();
  }

  const typeOptions = () => Object.entries(TYPES).map(([k, t]) => `<option value="${k}">${t.label}</option>`).join('');

  App.audience = { create, TYPES, MIX, seatKind, colours, typeOf, bindPickers, typeOptions, motionLevel };
})();
