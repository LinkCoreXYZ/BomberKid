/* BomberKid - ai.js
   Computer players for Battle / Two Players. Works on a danger map (when each tile will burn)
   and a time-aware breadth-first search, so bots flee blasts, grab power-ups, break blocks and hunt rivals. */
(function () {
  'use strict';
  var BK = (window.BK = window.BK || {});
  var E = BK.Engine;
  var W = E.W, H = E.H, DIRS = E.DIRS;
  var FLAME = E.FLAME_TIME;

  var LEVELS = {
    easy:   { react: 0.34, margin: 0.10, hunt: 20, soft: 14, mistake: 0.10, itemRange: 5 },
    medium: { react: 0.16, margin: 0.22, hunt: 40, soft: 10, mistake: 0.02, itemRange: 8 },
    hard:   { react: 0.07, margin: 0.30, hunt: 70, soft: 10, mistake: 0,    itemRange: 14 }
  };

  function dangerMap(s, extra) {
    var D = new Array(W * H), i;
    for (i = 0; i < D.length; i++) D[i] = Infinity;
    var bs = s.bombs.map(function (b) { return { x: b.x, y: b.y, t: b.t, range: b.range, tiles: null }; });
    if (extra) bs.push({ x: extra.x, y: extra.y, t: E.BOMB_TIME, range: extra.range, tiles: null });
    bs.forEach(function (b) { b.tiles = E.blastTiles(s, b.x, b.y, b.range); });
    for (var pass = 0; pass < bs.length; pass++) {
      var changed = false;
      bs.forEach(function (a) {
        a.tiles.forEach(function (t) {
          bs.forEach(function (o) {
            if (o !== a && o.x === t.x && o.y === t.y && o.t > a.t) { o.t = a.t; changed = true; }
          });
        });
      });
      if (!changed) break;
    }
    bs.forEach(function (b) {
      b.tiles.forEach(function (t) { var k = t.y * W + t.x; if (b.t < D[k]) D[k] = b.t; });
    });
    s.flames.forEach(function (f) { D[f.y * W + f.x] = 0; });
    if (s.sudden) {
      var n = 0;
      for (var k = s.sudden.i; k < E.SPIRAL.length && n < 5; k++) {
        var t = E.SPIRAL[k];
        if (s.grid[t[1] * W + t[0]] !== 1) { D[t[1] * W + t[0]] = 0; n++; }
      }
    }
    return D;
  }

  function safeEnter(d, a, m) {
    return d === Infinity || a < d - m || a > d + FLAME + 0.1;
  }

  function bfs(s, p, sx, sy, D, margin) {
    var spt = (1 / E.speedOf(p)) * 1.15;
    var dist = new Array(W * H), par = new Array(W * H), i;
    for (i = 0; i < dist.length; i++) { dist[i] = -1; par[i] = -1; }
    var occ = {};
    s.bombs.forEach(function (b) { occ[b.y * W + b.x] = true; });
    var start = sy * W + sx, q = [start];
    dist[start] = 0;
    while (q.length) {
      var cur = q.shift(), cx = cur % W, cy = Math.floor(cur / W);
      for (var d = 0; d < 4; d++) {
        var nx = cx + DIRS[d][0], ny = cy + DIRS[d][1];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        var ni = ny * W + nx;
        if (dist[ni] >= 0 || s.grid[ni] !== 0 || occ[ni]) continue;
        if (!safeEnter(D[ni], (dist[cur] + 1) * spt, margin)) continue;
        dist[ni] = dist[cur] + 1; par[ni] = cur; q.push(ni);
      }
    }
    return { dist: dist, par: par, start: start };
  }

  function pathTo(r, target) {
    var out = [], cur = target;
    while (cur !== r.start && cur >= 0) { out.unshift([cur % W, Math.floor(cur / W)]); cur = r.par[cur]; }
    return out;
  }

  function nearestSafe(r, D) {
    var best = -1, bd = 1e9;
    for (var i = 0; i < r.dist.length; i++) {
      if (r.dist[i] > 0 && D[i] === Infinity && r.dist[i] < bd) { bd = r.dist[i]; best = i; }
    }
    return best;
  }

  function foesOf(s, p) {
    return s.players.filter(function (q) { return q !== p && q.alive; });
  }

  function evalBomb(s, p, x, y) {
    var tiles = E.blastTiles(s, x, y, p.range), softs = 0, foes = 0;
    var fs = foesOf(s, p);
    tiles.forEach(function (t) {
      if (t.soft) softs++;
      fs.forEach(function (q) { if (Math.floor(q.x) === t.x && Math.floor(q.y) === t.y) foes++; });
    });
    return { softs: softs, foes: foes };
  }

  function think(s, p, a, lv) {
    var cx = Math.floor(p.x), cy = Math.floor(p.y), cur = cy * W + cx;
    var D = dangerMap(s, null);
    var r, target, i;

    // 1. escape
    if (D[cur] !== Infinity) {
      r = bfs(s, p, cx, cy, D, lv.margin);
      target = nearestSafe(r, D);
      if (target < 0) { r = bfs(s, p, cx, cy, D, 0); target = nearestSafe(r, D); }
      if (target >= 0) { a.plan = pathTo(r, target); return false; }
      var bestN = -1, bestD = -1;
      for (i = 0; i < 4; i++) {
        var nx = cx + DIRS[i][0], ny = cy + DIRS[i][1];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || s.grid[ny * W + nx] !== 0 || E.bombAt(s, nx, ny)) continue;
        if (D[ny * W + nx] > bestD) { bestD = D[ny * W + nx]; bestN = i; }
      }
      a.plan = bestN >= 0 ? [[cx + DIRS[bestN][0], cy + DIRS[bestN][1]]] : [];
      return false;
    }

    // 2. drop a bomb when it is useful and an escape exists
    var mine = 0;
    s.bombs.forEach(function (b) { if (b.owner === p.id) mine++; });
    if (mine < p.bombs && !E.bombAt(s, cx, cy)) {
      var ev = evalBomb(s, p, cx, cy);
      var want = ev.foes > 0 || (ev.softs > 0 && !(lv.mistake && E.rnd(s) < lv.mistake * 2));
      if (want) {
        var D2 = dangerMap(s, { x: cx, y: cy, range: p.range });
        var r2 = bfs(s, p, cx, cy, D2, lv.margin);
        var safe = nearestSafe(r2, D2);
        if (safe >= 0) { a.plan = pathTo(r2, safe); return true; }
      }
    }

    // 3. pick a goal
    r = bfs(s, p, cx, cy, D, lv.margin);
    var best = -1, bestScore = -1e9;
    var items = {};
    s.items.forEach(function (it) { items[it.y * W + it.x] = true; });
    for (i = 0; i < r.dist.length; i++) {
      if (r.dist[i] <= 0 || D[i] !== Infinity) continue;
      var score = -r.dist[i] * 4;
      if (items[i] && r.dist[i] <= lv.itemRange) score += 100;
      var tx = i % W, ty = Math.floor(i / W);
      var e2 = evalBomb(s, p, tx, ty);
      if (e2.foes) score += lv.hunt + 10 * e2.foes;
      if (e2.softs) score += lv.soft + 2 * e2.softs;
      if (score > bestScore) { bestScore = score; best = i; }
    }
    var bonusHere = evalBomb(s, p, cx, cy);
    if (best >= 0 && (bestScore > -20 || !(bonusHere.softs || bonusHere.foes))) {
      var gv = evalBomb(s, p, best % W, Math.floor(best / W));
      if (gv.softs || gv.foes || items[best]) { a.plan = pathTo(r, best); return false; }
    }
    // 4. approach nearest rival
    var fs = foesOf(s, p), bt = -1, bdist = 1e9;
    if (fs.length) {
      for (i = 0; i < r.dist.length; i++) {
        if (r.dist[i] <= 0 || D[i] !== Infinity) continue;
        var md = 1e9;
        fs.forEach(function (q) { md = Math.min(md, Math.abs(Math.floor(q.x) - i % W) + Math.abs(Math.floor(q.y) - Math.floor(i / W))); });
        md = md * 3 + r.dist[i] * 0.2;
        if (md < bdist) { bdist = md; bt = i; }
      }
    }
    if (bt >= 0) { a.plan = pathTo(r, bt); return false; }
    a.plan = [];
    return false;
  }

  function follow(p, a, out) {
    while (a.plan.length) {
      var t0 = a.plan[0];
      if (Math.abs(p.x - (t0[0] + 0.5)) < 0.1 && Math.abs(p.y - (t0[1] + 0.5)) < 0.1) a.plan.shift(); else break;
    }
    if (!a.plan.length) return;
    var t = a.plan[0], ox = t[0] + 0.5 - p.x, oy = t[1] + 0.5 - p.y;
    if (Math.abs(ox) >= Math.abs(oy)) {
      if (Math.abs(oy) > 0.08) out.dy = oy > 0 ? 1 : -1; else out.dx = ox > 0 ? 1 : -1;
    } else {
      if (Math.abs(ox) > 0.08) out.dx = ox > 0 ? 1 : -1; else out.dy = oy > 0 ? 1 : -1;
    }
  }

  BK.AI = {
    input: function (s, p, dt) {
      var a = p.ai, lv = LEVELS[s.diff] || LEVELS.medium, out = { dx: 0, dy: 0, bomb: false };
      if (!p.alive) return out;
      a.t -= dt;
      if (a.t <= 0) {
        var cur = Math.floor(p.y) * W + Math.floor(p.x);
        var inDanger = dangerMap(s, null)[cur] !== Infinity;
        if (lv.mistake && !inDanger && E.rnd(s) < lv.mistake) {
          var d = E.ri(s, 4), nx = Math.floor(p.x) + DIRS[d][0], ny = Math.floor(p.y) + DIRS[d][1];
          a.plan = s.grid[ny * W + nx] === 0 ? [[nx, ny]] : [];
          a.t = lv.react;
        } else {
          out.bomb = think(s, p, a, lv);
          a.t = inDanger ? Math.min(lv.react, 0.08) : lv.react;
        }
      }
      follow(p, a, out);
      return out;
    }
  };
})();
