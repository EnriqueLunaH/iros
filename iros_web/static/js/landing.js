(() => {
  'use strict';

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let paused = reducedMotion.matches;
  const motionButton = document.querySelector('.motion-toggle');
  const gsap = window.gsap;
  const scrollTrigger = window.ScrollTrigger;

  function setMotion(value) {
    paused = value;
    document.body.classList.toggle('motion-paused', paused);
    motionButton.setAttribute('aria-pressed', String(paused));
    motionButton.querySelector('span').textContent = paused ? 'Activar movimiento' : 'Pausar movimiento';
    window.dispatchEvent(new CustomEvent('iros:motion', { detail: { paused } }));
    if (paused && gsap) {
      gsap.getTweensOf('.hero-line, .hero-description, .hero-actions, .hero-footnote, .reveal').forEach((tween) => tween.progress(1));
      if (scrollTrigger) scrollTrigger.getAll().forEach((trigger) => trigger.kill());
      gsap.set('.reveal', { clearProps: 'opacity,transform' });
    }
  }

  motionButton.addEventListener('click', () => setMotion(!paused));
  reducedMotion.addEventListener('change', (event) => setMotion(event.matches));
  setMotion(paused);

  if (gsap && scrollTrigger && !paused) {
    gsap.registerPlugin(scrollTrigger);
    gsap.from('.hero-line', { y: 45, opacity: 0, duration: 1.1, stagger: 0.14, ease: 'power3.out', clearProps: 'opacity,transform' });
    gsap.from('.hero-description, .hero-actions, .hero-footnote', { y: 20, opacity: 0, duration: 0.85, delay: 0.3, stagger: 0.12, ease: 'power2.out', clearProps: 'opacity,transform' });
    document.querySelectorAll('.reveal').forEach((element) => {
      gsap.from(element, {
        y: 28, opacity: 0, duration: 0.85, ease: 'power2.out', clearProps: 'opacity,transform',
        scrollTrigger: { trigger: element, start: 'top 93%', once: true },
      });
    });
    document.fonts.ready.then(() => scrollTrigger.refresh());
  }

  const menuButton = document.querySelector('.menu-toggle');
  const mobileMenu = document.querySelector('#mobile-menu');
  function closeMenu() {
    mobileMenu.hidden = true;
    menuButton.setAttribute('aria-expanded', 'false');
    menuButton.setAttribute('aria-label', 'Abrir menú');
  }
  menuButton.addEventListener('click', () => {
    const open = menuButton.getAttribute('aria-expanded') !== 'true';
    menuButton.setAttribute('aria-expanded', String(open));
    menuButton.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú');
    mobileMenu.hidden = !open;
  });
  mobileMenu.querySelectorAll('a').forEach((link) => link.addEventListener('click', closeMenu));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !mobileMenu.hidden) { closeMenu(); menuButton.focus(); }
  });
  document.addEventListener('click', (event) => {
    if (!mobileMenu.hidden && !event.target.closest('.site-header')) closeMenu();
  });
  window.matchMedia('(min-width: 641px)').addEventListener('change', (event) => { if (event.matches) closeMenu(); });

  // Deliberately local, illustrative demo: no account, payment SDK, or network request.
  const quantities = { coffee: 1, pastry: 1 };
  const prices = { coffee: 65, pastry: 60 };
  const createQr = document.querySelector('#create-qr');
  const live = document.querySelector('.demo-live');
  function updateTotal() {
    const total = Object.entries(quantities).reduce((sum, [key, count]) => sum + prices[key] * count, 0);
    const formatted = '$' + total.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    document.querySelectorAll('[data-total]').forEach((element) => { element.textContent = formatted; });
    Object.entries(quantities).forEach(([key, count]) => {
      document.querySelector(`#${key}-quantity`).textContent = count;
      document.querySelector(`[data-quantity="${key}"][data-delta="-1"]`).disabled = count === 0;
      document.querySelector(`[data-quantity="${key}"][data-delta="1"]`).disabled = count === 9;
    });
    createQr.disabled = total === 0;
    return formatted;
  }
  document.querySelectorAll('[data-quantity]').forEach((button) => {
    button.addEventListener('click', () => {
      const key = button.dataset.quantity;
      quantities[key] = Math.max(0, Math.min(9, quantities[key] + Number(button.dataset.delta)));
      const total = updateTotal();
      live.textContent = `Orden de ejemplo actualizada. Total: ${total} pesos.`;
    });
  });
  const announcements = {
    cart: 'Prepara una compra de ejemplo. Puedes cambiar las cantidades.',
    qr: 'QR ilustrativo creado. No es válido para pagar. Puedes cambiar a la vista del cliente.',
    pay: 'Vista del cliente. Revisa la compra de ejemplo y simula su confirmación.',
    success: 'Simulación completada. No se ha realizado ningún cargo.',
  };
  function showView(name) {
    document.querySelectorAll('.demo-view').forEach((view) => { view.hidden = view.id !== `view-${name}`; });
    const current = document.querySelector(`#view-${name}`);
    const step = name === 'success' ? 'pay' : name;
    document.querySelectorAll('[data-stage]').forEach((element) => element.classList.toggle('active', element.dataset.stage === step));
    if (gsap && !paused) gsap.fromTo(current, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.35, clearProps: 'opacity,transform' });
    const heading = current.querySelector('h3');
    heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: true });
    live.textContent = announcements[name];
  }
  createQr.addEventListener('click', () => { if (!createQr.disabled) showView('qr'); });
  document.querySelector('#view-customer').addEventListener('click', () => showView('pay'));
  document.querySelector('#simulate-pay').addEventListener('click', () => showView('success'));
  document.querySelectorAll('[data-reset]').forEach((button) => button.addEventListener('click', () => showView('cart')));
  updateTotal();

  const assistantContent = {
    roni: {
      name: 'Roni', role: 'Tu compañero de negocio', avatar: 'r',
      prompt: 'Roni, agrega el pan de la casa a $35. Tenemos 20 piezas.',
      response: 'Claro. Así quedaría tu nuevo producto:',
      product: 'Pan de la casa', detail: '20 piezas · $35.00 MXN', footer: 'Tú revisas. Roni te ayuda.',
    },
    eliot: {
      name: 'Eliot', role: 'Tu compañero de cada día', avatar: 'e',
      prompt: 'Eliot, ¿dónde compré el café de esta mañana?',
      response: 'Este sería el detalle de tu compra en Iros:',
      product: 'Café de la esquina', detail: 'Café + croissant · $125.00 MXN', footer: 'Tus compras, un poco más cerca.',
    },
  };
  const assistantTabs = Array.from(document.querySelectorAll('[data-assistant]'));
  function selectAssistant(key) {
    const content = assistantContent[key];
    assistantTabs.forEach((tab) => {
      const selected = tab.dataset.assistant === key;
      tab.setAttribute('aria-selected', String(selected)); tab.tabIndex = selected ? 0 : -1;
    });
    document.querySelector('#assistant-panel').setAttribute('aria-labelledby', `tab-${key}`);
    const avatar = document.querySelector('#conversation-avatar');
    avatar.textContent = content.avatar; avatar.className = `assistant-mini ${key}-mini`;
    document.querySelector('#conversation-name').textContent = content.name;
    document.querySelector('#conversation-role').textContent = content.role;
    document.querySelector('#chat-prompt').textContent = content.prompt;
    document.querySelector('#chat-response').textContent = content.response;
    document.querySelector('#chat-result strong').textContent = content.product;
    document.querySelector('#chat-result>div>span').textContent = content.detail;
    document.querySelector('#conversation-footer-text').textContent = content.footer;
    if (gsap && !paused) gsap.fromTo('.conversation-messages', { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.35, clearProps: 'opacity,transform' });
  }
  assistantTabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectAssistant(tab.dataset.assistant));
    tab.addEventListener('keydown', (event) => {
      let next;
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') next = (index + 1) % assistantTabs.length;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = assistantTabs.length - 1;
      if (next === undefined) return;
      event.preventDefault(); selectAssistant(assistantTabs[next].dataset.assistant); assistantTabs[next].focus();
    });
  });
})();
