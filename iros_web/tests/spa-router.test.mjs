import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setImmediate as settle } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { buildSync } from 'esbuild';
import { parseHTML } from 'linkedom';

const python = process.env.IROS_TEST_PYTHON || (process.platform === 'win32' ? resolve('.venv/Scripts/python.exe') : 'python3');
const pages = JSON.parse(execFileSync(python, ['-X', 'utf8', '-c', `
import json
from app import create_app
from flask import render_template
from business_demo import dashboard_data

app = create_app({'TESTING': True})
with app.test_request_context('/business'):
    business = render_template('business.html', section='overview', **dashboard_data())
with app.test_request_context('/personal/pay'):
    personal = render_template('personal.html', section='pay')
print(json.dumps({'business': business, 'personal': personal}))
`], { encoding: 'utf8' }));
const router = readFileSync(new URL('../static/js/spa-router.mjs', import.meta.url), 'utf8');
const personalNavigation = buildSync({
  entryPoints: [fileURLToPath(new URL('../static/js/personal-navigation.mjs', import.meta.url))],
  bundle: true, write: false, format: 'iife',
}).outputFiles[0].text;

function open(page, path) {
  const { document, window } = parseHTML(pages[page]);
  let location = new URL(path, 'https://iros.example');
  const history = {
    pushState(_, __, url) { location = new URL(url); },
  };
  let focus, frame;
  window.HTMLElement.prototype.focus = function () {
    for (let ancestor = this; ancestor; ancestor = ancestor.parentElement) {
      if (ancestor.inert || ancestor.hidden) return;
    }
    focus = this;
  };
  Object.defineProperty(document, 'activeElement', { get: () => focus });
  window.HTMLElement.prototype.scrollIntoView = function () {};
  window.scrollTo = () => {};
  const media = new window.EventTarget();
  media.matches = false;
  if (page === 'personal') {
    window.matchMedia = () => media;
    window.HTMLElement.prototype.getClientRects = function () { return [{ width: 44, height: 44 }]; };
    runInNewContext(personalNavigation, {
      document, window, MutationObserver: window.MutationObserver, setTimeout, clearTimeout,
    });
  }
  runInNewContext(router, {
    document, window, history, URL, CustomEvent: window.CustomEvent,
    get location() { return location; },
    requestAnimationFrame(callback) { frame = callback; return 1; },
    cancelAnimationFrame() { frame = undefined; },
  });
  function finishFrame() {
    const callback = frame; frame = undefined; callback?.();
  }
  return {
    document,
    window,
    get location() { return location; },
    get focus() { return focus; },
    finishFrame,
    setDesktop(matches) {
      media.matches = matches;
      media.dispatchEvent(Object.assign(new window.Event('change'), { matches }));
    },
    click(href, modifiers = {}, flush = true) {
      const selector = `a[href="${href}"]`;
      const link = document.querySelector(`[data-drawer] nav ${selector}`) ?? document.querySelector(selector);
      const event = new window.Event('click', { bubbles: true, cancelable: true });
      Object.assign(event, { button: 0, ...modifiers });
      link.dispatchEvent(event);
      if (flush) finishFrame();
      return event.defaultPrevented;
    },
    traverse(pathname) {
      location = new URL(pathname, location);
      window.dispatchEvent(new window.Event('popstate'));
      finishFrame();
    },
  };
}

