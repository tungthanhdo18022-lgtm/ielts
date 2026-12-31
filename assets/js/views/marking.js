/* Marking: the Vietnamese marking panel under each Writing answer. Uses MK (Claude) and EST (quick estimate without AI). */
(function (global) {
  'use strict';
  var h = U.h, TYPES = { grammar: 'Ngữ pháp', punctuation: 'Dấu câu', spelling: 'Chính tả', word: 'Dùng từ', linking: 'Liên kết' };
  var name = function (k, task) { return { task: task === 1 ? 'Hoàn thành yêu cầu đề (Task Achievement)' : 'Trả lời đúng đề (Task Response)', cohesion: 'Mạch lạc, liên kết (Coherence & Cohesion)', lexis: 'Từ vựng (Lexical Resource)', grammar: 'Ngữ pháp (Grammar)' }[k]; };
  var one = function (b) { return b.toFixed(1); }, COVER = { full: 'đủ', partial: 'chưa đủ', missing: 'bỏ sót' };

  /* The first picture of the question as a base64 PNG, at most 1,568 px wide or high. */
  function picture(prompt, test) {
    var m = /!\[[^\]]*\]\(([^)\s]+)/.exec(prompt || ''); if (!m) return Promise.resolve({ has: false });
    if (/^https?:/i.test(m[1])) return Promise.resolve({ has: true });
    return (/^data:/.test(m[1]) ? fetch(m[1]).then(function (r) { return r.blob(); }) : Store.mediaBlob(test, m[1])).then(function (blob) {
      return new Promise(function (ok, no) {
        var url = URL.createObjectURL(blob), img = new Image(); img.onerror = function () { URL.revokeObjectURL(url); no(new Error('image')); };
        img.onload = function () {
          var w = img.naturalWidth || 1000, hh = img.naturalHeight || 750, s = Math.min(1, 1568 / Math.max(w, hh)), c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(hh * s);
          var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); ok({ has: true, data: c.toDataURL('image/png').split(',')[1], blob: blob, name: m[1] });
        };
        img.src = url;
      });
    }).catch(function () { return { has: true }; });
  }
  function plainPrompt(md) { var d = h('div', { html: P.markdown(String(md || '').replace(/!\[[^\]]*\]\([^)]*\)/g, '')) }); d.querySelectorAll('p,li,h1,h2,h3,tr').forEach(function (x) { x.appendChild(document.createTextNode('\n')); }); return d.textContent.replace(/\n{2,}/g, '\n').trim(); }

  function askKey(why) {
    var k = h('input', { type: 'password', value: MK.key(), autocomplete: 'off', placeholder: 'sk-ant-\u2026' }), stay = h('input', { type: 'checkbox' }); stay.checked = MK.remembered();
    return U.dialog({ title: 'Khóa Claude API', body: [why ? h('p.warnword', why) : null,
      h('p', 'Phần chấm bài chạy bằng Claude, dùng khóa API của bạn. Mỗi task tốn khoảng 5.000–10.000 đồng (ước tính), trừ vào tài khoản API của bạn.'),
      h('ol.steps', h('li', 'Mở ', h('a', { href: 'https://platform.claude.com/settings/keys', target: '_blank', rel: 'noopener' }, 'trang khóa API của Claude'), ' rồi đăng nhập. Tài khoản API tách riêng với gói Claude trả theo tháng và cần nạp tiền trước.'), h('li', 'Tạo khóa mới, chép lại và dán vào ô dưới đây.')),
      h('label.field', h('span', 'Khóa API'), k), h('label.inline', stay, 'Nhớ khóa trên máy này (chỉ chọn nếu là máy riêng của bạn)'),
      h('p.muted.small', 'Khóa chỉ nằm trong trình duyệt này và chỉ được gửi tới Claude. Đề và bài viết được gửi tới Claude để chấm; Anthropic có thể lưu tối đa 30 ngày.')],
      buttons: [{ label: 'Đóng', value: false }].concat(MK.key() ? [{ label: 'Xóa khóa', value: 'del' }] : [], [{ label: 'Lưu', value: true, primary: true }]) }).then(function (v) {
      if (v === 'del') { MK.saveKey(''); U.toast('Đã xóa khóa'); return ''; }
      if (!v) return ''; var s = k.value.trim(); if (!s) return askKey('Bạn chưa dán khóa.'); MK.saveKey(s, stay.checked); return s;
    });
  }

  /* o: {attempt, test, index, prompt, task, minWords, text, save(), apply([4 bands])} */
  function box(o) {
    var saved = (o.attempt.ai || {})[o.index], essay = h('div.essaytext'), panel = h('div.aimark', { lang: 'vi' }), ctrl = null, shown = -1, marks = [];
    var draw = function () { drawEssay(); drawPanel(); };
    function drawEssay() {
      U.clear(essay); marks = []; if (!o.text) { essay.appendChild(h('i', 'No answer')); return; }
      var at = 0; (saved ? saved.errors : []).forEach(function (e, i) {
        essay.appendChild(document.createTextNode(o.text.slice(at, e.at[0])));
        marks[i] = h('button.err', { type: 'button', class: e.type, 'aria-label': 'Lỗi ' + (i + 1) + ': ' + o.text.slice(e.at[0], e.at[1]), onclick: function () { focus(i, true); } }, o.text.slice(e.at[0], e.at[1]), h('sup', { 'aria-hidden': 'true' }, i + 1));
        essay.appendChild(marks[i]); at = e.at[1];
      }); essay.appendChild(document.createTextNode(o.text.slice(at)));
    }
    function focus(i, fromText) {
      var rows = panel.querySelectorAll('.errs li'); if (shown >= 0) { marks[shown].classList.remove('on'); rows[shown].classList.remove('on'); }
      shown = i; marks[i].classList.add('on'); rows[i].classList.add('on'); var d = rows[i].closest('details'); if (d) d.open = true;
      (fromText ? rows[i] : marks[i]).scrollIntoView({ block: 'center' });
    }
    function job() {
      return picture(o.prompt, o.test).then(function (p) { return { pic: p, job: { task: o.task, question: plainPrompt(o.prompt), essay: o.text, minWords: o.minWords, image: p.data || null, hasImage: p.has } }; });
    }
    function done(r) { saved = r; o.attempt.ai = o.attempt.ai || {}; o.attempt.ai[o.index] = r; shown = -1; o.apply(MK.KEYS.map(function (k) { return r.bands[k]; })); draw(); }
    function run() {
      var k = MK.key(); if (!k) { askKey().then(function (x) { if (x) run(); }); return; }
      ctrl = new AbortController(); var note = h('p', { role: 'status' }, 'Đang chấm lượt 1 và 2. Việc này thường mất khoảng một phút.'); U.clear(panel);
      panel.appendChild(h('div.working', h('div.spin', { 'aria-hidden': 'true' }), note, h('button.btn.small', { type: 'button', onclick: function () { ctrl.abort(); } }, 'Dừng')));
      job().then(function (j) { return MK.mark(j.job, k, ctrl.signal, function (n) { note.textContent = n === 1 ? 'Đã xong lượt 1, đang chờ lượt 2.' : n === 2 ? 'Đang so sánh hai lượt. Nếu lệch nhau thì chấm thêm lượt 3.' : 'Sắp xong.'; }); })
        .then(function (r) { ctrl = null; done(r); U.toast('Đã chấm xong Task ' + o.task); }, function (e) {
          if (ctrl) ctrl.abort(); ctrl = null; draw(); if (e.code === 'key') return askKey(e.message).then(function (x) { if (x) run(); });
          if (!e.code) console.error(e); U.toast(e.code ? e.message : 'Không chấm được. Bạn hãy thử lại.', e.code === 'stopped' ? '' : 'bad');
        });
    }
    function viaChat() {
      job().then(function (j) {
        var area = h('textarea', { 'aria-label': 'Câu trả lời của Claude', placeholder: 'Dán toàn bộ câu trả lời vào đây' }), err = h('p.warnword', { role: 'alert' });
        var open = function () {
          return U.dialog({ title: 'Chấm miễn phí qua khung chat Claude', body: [h('ol.steps',
            h('li', h('button.btn.small', { type: 'button', onclick: function () { U.copy(MK.chatText(j.job)).then(function () { U.toast('Đã chép yêu cầu chấm'); }, function () { U.toast('Trình duyệt chặn việc sao chép.', 'bad'); }); } }, 'Chép yêu cầu chấm')),
            j.pic.blob ? h('li', h('button.btn.small', { type: 'button', onclick: function () { U.download('task-' + o.task + '-' + j.pic.name.split('/').pop(), j.pic.blob); } }, 'Tải hình của đề'), ' để gửi kèm.') : j.pic.has ? h('li', 'Lưu hình của đề để gửi kèm.') : null,
            h('li', 'Mở ', h('a', { href: 'https://claude.ai/new', target: '_blank', rel: 'noopener' }, 'claude.ai'), ', dán yêu cầu' + (j.pic.has ? ', đính kèm hình' : '') + ' rồi gửi.'), h('li', 'Chép toàn bộ câu trả lời và dán vào ô dưới đây.')), area, err,
            h('p.muted.small', 'Cách này chỉ chấm một lượt nên kém ổn định hơn cách chấm tự động (2 đến 3 lượt).')],
            buttons: [{ label: 'Đóng', value: false }, { label: 'Xem kết quả', value: true, primary: true }] }).then(function (v) {
            if (!v) return; try { done(MK.fromChat(area.value, j.job)); } catch (e) { err.textContent = e.message; return open(); }
          });
        }; return open();
      });
    }
    function quick(at) {
      if (o.task !== 2 || !o.text) return;
      EST.load().then(function (d) {
        var e = EST.estimate(o.text, plainPrompt(o.prompt), 2, d); if (!e) return;
        at.appendChild(h('p.muted.small', 'Ước lượng nhanh, không dùng AI: khoảng band ', h('b', one(Math.max(3, e.band - .5)) + '–' + one(Math.min(9, e.band + .5))), '. Máy chỉ đo độ dài, từ vựng và kiểu câu, không hiểu nội dung, nên có thể lệch nhiều.'));
      }).catch(function () { /* the estimate is only an extra */ });
    }
    function drawPanel() {
      U.clear(panel); if (!o.text) return;
      if (o.task === 1 && o.test.kind === 'general') { panel.appendChild(h('p.muted', 'Phần chấm bằng AI hiện chỉ dành cho Academic, chưa chấm thư của General Training.')); return; }
      var acts = h('div.actions', h('button.btn', { type: 'button', class: saved ? '' : 'primary', onclick: run }, saved ? 'Chấm lại bằng AI' : 'Chấm bài bằng AI'), h('button.btn', { type: 'button', onclick: viaChat }, 'Chấm miễn phí qua chat'), h('button.btn', { type: 'button', onclick: function () { askKey(); } }, 'Khóa API'));
      if (!saved) { panel.appendChild(acts); quick(panel); return; }
      var r = saved, lo = Math.min.apply(null, r.passes), hi = Math.max.apply(null, r.passes);
      panel.appendChild(h('div.ai-head', h('div', h('span', 'Band ước tính Task ' + o.task), h('b', one(r.band))), h('div', h('p', r.summary),
        h('p.muted.small', (r.passes.length === 1 ? 'Chấm một lượt.' : 'Chấm ' + r.passes.length + ' lượt độc lập: ' + (lo === hi ? 'cùng ra band ' + one(lo) : 'từ ' + one(lo) + ' đến ' + one(hi) + ', lấy mức giữa') + '.') + ' Đây là điểm ước tính cho Academic, có thể lệch khoảng 0,5 band so với giám khảo thật.'))));
      if (r.parts.length) panel.appendChild(h('div', h('h4', 'Bài đã trả lời đủ đề chưa?'), h('ul.parts', r.parts.map(function (p) { return h('li', { class: p.covered }, h('b', COVER[p.covered] || ''), ' ' + p.part); }))));
      panel.appendChild(h('div.ai-crit', MK.KEYS.map(function (k) {
        return h('section', h('div', h('h4', name(k, o.task)), h('b', r.bands[k])), h('p', r.notes[k].evidence), r.bands[k] < 9 && r.notes[k].above ? h('p', h('b', 'Để lên band ' + (r.bands[k] + 1) + ': '), r.notes[k].above) : null,
          r.limits.filter(function (l) { return l.key === k; }).map(function (l) { return h('p.limit', 'Mức trần band ' + l.max + ': ' + l.why); }));
      })));
      if (r.improve.length) panel.appendChild(h('div', h('h4', 'Ba việc nên sửa trước'), h('ol.improve', r.improve.map(function (x) { return h('li', h('p', x.tip), x.before && x.after ? h('div.swap', { lang: 'en' }, h('p', x.before), h('p', x.after)) : null); }))));
      panel.appendChild(r.errors.length ? h('details', { open: true }, h('summary', r.errors.length + ' lỗi được đánh dấu trong bài' + (r.sentences ? ' (' + Math.max(0, r.sentences - r.errorSentences) + '/' + r.sentences + ' câu không có lỗi ngữ pháp)' : '')), h('ol.errs', r.errors.map(function (e, i) {
        return h('li', h('button', { type: 'button', onclick: function () { focus(i); } }, h('del', { lang: 'en' }, o.text.slice(e.at[0], e.at[1])), ' → ', h('ins', { lang: 'en' }, e.fix || '(bỏ)')), h('p', h('b', TYPES[e.type] || 'Lỗi'), '. ' + e.why));
      }))) : h('p', 'Không có lỗi nào được đánh dấu.'));
      panel.appendChild(acts);
    }
    draw(); return { essay: essay, panel: panel };
  }
  global.Marking = { box: box };
})(window);
