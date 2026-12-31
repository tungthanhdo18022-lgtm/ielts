// Checks of the test format, the marking rules and the published data. Run: node --test test/unit.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm'; import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), ctx = vm.createContext({ console });
for (const f of ['evidence', 'parser', 'grading', 'estimate', 'marker']) vm.runInContext(fs.readFileSync(path.join(root, `assets/js/${f}.js`), 'utf8'), ctx);
const { P, G, MK, EST } = ctx, plain = (x) => JSON.parse(JSON.stringify(x)), part = (s) => P.parsePart(s, 1), gap = (...a) => ({ type: 'gap', answers: a });

test('gap answers: spelling variants', () => {
  assert.ok(G.correct(gap('Monday / Mon'.split(' / ')[0], 'Mon'), ' monday ')); assert.ok(G.correct(gap('(the) library'), 'library')); assert.ok(G.correct(gap('(the) library'), 'The Library.')); assert.ok(G.correct(gap('6.45'), '6:45')); assert.ok(G.correct(gap('1,500'), '1500'));
  assert.ok(G.correct(gap('children’s'), "children's")); assert.ok(G.correct(gap('well-being'), 'well being')); assert.ok(!G.correct(gap('library'), 'libary')); assert.ok(!G.correct(gap('library'), '   ')); assert.ok(!G.correct(gap('library'), undefined));
});
test('questions are numbered in order and keep their answers', () => {
  const p = part('@gap\nWrite.\n---\n- a [[one]] b [[two / 2]]\n\n@multi\nChoose.\n---\n? Which?\n*A. x\nB. y\n*C. z\n\n@tfng\nSay.\n---\n? True thing. => TRUE\n>> 5. because');
  assert.equal(p.count, 5); assert.deepEqual(plain(p.issues), []); assert.deepEqual(p.groups.flatMap((g) => g.questions.map((q) => q.n)).join(), '1,2,3,4,5'); assert.deepEqual(plain(p.groups[0].questions[1].answers), ['two', '2']); assert.match(p.groups[2].questions[0].explain, /because/);
});
test('mistakes in a test are reported', () => {
  assert.ok(part('@tfng\nSay.\n---\n? Something. => MAYBE').issues.length); assert.ok(part('@mcq\nChoose.\n---\n? What?\nA. x\nB. y').issues.length); assert.ok(part('@match\nMatch.\n---\nA. x\nB. y\n? thing => D').issues.length);
});
test('text from a test cannot run as code', () => {
  const p = part('@gap\n<img src=x onerror=alert(1)>\n---\n<script>alert(1)</script> [[a]] ![x](javascript:alert(1))'), all = JSON.stringify(p); assert.ok(!/<script|<img src=x/i.test(all)); assert.ok(!/src=\\?"javascript/i.test(all)); assert.ok(!/<b onclick/i.test(P.markdown('<b onclick=1>x</b>')));
});
test('band scores', () => {
  for (const [s, k, n, b] of [['listening', 'academic', 40, 9], ['listening', 'academic', 30, 7], ['listening', 'academic', 23, 6], ['reading', 'academic', 30, 7], ['reading', 'academic', 23, 6], ['reading', 'general', 34, 7], ['reading', 'general', 30, 6], ['reading', 'academic', 0, 0]]) assert.equal(G.band(s, k, n, 40), b);
  assert.equal(G.overall([6.5, 6.5, 5]), 6); assert.equal(G.overall([6.5, 6.5, 5.5]), 6); assert.equal(G.overall([6.5, 7, 6.5]), 6.5); assert.equal(G.roundBand(6.25), 6.5); assert.equal(G.roundBand(6.75), 7); assert.equal(G.writingBand([[6, 6, 6, 6], [7, 7, 7, 7]]), 6.5); assert.equal(G.writingBand([[6, 6, 6, null], [7, 7, 7, 7]]), null);
});
test('every published test is complete and its files exist', () => {
  const m = JSON.parse(fs.readFileSync(path.join(root, 'data/manifest.json'), 'utf8')); assert.ok(m.tests.length);
  for (const row of m.tests) {
    const t = JSON.parse(fs.readFileSync(path.join(root, `data/tests/${row.id}.json`), 'utf8')); assert.equal(t.id, row.id); assert.equal(t.title, row.title);
    for (const s of ['listening', 'reading']) { const parts = t[s] ? P.parseSection(t[s]) : [], n = parts.reduce((a, p) => a + p.count, 0); assert.equal(n, row[s] || 0, `${row.id} ${s}`); assert.deepEqual(plain(parts.flatMap((p) => p.issues)), [], row.id); }
    for (const [name, f] of Object.entries(t.media || {})) { const files = f.chunks ? Array.from({ length: f.chunks }, (_, i) => `${f.path}.${String(i).padStart(3, '0')}`) : [f.path]; assert.equal(files.reduce((a, x) => a + fs.statSync(path.join(root, x)).size, 0), f.size, name); }
  }
});
test('AI marking: limits, copied words and the middle of several markings', () => {
  const words = (n) => Array.from({ length: n }, (_, i) => 'word' + i).join(' '), job = (t, essay) => ({ task: t, question: 'Some people say that big cities are bad places to live. Do you agree?', essay, minWords: t === 2 ? 250 : 150 });
  const raw = (b, o = {}) => ({ checks: { parts: [], overview: 'clear', paragraphs: 'clear', ...o.checks }, errors: [], sentences: 10, error_sentences: o.bad || 0, improve: [], summary: '', criteria: Object.fromEntries(MK.KEYS.map((k, i) => [k, { evidence: '', above: '', band: b[i] }])) });
  const bands = (r, j) => MK.KEYS.map((k) => MK.review(r, j).bands[k]).join();
  assert.equal(bands(raw([8, 8, 8, 8]), job(2, words(260))), '8,8,8,8'); assert.equal(bands(raw([8, 8, 8, 8]), job(2, words(20))), '1,1,1,1'); assert.equal(bands(raw([7, 7, 7, 7]), job(2, words(150))), '4,7,7,7');
  assert.equal(bands(raw([7, 7, 7, 7], { checks: { overview: 'missing' } }), job(1, words(160))), '5,7,7,7'); assert.equal(bands(raw([7, 7, 7, 7], { checks: { paragraphs: 'none' } }), job(1, words(160))), '7,7,7,7'); assert.equal(bands(raw([7, 7, 7, 7], { checks: { paragraphs: 'none' } }), job(2, words(260))), '7,5,7,7');
  assert.equal(bands(raw([7, 7, 7, 9], { bad: 8 }), job(2, words(260))), '7,7,7,6'); assert.throws(() => MK.review({}, job(2, 'x'))); assert.equal(MK.copied('Some people say that big cities are bad places to live. I agree.', job(2).question), 11);
  const j = job(2, words(260)), m = MK.join([[5, 6, 6, 7], [6, 6, 7, 7], [6, 7, 6, 7]].map((b) => MK.review(raw(b), j))); assert.equal(MK.KEYS.map((k) => m.bands[k]).join(), '6,6,6,7'); assert.equal(m.band, 6.5);
});
test('quick estimate: better writing gets a higher band; nonsense gets none', () => {
  const read = (f) => fs.readFileSync(path.join(root, 'assets/marker', f), 'utf8'), d = { words: EST.unpack(read('words.txt')), model: JSON.parse(read('model.json')) }, q = 'Do you agree?';
  const weak = 'I think is good. People is go city for work. It have many car and bad. I like city. '.repeat(3), strong = JSON.parse(fs.readFileSync(path.join(root, 'data/tests/reading-vol10-01.json'), 'utf8')).reading.parts[0].content.replace(/[^A-Za-z.,;\n ]/g, ' ').slice(400, 2300);
  assert.ok(EST.estimate(strong, q, 2, d).band > (EST.estimate(weak, q, 2, d) || { band: 3 }).band); assert.equal(EST.estimate('word '.repeat(300), q, 2, d), null); assert.equal(EST.estimate(strong, q, 1, d), null);
});
