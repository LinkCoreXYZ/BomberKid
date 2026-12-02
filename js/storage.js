/* BomberKid - storage.js
   Settings, statistics and the autosaved game, kept on the device (localStorage).
   Falls back to memory if storage is blocked. */
(function () {
  'use strict';
  var BK = (window.BK = window.BK || {});
  var PREFIX = 'bomberkid.v1.';
  var mem = {};

  function read(key, def) {
    try {
      var raw = localStorage.getItem(PREFIX + key);
      if (raw === null) return Object.prototype.hasOwnProperty.call(mem, key) ? mem[key] : def;
      return JSON.parse(raw);
    } catch (e) {
      return Object.prototype.hasOwnProperty.call(mem, key) ? mem[key] : def;
    }
  }
  function write(key, value) {
    mem[key] = value;
    try { localStorage.setItem(PREFIX + key, JSON.stringify(value, function (k, v) { return k === 'fm' ? undefined : v; })); } catch (e) { /* storage full or blocked */ }
  }
  function remove(key) {
    delete mem[key];
    try { localStorage.removeItem(PREFIX + key); } catch (e) { /* ignore */ }
  }
  function merge(defaults, saved) {
    var out = {};
    for (var k in defaults) out[k] = defaults[k];
    if (saved && typeof saved === 'object') for (var j in saved) if (j in defaults) out[j] = saved[j];
    return out;
  }

  var DEFAULT_SETTINGS = {
    scheme: 'system',   // light | dark | system
    theme: 'arena',     // arena | candy | jungle
    sfx: true,
    music: true,
    sfxVol: 0.8,
    musicVol: 0.5,
    vibration: true,
    controls: 'auto',   // auto | on | off
    touchMode: 'both',  // both | pad | swipe
    lefty: false
  };
  var DEFAULT_SETUP = { mode: 'adventure', diff: 'medium', bots: 2, rounds: 2, hero: 0 };
  var DEFAULT_STATS = {
    games: 0, wins: 0, losses: 0, bestLevel: 0, highScore: 0, enemies: 0, blocks: 0,
    bombs: 0, items: 0, deaths: 0, battleWins: 0, duoGames: 0, seconds: 0
  };

  BK.Storage = {
    getSettings: function () { return merge(DEFAULT_SETTINGS, read('settings', {})); },
    setSettings: function (s) { write('settings', s); },
    getSetup: function () { return merge(DEFAULT_SETUP, read('setup', {})); },
    setSetup: function (s) { write('setup', s); },
    getStats: function () { return merge(DEFAULT_STATS, read('stats', {})); },
    setStats: function (s) { write('stats', s); },
    resetStats: function () { write('stats', merge(DEFAULT_STATS, {})); },
    getGame: function () {
      var g = read('game', null);
      return g && g.state && g.state.v === 1 ? g : null;
    },
    setGame: function (g) { write('game', g); },
    clearGame: function () { remove('game'); },
    hasGame: function () { return !!BK.Storage.getGame(); },
    resetAll: function () {
      ['settings', 'setup', 'stats', 'game'].forEach(remove);
    }
  };
})();
