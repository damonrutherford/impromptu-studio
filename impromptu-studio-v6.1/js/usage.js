/* AI usage tracking for this browser: requests per feature, tokens, audio minutes and an estimated cost.
   Pure functions take a Storage-like object so they can be tested in Node. Exact charges are only on the provider's dashboard. */
'use strict';
(function (root) {
  const App = (root.App = root.App || {});
  const KEY = 'impromptu-ai-usage-v1';
  const FEATURES = { transcribe: 'Transcription', coach: 'AI coaching', example: 'Example answers', topics: 'Topic generation', rewrite: 'Better versions' };

  const month = (d = new Date()) => d.toISOString().slice(0, 7);
  const empty = (m) => ({ month: m, calls: {}, inputTokens: 0, outputTokens: 0, audioSeconds: 0, ownKeyCalls: 0 });

  function read(storage, now = new Date()) {
    let data;
    try { data = JSON.parse(storage.getItem(KEY) || 'null'); } catch { data = null; }
    if (!data || typeof data !== 'object') data = { current: empty(month(now)), past: [] };
    if (data.current.month !== month(now)) { data.past = [data.current, ...(data.past || [])].slice(0, 12); data.current = empty(month(now)); }
    return data;
  }
  function write(storage, data) { try { storage.setItem(KEY, JSON.stringify(data)); return true; } catch { return false; } }

  /** Record one successful AI request. usage: {inputTokens, outputTokens} from the server; extra: {audioSeconds, ownKey}. */
  function record(storage, feature, usage = {}, extra = {}, now = new Date()) {
    const d = read(storage, now), c = d.current;
    c.calls[feature] = (c.calls[feature] || 0) + 1;
    c.inputTokens += Number(usage?.inputTokens) || 0;
    c.outputTokens += Number(usage?.outputTokens) || 0;
    c.audioSeconds += Number(extra.audioSeconds) || 0;
    if (extra.ownKey) c.ownKeyCalls += 1;
    write(storage, d);
    return c;
  }

  const totalCalls = (c) => Object.values(c.calls).reduce((a, b) => a + b, 0);

  /** Estimated cost in USD. prices: {textInputPerM, textOutputPerM, transcribePerMinute}. */
  function estimate(c, prices) {
    const text = (c.inputTokens / 1e6) * prices.textInputPerM + (c.outputTokens / 1e6) * prices.textOutputPerM;
    const audio = (c.audioSeconds / 60) * prices.transcribePerMinute;
    return Math.round((text + audio) * 10000) / 10000;
  }

  /** Has the user's own monthly request limit been reached? limit 0 = no limit. */
  function overLimit(storage, limit, now = new Date()) {
    return limit > 0 && totalCalls(read(storage, now).current) >= limit;
  }

  function reset(storage) { try { storage.removeItem(KEY); } catch { /* ignore */ } }

  App.usage = { KEY, FEATURES, read, record, totalCalls, estimate, overLimit, reset };
  if (typeof module !== 'undefined') module.exports = App.usage;
})(typeof window !== 'undefined' ? window : globalThis);
