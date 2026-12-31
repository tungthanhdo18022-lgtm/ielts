/* GH: publishes tests to the site's own repository with the owner's token, one commit per publish. */
(function (global) {
  'use strict';
  var API = 'https://api.github.com', KEY = 'ielts.github', CHUNK = 16 * 1024 * 1024;

  function detect() {
    var host = location.hostname.match(/^([a-z0-9-]+)\.github\.io$/i), first = location.pathname.split('/').filter(Boolean)[0];
    return { owner: APP.owner || (host ? host[1] : ''), repo: APP.repo || (host ? (first && !/\.html?$/.test(first) ? first : host[0]) : ''), branch: APP.branch || 'main' };
  }
  function config() {
    var saved = Store.get(KEY) || {}, d = detect(), token = saved.token || '';
    if (!token) try { token = sessionStorage.getItem(KEY) || ''; } catch (e) { /* storage blocked */ }
    return { owner: saved.owner || d.owner, repo: saved.repo || d.repo, branch: saved.branch || d.branch, token: token, remember: !!saved.token };
  }
  function save(c) {
    Store.set(KEY, { owner: c.owner, repo: c.repo, branch: c.branch, token: c.remember ? c.token : undefined });
    try { if (c.remember || !c.token) sessionStorage.removeItem(KEY); else sessionStorage.setItem(KEY, c.token); } catch (e) { /* storage blocked */ }
  }

  function explain(status, body, path) {
    if (status === 401) return 'Token không đúng hoặc đã hết hạn. Hãy tạo token mới.';
    if (status === 403 && /rate limit/i.test(body)) return 'GitHub đang giới hạn số lần gọi. Chờ vài phút rồi thử lại.';
    if (status === 403) return 'Token chưa có quyền ghi. Tạo token với quyền "Contents: Read and write" cho repo này.';
    if (status === 404) return /\/git\/ref/.test(path) ? 'Không tìm thấy nhánh này trong repo.' : 'Không tìm thấy repo, hoặc token không được cấp quyền vào repo này.';
    if (status === 409) return 'Repo đang trống hoặc có xung đột. Tải lại trang rồi thử lại.';
    if (status === 0) return 'Không kết nối được tới GitHub. Kiểm tra mạng rồi thử lại.';
    return 'GitHub báo lỗi ' + status + ': ' + String(body).slice(0, 160);
  }

  /* XMLHttpRequest instead of fetch: it reports upload progress. */
  function call(c, method, path, body, onUpload, tries) {
    tries = tries || 3;
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      x.open(method, API + '/repos/' + encodeURIComponent(c.owner) + '/' + encodeURIComponent(c.repo) + path);
      x.setRequestHeader('Authorization', 'Bearer ' + c.token);
      x.setRequestHeader('Accept', 'application/vnd.github+json');
      x.setRequestHeader('X-GitHub-Api-Version', '2022-11-28');
      if (body) x.setRequestHeader('Content-Type', 'application/json');
      if (onUpload) x.upload.onprogress = function (e) { if (e.lengthComputable) onUpload(e.loaded / e.total); };
      var fail = function () {
        if ((x.status === 0 || x.status >= 500) && tries > 1) { setTimeout(function () { call(c, method, path, body, onUpload, tries - 1).then(resolve, reject); }, 1500); return; }
        var e = new Error(explain(x.status, x.responseText || '', path)); e.status = x.status; reject(e);
      };
      x.onerror = fail;
      x.onload = function () { if (x.status >= 200 && x.status < 300) { try { resolve(x.responseText ? JSON.parse(x.responseText) : null); } catch (e) { reject(e); } } else fail(); };
      x.send(body ? JSON.stringify(body) : null);
    });
  }

  function check(c) {
    return call(c, 'GET', '').then(function (r) {
      if (r.permissions && !r.permissions.push) throw new Error('Tài khoản của token này không có quyền ghi vào repo.');
      return call(c, 'GET', '/git/ref/heads/' + encodeURIComponent(c.branch)).then(function () { return r; });
    });
  }

  function base64(blob) {
    return new Promise(function (ok, no) {
      var f = new FileReader();
      f.onload = function () { ok(String(f.result).replace(/^data:[^,]*,/, '')); };
      f.onerror = function () { no(f.error); };
      f.readAsDataURL(blob);
    });
  }
  function fromBase64(s) {
    var bin = atob(s.replace(/\s/g, '')), a = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(a);
  }

  /* Re-reads the branch and commits `build(manifest, files)` on top of it; repeats if somebody else pushed meanwhile. */
  function commit(c, message, build, tries) {
    var head, tree;
    return call(c, 'GET', '/git/ref/heads/' + encodeURIComponent(c.branch)).then(function (r) {
      head = r.object.sha; return call(c, 'GET', '/git/commits/' + head);
    }).then(function (r) { tree = r.tree.sha; return call(c, 'GET', '/git/trees/' + tree + '?recursive=1'); }).then(function (r) {
      var files = r.tree.filter(function (f) { return f.type === 'blob'; });
      var man = files.filter(function (f) { return f.path === 'data/manifest.json'; })[0];
      return (man ? call(c, 'GET', '/git/blobs/' + man.sha).then(function (b) { return JSON.parse(fromBase64(b.content)); }) : Promise.resolve({ tests: [] })).then(function (m) {
        if (!Array.isArray(m.tests)) m.tests = [];
        var entries = build(m, files.map(function (f) { return f.path; }));
        entries.push({ path: 'data/manifest.json', content: JSON.stringify(m, null, 1) + '\n' });
        return call(c, 'POST', '/git/trees', { base_tree: tree, tree: entries.map(function (e) {
          var o = { path: e.path, mode: '100644', type: 'blob' };
          if (e.content != null) o.content = e.content; else o.sha = e.sha; /* sha null deletes the file */
          return o;
        }) });
      });
    }).then(function (t) { return call(c, 'POST', '/git/commits', { message: message, tree: t.sha, parents: [head] }); })
      .then(function (k) { return call(c, 'PATCH', '/git/refs/heads/' + encodeURIComponent(c.branch), { sha: k.sha, force: false }); })
      .catch(function (e) {
        if ((e.status === 422 || e.status === 409) && tries > 1) return commit(c, message, build, tries - 1);
        throw e;
      });
  }

  function publish(c, test, onProgress) {
    var t = JSON.parse(JSON.stringify(test)), jobs = [], uploaded = [], keep = {}, total = 0, sent = 0;
    var names = Object.keys(t.media || {});
    return names.reduce(function (p, name) {
      return p.then(function () {
        var m = t.media[name], base = 'media/' + t.id + '/' + name;
        var note = function () { if (m.chunks) for (var i = 0; i < m.chunks; i++) keep[base + '.' + ('00' + i).slice(-3)] = 1; else keep[base] = 1; };
        if (m.path) { note(); return; }
        return Store.localMedia(t.id, name, m.rev).then(function (blob) {
          if (!blob) throw new Error('Không tìm thấy file "' + name + '" trên máy này. Hãy tải file lên lại.');
          m.path = base; m.size = blob.size; delete m.chunks;
          if (blob.size > CHUNK * 1.25) m.chunks = Math.ceil(blob.size / CHUNK);
          note(); total += blob.size;
          for (var i = 0; i < (m.chunks || 1); i++) jobs.push({ path: m.chunks ? base + '.' + ('00' + i).slice(-3) : base, blob: m.chunks ? blob.slice(i * CHUNK, (i + 1) * CHUNK) : blob });
        });
      });
    }, Promise.resolve()).then(function () {
      return jobs.reduce(function (p, j) {
        return p.then(function () { return base64(j.blob); }).then(function (b64) {
          return call(c, 'POST', '/git/blobs', { content: b64, encoding: 'base64' }, function (f) { onProgress(Math.min(.98, (sent + f * j.blob.size) / total), 'Đang tải file lên'); });
        }).then(function (r) { sent += j.blob.size; uploaded.push({ path: j.path, sha: r.sha }); });
      }, Promise.resolve());
    }).then(function () {
      onProgress(.99, 'Đang ghi đề vào repo');
      t.updatedAt = t.publishedAt = Date.now();
      return commit(c, 'Publish test: ' + (t.title || t.id), function (m, files) {
        var old = m.tests.filter(function (x) { return x.id === t.id; })[0], s = Store.summary(t);
        if (old && old.createdAt) s.createdAt = old.createdAt;
        m.tests = m.tests.filter(function (x) { return x.id !== t.id; }).concat([s]);
        return uploaded.concat([{ path: 'data/tests/' + t.id + '.json', content: JSON.stringify(t, null, 1) + '\n' }],
          files.filter(function (f) { return f.indexOf('media/' + t.id + '/') === 0 && !keep[f]; }).map(function (f) { return { path: f, sha: null }; }));
      }, 4);
    }).then(function () { return t; });
  }

  function unpublish(c, id, title) {
    return commit(c, 'Remove test: ' + (title || id), function (m, files) {
      m.tests = m.tests.filter(function (x) { return x.id !== id; });
      return files.filter(function (f) { return f === 'data/tests/' + id + '.json' || f.indexOf('media/' + id + '/') === 0; }).map(function (f) { return { path: f, sha: null }; });
    }, 4);
  }

  global.GH = { config: config, save: save, detect: detect, check: check, publish: publish, unpublish: unpublish };
})(window);
