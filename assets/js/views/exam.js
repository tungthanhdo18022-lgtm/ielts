/* The exam screen: Listening, Reading and Writing under exam or practice conditions, and the review of marked answers. */
(function (global) {
  'use strict';
  var h = U.h, CHECK_TIME = 120, NO_AUDIO_TIME = 32 * 60, OWN = '__own';
  var NAMES = { listening: 'Listening', reading: 'Reading', writing: 'Writing' };

  function audioFiles(test) {
    var s = test.listening || {}, out = [];
    if (s.audio) return [{ name: s.audio, label: 'Recording' }];
    (s.parts || []).forEach(function (p, i) { if (p.audio) out.push({ name: p.audio, label: 'Part ' + (i + 1), part: i }); });
    return out;
  }

  function open(root, id, reviewSkill, reviewQuestion) {
    var a, live, test, skill, parsed, qs, player = null, tickT = null, last = 0, hl = null, panes = [], cur = { part: 0, q: null };
    var ui = {}, dead = false, abort = null, warned = {}, saveWarned = false, review = !!reviewSkill, results = null, ending = false;
    var prefs = Store.get('ielts.view') || { size: 1, contrast: 'light' };
    var shell = h('div.exam', { 'data-size': prefs.size, 'data-contrast': prefs.contrast });
    U.clear(root).appendChild(shell);
    shell.appendChild(h('div.ex-loading', 'Loading your test\u2026'));

    Store.getAttempt(id).then(function (x) {
      if (dead) return;
      if (!x) { fatal('This attempt could not be found on this device.'); return; }
      a = x; test = a.test;
      if (review) {
        if (a.status !== 'done' || !test[reviewSkill]) { location.replace('#/result/' + id); return; }
        live = { answers: a.answers, flags: a.flags || {}, marks: a.marks || {} };
        enter(reviewSkill); run(); return;
      }
      if (a.status === 'done') { location.replace('#/result/' + id); return; }
      live = a.live || { i: 0, stage: 'intro', answers: {}, flags: {}, marks: {}, spent: {} };
      if (live.i >= a.skills.length) { finishAll(); return; }
      enter(a.skills[live.i]);
      if (live.stage === 'run') run(); else intro();
    }).catch(function (e) { console.error(e); if (!dead) fatal('This test could not be opened. Reload the page and try again.'); });

    function fatal(msg) {
      U.clear(shell).appendChild(h('div.ex-loading', h('p', msg), h('a.btn.primary', { href: '#/' }, 'Back to the test list')));
    }

    /* ---------- saving ---------- */
    function saveNow() {
      if (review || !live || dead === 2 || ending) return;
      if (player && skill === 'listening' && !live.audioDone && live.stage === 'run') live.audioPos = player.position();
      if (!Store.saveLive(id, live) && !saveWarned) { saveWarned = true; U.toast('Your browser is blocking storage. Do not close or reload this page before you finish.', 'bad'); }
    }
    var save = U.debounce(saveNow, 300);
    function onHide() { if (document.visibilityState === 'hidden') saveNow(); }
    document.addEventListener('visibilitychange', onHide);
    global.addEventListener('pagehide', saveNow);

    /* ---------- section set-up ---------- */
    function enter(s) {
      skill = s; warned = {};
      ['answers', 'flags', 'marks'].forEach(function (k) { if (!live[k][s]) live[k][s] = k === 'marks' ? [] : {}; });
      if (s === 'writing') { parsed = test.writing.parts; qs = []; }
      else { parsed = P.parseSection(test[s]); qs = P.questions(parsed); }
      if (review) { results = {}; G.gradeSection(parsed, live.answers[s]).rows.forEach(function (r) { results[r.n] = r.ok; }); }
      cur = { part: Math.min(live.part || 0, parsed.length - 1), q: null };
      if (review) cur.part = 0;
    }
    function answers() { return live.answers[skill]; }

    function loadAudio(onProgress) {
      var files = audioFiles(test);
      if (abort) abort.abort();
      abort = new AbortController();
      var signal = abort.signal;
      return Store.localMedia(test.id, OWN).catch(function () { return null; }).then(function (own) {
        if (!files.length) { if (!own) return null; onProgress(1); return [{ blob: own, label: 'Recording' }]; }
        var done = files.map(function () { return 0; }), size = files.map(function (f) { return ((test.media || {})[f.name] || {}).size || 1; });
        var total = size.reduce(function (x, y) { return x + y; }, 0);
        return files.reduce(function (p, f, i) {
          return p.then(function (out) {
            return Store.mediaBlob(test, f.name, function (v) { done[i] = v; onProgress(done.reduce(function (x, d, j) { return x + d * size[j]; }, 0) / total); }, signal)
              .then(function (b) { out.push({ blob: b, label: f.label, part: f.part }); return out; });
          });
        }, Promise.resolve([]));
      }).then(function (list) {
        if (dead || signal.aborted) return null;
        if (player) { player.destroy(); player = null; }
        if (!list) return null;
        var pl = new Sound.Player(list); player = pl; pl.volume(prefs.volume == null ? 1 : prefs.volume);
        pl.parts = list.map(function (f) { return f.part; });
        return pl.prepare().then(function () { return pl; }, function (e) { if (player === pl) player = null; pl.destroy(); e.decode = true; throw e; });
      });
    }

    /* ---------- header ---------- */
    function header(timer) {
      var kids = [h('div.ex-brand', APP.siteName.split(' ')[0], h('span', APP.siteName.split(' ').slice(1).join(' ')))];
      kids.push(h('div.ex-who', h('span', review ? 'Review' : (Store.get('ielts.name') || 'Test taker')), timer || h('span.ex-time', test.title)));
      var right = h('div.ex-tools');
      var tool = function (ic, label, fn) { var b = h('button.tool', { type: 'button', 'aria-label': label, title: label, onclick: fn }, U.icon(ic)); right.appendChild(b); return b; };
      if (skill === 'listening' && !review && Sound.canSetVolume()) {
        var pop = h('label.volume', { hidden: true }, 'Volume', h('input', { type: 'range', min: 0, max: 1, step: .05, value: prefs.volume == null ? 1 : prefs.volume, oninput: function (e) {
          prefs.volume = +e.target.value; Store.set('ielts.view', prefs); if (player) player.volume(prefs.volume);
        } }));
        var vb = tool('volume', 'Volume', function () { pop.hidden = !pop.hidden; vb.setAttribute('aria-expanded', !pop.hidden); });
        right.appendChild(pop);
      }
      if (ui.withNotes) tool('note', 'Notes', toggleNotes);
      if (document.fullscreenEnabled) tool('full', 'Full screen', function () { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(function () {}); });
      tool('menu', 'Options', options);
      kids.push(right);
      return h('header.ex-head', kids);
    }
    function options() {
      var radio = function (name, label, items, now, set) {
        return h('fieldset.opts', h('legend', label), items.map(function (o) {
          return h('label.choice', (function () { var i = h('input', { type: 'radio', name: name, onchange: function () { set(o[0]); } }); i.checked = o[0] === now; return i; })(), h('span.mark'), h('span', o[1]));
        }));
      };
      var apply = function () { shell.setAttribute('data-size', prefs.size); shell.setAttribute('data-contrast', prefs.contrast); Store.set('ielts.view', prefs); };
      U.dialog({
        title: 'Options', body: [
          radio('o-size', 'Text size', [[1, 'Standard'], [2, 'Large'], [3, 'Extra large']], prefs.size, function (v) { prefs.size = v; apply(); }),
          radio('o-con', 'Colours', [['light', 'Black on white'], ['dark', 'White on black'], ['yellow', 'Yellow on black']], prefs.contrast, function (v) { prefs.contrast = v; apply(); })],
        buttons: [{ label: review ? 'Back to results' : 'Save and exit', value: 'exit' }, { label: 'Close', value: true, primary: true }]
      }).then(function (v) { if (v === 'exit') { saveNow(); location.hash = review ? '#/result/' + id : '#/'; } });
    }

    /* ---------- instructions before each section ---------- */
    function intro() {
      live.stage = 'intro'; saveNow(); ui = {};
      var practice = a.mode === 'practice', total = qs.length, listen = skill === 'listening';
      var minutes = listen ? 'approximately 30 minutes, then 2 minutes to check your answers' : (test[skill].minutes || 60) + ' minutes';
      var startB = h('button.btn.primary.big', { type: 'button', onclick: function () { startB.disabled = true; live.stage = 'run'; live.part = 0; cur.part = 0; live.left = null; live.audioPos = 0; live.audioDone = false; run(); } }, 'Start ' + NAMES[skill]);
      var status = h('div.audio-status', { role: 'status' });
      var box = h('div.intro-card',
        h('p.intro-step', 'Section ' + (live.i + 1) + ' of ' + a.skills.length + (practice ? ' \u00b7 Practice mode' : '')),
        h('h1', 'IELTS ' + (test.kind === 'general' && skill !== 'listening' ? 'General Training ' : (skill === 'listening' ? '' : 'Academic ')) + NAMES[skill]),
        h('p.intro-time', h('b', 'Time: '), practice ? 'no limit in practice mode' : minutes),
        h('h2', 'Instructions'),
        h('ul', skill === 'writing' ? [h('li', 'Answer ', h('b', parsed.length > 1 ? 'both' : 'the'), ' task' + (parsed.length > 1 ? 's' : '') + '.'), h('li', 'You can change your answers at any time during the test.')]
          : [h('li', 'Answer ', h('b', 'all'), ' the questions.'), h('li', 'You can change your answers at any time during the test.')]),
        h('h2', 'Information'),
        h('ul', skill === 'writing' ? [parsed.length > 1 ? h('li', 'Task 2 counts twice as much as Task 1.') : null, h('li', practice ? 'Your answers are saved as you type.' : 'The test ends automatically when the time is up.')]
          : [h('li', 'There are ' + total + ' questions in this section.'), h('li', 'Each question carries one mark.'), h('li', 'There is no penalty for a wrong answer.'),
            listen && !practice ? h('li', 'You will hear each part ', h('b', 'once'), ' only.') : null, listen ? null : h('li', practice ? 'Your answers are saved as you work.' : 'The test ends automatically when the time is up.')]),
        listen ? h('div.soundcheck', h('h2', 'Test your sound'), h('p', 'Put on your headphones and play the sample sound. Adjust the volume until you can hear it clearly.'),
          h('button.btn', { type: 'button', onclick: function () { Sound.chime(prefs.volume); } }, U.icon('play'), 'Play sound'), status) : null,
        h('div.intro-go', startB));
      U.clear(shell); shell.appendChild(header()); shell.appendChild(h('main.ex-intro.scroll', box));
      if (listen) prepare();

      function prepare() {
        startB.disabled = true;
        var bar = h('i'), text = h('span', 'Loading the recording\u2026');
        U.clear(status).appendChild(h('div.loadbar', h('div', bar), text));
        loadAudio(function (v) { bar.style.width = Math.round(v * 100) + '%'; text.textContent = 'Loading the recording\u2026 ' + Math.round(v * 100) + '%'; }).then(function (p) {
          if (dead || live.stage !== 'intro') return;
          startB.disabled = false; U.clear(status);
          if (p) status.appendChild(h('p.good', U.icon('check'), 'The recording is ready' + (p.known ? ' (' + U.clock(p.duration) + ').' : '.')));
          else status.appendChild(h('div.noaudio', h('p', 'This test has no recording. If you have the audio file, add it here:'), ownFile()));
        }).catch(function (e) {
          if (dead || (abort && abort.signal.aborted)) return;
          startB.disabled = false; U.clear(status);
          status.appendChild(h('div.noaudio', h('p.bad', e.decode ? 'Your browser cannot play this audio file. Try another browser, or add the recording as an MP3 file:' : 'The recording could not be loaded. Check your connection and try again.'),
            h('button.btn', { type: 'button', onclick: prepare }, 'Try again'), ' ', ownFile()));
        });
      }
      function ownFile() {
        var inp = h('input', { type: 'file', accept: 'audio/*,.mp3,.m4a,.wav,.ogg,.aac,.flac', class: 'visually-hidden', onchange: function () {
          var f = inp.files[0]; if (!f) return;
          var url = URL.createObjectURL(f);
          Sound.readDuration(url).then(function () { return Store.putMedia(test.id, OWN, f, 1); }).then(function () {
            if (audioFiles(test).length) { test = a.test = JSON.parse(JSON.stringify(test)); test.listening.audio = null; test.listening.parts.forEach(function (p) { p.audio = null; }); Store.putAttempt(a); }
            prepare();
          }).catch(function () { U.toast('This audio file cannot be played. Please choose an MP3, M4A or WAV file.', 'bad'); }).then(function () { URL.revokeObjectURL(url); });
        } });
        return h('label.btn', inp, U.icon('upload'), 'Choose audio file');
      }
    }

    /* ---------- the running section ---------- */
    function run() {
      if (hl) { hl.destroy(); hl = null; }
      ui = { withNotes: skill !== 'writing' }; panes = [];
      var strict = a.mode === 'exam' && !review;
      ui.time = h('button.ex-time', { type: 'button', title: 'Show or hide the exact time', onclick: function () { prefs.exact = !prefs.exact; Store.set('ielts.view', prefs); showTime(); } });
      ui.band = h('div.ex-band'); ui.main = h('main.ex-main'); ui.nav = h('footer.ex-nav');
      ui.flag = h('button.arrow.flagb', { type: 'button', 'aria-label': 'Mark this question for review', title: 'Mark this question for review', 'aria-pressed': 'false', onclick: toggleFlag }, U.icon('flag'));
      ui.prev = h('button.arrow', { type: 'button', 'aria-label': 'Previous', onclick: function () { step(-1); } }, U.icon('left'));
      ui.next = h('button.arrow', { type: 'button', 'aria-label': 'Next', onclick: function () { step(1); } }, U.icon('right'));
      U.clear(shell);
      shell.appendChild(header(review ? h('span.ex-time', NAMES[skill] + ': ' + Object.keys(results).filter(function (n) { return results[n]; }).length + ' of ' + qs.length + ' correct') : ui.time));
      shell.appendChild(ui.band);
      if (skill === 'listening' && !strict) { ui.bar = h('div.playerbar'); shell.appendChild(ui.bar); }
      shell.appendChild(ui.main);
      shell.appendChild(h('div.ex-arrows', skill === 'writing' || review ? null : ui.flag, ui.prev, ui.next));
      shell.appendChild(ui.nav);
      parsed.forEach(function (p, i) { panes.push(skill === 'writing' ? writingPane(p, i) : questionPane(p, i)); ui.main.appendChild(panes[i].el); });
      buildNav();
      if (skill !== 'writing') {
        var roots = {};
        panes.forEach(function (p, i) { if (p.left) roots['L' + i] = p.leftText; roots['R' + i] = p.rightText; });
        if (review && skill === 'listening') Object.keys(roots).forEach(function (k) { if (k[0] === 'L') delete roots[k]; });
        hl = HL.create({ layer: shell, roots: roots, list: live.marks[skill], onChange: function (l) { live.marks[skill] = l; if (review) { a.marks = live.marks; persistReview(); } else save(); }, onNotes: drawNotes });
      }
      showPart(cur.part, true);
      if (review) {
        if (skill === 'listening') practiceAudio();
        if (reviewQuestion && qs[reviewQuestion - 1]) { go(+reviewQuestion); explainQuestion(qs[reviewQuestion - 1].part, +reviewQuestion); }
        return;
      }
      if (live.left == null) live.left = skill === 'listening' ? NO_AUDIO_TIME : (test[skill].minutes || 60) * 60;
      saveNow();
      if (skill === 'listening') { if (strict) examAudio(); else { practiceAudio(); startClock(); } } else startClock();
      showTime();
    }
    var persistReview = U.debounce(function () { Store.putAttempt(a).catch(function () {}); }, 500);

    function questionPane(p, i) {
      var ctx = { id: skill, mode: review ? 'review' : 'exam', test: test, transcript: skill === 'listening' && test.listening.parts[i].transcript,
        get: function (n) { return answers()[n]; },
        set: function (n, v) { if (v) answers()[n] = v; else delete answers()[n]; save(); mark(n); },
        result: function (n) { return !!results[n]; } };
      if (review) {
        ctx.canLocate = function (q, g) { return ctx.place(q, g); };
        ctx.place = function (q, g) { return out.leftText || ctx.pending ? (ctx.places[q.n] === undefined ? (ctx.places[q.n] = EV.plan(out.leftText || ctx.pending, q, questionText(q, g))) : ctx.places[q.n]) : null; };
        ctx.places = {}; ctx.pending = sourceText(p, i);
        ctx.locate = function (q, g, jump) { locate(i, ctx.place(q, g), jump); };
        ctx.explain = function (n) { explainQuestion(i, n); };
      }
      var out = {}, d = R.part(p, ctx);
      out.rightText = d.right; out.leftText = d.left;
      out.right = h('div.pane.scroll', { tabindex: -1 }, d.right);
      if (d.left) { out.left = h('div.pane.scroll', { tabindex: -1 }, d.left); out.el = split(out, skill === 'listening' ? 'Transcript' : 'Passage', 'Questions'); }
      else out.el = h('div.single', out.right);
      out.right.addEventListener('focusin', focused); if (out.left) out.left.addEventListener('focusin', focused);
      out.right.addEventListener('click', focused); if (out.left) out.left.addEventListener('click', focused);
      return out;
    }
    /* ---------- review: where the answer is and why ---------- */
    function questionText(q, g) {
      var s = (q.html || q.label || '') + ' ' + (q.context || ''); if (!s.trim() || q.type === 'gap') { var b = h('div', { html: g.html || g.body || '' }), e = b.querySelector('.gap[data-q="' + q.n + '"]'), l = e && e.closest('li, p, td, tr'); if (l) s += ' ' + l.textContent; }
      return s.replace(/<[^>]+>/g, ' ');
    }
    function sourceText(p, i) {
      if (p.passage != null) return h('div', { html: p.passage });
      var t = skill === 'listening' && test.listening.parts[i].transcript; return t ? h('div', { html: R.transcript(t) }) : null;
    }
    function locate(i, place, jump) {
      var p = panes[i]; if (!place || !p.leftText) return;
      var narrow = p.el.querySelector('.panetabs') && getComputedStyle(p.el.querySelector('.panetabs')).display !== 'none';
      if (hl) hl.close();
      var m = EV.show(p.leftText, place.quotes); if (!m) return;
      if (narrow && !jump) return;
      if (p.show) p.show(0);
      var key = p.leftText.querySelector('mark.ev.key') || m, r = m.getBoundingClientRect(), k = key.getBoundingClientRect(), v = p.left.getBoundingClientRect();
      var top = k.top - r.top > v.height * .6 ? k.top : r.top;
      U.glide(p.left, p.left.scrollTop + top - v.top - Math.min(90, v.height / 5));
    }
    function explainQuestion(i, n) {
      var p = panes[i], c = p.right.querySelector('[data-ex="' + n + '"]'); if (!c) return;
      c.open = true; if (p.show && p.el.querySelector('.panetabs') && getComputedStyle(p.el.querySelector('.panetabs')).display !== 'none') p.show(1);
      requestAnimationFrame(function () { U.glide(p.right, p.right.scrollTop + c.getBoundingClientRect().top - p.right.getBoundingClientRect().top - 24); });
    }

    function focused(e) {
      var t = e.target.closest && e.target.closest('[data-qn]'); if (!t) return;
      var n = +t.getAttribute('data-qn'), to = +t.getAttribute('data-qto') || n;
      if (!(cur.q >= n && cur.q <= to)) setCurrent(n);
    }

    /* Writing can hold only one of the two tasks; it keeps its own number. */
    function task(i) { return skill === 'writing' && parsed[i].task || i + 1; }
    function writingPane(p, i) {
      var ta = h('textarea.essay', { spellcheck: 'false', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', 'aria-label': 'Your answer to Task ' + task(i), value: answers()[i] || '' });
      var count = h('div.words', { 'aria-live': 'off' });
      var upd = function () { count.textContent = 'Words: ' + U.wordCount(ta.value); };
      ta.addEventListener('input', function () { answers()[i] = ta.value; upd(); save(); mark(i); });
      upd();
      var prompt = h('div.passage.task', { html: P.markdown(p.prompt) }); Store.images(prompt, test);
      var out = { left: h('div.pane.scroll', prompt), right: h('div.pane.writing', ta, count), ta: ta };
      out.el = split(out, 'Task', 'Answer');
      return out;
    }

    function split(p, leftName, rightName) {
      var el = h('div.split'), bar = h('div.divider', { role: 'separator', tabindex: 0, 'aria-orientation': 'vertical', 'aria-label': 'Resize the two panes', title: 'Drag to resize. Double-click to centre.', 'aria-valuemin': 20, 'aria-valuemax': 80 }, h('span'));
      /* The width is remembered on this device. The line at the top of each pane stays in place while the text reflows. */
      var MIN = 20, MAX = 80, now = function () { return prefs.left || 50; };
      var anchor = function (pane) {
        var top = pane.getBoundingClientRect().top + 8, all = pane.querySelectorAll('p, li, tr, h2, h3, h4, .item'), e = null;
        if (pane.scrollTop < 8) return null;
        for (var i = 0; i < all.length; i++) if (all[i].getBoundingClientRect().bottom > top) { e = all[i]; break; }
        if (!e) return null;
        var r = e.getBoundingClientRect(), part = r.height ? (top - r.top) / r.height : 0;
        return function () { var n = e.getBoundingClientRect(); pane.scrollTop += n.top + part * n.height - top; };
      };
      var hold = function () { return [p.left, p.right].map(anchor).filter(Boolean); };
      var set = function (v, keep) {
        prefs.left = Math.round(Math.max(MIN, Math.min(MAX, v)) * 10) / 10; shell.style.setProperty('--left', prefs.left + '%');
        shell.querySelectorAll('.divider').forEach(function (b) { b.setAttribute('aria-valuenow', Math.round(prefs.left)); });
        (keep || []).forEach(function (f) { f(); });
      };
      var nudge = function (v) { set(v, hold()); Store.set('ielts.view', prefs); };
      bar.setAttribute('aria-valuenow', Math.round(now())); shell.style.setProperty('--left', now() + '%');
      bar.addEventListener('pointerdown', function (e) {
        if (e.button) return;
        e.preventDefault(); bar.focus({ preventScroll: true }); if (hl) hl.close();
        try { bar.setPointerCapture(e.pointerId); } catch (x) { /* pointer already gone */ }
        document.documentElement.classList.add('is-resizing'); bar.classList.add('active');
        var r = el.getBoundingClientRect(), grab = e.clientX - bar.getBoundingClientRect().left, keep = hold(), x = null, raf = 0;
        var draw = function () { raf = 0; set((x - grab - r.left) / r.width * 100, keep); };
        var mv = function (v) { if (v.pointerId !== e.pointerId) return; x = v.clientX; if (!raf) raf = requestAnimationFrame(draw); };
        var up = function (v) {
          if (v.pointerId !== e.pointerId) return;
          if (raf) { cancelAnimationFrame(raf); draw(); }
          ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) { bar.removeEventListener(n, up); }); bar.removeEventListener('pointermove', mv);
          document.documentElement.classList.remove('is-resizing'); bar.classList.remove('active'); Store.set('ielts.view', prefs);
        };
        bar.addEventListener('pointermove', mv); ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) { bar.addEventListener(n, up); });
      });
      bar.addEventListener('dblclick', function () { nudge(50); });
      bar.addEventListener('keydown', function (e) {
        var to = { ArrowLeft: now() - 3, ArrowRight: now() + 3, Home: MIN, End: MAX, Enter: 50 }[e.key];
        if (to != null) { e.preventDefault(); nudge(to); }
      });
      var tabs = [leftName, rightName].map(function (name, i) { return h('button', { type: 'button', role: 'tab', onclick: function () { p.show(i); } }, name); });
      p.show = function (i) {
        if (p.tab != null) p['s' + p.tab] = (p.tab ? p.right : p.left).scrollTop;
        p.tab = i; el.setAttribute('data-tab', i); tabs.forEach(function (t, j) { t.setAttribute('aria-selected', i === j); });
        if (p['s' + i]) (i ? p.right : p.left).scrollTop = p['s' + i];
      };
      el.appendChild(h('div.panetabs', { role: 'tablist' }, tabs)); el.appendChild(p.left); el.appendChild(bar); el.appendChild(p.right);
      p.show(0);
      return el;
    }

    /* ---------- navigation ---------- */
    function numbers(i) { return qs.filter(function (q) { return q.part === i; }); }
    function buildNav() {
      ui.nums = {}; ui.parts = [];
      var list = h('div.np-list.scroll-x');
      parsed.forEach(function (p, i) {
        var writing = skill === 'writing', count = h('span.np-count');
        var head = h('button.np-head', { type: 'button', onclick: function () { if (cur.part !== i) goPart(i); } }, h('b', 'Part ' + task(i)), count);
        var row = h('div.np-nums', writing ? null : numbers(i).map(function (q) {
          return (ui.nums[q.n] = h('button.num', { type: 'button', onclick: function () { go(q.n); } }, h('i'), h('span', q.n)));
        }));
        var el = h('div.np', head, row); ui.parts.push({ el: el, count: count }); list.appendChild(el);
      });
      ui.nav.appendChild(list);
      ui.nav.appendChild(review ? h('a.submit.btn', { href: '#/result/' + id }, 'Results') : h('button.submit', { type: 'button', 'aria-label': 'Finish section', title: 'Finish section', onclick: confirmEnd }, U.icon('check')));
      if (skill === 'writing') parsed.forEach(function (_, i) { mark(i); }); else qs.forEach(function (q) { mark(q.n); });
    }
    function mark(n) {
      if (skill === 'writing') { ui.parts[n].count.textContent = U.wordCount(answers()[n]) + ' words'; return; }
      var b = ui.nums[n]; if (!b) return;
      var done = !!answers()[n] && !!String(answers()[n]).trim(), flag = !!live.flags[skill][n];
      b.classList.toggle('done', done); b.classList.toggle('flagged', flag);
      if (review) { b.classList.add(results[n] ? 'ok' : 'bad'); }
      b.setAttribute('aria-label', 'Question ' + n + (review ? (results[n] ? ', correct' : ', incorrect') : (done ? ', answered' : ', not answered') + (flag ? ', marked for review' : '')));
      var i = qs[n - 1].part, l = numbers(i);
      ui.parts[i].count.textContent = review ? l.filter(function (q) { return results[q.n]; }).length + ' of ' + l.length : l.filter(function (q) { return String(answers()[q.n] || '').trim(); }).length + ' of ' + l.length;
    }
    function showPart(i, first) {
      if (DnD.reset) DnD.reset(); if (hl) hl.close();
      var old = panes[cur.part];
      if (!first && old) { old.sl = old.left && old.left.scrollTop; old.sr = old.right.scrollTop; }
      cur.part = i; if (!review) { live.part = i; save(); }
      panes.forEach(function (p, j) { p.el.hidden = j !== i; ui.parts[j].el.classList.toggle('open', j === i); });
      var p = panes[i]; if (p.left && p.sl) p.left.scrollTop = p.sl; if (p.sr) p.right.scrollTop = p.sr;
      var text;
      if (skill === 'writing') text = 'You should spend about ' + (task(i) === 2 ? 40 : 20) + ' minutes on this task. Write at least ' + (parsed[i].minWords || (task(i) === 2 ? 250 : 150)) + ' words.';
      else text = (skill === 'listening' ? 'Listen and answer ' : 'Read the text and answer ') + R.range(parsed[i].from, parsed[i].to).toLowerCase() + '.';
      U.clear(ui.band); ui.band.appendChild(h('b', 'Part ' + task(i))); ui.band.appendChild(h('span', text));
      if (skill !== 'writing' && !(cur.q >= parsed[i].from && cur.q <= parsed[i].to)) setCurrent(parsed[i].from);
      if (skill === 'writing') arrows();
      if (player && player.parts && player.parts.length > 1 && !player.playing() && (review || a.mode === 'practice')) {
        var t = player.parts.indexOf(i); if (t >= 0 && player.i !== t) player.seek(player.tracks[t].start);
      }
    }
    function goPart(i) { showPart(i); if (skill !== 'writing') setCurrent(parsed[i].from); }
    function setCurrent(n) {
      if (ui.nums[cur.q]) ui.nums[cur.q].classList.remove('current');
      cur.q = n;
      var b = ui.nums[n]; if (b) {
        b.classList.add('current');
        var l = b.closest('.scroll-x'); if (l && l.scrollWidth > l.clientWidth) l.scrollLeft = b.offsetLeft - l.clientWidth / 2;
      }
      arrows();
    }
    function arrows() {
      if (skill === 'writing') { ui.prev.disabled = cur.part === 0; ui.next.disabled = cur.part === parsed.length - 1; return; }
      ui.prev.disabled = cur.q <= 1; ui.next.disabled = lastOf(cur.q) >= qs.length;
      var on = !!live.flags[skill][cur.q]; ui.flag.setAttribute('aria-pressed', on);
    }
    function lastOf(n) { var q = qs[n - 1]; return q && q.multi ? q.multi.first + q.multi.count - 1 : n; }
    function step(d) {
      if (skill === 'writing') { goPart(cur.part + d); return; }
      var n = d > 0 ? lastOf(cur.q) + 1 : (qs[cur.q - 1].multi ? qs[cur.q - 1].multi.first : cur.q) - 1;
      if (n < 1 || n > qs.length) return;
      var q = qs[n - 1]; go(q.multi ? q.multi.first : n);
    }
    function go(n) {
      var q = qs[n - 1]; if (!q) return;
      if (q.part !== cur.part) showPart(q.part);
      setCurrent(n);
      var p = panes[q.part], key = q.multi ? q.multi.first : n, sel = '[data-qn="' + key + '"]';
      var t = p.right.querySelector(sel), side = 1; if (!t && p.left) { t = p.left.querySelector(sel); side = 0; }
      if (!t) return;
      if (p.show) p.show(side);
      var pane = side ? p.right : p.left, r = t.getBoundingClientRect(), pr = pane.getBoundingClientRect();
      if (r.top < pr.top + 40 || r.bottom > pr.bottom - 70) U.glide(pane, pane.scrollTop + r.top - pr.top - Math.min(140, pr.height / 4));
      if (review || matchMedia('(pointer: coarse)').matches) return;
      var f = t.matches('input, button') ? t : t.querySelector('input:checked') || t.querySelector('input, button');
      if (f) f.focus({ preventScroll: true });
    }
    function toggleFlag() {
      var f = live.flags[skill], n = cur.q, on = !f[n]; if (on) f[n] = 1; else delete f[n];
      mark(n); ui.flag.setAttribute('aria-pressed', on); save();
    }

    /* ---------- notes ---------- */
    function toggleNotes() {
      if (ui.notes) { ui.notes.remove(); ui.notes = null; return; }
      ui.notes = h('aside.notes', { 'aria-label': 'Notes' }); shell.appendChild(ui.notes); drawNotes();
    }
    function drawNotes() {
      if (!ui.notes || !hl) return;
      var list = hl.notes();
      U.clear(ui.notes);
      ui.notes.appendChild(h('div.notes-head', h('h2', 'Notes'), h('button.tool', { type: 'button', 'aria-label': 'Close notes', onclick: toggleNotes }, U.icon('close'))));
      ui.notes.appendChild(list.length ? h('div.notes-list', list.map(function (x) {
        return h('button.note-item', { type: 'button', onclick: function () { var i = +x.root.slice(1); if (cur.part !== i) showPart(i); if (panes[i].show) panes[i].show(x.root[0] === 'L' ? 0 : 1); hl.reveal(x); } }, h('q', x.text), h('span', x.note || 'Empty note'));
      })) : h('p.muted', 'Select some text, then choose Note. Your notes will be listed here.'));
    }

    /* ---------- time ---------- */
    function startClock() { last = Date.now(); clearInterval(tickT); tickT = setInterval(tick, 500); }
    var sinceSave = 0;
    function tick() {
      if (dead || ending) return;
      var now = Date.now(), dt = Math.max(0, now - last) / 1000; last = now;
      live.spent[skill] = (live.spent[skill] || 0) + dt;
      if (a.mode === 'exam') {
        if (skill === 'listening' && player && !live.audioDone) { if (player.playing()) live.left = player.known ? Math.max(0, player.duration - player.position()) + CHECK_TIME : null; }
        else live.left -= dt;
        [600, 300].forEach(function (s) { if (live.left != null && live.left <= s && live.left > s - 5 && !warned[s] && skill !== 'listening') { warned[s] = 1; U.toast(s / 60 + ' minutes remaining', 'warn'); } });
        if (live.left != null && live.left <= 0) { live.left = 0; showTime(); timeUp(); return; }
      }
      showTime();
      if ((sinceSave += dt) > 3) { sinceSave = 0; saveNow(); }
    }
    function showTime() {
      if (!ui.time) return;
      var t, low = false;
      if (a.mode === 'practice') t = U.clock(live.spent[skill] || 0) + ' spent';
      else if (live.left == null) t = 'Recording is playing';
      else {
        var left = Math.ceil(live.left); low = left <= 300 && !(skill === 'listening' && !live.audioDone && player);
        t = prefs.exact || low ? U.clock(left) + ' remaining' : Math.ceil(left / 60) + (Math.ceil(left / 60) === 1 ? ' minute' : ' minutes') + ' remaining';
      }
      if (ui.time.textContent !== t) ui.time.textContent = t;
      ui.time.classList.toggle('low', low);
    }
    function timeUp() {
      if (ending) return;
      ending = true; clearInterval(tickT); DnD.reset(); if (hl) hl.close();
      if (document.activeElement && shell.contains(document.activeElement)) document.activeElement.blur();
      document.querySelectorAll('.dialog-wrap').forEach(function (d) { d.remove(); });
      U.dialog({ title: 'Your time is up', body: h('p', 'Your ' + NAMES[skill] + ' answers have been saved.'), dismiss: false, buttons: [{ label: 'Continue', value: true, primary: true }] }).then(function () { if (!dead) endSection(); });
    }
    function confirmEnd() {
      var body, end = NAMES[skill];
      if (skill === 'writing') body = h('p', parsed.map(function (_, i) { return 'Task ' + task(i) + ': ' + U.wordCount(answers()[i]) + ' words. '; }).join(''));
      else {
        var blank = qs.filter(function (q) { return !String(answers()[q.n] || '').trim(); }).map(function (q) { return q.n; }), fl = Object.keys(live.flags[skill]);
        body = [h('p', blank.length ? 'You have not answered ' + (blank.length === 1 ? 'question ' : blank.length + ' questions: ') + blank.join(', ') + '.' : 'You have answered every question.'),
          fl.length ? h('p', 'Marked for review: ' + fl.join(', ') + '.') : null];
      }
      U.dialog({ title: 'Finish the ' + end + ' section?', body: [].concat(body, h('p', 'You will not be able to come back to this section.')), buttons: [{ label: 'Keep working', value: false }, { label: 'Finish section', value: true, primary: true }] })
        .then(function (v) { if (v && !dead && !ending) { ending = true; endSection(); } });
    }
    function endSection() {
      clearInterval(tickT); if (hl) { hl.destroy(); hl = null; } if (player) { player.destroy(); player = null; }
      ending = false; live.i++; live.stage = 'intro'; live.left = null; live.part = 0; live.audioPos = 0; live.audioDone = false;
      if (live.i < a.skills.length) { enter(a.skills[live.i]); intro(); } else { saveNow(); finishAll(); }
    }
    function finishAll() {
      a.status = 'done'; a.finishedAt = Date.now(); a.answers = live.answers; a.flags = live.flags; a.marks = live.marks; a.spent = live.spent; delete a.live;
      a.score = {};
      a.skills.forEach(function (s) { if (s !== 'writing') { var r = G.gradeSection(P.parseSection(test[s]), live.answers[s]); a.score[s] = { right: r.right, total: r.total, band: G.band(s, test.kind, r.right, r.total) }; } });
      ending = true;
      Store.finishAttempt(a).then(function () { dead = dead || 2; location.replace('#/result/' + id); }).catch(function (e) {
        console.error(e); ending = false; a.status = 'open';
        U.clear(shell).appendChild(h('div.ex-loading', h('p', 'Your result could not be saved because the browser storage is full or blocked. Free some space, then try again.'), h('button.btn.primary', { type: 'button', onclick: finishAll }, 'Try again')));
      });
    }

    /* ---------- recording: exam conditions ---------- */
    function examAudio() {
      if (live.audioDone) { startClock(); return; }
      var cover = h('div.cover'); shell.appendChild(cover); ui.main.setAttribute('inert', '');
      var hide = function () { cover.remove(); ui.main.removeAttribute('inert'); };
      var say = function (kids) { U.clear(cover).appendChild(h('div.cover-card', kids)); var b = cover.querySelector('button'); if (b) b.focus(); };
      var ask = function (again) {
        say([U.icon('volume'), h('p', again ? 'The recording was stopped. It will go on from the place where it stopped.' : 'You will be listening to an audio clip during this test. You will not be permitted to pause or rewind the audio while answering the questions.'),
          h('p', 'To continue, click Play.'),
          h('button.btn.primary.big', { type: 'button', onclick: function () {
            player.lock(true);
            player.play().then(function () { if (!dead) { hide(); startClock(); showTime(); } }).catch(function () { say([h('p', 'The browser could not start the recording.'), retry()]); });
          } }, U.icon('play'), 'Play')]);
      };
      var retry = function () { return h('button.btn.primary', { type: 'button', onclick: load }, 'Try again'); };
      var noAudio = function () { return h('button.btn', { type: 'button', onclick: function () { if (player) { player.destroy(); player = null; } hide(); startClock(); } }, 'Continue without the recording'); };
      var wire = function () {
        player.on.end = function () { live.audioDone = true; live.left = CHECK_TIME; saveNow(); showTime(); U.toast('The recording has ended. You have 2 minutes to check your answers.', 'warn'); };
        player.on.interrupted = function () { clearInterval(tickT); saveNow(); if (!cover.isConnected) shell.appendChild(cover); ui.main.setAttribute('inert', ''); ask(true); };
        player.on.error = function () { clearInterval(tickT); if (!cover.isConnected) shell.appendChild(cover); say([h('p', 'There was a problem with the recording.'), retry(), noAudio()]); };
        if (live.audioPos) player.seek(live.audioPos);
        ask(!!live.audioPos);
      };
      function load() {
        var at = live.audioPos, t = h('p', 'Loading the recording\u2026');
        say([t]);
        loadAudio(function (v) { t.textContent = 'Loading the recording\u2026 ' + Math.round(v * 100) + '%'; }).then(function (p) {
          if (dead) return; live.audioPos = at;
          if (p) wire(); else { hide(); startClock(); U.toast('This test has no recording. Play it on another device.', 'warn'); }
        }).catch(function () { if (!dead) say([h('p', 'The recording could not be loaded. Check your connection and try again.'), retry(), noAudio()]); });
      }
      if (player) wire(); else load();
    }

    /* ---------- recording: practice and review ---------- */
    function practiceAudio() {
      var bar = ui.bar, draw = function () {
        var play = h('button.tool', { type: 'button', 'aria-label': 'Play', onclick: function () { if (player.playing()) player.pause(); else player.play().catch(function () { U.toast('The browser could not start the recording.', 'bad'); }); } }, U.icon('play'));
        var pos = h('input.seek', { type: 'range', min: 0, max: Math.max(1, player.duration), step: .1, value: player.position(), 'aria-label': 'Position in the recording' }), now = h('span.tm'), drag = false;
        var upd = function () { if (!drag) pos.value = player.position(); var t = U.clock(drag ? +pos.value : player.position()) + ' / ' + U.clock(player.duration); if (now.textContent !== t) now.textContent = t; };
        pos.addEventListener('input', function () { drag = true; upd(); });
        pos.addEventListener('change', function () { drag = false; player.seek(+pos.value); });
        var jump = function (d) { return h('button.btn.small', { type: 'button', onclick: function () { player.seek(player.position() + d); } }, (d > 0 ? '+' : '\u2212') + Math.abs(d) + ' s'); };
        var speed = h('select', { 'aria-label': 'Speed', onchange: function () { player.speed(+speed.value); } }, [.75, .9, 1, 1.15, 1.25, 1.5].map(function (v) { return h('option', { value: v, selected: v === 1 }, v + '\u00d7'); }));
        var tracks = player.tracks.length > 1 ? h('div.tracks', player.tracks.map(function (t) { return h('button.btn.small', { type: 'button', onclick: function () { player.seek(t.start); player.play().catch(function () {}); } }, t.label); })) : null;
        U.clear(bar); [play, jump(-5), jump(5), pos, now, speed, tracks].forEach(function (x) { if (x) bar.appendChild(x); });
        player.on.time = function () { upd(); };
        player.on.state = function () { var on = player.playing(); U.clear(play).appendChild(U.icon(on ? 'pause' : 'play')); play.setAttribute('aria-label', on ? 'Pause' : 'Play'); upd(); };
        player.on.error = function () { U.toast('There was a problem with the recording.', 'bad'); };
        upd();
      };
      var load = function () {
        var t = h('span', 'Loading the recording\u2026'); U.clear(bar).appendChild(t);
        loadAudio(function (v) { t.textContent = 'Loading the recording\u2026 ' + Math.round(v * 100) + '%'; }).then(function (p) {
          if (dead) return;
          if (!p) { bar.remove(); return; }
          if (!review && live.audioPos) player.seek(live.audioPos);
          draw();
        }).catch(function () { if (dead) return; U.clear(bar); bar.appendChild(h('span', 'The recording could not be loaded.')); bar.appendChild(h('button.btn.small', { type: 'button', onclick: load }, 'Try again')); });
      };
      if (player) draw(); else load();
    }

    return function destroy() {
      if (!dead) saveNow();
      save.cancel(); if (persistReview) persistReview.flush();
      dead = dead || 1; clearInterval(tickT); if (abort) abort.abort();
      if (hl) hl.destroy(); if (player) { player.destroy(); player = null; }
      DnD.reset();
      document.removeEventListener('visibilitychange', onHide); global.removeEventListener('pagehide', saveNow);
      if (document.fullscreenElement && !/^#\/(exam|review)\//.test(location.hash)) document.exitFullscreen().catch(function () {});
    };
  }

  global.ExamView = { open: open, audioFiles: audioFiles };
})(window);
