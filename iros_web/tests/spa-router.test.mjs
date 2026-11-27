import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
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
with app.test_request_context('/personal/scan'):
    personal = render_template('personal.html', section='scan')
print(json.dumps({'business': business, 'personal': personal}))
`], { encoding: 'utf8' }));
const router = readFileSync(new URL('../static/js/spa-router.mjs', import.meta.url), 'utf8');

function open(page, path) {
  const { document, window } = parseHTML(pages[page]);
  let location = new URL(path, 'https://iros.example');
  const history = {
    pushState(_, __, url) { location = new URL(url); },
  };
  let focus, frame;
  window.HTMLElement.prototype.focus = function () { focus = this; };
  window.HTMLElement.prototype.scrollIntoView = function () {};
  window.scrollTo = () => {};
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
    get location() { return location; },
    get focus() { return focus; },
    click(href, modifiers = {}) {
      const link = document.querySelector(`a[href="${href}"]`);
      const event = new window.Event('click', { bubbles: true, cancelable: true });
      Object.assign(event, { button: 0, ...modifiers });
      link.dispatchEvent(event);
      finishFrame();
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
  assert.equal(page.click('/business/settings#roni-settings'), true);
  assert.equal(page.location.hash, '#roni-settings');
  assert.equal(page.focus.id, 'roni-settings');
  command.focus();
  assert.equal(page.click('/business/settings#roni-settings'), true);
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
  const page = open('personal', '/personal/scan');
  const { document } = page;
  document.getElementById('personal-dashboard').hidden = false;
  assert.equal(page.click('/personal/purchases'), true);
  assert.equal(document.querySelector('[data-route-section="scan"]').hidden, true);
  assert.equal(document.querySelector('[data-route-section="purchases"]').hidden, false);
  const form = document.querySelector('.personal-sidebar form');
  form.dispatchEvent(new document.defaultView.Event('submit', { bubbles: true, cancelable: true }));
  assert.equal(form.querySelector('[name="next"]').value, '/personal/purchases');
  page.traverse('/personal/scan');
  assert.equal(document.querySelector('[data-route-section="scan"]').hidden, false);
});
