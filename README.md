# Impromptu Studio 5.1

## What's new in 6.2

- **Accounts (optional).** A **Sign in** button lets people continue with **Google** or **Microsoft**, or create an account with an **email and password** (with email confirmation and password reset). Apple can be switched on later. Powered by Supabase; set it up with [SUPABASE-SETUP.md](SUPABASE-SETUP.md). Until it's configured, the app works exactly as before.
- **Progress follows you.** When signed in, practice history, streaks, your own questions, library changes and settings sync across devices, including practice done offline. Deletions stay deleted. Progress made as a guest is kept when you first sign in. Your personal AI key, VR board position and AI spending cap stay on each device.
- **Account panel:** sync status and Sync now, Download my data, Change password, Sign out (removes your progress from a shared device; it stays in your account) and Delete account.
- **Server (optional):** `REQUIRE_SIGN_IN_FOR_AI=true` limits the server's AI key to signed-in users; hourly limits follow the account.

## What's new in 6.1

- **New activity: 🎁 Mystery Pitch.** A random everyday item is revealed when you press Start, and you sell it. Tips light up in turn: catchy opener, fun descriptive words, an outrageously dramatic claim about what it does, the problem it solves, and a call to action. Set-up offers preparation (none/5/10 s) and pitch length (30 s/1 min/90 s). The AI library can add new items.
- **The same plinth everywhere:** ⌂ Home by the (larger) title; **New question · Start/Stop (one button) · ⚙ Settings** in the same place in every activity; preparation shown before speaking time; the clock and traffic lights are visible from the start; the question text is larger.
- **Entry points:** from Home → Play the plinth shows a description of the activity; from the set-up page it shows the first question. New question swaps it, and Start begins with it.
- **Home cards:** ▶ Play · ⚙ Settings · Progress. The top cog opens settings and closes them again (✕ Close too). The 👥 Audience button is bigger. Category and difficulty were removed from the corner.
- **Audiences:** new types Business people, University students, Elementary school students. New movement modes: Moshing, Rioting (cartoon, paper planes), Partying, Stadium wave. "Wide" is now **Large**, and **Surround** only appears on VR headsets.
- Fix: the controller grip for New question in a headset no longer errors.

## What's new in 6.0

- **Four audience sizes:**
  - **Small:** 6 listeners.
  - **Medium:** the 66-seat hall (5.9's "Large").
  - **Wide:** a hall about twice as wide and deeper, with ten curved rows of about 150 listeners stretching across the whole screen.
  - **Surround:** theatre in the round, with about 250 listeners in six rising rings all the way round you. In VR they're behind you when you turn round, with timing lights on both walls. On computers and phones (where you can't turn around) it shows the Wide hall.

  To keep headsets smooth, the nearest 66 listeners are fully modelled and the rest are simpler figures drawn in batches. They still turn, nod and get distracted.
- **A wider command plinth.** The board is wider, so the settings cells and the big buttons have more room and larger text. The camera finds the best framing for each crowd above it, keeping a natural field of view.
- **Easier options.** Tap a category on the board to open a pop-up of every option, with the current one ticked; tap one to choose it, or press Cancel or Esc. The small ‹ › arrows on each cell step through the options without opening it. In VR the pop-up appears on the board: point and pull the trigger.
- **Bigger ⚙ Settings and 👥 Audience buttons,** matching the plinth's big buttons.

## What's new in 5.9

- **Impromptu's AI topics are in its Library tab**, like the other activities, together with your topic decks. A new deck appears in the library straight away and is selected on the Play screen.
- **Nothing is folded away in "Set up your session".** A drill's extra options are always shown.
- **Each activity has its own audience.** Impromptu Studio, every drill and Roulette each remember their own audience type, movement and size; audience settings are no longer in the ⚙ cog ("Audience reacts to my pauses" stays there). The first time, every activity starts from your previous app-wide choice.
- **🎲 Random audience:** choose *Random* as the audience type and you get a new mix of type, movement and size every round. The caption says what you got.
- **Movement: Lively, Subtle or Distracted.** Distracted (formerly a size) starts with some listeners already distracted; win them over.
- **Large means a full house.** The theatre now has seven raked rows (66 seats), and Large fills every one; the camera frames the whole crowd. The 2D panel shows them in rows.
- **In VR:**
  - the board has **⚙ Settings**, which leaves VR and opens the activity's set-up page, and **↺ Reset position**;
  - **move the board** by pointing at it and holding **grip**; let go to drop it there. It stays where you put it next time. *Reset VR board position* is also under ⚙ → VR compatibility.

