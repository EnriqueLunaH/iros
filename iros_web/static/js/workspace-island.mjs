import { locale, t } from './i18n.mjs';

const messages = {
  offline: 'Sin conexión a internet',
  online: 'Vuelves a tener conexión a internet',
};
const visibleSeconds = 3.2;

export function initWorkspaceIslands(groups) {
  const islands = new Map(groups.map(group => [group.dataset.workspaceIsland, {
    visual: group.querySelector('[data-island-visual]'),
    pill: group.querySelector('.workspace-island-pill'),
    content: group.querySelector('.workspace-island-content'),
    label: group.querySelector('[data-island-label]'),
    icons: group.querySelectorAll('[data-island-icon]'),
    announcement: group.querySelector('[data-island-announcement]'),
  }]));
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let previousConnection, account, active, timeline, timer;
  let queue = [];

  function finish() {
    const { visual, pill, content, announcement } = active.island;
    visual.hidden = true;
    pill.removeAttribute('style');
    content.removeAttribute('style');
    announcement.textContent = '';
    active = timeline = timer = undefined;
    showNext();
  }

  function showNext() {
    if (active || !queue.length) return;
    active = queue.shift();
    const { visual, pill, content, label, icons, announcement } = active.island;
    label.textContent = announcement.textContent = active.message;
    for (const icon of icons) icon.hidden = icon.dataset.islandIcon !== active.icon;
    visual.hidden = false;
    if (active.receipt) document.dispatchEvent(new CustomEvent('iros:receipt-visible', { detail: active.receipt }));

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

  function notify(kind, icon, message, receipt) {
    const island = islands.get(kind) ?? islands.get('combined');
    if (!island) return;
    queue.push({ kind, icon, message, island, receipt });
    showNext();
  }

  document.addEventListener('iros:network', ({ detail: { state } }) => {
    if (!Object.hasOwn(messages, state) || state === previousConnection) return;
    if (state === 'offline' || previousConnection === 'offline') notify('connection', state, t(messages[state]));
    previousConnection = state;
  });
  function notifyPayment(total, message, fallback, receipt) {
    const money = new Intl.NumberFormat(locale, {
      style: 'currency', currency: 'MXN', currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: total % 100 ? 2 : 0,
    });
    notify('payment', 'payment-received', Number.isSafeInteger(total) ? t(message, money.format(total / 100)) : t(fallback), receipt);
  }
  document.addEventListener('iros:sale-confirmed', ({ detail }) =>
    notifyPayment(detail.total, '¡Recibiste {0}!', '¡Pago recibido!', detail));
  document.addEventListener('iros:purchase-confirmed', ({ detail: { total } }) =>
    notifyPayment(total, '¡Pagaste {0}!', '¡Pago confirmado!'));
  document.addEventListener('iros:payment-issue', ({ detail: { message } }) => notify('payment', 'payment-warning', message));
  document.addEventListener('iros:catalog-sync', ({ detail: { uid, success } }) => {
    if (!uid || uid !== account) return;
    notify('catalog', success ? 'catalog-synced' : 'catalog-sync-warning', success ?
      t('Catálogo sincronizado. Tus cambios ya están en la nube.') :
      t('Algunos cambios del catálogo no se sincronizaron. Revisa el chat de Roni.'));
  });
  document.addEventListener('iros:auth', ({ detail: { uid } }) => {
    if (uid === account) return;
    account = uid;
    queue = queue.filter(notice => notice.kind === 'connection');
    if (active && active.kind !== 'connection') {
      timeline?.kill();
      clearTimeout(timer);
      finish();
    }
  });
}
