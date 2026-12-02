/* BomberKid - engine.js
   Pure game rules. No drawing, no audio. The whole state is plain JSON so it can be autosaved.
   Coordinates are in tile units; an entity at (1.5, 1.5) stands in the middle of tile (1, 1). */
(function () {
  'use strict';
  var BK = (window.BK = window.BK || {});

  var W = 13, H = 11;
  var BOMB_TIME = 2.4, FLAME_TIME = 0.55, HALF = 0.36;
  var BASE_SPEED = 3.5, SPEED_STEP = 0.55;
  var SPAWNS = [[1, 1], [W - 2, H - 2], [W - 2, 1], [1, H - 2]];
  var DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

  var DIFF = {
    easy:   { lives: 5, enemy: 0.85, item: 0.30, advTime: 210, battleTime: 120 },
    medium: { lives: 3, enemy: 1.00, item: 0.26, advTime: 180, battleTime: 105 },
    hard:   { lives: 2, enemy: 1.15, item: 0.22, advTime: 150, battleTime: 90 }
  };
  var ENEMY = {
    blob:   { speed: 1.6, score: 100 },
    speedy: { speed: 2.7, score: 200 },
    chaser: { speed: 2.1, score: 300 },
    ghost:  { speed: 1.5, score: 400 }
  };
  var ITEM_MAX = { B: 6, F: 8, S: 5 };

  var EV = [];
  function emit(type, data) { data = data || {}; data.type = type; EV.push(data); }

  /* ---------- helpers ---------- */
  function I(x, y) { return y * W + x; }
  function rnd(s) {
    var a = (s.rs = (s.rs + 0x6D2B79F5) | 0);
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function ri(s, n) { return Math.floor(rnd(s) * n); }
  function speedOf(p) { return BASE_SPEED + p.spd * SPEED_STEP; }
  function fmOf(s) {
    var fm = new Array(W * H);
    for (var i = 0; i < fm.length; i++) fm[i] = false;
    for (var k = 0; k < s.flames.length; k++) fm[I(s.flames[k].x, s.flames[k].y)] = true;
    return fm;
  }
  function bombAt(s, x, y) {
    for (var i = 0; i < s.bombs.length; i++) if (s.bombs[i].x === x && s.bombs[i].y === y) return s.bombs[i];
    return null;
  }

  /* ---------- map ---------- */
  function pickItem(s) {
    var r = rnd(s) * 9;
    if (r < 3) return 'B';
    if (r < 6) return 'F';
    if (r < 8) return 'S';
    return 'H';
  }

  function genMap(s, density, slots, itemRate) {
    var g = [], hid = [], x, y;
    for (y = 0; y < H; y++) {
      for (x = 0; x < W; x++) {
        var hard = x === 0 || y === 0 || x === W - 1 || y === H - 1 || (x % 2 === 0 && y % 2 === 0);
        g[I(x, y)] = hard ? 1 : (rnd(s) < density ? 2 : 0);
        hid[I(x, y)] = '';
      }
    }
    slots.forEach(function (sl) {
      var sx = SPAWNS[sl][0], sy = SPAWNS[sl][1];
      var ix = sx < W / 2 ? 1 : -1, iy = sy < H / 2 ? 1 : -1;
      g[I(sx, sy)] = 0; g[I(sx + ix, sy)] = 0; g[I(sx, sy + iy)] = 0;
    });
    for (var i = 0; i < g.length; i++) if (g[i] === 2 && rnd(s) < itemRate) hid[i] = pickItem(s);
    s.grid = g; s.hidden = hid;
  }

  function mkPlayer(s, slot, kind, color) {
    return {
      id: s.nid++, slot: slot, kind: kind, color: color,
      x: SPAWNS[slot][0] + 0.5, y: SPAWNS[slot][1] + 0.5,
      dir: slot === 0 || slot === 3 ? 2 : 0, moving: false, anim: 0, dieT: 0,
      alive: true, bombs: 1, range: 2, spd: 0, shield: false, inv: 0, respT: 0, deaths: 0,
      ai: kind === 'bot' ? { t: 0, plan: [], idle: 0 } : null
    };
  }

  function stage(s) {
    var adv = s.mode === 'adventure';
    var cfg = DIFF[s.diff];
    s.bombs = []; s.flames = []; s.items = []; s.enemies = []; s.door = null;
    s.outcome = null; s.sudden = null; s.fm = null;
    var slots;
    if (adv) slots = [0];
    else if (s.mode === 'duo') slots = [0, 1].concat([2, 3].slice(0, s.bots));
    else slots = [0].concat([1, 2, 3].slice(0, s.bots));

    var density = adv ? Math.min(0.5 + s.level * 0.015, 0.66) : 0.7;
    genMap(s, density, slots, cfg.item);

    var order = [s.hero];
    [0, 1, 2, 3].forEach(function (c) { if (c !== s.hero) order.push(c); });
    var old = s.players[0];
    s.players = [];
    slots.forEach(function (sl, j) {
      var kind = (s.mode === 'duo' && sl < 2) || sl === 0 ? 'human' : 'bot';
      var p = mkPlayer(s, sl, kind, order[j]);
      if (adv && old) { p.bombs = old.bombs; p.range = old.range; p.spd = old.spd; }
      if (adv) p.inv = 2;
      s.players.push(p);
    });

    if (adv) {
      s.timeMax = cfg.advTime;
      s.timeLeft = cfg.advTime;
      populateAdventure(s);
    } else {
      s.timeMax = cfg.battleTime;
      s.timeLeft = cfg.battleTime;
    }
    s.phase = 'intro';
    s.phaseT = 1.8;
    emit('stage', {});
  }

  function populateAdventure(s) {
    var x, y, i, cands = [];
    for (y = 1; y < H - 1; y++) for (x = 1; x < W - 1; x++) {
      if (s.grid[I(x, y)] === 2 && Math.abs(x - 1) + Math.abs(y - 1) >= 9) cands.push([x, y]);
    }
    if (!cands.length) { s.grid[I(W - 2, H - 2)] = 2; cands.push([W - 2, H - 2]); }
    var d = cands[ri(s, cands.length)];
    s.door = { x: d[0], y: d[1], vis: false, open: false };
    s.hidden[I(d[0], d[1])] = '';

    var n = Math.min(2 + s.level, 10);
    var types = ['blob'];
    if (s.level >= 2) types.push('speedy');
    if (s.level >= 3) types.push('chaser');
    if (s.level >= 5) types.push('ghost');

    var free = function () {
      var out = [];
      for (var yy = 1; yy < H - 1; yy++) for (var xx = 1; xx < W - 1; xx++) {
        if (s.grid[I(xx, yy)] === 0 && Math.abs(xx - 1) + Math.abs(yy - 1) >= 7) out.push([xx, yy]);
      }
      return out;
    };
    var spots = free();
    var guard = 0;
    while (spots.length < n && guard++ < 200) {
      var xx = 1 + ri(s, W - 2), yy = 1 + ri(s, H - 2);
      if (s.grid[I(xx, yy)] === 2 && Math.abs(xx - 1) + Math.abs(yy - 1) >= 7 && !(xx === d[0] && yy === d[1])) {
        s.grid[I(xx, yy)] = 0; s.hidden[I(xx, yy)] = '';
        spots = free();
      }
    }
    var scale = DIFF[s.diff].enemy * Math.min(1 + 0.02 * (s.level - 1), 1.25);
    for (i = 0; i < n && spots.length; i++) {
      var pick = ri(s, spots.length);
      var sp = spots.splice(pick, 1)[0];
      var type = i < types.length && s.level >= 2 ? types[(types.length - 1 - i + types.length) % types.length] : types[ri(s, types.length)];
      s.enemies.push({
        id: s.nid++, type: type, x: sp[0] + 0.5, y: sp[1] + 0.5, dx: 0, dy: 1, tx: -1, ty: -1,
        alive: true, anim: rnd(s) * 3, wait: rnd(s) * 0.6, deadT: 0,
        speed: ENEMY[type].speed * scale
      });
    }
  }

  /* ---------- creation / flow ---------- */
  function create(cfg) {
    var s = {
      v: 1, mode: cfg.mode, diff: cfg.diff || 'medium', hero: cfg.hero | 0, bots: cfg.bots | 0,
      roundsToWin: cfg.rounds || 2, level: 1, round: 1, wins: [0, 0, 0, 0], score: 0,
      lives: DIFF[cfg.diff || 'medium'].lives,
      rs: ((cfg.seed || Date.now()) & 0x7fffffff) | 0, nid: 1, t: 0,
      grid: [], hidden: [], players: [], bombs: [], flames: [], items: [], enemies: [], door: null,
      phase: 'intro', phaseT: 1.8, timeLeft: 0, timeMax: 0, sudden: null, outcome: null,
      st: { blocks: 0, enemies: 0, bombs: 0, items: 0, deaths: 0 }
    };
    EV = [];
    stage(s);
    return s;
  }

  function resolve(s) {
    var o = s.outcome || {};
    EV = [];
    if (s.mode === 'adventure') {
      if (o.type === 'clear') { s.level++; stage(s); return { done: false, next: 'level' }; }
      return { done: true, win: false };
    }
    if (o.winner >= 0) s.wins[o.winner]++;
    var champ = -1;
    for (var i = 0; i < 4; i++) if (s.wins[i] >= s.roundsToWin) champ = i;
    if (champ >= 0) {
      var human = s.mode === 'duo' ? champ < 2 : champ === 0;
      return { done: true, win: human, winner: champ };
    }
    s.round++;
    stage(s);
    return { done: false, next: 'round' };
  }

  function finish(s, outcome, delay) {
    if (s.phase === 'end') return;
    s.phase = 'end'; s.phaseT = delay || 1.8; s.outcome = outcome;
    emit('end', { outcome: outcome });
  }

  /* ---------- collisions ---------- */
  function solid(s, tx, ty, e) {
    if (tx < 0 || ty < 0 || tx >= W || ty >= H) return true;
    var g = s.grid[ty * W + tx];
    if (g === 1 || g === 2) return true;
    for (var i = 0; i < s.bombs.length; i++) {
      var b = s.bombs[i];
      if (b.x === tx && b.y === ty && b.pass.indexOf(e.id) < 0) return true;
    }
    return false;
  }
  function blockedAt(s, x, y, e) {
    var x0 = Math.floor(x - HALF), x1 = Math.floor(x + HALF), y0 = Math.floor(y - HALF), y1 = Math.floor(y + HALF);
    for (var ty = y0; ty <= y1; ty++) for (var tx = x0; tx <= x1; tx++) if (solid(s, tx, ty, e)) return true;
    return false;
  }
  function overlaps(e, tx, ty) {
    return Math.abs(e.x - (tx + 0.5)) < 0.5 + HALF && Math.abs(e.y - (ty + 0.5)) < 0.5 + HALF;
  }

  /* Move with corner assist: slides around block corners so turning feels forgiving. */
  function move(s, e, dx, dy, dist) {
    var nx = e.x + dx * dist, ny = e.y + dy * dist;
    if (!blockedAt(s, nx, ny, e)) { e.x = nx; e.y = ny; return; }
    var tx = Math.floor(e.x), ty = Math.floor(e.y), lane = null, off, sgn;
    if (dx !== 0) {
      off = e.y - (ty + 0.5);
      if (!solid(s, tx + dx, ty, e)) lane = ty;
      else if (Math.abs(off) > 0.18) {
        sgn = off > 0 ? 1 : -1;
        if (!solid(s, tx + dx, ty + sgn, e) && !solid(s, tx, ty + sgn, e)) lane = ty + sgn;
      }
      if (lane !== null) {
        var dd = lane + 0.5 - e.y, st = Math.min(Math.abs(dd), dist);
        if (st > 0) { var yy = e.y + (dd > 0 ? st : -st); if (!blockedAt(s, e.x, yy, e)) e.y = yy; }
        return;
      }
    } else {
      off = e.x - (tx + 0.5);
      if (!solid(s, tx, ty + dy, e)) lane = tx;
      else if (Math.abs(off) > 0.18) {
        sgn = off > 0 ? 1 : -1;
        if (!solid(s, tx + sgn, ty + dy, e) && !solid(s, tx + sgn, ty, e)) lane = tx + sgn;
      }
      if (lane !== null) {
        var d2 = lane + 0.5 - e.x, st2 = Math.min(Math.abs(d2), dist);
        if (st2 > 0) { var xx = e.x + (d2 > 0 ? st2 : -st2); if (!blockedAt(s, xx, e.y, e)) e.x = xx; }
        return;
      }
    }
    var d = dist;
    for (var i = 0; i < 4; i++) {
      d /= 2;
      if (!blockedAt(s, e.x + dx * d, e.y + dy * d, e)) { e.x += dx * d; e.y += dy * d; break; }
    }
  }

  /* ---------- bombs & flames ---------- */
  function blastTiles(s, x, y, range) {
    var out = [{ x: x, y: y, mask: 0, soft: false }];
    var bits = [1, 2, 4, 8], opp = [4, 8, 1, 2];
    for (var d = 0; d < 4; d++) {
      for (var k = 1; k <= range; k++) {
        var nx = x + DIRS[d][0] * k, ny = y + DIRS[d][1] * k;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) break;
        var g = s.grid[I(nx, ny)];
        if (g === 1) break;
        var last = k === range || g === 2;
        out.push({ x: nx, y: ny, mask: opp[d] | (last ? 0 : bits[d]), soft: g === 2 });
        out[0].mask |= bits[d];
        if (g === 2) break;
      }
    }
    return out;
  }

  function placeBomb(s, p) {
    if (!p.alive || s.phase !== 'play') return false;
    var tx = Math.floor(p.x), ty = Math.floor(p.y), mine = 0;
    for (var i = 0; i < s.bombs.length; i++) {
      if (s.bombs[i].x === tx && s.bombs[i].y === ty) return false;
      if (s.bombs[i].owner === p.id) mine++;
    }
    if (mine >= p.bombs || s.grid[I(tx, ty)] !== 0) return false;
    var pass = [];
    s.players.forEach(function (q) { if (q.alive && overlaps(q, tx, ty)) pass.push(q.id); });
    s.enemies.forEach(function (q) { if (q.alive && overlaps(q, tx, ty)) pass.push(q.id); });
    s.bombs.push({ id: s.nid++, x: tx, y: ty, t: BOMB_TIME, owner: p.id, range: p.range, pass: pass });
    if (p.kind === 'human') s.st.bombs++;
    emit('bomb', { x: tx, y: ty });
    return true;
  }

  function explode(s, b, pending) {
    s.bombs.splice(s.bombs.indexOf(b), 1);
    var owner = null;
    s.players.forEach(function (p) { if (p.id === b.owner) owner = p; });
    var tiles = blastTiles(s, b.x, b.y, b.range);
    tiles.forEach(function (t) {
      var gi = I(t.x, t.y);
      if (s.grid[gi] === 2) {
        s.grid[gi] = 0;
        emit('block', { x: t.x, y: t.y });
        if (owner && owner.kind === 'human') { s.st.blocks++; if (s.mode === 'adventure') s.score += 10; }
        if (s.hidden[gi]) { pending.push({ x: t.x, y: t.y, kind: s.hidden[gi] }); s.hidden[gi] = ''; }
        if (s.door && s.door.x === t.x && s.door.y === t.y) { s.door.vis = true; emit('door', {}); }
      }
      for (var i = 0; i < s.bombs.length; i++) if (s.bombs[i].x === t.x && s.bombs[i].y === t.y && s.bombs[i].t > 0) s.bombs[i].t = 0;
      s.items = s.items.filter(function (it) {
        if (it.x === t.x && it.y === t.y) { emit('itemgone', { x: it.x, y: it.y }); return false; }
        return true;
      });
      var ex = null;
      for (var f = 0; f < s.flames.length; f++) if (s.flames[f].x === t.x && s.flames[f].y === t.y) ex = s.flames[f];
      if (ex) { ex.t = FLAME_TIME; ex.mask |= t.mask; }
      else s.flames.push({ x: t.x, y: t.y, t: FLAME_TIME, mask: t.mask });
    });
    emit('explode', { x: b.x, y: b.y, n: tiles.length });
  }

  function updateBombs(s, dt) {
    var i, pending = [];
    for (i = 0; i < s.bombs.length; i++) {
      var b = s.bombs[i];
      b.t -= dt;
      b.pass = b.pass.filter(function (id) {
        var e = null;
        s.players.forEach(function (q) { if (q.id === id) e = q; });
        if (!e) s.enemies.forEach(function (q) { if (q.id === id) e = q; });
        return e && e.alive && overlaps(e, b.x, b.y);
      });
    }
    var more = true;
    while (more) {
      more = false;
      for (i = 0; i < s.bombs.length; i++) {
        if (s.bombs[i].t <= 0) { explode(s, s.bombs[i], pending); more = true; break; }
      }
    }
    pending.forEach(function (p) { s.items.push({ x: p.x, y: p.y, kind: p.kind, t: 0 }); });
    for (i = s.flames.length - 1; i >= 0; i--) {
      s.flames[i].t -= dt;
      if (s.flames[i].t <= 0) s.flames.splice(i, 1);
    }
  }

  /* ---------- players ---------- */
  function kill(s, p, force) {
    if (!p.alive) return;
    if (!force) {
      if (p.inv > 0) return;
      if (p.shield) { p.shield = false; p.inv = 1.4; emit('shield', { x: p.x, y: p.y }); return; }
    }
    p.alive = false; p.dieT = 0; p.deaths++;
    if (p.kind === 'human') s.st.deaths++;
    emit('die', { x: p.x, y: p.y, slot: p.slot, kind: p.kind });
    if (s.mode === 'adventure') {
      s.lives--;
      if (s.lives > 0) p.respT = 1.6;
      else finish(s, { type: 'gameover' }, 2.0);
    }
  }

  function respawn(s, p) {
    p.alive = true; p.x = SPAWNS[0][0] + 0.5; p.y = SPAWNS[0][1] + 0.5;
    p.inv = 2.5; p.moving = false; p.dir = 2;
    emit('respawn', {});
  }

  function applyItem(s, p, kind) {
    if (kind === 'B') p.bombs = Math.min(ITEM_MAX.B, p.bombs + 1);
    else if (kind === 'F') p.range = Math.min(ITEM_MAX.F, p.range + 1);
    else if (kind === 'S') p.spd = Math.min(ITEM_MAX.S, p.spd + 1);
    else if (kind === 'H') p.shield = true;
    if (p.kind === 'human') { s.st.items++; if (s.mode === 'adventure') s.score += 50; }
    emit('item', { kind: kind, x: p.x, y: p.y, human: p.kind === 'human' });
  }

  function updatePlayer(s, p, inp, dt) {
    if (!p.alive) {
      p.dieT += dt;
      if (p.respT > 0) { p.respT -= dt; if (p.respT <= 0) respawn(s, p); }
      return;
    }
    if (p.inv > 0) p.inv -= dt;
    var dx = inp.dx | 0, dy = inp.dy | 0;
    if (dx && dy) dy = 0;
    if (s.phase === 'play' && (dx || dy)) {
      p.dir = dx > 0 ? 1 : dx < 0 ? 3 : dy > 0 ? 2 : 0;
      move(s, p, dx, dy, speedOf(p) * dt);
      p.moving = true; p.anim += dt;
    } else p.moving = false;
    if (inp.bomb) placeBomb(s, p);
    var tx = Math.floor(p.x), ty = Math.floor(p.y);
    for (var i = s.items.length - 1; i >= 0; i--) {
      if (s.items[i].x === tx && s.items[i].y === ty) { applyItem(s, p, s.items[i].kind); s.items.splice(i, 1); }
    }
  }

  /* ---------- enemies (adventure) ---------- */
  function canEnter(s, x, y, e) {
    if (x < 0 || y < 0 || x >= W || y >= H) return false;
    var g = s.grid[I(x, y)];
    if (g === 1) return false;
    if (g === 2 && e.type !== 'ghost') return false;
    if (bombAt(s, x, y)) return false;
    return true;
  }

  function bfsStep(s, e, maxDepth) {
    var sx = Math.floor(e.x), sy = Math.floor(e.y);
    var targets = {};
    var any = false;
    s.players.forEach(function (p) { if (p.alive) { targets[I(Math.floor(p.x), Math.floor(p.y))] = true; any = true; } });
    if (!any) return null;
    var prev = {}, depth = {};
    var q = [I(sx, sy)];
    prev[q[0]] = -1; depth[q[0]] = 0;
    while (q.length) {
      var cur = q.shift();
      if (targets[cur] && cur !== I(sx, sy)) {
        while (prev[cur] !== I(sx, sy)) cur = prev[cur];
        return [cur % W - sx, Math.floor(cur / W) - sy];
      }
      if (depth[cur] >= maxDepth) continue;
      var cx = cur % W, cy = Math.floor(cur / W);
      for (var d = 0; d < 4; d++) {
        var nx = cx + DIRS[d][0], ny = cy + DIRS[d][1];
        if (!canEnter(s, nx, ny, e)) continue;
        var ni = I(nx, ny);
        if (ni in prev) continue;
        prev[ni] = cur; depth[ni] = depth[cur] + 1; q.push(ni);
      }
    }
    return null;
  }

  function pickDir(s, e, fm) {
    var cx = Math.floor(e.x), cy = Math.floor(e.y), opts = [], d;
    for (d = 0; d < 4; d++) {
      var nx = cx + DIRS[d][0], ny = cy + DIRS[d][1];
      if (canEnter(s, nx, ny, e) && !fm[I(nx, ny)]) opts.push(DIRS[d]);
    }
    if (!opts.length) return;
    var choice = null;
    if ((e.type === 'chaser' || e.type === 'ghost') && rnd(s) < 0.75) {
      var st = bfsStep(s, e, e.type === 'ghost' ? 9 : 11);
      if (st) opts.forEach(function (o) { if (o[0] === st[0] && o[1] === st[1]) choice = o; });
    }
    if (!choice) {
      var straight = null;
      opts.forEach(function (o) { if (o[0] === e.dx && o[1] === e.dy) straight = o; });
      var keep = e.type === 'speedy' ? 0.9 : 0.7;
      if (straight && rnd(s) < keep) choice = straight;
      else {
        var nb = opts.filter(function (o) { return !(o[0] === -e.dx && o[1] === -e.dy); });
        var list = nb.length ? nb : opts;
        choice = list[ri(s, list.length)];
      }
    }
    e.dx = choice[0]; e.dy = choice[1]; e.tx = cx + choice[0]; e.ty = cy + choice[1];
  }

  function updateEnemies(s, dt, fm) {
    s.enemies.forEach(function (e) {
      if (!e.alive) { e.deadT -= dt; return; }
      e.anim += dt;
      if (e.wait > 0) { e.wait -= dt; return; }
      if (e.tx < 0) { pickDir(s, e, fm); if (e.tx < 0) { e.wait = 0.25; return; } }
      var sp = e.speed * dt, gx = e.tx + 0.5, gy = e.ty + 0.5;
      var ddx = gx - e.x, ddy = gy - e.y;
      if (Math.abs(ddx) + Math.abs(ddy) <= sp) { e.x = gx; e.y = gy; e.tx = -1; }
      else { e.x += ddx === 0 ? 0 : (ddx > 0 ? sp : -sp); e.y += ddy === 0 ? 0 : (ddy > 0 ? sp : -sp); }
    });
    s.enemies = s.enemies.filter(function (e) { return e.alive || e.deadT > 0; });
  }

  /* ---------- sudden death (battle) ---------- */
  var SPIRAL = (function () {
    var list = [], x0 = 1, y0 = 1, x1 = W - 2, y1 = H - 2, x, y;
    while (x0 <= x1 && y0 <= y1) {
      for (x = x0; x <= x1; x++) list.push([x, y0]);
      for (y = y0 + 1; y <= y1; y++) list.push([x1, y]);
      if (y1 > y0) for (x = x1 - 1; x >= x0; x--) list.push([x, y1]);
      if (x1 > x0) for (y = y1 - 1; y > y0; y--) list.push([x0, y]);
      x0++; y0++; x1--; y1--;
    }
    return list;
  })();

  function suddenStep(s, dt) {
    var q = s.sudden;
    q.t += dt;
    while (q.t >= 0.32 && q.i < SPIRAL.length) {
      q.t -= 0.32;
      var tile = SPIRAL[q.i++];
      if (s.grid[I(tile[0], tile[1])] === 1) continue;
      var gi = I(tile[0], tile[1]);
      s.grid[gi] = 1; s.hidden[gi] = '';
      s.bombs = s.bombs.filter(function (b) { return !(b.x === tile[0] && b.y === tile[1]); });
      s.items = s.items.filter(function (it) { return !(it.x === tile[0] && it.y === tile[1]); });
      s.flames = s.flames.filter(function (f) { return !(f.x === tile[0] && f.y === tile[1]); });
      s.players.forEach(function (p) {
        if (p.alive && Math.floor(p.x) === tile[0] && Math.floor(p.y) === tile[1]) kill(s, p, true);
      });
      emit('wall', { x: tile[0], y: tile[1] });
    }
  }

  /* ---------- main step ---------- */
  function step(s, dt, inputs) {
    EV = [];
    s.t += dt;
    var i;
    if (s.phase === 'intro') {
      s.phaseT -= dt;
      if (s.phaseT <= 0) { s.phase = 'play'; emit('go', {}); }
      return EV;
    }
    var play = s.phase === 'play';
    var adv = s.mode === 'adventure';

    if (play) {
      if (adv) {
        s.timeLeft -= dt;
        if (s.timeLeft <= 0) {
          var hp = s.players[0];
          emit('timeup', {});
          s.timeLeft = s.timeMax * 0.5;
          if (hp.alive) kill(s, hp, true);
        }
      } else if (!s.sudden) {
        s.timeLeft -= dt;
        if (s.timeLeft <= 0) { s.timeLeft = 0; s.sudden = { i: 0, t: 0 }; emit('sudden', {}); }
      } else suddenStep(s, dt);
    }

    var fm = fmOf(s);
    for (i = 0; i < s.players.length; i++) {
      var p = s.players[i];
      var inp = play ? (p.kind === 'bot' ? BK.AI.input(s, p, dt) : (inputs && inputs[p.slot]) || {}) : {};
      updatePlayer(s, p, inp, dt);
    }
    updateEnemies(s, dt, fm);
    updateBombs(s, dt);
    fm = fmOf(s);

    // flames hurt
    s.players.forEach(function (p) {
      if (p.alive && fm[I(Math.floor(p.x), Math.floor(p.y))]) kill(s, p, false);
    });
    s.enemies.forEach(function (e) {
      if (e.alive && fm[I(Math.floor(e.x), Math.floor(e.y))]) {
        e.alive = false; e.deadT = 0.5;
        s.st.enemies++; s.score += ENEMY[e.type].score;
        emit('enemy', { x: e.x, y: e.y, kind: e.type, pts: ENEMY[e.type].score });
      }
    });
    if (adv) {
      var hum = s.players[0];
      if (hum.alive) {
        for (i = 0; i < s.enemies.length; i++) {
          var e = s.enemies[i];
          if (e.alive && Math.abs(e.x - hum.x) < 0.55 && Math.abs(e.y - hum.y) < 0.55) kill(s, hum, false);
        }
      }
      if (s.door && !s.door.open) {
        var left = 0;
        s.enemies.forEach(function (e2) { if (e2.alive) left++; });
        if (!left) { s.door.open = true; emit('dooropen', {}); }
      }
      if (play && s.door && s.door.open && hum.alive && Math.floor(hum.x) === s.door.x && Math.floor(hum.y) === s.door.y) {
        var bonus = 500 + Math.max(0, Math.floor(s.timeLeft)) * 5;
        s.score += bonus;
        emit('clear', { bonus: bonus });
        finish(s, { type: 'clear', bonus: bonus }, 2.0);
      }
    } else if (play) {
      var alive = s.players.filter(function (p2) { return p2.alive; });
      if (alive.length <= 1) {
        finish(s, { type: 'round', winner: alive.length ? alive[0].slot : -1 }, 2.2);
      }
    }
    if (s.phase === 'end') s.phaseT -= dt;
    return EV;
  }

  BK.Engine = {
    W: W, H: H, BOMB_TIME: BOMB_TIME, FLAME_TIME: FLAME_TIME, DIFF: DIFF, DIRS: DIRS, SPAWNS: SPAWNS,
    SPIRAL: SPIRAL, ENEMY: ENEMY, ITEM_MAX: ITEM_MAX,
    create: create, step: step, resolve: resolve,
    blastTiles: blastTiles, speedOf: speedOf, bombAt: bombAt, fmOf: fmOf, I: I, rnd: rnd, ri: ri
  };
})();