## What's new in 5.8

- **No more per-activity Settings tab.** Activities have **Play**, **Library** and **Progress**.
  - Impromptu Studio's question selection and your topic decks are in its **Set up your session** panel.
  - Each drill's less-used options (such as the gap between questions) are under **More options** in its set-up panel, with **Restore this drill's defaults**.
  - Old links to a Settings tab open the Play screen.
- **Global settings live under the ⚙ cog:** audience type, movement and size, live reactions, clock direction, auto-save and automatic AI coaching, along with appearance, sound, captions, AI, theatre and VR.
- **The logo is the way home.** Both Home buttons are gone; click **Impromptu Studio** at the top left to return to the activity picker.
- **Simpler timeline colours** everywhere (bar, clock, board lights, VR): **green** while you speak, **orange** for the final 15 seconds (or the last third of a short drill answer), **red** once time is up. The speaking-time "minimum" is still used to grade whether you finished early.
- **Landscape phones get a two-column board** across the bottom of the theatre. The left column holds the question, clock, lights and status; the right holds the settings and large buttons. Text and buttons are about twice the size, and the audience stays in view.
- **Streak and improvement on the home screen:**
  - your current streak (days in a row with any practice), best streak and the last 14 days;
  - **How you've improved:** Speaking confidence, AI score, drill points (average % change per drill), long pauses per minute and filler words per minute. Each compares your first attempts with your latest, once there are at least 6.

## What's new in 5.7

- **AI items for every drill library.** Each drill's Library tab has *Add … from a theme (AI)*: type a theme (for example "the sea") and choose how many. The AI writes the right kind of item for the list you are viewing: questions for Rapid Fire and Bridge It, topics for No-Hesitation, debate questions for Flip Side, story words for Three-Word Story and key messages for Bridge It. New items are marked **Mine**.
- **The same feedback in every drill, for every answer.** After a round, ⚙ Settings shows **Review your answers**. Pick any answer to see:
  - its recording, with a download link;
  - graded timing tiles, the same as Impromptu Studio;
  - its Speaking confidence;
  - what you said, with **Transcribe with AI**, **Get AI coaching**, **Show a better version** and **Show an AI example**.
  The AI is told which drill it was (for example a 20-second Rapid Fire answer, or arguing one side), so it judges the answer as that exercise.
- **Speaking confidence meter** (all activities, no AI needed): a 0–100 score from your measured delivery: quick start (30%), flow without long pauses (30%), steady pace (20%) and few filler words (20%). Pace and fillers need a transcript of at least 10 seconds. The score is shown on the board after each round and saved to Progress.
- **New audiences: Vampires and Cats.** Both also appear in the Mixed party.
- **Audiences move more.** A new **Movement** setting (in each audience panel and in App settings) offers **Lively** (glances, head tilts, fidgets, leaning in, whispering to a neighbour, nods and applause when you finish) or **Subtle** (breathing, blinks and the odd glance). Devices set to reduce motion get a still audience. The 3D theatre and VR copy the same moves.
- **⚙ Settings** now sits in the bottom-right corner of the theatre. On the full page, **👥 Audience** in the same corner takes you back.

## What's new in 5.6

- **Every Play screen opens in the theatre** on computers and phones. You're on stage in front of your audience straight away, with no separate page to set up first.
- **A new information board**, laid out like a club timing board:
  - **Top:** the activity name and question.
  - **Middle:** a large clock that turns green, amber or red, the status line, and the three timing lights.
  - **Settings row:** a cell for each of the activity's settings. Impromptu shows Category, Difficulty, Speaking time, Preparation and Audience; each drill shows its own set-up choices, Rounds and Audience. Tap a cell to step through its choices; cells lock while you speak.
  - **Bottom:** the action buttons (New question / Start / Finish, or Play / Stop / Next round in drills).
