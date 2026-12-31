/* Store: published tests (files in this repository), local tests, recordings and attempts (IndexedDB). */
(function (global) {
  'use strict';
  var DB = 'ielts-mock', opening = null, memory = null;
  var manifest = null;

  function openDB() {
    if (opening) return opening;
    opening = new Promise(function (resolve) {
      var fallback = function () {
        /* Private windows may refuse IndexedDB: keep working, but only until the tab is closed. */
        if (!memory) memory = { tests: {}, media: {}, attempts: {} };
        resolve(null);
      };
      try {
        var r = indexedDB.open(DB, 1);
        r.onupgradeneeded = function () {
          r.result.createObjectStore('tests', { keyPath: 'id' });
          r.result.createObjectStore('media');
          r.result.createObjectStore('attempts', { keyPath: 'id' });
        };
        r.onsuccess = function () {
          r.result.onversionchange = function () { r.result.close(); opening = null; };
          r.result.onclose = function () { opening = null; };
          resolve(r.result);
        };
        r.onerror = fallback;
      } catch (e) { fallback(); }
    });
    return opening;
  }

  function run(store, mode, work) {
    return openDB().then(function (db) {
      if (!db) return work(null, memory[store]);
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(store, mode), req = work(tx.objectStore(store));
        tx.oncomplete = function () { resolve(req && req.result); };
        tx.onerror = tx.onabort = function () { reject(tx.error || new Error('IndexedDB')); };
      });
    });
  }
  var get = function (s, k) { return run(s, 'readonly', function (o, m) { return o ? o.get(k) : m[k]; }); };
  var all = function (s) { return run(s, 'readonly', function (o, m) { return o ? o.getAll() : Object.keys(m).map(function (k) { return m[k]; }); }); };
  var put = function (s, v, k) { return run(s, 'readwrite', function (o, m) { if (o) return k == null ? o.put(v) : o.put(v, k); m[k == null ? v.id : k] = v; }); };
  var del = function (s, k) { return run(s, 'readwrite', function (o, m) { if (o) return o.delete(k); delete m[k]; }); };

  /* ---------- tests ---------- */
  function fetchJSON(url) {
    return fetch(url, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  function loadManifest(force) {
    if (manifest && !force) return Promise.resolve(manifest);
    return fetchJSON('data/manifest.json').then(function (m) { manifest = m && Array.isArray(m.tests) ? m : { tests: [] }; return manifest; });
  }
  function summary(t) {
    var count = function (s) { return s && s.parts && s.parts.length ? global.P.parseSection(s).reduce(function (a, p) { return a + p.count; }, 0) : 0; };
    return { id: t.id, title: t.title || 'Untitled test', kind: t.kind || 'academic', desc: t.desc || '', updatedAt: t.updatedAt || 0, createdAt: t.createdAt || t.updatedAt || 0,
      listening: count(t.listening), reading: count(t.reading), writing: ((t.writing || {}).parts || []).filter(function (p) { return (p.prompt || '').trim(); }).length };
  }
  /* Published and local tests in one list; for the same id the newer copy wins. */
  function list() {
    var offline = false;
    return Promise.all([loadManifest().catch(function () { offline = true; return { tests: [] }; }), all('tests')]).then(function (r) {
      var by = {};
      r[0].tests.forEach(function (t) { by[t.id] = Object.assign({}, t, { published: true }); });
      r[1].forEach(function (t) {
        var pub = by[t.id];
        if (!pub || (t.updatedAt || 0) >= (pub.updatedAt || 0)) by[t.id] = Object.assign(summary(t), { local: true, published: !!pub, changed: !!pub && t.updatedAt > pub.updatedAt, waiting: !pub && t.publishedAt === t.updatedAt });
      });
      var out = Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return (b.createdAt || b.updatedAt || 0) - (a.createdAt || a.updatedAt || 0); });
      out.offline = offline;
      return out;
    });
  }
  function getTest(id) {
    return Promise.all([get('tests', id), loadManifest().catch(function () { return { tests: [] }; })]).then(function (r) {
      var pub = r[1].tests.filter(function (t) { return t.id === id; })[0];
      if (r[0] && (!pub || (r[0].updatedAt || 0) >= (pub.updatedAt || 0))) return r[0];
      if (!pub) return null;
      return fetchJSON('data/tests/' + encodeURIComponent(id) + '.json?v=' + (pub.updatedAt || 0)).catch(function (e) { if (r[0]) return r[0]; throw e; });
    });
  }
  function saveTest(t) { return put('tests', t); }
  function deleteTest(id) {
    return openDB().then(function (db) {
      if (!db) { delete memory.tests[id]; Object.keys(memory.media).forEach(function (k) { if (k.indexOf(id + '/') === 0) delete memory.media[k]; }); return; }
      return new Promise(function (ok, no) {
        var tx = db.transaction(['tests', 'media'], 'readwrite');
        tx.objectStore('tests').delete(id);
        tx.objectStore('media').delete(IDBKeyRange.bound(id + '/', id + '/\uffff'));
        tx.oncomplete = function () { ok(); }; tx.onerror = tx.onabort = function () { no(tx.error); };
      });
    });
  }

  /* ---------- recordings and images ----------
     Kept as ArrayBuffers: Safari has a history of losing Blobs stored in IndexedDB. */
  function putMedia(testId, name, blob, rev) {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
    return new Response(blob).arrayBuffer().then(function (buf) {
      return put('media', { buf: buf, type: blob.type || 'application/octet-stream', rev: rev }, testId + '/' + name);
    });
  }
  function localMedia(testId, name, rev) {
    return get('media', testId + '/' + name).then(function (m) {
      return m && (rev == null || m.rev === rev) ? new Blob([m.buf], { type: m.type }) : null;
    });
  }
  function delMedia(testId, name) { return del('media', testId + '/' + name); }

  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function fetchFile(url, onBytes, signal, tries) {
    var ctl = new AbortController(), timer = null, got = 0;
    var alive = function () { clearTimeout(timer); timer = setTimeout(function () { ctl.abort(); }, 30000); };
    var stop = function () { ctl.abort(); };
    if (signal) { if (signal.aborted) return Promise.reject(new Error('aborted')); signal.addEventListener('abort', stop); }
    alive();
    return fetch(url, { signal: ctl.signal }).then(function (r) {
      if (!r.ok) { var e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
      if (!r.body || !r.body.getReader) return r.blob();
      var reader = r.body.getReader(), parts = [];
      return (function pump() {
        return reader.read().then(function (x) {
          if (x.done) return new Blob(parts);
          alive(); parts.push(x.value); got += x.value.length; onBytes(x.value.length); return pump();
        });
      })();
    }).then(function (b) { done(); return b; }, function (e) {
      done();
      if ((signal && signal.aborted) || tries <= 1 || e.status === 404) throw e;
      onBytes(-got);
      return wait(1200).then(function () { return fetchFile(url, onBytes, signal, tries - 1); });
    });
    function done() { clearTimeout(timer); if (signal) signal.removeEventListener('abort', stop); }
  }

  /* The whole file is downloaded before it is played, so a slow connection can never interrupt a recording. */
  function mediaBlob(test, name, onProgress, signal) {
    var m = (test.media || {})[name];
    if (!m) return Promise.reject(new Error('missing'));
    return localMedia(test.id, name, m.rev).catch(function () { return null; }).then(function (b) {
      if (b) { if (onProgress) onProgress(1); return b; }
      if (!m.path) throw new Error('missing');
      var urls = [];
      if (m.chunks) for (var i = 0; i < m.chunks; i++) urls.push(m.path + '.' + ('00' + i).slice(-3)); else urls.push(m.path);
      var got = 0, tell = function (n) { got += n; if (onProgress && m.size) onProgress(Math.min(1, got / m.size)); };
      return urls.reduce(function (p, u) {
        return p.then(function (parts) { return fetchFile(u + '?v=' + m.rev, tell, signal, 3).then(function (x) { parts.push(x); return parts; }); });
      }, Promise.resolve([])).then(function (parts) { return new Blob(parts, { type: m.type }); });
    });
  }

  /* Fills <img data-media="name"> inside root. */
  var imageURLs = {};
  function images(root, test) {
    root.querySelectorAll('img[data-media]').forEach(function (img) {
      var name = img.getAttribute('data-media'); img.removeAttribute('data-media');
      if (/^(https:|data:image\/)/i.test(name)) { img.src = name; return; }
      var m = (test.media || {})[name];
      var missing = function () { img.classList.add('missing'); img.alt = 'Image not found: ' + name; };
      if (!m) return missing();
      var key = test.id + '/' + name + '@' + m.rev;
      if (imageURLs[key]) { img.src = imageURLs[key]; return; }
      localMedia(test.id, name, m.rev).catch(function () { return null; }).then(function (b) {
        if (b) img.src = imageURLs[key] = URL.createObjectURL(b);
        else if (m.path) { img.onerror = missing; img.src = m.path + '?v=' + m.rev; }
        else missing();
      });
    });
  }

  /* ---------- attempts ----------
     The record (with a copy of the test) is in IndexedDB; the part that changes every second is in localStorage. */
  function lsGet(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) { /* storage blocked */ } }
  var LIVE = 'ielts.live.';
  /* A half-written test can still be taken: parts without questions are left out. */
  function clean(test) {
    var t = JSON.parse(JSON.stringify(test));
    ['listening', 'reading'].forEach(function (s) { if (t[s] && t[s].parts) t[s].parts = t[s].parts.filter(function (p) { return global.P.parsePart(p.content, 1).count; }); });
    if (t.writing && t.writing.parts) {
      t.writing.minutes = writingMinutes(t);
      t.writing.parts.forEach(function (p, i) { p.task = p.task || i + 1; });
      t.writing.parts = t.writing.parts.filter(function (p) { return (p.prompt || '').trim(); });
    }
    return t;
  }
  /* A test with only one of the two tasks gets the time recommended for that task. */
  function writingMinutes(t) {
    var w = t.writing || {}, m = +w.minutes || 60, on = (w.parts || []).map(function (p, i) { return (p.prompt || '').trim() ? p.task || i + 1 : 0; }).filter(Boolean);
    return m === 60 && on.length === 1 ? (on[0] === 1 ? 20 : 40) : m;
  }
  function createAttempt(test, skills, mode) {
    test = clean(test);
    var a = { id: global.U.uid('a'), test: test, testId: test.id, title: test.title, kind: test.kind, skills: skills, mode: mode, status: 'open', startedAt: Date.now() };
    return put('attempts', a).then(function () { return a; });
  }
  function getAttempt(id) {
    return get('attempts', id).then(function (a) { if (a && a.status === 'open') a.live = lsGet(LIVE + id) || a.live || null; return a || null; });
  }
  function saveLive(id, live) { return lsSet(LIVE + id, live); }
  function finishAttempt(a) {
    return put('attempts', a).then(function () { lsDel(LIVE + a.id); });
  }
  function deleteAttempt(id) { lsDel(LIVE + id); return del('attempts', id); }
  function attempts() {
    return all('attempts').then(function (l) { return l.sort(function (a, b) { return (b.finishedAt || b.startedAt) - (a.finishedAt || a.startedAt); }); });
  }

  global.Store = { writingMinutes: writingMinutes,
    list: list, getTest: getTest, saveTest: saveTest, deleteTest: deleteTest, localTests: function () { return all('tests'); }, localTest: function (id) { return get('tests', id); },
    loadManifest: loadManifest, summary: summary,
    putMedia: putMedia, localMedia: localMedia, delMedia: delMedia, mediaBlob: mediaBlob, images: images,
    createAttempt: createAttempt, getAttempt: getAttempt, putAttempt: function (a) { return put('attempts', a); }, saveLive: saveLive, finishAttempt: finishAttempt, deleteAttempt: deleteAttempt, attempts: attempts,
    get: lsGet, set: lsSet, del: lsDel, persistent: function () { return openDB().then(function (db) { return !!db; }); }
  };
})(window);
