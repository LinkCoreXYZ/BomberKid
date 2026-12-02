/* BomberKid - ui.js
   Screens, menus, dialogs, settings and statistics. Everything the player sees outside the board. */
(function () {
  'use strict';
  var BK = (window.BK = window.BK || {});
  var Store = BK.Storage, Sound = BK.Sound;

  var stack = ['splash'];
  var cfg, returnToPause = false, confirmCb = null, toastT = 0;

  function $(id) { return document.getElementById(id); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  /* ---------- screens ---------- */
  function show(name, z) {
    var el = $(name);
    el.style.zIndex = z;
    el.classList.add('active');
    el.removeAttribute('inert');
  }
  function hide(name) {
    var el = $(name);
    el.classList.remove('active');
    el.setAttribute('inert', '');
  }
  function go(name) {
    stack.forEach(hide);
    $$('.screen').forEach(function (e) { if (e.id !== name) hide(e.id); });
    stack = [name];
    show(name, 10);
    if (name === 'menu') refreshMenu();
    if (name === 'game') setTimeout(BK.Game.resize, 30);
  }
  function push(name) {
    if (stack[stack.length - 1] === name) return;
    stack.push(name);
    if (name === 'stats') renderStats();
    if (name === 'setup') renderSetup();
    if (name === 'settings') renderSettings();
    show(name, 10 + stack.length);
  }
  function pop() {
    if (stack.length < 2) return;
    var top = stack.pop();
    hide(top);
    if (top === 'settings' && returnToPause) { returnToPause = false; modal('pause', true); }
  }

  function modal(id, on) {
    var el = $(id);
    el.classList.toggle('show', on);
    el.setAttribute('aria-hidden', on ? 'false' : 'true');
    if (on) el.removeAttribute('inert'); else el.setAttribute('inert', '');
  }
  function modalOpen(id) { return $(id).classList.contains('show'); }

  function toast(msg) {
    var t = $('toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(function () { t.classList.remove('show'); }, 2400);
  }

  function confirmBox(title, text, ok, cb, danger) {
    $('confirm-title').textContent = title;
    $('confirm-text').textContent = text;
    var b = $('confirm-ok');
    b.textContent = ok; b.className = 'btn big ' + (danger === false ? 'primary' : 'danger');
    confirmCb = cb;
    modal('confirm', true);
  }

  /* ---------- theme ---------- */
  function applyTheme() {
    var st = BK.settings, root = document.documentElement;
    var dark = st.scheme === 'dark' || (st.scheme === 'system' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    root.setAttribute('data-theme', st.theme);
    root.setAttribute('data-scheme', dark ? 'dark' : 'light');
    var bg = getComputedStyle(root).getPropertyValue('--bg').trim();
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta && bg) meta.setAttribute('content', bg);
    BK.Render.refreshTheme();
  }
  function saveSettings() {
    Store.setSettings(BK.settings);
    Sound.configure(BK.settings);
    BK.Game.applyControls();
  }

  /* ---------- menu ---------- */
  function refreshMenu() {
    var has = Store.hasGame();
    $('btn-continue').hidden = !has;
    if (has) $('continue-sub').textContent = BK.Game.summary();
  }

  /* ---------- setup ---------- */
  function renderSetup() {
    $$('#setup-mode .mode-card').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-mode') === cfg.mode); });
    $$('#setup-diff button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-diff') === cfg.diff); });
    var adv = cfg.mode === 'adventure', duo = cfg.mode === 'duo';
    $('opt-bots').hidden = adv; $('opt-rounds').hidden = adv;
    var minB = duo ? 0 : 1, maxB = duo ? 2 : 3;
    cfg.bots = Math.max(minB, Math.min(maxB, cfg.bots));
    cfg.rounds = Math.max(1, Math.min(5, cfg.rounds));
    $('bots-val').textContent = cfg.bots; $('rounds-val').textContent = cfg.rounds;
    $('bots-label').textContent = duo ? 'Extra computer rivals' : 'Computer rivals';
    $('opt-diff').hidden = duo && cfg.bots === 0;
    $('setup-hint').textContent = duo ? 'Player 1: W A S D + Space. Player 2: arrow keys + Enter. On touch screens each player gets a pad and bomb button.' :
      adv ? 'Easy gives you more lives and slower monsters. Hard is for bomb masters.' : 'Rivals are smart: they dodge blasts, grab power-ups and hunt you.';
    $$('#setup-hero button').forEach(function (b, i) { b.classList.toggle('on', i === cfg.hero); });
  }
  function buildHeroes() {
    var wrap = $('setup-hero');
    BK.Render.HEROES.forEach(function (h, i) {
      var b = document.createElement('button');
      b.setAttribute('aria-label', h.name);
      var c = document.createElement('canvas'); c.width = c.height = 96;
      BK.Render.drawHero(c.getContext('2d'), i, 96);
      b.appendChild(c);
      var l = document.createElement('span'); l.textContent = h.name; b.appendChild(l);
      b.addEventListener('click', function () { cfg.hero = i; renderSetup(); });
      wrap.appendChild(b);
    });
  }
  function startGame() {
    Store.setSetup(cfg);
    Sound.play('start');
    var go1 = function () { BK.Game.start(JSON.parse(JSON.stringify(cfg))); go('game'); };
    go1();
  }

  /* ---------- stats ---------- */
  function fmtTime(sec) {
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
    if (h) return h + 'h ' + m + 'm';
    if (m) return m + 'm ' + (sec % 60) + 's';
    return sec + 's';
  }
  function renderStats() {
    var s = Store.getStats();
    var played = s.wins + s.losses;
    var items = [
      ['Games played', s.games], ['Wins', s.wins], ['Win rate', played ? Math.round(s.wins / played * 100) + '%' : '–'],
      ['Best level', s.bestLevel || '–'], ['High score', s.highScore], ['Monsters defeated', s.enemies],
      ['Blocks destroyed', s.blocks], ['Bombs placed', s.bombs], ['Power-ups', s.items],
      ['Battle wins', s.battleWins], ['Two-player games', s.duoGames], ['Time played', fmtTime(s.seconds)]
    ];
    $('stat-grid').innerHTML = items.map(function (i) {
      return '<div class="stat"><b>' + i[1] + '</b><span>' + i[0] + '</span></div>';
    }).join('');
  }

  /* ---------- settings ---------- */
  function renderSettings() {
    var st = BK.settings;
    $$('#set-scheme button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-v') === st.scheme); });
    $$('#set-theme button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-v') === st.theme); });
    $$('#set-controls button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-v') === st.controls); });
    $$('#set-touch button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-v') === st.touchMode); });
    $('set-sfx').checked = st.sfx; $('set-music').checked = st.music; $('set-vib').checked = st.vibration; $('set-lefty').checked = st.lefty;
    $('set-sfxvol').value = Math.round(st.sfxVol * 100); $('set-musicvol').value = Math.round(st.musicVol * 100);
    $('set-vib').closest('.row').hidden = !navigator.vibrate;
  }
  function bindSettings() {
    function seg(id, key) {
      $(id).addEventListener('click', function (e) {
        var b = e.target.closest('button'); if (!b) return;
        BK.settings[key] = b.getAttribute('data-v');
        applyTheme(); saveSettings(); renderSettings();
      });
    }
    seg('set-scheme', 'scheme'); seg('set-theme', 'theme'); seg('set-controls', 'controls'); seg('set-touch', 'touchMode');
    [['set-sfx', 'sfx'], ['set-music', 'music'], ['set-vib', 'vibration'], ['set-lefty', 'lefty']].forEach(function (p) {
      $(p[0]).addEventListener('change', function () {
        BK.settings[p[1]] = $(p[0]).checked; saveSettings();
        if (p[1] === 'music') { Sound.music(BK.Game.isRunning() ? 'game' : 'menu'); }
        if (p[1] === 'vibration' && $(p[0]).checked) Sound.vibrate(40);
      });
    });
    $('set-sfxvol').addEventListener('input', function () { BK.settings.sfxVol = this.value / 100; saveSettings(); });
    $('set-sfxvol').addEventListener('change', function () { Sound.play('item'); });
    $('set-musicvol').addEventListener('input', function () { BK.settings.musicVol = this.value / 100; saveSettings(); });
    function resetStats() {
      confirmBox('Reset statistics?', 'Your scores and totals will be cleared. Settings stay as they are.', 'Reset', function () { Store.resetStats(); renderStats(); toast('Statistics reset'); });
    }
    $('btn-reset-stats').addEventListener('click', resetStats);
    $('set-reset-stats').addEventListener('click', resetStats);
    $('set-reset-all').addEventListener('click', function () {
      confirmBox('Reset everything?', 'This clears settings, statistics and any saved game.', 'Reset everything', function () {
        Store.resetAll();
        BK.settings = Store.getSettings(); cfg = Store.getSetup();
        applyTheme(); saveSettings(); renderSettings(); refreshMenu(); toast('All data cleared');
      });
    });
  }

  /* ---------- game hooks ---------- */
  function onResult(res) {
    $('res-title').textContent = res.title;
    $('res-sub').textContent = res.sub;
    $('res-stats').innerHTML = res.rows.map(function (r) { return '<div><span>' + r[0] + '</span><b>' + r[1] + '</b></div>'; }).join('');
    $('result').classList.toggle('lose', !res.win && res.mode !== 'duo');
    modal('result', true);
  }
  function pauseRequest() {
    if (modalOpen('confirm')) { modal('confirm', false); confirmCb = null; return; }
    if (modalOpen('result')) return;
    if (stack[stack.length - 1] === 'settings' && returnToPause) { pop(); return; }
    if (BK.Game.isPaused()) doResume(); else BK.Game.pause();
  }
  function doResume() { modal('pause', false); BK.Game.resume(); }

  function onAct(act) {
    switch (act) {
      case 'resume': doResume(); break;
      case 'restart':
        confirmBox('Restart game?', 'Your current progress will be lost.', 'Restart', function () { modal('pause', false); BK.Game.restart(); }, true);
        break;
      case 'pause-settings':
        returnToPause = true; modal('pause', false); push('settings'); break;
      case 'quit':
        BK.Game.quit(); modal('pause', false); go('menu'); break;
      case 'again':
        modal('result', false); BK.Game.restart(); break;
      case 'menu':
        modal('result', false); BK.Game.quit(); Sound.music('menu'); go('menu'); break;
    }
  }

  BK.UI = {
    init: function () {
      cfg = Store.getSetup();
      buildHeroes();
      bindSettings();
      applyTheme();

      document.addEventListener('click', function (e) {
        var t = e.target;
        var p = t.closest('[data-push]');
        if (p) { Sound.play('click'); push(p.getAttribute('data-push')); return; }
        if (t.closest('[data-back]')) { Sound.play('back'); pop(); return; }
        var a = t.closest('[data-act]');
        if (a) { Sound.play('click'); onAct(a.getAttribute('data-act')); return; }
        var m = t.closest('.mode-card');
        if (m) { Sound.play('click'); cfg.mode = m.getAttribute('data-mode'); renderSetup(); return; }
        var d = t.closest('#setup-diff button');
        if (d) { Sound.play('click'); cfg.diff = d.getAttribute('data-diff'); renderSetup(); return; }
        var sp = t.closest('[data-step]');
        if (sp) { Sound.play('click'); cfg[sp.getAttribute('data-step')] += +sp.getAttribute('data-d'); renderSetup(); return; }
        if (t.closest('.seg button, .themes button, .switch, .btn, .icon-btn')) Sound.play('click');
      });

      $('btn-start').addEventListener('click', startGame);
      $('btn-continue').addEventListener('click', function () {
        if (BK.Game.continueSaved()) go('game'); else refreshMenu();
      });
      $('btn-pause').addEventListener('click', function () { BK.Game.pause(); });
      $('confirm-ok').addEventListener('click', function () { var cb = confirmCb; confirmCb = null; modal('confirm', false); if (cb) cb(); });
      $('confirm-cancel').addEventListener('click', function () { confirmCb = null; modal('confirm', false); });

      document.addEventListener('keydown', function (e) {
        if (e.code !== 'Escape' || BK.Game.isRunning()) return;
        if (modalOpen('confirm')) { modal('confirm', false); return; }
        if (stack.length > 1) pop();
      });
      document.addEventListener('contextmenu', function (e) { if (stack[stack.length - 1] === 'game') e.preventDefault(); });
      if (window.matchMedia) {
        var mq = window.matchMedia('(prefers-color-scheme: dark)');
        var fn = function () { if (BK.settings.scheme === 'system') applyTheme(); };
        if (mq.addEventListener) mq.addEventListener('change', fn); else if (mq.addListener) mq.addListener(fn);
      }

      BK.Game.hooks.onPause = function () { modal('pause', true); };
      BK.Game.hooks.onResult = onResult;
      BK.Game.hooks.onPauseRequest = pauseRequest;
      stack.forEach(function (n) { show(n, 10); });
    },
    go: go, push: push, pop: pop, toast: toast, applyTheme: applyTheme, refreshMenu: refreshMenu
  };
})();
