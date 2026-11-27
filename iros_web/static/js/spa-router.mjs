const root = document.querySelector('[data-spa]');
const routes = new Map(Array.from(root.querySelectorAll('[data-route-path]'), panel => [panel.dataset.routePath, panel]));
const links = root.querySelectorAll('[data-spa-link]');
const scrollContainer = root.querySelector('[data-spa-scroll]');
let active = routes.get(location.pathname) || root.querySelector('[data-route-path]:not([hidden])');
routes.set(location.pathname, active);
let currentURL = location.href;
let frame;

function show(url) {
  const panel = routes.get(url.pathname);
  if (!panel || (url.href === currentURL && !url.hash)) return;
  currentURL = url.href;
  const previous = active;
  const changed = panel !== previous;
  if (changed) {
    previous.hidden = true;
    panel.hidden = false;
    active = panel;
    root.dataset.activeSection = panel.dataset.routeSection;
    document.title = panel.dataset.routeTitle;
    for (const link of links) {
      const selected = link.getAttribute('href') === panel.dataset.routePath;
      link.classList.toggle('tone-lime', selected);
      link.classList.toggle('border-subtle', selected);
      link.classList.toggle('border-transparent', !selected);
      if (selected) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    document.dispatchEvent(new CustomEvent('iros:route', {
      detail: { section: panel.dataset.routeSection, previous: previous.dataset.routeSection },
    }));
  }

  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    let target;
    if (url.hash) {
      try { target = document.getElementById(decodeURIComponent(url.hash.slice(1))); }
      catch { /* Malformed fragments have no target. */ }
    }
    if (target && !target.closest('[hidden]')) {
      if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
      target.scrollIntoView();
    } else if (changed) {
      if (scrollContainer) scrollContainer.scrollTop = 0;
      else window.scrollTo(0, 0);
      for (const candidate of [panel.querySelector('h1'), root.querySelector('[data-spa-signin-title]')]) {
        if (candidate && !candidate.closest('[hidden]')) {
          candidate.focus({ preventScroll: true });
          break;
        }
      }
    }
  });
}

root.addEventListener('click', event => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target.closest('a[href]');
  if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self') || link.getAttribute('href').startsWith('#')) return;
  const url = new URL(link.href, location.href);
  if (url.origin !== location.origin || !routes.has(url.pathname) || (url.search && url.search !== location.search)) return;
  event.preventDefault();
  if (url.href !== location.href) history.pushState(null, '', url);
  show(url);
});

root.addEventListener('submit', event => {
  const field = event.target.querySelector('[data-spa-return]');
  if (field) field.value = location.pathname + location.search + location.hash;
});

window.addEventListener('popstate', () => show(new URL(location.href)));
