import { emphasize, reveal, revealOnScroll } from './motion.mjs';

const workspace = document.querySelector('#business-content');
const routeTitle = document.querySelector('#business-page-title');
let stopReveals;
function animateSection() {
  stopReveals?.();
  if (!routeTitle.closest('[hidden]')) reveal(routeTitle, { y: 7, scale: .96, duration: .3 });
  const panel = workspace.querySelector('[data-route-path]:not([hidden])');
  stopReveals = revealOnScroll([
    { trigger: panel.querySelector('#inventory-summary'), targets: panel.querySelectorAll('.inventory-stat'), stagger: .055 },
    ...Array.from(panel.querySelectorAll('[data-workspace-heading]'), heading => ({ trigger: heading, targets: [heading] })),
  ], { scroller: workspace, layout: workspace.querySelector('.seller-content') });
}
animateSection();
document.addEventListener('iros:route', animateSection);

// Existing controllers own visibility, focus and order state. Animate only the displayed result.
const orderViews = Array.from(workspace.querySelectorAll('[data-order-view]'));
let activeOrderView = orderViews.findIndex(view => !view.hidden);
const orderObserver = new MutationObserver(() => {
  const nextView = orderViews.findIndex(view => !view.hidden);
  if (nextView < 0 || nextView === activeOrderView) return;
  const x = nextView > activeOrderView ? 12 : -12;
  activeOrderView = nextView;
  if (orderViews[nextView].closest('[data-route-path]').hidden) return;
  reveal(orderViews[nextView], { x, y: 0 });
  emphasize(workspace.querySelector('[data-charge-step][aria-current="step"]'));
});
orderViews.forEach(view => orderObserver.observe(view, { attributes: true, attributeFilter: ['hidden'] }));

for (const [selector, attribute] of [['#nano-result', 'hidden'], ['#product-edit-dialog', 'open']]) {
  const element = workspace.querySelector(selector);
  if (!element) continue;
  const isVisible = () => attribute === 'open' ? element.open : !element.hidden;
  let visible = isVisible();
  new MutationObserver(() => {
    const next = isVisible();
    if (next && !visible) reveal(element, { y: 12, scale: .98 });
    visible = next;
  }).observe(element, { attributes: true, attributeFilter: [attribute] });
}

const feedback = document.querySelector('#command-feedback');
new MutationObserver(() => {
  if (feedback.textContent && !feedback.closest('[inert]')) reveal(feedback, { y: 5, duration: .2 });
}).observe(feedback, { childList: true });

for (const value of workspace.querySelectorAll('.metric-value, #charge-cart [data-charge-total]')) {
  let previous = value.textContent;
  new MutationObserver(() => {
    if (value.textContent === previous) return;
    previous = value.textContent;
    if (!value.closest('[hidden]')) emphasize(value);
  }).observe(value, { childList: true });
}
