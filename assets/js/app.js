/* Router. Every screen returns a function that cleans up after it. */
(function (global) {
  'use strict';
  var leave = null, root = document.getElementById('app');
  function route() {
    var p = location.hash.replace(/^#\/?/, '').split('/').map(function (s) { try { return decodeURIComponent(s); } catch (e) { return s; } });
    if (leave) { try { leave(); } catch (e) { console.error(e); } leave = null; }
    document.querySelectorAll('.dialog-wrap').forEach(function (d) { d.remove(); });
    document.documentElement.classList.toggle('in-exam', p[0] === 'exam' || p[0] === 'review');
    document.documentElement.classList.toggle('in-builder', p[0] === 'admin' && p[1] === 'edit');
    document.title = APP.siteName;
    global.scrollTo(0, 0);
    try {
      if (p[0] === 'exam' && p[1]) leave = ExamView.open(root, p[1]);
      else if (p[0] === 'review' && p[1]) leave = ExamView.open(root, p[1], p[2] || 'reading', p[3]);
      else if (p[0] === 'test' && p[1]) leave = Pages.test(root, p[1]);
      else if (p[0] === 'reading' || p[0] === 'listening') leave = Pages.home(root, p[0]);
      else if (p[0] === 'practice') leave = Pages.practice(root);
      else if (p[0] === 'set' && p[1]) leave = Pages.set(root, p[1]);
      else if (p[0] === 'result' && p[1]) leave = Pages.result(root, p[1]);
      else if (p[0] === 'history') leave = Pages.history(root);
      else if (p[0] === 'admin' && p[1] === 'edit' && p[2]) leave = Admin.builder(root, p[2]);
      else if (p[0] === 'admin') leave = Admin.list(root);
      else leave = Pages.home(root);
    } catch (e) {
      console.error(e);
      U.clear(root).appendChild(U.h('div.empty', U.h('h1', 'Something went wrong'), U.h('p', 'Reload the page to try again.'), U.h('button.btn.primary', { type: 'button', onclick: function () { location.reload(); } }, 'Reload')));
    }
  }
  global.addEventListener('hashchange', route);
  route();
})(window);
