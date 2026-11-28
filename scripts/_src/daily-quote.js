'use strict';
// Daily quote. English: ZenQuotes (a fresh one each day). German, French and Spanish households: a built-in collection of well-known quotes in that
// language, one for every day of the year (src/quotes/<lang>.json, 365 entries of [quote, author]) - the online service only has English.
// Moved out of server.js (part of the split, see TODO.md). Covered by test/api/data-feeds-offline.test.js and test/api/daily-quote-language.test.js.
const path = require('path');
const fs = require('fs');

const LIST_LANGS = ['de', 'fr', 'es'];
const lists = {};
function listFor(lang) {
  if (!LIST_LANGS.includes(lang)) return null;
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

module.exports = function registerDailyQuote({ app, localDateStr, fetchJsonWithUA, db }) {
  let dailyQuoteCache = { dateKey: null, lang: null, data: null };
  const householdLanguage = () => {
    try { return (db.prepare(`SELECT value FROM settings WHERE key = 'ui_language'`).get() || {}).value || 'en'; } catch { return 'en'; }
  };
  app.get('/api/daily-quote', async (req, res) => {
    const dateKey = localDateStr();
    const lang = householdLanguage();
    const own = builtInQuote(lang, dateKey);
    if (own) return res.json(own);
    if (dailyQuoteCache.dateKey === dateKey && dailyQuoteCache.lang === 'en' && dailyQuoteCache.data) {
      return res.json(dailyQuoteCache.data);
    }
    try {
      const raw = await fetchJsonWithUA('https://zenquotes.io/api/today');
      const item = Array.isArray(raw) ? raw[0] : null;
      if (!item || !item.q) throw new Error('Unexpected response shape');
      const payload = { quote: item.q, author: item.a || 'Unknown' };
      dailyQuoteCache = { dateKey, lang: 'en', data: payload };
      res.json(payload);
    } catch (e) {
      if (dailyQuoteCache.data) return res.json({ ...dailyQuoteCache.data, stale: true });
      console.warn('[daily-quote]', e && e.message);
      res.status(500).json({ error: 'Could not reach quote service' });
    }
  });
};
module.exports.builtInQuote = builtInQuote;
module.exports.dayOfYear = dayOfYear;
