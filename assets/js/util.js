/* U: small DOM and formatting helpers shared by every screen. */
(function (global) {
  'use strict';

  function append(el, kid) {
    if (kid == null || kid === false || kid === true) return;
    if (Array.isArray(kid)) { kid.forEach(function (k) { append(el, k); }); return; }
    el.appendChild(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }

  /* h('button.btn', {onclick: fn, 'aria-label': 'x'}, 'text', child) */
  function h(spec, attrs) {
    var parts = spec.split('.');
    var el = document.createElement(parts[0] || 'div');
    if (parts.length > 1) el.className = parts.slice(1).join(' ');
    var from = 1;
    if (attrs && typeof attrs === 'object' && !attrs.nodeType && !Array.isArray(attrs)) {
      from = 2;
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v == null) return;
        if (typeof v === 'boolean' && k.slice(0, 5) === 'aria-') v = String(v); /* aria attributes need the words true and false */
        if (v === false) return;
        if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
        else if (k === 'class') el.className = (el.className + ' ' + v).trim();
        else if (k === 'html') el.innerHTML = v;
        else if (k === 'value') el.value = v;
        else if (k === 'style' && typeof v === 'object') Object.keys(v).forEach(function (p) { el.style.setProperty(p, v[p]); });
        else el.setAttribute(k, v === true ? '' : v);
      });
    }
    for (var i = from; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }

  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function uid(prefix) {
    var a = new Uint8Array(6);
    (global.crypto || {}).getRandomValues ? global.crypto.getRandomValues(a) : a.forEach(function (_, i) { a[i] = Math.random() * 256; });
    return (prefix || '') + Date.now().toString(36) + Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }

  function slug(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
  }

  function clock(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    var hh = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
    return (hh ? hh + ':' + ('0' + m).slice(-2) : m) + ':' + ('0' + s).slice(-2);
  }

  function bytes(n) {
    if (n < 1024) return n + ' B';
    if (n < 1048576) return Math.round(n / 1024) + ' KB';
    return (n / 1048576).toFixed(1) + ' MB';
  }

  function debounce(fn, ms) {
    var t = null, args = null;
    function run() { t = null; var a = args; args = null; fn.apply(null, a || []); }
    function d() { args = arguments; if (t) clearTimeout(t); t = setTimeout(run, ms); }
    d.flush = function () { if (t) { clearTimeout(t); run(); } };
    d.cancel = function () { if (t) clearTimeout(t); t = null; };
    return d;
  }

  function wordCount(s) {
    var m = String(s || '').match(/[^\s]+/g);
    return m ? m.filter(function (w) { return /[\p{L}\p{N}]/u.test(w); }).length : 0;
  }

  function date(ts) {
    try { return new Date(ts).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
    catch (e) { return ''; }
  }

  function toast(msg, kind) {
    var box = document.getElementById('toasts');
    if (!box) { box = h('div', { id: 'toasts', role: 'status', 'aria-live': 'polite' }); document.body.appendChild(box); }
    var t = h('div.toast', { class: kind || '' }, msg);
    box.appendChild(t);
    setTimeout(function () { t.classList.add('out'); setTimeout(function () { t.remove(); }, 250); }, kind === 'bad' ? 7000 : 3500);
  }

  /* Modal dialog. Resolves with the value of the pressed button, or null on Escape. */
  function dialog(opts) {
    return new Promise(function (resolve) {
      var last = document.activeElement;
      var buttons = (opts.buttons || [{ label: 'OK', value: true, primary: true }]).map(function (b) {
        return h('button.btn', { type: 'button', class: b.primary ? 'primary' : (b.danger ? 'danger' : ''), onclick: function () { close(b.value); } }, b.label);
      });
      var titleId = uid('dlg');
      var card = h('div.dialog', { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId },
        h('h2', { id: titleId }, opts.title), h('div.dialog-body', opts.body), h('div.dialog-actions', buttons));
      var wrap = h('div.dialog-wrap', card);
      function onKey(e) {
        if (e.key === 'Escape' && opts.dismiss !== false) { e.preventDefault(); close(null); return; }
        if (e.key !== 'Tab') return;
        var f = card.querySelectorAll('button, input, select, textarea, a[href]');
        if (!f.length) return;
        var first = f[0], end = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); end.focus(); }
        else if (!e.shiftKey && document.activeElement === end) { e.preventDefault(); first.focus(); }
        else if (!card.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      }
      function close(v) {
        document.removeEventListener('keydown', onKey, true);
        global.removeEventListener('hashchange', onHash);
        wrap.remove();
        if (last && last.focus && document.contains(last)) last.focus({ preventScroll: true });
        resolve(v);
      }
      function onHash() { close(null); }
      document.addEventListener('keydown', onKey, true);
      global.addEventListener('hashchange', onHash);
      document.body.appendChild(wrap);
      (buttons[buttons.length - 1] || card).focus();
    });
  }

  function copy(text) {
    if (navigator.clipboard && global.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (ok, no) {
      var t = h('textarea', { value: text, style: 'position:fixed;opacity:0' });
      document.body.appendChild(t); t.select();
      try { document.execCommand('copy') ? ok() : no(new Error('copy')); } catch (e) { no(e); }
      t.remove();
    });
  }

  function download(name, blob) {
    var url = URL.createObjectURL(blob);
    var a = h('a', { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
  }

  /* Scrolls a pane smoothly. The browser's own smooth scrolling is dropped when the text changes at the same moment. */
  function glide(el, top) {
    if (el._glide) cancelAnimationFrame(el._glide);
    top = Math.max(0, Math.min(top, el.scrollHeight - el.clientHeight));
    var from = el.scrollTop, t0 = null, quick = matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden || Math.abs(top - from) < 4;
    var stop = function () { if (el._glide) cancelAnimationFrame(el._glide); el._glide = 0; ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(function (n) { el.removeEventListener(n, stop); }); };
    if (quick) { el._glide = 0; el.scrollTop = top; return; }
    ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(function (n) { el.addEventListener(n, stop, { passive: true }); });
    var step = function (t) {
      if (t0 == null) t0 = t;
      var k = Math.min(1, (t - t0) / 280); el.scrollTop = from + (top - from) * (1 - Math.pow(1 - k, 3));
      if (k < 1) el._glide = requestAnimationFrame(step); else stop();
    };
    el._glide = requestAnimationFrame(step);
  }

  /* Inline SVG icons (paths drawn for this project, 20x20 grid). */
  var ICONS = {
    menu: 'M3 5h14M3 10h14M3 15h14', check: 'M4 10.5l4 4 8-9', left: 'M12.5 4l-6 6 6 6', right: 'M7.5 4l6 6-6 6',
    volume: 'M3 8v4h3l4 3.5v-11L6 8zM13 7.5a3.5 3.5 0 010 5M15 5a7 7 0 010 10', note: 'M4 3h12v10l-4 4H4zM12 17v-4h4M7 7h6M7 10h4',
    full: 'M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4', flag: 'M6 3h8v14l-4-3.5L6 17z', clock: 'M10 3a7 7 0 100 14 7 7 0 000-14zM10 6v4l3 2',
    play: 'M6 4l10 6-10 6z', pause: 'M6 4v12M14 4v12', upload: 'M10 13V4M6.5 7.5L10 4l3.5 3.5M4 13v3h12v-3', trash: 'M4 6h12M8 6V4h4v2M6 6l1 11h6l1-11',
    close: 'M5 5l10 10M15 5L5 15', user: 'M10 10a3 3 0 100-6 3 3 0 000 6zM4 17c.6-3 3-4.5 6-4.5s5.4 1.5 6 4.5', plus: 'M10 4v12M4 10h12',
    pin: 'M10 17.5c-3.5-4-5.2-6.6-5.2-9a5.2 5.2 0 0 1 10.4 0c0 2.4-1.7 5-5.2 9zM10 6.7a1.9 1.9 0 1 0 0 3.8a1.9 1.9 0 0 0 0-3.8z'
  };
  function icon(name) {
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 20 20'); s.setAttribute('class', 'icon'); s.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', ICONS[name]); s.appendChild(p);
    return s;
  }

  global.U = { h: h, clear: clear, esc: esc, uid: uid, slug: slug, clock: clock, bytes: bytes, debounce: debounce, wordCount: wordCount,
    date: date, toast: toast, dialog: dialog, copy: copy, download: download, icon: icon, glide: glide };
})(window);
