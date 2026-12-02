/* BomberKid - sound.js
   All sound is synthesised with the Web Audio API: no audio files needed, works fully offline. */
(function () {
  'use strict';
  var BK = (window.BK = window.BK || {});

  var ctx = null, master, sfxGain, musicGain, noiseBuf;
  var cfg = { sfx: true, music: true, sfxVol: 0.8, musicVol: 0.5, vibration: true };
  var track = null, trackName = null, timer = null, nextTime = 0, step = 0, ducked = false, wantTrack = null;

  function ensure() {
    if (ctx) return true;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
      sfxGain = ctx.createGain(); sfxGain.connect(master);
      musicGain = ctx.createGain(); musicGain.connect(master);
      var len = ctx.sampleRate;
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      applyVolumes();
      return true;
    } catch (e) { ctx = null; return false; }
  }
  function applyVolumes() {
    if (!ctx) return;
    sfxGain.gain.value = cfg.sfx ? cfg.sfxVol : 0;
    musicGain.gain.value = cfg.music ? cfg.musicVol * (ducked ? 0.35 : 1) * 0.6 : 0;
  }

  function tone(type, f0, f1, dur, vol, when, dest) {
    var t = when || ctx.currentTime;
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || sfxGain);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(dur, vol, f0, f1, when, dest, type) {
    var t = when || ctx.currentTime;
    var src = ctx.createBufferSource(); src.buffer = noiseBuf;
    var f = ctx.createBiquadFilter(); f.type = type || 'lowpass';
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
    var g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(dest || sfxGain);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
  }
  function midi(n) { return 440 * Math.pow(2, (n - 69) / 12); }

  var SFX = {
    click: function () { tone('square', 660, 880, 0.06, 0.12); },
    back: function () { tone('square', 520, 380, 0.07, 0.12); },
    start: function () { [523, 659, 784].forEach(function (f, i) { tone('square', f, f, 0.12, 0.14, ctx.currentTime + i * 0.07); }); },
    bomb: function () { tone('sine', 190, 60, 0.18, 0.5); noise(0.05, 0.25, 2500, 800, null, null, 'bandpass'); },
    explode: function () {
      noise(0.7, 0.9, 1800, 120);
      tone('sine', 110, 28, 0.55, 0.8);
    },
    block: function () { noise(0.14, 0.35, 3200, 700, null, null, 'bandpass'); },
    item: function () { [72, 76, 79, 84].forEach(function (n, i) { tone('triangle', midi(n), midi(n), 0.1, 0.3, ctx.currentTime + i * 0.055); }); },
    shield: function () { tone('sine', 1200, 1800, 0.18, 0.3); tone('sine', 1800, 900, 0.22, 0.2, ctx.currentTime + 0.05); },
    die: function () { tone('sawtooth', 620, 70, 0.7, 0.35); },
    enemy: function () { tone('square', 420, 120, 0.22, 0.25); },
    ready: function () { tone('square', 440, 440, 0.12, 0.2); },
    go: function () { tone('square', 880, 880, 0.3, 0.25); },
    door: function () { tone('triangle', 300, 900, 0.4, 0.3); },
    sudden: function () {
      for (var i = 0; i < 3; i++) { tone('square', 740, 740, 0.12, 0.2, ctx.currentTime + i * 0.3); tone('square', 520, 520, 0.12, 0.2, ctx.currentTime + i * 0.3 + 0.15); }
    },
    wall: function () { tone('sine', 140, 70, 0.12, 0.3); },
    win: function () { [60, 64, 67, 72, 67, 72, 76].forEach(function (n, i) { tone('square', midi(n + 12), midi(n + 12), 0.2, 0.18, ctx.currentTime + i * 0.12); }); },
    lose: function () { [64, 62, 60, 55].forEach(function (n, i) { tone('triangle', midi(n), midi(n), 0.3, 0.3, ctx.currentTime + i * 0.2); }); },
    clear: function () { [65, 69, 72, 77].forEach(function (n, i) { tone('square', midi(n), midi(n), 0.16, 0.18, ctx.currentTime + i * 0.09); }); },
    timeup: function () { tone('sawtooth', 300, 100, 0.5, 0.3); }
  };

  /* ---------- music ---------- */
  var TRACKS = {
    menu: {
      bpm: 96, bass: [45, 41, 48, 43], chords: [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]],
      lead: [0, 2, 1, 2, 0, 2, 1, 2], drums: false
    },
    game: {
      bpm: 132, bass: [45, 41, 48, 43], chords: [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]],
      lead: [0, 1, 2, 1, 2, 1, 0, 1], drums: true
    },
    sudden: {
      bpm: 160, bass: [45, 44, 41, 44], chords: [[57, 60, 64], [56, 59, 62], [53, 57, 60], [56, 59, 62]],
      lead: [2, 1, 0, 1, 2, 1, 0, 2], drums: true
    }
  };

  function scheduleStep(tr, st, t) {
    var bar = Math.floor(st / 16) % 4, pos = st % 16;
    var spb = 60 / tr.bpm / 4;
    var chord = tr.chords[bar], root = tr.bass[bar];
    if (tr.drums) {
      if (pos % 4 === 0) tone('sine', 150, 45, 0.16, 0.9, t, musicGain);
      if (pos % 4 === 2) noise(0.05, 0.25, 7000, 5000, t, musicGain, 'highpass');
      if (pos === 4 || pos === 12) noise(0.12, 0.35, 3500, 1500, t, musicGain, 'bandpass');
    } else if (pos % 8 === 0) {
      tone('sine', 140, 50, 0.14, 0.45, t, musicGain);
    }
    if ([0, 3, 6, 8, 11, 14].indexOf(pos) >= 0) tone('square', midi(root), midi(root), spb * 2.2, 0.16, t, musicGain);
    if (pos % 2 === 0) {
      var ci = tr.lead[(pos / 2) % tr.lead.length];
      var n = chord[ci] + 12 + (pos >= 8 && pos % 4 === 0 ? 12 : 0);
      tone('triangle', midi(n), midi(n), spb * 1.6, 0.22, t, musicGain);
    }
    if (!tr.drums && pos === 0) chord.forEach(function (c) { tone('sine', midi(c), midi(c), spb * 15, 0.08, t, musicGain); });
  }

  function pump() {
    if (!ctx || !track) return;
    var spb = 60 / track.bpm / 4;
    while (nextTime < ctx.currentTime + 0.25) {
      scheduleStep(track, step, nextTime);
      nextTime += spb; step++;
    }
  }
  function stopLoop() { if (timer) { clearInterval(timer); timer = null; } track = null; trackName = null; }

  BK.Sound = {
    unlock: function () {
      if (!ensure()) return;
      if (ctx.state === 'suspended') ctx.resume();
      if (wantTrack && !track) BK.Sound.music(wantTrack);
    },
    configure: function (s) {
      cfg.sfx = s.sfx; cfg.music = s.music; cfg.sfxVol = s.sfxVol; cfg.musicVol = s.musicVol; cfg.vibration = s.vibration;
      applyVolumes();
    },
    play: function (name) {
      if (!cfg.sfx || !ensure() || !SFX[name]) return;
      if (ctx.state === 'suspended') ctx.resume();
      try { SFX[name](); } catch (e) { /* ignore */ }
    },
    music: function (name) {
      wantTrack = name;
      if (!name) { stopLoop(); return; }
      if (!ctx || ctx.state === 'suspended') return;
      if (trackName === name) return;
      stopLoop();
      track = TRACKS[name]; trackName = name; step = 0; nextTime = ctx.currentTime + 0.08;
      applyVolumes();
      timer = setInterval(pump, 40);
    },
    duck: function (on) { ducked = on; applyVolumes(); },
    suspend: function () { if (ctx && ctx.state === 'running') ctx.suspend(); },
    resume: function () { if (ctx && ctx.state === 'suspended') ctx.resume(); },
    vibrate: function (pattern) {
      if (!cfg.vibration || !navigator.vibrate) return;
      try { navigator.vibrate(pattern); } catch (e) { /* ignore */ }
    }
  };
})();
