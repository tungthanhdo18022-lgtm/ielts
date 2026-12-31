/* A complete test (Listening, Reading, Writing) that only the browser tests use. It is not part of the website. */
const fs = require('fs'), path = require('path'), vm = require('vm');
module.exports = (audio) => {
  const read = (f) => fs.readFileSync(path.join(__dirname, f)), ctx = vm.createContext({ console });
  for (const f of ['evidence', 'parser']) vm.runInContext(fs.readFileSync(path.join(__dirname, `../../assets/js/${f}.js`), 'utf8'), ctx);
  const P = ctx.P, id = 'sample', t = P.parseBundle(read('demo.txt').toString()), script = read('listening.txt').toString().split(/^== PART \d+\n/m).slice(1), stamp = Date.UTC(2026, 11, 31);
  t.listening.audio = 'listening.wav'; t.listening.parts.forEach((p, i) => { p.transcript = script[i].split('\n').filter((l) => l && !/^\[pause/.test(l) && !/^N: /.test(l)).join('\n'); });
  const files = { 'listening.wav': audio, 'map.svg': read('map.svg'), 'chart.svg': read('chart.svg') }, media = {}, out = {};
  for (const f in files) { media[f] = { type: /svg$/.test(f) ? 'image/svg+xml' : 'audio/wav', size: files[f].length, rev: files[f].length, path: `media/${id}/${f}` }; out[media[f].path] = files[f]; }
  const count = (s) => P.parseSection(s).reduce((a, p) => { if (p.issues.length) throw new Error(JSON.stringify(p.issues)); return a + p.count; }, 0), head = { id, title: t.title, kind: t.kind, desc: t.desc, createdAt: stamp, updatedAt: stamp };
  out[`data/tests/${id}.json`] = Buffer.from(JSON.stringify({ v: 1, ...head, publishedAt: stamp, media, listening: t.listening, reading: t.reading, writing: t.writing }));
  out['data/manifest.json'] = Buffer.from(JSON.stringify({ tests: [{ ...head, listening: count(t.listening), reading: count(t.reading), writing: t.writing.parts.length }] }));
  return out;
};
