/* Shared by the browser tests: answers one section of a running test through the real interface. */
const box = async (l) => { await l.scrollIntoViewIfNeeded(); const b = await l.boundingBox(); if (!b) throw new Error('not visible: ' + l); return b; };

async function drag(page, from, to) {
  await to.scrollIntoViewIfNeeded(); let a = await box(from), b = await to.boundingBox(); const view = page.viewportSize();
  if (b.y < 135 || b.y > view.height - 90) return false; /* both ends must be on screen for a plain drag */
  await page.mouse.move(a.x + 12, a.y + a.height / 2); await page.mouse.down();
  await page.mouse.move(a.x + 40, a.y + a.height / 2 + 6, { steps: 3 }); /* the pane may scroll by itself while a chip is held near its edge, so follow the gap like a hand does */
  for (let k = 0; k < 40; k++) { b = await to.boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: k ? 1 : 6 }); await page.waitForTimeout(20); const c = await to.boundingBox(); if (Math.abs(c.y - b.y) < 2) break; }
  await page.mouse.up(); await page.waitForTimeout(90); return true; /* clicks within 60 ms of a drop are ignored on purpose */
}

/* wrong: numbers to answer wrongly; skip: numbers to leave blank */
async function solve(page, section, o = {}) {
  const wrong = o.wrong || [], skip = o.skip || [], used = { drag: 0, tap: 0, menu: 0 };
  const parts = await page.evaluate(([id, s]) => Store.getAttempt(id).then((a) => P.parseSection(a.test[s]).map((p) => p.groups.map((g) => ({ type: g.type, options: (g.options || []).map((x) => x.key), questions: g.questions.map((q) => ({ n: q.n, answers: q.answers, first: q.multi ? q.multi.first : q.n })), items: (g.items || []).map((i) => ({ n: i.n, count: i.count, keys: i.keys, options: i.options.map((x) => x.key) })) })))), [o.id || page.url().split('/').pop(), section]);
  let turn = 0;
  for (let i = 0; i < parts.length; i++) {
    await page.locator('.np-head').nth(i).click(); const pane = page.locator('.ex-main > *').nth(i);
    if (o.onPart) await o.onPart(i, pane);
    for (const g of parts[i]) {
      for (const q of g.questions) {
        if (skip.includes(q.n)) continue; const dnd = ['bank', 'match', 'headings'].includes(g.type), bad = wrong.includes(q.n), key = bad ? (g.options.find((k) => dnd ? !g.questions.some((x) => x.answers.includes(k)) : k !== q.answers[0]) || 'zzz') : q.answers[0]; if (key === 'zzz' && dnd) throw new Error('no spare option for question ' + q.n);
        if (g.type === 'gap' || g.type === 'short') await pane.locator(`input[data-qn="${q.n}"]`).fill(key);
        else if (g.type === 'tfng' || g.type === 'ynng') await pane.locator(`.item[data-qn="${q.n}"] label.choice`, { has: page.locator(`input[value="${key}"]`) }).click();
        else if (g.type === 'grid') await pane.locator(`tr[data-qn="${q.n}"] label.cell`, { has: page.locator(`input[value="${key}"]`) }).click();
        else if (['bank', 'match', 'headings'].includes(g.type)) {
          const slot = pane.locator(`button.slot[data-qn="${q.n}"]`), text = `^${key}(?![ivx])`;
          const from = pane.locator('.chips').nth(parts[i].filter((x) => ['bank', 'match', 'headings'].includes(x.type)).indexOf(g)).locator('button.chip').filter({ has: page.locator('b', { hasText: new RegExp(`^${key}$`) }) });
          let how = turn++ % 3; const chip = await from.count() > 1 ? from.nth(0) : from;
          if (how === 0 && !(await drag(page, chip, slot))) how = 1; else if (how === 0) used.drag++;
          if (how === 1) { await chip.click(); await slot.click(); used.tap++; }
          if (how === 2) { await slot.click(); await page.locator('.pickmenu button').filter({ has: page.locator('b', { hasText: new RegExp(`^${key}$`) }) }).click(); used.menu++; }
        }
      }
      for (const it of g.items) {
        if (skip.includes(it.n)) continue; let keys = it.keys;
        if (wrong.includes(it.n)) keys = it.options.filter((k) => !it.keys.includes(k)).slice(0, it.count);
        for (const k of keys) await pane.locator(`.item[data-qn="${it.n}"] label.choice`, { has: page.locator(`input[value="${k}"]`) }).click();
      }
    }
  }
  return used;
}
async function finish(page) { await page.locator('button.submit').click(); await page.locator('.dialog button.primary, .dialog .btn.primary').last().click(); }
function watch(page, errors, name = '') {
  page.on('pageerror', (e) => errors.push(name + ' page error: ' + e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(name + ' console: ' + m.text()); });
  page.on('requestfailed', (r) => { if (!/aborted/i.test((r.failure() || {}).errorText || '')) errors.push(name + ' request failed: ' + r.url()); });
}
module.exports = { solve, finish, watch, drag };