- **Board placement:** the board is drawn in 3D, tilted like a lectern top, and anchored to the bottom of the screen. The camera frames the audience in the space above it, so nobody sits behind it.
- **⚙ Settings** (on the board, or Esc) opens the full page: set-up, response structures, the library, progress and full results with coaching. **🎭 Back to the theatre** returns you.
- **Keyboard shortcuts:** Enter = main action, N = New question / second action.
- **The VR button is always shown.** On a headset it reads **🥽 Enter VR**. Elsewhere it shows a greyed **VR not supported**, with a tip explaining why.
- **In VR** the lectern shows the same board. Point at a setting or button and pull the trigger to press it; the trigger still does the main action when you are not pointing at the board, and grip does the second action.
- **Without 3D graphics**, the same board is shown flat at the bottom of the screen, with the 2D audience above it.

## What's new in 5.5

- **A theatre hall.** The 3D scene is rebuilt as a small theatre: a wooden stage with a gold edge, carpet, side walls and a curtain behind you. The audience sits in four raked rows of red theatre seats (32 seats), filling the front row first from the centre outwards. All audience types still work.
- **Timing lights on the back wall.** Green, amber and red lights sit above the audience, so they never hide anyone.
- **Lectern top only.** There is no podium stand any more, just the lectern top with all the data: the question, clock (coloured by the timing lights), status, the three lights and your actions.
  - **On computers and phones** it is anchored to the bottom of the screen. The 3D view uses only the space above it and frames every occupied seat, so you can always see the whole audience.
  - **In VR** it sits low and tilted towards you: glance down to read it, look up over it to see the audience.

## What's new in 5.4.1

- **Updates load cleanly.** Every script and stylesheet link now carries the app version (for example `js/app.js?v=5.4.1`), so after you upload a new version, browsers fetch a matching set of files instead of mixing old and new ones. When you release a new version, change the number in `js/config.js` and the `?v=` numbers in `index.html` (find and replace).
- The audience view no longer repeats the status word under the clock ("Speaking · Speaking").

## What's new in 5.4

- **The audience view now uses the VR room.** When a round starts on a computer or phone, the full-screen audience view shows the same 3D stage as the headset: the room, your chosen audience and the timing light with its THINK / SPEAK label. The camera is fixed on the audience, so there is nothing to steer. The question, clock, cues and buttons are shown as clear text over the room.
- Listeners still react to your pauses and flow, exactly as in VR.
- On phones held upright the view steps back and widens so the whole front row fits.
- Devices that cannot draw 3D graphics, or the app opened straight from a file, keep the 2D audience view.

## What's new in 5.3

- **Audience view opens when you press Play.** On computers and phones, starting a round (Impromptu Studio or any drill) switches to a full-screen view: your audience fills the screen, with the question, clock, timing light, live cues and the Finish / Done / Stop buttons. It closes by itself when the round ends, so your results appear as before. In drill sessions it stays open between rounds.
- **Show full page** (or Esc) returns to the normal page mid-round, for example to read a structure. The **👥 Audience view** button brings the view back.
- You can turn this off under **⚙ App settings → Audience view**.
- **3D is now for VR headsets only.** The desktop 3D preview, the 3D stage option in the audience panel and phone look-around have been removed. Enter VR on a headset works as before.

## What's new in 5.1

- **Audience types.** Choose who is watching: **People**, **Friendly aliens**, **Robots**, **Animals** (penguins, cats and bears), **Monsters** or **Mixed party**. They're meant to make practice lighter and less stressful.
  - Every character is an original design made for this app, drawn with simple shapes.
  - Each type has its own playful reactions, for example "A robot's screen flickers: BUFFERING… Keep going."
  - The same seat-by-seat line-up appears in the 2D panel, the 3D preview and VR.
  - Pick a type from the **Audience** menu next to any audience panel or in Impromptu Studio → Settings. The choice applies everywhere.
- **The VR prompt panel now sits on the lectern** as a tilted confidence monitor: glance down to read it, look up to see your audience. Before, it floated at eye level and hid the audience. The timing light stands beside it.
- The 3D stage still appears only in VR and the 3D preview; the normal Play screens are unchanged.


## What's new in 5.0: WebXR (VR) mode

- **🥽 Enter VR** appears on every Play screen (Impromptu Studio, all five drills and Roulette) when the browser supports immersive VR, for example Meta Quest Browser.
- **What you see in the headset:**
  - You stand on a stage behind a lectern, facing a 3D audience.
  - The audience matches your 2D audience setting and reacts live: listeners drift when you pause for a long time and nod when you keep going.
  - A **panel** in front of you shows the topic or prompt, the round, the clock, the timing label and your first-word cue.
  - A **timing light** beside it shows Ready, Think, Speak, Green, Amber and Red.
