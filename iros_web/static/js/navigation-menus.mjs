import { BREAKPOINTS } from '../vendor/osbi-components/constants/breakpoints.js';
import Dropdown from '../vendor/osbi-dropdown.js';

const desktop = window.matchMedia(`(min-width: ${BREAKPOINTS.lg})`);
const controllers = new Dropdown('[data-nav-dropdown]', { placement: 'bottom-end' }).init();

document.querySelectorAll('[data-nav-dropdown]').forEach((trigger, index) => {
  const controller = controllers[index];
  const panel = document.getElementById(trigger.getAttribute('aria-controls'));
  const anchor = trigger.parentElement;

  anchor.addEventListener('focusout', event => {
    if (!anchor.contains(event.relatedTarget)) controller.close();
  });
  panel.addEventListener('click', event => {
    if (!event.target.closest('.nav-menu-option')) return;
    trigger.focus({ preventScroll: true });
    controller.close();
  });

  if (trigger.dataset.navDropdown === 'responsive') {
    desktop.addEventListener('change', () => controller.close());
  }
  window.addEventListener('pagehide', () => controller.close());
});
