/* App-wide configuration. Change the brand name here once a cleared name is chosen. */
'use strict';
(function (root) {
  const App = (root.App = root.App || {});
  App.config = {
    // Placeholder brand: "Table Topics" is a Toastmasters International trademark, so it is no longer used as the product name.
    brand: 'Impromptu Studio',
    tagline: 'Train quick thinking and confident spontaneous speaking',
    version: '6.2.0',
    storage: {
      history: 'impromptu-history-v2',
      prefs: 'impromptu-preferences-v3',
      legacyHistory: 'table-topics-studio-v1',
      legacyPrefs: 'tts-preferences-v21'
    },
    // Accounts and sync (Supabase). Leave both blank to run without accounts (the Sign in button is hidden).
    // The anon key is designed to be public: it is safe in this file. NEVER put the service_role key here.
    // providers: add 'apple' once Sign in with Apple is set up in Supabase.
    accounts: {
      supabaseUrl: 'https://dihhffkhjogbmfkooddl.supabase.co',
      supabaseAnonKey: 'sb_publishable_x938iObz7sRuX1P_Sn6bIQ_K5SEAaWg', // publishable key: public by design
      providers: [] // email sign-up for now; becomes ['google', 'azure'] once those are switched on in Supabase
    },
    // List prices in USD used ONLY for the usage panel's cost estimate. Update if your provider or model changes.
    prices: { textInputPerM: 0.40, textOutputPerM: 1.60, transcribePerMinute: 0.003 },
    usageDashboardUrl: 'https://platform.openai.com/usage',
    // Audio analysis settings (estimates; tune with real recordings).
    audio: { frameMs: 50, pauseMs: 2000, liveReactionPauseMs: 3000, minRms: 0.008 }
  };
  if (typeof module !== 'undefined') module.exports = App.config;
})(typeof window !== 'undefined' ? window : globalThis);
