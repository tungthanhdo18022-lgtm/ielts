/* Home, test page, results and history. */
(function (global) {
  'use strict';
  var h = U.h, NAMES = { listening: 'Listening', reading: 'Reading', writing: 'Writing' }, SKILLS = ['listening', 'reading', 'writing'];
  var KIND = { academic: 'Academic', general: 'General Training' };
  var band = function (b) { return b == null ? '\u2013' : Number(b).toFixed(1); };

  function frame(root, active) {
    U.clear(root);
    var link = function (href, label, key) { return h('a', { href: href, 'aria-current': active === key ? 'page' : null }, label); };
    root.appendChild(h('header.site-head', h('div.wrap', h('a.brand', { href: '#/' }, h('b', APP.siteName.split(' ')[0]), ' ' + APP.siteName.split(' ').slice(1).join(' ')),
      h('nav', { 'aria-label': 'Main' }, link('#/', 'Tests', 'home'), link('#/history', 'My results', 'history'), link('#/admin', 'Quản lý đề', 'admin')))));
    var main = h('main.wrap.page', { id: 'main' }); root.appendChild(main);
    root.appendChild(h('footer.site-foot', h('div.wrap', 'An independent practice site. IELTS is a registered trademark of its owners, who have no connection with this site.')));
    return main;
  }
  function failed(main, msg, again) {
    U.clear(main).appendChild(h('div.empty', h('h1', 'Something went wrong'), h('p', msg), h('button.btn.primary', { type: 'button', onclick: again || function () { location.reload(); } }, 'Try again')));
  }

  /* ---------- home ---------- */
  function home(root) {
    var main = frame(root, 'home'), gone = false;
    main.appendChild(h('div.lead', h('h1', 'Practise IELTS on computer'), h('p', 'Take Listening, Reading and Writing on the same kind of screen as in the test centre. Listening and Reading are marked as soon as you finish.')));
    var body = h('div', h('p.muted', 'Loading tests\u2026')); main.appendChild(body);
    Promise.all([Store.list(), Store.attempts().catch(function () { return []; }), Store.persistent()]).then(function (r) {
      if (gone) return;
      var tests = r[0].filter(function (t) { return t.listening || t.reading || t.writing; }), done = r[1].filter(function (a) { return a.status === 'done'; }), openA = r[1].filter(function (a) { return a.status === 'open'; });
      U.clear(body);
      if (!r[2]) body.appendChild(h('p.banner', 'Your browser is not storing data (private window?). Your answers will be lost when you close this tab.'));
      openA.slice(0, 3).forEach(function (a) {
        var row = h('div.resume', h('div', h('b', a.title), h('span', ' Started ' + U.date(a.startedAt) + (a.mode === 'practice' ? ', practice mode' : ''))),
          h('div.actions', h('button.btn', { type: 'button', onclick: function () {
            U.dialog({ title: 'Delete this unfinished test?', body: h('p', 'Your answers to ' + a.title + ' will be lost.'), buttons: [{ label: 'Cancel', value: false }, { label: 'Delete', value: true, danger: true }] }).then(function (v) { if (v) Store.deleteAttempt(a.id).then(function () { row.remove(); }); });
          } }, 'Delete'), h('a.btn.primary', { href: '#/exam/' + a.id }, 'Continue')));
        body.appendChild(row);
      });
      if (!tests.length) {
        body.appendChild(h('div.empty', h('h2', r[0].offline ? 'The test list could not be loaded' : 'There are no tests yet'),
          h('p', r[0].offline ? 'Check your connection and reload the page.' : 'Create the first one, or import a test file.'), r[0].offline ? null : h('a.btn.primary', { href: '#/admin' }, 'Tạo đề')));
        return;
      }
      var shown = SKILLS.filter(function (s) { return tests.some(function (t) { return t[s]; }); }), pick = Store.get('ielts.filter'), list = h('div.tests');
      if (shown.indexOf(pick) < 0 || shown.length < 2) pick = null;
      var filter = shown.length < 2 ? null : h('div.filter', { role: 'group', 'aria-label': 'Show tests with' }, [null].concat(shown).map(function (s) {
        return h('button', { type: 'button', 'aria-pressed': String(pick === s), onclick: function (e) {
          pick = s; Store.set('ielts.filter', s); filter.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b === e.currentTarget)); }); draw();
        } }, s ? NAMES[s] : 'All tests', h('span', s ? tests.filter(function (t) { return t[s]; }).length : tests.length));
      }));
      if (filter) body.appendChild(filter);
      body.appendChild(list);
      var draw = function () { U.clear(list); tests.filter(function (t) { return !pick || t[pick]; }).map(testRow).forEach(function (r) { list.appendChild(r); }); };
      var testRow = function (t) {
        var best = {}; done.forEach(function (a) { if (a.testId === t.id) SKILLS.forEach(function (s) { var x = a.score && a.score[s]; if (x && x.band != null) best[s] = Math.max(best[s] || 0, x.band); }); });
        return h('a.test', { href: '#/test/' + encodeURIComponent(t.id) },
          h('div.test-name', h('h2', t.title), h('p', t.desc || KIND[t.kind] || 'Academic', t.local && !t.waiting && (!t.published || t.changed) ? h('span.tag', t.changed ? 'Draft on this device' : 'Only on this device') : null)),
          h('dl', SKILLS.map(function (s) {
            return t[s] ? h('div', h('dt', NAMES[s]), h('dd', best[s] != null ? h('b', 'Band ' + band(best[s])) : (s === 'writing' ? t[s] + (t[s] > 1 ? ' tasks' : ' task') : t[s] + ' questions'))) : h('div.none', h('dt', NAMES[s]), h('dd', '\u2013'));
          })), h('span.go', U.icon('right')));
      };
      draw();
    }).catch(function (e) { console.error(e); if (!gone) failed(body, 'The test list could not be loaded.'); });
    return function () { gone = true; };
  }

  /* ---------- one test ---------- */
  function testPage(root, id) {
    var main = frame(root, 'home'), gone = false; main.appendChild(h('p.muted', 'Loading\u2026'));
    Store.getTest(id).then(function (t) {
      if (gone) return;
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
      var time = { listening: 'About 30 minutes', reading: (t.reading && t.reading.minutes || 60) + ' minutes', writing: Store.writingMinutes(t) + ' minutes' };
      U.clear(main);
      main.appendChild(h('a.back', { href: '#/' }, 'All tests'));
      main.appendChild(h('div.testpage', h('div', h('h1', t.title || 'Untitled test'), h('p.muted', KIND[t.kind] || 'Academic', t.desc ? '. ' + t.desc : ''),
        h('fieldset', h('legend', 'Sections'), has.map(function (k) {
          var i = h('input', { type: 'checkbox', onchange: function () { on[k] = i.checked; } }); i.checked = true;
          return h('label.sectionrow', i, h('b', NAMES[k]), h('span', k === 'writing' ? s[k] + (s[k] > 1 ? ' tasks' : ' task') : s[k] + ' questions'), h('span', time[k]), k === 'listening' && !audio ? h('span.tag', 'No recording') : h('span'));
        })),
        h('fieldset', h('legend', 'Mode'), h('div.modes', card('exam', 'Exam conditions', 'Real time limits. The recording plays once and cannot be paused.'), card('practice', 'Practice', 'No time limit. You can pause, replay and slow down the recording.'))),
        h('label.field', h('span', 'Your name (shown at the top of the screen)'), name), go)));
    }).catch(function (e) { console.error(e); if (!gone) failed(main, 'This test could not be loaded. Check your connection.'); });
    return function () { gone = true; };
  }

  /* ---------- results ---------- */
  var CRITERIA = [['Task achievement', 'Task response'], ['Coherence and cohesion'], ['Lexical resource'], ['Grammatical range and accuracy']];
  function result(root, id) {
    var main = frame(root, 'history'), gone = false; main.appendChild(h('p.muted', 'Loading\u2026'));
    Store.getAttempt(id).then(function (a) {
      if (gone) return;
      if (!a) { U.clear(main).appendChild(h('div.empty', h('h1', 'Result not found'), h('p', 'Results are kept only in the browser that was used for the test.'), h('a.btn.primary', { href: '#/' }, 'All tests'))); return; }
      if (a.status !== 'done') { location.replace('#/exam/' + id); return; }
      var t = a.test, summary = h('div.bands');
      var marks = a.marking || (a.marking = {});
      var drawBands = function () {
        U.clear(summary);
        var bands = a.skills.map(function (s) { return s === 'writing' ? G.writingBand(t.writing.parts.map(function (_, i) { return marks[i]; })) : a.score[s].band; });
        var full = bands.filter(function (b) { return b != null; });
        if (a.skills.length > 1) summary.appendChild(h('div.band.main', h('span', full.length < a.skills.length ? 'Average so far' : 'Average band'), h('b', band(G.overall(bands))), h('small', full.length < a.skills.length ? 'without Writing' : 'Speaking not included')));
        a.skills.forEach(function (s, i) {
          summary.appendChild(h('div.band', h('span', NAMES[s]), h('b', band(bands[i])), h('small', s === 'writing' ? (bands[i] == null ? 'not marked yet' : 'estimate') : a.score[s].right + ' of ' + a.score[s].total + ' correct')));
        });
      };
      drawBands();
      U.clear(main);
      main.appendChild(h('a.back', { href: '#/history' }, 'My results'));
      main.appendChild(h('div.result-head', h('div', h('h1', a.title), h('p.muted', U.date(a.finishedAt) + (a.mode === 'practice' ? ', practice mode' : ', exam conditions'))), h('a.btn', { href: '#/test/' + encodeURIComponent(a.testId) }, 'Take it again')));
      main.appendChild(summary);
      if (a.skills.some(function (s) { return s !== 'writing' && a.score[s].total !== 40; })) main.appendChild(h('p.muted.small', 'This test does not have 40 questions in every section, so its band scores are only estimates.'));
      a.skills.forEach(function (s) { main.appendChild(s === 'writing' ? writingResult(a, t, marks, drawBands) : marked(a, t, s)); });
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
  function writingResult(a, t, marks, redraw) {
    var persist = function () { Store.putAttempt(a).catch(function () { U.toast('Your marks could not be saved.', 'bad'); }); };
    return h('section.res', h('div.res-head', h('h2', 'Writing')),
      h('p.muted', 'Mark your answer with AI below, or give each criterion a band yourself. You or your teacher can change any band.'),
      t.writing.parts.map(function (p, i) {
        var text = a.answers.writing && a.answers.writing[i] || '', n = U.wordCount(text), task = p.task || i + 1, min = p.minWords || (task === 2 ? 250 : 150);
        var prompt = h('div.rich', { html: P.markdown(p.prompt) }); Store.images(prompt, t);
        marks[i] = marks[i] || [null, null, null, null];
        var selects = [], mk = Marking.box({ attempt: a, test: t, index: i, prompt: p.prompt, task: task, minWords: min, text: text, save: persist,
          apply: function (bands) { bands.forEach(function (b, k) { marks[i][k] = b; selects[k].value = b; }); persist(); redraw(); } });
        return h('article.essaybox', h('h3', 'Task ' + task), h('details', h('summary', 'Question'), prompt),
          h('p', h('b', n + ' words'), n < min ? h('span.warnword', ' ' + (min - n) + ' below the minimum of ' + min) : null),
          mk.essay,
          text ? h('button.btn.small', { type: 'button', onclick: function () { U.copy(text).then(function () { U.toast('Copied'); }, function () { U.toast('Copying is blocked in this browser.', 'bad'); }); } }, 'Copy my text') : null,
          p.model ? h('details', h('summary', 'Sample answer'), h('div.rich', { html: P.markdown(p.model) })) : null,
          mk.panel,
          h('div.criteria', CRITERIA.map(function (c, k) {
            var sel = h('select', { onchange: function () { marks[i][k] = sel.value === '' ? null : +sel.value; persist(); redraw(); } }, h('option', { value: '' }, '\u2013'));
            for (var b = 9; b >= 0; b--) sel.appendChild(h('option', { value: b }, b));
            sel.value = marks[i][k] == null ? '' : marks[i][k]; selects[k] = sel;
            return h('label', h('span', c[Math.min(task - 1, c.length - 1)]), sel);
          })));
      }));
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
            var b = s === 'writing' ? G.writingBand(a.test.writing.parts.map(function (_, i) { return (a.marking || {})[i]; })) : a.score[s].band;
            return h('span', NAMES[s] + ' ', h('b', band(b)));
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

  global.Pages = { frame: frame, home: home, test: testPage, result: result, history: history };
})(window);