- **Controllers:**
  - **Trigger** does the main action: Start, Finish, Next round, Done speaking, Play again or Spin.
  - **Grip** does the second action: New question, Stop or End session.
  - The panel always shows what each button will do. Hand-tracking pinch works as the trigger.
- **Comfort:**
  - You don't move around (no locomotion), the horizon stays level and the room stays fixed.
  - Reduced-motion settings are respected.
  - **Settings → VR → "I practise seated"** lowers the view for seated practice.
- **Computers and phones:** every Play screen opens in the theatre, with the information board along the bottom (see 5.6).
- **How it works:** the practice and drill engines are unchanged. VR is a second presentation layer (`js/vr.js`) that mirrors the Play screen, so every feature, setting and score stays the same in 2D and VR.
- **Three.js r187** (MIT licence) is included in `js/three.module.js` and `js/three.core.js`. It loads only when you open VR or the 3D preview; on a headset it is fetched in the background as soon as VR is detected.

**To use it on a Quest:** VR needs a **secure (HTTPS) address**. Quest Browser cannot start VR from a plain home-network address like `http://192.168.x.x:8787`. Host the app on HTTPS (see "Going live"), or use a temporary HTTPS tunnel for testing, then open it in Quest Browser. On a computer you can also try it with Meta's *Immersive Web Emulator* browser extension.

**Tested here:** full immersive sessions on an **emulated Meta Quest 3** (Meta's IWER emulator). The tests covered entering VR, the trigger and grip actions in Impromptu Studio and Rapid Fire, the audience, the timing light and exiting. It has **not yet been tested on a physical headset**. Before launch, check frame rate (especially Quest 2), text readability, microphone permission prompts in VR, and comfort.


## What's new in 4.2

Every drill's **Play** screen (and Roulette's) now matches Impromptu Studio:

- **Set up your session:** the settings you change often, chosen for each drill, plus Rounds. Your choices are saved for next time. Rarely-changed options stay in the Settings tab.

  | Activity | Set up your session | Settings tab |
  |---|---|---|
  | Rapid Fire | questions per round, seconds per question, difficulty, rounds | gap between questions, default rounds |
  | No-Hesitation Minute | speaking time, buzz threshold, difficulty, rounds | filler buzzer, get-ready time, default rounds |
  | Three-Word Story | words per story, speaking time, thinking time, rounds | default rounds |
  | Bridge It | speaking time, thinking time, rounds | default rounds |
  | Flip Side | speaking time per side, thinking time, rounds | default rounds |
  | Roulette | mode, Impromptu round length and thinking time, rounds | default mode, default rounds, spin animation |

- **Virtual audience:** the same audience as Impromptu Studio (shared code). It reacts live to your pauses and flow, and has an audience size picker that stays in step with Impromptu's setting.
- **Response structures & examples:** structures that suit each drill, each with a note on when to use it, steps, a labelled example and a list of useful phrases.
  - **New structures:** Quick-start opener (Rapid Fire), Keep-going chain (No-Hesitation), Word-chain story (Three-Word Story), Answer → Bridge → Message (Bridge It), and Claim · Reason · Example, then switch (Flip Side).
  - During Roulette, the panel switches to the structures for whichever drill you're playing.
- **The same countdown details:**
  - The clock follows your count up or count down setting.
  - The bar goes from neutral to green at halfway, then amber, then red.
  - A label reads, for example, "Speaking · green 00:10 · amber 00:15 · red 00:20", and shows "Thinking time · 5s left" and "Next question in 2s" between stages.
  - A cue shows "First words after 1.2s — quick start!". The Impromptu round in Roulette uses its own green, amber and red times.


## What's new in 4.1

- **Impromptu round on the Roulette wheel:** you get one topic from the Impromptu Studio library (built-in questions, theme decks and your own, minus any you have hidden), a little thinking time, then you speak to green, amber and red signals.
  - **✓ Done speaking** ends the round early. Otherwise it stops at red.
  - Scored on how fast you start, how few long pauses you make, and whether you reached green.
  - Set its length (Quick 0:30–1:00 or Standard 1:00–2:00) and thinking time in **Roulette → Settings**.
  - Take it off the wheel in **Roulette → Library**.
  - Its rounds appear in both Roulette's and Impromptu Studio's Progress.


