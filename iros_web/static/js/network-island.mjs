import { t } from './i18n.mjs';

const messages = {
  offline: 'Sin conexión a internet',
  online: 'Vuelves a tener conexión a internet',
};
const visibleSeconds = 3.2;

export function createNetworkIsland(island, announcement) {
  const pill = island.querySelector('.network-island-pill');
  const content = island.querySelector('.network-island-content');
  const label = island.querySelector('[data-island-label]');
  const icons = island.querySelectorAll('[data-island-icon]');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let previous, timeline, timer;

  function hide() {
    island.hidden = true;
    pill.removeAttribute('style');
    content.removeAttribute('style');
  }

  return state => {
    if (!Object.hasOwn(messages, state) || state === previous) return;
    const notify = state === 'offline' || previous === 'offline';
    previous = state;
    if (!notify) return;

    timeline?.kill();
    clearTimeout(timer);
    hide();
    label.textContent = announcement.textContent = t(messages[state]);
    for (const icon of icons) icon.hidden = icon.dataset.islandIcon !== state;
    island.hidden = false;

    const gsap = window.gsap;
    if (!gsap || reducedMotion.matches) {
      timer = setTimeout(hide, visibleSeconds * 1000);
      return;
    }

    const inset = Math.max(0, (pill.offsetWidth - pill.offsetHeight) / 2);
    const collapsed = `inset(0px ${inset}px round 999px)`;
    const expanded = 'inset(0px 0px round 999px)';
    timeline = gsap.timeline({ onComplete: hide });
    timeline
      .fromTo(pill, { clipPath: collapsed, opacity: 0, y: -10, scale: .82 },
        { clipPath: expanded, opacity: 1, y: 0, scale: 1, duration: .48, ease: 'power3.out' })
      .fromTo(content, { opacity: 0 }, { opacity: 1, duration: .24, ease: 'power2.out' }, .16)
      .to(content, { opacity: 0, duration: .16, ease: 'power2.in' }, '>+' + visibleSeconds)
      .to(pill, { clipPath: collapsed, opacity: 0, y: -10, scale: .82, duration: .34, ease: 'power3.in' }, '<+.07');
  };
}
