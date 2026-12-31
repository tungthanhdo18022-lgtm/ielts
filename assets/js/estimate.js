/* EST: a quick band estimate that runs in the browser without AI. It measures 27 things about the text (length, range
   of words, unknown words, sentences, links ...) and puts them through a model fitted on 712 Task 2 essays with a human band.
   (For Task 1 the same method was hardly better than a guess, so there is no quick estimate for it.)
   It does not understand the text, so it is a rough guide only. Data: assets/marker/words.txt and model.json. */
(function (global) {
  'use strict';
  var LINK = /\b(however|therefore|moreover|furthermore|in addition|for example|for instance|on the other hand|in contrast|whereas|while|although|though|despite|consequently|as a result|nevertheless|nonetheless|firstly|secondly|finally|in conclusion|to conclude|overall|besides|thus|hence|similarly|by contrast|compared)\b/g;
  var SUB = /\b(which|who|whom|whose|that|because|although|though|while|whereas|if|when|unless|since|where|after|before|until|as)\b/g;
  var count = function (re, s) { return (s.match(re) || []).length; };
  var mean = function (a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : 0; };
  var uniq = function (a) { return Array.from(new Set(a)); };

  /* words.txt: one line per level, "level:" and then the sorted words, each as <shared letters with the word before, base 36><rest>, split by commas */
  function unpack(text) {
    var lev = new Map();
    text.trim().split('\n').forEach(function (line) {
      var at = line.indexOf(':'), l = +line.slice(0, at), prev = '';
      line.slice(at + 1).split(',').forEach(function (x) { prev = prev.slice(0, parseInt(x[0], 36)) + x.slice(1); lev.set(prev, l); });
    });
    return lev;
  }
  function measure(essay, question, task, lev) {
    var e = String(essay || '').replace(/[\u2018\u2019]/g, "'").trim(), low = e.toLowerCase(), w = low.match(/[a-z]+(?:'[a-z]+)?/g) || [], n = Math.max(1, w.length);
    var paras = e.split(/\n\s*\n|\n/).filter(function (p) { return p.trim().split(/\s+/).length > 3; }), sents = e.split(/(?<=[.!?])\s+|\n+/).filter(function (s) { return s.trim().split(/\s+/).length > 1; });
    var sl = sents.length ? sents.map(function (s) { return s.trim().split(/\s+/).length; }) : [0], q = new Set(String(question || '').toLowerCase().match(/[a-z]+/g) || []);
    var oov = (e.match(/[A-Za-z]+(?:'[a-z]+)?/g) || []).filter(function (v) { return v === v.toLowerCase() && v.length > 2 && !lev.has(v) && !lev.has(v.replace(/'(s|t|re|ve|ll|d|m)$/, '')) && !q.has(v); });
    var L = w.map(function (v) { return lev.get(v.replace(/'s$/, '')) || 0; }), min = task === 2 ? 250 : 150, i, win = [];
    for (i = 0; i < Math.max(1, n - 49); i += 5) win.push(uniq(w.slice(i, i + 50)).length / 50);
    var ttr = n > 50 ? mean(win) : uniq(w).length / n, avg = mean(sl), per = function (c) { return c / n * 100; };
    var f = [Math.min(n, 450) / min, Math.min(1, n / min), per(oov.length), uniq(oov).length, uniq(w).length / Math.sqrt(n), ttr, mean(w.map(function (v) { return v.length; })),
      mean(L.map(function (l) { return +(l >= 35); })), mean(L.map(function (l) { return +(l >= 20); })), mean(w.map(function (v) { return +(v.length > 7); })), uniq(w.filter(function (_, k) { return L[k] >= 35; })).length,
      avg, Math.sqrt(mean(sl.map(function (x) { return (x - avg) * (x - avg); }))), sents.length, Math.min(paras.length, 7), uniq(low.match(LINK) || []).length, per(count(LINK, low)), per(count(SUB, low)),
      per(count(/,/g, low)), per(count(/[;:]/g, e)), per(count(/(?<=[.!?] )[a-z]|(?<=[.!?])[A-Za-z]| i | ,|\s\./g, e)), per(count(/\b\w+'(t|re|ve|ll|m)\b/g, low)), w.filter(function (v) { return !q.has(v); }).length / n,
      per(count(/\b(a lot of|lots of|very|good|bad|thing|things|big|nowadays|get|really)\b/g, low)), per(count(/\d/g, e)), per(count(/\b(the|a|an)\b/g, low)), per(count(/\b(have|has|had|been|being|would|could|might)\b/g, low))];
    return { f: f, words: w.length, unknown: uniq(oov), ttr: ttr };
  }
  /* model: {tasks: {1|2: {base, rate, trees: [[feature, limit, left, right, value], …], ridge: {mean, sd, w, b}, mae}}} */
  function predict(m, f) {
    var g = m.base; m.trees.forEach(function (t) { var i = 0; while (t[i][0] >= 0) i = f[t[i][0]] <= t[i][1] ? t[i][2] : t[i][3]; g += m.rate * t[i][4]; });
    var r = m.ridge.b; f.forEach(function (x, i) { r += (x - m.ridge.mean[i]) / m.ridge.sd[i] * m.ridge.w[i]; });
    return (g + r) / 2;
  }
  function estimate(essay, question, task, data) {
    var x = measure(essay, question, task, data.words), m = data.model.tasks[task];
    if (!m) return null;
    if (x.words < 60 || x.f[2] > 25 || x.ttr < .35) return null; /* too short, not English, or the same words again and again */
    return { band: Math.max(3, Math.min(9, Math.round(predict(m, x.f) * 2) / 2)), mae: m.mae, words: x.words };
  }
  var loading;
  function load() {
    return loading || (loading = Promise.all(['words.txt', 'model.json'].map(function (f) { return fetch('assets/marker/' + f + '?v=' + global.APP.version).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return f === 'words.txt' ? r.text() : r.json(); }); }))
      .then(function (r) { return { words: unpack(r[0]), model: r[1] }; }).catch(function (e) { loading = null; throw e; }));
  }
  global.EST = { unpack: unpack, measure: measure, predict: predict, estimate: estimate, load: load };
})(typeof window === 'undefined' ? globalThis : window);
