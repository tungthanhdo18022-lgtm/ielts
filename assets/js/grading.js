/* G: answer checking and band scores. */
(function (global) {
  'use strict';

  function norm(s) {
    return String(s == null ? '' : s).normalize('NFKC').toLowerCase()
      .replace(/[\u2018\u2019\u02bc`´]/g, "'").replace(/[\u201c\u201d]/g, '"')
      .replace(/[\u2010-\u2015-]/g, ' ')
      .replace(/(\d),(?=\d{3}\b)/g, '$1')
      .replace(/(\d)\s*:\s*(?=\d)/g, '$1.')
      .replace(/\b([ap])\.\s?m\b\.?/g, '$1m')
      .replace(/(\d)\s+(am|pm|%|km|kg|cm|mm|m|g|°c)(?![a-z])/g, '$1$2')
      .replace(/([£$€])\s+/g, '$1')
      .replace(/[.,;!?"]+(\s|$)/g, '$1')
      .replace(/\s+/g, ' ').trim();
  }

  /* "(the) harbour" accepts "harbour" and "the harbour". */
  function expand(a) {
    var m = a.match(/^([\s\S]*?)\(([^()]*)\)([\s\S]*)$/);
    if (!m) return [a];
    return expand(m[3]).reduce(function (all, tail) { return all.concat([m[1] + tail, m[1] + m[2] + tail]); }, []);
  }

  function correct(q, given) {
    if (given == null || given === '') return false;
    if (q.type === 'gap' || q.type === 'short') {
      var g = norm(given);
      return !!g && q.answers.some(function (a) { return expand(a).some(function (x) { return norm(x) === g; }); });
    }
    return q.answers.indexOf(given) >= 0;
  }

  function gradeSection(parsed, answers) {
    var rows = global.P.questions(parsed).map(function (q) {
      var given = (answers || {})[q.n];
      return { n: q.n, part: q.part, type: q.type, given: given == null ? '' : given, answers: q.answers, ok: correct(q, given), multi: !!q.multi };
    });
    var right = rows.filter(function (r) { return r.ok; }).length;
    return { rows: rows, right: right, total: rows.length };
  }

  /* Raw score → band. IELTS adjusts the boundaries slightly for every test, so these are the usual published averages. */
  var TABLE = {
    listening: [[39, 9], [37, 8.5], [35, 8], [32, 7.5], [30, 7], [26, 6.5], [23, 6], [18, 5.5], [16, 5], [13, 4.5], [10, 4], [8, 3.5], [6, 3], [4, 2.5], [2, 2], [1, 1]],
    academic: [[39, 9], [37, 8.5], [35, 8], [33, 7.5], [30, 7], [27, 6.5], [23, 6], [19, 5.5], [15, 5], [13, 4.5], [10, 4], [8, 3.5], [6, 3], [4, 2.5], [2, 2], [1, 1]],
    general: [[40, 9], [39, 8.5], [37, 8], [36, 7.5], [34, 7], [32, 6.5], [30, 6], [27, 5.5], [23, 5], [19, 4.5], [15, 4], [12, 3.5], [9, 3], [6, 2.5], [3, 2], [1, 1]]
  };
  function band(skill, kind, right, total) {
    if (!total) return null;
    var raw = total === 40 ? right : Math.round(right / total * 40);
    var t = TABLE[skill === 'listening' ? 'listening' : (kind === 'general' ? 'general' : 'academic')];
    for (var i = 0; i < t.length; i++) if (raw >= t[i][0]) return t[i][1];
    return 0;
  }

  /* IELTS rounds the average to the nearest half band; .25 and .75 go up. */
  function roundBand(x) { return Math.floor(x * 2 + 0.5) / 2; }
  function overall(bands) {
    bands = bands.filter(function (b) { return typeof b === 'number'; });
    return bands.length ? roundBand(bands.reduce(function (a, b) { return a + b; }, 0) / bands.length) : null;
  }
  /* Task 2 counts twice as much as Task 1. */
  function writingBand(marks) {
    var avg = (marks || []).map(function (m) {
      var v = (m || []).filter(function (x) { return typeof x === 'number'; });
      return v.length === 4 ? v.reduce(function (a, b) { return a + b; }, 0) / 4 : null;
    });
    if (!avg.length || avg.some(function (x) { return x == null; })) return null;
    return roundBand(avg.length === 2 ? (avg[0] + 2 * avg[1]) / 3 : avg.reduce(function (a, b) { return a + b; }, 0) / avg.length);
  }

  global.G = { norm: norm, expand: expand, correct: correct, gradeSection: gradeSection, band: band, overall: overall, roundBand: roundBand, writingBand: writingBand };
})(typeof window === 'undefined' ? globalThis : window);
