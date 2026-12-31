/* DnD: one drag-and-drop question group. Works with mouse, touch (press and hold), taps and the keyboard. */
(function (global) {
  'use strict';
  var h = U.h, drag = null, menu = null;

  function closeMenu(refocus) {
    if (!menu) return;
    var m = menu; menu = null; m.el.remove();
    document.removeEventListener('pointerdown', m.outside, true);
    global.removeEventListener('resize', m.close);
    document.removeEventListener('scroll', m.close, true);
    if (refocus && document.contains(m.slot)) m.slot.focus({ preventScroll: true });
  }

  /* group: {options:[{key,html}], reuse, get(n), set(n,key)} */
  function Group(g) {
    this.g = g; this.slots = {}; this.chips = {}; this.selected = null; this.box = null;
  }
  Group.prototype.label = function (o) {
    return '<b>' + U.esc(o.key) + '</b>' + (o.html ? '<span>' + o.html + '</span>' : '');
  };
  Group.prototype.option = function (key) { return this.g.options.filter(function (o) { return o.key === key; })[0]; };
  Group.prototype.list = function (title) {
    var self = this;
    this.box = h('div.chips.nohl', { role: 'group', 'aria-label': title || 'Options' }, this.g.options.map(function (o) {
      var c = h('button.chip', { type: 'button', html: self.label(o), 'aria-pressed': 'false' });
      c.addEventListener('pointerdown', function (e) { start(e, self, o.key, null, c); });
      c.addEventListener('click', function () { if (!justDragged()) self.select(self.selected === o.key ? null : o.key); });
      self.chips[o.key] = c;
      return c;
    }));
    this.box._dnd = this;
    return this.box;
  };
  Group.prototype.slot = function (n, wide) {
    var self = this, s = h('button.slot.nohl', { type: 'button', class: wide ? 'wide' : '', 'data-qn': n });
    s._dnd = this; s._n = n;
    s.addEventListener('pointerdown', function (e) { var k = self.g.get(n); if (k) start(e, self, k, n, s); });
    s.addEventListener('click', function () {
      if (justDragged()) return;
      if (self.selected) { self.place(n, self.selected); self.select(null); } else self.open(n, s);
    });
    s.addEventListener('keydown', function (e) { if ((e.key === 'Delete' || e.key === 'Backspace') && self.g.get(n)) { e.preventDefault(); self.place(n, ''); } });
    this.slots[n] = s;
    return s;
  };
  Group.prototype.select = function (key) {
    this.selected = key;
    var self = this;
    Object.keys(this.chips).forEach(function (k) { var on = k === key; self.chips[k].classList.toggle('selected', on); self.chips[k].setAttribute('aria-pressed', on); });
    Object.keys(this.slots).forEach(function (n) { self.slots[n].classList.toggle('ready', !!key); });
  };
  /* Puts key into slot n. Without "reuse" the option leaves its old slot; two filled slots swap when dragged. */
  Group.prototype.place = function (n, key, from) {
    var self = this, g = this.g, old = g.get(n);
    if (old === key && from === n) return;
    if (from != null && from !== n) g.set(from, !g.reuse && old ? old : '');
    else if (key && !g.reuse) Object.keys(this.slots).forEach(function (m) { if (+m !== +n && g.get(m) === key) g.set(+m, ''); });
    g.set(n, key);
    self.refresh();
  };
  Group.prototype.refresh = function () {
    var self = this, g = this.g, used = {};
    Object.keys(this.slots).forEach(function (n) {
      var key = g.get(n), o = key && self.option(key), s = self.slots[n];
      if (o) used[key] = 1;
      s.classList.toggle('filled', !!o);
      s.innerHTML = o ? self.label(o) : '<b>' + n + '</b>';
      s.setAttribute('aria-label', 'Question ' + n + ': ' + (o ? o.key + ' ' + (o.text || '') : 'empty') + '. Press Enter to choose an answer.');
    });
    Object.keys(this.chips).forEach(function (k) { self.chips[k].hidden = !g.reuse && !!used[k]; });
    if (this.selected && !g.reuse && used[this.selected]) this.select(null);
  };
  Group.prototype.open = function (n, slot) {
    closeMenu();
    var self = this, g = this.g, now = g.get(n);
    var taken = {}; if (!g.reuse) Object.keys(this.slots).forEach(function (m) { if (+m !== +n && g.get(m)) taken[g.get(m)] = 1; });
    var item = function (key, html) {
      return h('button.pick', { type: 'button', role: 'menuitem', html: html, class: key === now ? 'on' : '', onclick: function () { closeMenu(true); self.place(n, key); } });
    };
    var el = h('div.pickmenu.nohl', { role: 'menu', 'aria-label': 'Answers for question ' + n },
      now ? item('', 'Remove answer') : null,
      g.options.filter(function (o) { return !taken[o.key]; }).map(function (o) { return item(o.key, self.label(o)); }));
    el.addEventListener('keydown', function (e) {
      var b = Array.prototype.slice.call(el.children), i = b.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); (b[i + 1] || b[0]).focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); (b[i - 1] || b[b.length - 1]).focus(); }
      else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); closeMenu(true); }
    });
    (slot.closest('.exam') || document.body).appendChild(el);
    var r = slot.getBoundingClientRect(), w = Math.min(420, global.innerWidth - 16);
    el.style.maxWidth = w + 'px';
    var below = global.innerHeight - r.bottom, above = r.top, up = below < 220 && above > below;
    el.style.maxHeight = Math.max(120, Math.min(360, (up ? above : below) - 12)) + 'px';
    el.style.left = Math.max(8, Math.min(r.left, global.innerWidth - el.offsetWidth - 8)) + 'px';
    el.style.top = (up ? r.top - el.offsetHeight - 4 : r.bottom + 4) + 'px';
    menu = { el: el, slot: slot, close: function (e) {
      if (e && e.type === 'scroll') { /* close only when the scrolling really moved the gap away from the menu */
        if (el.contains(e.target)) return;
        var now = slot.getBoundingClientRect(); if (Math.abs(now.top - r.top) + Math.abs(now.left - r.left) < 6) return;
      }
      closeMenu();
    }, outside: function (e) { if (!el.contains(e.target)) closeMenu(); } };
    document.addEventListener('pointerdown', menu.outside, true);
    global.addEventListener('resize', menu.close);
    document.addEventListener('scroll', menu.close, true);
    if (el.firstChild) el.firstChild.focus({ preventScroll: true });
  };

  /* ---------- dragging ---------- */
  var draggedAt = 0;
  function justDragged() { return Date.now() - draggedAt < 60; }

  function start(e, group, key, from, el) {
    if (e.button || drag) return;
    drag = { group: group, key: key, from: from, el: el, id: e.pointerId, x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse', on: false, over: null };
    if (drag.touch) drag.timer = setTimeout(function () { if (drag && !drag.on) begin(); }, 220);
    document.addEventListener('pointermove', move); document.addEventListener('pointerup', end); document.addEventListener('pointercancel', cancel);
    document.addEventListener('touchmove', hold, { passive: false }); document.addEventListener('keydown', esc, true);
  }
  function hold(e) { if (drag && drag.on) e.preventDefault(); }
  function esc(e) { if (e.key === 'Escape' && drag && drag.on) { e.preventDefault(); e.stopPropagation(); cancel(); } }
  function begin() {
    var d = drag, r = d.el.getBoundingClientRect();
    closeMenu(); d.on = true; d.dx = Math.min(d.x - r.left, 60); d.dy = Math.min(d.y - r.top, r.height);
    d.ghost = h('div.ghost', { html: d.group.label(d.group.option(d.key)) });
    d.ghost.style.maxWidth = Math.min(380, Math.max(120, r.width)) + 'px';
    (d.el.closest('.exam') || document.body).appendChild(d.ghost);
    d.el.classList.add('dragging'); document.documentElement.classList.add('is-dragging');
    var sel = global.getSelection && global.getSelection(); if (sel && sel.removeAllRanges) sel.removeAllRanges();
    place(); d.raf = requestAnimationFrame(scroll);
  }
  function place() {
    var d = drag;
    d.ghost.style.transform = 'translate(' + (d.x - d.dx) + 'px,' + (d.y - d.dy) + 'px)';
    var t = document.elementFromPoint(d.x, d.y), hit = t && t.closest('.slot, .chips');
    if (hit && hit._dnd !== d.group) hit = null;
    if (hit !== d.over) { if (d.over) d.over.classList.remove('over'); d.over = hit; if (hit) hit.classList.add('over'); }
  }
  function scroll() {
    if (!drag || !drag.on) return;
    var d = drag, t = document.elementFromPoint(d.x, d.y), p = t && t.closest('.scroll');
    if (p && !(d.over && d.over._n != null)) { /* hold still while the option is over a gap */
      var r = p.getBoundingClientRect(), edge = 56, v = 0;
      if (d.y < r.top + edge) v = -(r.top + edge - d.y) / 5; else if (d.y > r.bottom - edge) v = (d.y - r.bottom + edge) / 5;
      if (v) { p.scrollTop += v; place(); }
    }
    d.raf = requestAnimationFrame(scroll);
  }
  function move(e) {
    if (!drag || e.pointerId !== drag.id) return;
    var far = Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y);
    if (!drag.on) {
      if (drag.touch) { if (far > 10) cancel(); return; }
      if (far < 6) return;
      begin();
    }
    e.preventDefault(); drag.x = e.clientX; drag.y = e.clientY; place();
  }
  function end(e) {
    if (!drag || e.pointerId !== drag.id) return;
    var d = drag; if (d.on) { draggedAt = Date.now(); }
    stop();
    if (!d.on || !d.over) return;
    if (d.over._n != null) d.group.place(d.over._n, d.key, d.from);
    else if (d.from != null) d.group.place(d.from, '');
  }
  function cancel() { if (drag && drag.on) draggedAt = Date.now(); stop(); }
  function stop() {
    var d = drag; if (!d) return; drag = null;
    clearTimeout(d.timer); cancelAnimationFrame(d.raf);
    if (d.ghost) d.ghost.remove(); if (d.over) d.over.classList.remove('over');
    d.el.classList.remove('dragging'); document.documentElement.classList.remove('is-dragging');
    document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', end); document.removeEventListener('pointercancel', cancel);
    document.removeEventListener('touchmove', hold, { passive: false }); document.removeEventListener('keydown', esc, true);
  }

  global.DnD = { Group: Group, reset: function () { cancel(); closeMenu(); } };
})(window);
