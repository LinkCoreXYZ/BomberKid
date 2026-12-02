/* BomberKid - render.js
   Draws the board on a canvas with vector shapes only (no image files). Colours come from CSS variables
   so every theme and light/dark mode is picked up automatically. */
(function () {
  'use strict';
  var BK = (window.BK = window.BK || {});
  var E = BK.Engine;
  var W = E.W, H = E.H, FLAME = E.FLAME_TIME;

  var canvas, ctx, cw = 0, ch = 0, dpr = 1, cs = 32, ox = 0, oy = 0;
  var bg = null, bgKey = '', pal = null, fx = [], shake = 0, lastT = 0;

  var HEROES = [
    { main: '#3b82f6', dark: '#1d4ed8', light: '#93c5fd', name: 'Blue' },
    { main: '#ef4444', dark: '#b91c1c', light: '#fca5a5', name: 'Red' },
    { main: '#22c55e', dark: '#15803d', light: '#86efac', name: 'Green' },
    { main: '#f59e0b', dark: '#b45309', light: '#fcd34d', name: 'Gold' }
  ];

  function css(name, fallback) {
    var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  }
  function readPalette() {
    pal = {
      floor1: css('--floor1', '#1b2a52'), floor2: css('--floor2', '#16234a'),
      wall1: css('--wall1', '#5d6f9c'), wall2: css('--wall2', '#3a4872'),
      soft1: css('--soft1', '#f0a04b'), soft2: css('--soft2', '#d17a26'),
      ink: css('--ink', '#fff'), bg: css('--bg', '#0b1226')
    };
    bg = null;
  }

  function rr(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }
  function shade(hex, amt) {
    var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    function f(v) { return Math.max(0, Math.min(255, Math.round(v + amt * (amt > 0 ? 255 - v : v)))); }
    return 'rgb(' + f(r) + ',' + f(g) + ',' + f(b) + ')';
  }
  function hexOk(h) { return /^#[0-9a-f]{6}$/i.test(h); }

  /* ---------- layout ---------- */
  function resize(w, h) {
    if (!canvas) return;
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    cw = Math.max(1, w); ch = Math.max(1, h);
    canvas.style.width = cw + 'px'; canvas.style.height = ch + 'px';
    canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
    cs = Math.max(8, Math.floor(Math.min(cw / W, ch / H)));
    ox = Math.floor((cw - cs * W) / 2); oy = Math.floor((ch - cs * H) / 2);
    bg = null;
  }

  /* ---------- static layer ---------- */
  function buildBg(s) {
    var c = document.createElement('canvas');
    c.width = Math.round(cs * W * dpr); c.height = Math.round(cs * H * dpr);
    var g = c.getContext('2d');
    g.scale(dpr, dpr);
    var x, y;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      g.fillStyle = (x + y) % 2 ? pal.floor1 : pal.floor2;
      g.fillRect(x * cs, y * cs, cs, cs);
    }
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      if (s.grid[y * W + x] !== 1) continue;
      var px = x * cs, py = y * cs, lift = cs * 0.1;
      g.fillStyle = 'rgba(0,0,0,.22)';
      rr(g, px + cs * 0.04, py + cs * 0.1, cs * 0.96, cs * 0.92, cs * 0.16); g.fill();
      g.fillStyle = hexOk(pal.wall2) ? pal.wall2 : '#3a4872';
      rr(g, px, py + lift, cs, cs - lift, cs * 0.16); g.fill();
      var gr = g.createLinearGradient(0, py, 0, py + cs * 0.8);
      gr.addColorStop(0, hexOk(pal.wall1) ? shade(pal.wall1, 0.18) : pal.wall1);
      gr.addColorStop(1, pal.wall1);
      g.fillStyle = gr;
      rr(g, px, py, cs, cs * 0.86, cs * 0.16); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = Math.max(1, cs * 0.04);
      rr(g, px + cs * 0.1, py + cs * 0.1, cs * 0.8, cs * 0.62, cs * 0.1); g.stroke();
    }
    bg = c;
  }
  function hardKey(s) {
    var k = 0;
    for (var i = 0; i < s.grid.length; i++) if (s.grid[i] === 1) k = (k * 31 + i) | 0;
    return k;
  }

  /* ---------- sprites ---------- */
  function drawSoft(c, px, py) {
    var m = cs * 0.04, w = cs - m * 2;
    c.fillStyle = 'rgba(0,0,0,.25)';
    rr(c, px + m, py + cs * 0.14, w, w * 0.9, cs * 0.18); c.fill();
    var gr = c.createLinearGradient(0, py, 0, py + cs);
    gr.addColorStop(0, pal.soft1); gr.addColorStop(1, pal.soft2);
    c.fillStyle = gr;
    rr(c, px + m, py + m, w, w * 0.9, cs * 0.18); c.fill();
    c.strokeStyle = 'rgba(0,0,0,.18)'; c.lineWidth = Math.max(1, cs * 0.05); c.lineCap = 'round';
    c.beginPath();
    c.moveTo(px + cs * 0.2, py + cs * 0.2); c.lineTo(px + cs * 0.8, py + cs * 0.7);
    c.moveTo(px + cs * 0.8, py + cs * 0.2); c.lineTo(px + cs * 0.2, py + cs * 0.7);
    c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.4)';
    c.beginPath(); c.moveTo(px + cs * 0.2, py + cs * 0.14); c.lineTo(px + cs * 0.55, py + cs * 0.14); c.stroke();
  }

  function drawBomb(c, b, t) {
    var cx = ox + (b.x + 0.5) * cs, cy = oy + (b.y + 0.55) * cs;
    var urgency = b.t < 0.8 ? 1 : 0;
    var pulse = 1 + Math.sin(t * (urgency ? 20 : 7) + b.id) * (urgency ? 0.09 : 0.05);
    var r = cs * 0.36 * pulse;
    c.fillStyle = 'rgba(0,0,0,.25)';
    c.beginPath(); c.ellipse(cx, cy + cs * 0.3, r * 0.9, r * 0.35, 0, 0, 7); c.fill();
    var gr = c.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
    gr.addColorStop(0, '#6b7280'); gr.addColorStop(0.4, '#1f2937'); gr.addColorStop(1, '#030712');
    c.fillStyle = gr;
    c.beginPath(); c.arc(cx, cy, r, 0, 7); c.fill();
    if (urgency && Math.floor(t * 10) % 2 === 0) { c.fillStyle = 'rgba(239,68,68,.55)'; c.beginPath(); c.arc(cx, cy, r, 0, 7); c.fill(); }
    c.fillStyle = 'rgba(255,255,255,.55)';
    c.beginPath(); c.ellipse(cx - r * 0.38, cy - r * 0.4, r * 0.2, r * 0.12, -0.6, 0, 7); c.fill();
    c.strokeStyle = '#a16207'; c.lineWidth = Math.max(2, cs * 0.07); c.lineCap = 'round';
    c.beginPath(); c.moveTo(cx + r * 0.3, cy - r * 0.8); c.quadraticCurveTo(cx + r * 0.6, cy - r * 1.3, cx + r * 0.9, cy - r * 1.15); c.stroke();
    var fl = 0.7 + Math.random() * 0.6;
    c.fillStyle = '#fde047'; c.beginPath(); c.arc(cx + r * 0.9, cy - r * 1.15, cs * 0.08 * fl, 0, 7); c.fill();
    c.fillStyle = '#f97316'; c.beginPath(); c.arc(cx + r * 0.9, cy - r * 1.15, cs * 0.14 * fl, 0, 7); c.globalAlpha = 0.5; c.fill(); c.globalAlpha = 1;
  }

  function drawFlame(c, f, t) {
    var k = Math.max(0, f.t / FLAME), a = Math.min(1, k * 2.2);
    var cx = ox + (f.x + 0.5) * cs, cy = oy + (f.y + 0.5) * cs;
    var w = cs * (0.62 + 0.18 * Math.sin(t * 30 + f.x + f.y)) * (0.7 + 0.3 * k);
    var arms = [[0, -1, 1], [1, 0, 2], [0, 1, 4], [-1, 0, 8]];
    c.save(); c.globalAlpha = a;
    function shape(width, col) {
      c.fillStyle = col;
      rr(c, cx - width / 2, cy - width / 2, width, width, width * 0.4); c.fill();
      arms.forEach(function (ar) {
        if (!(f.mask & ar[2])) return;
        var len = cs / 2 + width * 0.1;
        var x0 = ar[0] === 0 ? cx - width / 2 : (ar[0] > 0 ? cx : cx - len);
        var y0 = ar[1] === 0 ? cy - width / 2 : (ar[1] > 0 ? cy : cy - len);
        c.fillRect(x0, y0, ar[0] === 0 ? width : len, ar[1] === 0 ? width : len);
      });
    }
    c.shadowColor = '#f97316'; c.shadowBlur = cs * 0.5;
    shape(w * 1.25, '#f97316');
    c.shadowBlur = 0;
    shape(w, '#fb923c');
    shape(w * 0.62, '#fde047');
    shape(w * 0.3, '#fffbeb');
    c.restore();
  }

  function drawItemIcon(c, kind, x, y, r) {
    c.save(); c.translate(x, y);
    var col = { B: '#475569', F: '#f97316', S: '#eab308', H: '#06b6d4' }[kind];
    c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(0, r * 0.95, r * 0.8, r * 0.28, 0, 0, 7); c.fill();
    var gr = c.createLinearGradient(0, -r, 0, r);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#e2e8f0');
    c.fillStyle = gr; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill();
    c.lineWidth = r * 0.18; c.strokeStyle = col; c.stroke();
    c.fillStyle = col;
    if (kind === 'B') {
      c.beginPath(); c.arc(0, r * 0.1, r * 0.42, 0, 7); c.fill();
      c.strokeStyle = col; c.lineWidth = r * 0.12; c.beginPath(); c.moveTo(r * 0.2, -r * 0.25); c.lineTo(r * 0.4, -r * 0.5); c.stroke();
    } else if (kind === 'F') {
      c.beginPath(); c.moveTo(0, -r * 0.6); c.bezierCurveTo(r * 0.2, -r * 0.2, r * 0.55, -r * 0.1, r * 0.4, r * 0.25);
      c.bezierCurveTo(r * 0.3, r * 0.6, -r * 0.3, r * 0.6, -r * 0.4, r * 0.25); c.bezierCurveTo(-r * 0.5, 0, -r * 0.2, -r * 0.1, 0, -r * 0.6); c.fill();
    } else if (kind === 'S') {
      c.beginPath(); c.moveTo(r * 0.15, -r * 0.62); c.lineTo(-r * 0.4, r * 0.1); c.lineTo(-r * 0.02, r * 0.1);
      c.lineTo(-r * 0.15, r * 0.62); c.lineTo(r * 0.4, -r * 0.12); c.lineTo(r * 0.02, -r * 0.12); c.closePath(); c.fill();
    } else {
      c.beginPath(); c.moveTo(0, -r * 0.6); c.lineTo(r * 0.5, -r * 0.4); c.lineTo(r * 0.45, r * 0.1);
      c.quadraticCurveTo(r * 0.3, r * 0.45, 0, r * 0.62); c.quadraticCurveTo(-r * 0.3, r * 0.45, -r * 0.45, r * 0.1);
      c.lineTo(-r * 0.5, -r * 0.4); c.closePath(); c.fill();
    }
    c.restore();
  }

  function drawDoor(c, d, t) {
    var x = ox + d.x * cs, y = oy + d.y * cs;
    c.fillStyle = d.open ? '#0f172a' : '#334155';
    rr(c, x + cs * 0.08, y + cs * 0.08, cs * 0.84, cs * 0.84, cs * 0.2); c.fill();
    if (d.open) {
      var g = 0.5 + 0.5 * Math.sin(t * 4);
      c.strokeStyle = 'rgba(34,211,238,' + (0.5 + g * 0.5) + ')'; c.lineWidth = cs * 0.09;
      c.beginPath(); c.arc(x + cs / 2, y + cs / 2, cs * (0.2 + g * 0.05), 0, 7); c.stroke();
      c.beginPath(); c.arc(x + cs / 2, y + cs / 2, cs * 0.08, 0, 7); c.fillStyle = '#a5f3fc'; c.fill();
    } else {
      c.strokeStyle = '#94a3b8'; c.lineWidth = cs * 0.07; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x + cs * 0.3, y + cs * 0.3); c.lineTo(x + cs * 0.7, y + cs * 0.7);
      c.moveTo(x + cs * 0.7, y + cs * 0.3); c.lineTo(x + cs * 0.3, y + cs * 0.7); c.stroke();
    }
  }

  function drawPlayer(c, p, t, s) {
    var hero = HEROES[p.color % 4];
    var cx = ox + p.x * cs, base = oy + p.y * cs + cs * 0.38;
    var walk = p.moving ? Math.sin(p.anim * 16) : 0;
    var bob = p.moving ? Math.abs(walk) * cs * 0.05 : Math.sin(t * 3 + p.id) * cs * 0.012;
    var sc = 1;
    if (!p.alive) {
      var k = Math.min(1, p.dieT / 0.8);
      if (k >= 1) return;
      sc = 1 - k; c.globalAlpha = 1 - k * 0.6;
    } else if (p.inv > 0 && Math.floor(t * 14) % 2 === 0) c.globalAlpha = 0.45;
    c.save(); c.translate(cx, base); c.scale(sc, sc);
    if (!p.alive) c.rotate(p.dieT * 9);
    var u = cs;
    c.fillStyle = 'rgba(0,0,0,.28)'; c.beginPath(); c.ellipse(0, u * 0.02, u * 0.3, u * 0.1, 0, 0, 7); c.fill();
    // feet
    c.fillStyle = hero.dark;
    rr(c, -u * 0.2, -u * 0.1 - Math.max(0, walk) * u * 0.06, u * 0.18, u * 0.12, u * 0.05); c.fill();
    rr(c, u * 0.02, -u * 0.1 - Math.max(0, -walk) * u * 0.06, u * 0.18, u * 0.12, u * 0.05); c.fill();
    // body
    c.translate(0, -bob);
    var gb = c.createLinearGradient(0, -u * 0.4, 0, 0);
    gb.addColorStop(0, hero.main); gb.addColorStop(1, hero.dark);
    c.fillStyle = gb; rr(c, -u * 0.2, -u * 0.42, u * 0.4, u * 0.34, u * 0.12); c.fill();
    // arms
    c.fillStyle = hero.dark;
    c.beginPath(); c.arc(-u * 0.23, -u * 0.3 + walk * u * 0.03, u * 0.07, 0, 7); c.fill();
    c.beginPath(); c.arc(u * 0.23, -u * 0.3 - walk * u * 0.03, u * 0.07, 0, 7); c.fill();
    // head (helmet)
    var hy = -u * 0.62;
    c.fillStyle = hero.main; c.beginPath(); c.arc(0, hy, u * 0.31, 0, 7); c.fill();
    c.fillStyle = 'rgba(255,255,255,.3)'; c.beginPath(); c.ellipse(-u * 0.12, hy - u * 0.2, u * 0.12, u * 0.06, -0.5, 0, 7); c.fill();
    // face
    var fxo = p.dir === 1 ? u * 0.05 : p.dir === 3 ? -u * 0.05 : 0, fyo = p.dir === 2 ? u * 0.03 : p.dir === 0 ? -u * 0.04 : 0;
    c.fillStyle = '#ffe4c7'; c.beginPath(); c.ellipse(fxo, hy + u * 0.03 + fyo, u * 0.21, u * 0.19, 0, 0, 7); c.fill();
    if (p.dir !== 0) {
      c.fillStyle = '#1e293b';
      var ex = p.dir === 1 ? u * 0.05 : p.dir === 3 ? -u * 0.05 : 0, sp = u * 0.09;
      c.beginPath(); c.arc(fxo + ex - sp, hy + u * 0.02 + fyo, u * 0.035, 0, 7); c.arc(fxo + ex + sp, hy + u * 0.02 + fyo, u * 0.035, 0, 7); c.fill();
      if (!p.alive) { c.strokeStyle = '#1e293b'; c.lineWidth = u * 0.025; c.beginPath(); c.moveTo(fxo - u * 0.06, hy + u * 0.1); c.lineTo(fxo + u * 0.06, hy + u * 0.1); c.stroke(); }
    }
    // antenna
    c.strokeStyle = hero.dark; c.lineWidth = Math.max(2, u * 0.04); c.lineCap = 'round';
    c.beginPath(); c.moveTo(0, hy - u * 0.3); c.lineTo(0, hy - u * 0.42); c.stroke();
    c.fillStyle = '#f43f5e'; c.beginPath(); c.arc(0, hy - u * 0.45, u * 0.06, 0, 7); c.fill();
    if (p.shield) {
      c.strokeStyle = 'rgba(34,211,238,' + (0.55 + 0.25 * Math.sin(t * 6)) + ')'; c.lineWidth = u * 0.06;
      c.beginPath(); c.arc(0, -u * 0.38, u * 0.5, 0, 7); c.stroke();
      c.fillStyle = 'rgba(34,211,238,.12)'; c.fill();
    }
    c.restore(); c.globalAlpha = 1;
    if (s.mode === 'duo' && p.kind === 'human' && p.alive) {
      c.font = '800 ' + Math.round(cs * 0.26) + 'px ui-rounded, system-ui, sans-serif';
      c.textAlign = 'center'; c.fillStyle = '#fff'; c.strokeStyle = 'rgba(0,0,0,.6)'; c.lineWidth = 3;
      c.strokeText('P' + (p.slot + 1), cx, base - u * 1.28); c.fillText('P' + (p.slot + 1), cx, base - u * 1.28);
    }
  }

  function drawEnemy(c, e, t) {
    var u = cs, cx = ox + e.x * cs, cy = oy + e.y * cs + cs * 0.12;
    var sq = 1 + Math.sin(e.anim * 8) * 0.06;
    if (!e.alive) { var k = 1 - Math.max(0, e.deadT) / 0.5; c.globalAlpha = 1 - k; sq = 1 - k * 0.8; }
    c.save(); c.translate(cx, cy);
    c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(0, u * 0.28, u * 0.3, u * 0.09, 0, 0, 7); c.fill();
    c.scale(1 / sq, sq);
    var col = { blob: ['#4ade80', '#16a34a'], speedy: ['#fbbf24', '#d97706'], chaser: ['#f87171', '#b91c1c'], ghost: ['#c4b5fd', '#7c3aed'] }[e.type];
    var gr = c.createLinearGradient(0, -u * 0.4, 0, u * 0.3);
    gr.addColorStop(0, col[0]); gr.addColorStop(1, col[1]);
    c.fillStyle = gr;
    if (e.type === 'ghost') {
      c.globalAlpha *= 0.85;
      c.beginPath(); c.arc(0, -u * 0.05, u * 0.33, Math.PI, 0);
      c.lineTo(u * 0.33, u * 0.3);
      for (var i = 0; i < 3; i++) c.quadraticCurveTo(u * (0.22 - i * 0.22), u * (0.15 + Math.sin(t * 6 + i) * 0.05), u * (0.11 - i * 0.22), u * 0.3);
      c.lineTo(-u * 0.33, u * 0.3); c.closePath(); c.fill();
    } else if (e.type === 'speedy') {
      c.beginPath();
      for (var j = 0; j < 12; j++) {
        var ang = (j / 12) * Math.PI * 2, rad = j % 2 ? u * 0.24 : u * 0.38;
        c.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad * 0.9);
      }
      c.closePath(); c.fill();
    } else {
      c.beginPath(); c.moveTo(-u * 0.34, u * 0.28); c.quadraticCurveTo(-u * 0.4, -u * 0.4, 0, -u * 0.38);
      c.quadraticCurveTo(u * 0.4, -u * 0.4, u * 0.34, u * 0.28); c.closePath(); c.fill();
      if (e.type === 'chaser') {
        c.fillStyle = '#7f1d1d';
        c.beginPath(); c.moveTo(-u * 0.25, -u * 0.25); c.lineTo(-u * 0.32, -u * 0.5); c.lineTo(-u * 0.1, -u * 0.34); c.fill();
        c.beginPath(); c.moveTo(u * 0.25, -u * 0.25); c.lineTo(u * 0.32, -u * 0.5); c.lineTo(u * 0.1, -u * 0.34); c.fill();
      }
    }
    var look = e.dx * u * 0.04;
    c.fillStyle = '#fff';
    c.beginPath(); c.ellipse(-u * 0.12, -u * 0.08, u * 0.09, u * 0.11, 0, 0, 7); c.ellipse(u * 0.12, -u * 0.08, u * 0.09, u * 0.11, 0, 0, 7); c.fill();
    c.fillStyle = '#111827';
    c.beginPath(); c.arc(-u * 0.12 + look, -u * 0.06 + e.dy * u * 0.03, u * 0.045, 0, 7); c.arc(u * 0.12 + look, -u * 0.06 + e.dy * u * 0.03, u * 0.045, 0, 7); c.fill();
    if (e.type === 'chaser' || e.type === 'speedy') {
      c.strokeStyle = '#111827'; c.lineWidth = u * 0.03; c.lineCap = 'round';
      c.beginPath(); c.moveTo(-u * 0.22, -u * 0.22); c.lineTo(-u * 0.05, -u * 0.15); c.moveTo(u * 0.22, -u * 0.22); c.lineTo(u * 0.05, -u * 0.15); c.stroke();
    }
    c.restore(); c.globalAlpha = 1;
  }

  /* ---------- effects ---------- */
  function addFx(type, x, y, extra) {
    var o = { type: type, x: x, y: y, t: 0 };
    for (var k in extra) o[k] = extra[k];
    fx.push(o);
  }
  function onEvents(events, s) {
    events.forEach(function (e) {
      if (e.type === 'block') {
        for (var i = 0; i < 6; i++) addFx('debris', e.x + 0.5, e.y + 0.5, { vx: (Math.random() - 0.5) * 4, vy: -Math.random() * 3 - 1, life: 0.5 });
      } else if (e.type === 'explode') shake = Math.min(1, shake + 0.5);
      else if (e.type === 'enemy') addFx('text', e.x, e.y - 0.3, { text: '+' + e.pts, life: 0.9 });
      else if (e.type === 'item' && e.human && s.mode === 'adventure') addFx('text', e.x, e.y - 0.4, { text: '+50', life: 0.8 });
    });
  }
  function drawFx(c, dt) {
    for (var i = fx.length - 1; i >= 0; i--) {
      var f = fx[i]; f.t += dt;
      if (f.t >= f.life) { fx.splice(i, 1); continue; }
      var k = f.t / f.life;
      if (f.type === 'debris') {
        var x = f.x + f.vx * f.t, y = f.y + f.vy * f.t + 7 * f.t * f.t;
        c.globalAlpha = 1 - k; c.fillStyle = pal.soft2;
        c.fillRect(ox + x * cs - cs * 0.06, oy + y * cs - cs * 0.06, cs * 0.12, cs * 0.12); c.globalAlpha = 1;
      } else if (f.type === 'text') {
        c.globalAlpha = 1 - k * k;
        c.font = '900 ' + Math.round(cs * 0.4) + 'px ui-rounded, system-ui, sans-serif';
        c.textAlign = 'center'; c.lineWidth = 4; c.strokeStyle = 'rgba(0,0,0,.6)'; c.fillStyle = '#fde047';
        var tx = ox + f.x * cs, ty = oy + (f.y - k * 0.8) * cs;
        c.strokeText(f.text, tx, ty); c.fillText(f.text, tx, ty); c.globalAlpha = 1;
      }
    }
  }

  function banner(c, text, sub, color) {
    var w = Math.min(cw * 0.92, cs * 10), h = cs * 2.1, x = cw / 2 - w / 2, y = ch / 2 - h / 2;
    c.fillStyle = 'rgba(0,0,0,.55)'; rr(c, x, y, w, h, cs * 0.5); c.fill();
    c.strokeStyle = color; c.lineWidth = Math.max(3, cs * 0.1); rr(c, x, y, w, h, cs * 0.5); c.stroke();
    c.textAlign = 'center'; c.fillStyle = '#fff';
    c.font = '900 ' + Math.round(cs * (text.length > 14 ? 0.8 : 1.0)) + 'px ui-rounded, system-ui, sans-serif';
    c.fillText(text, cw / 2, y + h * (sub ? 0.52 : 0.64));
    if (sub) {
      c.font = '700 ' + Math.round(cs * 0.4) + 'px ui-rounded, system-ui, sans-serif';
      c.fillStyle = 'rgba(255,255,255,.8)'; c.fillText(sub, cw / 2, y + h * 0.82);
    }
  }

  function overlayText(s, c) {
    if (s.phase === 'intro') {
      var title = s.mode === 'adventure' ? 'Level ' + s.level : (s.rounds === 1 ? 'Battle' : 'Round ' + s.round);
      var n = Math.ceil(s.phaseT / 0.6);
      banner(c, s.phaseT > 0.5 ? title : 'GET READY!', s.phaseT > 0.5 ? (s.mode === 'adventure' ? 'Defeat all monsters, then find the exit' : 'Last kid standing wins') : '', '#38bdf8');
      if (n < 0) return;
    } else if (s.phase === 'end' && s.outcome) {
      var o = s.outcome;
      if (o.type === 'clear') banner(c, 'LEVEL CLEAR!', '+' + o.bonus + ' bonus', '#4ade80');
      else if (o.type === 'gameover') banner(c, 'GAME OVER', '', '#f87171');
      else if (o.winner < 0) banner(c, 'DRAW!', 'Nobody wins this round', '#fbbf24');
      else banner(c, (s.mode === 'duo' && o.winner < 2 ? 'Player ' + (o.winner + 1) : (o.winner === 0 ? 'You' : 'CPU ' + o.winner)) + (o.winner === 0 && s.mode !== 'duo' ? ' win!' : ' wins!'), 'Round ' + s.round, HEROES[colorOfSlot(s, o.winner)].main);
    } else if (s.phase === 'play' && s.sudden && s.sudden.i < 14 * 1) {
      c.textAlign = 'center'; c.fillStyle = 'rgba(248,113,113,' + (0.7 + 0.3 * Math.sin(s.t * 8)) + ')';
      c.font = '900 ' + Math.round(cs * 0.55) + 'px ui-rounded, system-ui, sans-serif';
      c.strokeStyle = 'rgba(0,0,0,.6)'; c.lineWidth = 4;
      c.strokeText('SUDDEN DEATH', cw / 2, oy + cs * 0.75); c.fillText('SUDDEN DEATH', cw / 2, oy + cs * 0.75);
    }
  }
  function colorOfSlot(s, slot) {
    for (var i = 0; i < s.players.length; i++) if (s.players[i].slot === slot) return s.players[i].color % 4;
    return 0;
  }

  /* ---------- main draw ---------- */
  function draw(s) {
    if (!ctx || !s) return;
    var dt = Math.min(0.1, Math.max(0, s.t - lastT)); lastT = s.t;
    if (!pal) readPalette();
    var key = cs + '|' + dpr + '|' + hardKey(s);
    if (!bg || key !== bgKey) { buildBg(s); bgKey = key; }
    var t = s.t;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    ctx.save();
    if (shake > 0.02) { ctx.translate((Math.random() - 0.5) * cs * 0.2 * shake, (Math.random() - 0.5) * cs * 0.2 * shake); shake *= 0.86; }
    ctx.drawImage(bg, ox, oy, cs * W, cs * H);

    var x, y;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) if (s.grid[y * W + x] === 2) drawSoft(ctx, ox + x * cs, oy + y * cs);
    if (s.door && s.door.vis) drawDoor(ctx, s.door, t);
    s.items.forEach(function (it) {
      drawItemIcon(ctx, it.kind, ox + (it.x + 0.5) * cs, oy + (it.y + 0.5) * cs + Math.sin(t * 4 + it.x) * cs * 0.04, cs * 0.34);
    });
    s.bombs.forEach(function (b) { drawBomb(ctx, b, t); });
    var ents = [];
    s.players.forEach(function (p) { ents.push({ y: p.y, f: function () { drawPlayer(ctx, p, t, s); } }); });
    s.enemies.forEach(function (e) { ents.push({ y: e.y, f: function () { drawEnemy(ctx, e, t); } }); });
    ents.sort(function (a, b) { return a.y - b.y; }).forEach(function (e) { e.f(); });
    s.flames.forEach(function (f) { drawFlame(ctx, f, t); });
    drawFx(ctx, dt);
    ctx.restore();
    overlayText(s, ctx);
  }

  BK.Render = {
    HEROES: HEROES,
    init: function (el) { canvas = el; ctx = canvas.getContext('2d'); readPalette(); },
    resize: resize,
    refreshTheme: readPalette,
    draw: draw,
    onEvents: onEvents,
    reset: function () { fx = []; shake = 0; lastT = 0; bg = null; },
    drawHero: function (c, color, size) {
      var h = HEROES[color % 4];
      c.clearRect(0, 0, size, size);
      c.fillStyle = h.main; c.beginPath(); c.arc(size / 2, size * 0.5, size * 0.42, 0, 7); c.fill();
      c.fillStyle = '#ffe4c7'; c.beginPath(); c.ellipse(size / 2, size * 0.55, size * 0.28, size * 0.25, 0, 0, 7); c.fill();
      c.fillStyle = '#1e293b'; c.beginPath(); c.arc(size * 0.4, size * 0.53, size * 0.04, 0, 7); c.arc(size * 0.6, size * 0.53, size * 0.04, 0, 7); c.fill();
    }
  };
})();
