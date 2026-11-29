import { locale, t } from './i18n.mjs';

const messages = {
  offline: 'Sin conexión a internet',
  online: 'Vuelves a tener conexión a internet',
};
const visibleSeconds = 3.2;

export function initBusinessIsland(island, announcement) {
  const pill = island.querySelector('.business-island-pill');
  const content = island.querySelector('.business-island-content');
  const label = island.querySelector('[data-island-label]');
  const icons = island.querySelectorAll('[data-island-icon]');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let previousConnection, account, active, timeline, timer;
  let queue = [];

  function finish() {
    island.hidden = true;
    pill.removeAttribute('style');
    content.removeAttribute('style');
    announcement.textContent = '';
    active = timeline = timer = undefined;
    showNext();
  }

  function showNext() {
    if (active || !queue.length) return;
    active = queue.shift();
    label.textContent = announcement.textContent = active.message;
    for (const icon of icons) icon.hidden = icon.dataset.islandIcon !== active.icon;
    island.hidden = false;

    const gsap = window.gsap;
    if (!gsap || reducedMotion.matches) {
      timer = setTimeout(finish, visibleSeconds * 1000);
      return;
    }

    const inset = Math.max(0, (pill.offsetWidth - pill.offsetHeight) / 2);
    const collapsed = `inset(0px ${inset}px round 999px)`;
    const expanded = 'inset(0px 0px round 999px)';
    timeline = gsap.timeline({ onComplete: finish });
    timeline
      .fromTo(pill, { clipPath: collapsed, opacity: 0, y: -10, scale: .82 },
        { clipPath: expanded, opacity: 1, y: 0, scale: 1, duration: .48, ease: 'power3.out' })
      .fromTo(content, { opacity: 0 }, { opacity: 1, duration: .24, ease: 'power2.out' }, .16)
      .to(content, { opacity: 0, duration: .16, ease: 'power2.in' }, '>+' + visibleSeconds)
      .to(pill, { clipPath: collapsed, opacity: 0, y: -10, scale: .82, duration: .34, ease: 'power3.in' }, '<+.07');
  }

  function notify(icon, message) {
    queue.push({ icon, message });
    showNext();
  }

  document.addEventListener('iros:network', ({ detail: { state } }) => {
    if (!Object.hasOwn(messages, state) || state === previousConnection) return;
    if (state === 'offline' || previousConnection === 'offline') notify(state, t(messages[state]));
    previousConnection = state;
  });
  document.addEventListener('iros:sale-confirmed', ({ detail: { total } }) => {
    const money = new Intl.NumberFormat(locale, {
      style: 'currency', currency: 'MXN', currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: total % 100 ? 2 : 0,
    });
    notify('payment-received', Number.isSafeInteger(total) ? t('¡Recibiste {0}!', money.format(total / 100)) : t('¡Pago recibido!'));
  });
  document.addEventListener('iros:payment-issue', ({ detail: { message } }) => notify('payment-warning', message));
  document.addEventListener('iros:auth', ({ detail: { uid } }) => {
    if (uid === account) return;
    account = uid;
    queue = queue.filter(notice => Object.hasOwn(messages, notice.icon));
    if (active && !Object.hasOwn(messages, active.icon)) {
      timeline?.kill();
      clearTimeout(timer);
      finish();
    }
  });
}