test('Business navigation keeps the mounted voice controls and drafts across section and history changes', () => {
  const page = open('business', '/business');
  const { document } = page;
  const voice = document.getElementById('roni-voice-toggle');
  const proposal = document.getElementById('nano-result');
  const command = document.getElementById('roni-command');
  voice.setAttribute('aria-pressed', 'true');
  proposal.hidden = false;
  command.value = 'Café';
  const routes = [];
  document.addEventListener('iros:route', event => routes.push(event.detail.section));

  assert.equal(page.click('/business/my-store'), true);
  assert.equal(page.location.pathname, '/business/my-store');
  assert.match(document.title, /^Mi tienda/);
  assert.equal(document.querySelector('[aria-current="page"]').getAttribute('href'), '/business/my-store');
  assert.equal(page.focus.id, 'catalog-title');
  assert.equal(page.click('/business/settings'), true);
  assert.equal(page.location.pathname, '/business/settings');
  assert.equal(document.querySelector('[aria-current="page"]').getAttribute('href'), '/business/settings');
  command.focus();
  page.traverse('/business/settings#roni-settings');
  assert.equal(page.location.hash, '#roni-settings');
  assert.equal(page.focus.id, 'roni-settings');
  page.traverse('/business/my-store');
  page.traverse('/business/settings#roni-settings');

  assert.deepEqual(routes, ['store', 'settings', 'store', 'settings']);
  assert.equal(document.getElementById('roni-voice-toggle'), voice);
  assert.equal(voice.getAttribute('aria-pressed'), 'true');
  assert.equal(document.getElementById('nano-result'), proposal);
  assert.equal(proposal.hidden, false);
  assert.equal(command.value, 'Café');
  assert.equal(document.querySelectorAll('[data-route-path]:not([hidden])').length, 1);
  assert.equal(page.click('/business/history', { ctrlKey: true }), false);
  assert.equal(page.click('/'), false);
});

test('Personal switches the active panel and updates the language form return URL', () => {
  const page = open('personal', '/personal/pay');
  const { document } = page;
  document.getElementById('personal-dashboard').hidden = false;
  assert.equal(page.click('/personal/purchases'), true);
  assert.equal(document.querySelector('[data-route-section="pay"]').hidden, true);
  assert.equal(document.querySelector('[data-route-section="purchases"]').hidden, false);
  const form = document.querySelector('.personal-sidebar form');
  form.dispatchEvent(new document.defaultView.Event('submit', { bubbles: true, cancelable: true }));
  assert.equal(form.querySelector('[name="next"]').value, '/personal/purchases');
  page.traverse('/personal/pay');
  assert.equal(document.querySelector('[data-route-section="pay"]').hidden, false);
});

test('the Personal drawer contains focus and closes on navigation, Escape, backdrop and desktop resize', async () => {
  const page = open('personal', '/personal/pay');
  const { document, window } = page;
  const workspace = document.getElementById('personal-dashboard');
  const trigger = document.getElementById('personal-open');
  const panel = document.getElementById('personal-panel');
  const backdrop = panel.parentElement;
  const main = document.getElementById('personal-main');
  const brand = panel.querySelector('a');
  const logout = document.getElementById('buyer-logout');
  const key = (target, name, modifiers = {}) => {
    const event = new window.Event('keydown', { bubbles: true, cancelable: true });
    target.dispatchEvent(Object.assign(event, { key: name, ...modifiers }));
    return event.defaultPrevented;
  };
  workspace.hidden = false;
  assert.equal(backdrop.inert, true);

  trigger.click();
  await settle();
  assert.equal(trigger.getAttribute('aria-expanded'), 'true');
  assert.equal(panel.getAttribute('role'), 'dialog');
  assert.equal(panel.getAttribute('aria-modal'), 'true');
  assert.equal(main.inert, true);
  assert.equal(page.focus, brand);
  assert.equal(key(brand, 'Tab', { shiftKey: true }), true);
  assert.equal(page.focus, logout);
  assert.equal(key(logout, 'Tab'), true);
  assert.equal(page.focus, brand);

  key(brand, 'Escape');
  await settle();
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  assert.equal(main.inert, false);
  assert.equal(page.focus, trigger);

  trigger.click();
  await settle();
  backdrop.click();
  await settle();
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');

  trigger.click();
  await settle();
  assert.equal(page.click('/personal/purchases', {}, false), true);
  await settle();
  page.finishFrame();
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  assert.equal(page.focus.textContent, 'Mis compras');

  trigger.click();
  await settle();
  page.setDesktop(true);
  await settle();
  assert.equal(panel.hasAttribute('aria-modal'), false);
  assert.equal(backdrop.inert, false);
  assert.equal(document.body.classList.contains('overflow-hidden'), false);

  page.setDesktop(false);
  trigger.click();
  await settle();
  workspace.hidden = true;
  await settle();
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  assert.equal(document.body.classList.contains('overflow-hidden'), false);
});
