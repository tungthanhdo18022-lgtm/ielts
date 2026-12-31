/* R: draws parsed questions. The same code serves the exam, the review screen and the builder preview.
   ctx: {mode:'exam'|'review', test, get(n), set(n,value), result(n)} */
(function (global) {
  'use strict';
  var h = U.h, NUM = ['', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX'];

  function range(a, b) { return a === b ? 'Question ' + a : 'Questions ' + a + (b === a + 1 ? ' and ' : '\u2013') + b; }
  function keyText(q, g) {
    if (q.type === 'gap' || q.type === 'short') return q.answers.join(' / ');
    var o = g && g.options && g.options.filter(function (x) { return x.key === q.answers[0]; })[0];
    return q.answers[0] + (o && o.text && q.type === 'bank' ? ' ' + o.text : '');
  }
  function verdict(ctx, q, g) {
    var ok = ctx.result(q.n), given = ctx.get(q.n);
    return h('span.verdict.nohl', { class: ok ? 'ok' : 'bad' }, ok ? 'Correct' : (given ? 'Answer: ' : 'Not answered. Answer: '), ok ? null : h('b', keyText(q, g)), why(ctx, q));
  }
  function why(ctx, q) { return ctx.explain && (q.explain || (q.where || []).length) ? h('button.whyb', { type: 'button', lang: 'vi', onclick: function () { ctx.explain(q.n); } }, 'Giải thích') : null; }

  function gapInput(ctx, q, g, wide) {
    var review = ctx.mode === 'review', longest = Math.max.apply(null, q.answers.map(function (a) { return a.length; }).concat([0]));
    var i = h('input.gapin.nohl', { type: 'text', 'data-qn': q.n, placeholder: q.n, 'aria-label': 'Question ' + q.n, autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off',
      spellcheck: 'false', maxlength: 120, class: (wide || longest > 18) ? 'wide' : '', value: ctx.get(q.n) || '', readonly: review, tabindex: review ? -1 : null });
    if (!review) { i.addEventListener('input', function () { ctx.set(q.n, i.value); }); return i; }
    i.classList.add(ctx.result(q.n) ? 'ok' : 'bad');
    return h('span.gapwrap', i, ctx.result(q.n) ? null : h('span.key.nohl', q.answers.join(' / ')));
  }

  function choice(ctx, o) { /* o: {type, name, key, html, checked, n, onchange, state} */
    var input = h('input', { type: o.type, name: o.name, value: o.key, disabled: ctx.mode === 'review', onchange: function () { o.onchange(input); } });
    input.checked = !!o.checked;
    return h('label.choice', { class: o.state || '' }, input, h('span.mark'), o.letter ? h('b.letter', o.key) : null, h('span', { html: o.html }));
  }
  function choiceState(ctx, key, right, checked) {
    if (ctx.mode !== 'review') return '';
    return right ? (checked ? 'is-right' : 'is-missed') : (checked ? 'is-wrong' : '');
  }

  function dnd(ctx, g) {
    var grp = new DnD.Group({ options: g.options, reuse: g.reuse, get: function (n) { return ctx.get(n) || ''; }, set: function (n, v) { ctx.set(n, v); } });
    return grp;
  }
  function slotFor(ctx, grp, q, g, wide) {
    if (ctx.mode !== 'review') return grp.slot(q.n, wide);
    var key = ctx.get(q.n), o = key && g.options.filter(function (x) { return x.key === key; })[0], ok = ctx.result(q.n);
    return h('span.gapwrap', { 'data-qn': q.n }, h('span.slot.nohl', { class: (wide ? 'wide ' : '') + (o ? 'filled ' : '') + (ok ? 'ok' : 'bad'), html: o ? grp.label(o) : '<b>' + q.n + '</b>' }),
      ok ? null : h('span.key.nohl', keyText(q, { options: g.options })));
  }

  function group(g, ctx, passage) {
    var el = h('section.qgroup', { 'data-from': g.from }), review = ctx.mode === 'review', byN = {};
    g.questions.forEach(function (q) { byN[q.n] = q; });
    el.appendChild(h('h3.qrange', range(g.from, g.to)));
    if (g.instr) el.appendChild(h('div.instr', { html: g.instr }));
    if (g.pre) el.appendChild(h('div.rich', { html: g.pre }));
    var fill = function (html, make) {
      var body = h('div.rich.gaptext', { html: html, class: g.flow ? 'flow' : '' });
      body.querySelectorAll('.gap').forEach(function (s) { s.replaceWith(make(byN[+s.getAttribute('data-q')])); });
      return body;
    };
    var grp;

    if (g.type === 'gap') el.appendChild(fill(g.html, function (q) { return gapInput(ctx, q, g); }));
    else if (g.type === 'short') {
      el.appendChild(h('div.items', g.questions.map(function (q) {
        return h('div.item', h('b.qno', q.n), h('div.item-main', h('p', { html: q.html }), gapInput(ctx, q, g, true)));
      })));
    } else if (g.type === 'bank') {
      grp = dnd(ctx, g);
      el.appendChild(h('div.bank', grp.list('Word list')));
      el.appendChild(fill(g.html, function (q) { return slotFor(ctx, grp, q, g); }));
      if (!review) grp.refresh();
    } else if (g.type === 'match') {
      grp = dnd(ctx, g);
      el.appendChild(h('div.matching',
        h('div.items', g.questions.map(function (q) { return h('div.item.row', h('div.item-main', { html: q.html }), slotFor(ctx, grp, q, g, true)); })),
        grp.list('Options')));
      if (!review) grp.refresh();
    } else if (g.type === 'headings') {
      grp = dnd(ctx, g);
      var loose = [];
      g.questions.forEach(function (q) {
        var para = passage && q.para && passage.querySelector('[data-para="' + q.para + '"]');
        if (para) para.parentNode.insertBefore(h('div.headslot', slotFor(ctx, grp, q, g, true)), para);
        else loose.push(h('div.item.row', h('div.item-main', { html: q.html }), slotFor(ctx, grp, q, g, true)));
      });
      if (loose.length) el.appendChild(h('div.items', loose));
      el.appendChild(h('h4.nohl', 'List of Headings'));
      el.appendChild(grp.list('List of headings'));
      grp.box.classList.add('stack');
      if (!review) grp.refresh();
    } else if (g.type === 'tfng' || g.type === 'ynng') {
      el.appendChild(h('div.items', g.questions.map(function (q) {
        return h('div.item', { 'data-qn': q.n, role: 'radiogroup', 'aria-label': 'Question ' + q.n }, h('b.qno', q.n), h('div.item-main', h('p', { html: q.html }),
          g.options.map(function (o) {
            var on = ctx.get(q.n) === o.key;
            return choice(ctx, { type: 'radio', name: ctx.id + '-' + q.n, key: o.key, html: o.key, checked: on, state: choiceState(ctx, o.key, q.answers[0] === o.key, on), onchange: function () { ctx.set(q.n, o.key); } });
          }), review ? verdict(ctx, q, g) : null));
      })));
    } else if (g.type === 'grid') {
      var named = g.options.some(function (o) { return o.text; });
      if (named) el.appendChild(h('div.legend', g.options.map(function (o) { return h('div', h('b', o.key), h('span', { html: o.html })); })));
      el.appendChild(h('div.table-wrap', h('table.gridq', h('thead', h('tr', h('td'), g.options.map(function (o) { return h('th', { scope: 'col' }, o.key); }))),
        h('tbody', g.questions.map(function (q) {
          return h('tr', { 'data-qn': q.n, role: 'radiogroup', 'aria-label': 'Question ' + q.n }, h('th', { scope: 'row' }, h('b.qno', q.n), h('span', { html: q.html })),
            g.options.map(function (o) {
              var on = ctx.get(q.n) === o.key;
              var input = h('input', { type: 'radio', name: ctx.id + '-' + q.n, value: o.key, disabled: review, 'aria-label': o.key, onchange: function () { ctx.set(q.n, o.key); } });
              input.checked = on;
              return h('td', { class: choiceState(ctx, o.key, q.answers[0] === o.key, on) }, h('label.cell', input, h('span.mark')));
            }));
        })))));
    } else { /* mcq, multi */
      el.appendChild(h('div.items', g.items.map(function (it) {
        var multi = g.type === 'multi', first = it.n, nums = []; for (var i = 0; i < it.count; i++) nums.push(first + i);
        var chosen = function () { return nums.map(function (n) { return ctx.get(n); }).filter(Boolean); };
        var name = ctx.id + '-' + first;
        return h('div.item', { 'data-qn': first, 'data-qto': first + it.count - 1, role: multi ? 'group' : 'radiogroup', 'aria-label': range(first, first + it.count - 1) },
          h('b.qno', multi && it.count > 1 ? first + '\u2013' + (first + it.count - 1) : first),
          h('div.item-main', h('p', { html: it.html }), it.options.map(function (o) {
            var on = chosen().indexOf(o.key) >= 0;
            return choice(ctx, { type: multi ? 'checkbox' : 'radio', name: name, key: o.key, html: o.html, letter: true, checked: on, state: choiceState(ctx, o.key, it.keys.indexOf(o.key) >= 0, on),
              onchange: function (input) {
                if (!multi) { ctx.set(first, o.key); return; }
                var c = chosen().filter(function (k) { return k !== o.key; });
                if (input.checked) {
                  if (c.length >= it.count) { input.checked = false; U.toast('You can choose only ' + (NUM[it.count] || it.count) + ' answer' + (it.count > 1 ? 's' : '') + '. Untick one first.'); return; }
                  c.push(o.key);
                }
                c.sort(); nums.forEach(function (n, i) { ctx.set(n, c[i] || ''); });
              } });
          }), review ? h('span.verdict.nohl', { class: nums.every(function (n) { return ctx.result(n); }) ? 'ok' : 'bad' },
            multi ? nums.filter(function (n) { return ctx.result(n); }).length + ' of ' + it.count + ' correct. Answer: ' : (ctx.result(first) ? 'Correct' : (ctx.get(first) ? 'Answer: ' : 'Not answered. Answer: ')),
            multi || !ctx.result(first) ? h('b', it.keys.join(', ')) : null, why(ctx, byN[first])) : null));
      })));
    }

    if (review) {
      var ex = g.questions.filter(function (q) { return q.explain || (ctx.canLocate && ctx.canLocate(q, g)); });
      if (ex.length) el.appendChild(h('div.explain.nohl', { lang: 'vi' }, h('h4', 'Giải thích đáp án'), ex.map(function (q) { return card(q, g, ctx); })));
    }
    return el;
  }

  /* One question of the review: right answer, own answer, the place in the text and the reason, in Vietnamese. */
  function card(q, g, ctx) {
    var ok = ctx.result(q.n), given = ctx.get(q.n), item = (g.items || []).filter(function (x) { return q.n >= x.n && q.n < x.n + x.count; })[0], opts = (item && item.options) || g.options || [],
      full = function (k) { var o = opts.filter(function (x) { return x.key === k; })[0], t = o && o.html ? h('span', { html: o.html }).textContent : ''; return k + (t && t !== k ? '. ' + t : ''); };
    var free = q.type === 'gap' || q.type === 'short', key = free ? q.answers.join(' / ') : (q.multi ? q.answers : q.answers.slice(0, 1)).map(full).join('; ');
    var body = h('div.ex-body'), place = ctx.canLocate && ctx.canLocate(q, g);
    if (!ok) body.appendChild(h('p.ex-given', given ? ['Bạn trả lời: ', h('b', free ? given : full(given))] : 'Bạn chưa trả lời câu này.'));
    if (place) body.appendChild(h('button.btn.small.ex-where', { type: 'button', onclick: function () { ctx.locate(q, g, true); } }, U.icon('pin'), place.sure ? 'Xem chỗ chứa đáp án' : 'Xem chỗ có thể chứa đáp án'));
    if (q.explain) body.appendChild(sections(q.explain)); else body.appendChild(h('p.muted', 'Đề này chưa có lời giải thích cho câu ' + q.n + '.'));
    return h('details.ex-card', { 'data-ex': q.n, class: ok ? 'is-ok' : '', ontoggle: function () { if (this.open && place && !ctx.quiet) ctx.locate(q, g, false); } },
      h('summary', h('b.ex-n', 'Câu ' + q.n), h('span.ex-tag', ok ? 'Đúng' : given ? 'Sai' : 'Bỏ trống'), h('span.ex-key', 'Đáp án: ', h('b', key))), body);
  }
  /* "**Heading:** text" becomes a small heading; lines that start with "-" become a list. */
  function sections(html) {
    var box = h('div.ex-text', { html: html }), ul = null;
    Array.prototype.slice.call(box.children).forEach(function (p) {
      var f = p.firstChild;
      if (f && f.nodeName === 'STRONG' && /:$/.test(f.textContent.trim())) { p.before(h('h5', f.textContent.trim().replace(/:$/, ''))); f.remove(); ul = null; }
      if (/^\s*[-\u2022+]\s/.test(p.textContent)) {
        var t = p.firstChild; while (t && t.nodeType !== 3) t = t.firstChild; if (t) t.data = t.data.replace(/^\s*[-\u2022+]\s+/, '');
        if (!ul) { ul = h('ul'); p.before(ul); } var li = h('li'); while (p.firstChild) li.appendChild(p.firstChild); ul.appendChild(li); p.remove(); return;
      }
      ul = null; if (!p.textContent.trim()) p.remove();
    });
    return box;
  }

  /* Returns {left, right} elements; left is null for listening unless a transcript is shown. */
  function part(p, ctx) {
    var left = null;
    if (p.passage != null) left = h('div.passage', { html: p.passage });
    else if (ctx.mode === 'review' && ctx.transcript) left = h('div.passage.transcript', h('h3', 'Transcript'), h('div', { html: transcript(ctx.transcript) }));
    var right = h('div.questions');
    if (p.intro) right.appendChild(h('div.rich.intro', { html: p.intro }));
    p.groups.forEach(function (g) { right.appendChild(group(g, ctx, p.passage != null ? left : null)); });
    if (left) Store.images(left, ctx.test);
    Store.images(right, ctx.test);
    return { left: left, right: right };
  }
  function transcript(s) {
    return String(s).split('\n').filter(function (l) { return l.trim(); }).map(function (l) {
      var m = l.match(/^([A-Z][\w .'-]{0,28}):\s+(.*)$/);
      return '<p>' + (m ? '<b>' + U.esc(m[1]) + ':</b> ' + P.inline(m[2]) : P.inline(l)) + '</p>';
    }).join('');
  }

  global.R = { part: part, range: range, transcript: transcript };
})(window);
