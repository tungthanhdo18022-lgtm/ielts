/* HL: highlights and notes. Positions are saved as text offsets inside a root element, so they survive a reload. */
(function (global) {
  'use strict';
  var h = U.h, SKIP = '.nohl, input, textarea, select, button, svg';

  function textNodes(root) {
    var w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: function (n) {
      if (n.nodeType === 3) return NodeFilter.FILTER_ACCEPT;
      return n.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
    } });
    var out = [], pos = 0, n;
    while ((n = w.nextNode())) { out.push({ node: n, start: pos }); pos += n.length; }
    return out;
  }

  function create(opts) { /* opts: {layer, roots:{id:el}, list:[…], onChange(list), onNotes()} */
    var roots = opts.roots, list = opts.list || [], pop = null, shownAt = 0, touch = matchMedia('(pointer: coarse)').matches;

    function paint(id) {
      var root = roots[id]; if (!root) return;
      root.querySelectorAll('mark.hl').forEach(function (m) { var p = m.parentNode; while (m.firstChild) p.insertBefore(m.firstChild, m); p.removeChild(m); });
      root.normalize();
      list.filter(function (x) { return x.root === id; }).forEach(function (x) {
        var last = null;
        textNodes(root).forEach(function (t) {
          var s = Math.max(0, x.start - t.start), e = Math.min(t.node.length, x.end - t.start);
          if (s >= e) return;
          var node = t.node; if (s) { node = node.splitText(s); e -= s; }
          if (e < node.length) node.splitText(e);
          if (!node.data.trim() && node.parentNode.matches('ul, table, tbody, tr, div, section')) return;
          last = h('mark.hl', { 'data-hl': x.id, class: x.note != null ? 'noted' : '' });
          node.parentNode.insertBefore(last, node); last.appendChild(node);
        });
        if (last && x.note != null) last.classList.add('last');
      });
    }
    function changed(id) { paint(id); opts.onChange(list); }

    function current() {
      var sel = global.getSelection();
      if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
      var range = sel.getRangeAt(0), id = null;
      Object.keys(roots).forEach(function (k) { if (roots[k].contains(range.startContainer)) id = k; });
      if (!id) Object.keys(roots).forEach(function (k) { if (roots[k].contains(range.endContainer)) id = k; });
      if (!id) return null;
      var start = Infinity, end = -1, text = '';
      textNodes(roots[id]).forEach(function (t) {
        if (!range.intersectsNode(t.node)) return;
        var s = t.node === range.startContainer ? range.startOffset : 0, e = t.node === range.endContainer ? range.endOffset : t.node.length;
        if (s >= e || !t.node.data.slice(s, e).trim()) return;
        var part = t.node.data.slice(s, e), lead = part.length - part.replace(/^\s+/, '').length, tail = part.length - part.replace(/\s+$/, '').length;
        start = Math.min(start, t.start + s + lead); end = Math.max(end, t.start + e - tail); text += part;
      });
      return end > start ? { root: id, start: start, end: end, text: text.replace(/\s+/g, ' ').trim().slice(0, 200), rect: range.getBoundingClientRect() } : null;
    }

    function close() { if (pop) { pop.remove(); pop = null; } }
    function show(rect, kids, cls) {
      close();
      pop = h('div.hlpop.nohl', { class: cls || '' }, kids); shownAt = Date.now();
      opts.layer.appendChild(pop);
      var w = pop.offsetWidth, t = rect.top - pop.offsetHeight - 8;
      if (t < 60 || touch) t = Math.min(rect.bottom + (touch ? 28 : 8), global.innerHeight - pop.offsetHeight - 70);
      pop.style.left = Math.max(8, Math.min(rect.left + rect.width / 2 - w / 2, global.innerWidth - w - 8)) + 'px';
      pop.style.top = Math.max(8, t) + 'px';
    }
    var tool = function (label, fn) {
      return h('button', { type: 'button', onpointerdown: function (e) { e.preventDefault(); }, onclick: function (e) { e.stopPropagation(); fn(); } }, label);
    };

    function add(s, note) {
      var over = list.filter(function (x) { return x.root === s.root && x.start < s.end && x.end > s.start; });
      var notes = over.map(function (x) { return x.note; }).filter(function (n) { return n != null; });
      over.forEach(function (x) { s.start = Math.min(s.start, x.start); s.end = Math.max(s.end, x.end); });
      list = list.filter(function (x) { return over.indexOf(x) < 0; });
      var item = { id: U.uid('h'), root: s.root, start: s.start, end: s.end, text: s.text };
      if (note || notes.length) item.note = notes.join('\n');
      list.push(item); list.sort(function (a, b) { return a.start - b.start; });
      global.getSelection().removeAllRanges();
      changed(s.root); close();
      if (note) edit(item);
      if (opts.onNotes) opts.onNotes();
    }
    function remove(item) {
      list = list.filter(function (x) { return x !== item; });
      changed(item.root); close(); if (opts.onNotes) opts.onNotes();
    }
    function edit(item) {
      var m = roots[item.root].querySelector('mark[data-hl="' + item.id + '"]');
      var ta = h('textarea', { rows: 4, 'aria-label': 'Note', placeholder: 'Type your note here', value: item.note || '' });
      ta.addEventListener('input', function () { item.note = ta.value; opts.onChange(list); if (opts.onNotes) opts.onNotes(); });
      show((m || roots[item.root]).getBoundingClientRect(), [ta, h('div.hlpop-row', tool('Delete', function () { remove(item); }), tool('Close', close))], 'note');
      ta.focus({ preventScroll: true });
    }

    function onSelect() {
      if (pop && pop.classList.contains('note')) return;
      var s = current();
      if (!s) { if (pop && pop.classList.contains('sel')) close(); return; }
      show(s.rect, [tool('Highlight', function () { add(s, false); }), tool('Note', function () { add(s, true); })], 'sel');
    }
    var later = U.debounce(onSelect, touch ? 350 : 10);
    function onUp(e) { if (pop && pop.contains(e.target)) return; later(); }
    function onDown(e) { if (pop && !pop.contains(e.target)) close(); }
    function onChange() { if (touch) later(); }
    function onClick(e) {
      var sel = global.getSelection();
      /* Selecting text inside an option must not tick that option. */
      if (sel && !sel.isCollapsed && e.target.closest && e.target.closest('label') && e.target.tagName !== 'INPUT' && sel.containsNode(e.target, true)) { e.preventDefault(); return; }
      var m = e.target.closest && e.target.closest('mark.hl');
      if (!m || (sel && !sel.isCollapsed)) return;
      var item = list.filter(function (x) { return x.id === m.getAttribute('data-hl'); })[0];
      if (!item) return;
      if (item.note != null) return edit(item);
      show(m.getBoundingClientRect(), [tool('Clear', function () { remove(item); }), tool('Clear all', function () {
        var hit = {}; list = list.filter(function (x) { if (x.note != null) return true; hit[x.root] = 1; return false; });
        Object.keys(hit).forEach(paint); opts.onChange(list); close();
      })]);
    }
    /* The scroll event of a movement that ended just before the click arrives late; it must not close the menu again. */
    function onScroll(e) { if (pop && Date.now() - shownAt > 150 && !pop.contains(e.target) && !pop.classList.contains('note')) close(); }

    document.addEventListener('mouseup', onUp); document.addEventListener('keyup', keyed); document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('selectionchange', onChange); document.addEventListener('scroll', onScroll, true);
    function keyed(e) { if (e.shiftKey || e.key === 'Shift') onUp(e); if (e.key === 'Escape') close(); }
    var layer = opts.layer; layer.addEventListener('click', onClick, true);
    Object.keys(roots).forEach(paint);

    return {
      notes: function () { return list.filter(function (x) { return x.note != null; }); },
      reveal: function (item) { var m = roots[item.root].querySelector('mark[data-hl="' + item.id + '"]'); if (m) m.scrollIntoView({ block: 'center' }); edit(item); },
      close: close,
      destroy: function () {
        close(); later.cancel();
        document.removeEventListener('mouseup', onUp); document.removeEventListener('keyup', keyed); document.removeEventListener('pointerdown', onDown, true);
        document.removeEventListener('selectionchange', onChange); document.removeEventListener('scroll', onScroll, true); layer.removeEventListener('click', onClick, true);
      }
    };
  }
  global.HL = { create: create };
})(window);
