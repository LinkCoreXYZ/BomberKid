/* BomberKid - game.js
   Runs the match: fixed-timestep loop, input (keyboard, touch, gamepad), sound/vibration from engine events,
   HUD, autosave, statistics and results. */
(function () {
  'use strict';
  var BK = (window.BK = window.BK || {});
  var E = BK.Engine, Store = BK.Storage;
  var STEP = 1 / 60;

  var s = null, setup = null, running = false, paused = false;
  var raf = 0, last = 0, acc = 0, saveT = 0, secT = 0, secAcc = 0, hudKey = '';
  var els = {}, kbDown = [], bombQ = [false, false], touch = [{ dx: 0, dy: 0 }, { dx: 0, dy: 0 }];
  var padPrevStart = false, musicMode = '';
  var swipe = { dx: 0, dy: 0 }, NO_DIR = { dx: 0, dy: 0 };
  var hooks = { onPause: function () {}, onResult: function () {}, onPauseRequest: function () {} };

  function $(id) { return document.getElementById(id); }
  function ico(name) { return '<svg class="ic"><use href="#i-' + name + '"/></svg>'; }

  /* ---------- keyboard ---------- */
  var DIR_KEYS = {
    ArrowUp: [0, -1, 'a'], ArrowDown: [0, 1, 'a'], ArrowLeft: [-1, 0, 'a'], ArrowRight: [1, 0, 'a'],
    KeyW: [0, -1, 'w'], KeyS: [0, 1, 'w'], KeyA: [-1, 0, 'w'], KeyD: [1, 0, 'w']
  };
  var BOMB_KEYS_1 = { Space: 1, KeyZ: 1, KeyX: 1, KeyE: 1, Enter: 1 };
  var BOMB_KEYS_P1_DUO = { Space: 1, KeyE: 1, KeyF: 1 };
  var BOMB_KEYS_P2 = { Enter: 1, NumpadEnter: 1, Numpad0: 1, Slash: 1, ShiftRight: 1 };

  function isDuo() { return s && s.mode === 'duo'; }

  function onKeyDown(e) {
    if (!running) return;
    var code = e.code;
    if (code === 'Escape' || code === 'KeyP') {
      e.preventDefault();
      if (!e.repeat) hooks.onPauseRequest();
      return;
    }
    if (paused) return;
    if (DIR_KEYS[code] || BOMB_KEYS_1[code] || BOMB_KEYS_P2[code] || code === 'Space') e.preventDefault();
    if (DIR_KEYS[code]) { if (kbDown.indexOf(code) < 0) kbDown.push(code); return; }
    if (e.repeat) return;
    if (isDuo()) {
      if (BOMB_KEYS_P1_DUO[code]) bombQ[0] = true;
      if (BOMB_KEYS_P2[code]) bombQ[1] = true;
    } else if (BOMB_KEYS_1[code]) bombQ[0] = true;
  }
  function onKeyUp(e) {
    var i = kbDown.indexOf(e.code);
    if (i >= 0) kbDown.splice(i, 1);
  }
  function kbDir(slot) {
    var duo = isDuo();
    for (var i = kbDown.length - 1; i >= 0; i--) {
      var k = DIR_KEYS[kbDown[i]];
      if (!duo || (slot === 0 && k[2] === 'w') || (slot === 1 && k[2] === 'a')) {
        if (slot === 0 || duo) return { dx: k[0], dy: k[1] };
      }
    }
    return { dx: 0, dy: 0 };
  }

  /* ---------- gamepad ---------- */
  function padInput(slot) {
    var out = { dx: 0, dy: 0, bomb: false };
    if (!navigator.getGamepads) return out;
    var pads = navigator.getGamepads(), gp = null, n = 0;
    for (var i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i].connected) { if (n === slot) { gp = pads[i]; break; } n++; }
    }
    if (!gp) return out;
    var ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
    var b = gp.buttons;
    if (b[14] && b[14].pressed) out.dx = -1; else if (b[15] && b[15].pressed) out.dx = 1;
    else if (b[12] && b[12].pressed) out.dy = -1; else if (b[13] && b[13].pressed) out.dy = 1;
    else if (Math.abs(ax) > 0.5 || Math.abs(ay) > 0.5) { if (Math.abs(ax) >= Math.abs(ay)) out.dx = ax > 0 ? 1 : -1; else out.dy = ay > 0 ? 1 : -1; }
    var bombNow = !!(b[0] && b[0].pressed) || !!(b[2] && b[2].pressed);
    out.bomb = bombNow && !padBombPrev[slot]; padBombPrev[slot] = bombNow;
    if (slot === 0) {
      var st = !!(b[9] && b[9].pressed);
      if (st && !padPrevStart) hooks.onPauseRequest();
      padPrevStart = st;
    }
    return out;
  }
  var padBombPrev = [false, false];

  function gather() {
    var inputs = [];
    for (var slot = 0; slot < 2; slot++) {
      var k = kbDir(slot), t = touch[slot], g = padInput(slot);
      var sw = slot === 0 ? swipe : NO_DIR;
      var d = (k.dx || k.dy) ? k : (t.dx || t.dy) ? t : (sw.dx || sw.dy) ? sw : g;
      inputs[slot] = { dx: d.dx, dy: d.dx ? 0 : d.dy, bomb: bombQ[slot] || g.bomb };
      bombQ[slot] = false;
    }
    return inputs;
  }

  /* ---------- touch controls ---------- */
  function bindTouch() {
    var pads = document.querySelectorAll('.pad');
    Array.prototype.forEach.call(pads, function (pad) {
      var slot = +pad.getAttribute('data-slot'), knob = pad.querySelector('.knob'), id = null;
      function update(ev) {
        var r = pad.getBoundingClientRect();
        var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        var dx = ev.clientX - cx, dy = ev.clientY - cy, rad = r.width / 2;
        var len = Math.sqrt(dx * dx + dy * dy);
        var k = len > rad * 0.62 ? (rad * 0.62) / len : 1;
        knob.style.transform = 'translate(' + dx * k + 'px,' + dy * k + 'px)';
        if (len < rad * 0.2) { touch[slot].dx = 0; touch[slot].dy = 0; return; }
        if (Math.abs(dx) > Math.abs(dy)) { touch[slot].dx = dx > 0 ? 1 : -1; touch[slot].dy = 0; }
        else { touch[slot].dy = dy > 0 ? 1 : -1; touch[slot].dx = 0; }
      }
      function end() { id = null; touch[slot].dx = 0; touch[slot].dy = 0; knob.style.transform = ''; pad.classList.remove('down'); }
      pad.addEventListener('pointerdown', function (ev) {
        ev.preventDefault(); id = ev.pointerId; pad.setPointerCapture(id); pad.classList.add('down'); update(ev);
      });
      pad.addEventListener('pointermove', function (ev) { if (ev.pointerId === id) update(ev); });
      pad.addEventListener('pointerup', end);
      pad.addEventListener('pointercancel', end);
      pad.addEventListener('lostpointercapture', end);
    });
    Array.prototype.forEach.call(document.querySelectorAll('.bombbtn'), function (btn) {
      var slot = +btn.getAttribute('data-slot');
      btn.addEventListener('pointerdown', function (ev) {
        ev.preventDefault(); bombQ[slot] = true; btn.classList.add('down');
      });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (n) {
        btn.addEventListener(n, function () { btn.classList.remove('down'); });
      });
    });
  }

  /* Swipe: touch and drag anywhere on the board to walk. The start point acts as a floating pad. */
  var sw = { id: null, ax: 0, ay: 0, t0: 0, moved: false };
  function swipeActive() {
    return document.body.classList.contains('touch-controls') && !document.body.classList.contains('duo') &&
      (BK.settings || {}).touchMode !== 'pad' && running && !paused;
  }
  function bindSwipe() {
    var stage = els.stage, ring = $('swipe-ring'), dot = ring.firstElementChild, R = 44;
    function place(x, y, fx, fy) {
      var r = stage.getBoundingClientRect();
      ring.style.transform = 'translate(' + (x - r.left - R) + 'px,' + (y - r.top - R) + 'px)';
      dot.style.transform = 'translate(' + (fx - x) + 'px,' + (fy - y) + 'px)';
    }
    function stop() {
      if (sw.id === null) return;
      sw.id = null; swipe.dx = 0; swipe.dy = 0; ring.classList.remove('on');
    }
    stage.addEventListener('pointerdown', function (ev) {
      if (ev.pointerType === 'mouse' || sw.id !== null || !swipeActive()) return;
      ev.preventDefault();
      sw.id = ev.pointerId; sw.ax = ev.clientX; sw.ay = ev.clientY; sw.t0 = performance.now(); sw.moved = false;
      try { stage.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
      place(sw.ax, sw.ay, sw.ax, sw.ay); ring.classList.add('on');
    });
    stage.addEventListener('pointermove', function (ev) {
      if (ev.pointerId !== sw.id) return;
      var dx = ev.clientX - sw.ax, dy = ev.clientY - sw.ay, len = Math.sqrt(dx * dx + dy * dy);
      if (len > R * 0.45) {
        sw.moved = true;
        if (Math.abs(dx) > Math.abs(dy)) { swipe.dx = dx > 0 ? 1 : -1; swipe.dy = 0; }
        else { swipe.dy = dy > 0 ? 1 : -1; swipe.dx = 0; }
      } else if (len < R * 0.2) { swipe.dx = 0; swipe.dy = 0; }
      if (len > R) { sw.ax = ev.clientX - (dx / len) * R; sw.ay = ev.clientY - (dy / len) * R; }
      place(sw.ax, sw.ay, ev.clientX, ev.clientY);
    });
    function up(ev) {
      if (ev.pointerId !== sw.id) return;
      var tap = !sw.moved && performance.now() - sw.t0 < 260 && (BK.settings || {}).touchMode === 'swipe';
      stop();
      if (tap && ev.type === 'pointerup') bombQ[0] = true;
    }
    stage.addEventListener('pointerup', up);
    stage.addEventListener('pointercancel', up);
    stage.addEventListener('lostpointercapture', stop);
  }

  function applyControls() {
    var st = BK.settings || {};
    var coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    var show = st.controls === 'on' || (st.controls !== 'off' && (coarse || BK.sawTouch));
    document.body.classList.toggle('touch-controls', !!show);
    document.body.classList.toggle('touch-swipe', st.touchMode === 'swipe');
    document.body.classList.toggle('lefty', !!st.lefty);
    document.body.classList.toggle('duo', !!(s && s.mode === 'duo'));
    resize();
  }

  function resize() {
    if (!els.stage) return;
    var r = els.stage.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) BK.Render.resize(r.width, r.height);
  }

  /* ---------- events -> sound ---------- */
  function handle(events) {
    var blockPlayed = false;
    events.forEach(function (e) {
      switch (e.type) {
        case 'stage': BK.Sound.play('ready'); setMusic('game'); break;
        case 'go': BK.Sound.play('go'); break;
        case 'bomb': BK.Sound.play('bomb'); break;
        case 'explode': BK.Sound.play('explode'); BK.Sound.vibrate(30); break;
        case 'block': if (!blockPlayed) { BK.Sound.play('block'); blockPlayed = true; } break;
        case 'item': if (e.human) { BK.Sound.play('item'); BK.Sound.vibrate(15); } break;
        case 'shield': BK.Sound.play('shield'); break;
        case 'die': BK.Sound.play('die'); if (e.kind === 'human') BK.Sound.vibrate([90, 40, 160]); break;
        case 'enemy': BK.Sound.play('enemy'); break;
        case 'dooropen': BK.Sound.play('door'); break;
        case 'sudden': BK.Sound.play('sudden'); setMusic('sudden'); break;
        case 'wall': BK.Sound.play('wall'); break;
        case 'clear': BK.Sound.play('clear'); break;
        case 'timeup': BK.Sound.play('timeup'); break;
      }
    });
    BK.Render.onEvents(events, s);
  }
  function setMusic(m) { musicMode = m; BK.Sound.music(m); }

  /* ---------- HUD ---------- */
  function fmt(t) { t = Math.max(0, Math.ceil(t)); return Math.floor(t / 60) + ':' + ('0' + (t % 60)).slice(-2); }
  function updateHud() {
    if (!s) return;
    var mid = '', pow = '', time, i;
    if (s.mode === 'adventure') {
      var lives = ''; for (i = 0; i < Math.min(s.lives, 8); i++) lives += ico('heart');
      mid = '<span class="chip lvl">Level ' + s.level + '</span><span class="chip">' + ico('star') + s.score + '</span><span class="chip hearts">' + lives + '</span>';
      var left = 0; s.enemies.forEach(function (en) { if (en.alive) left++; });
      mid += '<span class="chip">' + ico('skull') + left + '</span>';
    } else {
      var pips = '';
      s.players.forEach(function (p) {
        var col = BK.Render.HEROES[p.color % 4].main, dots = '';
        for (var w = 0; w < s.roundsToWin; w++) dots += '<i class="' + (w < s.wins[p.slot] ? 'on' : '') + '" style="--c:' + col + '"></i>';
        var name = s.mode === 'duo' && p.slot < 2 ? 'P' + (p.slot + 1) : (p.slot === 0 ? 'You' : 'CPU');
        pips += '<span class="pip' + (p.alive ? '' : ' out') + '"><b style="color:' + col + '">' + name + '</b>' + dots + '</span>';
      });
      mid = '<span class="chip lvl">Round ' + s.round + '</span>' + pips;
    }
    s.players.forEach(function (p) {
      if (p.kind !== 'human') return;
      var col = BK.Render.HEROES[p.color % 4].main;
      pow += '<span class="pw" style="--c:' + col + '">' + (s.mode === 'duo' ? '<b>P' + (p.slot + 1) + '</b>' : '') +
        '<span>' + ico('bomb') + p.bombs + '</span><span>' + ico('flame') + p.range + '</span><span>' + ico('bolt') + (p.spd + 1) + '</span>' +
        (p.shield ? '<span class="on">' + ico('shield') + '</span>' : '') + '</span>';
    });
    time = s.mode !== 'adventure' && s.sudden ? 'SUDDEN' : fmt(s.timeLeft);
    var key = mid + '|' + pow + '|' + time;
    if (key === hudKey) return;
    hudKey = key;
    els.mid.innerHTML = mid;
    els.pow.innerHTML = pow;
    els.time.textContent = time;
    els.time.classList.toggle('warn', s.timeLeft < 15 || !!s.sudden);
  }

  /* ---------- loop ---------- */
  function frame(ts) {
    raf = requestAnimationFrame(frame);
    var dt = (ts - last) / 1000; last = ts;
    if (!(dt > 0)) dt = 0;
    if (dt > 0.1) dt = 0.1;
    if (!s) return;
    if (running && !paused) {
      acc += dt;
      secAcc += dt; secT += dt;
      var guard = 0;
      while (acc >= STEP && guard++ < 8) {
        var inputs = gather();
        handle(E.step(s, STEP, inputs));
        acc -= STEP;
        if (s.phase === 'end' && s.phaseT <= 0) { endOfStage(); break; }
      }
      saveT += dt;
      if (saveT >= 2) { saveT = 0; save(); }
      if (secT >= 10) { flushTime(); secT = 0; }
    }
    BK.Render.draw(s);
    updateHud();
  }

  function flushTime() {
    if (secAcc <= 0) return;
    var st = Store.getStats(); st.seconds += Math.round(secAcc); Store.setStats(st); secAcc = 0;
  }

  function save() {
    if (!s || !running || s.phase === 'end') return;
    Store.setGame({ state: s, setup: setup, at: Date.now() });
  }

  function endOfStage() {
    var r = E.resolve(s);
    if (r.done) finishGame(r);
    else { kbDown.length = 0; handle([{ type: 'stage' }]); hudKey = ''; save(); }
  }

  function finishGame(r) {
    running = false;
    flushTime();
    var st = Store.getStats(), before = { high: st.highScore, best: st.bestLevel };
    st.games++;
    if (s.mode === 'duo') st.duoGames++;
    else if (r.win) st.wins++; else st.losses++;
    if (s.mode === 'adventure') { st.bestLevel = Math.max(st.bestLevel, s.level); st.highScore = Math.max(st.highScore, s.score); }
    if (s.mode === 'battle' && r.win) st.battleWins++;
    st.enemies += s.st.enemies; st.blocks += s.st.blocks; st.bombs += s.st.bombs; st.items += s.st.items; st.deaths += s.st.deaths;
    Store.setStats(st);
    Store.clearGame();
    BK.Sound.music(null);

    var res = { win: r.win, rows: [], title: '', sub: '', mode: s.mode };
    if (s.mode === 'adventure') {
      res.title = 'Game Over';
      res.sub = 'You reached level ' + s.level + '.';
      res.rows = [['Score', s.score], ['Level reached', s.level], ['Monsters defeated', s.st.enemies], ['Blocks destroyed', s.st.blocks]];
      res.record = s.score > before.high && s.score > 0;
      if (res.record) res.sub = 'New high score! You reached level ' + s.level + '.';
    } else if (s.mode === 'battle') {
      res.title = r.win ? 'Victory!' : 'Defeat';
      res.sub = r.win ? 'You are the last kid standing.' : 'CPU ' + r.winner + ' took the battle.';
      res.rows = [['Rounds won', s.wins[0]], ['Rounds played', s.round], ['Blocks destroyed', s.st.blocks], ['Bombs placed', s.st.bombs]];
    } else {
      res.title = r.winner < 2 ? 'Player ' + (r.winner + 1) + ' wins!' : 'CPU ' + (r.winner - 1) + ' wins!';
      res.sub = r.winner < 2 ? 'Great match!' : 'The computer took this one.';
      res.rows = [['Player 1 rounds', s.wins[0]], ['Player 2 rounds', s.wins[1]], ['Rounds played', s.round]];
    }
    BK.Sound.play(r.win || s.mode === 'duo' ? 'win' : 'lose');
    hooks.onResult(res);
  }

  /* ---------- public ---------- */
  function begin() {
    running = true; paused = false; acc = 0; saveT = 0; secT = 0; secAcc = 0; hudKey = '';
    kbDown.length = 0; bombQ = [false, false]; swipe.dx = swipe.dy = 0; touch[0].dx = touch[0].dy = touch[1].dx = touch[1].dy = 0;
    BK.Render.reset();
    BK.Sound.duck(false);
    applyControls();
    last = performance.now();
    if (!raf) raf = requestAnimationFrame(frame);
    setMusic(s.sudden ? 'sudden' : 'game');
    BK.Sound.play('ready');
  }

  BK.Game = {
    hooks: hooks,
    init: function () {
      els.stage = $('stage'); els.mid = $('hud-mid'); els.pow = $('powbar'); els.time = $('hud-time');
      BK.Render.init($('board'));
      bindTouch();
      bindSwipe();
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('blur', function () { kbDown.length = 0; });
      window.addEventListener('touchstart', function () { if (!BK.sawTouch) { BK.sawTouch = true; if (s && running) applyControls(); } }, { passive: true });
      if (window.ResizeObserver) new ResizeObserver(resize).observe(els.stage);
      window.addEventListener('resize', resize);
      document.addEventListener('visibilitychange', function () {
        if (document.hidden && running && !paused) { BK.Game.pause(); }
        if (document.hidden) { flushTime(); BK.Sound.suspend(); } else BK.Sound.resume();
      });
      window.addEventListener('pagehide', function () { save(); flushTime(); });
    },
    start: function (cfg) {
      setup = cfg;
      Store.clearGame();
      s = E.create({ mode: cfg.mode, diff: cfg.diff, bots: cfg.bots, rounds: cfg.rounds, hero: cfg.hero });
      begin();
      save();
    },
    restart: function () { if (setup) BK.Game.start(setup); },
    continueSaved: function () {
      var g = Store.getGame();
      if (!g) return false;
      s = g.state; setup = g.setup;
      s.fm = null;
      if (s.phase === 'play') { s.phase = 'intro'; s.phaseT = 1.2; }
      begin();
      return true;
    },
    pause: function () {
      if (!running || paused) return;
      paused = true; save(); flushTime();
      BK.Sound.duck(true);
      hooks.onPause();
    },
    resume: function () {
      if (!running || !paused) return;
      paused = false; last = performance.now(); acc = 0;
      kbDown.length = 0;
      BK.Sound.duck(false);
    },
    quit: function () {
      save(); flushTime();
      running = false; paused = false;
      BK.Sound.duck(false);
      BK.Sound.music('menu');
    },
    isRunning: function () { return running; },
    isPaused: function () { return paused; },
    getSetup: function () { return setup; },
    summary: function () {
      var g = Store.getGame();
      if (!g) return '';
      var st = g.state;
      if (st.mode === 'adventure') return 'Adventure · Level ' + st.level + ' · ' + st.score + ' pts';
      return (st.mode === 'duo' ? 'Two Players' : 'Battle') + ' · Round ' + st.round;
    },
    applyControls: applyControls,
    resize: resize,
    getState: function () { return s; }
  };
})();
