// The guide's text: public/help/<language>.txt, one plain file per language, read by the Help page of the app (js/app/28-help.js).
//   # id | Topic | icon          a topic
//   ## id | Title                an article in it
//   @go page/part                where "Take me there" goes      @find words     extra words the search should know
//   - point     1. step     **bold**     anything else is a paragraph
//   [[Settings > Advanced > Backup]]   names on the screen, in English in every file: they are looked up in the app's own translations, so the guide always
//                                      shows a button exactly as the app does. test/unit/help-guide.test.js fails when one of them is not in the app any more.
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.phqHelpText = api;
}(this, function () {
  'use strict';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fold = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');

  function parse(text) {
    const topics = []; let topic = null, art = null;
    String(text).split(/\r?\n/).forEach((line) => {
      line = line.trim();
      if (!line) return;
      const cut = (s) => s.split('|').map((x) => x.trim());
      if (line.startsWith('## ')) { const [id, title] = cut(line.slice(3)); art = { id, title, go: '', find: '', lines: [], topic: topic.id }; topic.articles.push(art); return; }
      if (line.startsWith('# ')) { const [id, title, icon] = cut(line.slice(2)); topic = { id, title, icon, articles: [] }; topics.push(topic); art = null; return; }
      if (line.startsWith('@go ')) { art.go = line.slice(4).trim(); return; }
      if (line.startsWith('@find ')) { art.find = line.slice(6).trim(); return; }
      art.lines.push(line);
    });
    return topics;
  }

  // The names on the screen in a line, each step of a path on its own.
  const names = (line) => [...line.matchAll(/\[\[(.+?)\]\]/g)].map((m) => m[1].split(' > '));
  const plain = (line, t) => line.replace(/\[\[(.+?)\]\]/g, (all, p) => p.split(' > ').map(t).join(' › ')).replace(/\*\*/g, '').replace(/^(-|\d+\.) /, '');
  const inline = (line, t) => esc(line).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/\[\[(.+?)\]\]/g, (all, p) => '<span class="help-ui">' + p.split(' &gt; ').map((x) => esc(t(x.replace(/&amp;/g, '&')))).join('<i aria-hidden="true">›</i>') + '</span>');

  function html(art, t) {
    let out = '', list = '';
    art.lines.forEach((line) => {
      const kind = line.startsWith('- ') ? 'ul' : /^\d+\. /.test(line) ? 'ol' : '';
      if (list && list !== kind) out += `</${list}>`;
      if (kind && list !== kind) out += `<${kind}>`;
      list = kind;
      const body = inline(line.replace(/^(-|\d+\.) /, ''), t);
      out += kind ? `<li>${body}</li>` : `<p>${body}</p>`;
    });
    return out + (list ? `</${list}>` : '');
  }

  // Every word has to be somewhere in the article; a title counts most, then the extra words, then the text.
  function search(topics, query, t) {
    const words = fold(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    if (!words.length) return [];
    const starts = (hay, w) => (' ' + hay.replace(/[^\p{L}\p{N}]+/gu, ' ')).includes(' ' + w);
    const hits = [];
    topics.forEach((tp) => tp.articles.forEach((a) => {
      const title = fold(a.title), find = fold(a.find + ' ' + tp.title), body = a.lines.map((l) => fold(plain(l, t)));
      let score = 0;
      for (const w of words) {
        const at = body.findIndex((l) => l.includes(w));
        const s = starts(title, w) ? 10 : title.includes(w) ? 6 : starts(find, w) ? 5 : at >= 0 ? (starts(body[at], w) ? 2 : 1) : 0;
        if (!s) return;
        score += s;
      }
      const line = a.lines.find((l) => words.some((w) => fold(plain(l, t)).includes(w))) || a.lines[0];
      hits.push({ art: a, topic: tp, score, line: plain(line, t) });
    }));
    return hits.sort((x, y) => y.score - x.score);
  }

  return { parse, html, search, names, plain, fold, esc };
}));
