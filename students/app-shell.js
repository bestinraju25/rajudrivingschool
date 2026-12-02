/* Shared app behaviour for /students/ and /instructors/:
   registers the service worker and shows an "Install app" button when the
   phone allows it (Android/desktop Chrome), or a hint on iPhone. */
(function () {
  'use strict';
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  document.documentElement.classList.toggle('standalone', standalone);

  if ('serviceWorker' in navigator) {
    const sw = document.currentScript?.dataset.sw;
    if (sw) window.addEventListener('load', () => navigator.serviceWorker.register(sw, { scope: './' }).catch(() => {}));
  }
  if (standalone) return;

  let prompt = null;
  const btn = () => document.getElementById('installBtn');
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); prompt = e;
    const b = btn(); if (b) b.hidden = false;
  });
  window.addEventListener('appinstalled', () => { const b = btn(); if (b) b.hidden = true; });
  document.addEventListener('click', async (e) => {
    if (!e.target.closest('#installBtn')) return;
    if (prompt) { prompt.prompt(); await prompt.userChoice; prompt = null; btn().hidden = true; return; }
    alert('To install: tap the Share button, then "Add to Home Screen".');
  });
  // iPhone Safari never fires beforeinstallprompt — show the button with a hint instead.
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !/crios|fxios/i.test(navigator.userAgent);
  if (ios) document.addEventListener('DOMContentLoaded', () => { const b = btn(); if (b) b.hidden = false; });
})();
