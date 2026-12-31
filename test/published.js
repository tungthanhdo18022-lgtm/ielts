/* Takes every published test in a real browser: all answers, the marks, the explanation of every question and the place that holds the answer.
   Run: SHOTS=<folder> node test/published.js [part of a title, practice, or a range of Practice numbers such as 1-20] */
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert/strict'); const { solve, finish, watch } = require('./solve.js');
const ROOT = path.join(__dirname, '..'), SHOTS = process.env.SHOTS, TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', mp3: 'audio/mpeg', jpg: 'image/jpeg' };
const server = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const URL0 = `http://127.0.0.1:${server.address().port}/`, only = process.argv[2] || '', errors = [], failed = [];
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true }); const all = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/manifest.json'))).tests, todo = all.filter((t) => only.split('|').some((x) => t.title.includes(x) || (t.practice && x === 'practice') || (/^\d+-\d+$/.test(x) && t.practice >= +x.split('-')[0] && t.practice <= +x.split('-')[1]))); const browser = await chromium.launch(), n = todo.length; let places = 0;
  const shot = (p, name) => SHOTS && p.screenshot({ path: path.join(SHOTS, name + '.png') });
  const N = (t) => t.listening || t.reading, home = await browser.newPage({ viewport: { width: 1366, height: 768 } }); watch(home, errors, 'home'); await home.goto(URL0); await home.waitForSelector('.card'); await shot(home, 'home'); assert.ok(!/writing/i.test(await home.textContent('body')));
  let listed = await home.locator('.card.test').count(); for (const h of await home.locator('.card.set, .practice-card').evaluateAll((l) => l.map((x) => x.getAttribute('href')))) { await home.goto(URL0 + h); await home.waitForSelector('.row'); listed += await home.locator('.row').count(); await shot(home, /practice/.test(h) ? 'practice' : 'set'); } assert.equal(listed, all.length, 'every test can be reached from the home page'); await home.close();
  const take = async (p, t, skill) => {
    await solve(p, skill, { onPart: async (i, pane) => { if (SHOTS) await shot(p, `${t.id}-p${i + 1}`); assert.equal(await pane.evaluate((e) => [...e.querySelectorAll('.pane')].filter((x) => x.scrollWidth > x.clientWidth + 1).length), 0, 'sideways scrolling'); } });
    assert.equal(await p.locator('.num:not(.done)').count(), 0); await finish(p); await p.waitForSelector('.bands'); assert.ok((await p.textContent('.band small')).startsWith(`${N(t)} of ${N(t)} `)); assert.equal(await p.textContent('.band b'), t.practice ? `${N(t)} / ${N(t)}` : '9.0');
    await p.goto(p.url().replace('#/result/', '#/review/') + `/${skill}/1`); await p.waitForSelector('[data-ex="1"][open]'); assert.equal(await p.locator('.ex-card').count(), N(t));
    for (let k = 1; k <= N(t); k++) {
      const card = p.locator(`[data-ex="${k}"]`), part = await card.evaluate((c) => [...document.querySelectorAll('.ex-main > *')].findIndex((x) => x.contains(c))); if (!(await card.isVisible())) await p.locator('.np-head').nth(part).click();
      if (await card.getAttribute('open') == null) await card.locator('summary').click(); await card.locator('.ex-where').click();
      const look = () => p.evaluate(() => { const m = [...document.querySelectorAll('mark.ev.key')].find((x) => x.offsetParent), v = m && m.closest('.pane').getBoundingClientRect(), b = m && m.getBoundingClientRect(); return { found: !!m, seen: !!m && b.top >= v.top - 1 && b.top <= v.bottom, top: m && Math.round(b.top), pane: m && [Math.round(v.top), Math.round(v.bottom)] }; });
      let r = await look(); for (let w = 0; w < 30 && !r.seen; w++) { await p.waitForTimeout(50); r = await look(); } const text = await card.textContent();
      assert.ok(r.found && r.seen, `question ${k}: the place is not on screen ${JSON.stringify(r)}`); for (const w of ['Dịch câu hỏi', 'Dịch chỗ chứa đáp án', 'Vì sao']) assert.ok(text.includes(w), `question ${k}: ${w}`); assert.ok(!text.includes('**'), `question ${k}: stray marks`); places++;
      if (SHOTS && [2, 18, 30, 38].includes(k)) await shot(p, `${t.id}-q${k}`);
    }
  };
  const run = async (t) => { const c = await browser.newContext({ viewport: { width: 1366, height: 768 } }); c.setDefaultTimeout(20000); const p = await c.newPage(); watch(p, errors, t.title);
    try { await p.goto(URL0 + '#/test/' + t.id); await p.waitForSelector('.testpage'); await p.click('.btn.big'); await p.waitForSelector('.intro-card'); const skill = t.listening ? 'listening' : 'reading';
      if (t.listening) { await p.waitForSelector('.audio-status .good', { timeout: 30000 }); await p.click('.intro-go button'); await p.click('.cover button'); await p.waitForSelector('.cover', { state: 'detached' }); } else { await p.click('.intro-go button'); await p.waitForSelector('.ex-nav'); }
      await take(p, t, skill); if (t.listening) { await p.waitForSelector('.playerbar .seek', { timeout: 20000 }); } }
    catch (e) { failed.push(t.title); console.log('FAILED', t.title, e.message.split('\n').slice(0, 5).join(' ')); await shot(p, t.id + '-fail'); } await c.close(); };
  await Promise.all([0, 1, 2, 3].map(async () => { while (todo.length) await run(todo.shift()); }));
  console.log(`${n - failed.length} of ${n} tests passed; ${places} answers checked with their place in the text. Browser errors: ${errors.length ? errors.slice(0, 6).join(' | ') : 'none'}`); await browser.close(); server.close(); process.exit(failed.length || errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
