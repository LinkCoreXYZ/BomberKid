/* BomberKid - main.js
   Start-up: splash screen, audio unlock, install button and offline support. */
(function () {
  'use strict';
  var BK = window.BK;

  BK.settings = BK.Storage.getSettings();
  BK.Sound.configure(BK.settings);

  var deferredPrompt = null;
  var standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  var isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;

  function setupInstall() {
    var btn = document.getElementById('btn-install');
    if (standalone) return;
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault(); deferredPrompt = e; btn.hidden = false;
    });
    window.addEventListener('appinstalled', function () { btn.hidden = true; deferredPrompt = null; BK.UI.toast('BomberKid installed!'); });
    if (isIOS) btn.hidden = false;
    btn.addEventListener('click', function () {
      if (deferredPrompt) {
        deferredPrompt.prompt();
        deferredPrompt.userChoice.then(function () { deferredPrompt = null; btn.hidden = true; });
      } else if (isIOS) BK.UI.toast('Tap Share, then "Add to Home Screen"');
    });
  }

  function unlockAudio() {
    BK.Sound.unlock();
    BK.Sound.music(BK.Game.isRunning() ? 'game' : 'menu');
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) {
    window.addEventListener(ev, function once() {
      unlockAudio();
      window.removeEventListener(ev, once, true);
    }, true);
  });

  function boot() {
    BK.Game.init();
    BK.UI.init();
    setupInstall();
    setTimeout(function () {
      BK.UI.go('menu');
      BK.Sound.music('menu');
    }, 1700);

    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () { /* offline support is optional */ });
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
