/* EV: finds the words in a passage or transcript that prove an answer, and marks them.
   A quote is written in the test as "@@ 7. words from the passage". **…** inside it are the decisive words;
   "…" joins two places. Quotes, dashes, capitals and spacing do not have to match exactly. */
(function (global) {
  'use strict';

  function plain(s) { return String(s || '').replace(/\*\*/g, ''); }
  function foldChar(c) {
    if (/[\u2018\u2019\u201a\u02bc`\u00b4]/.test(c)) return "'";
    if (/[\u201c\u201d\u201e\u00ab\u00bb]/.test(c)) return '"';
    if (/[\u2010-\u2015\u2212]/.test(c)) return '-';
    if (/\s/.test(c)) return ' ';
    if (/[\u200b-\u200d\u2060\ufeff\u00ad*_]/.test(c)) return '';
    return c.toLowerCase();
  }
  /* Folded text plus, for every folded character, its position in the original. */
  function fold(s) {
    var t = '', at = [];
    for (var i = 0; i < s.length; i++) {
      var c = foldChar(s[i]);
      if (!c || (c === ' ' && (!t || t[t.length - 1] === ' '))) continue;
      for (var k = 0; k < c.length; k++) at.push(i);
      t += c;
    }
    return { t: t, at: at };
  }
  function edges(s) { return s.replace(/^[\s.,;:!?"'()\[\]-]+|[\s.,;:!?"'()\[\]-]+$/g, ''); }

  /* → [[from, to], …] in the original text, or null when a piece of the quote is not there. */
  function find(folded, quote) {
    var out = [], from = 0, ok = plain(quote).split(/\s*(?:\u2026|\.{3,})\s*/).map(function (x) { return edges(fold(x).t); }).filter(Boolean).every(function (piece) {
      var i = folded.t.indexOf(piece, from); if (i < 0) i = folded.t.indexOf(piece);
      if (i < 0) return false;
      out.push([folded.at[i], folded.at[i + piece.length - 1] + 1]); from = i + piece.length; return true;
    });
    return ok && out.length ? out : null;
  }
  function strong(quote) { var out = []; (String(quote).match(/\*\*([^*]+)\*\*/g) || []).forEach(function (x) { out = out.concat(plain(x).split(/\s*(?:\u2026|\.{3,})\s*/).filter(Boolean)); }); return out; }

  /* No quote in the test: look for one in the explanation, or for the sentence that holds a gap answer. */
  function guess(folded, q, question) {
    var html = q.explain || '', text = html.replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'), m, re = /["\u201c\u2018']([^"\u201c\u201d\u2018\u2019]{18,}?)["\u201d\u2019']/g;
    while ((m = re.exec(text))) if (m[1].split(' ').length > 3 && find(folded, m[1])) return m[1];
    if (q.type !== 'gap' && q.type !== 'short') return null;
    var want = {}, best = null, top = 0; (fold(question || '').t.match(/[a-z]{4,}/g) || []).forEach(function (w) { want[w.slice(0, 6)] = 1; });
    q.answers.forEach(function (a) {
      var key = edges(fold(a.replace(/\([^)]*\)/g, ' ')).t), i = -1; if (!key) return;
      while ((i = folded.t.indexOf(key, i + 1)) >= 0) {
        if (/[a-z0-9]/.test(folded.t[i - 1] || ' ') || /[a-z0-9]/.test(folded.t[i + key.length] || ' ')) continue;
        var s = Math.max(folded.t.lastIndexOf('. ', i), folded.t.lastIndexOf('? ', i), folded.t.lastIndexOf('! ', i), folded.t.lastIndexOf('\n', i)) + 1, e = folded.t.slice(i + key.length).search(/[.?!\n]( |$)/); e = e < 0 ? folded.t.length : i + key.length + e + 1;
        var sent = folded.t.slice(s, e), score = 1 + (sent.match(/[a-z]{4,}/g) || []).filter(function (w) { return want[w.slice(0, 6)]; }).length;
        if (score > top) { top = score; best = sent.slice(0, i - s) + '**' + folded.t.slice(i, i + key.length) + '**' + sent.slice(i - s + key.length); }
      }
    });
    return best;
  }

  function collect(root) { /* text of an element, with a space between blocks */
    var w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: function (n) {
      return n.nodeType === 3 ? NodeFilter.FILTER_ACCEPT : (n.matches('.nohl, button, input, svg') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP);
    } }), s = '', nodes = [], n, block = null;
    while ((n = w.nextNode())) {
      var b = n.parentElement.closest('p, li, td, th, h1, h2, h3, h4, div');
      if (block && b !== block) s += '\n'; block = b;
      nodes.push({ node: n, start: s.length }); s += n.data;
    }
    return { text: s, nodes: nodes };
  }
  function clear(root) {
    root.querySelectorAll('mark.ev').forEach(function (m) { var p = m.parentNode; while (m.firstChild) p.insertBefore(m.firstChild, m); p.removeChild(m); });
    root.normalize();
  }
  function wrap(root, ranges, cls) {
    var marks = [];
    collect(root).nodes.forEach(function (t) {
      ranges.map(function (r) { return [Math.max(0, r[0] - t.start), Math.min(t.node.length, r[1] - t.start)]; }).filter(function (r) { return r[0] < r[1]; }).sort(function (a, b) { return b[0] - a[0]; }).forEach(function (r) {
        var node = t.node; if (r[1] < node.length) node.splitText(r[1]); if (r[0]) node = node.splitText(r[0]);
        if (!node.data.trim()) return;
        var m = document.createElement('mark'); m.className = cls; node.parentNode.insertBefore(m, node); m.appendChild(node); marks.push(m);
      });
    });
    return marks.sort(function (a, b) { return a.compareDocumentPosition(b) & 4 ? -1 : 1; }); /* in reading order */
  }

  /* What to mark for one question: {quotes, sure} or null. */
  function plan(root, q, question) {
    var f = fold(collect(root).text), list = (q.where || []).filter(function (x) { return find(f, x); });
    if (list.length) return { quotes: list, sure: true };
    var g = guess(f, q, question); return g ? { quotes: [g], sure: false } : null;
  }
  /* Marks the quotes and returns the first mark, so that the caller can scroll to it. */
  function show(root, quotes) {
    clear(root);
    var f = fold(collect(root).text), all = [], keys = [];
    quotes.forEach(function (x) {
      var r = find(f, x); if (!r) return; all = all.concat(r);
      strong(x).forEach(function (k) { r.some(function (z) { var sub = { t: '', at: [] }; f.at.forEach(function (a, i) { if (a >= z[0] && a < z[1]) { sub.t += f.t[i]; sub.at.push(a); } }); var hit = find(sub, k); if (hit) keys = keys.concat(hit); return !!hit; }); });
    });
    var first = wrap(root, all, 'ev')[0] || null; if (keys.length) wrap(root, keys, 'ev key');
    return first;
  }

  global.EV = { fold: fold, find: find, plan: plan, show: show, clear: clear, plain: plain };
})(typeof window === 'undefined' ? globalThis : window);