## What's new in 4.0

**Home page:** the app opens on a page of cards: Impromptu Studio, the five drills (Rapid Fire, No-Hesitation Minute, Three-Word Story, Bridge It, Flip Side) and Roulette. Each card shows your best score and when you last played. ⌂ Home and the brand name always bring you back. The browser's Back button works, and each screen has its own address (for example `#/rapidFire/library`).

**Every activity has the same four tabs:**
- **Play:** choose the number of **rounds** (1, 2, 3, 5 or 10) and start.
  - Drills move on automatically after a 5-second countdown (you can start the next round straight away or end the session). At the end you see your average, best round, and a round-by-round table.
  - In Impromptu Studio, a **Next round** button takes you to a fresh question. *Try again* redoes the current round, and a session summary appears after the last round.
- **Library:** browse every prompt the activity uses, **add your own**, and **hide** any you don't want. Hidden items are never chosen.
  - Bridge It has two collections: key messages and questions. Three-Word Story's library is its word list.
  - Impromptu questions you add go into a "My questions" category.
- **Progress:** stats and history for that activity only. Rounds are grouped by session, and you can delete a session or clear that activity's history.
- **Settings:** options you will rarely change, such as questions per round, seconds per question, gap, difficulty, buzzer threshold, words per story, speaking and thinking time, and the default number of rounds. Each drill has its own "restore defaults".

**Roulette:**
- **Roulette session:** pick a number of rounds; each round spins to a random drill (never the same one twice in a row), then you play one round of it. It ends with a mixed scorecard.
- **Spin once:** land on one drill, then play it with that drill's usual number of rounds.
- The Library tab chooses which drills are on the wheel. Settings holds the default mode, the default rounds, and an option to turn the spin animation off.
- Roulette rounds also count in each drill's own Progress, marked "via Roulette".

**App settings (⚙):** theme, sound, live captions, AI status, your own key, AI usage and VR check. The Impromptu-specific settings (audience, question selection, clock direction, auto-save, automatic AI coaching, topic decks) moved to **Impromptu Studio → Settings**.

Your existing history and settings carry over.


## What's new in 3.3

- **Six response structures** in the *Choose a structure* dropdown: PREP, Past · Present · Future, STAR, Problem · Solution · Benefit, Both sides · Verdict and Rule of three. Story is still there too.
- For each structure you get:
  - A note on when to use it.
  - Step-by-step hints.
  - An example answer labelled section by section (under *Reveal an example response*).
- AI-generated examples and better versions now follow the chosen structure, and AI examples label each section, for example "SITUATION:".
- Nothing else has changed. Updating works as described below.


## Updating from an earlier version

1. Stop the running server: press **Ctrl+C** in its window.
2. Unzip the new version (into a fresh folder is safest).
3. Start it again with `node server.js` and refresh the browser.

From 3.2 on, the server finds new files without a restart. If part of the app fails to load, a red banner explains what to do instead of showing a half-working page. If you try to start a second copy while one is already running, the server now says so.

## What's new in 3.2

- **Topics from a theme (AI):** on the Practice screen, type a theme (for example "job interviews"), choose a level, and press **Generate 8 topics**.
  - The topics become their own deck under *Topic category*, called "Theme: …", and also appear in the Question library.
  - Decks are saved in this browser. Delete them in **Settings → Your topic decks**.
  - The server cleans up what comes back: it removes duplicates and invalid entries, and asks the AI to keep topics suitable for a general adult audience.
- **Show a better version (AI):** after an attempt with a transcript, press **Show a better version**.
  - The AI rewrites your answer in your own voice and lists the 3–5 most important changes, each with a reason.
  - Your original and the new version are compared word by word: **green** words were added and ~~red~~ words were removed, with a figure for how much of your own wording was kept.
  - Tick *Show clean version* to read the rewrite on its own.
  - Text in [square brackets] marks a suggested example that you should replace with a real one of your own.
- **Use my own AI account:** in **Settings → AI features**, users can add their own OpenAI API key, so AI features run on, and are billed to, their own account.
  - The app checks the key with the provider before saving it.
  - The key is kept in the browser: for the current tab only by default, or on this device if *Remember on this device* is ticked.
  - The key is sent only to this app's own server with each AI request. The server never stores or logs it.
  - Personal keys don't count against the server's daily cap; the hourly rate limit still applies.
  - Set `ALLOW_USER_KEYS=false` to turn this off.
