/* Sound: plays one or several recordings as a single timeline. */
(function (global) {
  'use strict';

  function readDuration(url) {
    return new Promise(function (resolve, reject) {
      var a = new Audio(), done = false, timer = setTimeout(function () { finish(isFinite(a.duration) && a.duration > 0 ? a.duration : null); }, 15000);
      function finish(v, err) {
        if (done) return; done = true; clearTimeout(timer);
        a.onloadedmetadata = a.ondurationchange = a.onerror = null; a.removeAttribute('src'); a.load();
        err ? reject(err) : resolve(v);
      }
      a.preload = 'metadata';
      a.onerror = function () { finish(null, new Error('decode')); };
      a.onloadedmetadata = function () {
        if (isFinite(a.duration)) return finish(a.duration);
        /* Browser recordings have no length in the header; jumping to the end makes the browser work it out. */
        a.ondurationchange = function () { if (isFinite(a.duration)) finish(a.duration); };
        try { a.currentTime = 1e7; } catch (e) { finish(null); }
      };
      a.src = url;
    });
  }

  /* files: [{blob, label}] */
  function Player(files) {
    var self = this;
    this.el = new Audio(); this.el.preload = 'auto';
    this.tracks = files.map(function (f) { return { url: URL.createObjectURL(f.blob), label: f.label, dur: 0, start: 0 }; });
    this.i = -1; this.want = false; this.pending = null; this.ended = false; this.locked = false; this.known = true;
    this.on = {};
    var el = this.el, fire = function (n, x) { if (self.on[n]) self.on[n](x); };
    el.addEventListener('timeupdate', function () { fire('time'); });
    el.addEventListener('loadedmetadata', function () {
      if (self.pending != null) { try { el.currentTime = self.pending; } catch (e) { /* not seekable yet */ } self.pending = null; }
    });
    el.addEventListener('ended', function () {
      if (self.i < self.tracks.length - 1) { self.open(self.i + 1, 0); self.play(); return; }
      self.want = false; self.ended = true; fire('state'); fire('end');
    });
    el.addEventListener('playing', function () { fire('state'); });
    el.addEventListener('pause', function () {
      if (el.ended) return;
      var surprise = self.want; self.want = false; fire('state'); if (surprise) fire('interrupted');
    });
    el.addEventListener('error', function () { if (self.i >= 0 && el.getAttribute('src')) { self.want = false; fire('state'); fire('error'); } });
  }
  Player.prototype = {
    prepare: function () {
      var self = this;
      return Promise.all(this.tracks.map(function (t) { return readDuration(t.url); })).then(function (d) {
        var at = 0; d.forEach(function (x, i) { if (x == null) self.known = false; self.tracks[i].dur = x || 0; self.tracks[i].start = at; at += x || 0; });
        self.duration = at; self.open(0, 0);
      });
    },
    open: function (i, at) {
      if (i !== this.i) { this.i = i; this.pending = at || null; this.el.src = this.tracks[i].url; this.el.playbackRate = this.el.defaultPlaybackRate = this.rate || 1; }
      else if (this.el.readyState >= 1) this.el.currentTime = at; else this.pending = at;
    },
    position: function () { return this.i < 0 ? 0 : this.tracks[this.i].start + (this.pending != null ? this.pending : this.el.currentTime || 0); },
    seek: function (t) {
      var i = 0, was = this.want; t = Math.max(0, Math.min(t, Math.max(0, this.duration - .05)));
      while (i < this.tracks.length - 1 && t >= this.tracks[i + 1].start) i++;
      this.ended = false;
      var change = i !== this.i;
      if (change) this.want = false;
      this.open(i, t - this.tracks[i].start);
      if (change && was) this.play();
      if (this.on.time) this.on.time();
    },
    play: function () {
      var self = this;
      if (this.ended) { this.ended = false; this.open(0, 0); }
      this.want = true;
      var p = this.el.play();
      return p && p.catch ? p.catch(function (e) { if (e && e.name === 'AbortError') return; self.want = false; if (self.on.state) self.on.state(); throw e; }) : Promise.resolve();
    },
    pause: function () { this.want = false; this.el.pause(); },
    playing: function () { return this.want && !this.el.paused; },
    speed: function (r) { this.rate = r; this.el.playbackRate = this.el.defaultPlaybackRate = r; },
    volume: function (v) { this.el.volume = v; },
    /* Under exam conditions headset buttons and media keys must not pause or rewind. */
    lock: function (on) {
      if (!navigator.mediaSession) return;
      ['play', 'pause', 'stop', 'seekbackward', 'seekforward', 'seekto', 'previoustrack', 'nexttrack'].forEach(function (a) {
        try { navigator.mediaSession.setActionHandler(a, on ? function () {} : null); } catch (e) { /* action not supported here */ }
      });
    },
    destroy: function () {
      this.on = {}; this.want = false; this.el.pause(); this.el.removeAttribute('src'); this.el.load(); this.lock(false);
      this.tracks.forEach(function (t) { URL.revokeObjectURL(t.url); }); this.tracks = [];
    }
  };

  var ctx = null;
  function chime(volume) {
    var AC = global.AudioContext || global.webkitAudioContext; if (!AC) return;
    ctx = ctx || new AC(); if (ctx.state === 'suspended') ctx.resume();
    [523.25, 659.25, 783.99, 659.25, 523.25].forEach(function (f, i) {
      var o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + .05 + i * .32;
      o.frequency.value = f; o.connect(g); g.connect(ctx.destination);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.35 * (volume == null ? 1 : volume), t + .03); g.gain.exponentialRampToValueAtTime(.0008, t + .5);
      o.start(t); o.stop(t + .55);
    });
  }
  var fixed = null;
  function canSetVolume() { /* iPhones and iPads only change volume with the hardware buttons */
    if (fixed == null) { var a = new Audio(); a.volume = .5; fixed = Math.abs(a.volume - .5) > .01; }
    return !fixed;
  }

  global.Sound = { Player: Player, readDuration: readDuration, chime: chime, canSetVolume: canSetVolume };
})(window);
