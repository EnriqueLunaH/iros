import Drawer from '../vendor/osbi-components/modules/Drawer/Drawer.js';
import { BREAKPOINTS } from '../vendor/osbi-components/constants/breakpoints.js';

const workspace = document.querySelector('#personal-dashboard');
const trigger = workspace.querySelector('#personal-open');
const panel = workspace.querySelector('#personal-panel');
const backdrop = panel.closest('[data-drawer-backdrop]');
const main = workspace.querySelector('#personal-main');
const desktop = window.matchMedia(`(min-width: ${BREAKPOINTS.xl})`);
const [navigation] = new Drawer('#personal-open', { unlockCondition: BREAKPOINTS.xl }).init();
let open = false;

function syncNavigation() {
  if (workspace.hidden) navigation.close();
  const wasOpen = open;
  open = !workspace.hidden && !desktop.matches && trigger.getAttribute('aria-expanded') === 'true';
  main.inert = open;
  backdrop.inert = !desktop.matches && !open;

  if (open) {
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', backdrop.getAttribute('aria-label'));
    if (!wasOpen) panel.querySelector('a[href]').focus({ preventScroll: true });
  } else {
    panel.removeAttribute('role');
    panel.removeAttribute('aria-modal');
    panel.removeAttribute('aria-label');
    if (wasOpen && !desktop.matches && !workspace.hidden) trigger.focus({ preventScroll: true });
  }
}

const observer = new MutationObserver(syncNavigation);
observer.observe(trigger, { attributes: true, attributeFilter: ['aria-expanded'] });
observer.observe(workspace, { attributes: true, attributeFilter: ['hidden'] });
desktop.addEventListener('change', syncNavigation);
syncNavigation();

panel.addEventListener('click', event => {
  if (event.target.closest('a[href]')) navigation.close();
});
document.addEventListener('iros:route', () => navigation.close());
window.addEventListener('pagehide', () => navigation.reset());

panel.addEventListener('keydown', event => {
  if (event.key !== 'Tab' || !open) return;
  const controls = [...panel.querySelectorAll('a[href], button:not(:disabled)')]
    .filter(control => control.getClientRects().length);
  if (!controls.length) return;
  const first = controls[0];
  const last = controls.at(-1);
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});

const help = document.querySelector('#personal-help');
const helpTrigger = document.querySelector('#personal-help-open');
const helpDocked = window.matchMedia('(min-width: 64rem)');

function closeHelp() {
  if (help.matches(':modal')) help.close();
}

function syncHelp() {
  closeHelp();
  help.open = helpDocked.matches;
  helpTrigger.setAttribute('aria-expanded', 'false');
}

helpTrigger.addEventListener('click', () => {
  help.showModal();
  helpTrigger.setAttribute('aria-expanded', 'true');
});
help.addEventListener('close', () => {
  helpTrigger.setAttribute('aria-expanded', 'false');
});
help.addEventListener('click', event => {
  if (event.target.closest('a[href]')) closeHelp();
});
new MutationObserver(() => { if (workspace.hidden) closeHelp(); })
  .observe(workspace, { attributes: true, attributeFilter: ['hidden'] });
helpDocked.addEventListener('change', syncHelp);
document.addEventListener('iros:route', closeHelp);
syncHelp();