- **Your AI usage panel:** shows this month's AI requests by feature, text tokens, minutes of audio transcribed, and an **estimated** cost.
  - You can set a **monthly request limit**; once it's reached, AI buttons stop working until next month.
  - The panel keeps last month's totals and links to your provider's usage dashboard for actual charges.
  - The prices used for the estimate are in `js/config.js` (`prices`).


Practise impromptu speaking and train quick thinking: timed questions, measured delivery, drills, progress tracking and optional AI coaching.

> **Name:** "Impromptu Studio" is a **placeholder**. The previous name used "Table Topics", a registered trademark of Toastmasters International. Choose a name, have it checked for trademarks, and change it in `js/config.js` (one line) and the `<title>` in `index.html`.

## What's new in 3.0

**Practice flow**
- One flow: **Start → preparation → speaking → result**. The microphone records and measures automatically during speaking time (turn off with *Record and measure my speech*).
- **Measured delivery** (estimated from microphone loudness, so no AI or internet is needed): time to first word, pauses of 2 seconds or more, longest pause, and words per minute from the measured speaking span.
- **Try again** on the same question, with a side-by-side comparison of up to four attempts (best values highlighted).
- **Timing presets**: *Standard* (green at halfway, amber near the end, red at time) or *Speaking-club impromptu* (green 1:00, amber 1:30, red 2:00, 30-second grace before the session stops). The clock shows overtime as `+00:05`.
- **Live audience**: listeners drift during long pauses and nod when you keep going (can be turned off).
- Attempts are **saved automatically** (can be turned off). Each saved entry is updated if you add a transcript or AI coaching later.
- Filler counting separates **definite** fillers ("um", "uh") from **possible** ones ("like,", "you know,"). Ordinary uses such as "I like apples" or "what kind of day" are no longer counted.
- Live captions restart automatically when Chrome stops listening after a silence.

**Drills tab** (new): five short games built on one shared engine (`js/audience.js      shared virtual audience (Impromptu + drills)
js/vr.js            WebXR stage for headsets (ES module, loads Three.js on demand)
js/feedback.js      shared grading: timing tiles, Speaking confidence, AI coaching and rewrite layouts
js/stage.js         theatre view and the shared information-board model (3D board in vr.js, 2D fallback here)
js/three.*.js       Three.js r187 (MIT)
js/drills-data.js`):

| Drill | Trains | How it is scored |
|---|---|---|
| Rapid Fire | Speed of starting | 5 questions × 20 s, scored on time to first word |
| No-Hesitation Minute | Fluency under pressure | 60 s; buzzer every 2 s of silence (and on "um"/"uh" if live captions are on) |
| Three-Word Story | Creative linking | Checks the three words appear in the transcript |
| Bridge It | Staying on message | Covers how much of the assigned key message you used |
| Flip Side | Flexible thinking | Argue for, then against; speed of starting and pauses |

Points are game points for motivation, not a validated assessment. Best scores appear on the Drills and Progress tabs.

**AI coaching** (optional)
- The text-only "Delivery" score has been removed. The AI now receives the **measured** timing and comments on it as an estimate (`deliveryNotes`), alongside content, structure and clarity scores.
- *Automatically transcribe and coach after each attempt* is available in Settings (off by default because it sends audio).

**Questions**
- One source of truth: `data/topics.js`. The old duplicate inside `index.html` and the unused `topics.json` are gone.
- Every question's difficulty was **re-rated by hand** (76 Beginner, 111 Intermediate, 63 Advanced). The old labels followed a fixed rotation. Please review them.

**Server hardening** (`server.js`)
- The server chooses the AI models; the browser can no longer pick one.
- Only known fields reach the AI, each with a length limit. AI replies are checked and clamped before they are returned.
- Bad JSON now returns 400 instead of 500. Provider error details are logged on the server, not shown to users.
- Per-IP hourly limit and a daily AI-call cap.
- Strict security headers (Content Security Policy, no inline scripts) and an allow-list of static files.

**Code structure**: the logic in `timing`, `analysis`, `text`, `history` and `drills-data` doesn't touch the page, so it can be unit-tested and reused for a future VR client.

