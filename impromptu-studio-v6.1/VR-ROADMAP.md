# Impromptu Studio — VR expansion roadmap

> **Status (v5.0, Dec 2026):**
> - **Milestone B (desktop 3D prototype)** and **milestone C (WebXR vertical slice)** are built. `js/vr.js` renders a stage, lectern, reacting audience, prompt panel and timing light with Three.js r187. It supports immersive-vr with local-floor (falling back to local), trigger and grip actions, hand-tracking pinch and a seated mode.
> - It reuses the existing engines unchanged, as recommended below.
> - It has been verified on an emulated Quest 3 (IWER), not yet on hardware.
> - **Next:** HTTPS hosting; testing on a real Quest 2, 3 and Pro (frame timing, text legibility, microphone prompts in VR); spatial audio for audience sounds; optional 3D buttons operated by pointing; packaging as a Horizon Store web app (PWA).

> **Status (v3.0, Dec 2026):** Milestone A is partly done. Timing, audio analysis, transcript metrics, history (versioned schema) and drill scoring are now page-independent modules in `js/` with unit tests, ready to be reused by a WebXR client. Still to do: shared TypeScript types and moving session state out of `practice.js`.
>
> **Store and payment notes:** Meta's in-app purchases for WebXR PWAs do not currently support subscriptions. Plan to sell the subscription on the web and have the Quest app sign in ("window into an existing service"), and confirm eligibility with Meta first. Use a pairing code for sign-in rather than typing a password in the headset.
>
> **VR-only measurements to add:** head orientation across the audience (as a stand-in for eye contact; label it honestly), hand-gesture use from hand tracking, and audience reactions driven by the existing `LiveTracker` pause events.

## Architectural recommendation

Use a **shared practice engine** (topics, timers, progress state, evaluation schema and API calls) with **two presentation clients**: the existing 2D web interface, and an immersive WebXR stage built with Three.js. Keep all domain rules independent of canvas rendering, headset input and UI layout. This v2 release starts to separate enhanced interactions into `v2.js`; further modularisation is needed before production VR work.

## Design decisions and checklist

1. **Headset targets:** choose actual target hardware early (Meta Quest browser, supported PCVR, etc.) and test `navigator.xr.isSessionSupported('immersive-vr')`. No promise of universal browser/headset support.
2. **Engine and stack:** Three.js + WebXR (or React Three Fiber on top), reusable 3D assets; consider native Unity/OpenXR only if platform-specific capabilities outweigh the convenience of a web app.
3. **Rendering and frame rate:** stereo rendering, device-specific frame budgets, low-poly/instanced avatars, efficient draw calls, texture compression, measured in-headset performance; build desktop 3D fallback.
4. **3D learning environment:** stage, lectern, seated audience, adjustable size and distance; repeatable lighting and spatial audio, predictable visual hierarchy.
5. **Audience intelligence:** independent levels of supportive, neutral and challenging reactions; avoid arbitrary distracting movement; never mistake simulated audience cues for real evaluation.
6. **Interactivity:** gaze, controller and optional hand tracking; VR-accessible menus, large readable typography and spoken prompts; keep simple keyboard/mouse/touch controls on 2D client.
7. **Comfort/accessibility:** seated or standing practice, head-height calibration, no enforced locomotion, stable horizon, limited peripheral movement, subtitles, adjustable audio/haptics and reduced-motion mode.
8. **Speech pipeline:** headset mic permissions, speech capture during WebXR, reliable transcription and timestamps, user consent; prefer backend transcription for cross-browser consistency.
9. **Coaching model:** versioned assessment rubric, transparent confidence/limitations, separate audio prosody assessment from content assessment, optional second attempt and comparison. Avoid pretending transcript-only AI can infer anxiety or eye contact.
10. **Data/privacy:** user accounts only if necessary; consent, retention/deletion choices, encryption in transit and at rest, regional data requirements and clear disclosure of AI providers; headset recordings are especially sensitive.
11. **Back end:** secure gateway for API calls, rate limits, quotas and cost monitoring; no API key in headset/browser code; asynchronous upload queue/retry if a headset loses connection.
12. **Cross-device sync:** user identity and shared session record schema if desktop-to-headset continuity is desired. Current localStorage cannot sync by itself.
13. **Multiplayer/live audience:** distinct feature requiring rooms, real-time audio transport (e.g., WebRTC), consent, moderation and abuse prevention. Do not confuse generated avatars with real participants.
14. **Instrumentation:** opt-in progress metrics, crash/error reports and headset-specific performance statistics without intrusive voice recording.
15. **Testing:** headset + browser matrix, microphone and controller testing, accessibility testing, motion/comfort testing, load/cost testing and expert review of feedback quality.
16. **Commercial/IP:** rights to questions, response examples, avatar assets and sounds; licences for models, speech vendors and scene assets; pricing around ongoing inference and hosting costs.

## Milestones

- **A. Engine refactor:** extract `questions`, `session/timers`, `recording`, `assessment` and `history` modules; introduce unit tests, stable shared types and a versioned session format.
- **B. Desktop 3D prototype:** Three.js stage with controllable audience; render from existing practice engine. Build a single scene reusable in XR.
- **C. WebXR vertical slice:** headset enter/exit VR, stage, two audience behaviours, timer display, controller interaction and mic capture; test on real target devices.
- **D. VR coaching:** transcribe voice, surface feedback in an ergonomic headset view, implement audio-based delivery analysis only if validated and consented.
- **E. Production hardening:** accounts/sync if needed, privacy controls, optimised scenes, billing quotas, asset delivery, QA and headset compatibility.

## References

- MDN WebXR Device API: https://developer.mozilla.org/en-US/docs/Web/API/WebXR_Device_API
- MDN WebXR lifecycle: https://developer.mozilla.org/en-US/docs/Web/API/WebXR_Device_API/Lifecycle
- Three.js VRButton: https://threejs.org/docs/pages/VRButton.html
- MDN SpeechRecognition caveats: https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition
