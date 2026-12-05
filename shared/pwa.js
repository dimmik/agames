// Установка (PWA) и сервис-воркеры: и весь набор, и каждая игра ставятся отдельно.
export function registerSW(url, scope) {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  navigator.serviceWorker.register(url, scope ? { scope } : undefined).catch(() => {});
}

export const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** Кнопка «Установить» для манифеста текущей страницы. */
export function setupInstall(btn, name) {
  if (!btn || isStandalone()) return;
  let deferred = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; btn.hidden = false; });
  addEventListener('appinstalled', () => { deferred = null; btn.hidden = true; });
  if (isIOS()) btn.hidden = false;
  btn.addEventListener('click', async () => {
    if (deferred) {
      deferred.prompt();
      const r = await deferred.userChoice.catch(() => null);
      deferred = null;
      if (r && r.outcome === 'accepted') btn.hidden = true;
    } else {
      showHint(isIOS()
        ? `Чтобы установить «${name}», нажмите «Поделиться» внизу Safari и выберите <b>«На экран „Домой“»</b>.`
        : `Чтобы установить «${name}», откройте меню браузера и выберите <b>«Установить приложение»</b>.`);
    }
  });
}

export function showHint(html) {
  let d = document.querySelector('dialog.hint');
  if (!d) {
    d = document.createElement('dialog');
    d.className = 'hint panel';
    d.innerHTML = '<p></p><form method="dialog"><button class="btn gold">Понятно</button></form>';
    d.addEventListener('click', e => { if (e.target === d) d.close(); });
    document.body.append(d);
  }
  d.querySelector('p').innerHTML = html;
  d.showModal();
}
