'use strict';
// Daily quote. English: ZenQuotes (a fresh one each day), tried up to three times, then a built-in English list (src/quotes/en.json) so the widget is never blank
// when the service is slow or down (feedback #66, 2026-12-09). German, French and Spanish households: a built-in collection of well-known quotes in that
// language, one for every day of the year (src/quotes/<lang>.json, 365 entries of [quote, author]) - the online service only has English.
// Moved out of server.js (part of the split, see TODO.md). Covered by test/api/data-feeds-offline.test.js and test/api/daily-quote-language.test.js.
const path = require('path');
const fs = require('fs');

const LIST_LANGS = ['de', 'fr', 'es'];
const lists = {};
function listFor(lang, { fallback = false } = {}) {
  if (!LIST_LANGS.includes(lang) && !(fallback && lang === 'en')) return null;   // English has a list too, but only as the fallback (see fallbackQuote)
  if (lists[lang] === undefined) {
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(__dirname, 'quotes', lang + '.json'), 'utf8'));
      lists[lang] = Array.isArray(raw) && raw.length ? raw.filter((q) => Array.isArray(q) && q[0]) : null;
    } catch { lists[lang] = null; }
  }
  return lists[lang];
}
// 1-based day of the year for a YYYY-MM-DD date string (the same date the household sees, not UTC).
function dayOfYear(dateKey) {
  const [y, m, d] = String(dateKey).split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 86400000) + 1;
}
// The quote of the day for a language, or null when that language has no built-in list.
function builtInQuote(lang, dateKey) {
  const list = listFor(lang);
  if (!list) return null;
  const [q, a] = list[(dayOfYear(dateKey) - 1) % list.length];
  return { quote: q, author: a || '' };
}

// English fallback: the same one-per-day-of-the-year pick as the other languages, from src/quotes/en.json. Used only when ZenQuotes cannot be reached.
function fallbackQuote(dateKey) {
  const list = listFor('en', { fallback: true });
  if (!list) return null;
  const [q, a] = list[(dayOfYear(dateKey) - 1) % list.length];
  return { quote: q, author: a || '', fallback: true };
}

const ATTEMPTS = 3;               // tries at ZenQuotes before falling back
const BUDGET_MS = 20000;          // stop trying after this long, so the widget is never kept waiting
const RETRY_AFTER_FAIL_MS = 10 * 60 * 1000;   // after a failed round, serve the fallback this long before asking ZenQuotes again (also stays under its rate limit)

module.exports = function registerDailyQuote({ app, localDateStr, fetchJsonWithUA, db, retryDelayMs = 1500, now = Date.now }) {
  let dailyQuoteCache = { dateKey: null, lang: null, data: null };
  let lastFailAt = 0;
  let inFlight = null;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const householdLanguage = () => {
    try { return (db.prepare(`SELECT value FROM settings WHERE key = 'ui_language'`).get() || {}).value || 'en'; } catch { return 'en'; }
  };
  // One round of tries at ZenQuotes. Resolves to a payload or null; never throws.
  async function fetchOnline() {
    const started = now();
    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
      try {
        const raw = await fetchJsonWithUA('https://zenquotes.io/api/today');
        const item = Array.isArray(raw) ? raw[0] : null;
        if (!item || !item.q) throw new Error('Unexpected response shape');
        return { quote: item.q, author: item.a || 'Unknown' };
      } catch (e) {
        console.warn('[daily-quote] attempt ' + attempt + '/' + ATTEMPTS + ' failed:', e && e.message);
        if (attempt === ATTEMPTS || now() - started + retryDelayMs > BUDGET_MS) break;
        await sleep(retryDelayMs * attempt);
      }
    }
    return null;
  }
  app.get('/api/daily-quote', async (req, res) => {
    const dateKey = localDateStr();
    const lang = householdLanguage();
    const own = builtInQuote(lang, dateKey);
    if (own) return res.json(own);
    if (dailyQuoteCache.dateKey === dateKey && dailyQuoteCache.lang === 'en' && dailyQuoteCache.data) {
      return res.json(dailyQuoteCache.data);
    }
    const fallback = () => fallbackQuote(dateKey) || null;
    if (lastFailAt && now() - lastFailAt < RETRY_AFTER_FAIL_MS) {
      const f = fallback();
      if (f) return res.json(f);
    }
    if (!inFlight) inFlight = fetchOnline().finally(() => { inFlight = null; });
    const payload = await inFlight;
    if (payload) {
      lastFailAt = 0;
      dailyQuoteCache = { dateKey, lang: 'en', data: payload };
      return res.json(payload);
    }
    lastFailAt = now();
    const f = fallback();
    if (f) return res.json(f);
    res.status(500).json({ error: 'Could not reach quote service' });
  });
};
module.exports.builtInQuote = builtInQuote;
module.exports.fallbackQuote = fallbackQuote;
module.exports.dayOfYear = dayOfYear;
