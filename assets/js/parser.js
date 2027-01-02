/* P: turns the plain-text test format into question groups.
   The format is documented for authors in the builder ("Hướng dẫn") and in README.md.

   A part is optional intro text followed by groups. A group starts with a line "@type":
     @gap [flow]   text with [[answer / other answer]]            (notes, table, form, summary, flow chart)
     @bank         A. word … then === then text with [[A]]        (summary with a word list)
     @short        ? question => answer
     @mcq          ? stem, then A. / *B. choices                   (* marks the right one)
     @multi        same, several *                                 (choose TWO / THREE)
     @tfng @ynng   ? statement => TRUE
     @match        A. option … then ? item => A                    (drag and drop)
     @grid         A. option … then ? item => A                    (table of radio buttons, maps)
     @headings     i. heading … then ? A => iv                     (drop zones above passage paragraphs)
   Instructions stand between "@type" and a line "---". ">> 7. text" is the explanation of question 7;
   further lines that start with ">>" continue it. "@@ 7. words" quotes the place in the passage that proves the answer. */
(function (global) {
  'use strict';

  var TYPES = {
    gap: 'Completion', bank: 'Summary with a word list', short: 'Short answer', mcq: 'Multiple choice', multi: 'Multiple choice (several answers)',
    tfng: 'True / False / Not Given', ynng: 'Yes / No / Not Given', match: 'Matching', grid: 'Matching / Map labelling', headings: 'Matching headings'
  };
  var TF = { t: 'TRUE', 'true': 'TRUE', f: 'FALSE', 'false': 'FALSE', ng: 'NOT GIVEN', 'not given': 'NOT GIVEN', notgiven: 'NOT GIVEN' };
  var YN = { y: 'YES', yes: 'YES', n: 'NO', no: 'NO', ng: 'NOT GIVEN', 'not given': 'NOT GIVEN', notgiven: 'NOT GIVEN' };
  var esc = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); };

  function splitAnswers(s) {
    return s.split(/\s*\|\s*|\s+\/\s+/).map(function (x) { return x.trim(); }).filter(Boolean);
  }

  /* ---------- text markup → HTML. Everything is escaped first, so a test file can never inject markup. ---------- */
  function inline(s) {
    var imgs = [];
    s = s.replace(/!\[([^\]\n]*)\]\(([^)\s]+)\)(?:\{(\d{2,4})\})?/g, function (_, alt, src, w) {
      imgs.push('<img data-media="' + esc(src) + '" alt="' + esc(alt) + '"' + (w ? ' style="max-width:min(100%,' + w + 'px)"' : '') + '>');
      return '\u0003' + (imgs.length - 1) + '\u0004';
    });
    return esc(s)
      .replace(/\*\*([^\n]+?)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*\w])\*([^*\s](?:[^*\n]*[^*\s])?)\*(?![*\w])/g, '$1<em>$2</em>')
      .replace(/\u0003(\d+)\u0004/g, function (_, i) { return imgs[i]; });
  }

  function cells(line) {
    line = line.trim().replace(/^\|/, '').replace(/\|$/, '');
    return line.split('|').map(function (c) { return c.trim(); });
  }

  function markdown(src, opts) {
    opts = opts || {};
    var lines = String(src || '').replace(/\r/g, '').split('\n'), out = [], i = 0, m;
    while (i < lines.length) {
      var line = lines[i];
      if (!line.trim()) { i++; continue; }
      if ((m = line.match(/^(#{1,3})\s+(.*)$/))) { out.push('<h' + (m[1].length + 2) + '>' + inline(m[2]) + '</h' + (m[1].length + 2) + '>'); i++; continue; }
      if (/^\s*\|/.test(line)) {
        var rows = [], head = false;
        while (i < lines.length && /^\s*\|/.test(lines[i])) {
          if (/^[\s|:-]+$/.test(lines[i]) && lines[i].indexOf('-') >= 0) { if (rows.length === 1) head = true; }
          else rows.push(cells(lines[i]));
          i++;
        }
        var width = Math.max.apply(null, rows.map(function (r) { return r.length; }));
        out.push('<div class="table-wrap"><table>' + rows.map(function (r, ri) {
          var tag = head && ri === 0 ? 'th' : 'td', html = '';
          for (var c = 0; c < width; c++) html += '<' + tag + '>' + (r[c] || '').split(/\s*<br>\s*/).map(inline).join('<br>') + '</' + tag + '>';
          return '<tr>' + html + '</tr>';
        }).join('') + '</table></div>');
        continue;
      }
      if (/^\s*[-•]\s+/.test(line)) {
        var html = '<ul>', depth = 0;
        while (i < lines.length && (m = lines[i].match(/^(\s*)[-•]\s+(.*)$/))) {
          var d = m[1].replace(/\t/g, '  ').length >= 2 ? 1 : 0;
          if (d > depth) html += '<ul>'; if (d < depth) html += '</ul>';
          depth = d; html += '<li>' + inline(m[2]) + '</li>'; i++;
        }
        out.push(html + (depth ? '</ul>' : '') + '</ul>');
        continue;
      }
      var para = [];
      while (i < lines.length && lines[i].trim() && !/^(#{1,3}\s|\s*\||\s*[-•]\s)/.test(lines[i])) { para.push(lines[i].trim()); i++; }
      if (!para.length) { para.push(line.trim()); i++; }
      var label = opts.paragraphs && para[0].match(/^\[([A-Z])\]\s*(.*)$/);
      if (label) {
        para[0] = label[2];
        out.push('<div class="para" data-para="' + label[1] + '"><b class="para-label">' + label[1] + '</b><p>' + para.filter(Boolean).map(inline).join(' ') + '</p></div>');
      } else out.push('<p>' + para.map(inline).join(opts.paragraphs ? ' ' : '<br>') + '</p>');
    }
    return out.join('\n');
  }

  /* ---------- questions ---------- */
  function parseOptions(lines, roman) {
    var re = roman ? /^\s*(\*?)\s*([ivxIVX]+)[.)]\s+(.*)$/ : /^\s*(\*?)\s*([A-Z])[.)]\s+(.*)$/;
    var opts = [], rest = [], m, r;
    lines.forEach(function (l) {
      if ((m = l.match(re))) opts.push({ key: roman ? m[2].toLowerCase() : m[2], text: m[3].trim(), right: !!m[1] });
      else if (!roman && (r = l.match(/^\s*options:\s*([A-Z])\s*[-–]\s*([A-Z])\s*$/i))) {
        for (var c = r[1].toUpperCase().charCodeAt(0); c <= r[2].toUpperCase().charCodeAt(0); c++) opts.push({ key: String.fromCharCode(c), text: '', right: false });
      } else rest.push(l);
    });
    return { opts: opts, rest: rest };
  }

  function parsePart(src, start) {
    var n = start || 1, groups = [], intro = [], issues = [], explain = {}, where = {}, cur = null, lastEx = 0;
    String(src || '').replace(/\r/g, '').split('\n').forEach(function (line, idx) {
      var m = line.match(/^@([a-z]+)\b\s*(.*)$/i), e;
      if (m) {
        var type = m[1].toLowerCase();
        if (!TYPES[type]) { issues.push({ level: 'error', line: idx + 1, msg: 'Không có dạng câu hỏi "@' + m[1] + '".' }); cur = null; return; }
        cur = { type: type, args: m[2].trim().toLowerCase(), lines: [], line: idx + 1 };
        groups.push(cur);
      } else if ((e = line.match(/^>>\s*(\d+)[.:)]\s*(.*)$/))) { lastEx = +e[1]; explain[lastEx] = e[2].trim(); }
      else if ((e = line.match(/^>>\s*(.*)$/))) { if (lastEx && e[1].trim()) explain[lastEx] += '\n' + e[1].trim(); }
      else if ((e = line.match(/^@@\s*(\d+)[.:)]\s*(.+)$/))) (where[+e[1]] = where[+e[1]] || []).push(e[2].trim());
      else if (cur) cur.lines.push(line);
      else intro.push(line);
    });

    groups = groups.map(function (g) {
      var out = { type: g.type, args: g.args, line: g.line, from: n, questions: [] };
      var bad = function (msg, level) { issues.push({ level: level || 'error', line: g.line, msg: msg }); };
      var cut = g.lines.findIndex(function (l) { return /^\s*-{3,}\s*$/.test(l); });
      out.instr = markdown((cut < 0 ? [] : g.lines.slice(0, cut)).join('\n'));
      var body = cut < 0 ? g.lines : g.lines.slice(cut + 1);
      var add = function (q) { q.n = n++; q.type = g.type; out.questions.push(q); return q; };
      var p;

      var gaps = function (text, resolve) {
        /* Gaps are lifted out before table cells are split, so "|" inside [[ ]] is safe. */
        var html = markdown(text.replace(/\[\[([\s\S]*?)\]\]/g, function (_, a) {
          var q = add(resolve(a.trim()));
          return '\u0001' + q.n + '\u0002';
        }));
        return html.replace(/\u0001(\d+)\u0002/g, '<span class="gap" data-q="$1"></span>');
      };
      var items = function (lines, resolve) {
        var pre = [];
        lines.forEach(function (l) {
          var m = l.match(/^\s*\?\s*(.*?)\s*=>\s*(.*)$/);
          if (m) { var q = resolve(m[2].trim(), m[1]); q.html = inline(m[1]); q.label = m[1]; add(q); }
          else if (/^\s*\?/.test(l)) { bad('Thiếu "=> đáp án" ở dòng: ' + l.trim().slice(0, 60)); add({ answers: [], html: inline(l.replace(/^\s*\?\s*/, '')), label: '' }); }
          else pre.push(l);
        });
        out.pre = markdown(pre.join('\n'));
      };
      var pick = function (a, label) {
        var key = g.type === 'headings' ? a.toLowerCase() : a.toUpperCase();
        if (!out.options.some(function (o) { return o.key === key; })) bad('Đáp án "' + a + '"' + (label ? ' của mục "' + label.slice(0, 40) + '"' : '') + ' không có trong danh sách lựa chọn.');
        return { answers: [key] };
      };

      if (g.type === 'gap' || g.type === 'bank') out.flow = /\bflow\b/.test(g.args);
      if (g.type === 'gap') {
        out.html = gaps(body.join('\n'), function (a) { if (!a) bad('Có ô trống [[ ]] chưa điền đáp án.'); return { answers: splitAnswers(a) }; });
      } else if (g.type === 'bank') {
        var sep = body.findIndex(function (l) { return /^\s*={3,}\s*$/.test(l); });
        if (sep < 0) bad('@bank cần một dòng === ngăn giữa danh sách từ và đoạn văn.');
        p = parseOptions(body.slice(0, Math.max(0, sep)));
        out.options = p.opts;
        out.html = gaps(body.slice(sep + 1).join('\n'), function (a) { return pick(a); });
        var twice = {}; out.reuse = /\breuse\b/.test(g.args) || /more than once/i.test(out.instr);
        out.questions.forEach(function (q) { var k = q.answers[0]; if (twice[k]) out.reuse = true; twice[k] = 1; });
      } else if (g.type === 'short') {
        items(body, function (a) { if (!a) bad('Có câu chưa có đáp án.'); return { answers: splitAnswers(a) }; });
      } else if (g.type === 'tfng' || g.type === 'ynng') {
        var map = g.type === 'tfng' ? TF : YN;
        out.options = (g.type === 'tfng' ? ['TRUE', 'FALSE', 'NOT GIVEN'] : ['YES', 'NO', 'NOT GIVEN']).map(function (k) { return { key: k, text: '' }; });
        items(body, function (a, label) {
          var v = map[a.toLowerCase().replace(/\s+/g, ' ')];
          if (!v) bad('Đáp án "' + a + '" của câu "' + label.slice(0, 40) + '" phải là ' + out.options.map(function (o) { return o.key; }).join(' / ') + '.');
          return { answers: v ? [v] : [] };
        });
      } else if (g.type === 'match' || g.type === 'grid' || g.type === 'headings') {
        p = parseOptions(body, g.type === 'headings');
        out.options = p.opts;
        if (!p.opts.length) bad('Chưa có danh sách lựa chọn (' + (g.type === 'headings' ? 'i. ii. iii.' : 'A. B. C.') + ').');
        items(p.rest, pick);
        var used = {};
        out.reuse = /\breuse\b/.test(g.args) || /more than once/i.test(out.instr);
        out.questions.forEach(function (q) { var k = q.answers[0]; if (used[k]) out.reuse = true; used[k] = 1; });
      } else { /* mcq, multi */
        var blocks = [], b = null, pre = [];
        body.forEach(function (l) {
          var m = l.match(/^\s*\?\s*(.*)$/);
          if (m) { b = { stem: [m[1]], opts: [] }; blocks.push(b); return; }
          if (!b) { pre.push(l); return; }
          var o = parseOptions([l]);
          if (o.opts.length) b.opts.push(o.opts[0]);
          else if (l.trim()) { if (b.opts.length) b.opts[b.opts.length - 1].text += ' ' + l.trim(); else b.stem.push(l); }
        });
        out.pre = markdown(pre.join('\n'));
        if (!blocks.length) bad('Chưa có câu hỏi nào (mỗi câu bắt đầu bằng dấu ?).');
        out.items = blocks.map(function (b) {
          var keys = b.opts.filter(function (o) { return o.right; }).map(function (o) { return o.key; });
          var stem = b.stem.join(' ').trim();
          if (b.opts.length < 2) bad('Câu "' + stem.slice(0, 40) + '" cần ít nhất 2 lựa chọn.');
          if (!keys.length) bad('Câu "' + stem.slice(0, 40) + '" chưa đánh dấu * trước đáp án đúng.');
          if (g.type === 'mcq' && keys.length > 1) bad('Câu "' + stem.slice(0, 40) + '" có nhiều đáp án đúng: hãy dùng @multi.');
          var item = { n: n, html: inline(stem), options: b.opts.map(function (o) { return { key: o.key, html: inline(o.text) }; }), keys: keys };
          item.count = g.type === 'multi' ? Math.max(1, keys.length) : 1;
          for (var i = 0; i < item.count; i++) add({ answers: keys, multi: g.type === 'multi' ? { first: item.n, count: item.count } : null });
          return item;
        });
      }
      if (out.options) out.options.forEach(function (o) { o.html = inline(o.text); delete o.right; });
      if (!out.questions.length) bad('Nhóm @' + g.type + ' chưa có câu hỏi nào.');
      out.to = n - 1;
      return out;
    });
    groups.forEach(function (g) { g.questions.forEach(function (q) { if (explain[q.n]) { q.explain = explain[q.n].split('\n').filter(Boolean).map(function (x) { return '<p>' + inline(x) + '</p>'; }).join(''); delete explain[q.n]; } if (where[q.n]) { q.where = where[q.n]; delete where[q.n]; } }); });
    Object.keys(explain).forEach(function (k) { issues.push({ level: 'warn', msg: 'Có giải thích cho câu ' + k + ' nhưng phần này không có câu đó.' }); });
    Object.keys(where).forEach(function (k) { issues.push({ level: 'warn', msg: 'Có đoạn trích cho câu ' + k + ' nhưng phần này không có câu đó.' }); });
    return { intro: markdown(intro.join('\n')), groups: groups, from: start || 1, to: n - 1, count: n - (start || 1), issues: issues };
  }

  /* All parts of a listening or reading section, numbered in sequence. */
  function parseSection(section) {
    var n = 1;
    return ((section && section.parts) || []).map(function (p) {
      var r = parsePart(p.content, n); n = r.to + 1;
      if (p.passage != null) r.passage = markdown(p.passage, { paragraphs: true });
      var src = p.passage != null ? p.passage : p.transcript, folded = src ? global.EV.fold(String(src).replace(/^#+\s|^\[[A-Z]\]\s*/gm, '')) : null;
      if (folded) r.groups.forEach(function (g) { g.questions.forEach(function (q) { (q.where || []).forEach(function (w) {
        if (!global.EV.find(folded, w)) r.issues.push({ level: 'warn', line: g.line, msg: 'Đoạn trích của câu ' + q.n + ' không có trong ' + (p.passage != null ? 'bài đọc' : 'lời thoại') + ': "' + global.EV.plain(w).slice(0, 60) + '…"' });
      }); }); });
      if (p.passage != null) r.groups.forEach(function (g) {
        if (g.type !== 'headings') return;
        g.questions.forEach(function (q) {
          q.para = q.label.replace(/^(paragraph|section)\s+/i, '').trim();
          if (!new RegExp('^\\s*\\[' + q.para.replace(/[^A-Z]/g, '') + '\\]', 'm').test(p.passage) || !/^[A-Z]$/.test(q.para)) {
            q.para = null; /* a label such as "Key Point Two" is allowed: its slot is shown next to the question */
            if (/^(paragraph|section|part)\b/i.test(q.label) || /^[A-Z]$/.test(q.label.trim())) r.issues.push({ level: 'warn', line: g.line, msg: 'Bài đọc không có đoạn đánh dấu "[' + q.label + ']" cho câu ' + q.n + '.' });
          }
        });
      });
      return r;
    });
  }

  function questions(parsed) {
    var all = [];
    parsed.forEach(function (p, pi) { p.groups.forEach(function (g) { g.questions.forEach(function (q) { q.part = pi; all.push(q); }); }); });
    return all;
  }

  /* ---------- whole test as one text file ----------
     The site has no Writing section: WRITING and MODEL headings are known only so that their text is left out. */
  var HEAD = /^={3,}\s*(LISTENING|TRANSCRIPT|PASSAGE|QUESTIONS|WRITING|MODEL)\s*(\d+)\s*={3,}\s*$/i;
  function parseBundle(text) {
    var t = {}, buf = {}, key = 'HEAD';
    String(text || '').replace(/\r/g, '').split('\n').forEach(function (l) {
      var m = l.match(HEAD);
      if (m) { key = m[1].toUpperCase() + ' ' + (+m[2]); if (!buf[key]) buf[key] = []; return; }
      (buf[key] = buf[key] || []).push(l);
    });
    (buf.HEAD || []).forEach(function (l) {
      var m = l.match(/^\s*(title|kind|description)\s*:\s*(.*)$/i);
      if (m) t[m[1].toLowerCase() === 'description' ? 'desc' : m[1].toLowerCase()] = m[2].trim();
    });
    t.kind = /general/i.test(t.kind || '') ? 'general' : 'academic';
    var get = function (k, i) { return (buf[k + ' ' + i] || []).join('\n').trim(); };
    var max = function (names) {
      var r = 0; Object.keys(buf).forEach(function (k) { var p = k.split(' '); if (names.indexOf(p[0]) >= 0) r = Math.max(r, +p[1]); }); return Math.min(r, 12);
    };
    var i, c;
    if ((c = max(['LISTENING', 'TRANSCRIPT']))) { t.listening = { parts: [] }; for (i = 1; i <= c; i++) t.listening.parts.push({ content: get('LISTENING', i), transcript: get('TRANSCRIPT', i) }); }
    if ((c = max(['PASSAGE', 'QUESTIONS']))) { t.reading = { minutes: 60, parts: [] }; for (i = 1; i <= c; i++) t.reading.parts.push({ passage: get('PASSAGE', i), content: get('QUESTIONS', i) }); }
    return t;
  }

  function toBundle(t) {
    var out = ['title: ' + (t.title || ''), 'kind: ' + (t.kind || 'academic'), 'description: ' + (t.desc || ''), ''];
    var put = function (name, i, s) { if (s && s.trim()) out.push('=== ' + name + ' ' + (i + 1) + ' ===', s.trim(), ''); };
    ((t.listening || {}).parts || []).forEach(function (p, i) { put('LISTENING', i, p.content); put('TRANSCRIPT', i, p.transcript); });
    ((t.reading || {}).parts || []).forEach(function (p, i) { put('PASSAGE', i, p.passage); put('QUESTIONS', i, p.content); });
    return out.join('\n');
  }

  global.P = { TYPES: TYPES, markdown: markdown, inline: inline, parsePart: parsePart, parseSection: parseSection, questions: questions,
    parseBundle: parseBundle, toBundle: toBundle, splitAnswers: splitAnswers };
})(typeof window === 'undefined' ? globalThis : window);
