/* Admin: danh sách đề, trình soạn đề (kèm audio và ảnh) và nút đăng lên GitHub. Phần này dành cho chủ web nên viết bằng tiếng Việt. */
(function (global) {
  'use strict';
  var h = U.h, SKILLS = ['listening', 'reading', 'writing'], NAMES = { listening: 'Listening', reading: 'Reading', writing: 'Writing' };

  /* ---------- shape of a test ---------- */
  function str(x) { return typeof x === 'string' ? x : ''; }
  function normalize(t) {
    var o = { v: 1, id: str(t.id) || U.uid('t'), title: str(t.title), kind: t.kind === 'general' ? 'general' : 'academic', desc: str(t.desc), createdAt: +t.createdAt || Date.now(), updatedAt: +t.updatedAt || Date.now(), media: {} };
    if (t.publishedAt) o.publishedAt = +t.publishedAt;
    Object.keys(t.media || {}).forEach(function (k) { if (/^[\w.-]+$/.test(k)) o.media[k] = Object.assign({}, t.media[k]); });
    var parts = function (s, n, f) { var l = (s && Array.isArray(s.parts) ? s.parts : []).map(f); while (l.length < n) l.push(f({})); return l; };
    o.listening = { audio: str((t.listening || {}).audio) || null, split: !!(t.listening || {}).split, parts: parts(t.listening, 4, function (p) { return { audio: str(p.audio) || null, content: str(p.content), transcript: str(p.transcript) }; }) };
    if (o.listening.parts.some(function (p) { return p.audio; })) o.listening.split = true;
    o.reading = { minutes: +(t.reading || {}).minutes || 60, parts: parts(t.reading, 3, function (p) { return { passage: str(p.passage), content: str(p.content) }; }) };
    o.writing = { minutes: +(t.writing || {}).minutes || 60, parts: parts(t.writing, 2, function (p) { return { prompt: str(p.prompt), model: str(p.model), minWords: +p.minWords || 0 }; }) };
    o.writing.parts.forEach(function (p, i) { if (!p.minWords) p.minWords = i ? 250 : 150; });
    return o;
  }
  function problems(t) {
    var out = [];
    ['listening', 'reading'].forEach(function (s) {
      var parsed = P.parseSection(t[s]), total = 0;
      parsed.forEach(function (p, i) { total += p.count; p.issues.forEach(function (x) { out.push(Object.assign({ skill: s, part: i }, x)); }); });
      if (total && s === 'listening' && !ExamView.audioFiles(t).length) out.push({ skill: s, part: 0, level: 'warn', msg: 'Bài Listening chưa có audio.' });
      if (total && total !== 40) out.push({ skill: s, part: 0, level: 'warn', msg: 'Bài ' + NAMES[s] + ' có ' + total + ' câu (đề thật có 40 câu).' });
    });
    return out;
  }
  function pruneMedia(t) {
    var text = JSON.stringify([t.listening, t.reading, t.writing]);
    Object.keys(t.media).forEach(function (k) { if (text.indexOf(k) < 0) delete t.media[k]; });
    return t;
  }

  /* ---------- GitHub connection ---------- */
  function connect() {
    var c = GH.config();
    var f = { owner: h('input', { type: 'text', value: c.owner, autocapitalize: 'off', spellcheck: 'false' }), repo: h('input', { type: 'text', value: c.repo, autocapitalize: 'off', spellcheck: 'false' }), branch: h('input', { type: 'text', value: c.branch, autocapitalize: 'off', spellcheck: 'false' }),
      token: h('input', { type: 'password', value: c.token, autocomplete: 'off', placeholder: 'github_pat_\u2026' }), remember: h('input', { type: 'checkbox' }) };
    f.remember.checked = c.remember;
    var field = function (label, el) { return h('label.field', h('span', label), el); };
    return U.dialog({
      title: 'Kết nối GitHub để đăng đề', body: [
        h('ol.steps', h('li', 'Mở ', h('a', { href: 'https://github.com/settings/personal-access-tokens/new', target: '_blank', rel: 'noopener' }, 'trang tạo token của GitHub'), '.'),
          h('li', 'Mục Repository access: chọn Only select repositories, rồi chọn repo của web này.'), h('li', 'Mục Permissions: thêm Contents, chọn Read and write.'), h('li', 'Tạo token rồi dán vào ô bên dưới.')),
        h('div.two', field('Tài khoản GitHub', f.owner), field('Tên repo', f.repo)), field('Nhánh', f.branch), field('Token', f.token),
        h('label.inline', f.remember, 'Nhớ token trên máy này (chỉ chọn nếu là máy riêng của bạn)')],
      buttons: [{ label: 'Đóng', value: false }, { label: 'Kiểm tra và lưu', value: true, primary: true }]
    }).then(function (ok) {
      if (!ok) return null;
      var n = { owner: f.owner.value.trim(), repo: f.repo.value.trim(), branch: f.branch.value.trim() || 'main', token: f.token.value.trim(), remember: f.remember.checked };
      GH.save(n);
      if (!n.owner || !n.repo || !n.token) { U.toast('Cần điền đủ tài khoản, tên repo và token.', 'bad'); return connect(); }
      return GH.check(n).then(function () { U.toast('Đã kết nối với ' + n.owner + '/' + n.repo); return n; }, function (e) { U.toast(e.message, 'bad'); return connect(); });
    });
  }
  function ready() { var c = GH.config(); return c.owner && c.repo && c.token ? Promise.resolve(c) : connect(); }

  function publish(t) {
    var list = problems(t), bad = list.filter(function (x) { return x.level === 'error'; });
    if (!SKILLS.some(function (s) { return Store.summary(t)[s]; })) { U.toast('Đề chưa có câu hỏi nào.', 'bad'); return Promise.resolve(null); }
    if (!t.title.trim()) { U.toast('Đặt tên đề trước khi đăng.', 'bad'); return Promise.resolve(null); }
    var ask = list.length ? U.dialog({ title: bad.length ? 'Đề còn ' + bad.length + ' lỗi' : 'Kiểm tra lại trước khi đăng', body: h('ul.issues', list.slice(0, 12).map(function (x) { return h('li', { class: x.level }, NAMES[x.skill] + ', part ' + (x.part + 1) + ': ' + x.msg); })),
      buttons: [{ label: 'Quay lại sửa', value: false }, { label: 'Vẫn đăng', value: true, primary: true }] }) : Promise.resolve(true);
    return ask.then(function (go) {
      if (!go) return null;
      return ready().then(function (c) {
        if (!c) return null;
        var bar = h('i'), text = h('span', 'Đang chuẩn bị\u2026');
        var wrap = h('div.dialog-wrap', h('div.dialog', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Đang đăng đề' }, h('h2', 'Đang đăng đề'), h('div.loadbar', h('div', bar), text), h('p.muted', 'Đừng đóng tab này cho đến khi xong.')));
        var stay = function (e) { e.preventDefault(); e.returnValue = ''; };
        document.body.appendChild(wrap); global.addEventListener('beforeunload', stay);
        var end = function () { wrap.remove(); global.removeEventListener('beforeunload', stay); };
        return GH.publish(c, pruneMedia(normalize(t)), function (v, msg) { bar.style.width = Math.round(v * 100) + '%'; text.textContent = msg + ' ' + Math.round(v * 100) + '%'; }).then(function (done) {
          end();
          return Store.saveTest(done).catch(function () {}).then(function () {
            U.toast('Đã đăng "' + done.title + '". GitHub cần khoảng 1–2 phút để cập nhật web.'); return done;
          });
        }, function (e) { end(); console.error(e); return U.dialog({ title: 'Chưa đăng được', body: h('p', e.message), buttons: [{ label: 'Sửa kết nối GitHub', value: 'gh' }, { label: 'Đóng', value: null, primary: true }] }).then(function (v) { if (v === 'gh') return connect().then(function () { return null; }); return null; }); });
      });
    });
  }

  /* ---------- import and export ---------- */
  function toDataURL(blob) { return new Promise(function (ok, no) { var f = new FileReader(); f.onload = function () { ok(f.result); }; f.onerror = function () { no(f.error); }; f.readAsDataURL(blob); }); }
  function exportTest(id) {
    return Store.getTest(id).then(function (t) {
      t = pruneMedia(normalize(t)); var files = {};
      return Object.keys(t.media).reduce(function (p, k) { return p.then(function () { return Store.mediaBlob(t, k); }).then(toDataURL).then(function (d) { files[k] = d; }); }, Promise.resolve())
        .then(function () { U.download((U.slug(t.title) || 'ielts-test') + '.json', new Blob([JSON.stringify({ format: 'ielts-mock-test', test: t, files: files })], { type: 'application/json' })); });
    });
  }
  /* A file holds one test, or several: {tests: [{test, files}, …]}. Resolves with the list of new tests. */
  function importFile(file) {
    return new Response(file).text().then(function (text) {
      if (!/^\s*\{/.test(text)) return [{ test: P.parseBundle(text), files: {} }];
      var raw = JSON.parse(text);
      return Array.isArray(raw.tests) ? raw.tests : [raw.test ? raw : { test: raw }];
    }).then(function (items) {
      var base = Date.now();
      return items.reduce(function (p, item, i) {
        return p.then(function (done) { return importOne(item, file.name, base + items.length - i).then(function (t) { done.push(t); return done; }); });
      }, Promise.resolve([]));
    });
  }
  function importOne(item, fileName, stamp) {
    return Promise.resolve().then(function () {
      var raw = item.test, files = item.files || {};
      if (!raw || typeof raw !== 'object' || (!raw.listening && !raw.reading && !raw.writing)) throw new Error('format');
      var t = normalize(raw); t.id = U.uid('t'); t.createdAt = t.updatedAt = stamp; delete t.publishedAt;
      if (!t.title) t.title = fileName.replace(/\.\w+$/, '');
      var names = Object.keys(t.media);
      return names.reduce(function (p, k) {
        return p.then(function () {
          var m = t.media[k] = { type: str(t.media[k].type), size: +t.media[k].size || 0, rev: Date.now(), dur: +t.media[k].dur || 0 };
          if (!/^data:/.test(files[k] || '')) { delete t.media[k]; return; }
          var i = files[k].indexOf(','), bin = atob(files[k].slice(i + 1)), a = new Uint8Array(bin.length);
          for (var j = 0; j < bin.length; j++) a[j] = bin.charCodeAt(j);
          m.size = a.length; return Store.putMedia(t.id, k, new Blob([a], { type: m.type }), m.rev);
        });
      }, Promise.resolve()).then(function () {
        if (t.listening.audio && !t.media[t.listening.audio]) t.listening.audio = null;
        t.listening.parts.forEach(function (p) { if (p.audio && !t.media[p.audio]) p.audio = null; });
        return Store.saveTest(t);
      }).then(function () { return t; });
    });
  }

  /* ---------- list ---------- */
  function list(root) {
    var main = Pages.frame(root, 'admin'), gone = false;
    var file = h('input.visually-hidden', { type: 'file', accept: '.json,.txt', onchange: function () {
      var f = file.files[0]; file.value = ''; if (!f) return;
      importFile(f).then(function (l) { if (l.length === 1) location.hash = '#/admin/edit/' + l[0].id; else { U.toast('Đã nhập ' + l.length + ' đề'); draw(); } }).catch(function (e) { console.error(e); U.toast(e && e.name === 'QuotaExceededError' ? 'Bộ nhớ trình duyệt đã đầy.' : 'File này không phải file đề hợp lệ.', 'bad'); });
    } });
    main.appendChild(h('div.result-head', h('h1', 'Quản lý đề'), h('div.actions', h('label.btn', file, U.icon('upload'), 'Nhập file đề'), h('button.btn.primary', { type: 'button', onclick: function () {
      var t = normalize({ title: 'Đề mới' }); Store.saveTest(t).then(function () { location.hash = '#/admin/edit/' + t.id; }).catch(function () { U.toast('Trình duyệt không cho lưu dữ liệu.', 'bad'); });
    } }, U.icon('plus'), 'Tạo đề mới'))));
    var gh = h('div.ghbar'); main.appendChild(gh);
    var body = h('div', h('p.muted', 'Đang tải\u2026')); main.appendChild(body);
    function drawGH() {
      var c = GH.config(), on = c.token && c.owner && c.repo;
      U.clear(gh);
      gh.appendChild(h('p', on ? ['Đề được đăng lên ', h('b', c.owner + '/' + c.repo), '.'] : 'Đề bạn tạo đang chỉ lưu trên máy này. Kết nối GitHub để đăng cho mọi người cùng làm.'));
      gh.appendChild(h('div.actions', on ? h('button.btn', { type: 'button', onclick: function () { GH.save(Object.assign(c, { token: '', remember: false })); drawGH(); } }, 'Ngắt kết nối') : null, h('button.btn', { type: 'button', onclick: function () { connect().then(drawGH); } }, on ? 'Đổi kết nối' : 'Kết nối GitHub')));
    }
    function draw() {
      return Store.list().then(function (l) {
        if (gone) return; U.clear(body);
        if (!l.length) { body.appendChild(h('div.empty', h('h2', 'Chưa có đề nào'), h('p', 'Bấm "Tạo đề mới", hoặc nhập một file đề có sẵn.'))); return; }
        body.appendChild(h('div.hist', l.map(function (t) {
          var state = t.waiting ? 'Đã đăng, chờ GitHub cập nhật' : t.published ? (t.changed ? 'Đã sửa, chưa đăng lại' : 'Đã đăng') : 'Nháp trên máy này';
          var act = function (label, fn, cls) { var b = h('button.btn.small', { type: 'button', class: cls || '', onclick: function () { b.disabled = true; Promise.resolve(fn()).catch(function (e) { console.error(e); U.toast(e.message || 'Có lỗi xảy ra.', 'bad'); }).then(function () { b.disabled = false; }); } }, label); return b; };
          return h('div.hist-row', h('a', { href: '#/admin/edit/' + encodeURIComponent(t.id) }, h('b', t.title), h('span', state + '. Listening ' + t.listening + ', Reading ' + t.reading + ', Writing ' + t.writing)),
            h('div.actions', h('a.btn.small', { href: '#/admin/edit/' + encodeURIComponent(t.id) }, 'Sửa'),
              t.local && (!t.published || t.changed) && !t.waiting ? act('Đăng', function () { return Store.getTest(t.id).then(normalize).then(publish).then(function (r) { drawGH(); if (r) { return Store.loadManifest(true).catch(function () {}).then(draw); } }); }, 'primary') : null,
              act('Xuất file', function () { return exportTest(t.id); }), act('Xóa', function () { return remove(t); })));
        })));
      }).catch(function (e) { console.error(e); if (!gone) U.clear(body).appendChild(h('p.bad', 'Không đọc được danh sách đề. Tải lại trang để thử lại.')); });
    }
    function remove(t) {
      var online = t.published || t.waiting;
      var buttons = [{ label: 'Hủy', value: null }];
      if (t.local) buttons.push({ label: online ? 'Chỉ xóa bản trên máy này' : 'Xóa', value: 'local', danger: true });
      if (online) buttons.push({ label: 'Gỡ khỏi web', value: 'all', danger: true });
      return U.dialog({ title: 'Xóa "' + t.title + '"?', body: h('p', online ? 'Gỡ khỏi web nghĩa là mọi người sẽ không thấy đề này nữa.' : 'Đề và audio lưu trên máy này sẽ mất.'), buttons: buttons }).then(function (v) {
        if (!v) return;
        if (v === 'local') return Store.deleteTest(t.id).then(draw);
        return ready().then(function (c) { if (!c) return; return GH.unpublish(c, t.id, t.title).then(function () { return Store.deleteTest(t.id); }).then(function () {
          return Store.loadManifest().then(function (m) { m.tests = m.tests.filter(function (x) { return x.id !== t.id; }); }).catch(function () {});
        }).then(function () { U.toast('Đã gỡ đề. Web cập nhật sau 1–2 phút.'); return draw(); }); });
      });
    }
    drawGH(); draw();
    return function () { gone = true; };
  }

  /* ---------- builder ---------- */
  var TEMPLATES = [
    ['Điền từ (ghi chú, câu, form)', '@gap\nComplete the notes below.\nWrite **ONE WORD ONLY** for each answer.\n---\n# Title\n- Name: [[Sarah]]\n- Day: [[Monday / Mon]]\n'],
    ['Điền từ vào bảng', '@gap\nComplete the table below.\nWrite **ONE WORD AND/OR A NUMBER** for each answer.\n---\n| Day | Activity | Price |\n|---|---|---|\n| Monday | [[swimming]] | £5 |\n| Tuesday | tennis | £[[12]] |\n'],
    ['Flow chart', '@gap flow\nComplete the flow chart below.\nWrite **ONE WORD ONLY** for each answer.\n---\nCollect the [[leaves]]\n\nDry them in the [[sun]]\n\nStore them in a cool place\n'],
    ['Điền từ, có danh sách từ', '@bank\nComplete the summary using the list of words, **A–D**, below.\n---\nA. energy\nB. water\nC. time\nD. money\n===\nPlants need [[B]] and also [[A]] from the sun.\n'],
    ['Trả lời ngắn', '@short\nAnswer the questions below.\nWrite **NO MORE THAN TWO WORDS** for each answer.\n---\n? What do the students need to bring? => (a) notebook\n? Where will they meet? => library / the library\n'],
    ['Trắc nghiệm 1 đáp án', '@mcq\nChoose the correct letter, **A**, **B** or **C**.\n---\n? The speaker says that the course is\nA. too short.\n*B. very popular.\nC. expensive.\n'],
    ['Trắc nghiệm nhiều đáp án', '@multi\nChoose **TWO** letters, **A–E**.\n---\n? Which **TWO** things does the speaker mention?\n*A. price\nB. colour\nC. size\n*D. weight\nE. age\n'],
    ['True / False / Not Given', '@tfng\nDo the following statements agree with the information given in the passage?\n---\n? The museum opened in 1950. => TRUE\n? Entry is free for everyone. => FALSE\n? The café is popular with students. => NOT GIVEN\n'],
    ['Yes / No / Not Given', '@ynng\nDo the following statements agree with the views of the writer?\n---\n? Cities should have more trees. => YES\n? Cars are not a problem. => NO\n'],
    ['Nối đáp án (kéo thả)', '@match\nChoose the correct answer for each person.\n---\nA. likes the idea\nB. is not sure\nC. disagrees\n? Tom => A\n? Mary => C\n'],
    ['Nối bằng bảng chọn', '@grid\nMatch each statement with the correct person, **A–C**.\n**NB** You may use any letter more than once.\n---\nA. John Smith\nB. Mary Jones\nC. Alan Brown\n? The cost is too high. => B\n? More research is needed. => A\n'],
    ['Bản đồ, sơ đồ', '@grid\nLabel the map below.\nChoose the correct letter, **A–H**, for each place.\n---\noptions: A-H\n? library => C\n? car park => F\n'],
    ['Nối tiêu đề với đoạn', '@headings\nChoose the correct heading for each paragraph.\n---\ni. A new beginning\nii. The cost of change\niii. Problems with the plan\niv. A surprising result\n? Paragraph A => iii\n? Paragraph B => i\n']
  ];
  var FORMAT = [
    'Mỗi nhóm câu hỏi bắt đầu bằng một dòng @loại. Dòng hướng dẫn viết ngay dưới, rồi đến dòng ---, rồi nội dung. Số câu tự đánh theo thứ tự.', '',
    '@gap       Điền từ. Đáp án đặt trong [[ ]]; nhiều đáp án đúng cách nhau bằng " / ". Phần có hoặc không đều được thì đặt trong ngoặc tròn: [[(the) library]]. Dùng # tiêu đề, - gạch đầu dòng, | bảng |.',
    '@gap flow  Như trên, mỗi đoạn thành một ô của flow chart.',
    '@bank      Danh sách "A. từ", một dòng ===, rồi đoạn văn có [[A]].',
    '@short     ? câu hỏi => đáp án',
    '@mcq       ? câu hỏi, rồi các dòng A. B. C.; đặt dấu * trước đáp án đúng.',
    '@multi     Như @mcq nhưng có nhiều dấu *. Hai đáp án đúng thì tính là hai câu.',
    '@tfng      ? câu => TRUE, FALSE hoặc NOT GIVEN',
    '@ynng      ? câu => YES, NO hoặc NOT GIVEN',
    '@match     Danh sách "A. lựa chọn", rồi ? mục => A (kéo thả)',
    '@grid      Như @match nhưng là bảng chọn. Chỉ cần chữ cái thì viết: options: A-H',
    '@headings  Danh sách "i. tiêu đề", rồi ? Paragraph A => iii. Trong bài đọc, đầu mỗi đoạn ghi [A], [B]…', '',
    'Giải thích: >> 7. nội dung giải thích câu 7 (muốn xuống dòng thì dòng sau cũng bắt đầu bằng >>)',
    'Chỗ chứa đáp án: @@ 7. chép nguyên văn câu trong bài đọc hoặc lời thoại, đặt **từ quyết định** trong dấu sao đôi. Học viên bấm một nút là thấy đúng chỗ đó.', '**chữ đậm**   *chữ nghiêng*   ![mô tả](ten-anh.png)'
  ].join('\n');
  function aiPrompt() {
    return ['Convert the IELTS test I give you into the plain-text format below. Copy the wording of the test exactly. Do not add, translate or invent anything. Return only the text, in one code block.', '',
      'If an answer key is included, use it. If an answer is missing, solve the question yourself and add " (check)" to its ">>" explanation line.', '',
      'FILE LAYOUT', 'title: …', 'kind: academic   (or: general)', '', '=== LISTENING 1 ===', '(question groups of Part 1; then LISTENING 2, 3, 4)', '=== TRANSCRIPT 1 ===', '(transcript of Part 1, one line per speaker: "Name: text"; leave the section out if there is none)',
      '=== PASSAGE 1 ===', '# Title of the passage', '(paragraphs separated by blank lines; if paragraphs are lettered, start each one with [A], [B] …)', '=== QUESTIONS 1 ===', '(question groups of Passage 1; then PASSAGE 2 / QUESTIONS 2 …)',
      '=== WRITING 1 ===', '(task 1, then WRITING 2)', '=== MODEL 1 ===', '(sample answer, if there is one)', '',
      'QUESTION GROUPS', 'Questions are numbered automatically in order, so never write question numbers. A group is "@type", the instructions, a line "---", then the questions. Do not write "Questions 1-5".', '',
      TEMPLATES.map(function (t) { return t[1]; }).join('\n'), '',
      'RULES', '- @gap: put the answer in [[ ]] where the gap is; separate accepted answers with " / ".', '- @mcq and @multi: put * before each right choice.', '- @multi: a question with two right choices counts as two question numbers.',
      '- For a map, plan or chart write ![short description](image.png) on its own line after "---"; I will add the picture.', '- After each group add two things for EVERY question. First, where the answer is: "@@ 7. exact words copied from the passage or transcript", one or two sentences, with the decisive words in **double asterisks**.',
      '- Second, an explanation in clear, simple Vietnamese, one line per part, every line starting with ">>": ">> 7. **Dịch câu hỏi:** …", ">> **Dịch đoạn chứa đáp án:** …", ">> **Từ khóa:** - word in the question = word in the text", ">> **Vì sao:** why this answer is right and why the tempting wrong answers are wrong".', '', 'Here is the test:'].join('\n');
  }

  function builder(root, id) {
    var t = null, gone = false, state = { skill: 'listening', part: 0, sub: 0, key: false }, ui = {};
    U.clear(root).appendChild(h('div.empty', 'Đang mở đề\u2026'));
    Store.getTest(id).then(function (x) {
      if (gone) return;
      if (!x) { U.clear(root).appendChild(h('div.empty', h('h1', 'Không tìm thấy đề'), h('a.btn.primary', { href: '#/admin' }, 'Quản lý đề'))); return; }
      t = normalize(x); draw();
    }).catch(function (e) { console.error(e); if (!gone) U.clear(root).appendChild(h('div.empty', h('h1', 'Không mở được đề'), h('a.btn.primary', { href: '#/admin' }, 'Quản lý đề'))); });

    var dirty = false;
    function write() {
      if (!dirty) return Promise.resolve();
      dirty = false;
      return Store.saveTest(JSON.parse(JSON.stringify(t))).then(function () { if (!dirty && ui.saved) ui.saved.textContent = 'Đã lưu trên máy này'; }, function (e) { console.error(e); dirty = true; if (ui.saved) ui.saved.textContent = 'Chưa lưu được'; U.toast('Không lưu được: bộ nhớ trình duyệt đã đầy hoặc bị chặn.', 'bad'); });
    }
    var later = U.debounce(write, 500), preview = U.debounce(drawPreview, 200);
    function changed(now) { t.updatedAt = Date.now(); dirty = true; ui.saved.textContent = 'Đang lưu\u2026'; if (now) { later.cancel(); return write(); } later(); }
    function onHide() { if (document.visibilityState === 'hidden') write(); }
    document.addEventListener('visibilitychange', onHide);

    function draw() {
      ui.saved = h('span.muted.small', { role: 'status' }, 'Đã lưu trên máy này');
      var title = h('input.title-in', { type: 'text', value: t.title, 'aria-label': 'Tên đề', placeholder: 'Tên đề', maxlength: 120, oninput: function () { t.title = title.value; changed(); } });
      var kind = h('select', { 'aria-label': 'Loại đề', onchange: function () { t.kind = kind.value; changed(); } }, h('option', { value: 'academic' }, 'Academic'), h('option', { value: 'general' }, 'General Training')); kind.value = t.kind;
      ui.pub = h('button.btn.primary', { type: 'button', onclick: function () { ui.pub.disabled = true; write().then(function () { return publish(t); }).then(function (r) { if (r && !gone) { t = normalize(r); drawEditor(); } }).then(function () { ui.pub.disabled = false; }); } }, 'Đăng lên web');
      ui.tabs = h('div.btabs', { role: 'tablist' }); ui.edit = h('section.bedit'); ui.view = h('section.bview');
      U.clear(root).appendChild(h('div.builder',
        h('header.bhead', h('a.back', { href: '#/admin' }, 'Quản lý đề'), title, kind, ui.saved, h('div.actions', h('button.btn', { type: 'button', onclick: paste }, 'Dán cả đề'),
          h('button.btn', { type: 'button', onclick: function () { write().then(function () { location.hash = '#/test/' + t.id; }); } }, 'Làm thử'), ui.pub)),
        ui.tabs, h('div.bmain', ui.edit, ui.view)));
      drawEditor();
    }
    function parts() { return t[state.skill].parts; }
    function fields() {
      return state.skill === 'listening' ? [['content', 'Câu hỏi'], ['transcript', 'Transcript']] : state.skill === 'reading' ? [['passage', 'Bài đọc'], ['content', 'Câu hỏi']] : [['prompt', 'Đề bài'], ['model', 'Bài mẫu']];
    }
    function drawTabs() {
      var s = Store.summary(t); U.clear(ui.tabs);
      SKILLS.forEach(function (k) {
        ui.tabs.appendChild(h('button', { type: 'button', role: 'tab', 'aria-selected': state.skill === k, onclick: function () { if (state.skill === k) return; state.skill = k; state.part = 0; state.sub = 0; drawEditor(); } }, NAMES[k], h('small', k === 'writing' ? s[k] + ' task' : s[k] + ' câu')));
      });
    }
    function drawEditor() {
      drawTabs();
      var p = parts()[state.part], fs = fields(), f = fs[state.sub], questionsTab = f[0] === 'content';
      U.clear(ui.edit);
      if (state.skill === 'listening') ui.edit.appendChild(audioBox());
      else ui.edit.appendChild(h('label.inline', 'Thời gian làm bài (phút)', (function () { var i = h('input.mini', { type: 'number', min: 1, max: 240, value: t[state.skill].minutes, onchange: function () { t[state.skill].minutes = Math.max(1, Math.min(240, Math.round(+i.value) || 60)); i.value = t[state.skill].minutes; changed(); } }); return i; })()));
      var word = state.skill === 'writing' ? 'Task ' : state.skill === 'reading' ? 'Passage ' : 'Part ';
      ui.edit.appendChild(h('div.pills', parts().map(function (_, i) { return h('button', { type: 'button', 'aria-pressed': i === state.part, onclick: function () { state.part = i; drawEditor(); } }, word + (i + 1)); }),
        parts().length < 8 ? h('button', { type: 'button', 'aria-label': 'Thêm ' + word, title: 'Thêm ' + word, onclick: function () { parts().push(state.skill === 'listening' ? { audio: null, content: '', transcript: '' } : state.skill === 'reading' ? { passage: '', content: '' } : { prompt: '', model: '', minWords: 250 }); state.part = parts().length - 1; changed(); drawEditor(); } }, U.icon('plus')) : null));
      ui.edit.appendChild(h('div.subtabs', fs.map(function (x, i) { return h('button', { type: 'button', 'aria-pressed': i === state.sub, onclick: function () { state.sub = i; drawEditor(); } }, x[1]); })));
      ui.ta = h('textarea.code', { spellcheck: 'false', value: p[f[0]], 'aria-label': f[1], placeholder: questionsTab ? 'Bấm "Thêm dạng câu hỏi" để chèn mẫu, rồi sửa lại theo đề của bạn.' : f[0] === 'passage' ? '# Tiêu đề bài đọc\n\nDán bài đọc vào đây. Các đoạn cách nhau một dòng trống.' : f[0] === 'transcript' ? 'Woman: Hello…\nMan: Good morning…' : 'Dán nội dung vào đây.' });
      ui.ta.addEventListener('input', function () { p[f[0]] = ui.ta.value; changed(); preview(); });
      ui.ta.addEventListener('paste', function (e) { var im = Array.prototype.filter.call(e.clipboardData.files || [], function (x) { return /^image\//.test(x.type); })[0]; if (im) { e.preventDefault(); addImage(im); } });
      ui.ta.addEventListener('dragover', function (e) { if (e.dataTransfer.types.indexOf('Files') >= 0) e.preventDefault(); });
      ui.ta.addEventListener('drop', function (e) { var im = e.dataTransfer.files[0]; if (!im) return; e.preventDefault(); if (/^image\//.test(im.type)) addImage(im); else U.toast('Kéo file audio vào khung audio phía trên.', 'bad'); });
      var bar = h('div.bar');
      if (questionsTab) {
        var add = h('select', { 'aria-label': 'Thêm dạng câu hỏi', onchange: function () { var x = TEMPLATES[+add.value]; add.value = ''; if (x) insert(x[1], true); } }, h('option', { value: '' }, '+ Thêm dạng câu hỏi'), TEMPLATES.map(function (x, i) { return h('option', { value: i }, x[0]); }));
        bar.appendChild(add);
      }
      if (f[0] !== 'transcript' && f[0] !== 'model') {
        var img = h('input.visually-hidden', { type: 'file', accept: 'image/*', onchange: function () { var x = img.files[0]; img.value = ''; if (x) addImage(x); } });
        bar.appendChild(h('label.btn.small', img, 'Chèn ảnh'));
      }
      if (f[0] === 'passage') bar.appendChild(h('button.btn.small', { type: 'button', onclick: letter }, 'Đánh dấu đoạn A, B, C'));
      bar.appendChild(h('button.btn.small', { type: 'button', onclick: function () { U.dialog({ title: 'Cách viết đề', body: h('pre.format', FORMAT), buttons: [{ label: 'Đóng', value: true, primary: true }] }); } }, 'Cách viết'));
      ui.edit.appendChild(bar); ui.edit.appendChild(ui.ta);
      drawPreview();
    }
    function insert(text, block) {
      var ta = ui.ta, v = ta.value, at = ta.selectionStart, to = ta.selectionEnd;
      if (block) { at = to = document.activeElement === ta || at ? at : v.length; var before = v.slice(0, at); text = (before.trim() ? (/\n\s*\n$/.test(before) ? '' : /\n$/.test(before) ? '\n' : '\n\n') : '') + text + (v.slice(to).trim() ? '\n' : ''); }
      ta.value = v.slice(0, at) + text + v.slice(to); ta.focus(); ta.selectionStart = ta.selectionEnd = at + text.length;
      ta.dispatchEvent(new Event('input'));
    }
    function letter() {
      var n = 0, blocks = ui.ta.value.replace(/\r/g, '').split(/\n\s*\n/);
      ui.ta.value = blocks.map(function (b) { b = b.replace(/^\s*\n/, ''); if (!b.trim() || /^\s*(#|!\[|\||\*[^*])/.test(b) || n > 25) return b; return '[' + String.fromCharCode(65 + n++) + '] ' + b.replace(/^\s*\[[A-Z]\]\s*/, '').trim(); }).join('\n\n');
      ui.ta.dispatchEvent(new Event('input'));
    }

    /* ---------- files ---------- */
    function freeName(name, fallback) {
      var m = String(name).match(/^(.*?)(\.[A-Za-z0-9]{1,5})?$/), base = U.slug(m[1]) || fallback, ext = (m[2] || '').toLowerCase(), out = base + ext, i = 2;
      while (t.media[out]) out = base + '-' + i++ + ext;
      return out;
    }
    function shrink(file) { /* photos from a phone are far larger than the screen needs */
      if (!/^image\/(jpeg|png|webp|bmp)$/.test(file.type) || file.size < 400 * 1024) return Promise.resolve(file);
      return new Promise(function (ok) {
        var url = URL.createObjectURL(file), im = new Image();
        im.onload = function () {
          var k = Math.min(1, 1600 / Math.max(im.width, im.height)), c = h('canvas', { width: Math.round(im.width * k), height: Math.round(im.height * k) }), x = c.getContext('2d');
          x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
          c.toBlob(function (b) { ok(b && b.size < file.size ? new File([b], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file); }, 'image/jpeg', .88);
        };
        im.onerror = function () { URL.revokeObjectURL(url); ok(file); };
        im.src = url;
      });
    }
    function addImage(file) {
      if (!/^image\//.test(file.type)) { U.toast('Hãy chọn một file ảnh.', 'bad'); return; }
      shrink(file).then(function (f) {
        var name = freeName(f.name || 'image.png', 'image'), rev = Date.now();
        return Store.putMedia(t.id, name, f, rev).then(function () { if (gone) return; t.media[name] = { type: f.type, size: f.size, rev: rev }; insert('![' + (state.skill === 'listening' ? 'Map' : 'Image') + '](' + name + ')\n'); changed(true); });
      }).catch(function (e) { console.error(e); U.toast('Không lưu được ảnh: bộ nhớ trình duyệt đã đầy hoặc bị chặn.', 'bad'); });
    }
    var AUDIO = { mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', aac: 'audio/aac', flac: 'audio/flac', webm: 'audio/webm' };
    function audioBox() {
      var L = t.listening;
      var mode = function (split, label) {
        var i = h('input', { type: 'radio', name: 'audiomode', onchange: function () {
          var has = split ? L.audio : L.parts.some(function (p) { return p.audio; });
          (has ? U.dialog({ title: 'Đổi cách tải audio?', body: h('p', 'Audio đang có của bài này sẽ bị bỏ.'), buttons: [{ label: 'Hủy', value: false }, { label: 'Đổi', value: true, primary: true }] }) : Promise.resolve(true)).then(function (ok) {
            if (gone) return;
            if (ok) { if (split && L.audio) { dropMedia(L.audio); L.audio = null; } if (!split) L.parts.forEach(function (p) { if (p.audio) { dropMedia(p.audio); p.audio = null; } }); L.split = split; changed(); }
            drawEditor();
          });
        } }); i.checked = !!L.split === split; return h('label.inline', i, label);
      };
      var owner = L.split ? L.parts[state.part] : L;
      return h('div.audiobox', h('div.audiomode', h('b', 'Audio'), mode(false, 'Một file cho cả bài'), mode(true, 'Mỗi part một file')), zone(owner, L.split ? 'Part ' + (state.part + 1) : 'cả bài'));
    }
    function dropMedia(name) { delete t.media[name]; Store.delMedia(t.id, name).catch(function () {}); }
    function zone(owner, label) {
      var box = h('div.zone'), pick = function () {
        var i = h('input.visually-hidden', { type: 'file', accept: 'audio/*,video/mp4,.mp3,.m4a,.wav,.ogg,.aac,.flac', onchange: function () { var f = i.files[0]; i.value = ''; if (f) take(f); } }); return i;
      };
      box.addEventListener('dragover', function (e) { e.preventDefault(); box.classList.add('over'); });
      box.addEventListener('dragleave', function (e) { if (!box.contains(e.relatedTarget)) box.classList.remove('over'); });
      box.addEventListener('drop', function (e) { e.preventDefault(); box.classList.remove('over'); if (e.dataTransfer.files[0]) take(e.dataTransfer.files[0]); });
      function idle() {
        var m = owner.audio && t.media[owner.audio]; U.clear(box);
        if (!m) { box.classList.remove('full'); box.appendChild(h('p', 'Kéo file audio ' + label + ' vào đây, hoặc')); box.appendChild(h('label.btn.primary', pick(), U.icon('upload'), 'Chọn file audio')); box.appendChild(h('p.muted.small', 'MP3, M4A, WAV, OGG. Nên dùng MP3 để tải nhanh.')); return; }
        box.classList.add('full');
        var player = h('div.zone-player', h('span.muted.small', 'Đang mở audio\u2026')), name = owner.audio;
        box.appendChild(h('div.zone-info', h('b', name), h('span.muted.small', (m.dur ? U.clock(m.dur) + ', ' : '') + U.bytes(m.size)), h('div.actions', h('label.btn.small', pick(), 'Thay file'), h('button.btn.small', { type: 'button', onclick: function () { dropMedia(name); owner.audio = null; changed(); idle(); preview(); } }, 'Xóa'))));
        box.appendChild(player);
        if (m.size > 60 * 1048576) box.appendChild(h('p.warnword.small', 'File khá nặng nên người làm bài sẽ phải chờ tải lâu. Nên đổi sang MP3 64–128 kbps.'));
        Store.mediaBlob(t, name).then(function (b) { if (gone || !box.isConnected || owner.audio !== name) return; var url = URL.createObjectURL(b); urls.push(url); U.clear(player).appendChild(h('audio', { controls: true, src: url, preload: 'metadata' })); })
          .catch(function () { U.clear(player).appendChild(h('span.bad.small', 'Không mở được audio này. Hãy tải file lên lại.')); });
      }
      function take(f) {
        var ext = (f.name.match(/\.(\w+)$/) || [])[1], type = AUDIO[(ext || '').toLowerCase()] || (/^(audio|video)\//.test(f.type) ? f.type : '');
        if (!type) { U.toast('Đây không phải file audio.', 'bad'); return; }
        U.clear(box).appendChild(h('p', 'Đang đọc ' + f.name + '\u2026'));
        var blob = f.slice(0, f.size, type), url = URL.createObjectURL(blob), dur;
        Sound.readDuration(url).then(function (d) {
          dur = d || 0;
          var name = freeName(f.name, 'audio'), rev = Date.now();
          return Store.putMedia(t.id, name, blob, rev).then(function () {
            if (gone) return;
            if (owner.audio) dropMedia(owner.audio);
            owner.audio = name; t.media[name] = { type: type, size: f.size, rev: rev, dur: Math.round(dur) };
            U.toast('Đã thêm audio ' + label); return changed(true);
          });
        }).catch(function (e) { console.error(e); U.toast(e && e.message === 'decode' ? 'Trình duyệt không phát được file này. Hãy đổi sang MP3 rồi thử lại.' : 'Không lưu được audio: bộ nhớ trình duyệt đã đầy hoặc bị chặn.', 'bad'); })
          .then(function () { URL.revokeObjectURL(url); if (!gone) { idle(); preview(); } });
      }
      idle();
      return box;
    }
    var urls = [];

    /* ---------- preview ---------- */
    function drawPreview() {
      if (gone || !t) return;
      drawTabs();
      var keep = ui.view.querySelector('.scroll'), top = keep ? keep.scrollTop : 0, p = parts()[state.part];
      U.clear(ui.view);
      var paper = h('div.exam.sample', { 'data-size': 1, 'data-contrast': 'light' }), sc = h('div.scroll', paper);
      if (state.skill === 'writing') {
        paper.appendChild(h('div.rich.passage.task', { html: P.markdown(p[fields()[state.sub][0]]) })); Store.images(paper, t);
        ui.view.appendChild(h('div.vhead', h('b', 'Xem trước'))); ui.view.appendChild(sc); sc.scrollTop = top; return;
      }
      var all = P.parseSection(t[state.skill]), me = all[state.part], total = all.reduce(function (a, x) { return a + x.count; }, 0);
      var tick = h('input', { type: 'checkbox', onchange: function () { state.key = tick.checked; drawPreview(); } }); tick.checked = state.key;
      ui.view.appendChild(h('div.vhead', h('b', 'Xem trước'), h('span.muted.small', me.count ? 'Câu ' + me.from + '\u2013' + me.to + ', cả bài ' + total + ' câu' : 'Chưa có câu hỏi'), h('label.inline', tick, 'Hiện đáp án')));
      if (me.issues.length) ui.view.appendChild(h('ul.issues', me.issues.map(function (x) {
        return h('li', { class: x.level }, x.line && fields()[state.sub][0] === 'content' ? h('button', { type: 'button', onclick: function () { jump(x.line); } }, 'Dòng ' + x.line) : null, x.msg);
      })));
      var ans = {};
      me.groups.forEach(function (g) { g.questions.forEach(function (q) { if (state.key) { if (q.multi) { ans[q.n] = q.answers[q.n - q.multi.first]; } else ans[q.n] = q.answers[0]; } }); });
      var d = R.part(me, { id: 'pv', mode: state.key ? 'review' : 'exam', test: t, transcript: null, get: function (n) { return ans[n]; }, set: function (n, v) { ans[n] = v; }, result: function () { return true; } });
      var sub = fields()[state.sub][0];
      if (sub === 'transcript') paper.appendChild(h('div.passage.transcript', { html: R.transcript(p.transcript) }));
      else { if (d.left && (sub === 'passage' || me.groups.some(function (g) { return g.type === 'headings'; }))) paper.appendChild(d.left); if (sub !== 'passage') paper.appendChild(d.right); }
      ui.view.appendChild(sc); sc.scrollTop = top;
    }
    function jump(line) {
      var l = ui.ta.value.split('\n'), at = l.slice(0, line - 1).join('\n').length + (line > 1 ? 1 : 0);
      ui.ta.focus(); ui.ta.setSelectionRange(at, at + l[line - 1].length); ui.ta.scrollTop = Math.max(0, (line - 4) * parseFloat(getComputedStyle(ui.ta).lineHeight));
    }

    /* ---------- paste a whole test ---------- */
    function paste() {
      var ta = h('textarea.code', { rows: 12, spellcheck: 'false', 'aria-label': 'Nội dung đề', placeholder: '=== LISTENING 1 ===\n@gap\n…' });
      U.dialog({
        title: 'Dán cả đề', body: [
          h('ol.steps', h('li', 'Bấm "Copy lời nhắc cho AI", dán vào Claude hoặc ChatGPT, kèm đề và đáp án của bạn (chữ, ảnh hoặc PDF).'), h('li', 'Copy kết quả AI trả về và dán vào ô dưới đây.'), h('li', 'Bấm Nhập, rồi thêm audio và ảnh.')),
          h('button.btn.small', { type: 'button', onclick: function () { U.copy(aiPrompt()).then(function () { U.toast('Đã copy lời nhắc'); }, function () { U.toast('Trình duyệt chặn copy.', 'bad'); }); } }, 'Copy lời nhắc cho AI'), ta],
        buttons: [{ label: 'Hủy', value: false }, { label: 'Nhập', value: true, primary: true }]
      }).then(function (ok) {
        if (!ok || gone) return;
        var b = P.parseBundle(ta.value.replace(/^\s*```\w*\s*$/gm, '')), got = SKILLS.filter(function (s) { return b[s]; });
        if (!got.length) { U.toast('Không đọc được đề. Nội dung cần có các dòng như "=== LISTENING 1 ===".', 'bad'); return; }
        var filled = got.filter(function (s) { return Store.summary(t)[s]; });
        (filled.length ? U.dialog({ title: 'Thay nội dung đang có?', body: h('p', 'Phần ' + filled.map(function (s) { return NAMES[s]; }).join(', ') + ' hiện tại sẽ bị thay. Audio được giữ nguyên.'), buttons: [{ label: 'Hủy', value: false }, { label: 'Thay', value: true, primary: true }] }) : Promise.resolve(true)).then(function (yes) {
          if (!yes || gone) return;
          got.forEach(function (s) {
            var old = t[s]; t[s] = b[s];
            if (s === 'listening') { t[s].audio = old.audio; t[s].split = old.split; t[s].parts.forEach(function (p, i) { p.audio = old.parts[i] ? old.parts[i].audio : null; }); } else t[s].minutes = old.minutes;
          });
          if (b.title && (!t.title || t.title === 'Đề mới')) t.title = b.title;
          if (b.desc) t.desc = b.desc;
          if (/^\s*kind\s*:/im.test(ta.value)) t.kind = b.kind;
          t = normalize(t); state = { skill: got[0], part: 0, sub: 0, key: false }; draw(); changed(true);
          U.toast('Đã nhập đề. Kiểm tra lại phần xem trước nhé.');
        });
      });
    }

    return function () {
      gone = true; later.cancel(); preview.cancel(); write(); DnD.reset();
      urls.forEach(function (u) { URL.revokeObjectURL(u); });
      document.removeEventListener('visibilitychange', onHide);
    };
  }

  global.Admin = { list: list, builder: builder, normalize: normalize, FORMAT: FORMAT, TEMPLATES: TEMPLATES, aiPrompt: aiPrompt };
})(window);