## Quick start

```bash
node server.js            # Node.js 20+; no npm install needed
```

Open `http://127.0.0.1:8787`. You can also open `index.html` directly from disk; practice and drills work, but browsers handle microphone permission more reliably on `localhost`.

### Enable AI features

```bash
export OPENAI_API_KEY='your-api-key'      # Windows PowerShell: $env:OPENAI_API_KEY = '...'
node server.js
```

| Variable | Default | Purpose |
|---|---|---|
| `OPENAI_TEXT_MODEL` | `gpt-4.1-mini` | Coaching and examples. **Check your provider's deprecation list before launch.** |
| `OPENAI_TRANSCRIBE_MODEL` | `gpt-4o-mini-transcribe` | Transcription |
| `OPENAI_BASE_URL` | `https://api.openai.com/v1` | Use for a compatible gateway or for tests |
| `AI_CALLS_PER_IP_PER_HOUR` | `40` | Rate limit |
| `AI_CALLS_PER_DAY` | `400` | Daily cap on the server's own key (cost ceiling) |
| `ALLOW_USER_KEYS` | `true` | Let users add their own API key in Settings |
| `PORT` / `HOST` | `8787` / `127.0.0.1` | Listening address |

## Tests

```bash
node --test test/*.test.js
```

- `test/core.test.js` covers timing, audio analysis, fillers, history migration and drill scoring.
- `test/server.test.js` runs the server against a fake AI provider. It checks the protections: model fixed on the server, field whitelist, output checks, 400/415 errors, hidden provider errors, rate limit, and blocked paths.

I also checked the app end to end in headless Chrome. A synthetic recording (2.5 s of silence, speech, a 3 s pause, more speech) was measured correctly as 2.5 s to first word, one long pause, and a 3.0 s longest pause.

## Files

```
index.html          page layout only (no inline scripts)
css/app.css         styles, light/dark themes
data/topics.js      the 250 questions
js/config.js        brand name, version, storage keys, audio settings
js/timing.js        signal thresholds, presets, clock text            (pure)
js/analysis.js      pause/first-word analysis + live tracker          (pure)
js/text.js          words, fillers, WPM, word checks                  (pure)
js/history.js       versioned history, progress stats per activity     (pure)
js/libraries.js     per-drill libraries: add your own, hide           (pure)
js/structures.js    response structures, steps and labelled examples  (pure)
js/usage.js         AI usage counts and cost estimate                 (pure)
js/custom-topics.js theme decks saved in the browser                  (pure)
js/drills-data.js   drills: settings, libraries, rounds, scoring, Roulette order (pure)
js/ui.js, audio.js, ai.js, practice.js, drills.js, app.js   browser layer
server.js           static server + AI bridge
test/               automated tests
```

Existing history and settings from v2 are migrated automatically the first time you open the app.

**Security note on personal keys:** keeping a key in the browser is convenient but less safe than storing it server-side; anyone with access to the browser profile could read it. For a hosted, paid product, store keys encrypted on the server against the user's account (or use your own key with per-user plan limits), and always serve over HTTPS.

## Going live (not yet built)

These need your accounts and decisions:
1. **Name and trademark clearance**, then a domain.
2. **Accounts** (e.g. Supabase, Clerk or Auth0) and a **database** to sync history across devices. `js/history.js` is the only place that touches storage, so swap it for API calls.
3. **Billing with a free trial**: Stripe Billing, or a merchant-of-record service such as Paddle or Lemon Squeezy to handle GST/VAT/sales tax worldwide. Replace the per-IP limits in `server.js` with per-user plan quotas.
4. **HTTPS hosting**, privacy policy and terms (NZ Privacy Act 2020, GDPR). Keep the current rule: audio is never stored on the server.
5. A test set of about 50 transcripts scored by experienced evaluators, to check coaching quality whenever prompts or models change.

## Limitations

- Timing measurements come from loudness, not speech recognition. Background noise, music or a very quiet microphone can distort them. Headsets work best.
- Live captions depend on the browser, may send audio to the browser maker's service, and often leave out filler sounds.
- AI coaching sees words and timing estimates only, not voice, face or posture.
- History is stored in this browser only until accounts are added.
- There is no VR scene yet. See `VR-ROADMAP.md`.
