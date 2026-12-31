/* Takes every published test in a real browser: all answers, the marks, the explanation of every question and the place that holds the answer; every Writing task with its image.
   Run: SHOTS=<folder> node test/published.js [part of a title] */
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert/strict'); const { solve, finish, watch } = require('./solve.js');
const ROOT = path.join(__dirname, '..'), SHOTS = process.env.SHOTS, TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2' };
const server = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const URL0 = `http://127.0.0.1:${server.address().port}/`, only = process.argv[2] || '', errors = [], failed = [];
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true }); const all = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/manifest.json'))).tests, todo = all.filter((t) => only.split('|').some((x) => t.title.includes(x))); const browser = await chromium.launch(), n = todo.length; let places = 0, tasks = 0;
  const shot = (p, name) => SHOTS && p.screenshot({ path: path.join(SHOTS, name + '.png') });
  const home = await browser.newPage(); watch(home, errors, 'home'); await home.goto(URL0); await home.waitForSelector('.test'); assert.equal(await home.locator('.test').count(), all.length); await shot(home, 'home');
  for (const s of ['Reading', 'Writing']) { await home.locator('.filter button', { hasText: s }).click(); assert.equal(await home.locator('.test').count(), all.filter((t) => t[s.toLowerCase()]).length); } await shot(home, 'home-writing'); await home.reload(); await home.waitForSelector('.test'); assert.equal(await home.locator('.test').count(), all.filter((t) => t.writing).length); await home.close();
  const reading = async (p, t) => {
    await solve(p, 'reading', { onPart: async (i, pane) => { if (SHOTS) await shot(p, `${t.id}-p${i + 1}`); assert.equal(await pane.evaluate((e) => [...e.querySelectorAll('.pane')].filter((x) => x.scrollWidth > x.clientWidth + 1).length), 0, 'sideways scrolling'); } });
    assert.equal(await p.locator('.num:not(.done)').count(), 0); await finish(p); await p.waitForSelector('.bands'); assert.match(await p.textContent('.band small'), /40 of 40/); assert.equal(await p.textContent('.band b'), '9.0');
    await p.goto(p.url().replace('#/result/', '#/review/') + '/reading/1'); await p.waitForSelector('[data-ex="1"][open]'); assert.equal(await p.locator('.ex-card').count(), 40);
    for (let k = 1; k <= 40; k++) {
      const card = p.locator(`[data-ex="${k}"]`), part = await card.evaluate((c) => [...document.querySelectorAll('.ex-main > *')].findIndex((x) => x.contains(c))); if (!(await card.isVisible())) await p.locator('.np-head').nth(part).click();
      if (await card.getAttribute('open') == null) await card.locator('summary').click(); await card.locator('.ex-where').click();
      const look = () => p.evaluate(() => { const m = [...document.querySelectorAll('mark.ev.key')].find((x) => x.offsetParent), v = m && m.closest('.pane').getBoundingClientRect(), b = m && m.getBoundingClientRect(); return { found: !!m, seen: !!m && b.top >= v.top - 1 && b.top <= v.bottom, top: m && Math.round(b.top), pane: m && [Math.round(v.top), Math.round(v.bottom)] }; });
      let r = await look(); for (let w = 0; w < 30 && !r.seen; w++) { await p.waitForTimeout(50); r = await look(); } const text = await card.textContent();
      assert.ok(r.found && r.seen, `question ${k}: the place is not on screen ${JSON.stringify(r)}`); for (const w of ['Dịch câu hỏi', 'Dịch chỗ chứa đáp án', 'Vì sao']) assert.ok(text.includes(w), `question ${k}: ${w}`); assert.ok(!text.includes('**'), `question ${k}: stray marks`); places++;
      if (SHOTS && [2, 18, 30, 38].includes(k)) await shot(p, `${t.id}-q${k}`);
    }
  };
  const writing = async (p, t) => {
    for (let i = 0; i < t.writing; i++) {
      await p.locator('.np-head').nth(i).click(); const pane = p.locator('.ex-main > *').nth(i), task = t.writing === 1 ? 2 : i + 1; assert.match(await p.textContent('.ex-main ~ *, .ex-shell, body'), new RegExp('Part ' + task));
      const img = pane.locator('.task img'); assert.equal(await img.count(), task === 1 ? 1 : 0); if (task === 1) { await p.waitForFunction((e) => e.complete && e.naturalWidth > 500, await img.elementHandle()); } await pane.locator('textarea.essay').fill('word '.repeat(260)); await shot(p, `${t.id}-t${task}`); tasks++;
    }
    await finish(p); await p.waitForSelector('.essaybox'); assert.equal(await p.locator('.essaybox').count(), t.writing); assert.equal(await p.locator('.essaybox h3').last().textContent(), 'Task 2');
  };
  const run = async (t) => { const c = await browser.newContext({ viewport: { width: 1366, height: 768 } }); c.setDefaultTimeout(8000); const p = await c.newPage(); watch(p, errors, t.title);
    try { await p.goto(URL0 + '#/test/' + t.id); await p.waitForSelector('.testpage'); await p.click('.btn.big'); await p.waitForSelector('.intro-card'); if (t.writing === 1) assert.match(await p.textContent('.intro-time'), /40 minutes/); await p.click('.intro-go button'); await p.waitForSelector('.ex-nav'); await (t.reading ? reading : writing)(p, t); }
    catch (e) { failed.push(t.title); console.log('FAILED', t.title, e.message.split('\n').slice(0, 5).join(' ')); await shot(p, t.id + '-fail'); } await c.close(); };
  await Promise.all([0, 1, 2, 3].map(async () => { while (todo.length) await run(todo.shift()); }));
  console.log(`${n - failed.length} of ${n} tests passed; ${places} answers checked with their place in the passage; ${tasks} writing tasks. Browser errors: ${errors.length ? errors.slice(0, 6).join(' | ') : 'none'}`); await browser.close(); server.close(); process.exit(failed.length || errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
