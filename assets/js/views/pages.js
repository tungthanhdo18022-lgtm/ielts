/* Home, sets of tests, test page, results and history. */
(function (global) {
  'use strict';
  var h = U.h, NAMES = { listening: 'Listening', reading: 'Reading' }, SKILLS = ['listening', 'reading'];
  var KIND = { academic: 'Academic', general: 'General Training' };
  var band = function (b) { return b == null ? '\u2013' : Number(b).toFixed(1); };

  function frame(root, active) {
    U.clear(root);
    var link = function (href, label, key) { return h('a', { href: href, 'aria-current': active === key ? 'page' : null }, label); };
    root.appendChild(h('header.site-head', h('div.wrap', h('a.brand', { href: '#/' }, h('b', APP.siteName.split(' ')[0]), ' ' + APP.siteName.split(' ').slice(1).join(' ')),
      h('nav', { 'aria-label': 'Main' }, link('#/reading', 'Reading', 'reading'), link('#/listening', 'Listening', 'listening'), link('#/practice', 'Practice', 'practice'), link('#/history', 'My results', 'history'), link('#/admin', 'Quản lý đề', 'admin')))));
    var main = h('main.wrap.page', { id: 'main' }); root.appendChild(main);
    root.appendChild(h('footer.site-foot', h('div.wrap', 'An independent practice site. IELTS is a registered trademark of its owners, who have no connection with this site.')));
    return main;
  }
  function failed(main, msg, again) {
    U.clear(main).appendChild(h('div.empty', h('h1', 'Something went wrong'), h('p', msg), h('button.btn.primary', { type: 'button', onclick: again || function () { location.reload(); } }, 'Try again')));
  }

  /* ---------- sets of tests ----------
     "Reading Vol 10 - Test 1" belongs to the set "Reading Vol 10". Two or more tests with the same beginning make a set; any other test stands alone. */
  function split(title) {
    var m = String(title || '').trim().replace(/\s+/g, ' ').match(/^(.+?)[\s\-\u2013\u2014:,|]+((?:test|đề)\s*\d+(?!\d).*)$/i);
    return m ? { set: m[1], name: m[2].charAt(0).toUpperCase() + m[2].slice(1) } : null;
  }
  var natural = function (a, b) { return a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' }); };
  function group(tests) {
    var by = {}, out = [];
    tests.forEach(function (t) { var x = split(t.title), k = x ? x.set.toLowerCase() : 'id ' + t.id; (by[k] = by[k] || { title: x ? x.set : t.title, tests: [] }).tests.push(t); });
    Object.keys(by).forEach(function (k) {
      var g = by[k]; g.set = g.tests.length > 1; if (!g.set) g.title = g.tests[0].title;
      g.tests.sort(function (a, b) { return natural((split(a.title) || {}).name || a.title, (split(b.title) || {}).name || b.title); });
      g.has = SKILLS.filter(function (s) { return g.tests.some(function (t) { return t[s]; }); }); out.push(g);
    });
    return out.sort(function (a, b) { return natural(a.title, b.title); });
  }
  /* The covers are drawn: lines of a passage with the answer marked, or the wave of a recording. */
  var LINES = [82, 88, 76, 86, 54, 88, 80, 66], WAVE = [18, 34, 58, 30, 72, 96, 64, 40, 84, 52, 26, 60, 88, 46, 70, 36, 20, 48, 28, 14];
  function cover(g) {
    var kind = g.has.length > 1 ? 'full' : g.has[0], word = kind === 'full' ? 'Full test' : NAMES[kind], big = g.title.replace(new RegExp('^' + word + '\\s+', 'i'), '') || g.title;
    var art = kind === 'reading' ? LINES.map(function (w, i) { return '<rect x="0" y="' + i * 13 + '" width="' + w * 1.6 + '" height="5"/>' + (i === 2 ? '<rect class="hot" x="28" y="' + (i * 13 - 3) + '" width="78" height="11"/>' : ''); }).join('')
      : WAVE.map(function (v, i) { return '<rect' + (i === 5 || i === 6 ? ' class="hot"' : '') + ' x="' + i * 8 + '" y="' + (50 - v / 2) + '" width="4" height="' + v + '" rx="2"/>'; }).join('');
    return h('div.cover-art', { class: kind, 'aria-hidden': 'true' }, h('span', word), h('b', { class: big.length > 12 ? 'long' : '' }, big), h('div.art', { html: '<svg viewBox="0 0 160 100">' + art + '</svg>' }));
  }
  var plural = function (n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); };
  var count = function (g) { return g.tests.reduce(function (a, t) { return a + (t.listening || 0) + (t.reading || 0); }, 0); };
  var tag = function (t) { return t.local && !t.waiting && (!t.published || t.changed) ? h('span.tag', t.changed ? 'Draft on this device' : 'Only on this device') : null; };
  function progress(g, done) {
    var n = g.tests.filter(function (t) { return done[t.id]; }).length;
    return h('div.progress', h('span.track', { 'aria-hidden': 'true' }, h('i', { style: { width: n / g.tests.length * 100 + '%' } })), h('span', n + ' of ' + g.tests.length + ' done'));
  }
  function card(g, done) {
    var t = g.tests[0];
    return h('a.card', { class: g.set ? 'set' : 'test', href: g.set ? '#/set/' + encodeURIComponent(g.title) : '#/test/' + encodeURIComponent(t.id) }, cover(g), h('h3', g.title, g.set ? null : tag(t)),
      h('p', g.set ? plural(g.tests.length, 'test') + ', ' + plural(count(g), 'question') : t.desc || (KIND[t.kind] || 'Academic') + ', ' + plural(count(g), 'question')),
      g.set ? progress(g, done) : done[t.id] ? h('p.good', 'Done') : null, h('span.more', g.set ? 'View tests' : 'Open test', U.icon('right')));
  }
  /* Tests, the best bands by test, and unfinished attempts. */
  function load() {
    return Promise.all([Store.list(), Store.attempts().catch(function () { return []; }), Store.persistent()]).then(function (r) {
      var done = {};
      r[1].forEach(function (a) { if (a.status !== 'done') return; var best = done[a.testId] = done[a.testId] || {}; SKILLS.forEach(function (s) { var x = a.score && a.score[s]; if (x && (x.band != null || x.total)) best[s] = Math.max(best[s] || 0, x.band != null ? x.band : x.right); }); });
      var all = r[0].filter(function (t) { return t.listening || t.reading; });
      return { sets: group(all.filter(function (t) { return !t.practice; })), practice: all.filter(function (t) { return t.practice; }).sort(function (a, b) { return a.practice - b.practice; }), done: done, open: r[1].filter(function (a) { return a.status === 'open'; }), offline: r[0].offline, stored: r[2] };
    });
  }
  function nothing(d, what) {
    return h('div.empty', h('h2', d.offline ? 'The test list could not be loaded' : 'There are no ' + what + ' yet'), h('p', d.offline ? 'Check your connection and reload the page.' : 'Create the first one, or import a test file.'), d.offline ? null : h('a.btn.primary', { href: '#/admin' }, 'Tạo đề'));
  }
  function resume(body, d) {
    if (!d.stored) body.appendChild(h('p.banner', 'Your browser is not storing data (private window?). Your answers will be lost when you close this tab.'));
    d.open.slice(0, 3).forEach(function (a) {
      var row = h('div.resume', h('div', h('b', a.title), h('span', ' Started ' + U.date(a.startedAt) + (a.mode === 'practice' ? ', practice mode' : ''))),
        h('div.actions', h('button.btn', { type: 'button', onclick: function () {
          U.dialog({ title: 'Delete this unfinished test?', body: h('p', 'Your answers to ' + a.title + ' will be lost.'), buttons: [{ label: 'Cancel', value: false }, { label: 'Delete', value: true, danger: true }] }).then(function (v) { if (v) Store.deleteAttempt(a.id).then(function () { row.remove(); }); });
        } }, 'Delete'), h('a.btn.primary', { href: '#/exam/' + a.id }, 'Continue')));
      body.appendChild(row);
    });
  }

  /* ---------- home, and the pages of one skill ---------- */
  function home(root, skill) {
    var main = frame(root, skill || 'home'), gone = false;
    main.appendChild(skill ? h('div.lead', h('h1', NAMES[skill])) : h('div.lead', h('h1', 'Practise IELTS on computer'), h('p', 'Take Listening and Reading on the same kind of screen as in the test centre. Your answers are marked as soon as you finish.')));
    var body = h('div', h('p.muted', 'Loading tests\u2026')); main.appendChild(body);
    load().then(function (d) {
      if (gone) return; U.clear(body); if (!skill) resume(body, d);
      var cards = function (l) { return h('div.cards', l.map(function (g) { return card(g, d.done); })); };
      if (skill) { var l = d.sets.filter(function (g) { return g.has.indexOf(skill) >= 0; }); body.appendChild(l.length ? cards(l) : nothing(d, NAMES[skill] + ' tests')); return; }
      if (!d.sets.length && !d.practice.length) { body.appendChild(nothing(d, 'tests')); return; }
      var only = function (s) { return d.sets.filter(function (g) { return g.has.length === 1 && g.has[0] === s; }); };
      [['Full tests', d.sets.filter(function (g) { return g.has.length > 1; })], ['Reading', only('reading')], ['Listening', only('listening')]].forEach(function (x) { if (x[1].length) body.appendChild(h('section.shelf', h('h2', x[0]), cards(x[1]))); });
      if (d.practice.length) body.appendChild(h('section.shelf', h('h2', 'Practice'), h('div.cards', practiceCard(d))));
    }).catch(function (e) { console.error(e); if (!gone) failed(body, 'The test list could not be loaded.'); });
    return function () { gone = true; };
  }

  /* ---------- practice: single passages of about 20 minutes ---------- */
  function practiceCard(d) {
    var n = d.practice.length;
    return h('a.card.practice-card', { href: '#/practice' }, h('div.cover-art.practice', { 'aria-hidden': 'true' }, h('span', 'Reading'), h('b.long', 'Practice'), h('div.art', { html: '<svg viewBox="0 0 160 100">' + LINES.map(function (w, i) { return '<rect x="0" y="' + i * 13 + '" width="' + w * 1.6 + '" height="5"/>' + (i === 4 ? '<rect class="hot" x="10" y="' + (i * 13 - 3) + '" width="62" height="11"/>' : ''); }).join('') + '</svg>' })),
      h('h3', 'Single passages'), h('p', plural(n, 'passage') + ', about 20 minutes each'), progress({ tests: d.practice }, d.done), h('span.more', 'View passages', U.icon('right')));
  }
  function practice(root) {
    var main = frame(root, 'practice'), gone = false, want = Store.get('ielts.practice') || {}, plain = function (s) { return String(s).toLowerCase().replace(/[\u2018\u2019]/g, "'"); };
    main.appendChild(h('div.lead', h('h1', 'Practice'), h('p', 'One reading passage at a time, with about 13 questions and 20 minutes.')));
    var body = h('div', h('p.muted', 'Loading passages\u2026')); main.appendChild(body);
    load().then(function (d) {
      if (gone) return; U.clear(body); if (!d.practice.length) { body.appendChild(nothing(d, 'passages')); return; }
      var types = Object.keys(P.TYPES).filter(function (k) { return d.practice.some(function (t) { return t.types.indexOf(k) >= 0; }); }), list = h('div.tests'), info = h('p.muted', { role: 'status' });
      var find = h('input', { type: 'search', placeholder: 'Title or number', value: want.q || '', oninput: draw });
      var type = h('select', { onchange: draw }, h('option', { value: '' }, 'All question types'), types.map(function (k) { return h('option', { value: k }, P.TYPES[k]); })); type.value = types.indexOf(want.type) >= 0 ? want.type : '';
      var state = h('select', { onchange: draw }, [['', 'All passages'], ['new', 'Not done yet'], ['done', 'Done']].map(function (x) { return h('option', { value: x[0] }, x[1]); })); state.value = want.state || '';
      function draw() {
        var q = plain(find.value.trim()); Store.set('ielts.practice', { q: find.value, type: type.value, state: state.value });
        var l = d.practice.filter(function (t) { return (!q || (/^\d+$/.test(q) ? String(t.practice) === String(+q) : plain(t.title).indexOf(q) >= 0)) && (!type.value || t.types.indexOf(type.value) >= 0) && (!state.value || !!d.done[t.id] === (state.value === 'done')); });
        info.textContent = l.length === d.practice.length ? plural(l.length, 'passage') : l.length + ' of ' + plural(d.practice.length, 'passage'); U.clear(list);
        l.forEach(function (t) {
          var best = d.done[t.id], open = d.open.filter(function (a) { return a.testId === t.id; })[0];
          list.appendChild(h('a.row.prow', { href: open ? '#/exam/' + open.id : '#/test/' + encodeURIComponent(t.id) }, h('span.prow-no', t.practice), h('b.row-name', t.title, tag(t)), h('span.row-info', t.types.map(function (k) { return P.TYPES[k]; }).join(', ')),
            h('span.row-band', best ? h('b', best.reading + ' of ' + t.reading) : null), h('span.row-go', open ? 'Continue' : best ? 'Do it again' : 'Start', U.icon('right'))));
        });
        if (!l.length) list.appendChild(h('div.empty', h('p', 'No passage matches your search.'), h('button.btn', { type: 'button', onclick: function () { find.value = type.value = state.value = ''; draw(); } }, 'Show all passages')));
      }
      body.appendChild(progress({ tests: d.practice }, d.done));
      body.appendChild(h('div.finder', h('label.field', h('span', 'Search'), find), h('label.field', h('span', 'Question type'), type), h('label.field', h('span', 'Progress'), state)));
      body.appendChild(info); body.appendChild(list); draw();
    }).catch(function (e) { console.error(e); if (!gone) failed(body, 'The passages could not be loaded.'); });
    return function () { gone = true; };
  }

  /* ---------- one set ---------- */
  function setPage(root, title) {
    var main = frame(root), gone = false; main.appendChild(h('p.muted', 'Loading tests\u2026'));
    load().then(function (d) {
      if (gone) return; U.clear(main);
      var g = d.sets.filter(function (x) { return x.set && x.title.toLowerCase() === String(title).toLowerCase(); })[0];
      if (!g) { main.appendChild(h('div.empty', h('h1', 'Tests not found'), h('p', d.offline ? 'Check your connection and reload the page.' : 'They may have been removed or renamed.'), h('a.btn.primary', { href: '#/' }, 'All tests'))); return; }
      var one = g.has.length === 1 ? g.has[0] : null; if (one) root.querySelector('.site-head nav a[href="#/' + one + '"]').setAttribute('aria-current', 'page');
      main.appendChild(h('a.back', { href: one ? '#/' + one : '#/' }, one ? NAMES[one] : 'All tests'));
      main.appendChild(h('div.setpage', h('div.setside', cover(g), progress(g, d.done)), h('div', h('h1', g.title), h('p.muted', plural(g.tests.length, 'test') + ', ' + plural(count(g), 'question')),
        h('div.tests', g.tests.map(function (t) {
          var best = d.done[t.id], open = d.open.filter(function (a) { return a.testId === t.id; })[0], has = SKILLS.filter(function (s) { return t[s]; }), label = function (s) { return one ? '' : NAMES[s] + ' '; };
          return h('a.row', { href: open ? '#/exam/' + open.id : '#/test/' + encodeURIComponent(t.id) }, h('b.row-name', (split(t.title) || { name: t.title }).name, tag(t)),
            h('span.row-info', has.map(function (s) { return label(s) + plural(t[s], 'question'); }).join(', ')),
            h('span.row-band', best ? has.filter(function (s) { return best[s] != null; }).map(function (s) { return h('b', label(s) + 'Band ' + band(best[s])); }) : null),
            h('span.row-go', open ? 'Continue' : best ? 'Do it again' : 'Start', U.icon('right')));
        })))));
    }).catch(function (e) { console.error(e); if (!gone) failed(main, 'The test list could not be loaded.'); });
    return function () { gone = true; };
  }

  /* ---------- one test ---------- */
  function testPage(root, id) {
    var main = frame(root, 'home'), gone = false; main.appendChild(h('p.muted', 'Loading\u2026'));
    Promise.all([Store.getTest(id), load().catch(function () { return { sets: [] }; })]).then(function (r) {
      if (gone) return; var t = r[0], from = r[1].sets.filter(function (g) { return g.set && g.tests.some(function (x) { return x.id === id; }); })[0];
      if (!t) { U.clear(main).appendChild(h('div.empty', h('h1', 'Test not found'), h('p', 'It may have been removed, or it was created on another device.'), h('a.btn.primary', { href: '#/' }, 'All tests'))); return; }
      var s = Store.summary(t), has = SKILLS.filter(function (k) { return s[k]; }), on = {}, mode = 'exam';
      has.forEach(function (k) { on[k] = true; });
      var audio = ExamView.audioFiles(t).length;
      var go = h('button.btn.primary.big', { type: 'button', onclick: function () {
        var skills = has.filter(function (k) { return on[k]; });
        if (!skills.length) { U.toast('Choose at least one section.'); return; }
        go.disabled = true; Store.set('ielts.name', name.value.trim() || null);
        Store.createAttempt(t, skills, mode).then(function (a) { location.hash = '#/exam/' + a.id; }).catch(function (e) { console.error(e); go.disabled = false; U.toast('The test could not be started because the browser storage is full or blocked.', 'bad'); });
      } }, 'Start');
      var name = h('input', { type: 'text', maxlength: 40, autocomplete: 'name', value: Store.get('ielts.name') || '' });
      var card = function (v, title, text) {
        var i = h('input', { type: 'radio', name: 'mode', value: v, onchange: function () { mode = v; } }); i.checked = v === mode;
        return h('label.modecard', i, h('div', h('b', title), h('p', text)));
      };
      var time = { listening: 'About 30 minutes', reading: (t.reading && t.reading.minutes || 60) + ' minutes' };
      U.clear(main); if (t.practice) { var nav = root.querySelector('.site-head nav a[href="#/practice"]'); if (nav) nav.setAttribute('aria-current', 'page'); }
      main.appendChild(t.practice ? h('a.back', { href: '#/practice' }, 'Practice') : from ? h('a.back', { href: '#/set/' + encodeURIComponent(from.title) }, from.title) : h('a.back', { href: '#/' }, 'All tests'));
      main.appendChild(h('div.testpage', h('div', h('h1', t.title || 'Untitled test'), h('p.muted', KIND[t.kind] || 'Academic', t.desc ? '. ' + t.desc : ''),
        h('fieldset', h('legend', 'Sections'), has.map(function (k) {
          var i = h('input', { type: 'checkbox', onchange: function () { on[k] = i.checked; } }); i.checked = true;
          return h('label.sectionrow', i, h('b', NAMES[k]), h('span', s[k] + ' questions'), h('span', time[k]), k === 'listening' && !audio ? h('span.tag', 'No recording') : h('span'));
        })),
        h('fieldset', h('legend', 'Mode'), h('div.modes', card('exam', 'Exam conditions', 'Real time limits. The recording plays once and cannot be paused.'), card('practice', 'Practice', 'No time limit. You can pause, replay and slow down the recording.'))),
        h('label.field', h('span', 'Your name (shown at the top of the screen)'), name), go)));
    }).catch(function (e) { console.error(e); if (!gone) failed(main, 'This test could not be loaded. Check your connection.'); });
    return function () { gone = true; };
  }

  /* ---------- results ---------- */
  function result(root, id) {
    var main = frame(root, 'history'), gone = false; main.appendChild(h('p.muted', 'Loading\u2026'));
    Store.getAttempt(id).then(function (a) {
      if (gone) return;
      if (!a) { U.clear(main).appendChild(h('div.empty', h('h1', 'Result not found'), h('p', 'Results are kept only in the browser that was used for the test.'), h('a.btn.primary', { href: '#/' }, 'All tests'))); return; }
      if (a.status !== 'done') { location.replace('#/exam/' + id); return; }
      var t = a.test, summary = h('div.bands');
      if (a.skills.length > 1) summary.appendChild(h('div.band.main', h('span', 'Average band'), h('b', band(G.overall(a.skills.map(function (s) { return a.score[s].band; })))), h('small', 'Listening and Reading')));
      a.skills.forEach(function (s) { summary.appendChild(h('div.band', h('span', NAMES[s]), h('b', a.score[s].band == null ? a.score[s].right + ' / ' + a.score[s].total : band(a.score[s].band)), h('small', a.score[s].right + ' of ' + a.score[s].total + ' correct'))); });
      U.clear(main);
      main.appendChild(h('a.back', { href: '#/history' }, 'My results'));
      main.appendChild(h('div.result-head', h('div', h('h1', a.title), h('p.muted', U.date(a.finishedAt) + (a.mode === 'practice' ? ', practice mode' : ', exam conditions'))), h('a.btn', { href: '#/test/' + encodeURIComponent(a.testId) }, 'Take it again')));
      main.appendChild(summary);
      if (a.skills.some(function (s) { return a.score[s].band != null && a.score[s].total !== 40; })) main.appendChild(h('p.muted.small', 'This test does not have 40 questions in every section, so its band scores are only estimates.'));
      a.skills.forEach(function (s) { main.appendChild(marked(a, t, s)); });
    }).catch(function (e) { console.error(e); if (!gone) failed(main, 'This result could not be opened.'); });
    return function () { gone = true; };
  }
  function marked(a, t, s) {
    var g = G.gradeSection(P.parseSection(t[s]), a.answers[s]), types = {};
    g.rows.forEach(function (r) { var x = types[r.type] = types[r.type] || { ok: 0, all: 0 }; x.all++; if (r.ok) x.ok++; });
    var spent = a.spent && a.spent[s];
    return h('section.res', h('div.res-head', h('h2', NAMES[s]), h('a.btn.primary', { href: '#/review/' + a.id + '/' + s }, 'Review answers')),
      h('p.muted', { lang: 'vi' }, 'Bấm vào từng câu để xem giải thích tiếng Việt và chỗ chứa đáp án trong bài.'),
      spent ? h('p.muted', 'Time spent: ' + U.clock(spent)) : null,
      h('table.types', h('thead', h('tr', h('th', 'Question type'), h('th', 'Correct'))), h('tbody', Object.keys(types).map(function (k) {
        var x = types[k]; return h('tr', h('td', P.TYPES[k]), h('td', h('span.meter', { 'aria-hidden': 'true' }, h('i', { style: { width: x.ok / x.all * 100 + '%' } })), x.ok + ' of ' + x.all));
      }))),
      h('div.sheet', g.rows.map(function (r) {
        return h('a.sheet-row', { class: r.ok ? 'ok' : 'bad', href: '#/review/' + a.id + '/' + s + '/' + r.n, 'aria-label': 'Question ' + r.n + (r.ok ? ', correct' : ', incorrect') + '. Open the explanation' }, h('b', r.n), h('span.given', r.given || h('i', 'No answer')), h('span.right', r.ok ? U.icon('check') : (r.multi ? r.answers.join(', ') : r.answers.join(' / '))));
      })));
  }

  /* ---------- history ---------- */
  function history(root) {
    var main = frame(root, 'history'), gone = false; main.appendChild(h('h1', 'My results'));
    var body = h('div', h('p.muted', 'Loading\u2026')); main.appendChild(body);
    Store.attempts().then(function (l) {
      if (gone) return; U.clear(body);
      if (!l.length) { body.appendChild(h('div.empty', h('h2', 'No results yet'), h('p', 'Your results will appear here after your first test. They are kept only in this browser.'), h('a.btn.primary', { href: '#/' }, 'Choose a test'))); return; }
      var rows = h('div.hist', l.map(function (a) {
        var open = a.status === 'open';
        var row = h('div.hist-row', h('a', { href: (open ? '#/exam/' : '#/result/') + a.id }, h('b', a.title), h('span', U.date(a.finishedAt || a.startedAt) + (a.mode === 'practice' ? ', practice' : ''))),
          h('span.hist-score', open ? 'Not finished' : a.skills.map(function (s) {
            return h('span', NAMES[s] + ' ', h('b', a.score[s].band == null ? a.score[s].right + ' / ' + a.score[s].total : band(a.score[s].band)));
          })),
          h('button.tool', { type: 'button', 'aria-label': 'Delete result', onclick: function () {
            U.dialog({ title: 'Delete this result?', body: h('p', a.title + ', ' + U.date(a.finishedAt || a.startedAt)), buttons: [{ label: 'Cancel', value: false }, { label: 'Delete', value: true, danger: true }] }).then(function (v) { if (v) Store.deleteAttempt(a.id).then(function () { row.remove(); }); });
          } }, U.icon('trash')));
        return row;
      }));
      body.appendChild(rows);
    }).catch(function (e) { console.error(e); if (!gone) failed(body, 'Your results could not be loaded.'); });
    return function () { gone = true; };
  }

  global.Pages = { frame: frame, home: home, set: setPage, practice: practice, test: testPage, result: result, history: history };
})(window);
