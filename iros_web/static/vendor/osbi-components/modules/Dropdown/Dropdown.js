// osbi-v1/src/js/modules/Dropdown/Dropdown.js

import { computePosition, autoUpdate, offset, flip, shift } from '@floating-ui/dom';
import { PLACEMENT } from '../../constants/dropdown.js';
import { FloatingManager } from '../../core/FloatingManager.js';

class DropdownController {
  #triggerEl;
  #dropdownEl;
  #caretEl;
  #wrapperEl;

  #isOpen;
  #options;
  #cleanupAutoUpdate;
  #hoverTimeout;

  #focusableElements;
  #firstFocusableElement;
  #lastFocusableElement;

  #boundHandleClickOutside;
  #boundHandleKeyDown;
  #boundHandleMouseEnter;
  #boundHandleMouseLeave;
  #boundHandleOtherDropdownOpen;

  constructor(triggerEl, config = {}) {
    this.#triggerEl = triggerEl;
    this.#isOpen = false;

    const targetId = this.#triggerEl.getAttribute('aria-controls');
    this.#dropdownEl = document.getElementById(targetId);

    if (!this.#dropdownEl) return;

    this.#wrapperEl = this.#triggerEl.parentElement;
    this.#caretEl = this.#triggerEl.querySelector('[data-dropdown-caret]');

    this.#options = {
      placement: config.placement || PLACEMENT.BOTTOM,
      offset: config.offset !== undefined ? config.offset : 8,
      trigger: config.trigger || 'click'
    };

    this.#boundHandleClickOutside = this.#handleClickOutside.bind(this);
    this.#boundHandleKeyDown = this.#handleKeyDown.bind(this);
    this.#boundHandleMouseEnter = this.#handleMouseEnter.bind(this);
    this.#boundHandleMouseLeave = this.#handleMouseLeave.bind(this);

    // Bind global listener para orquestación general de cierre
    this.#boundHandleOtherDropdownOpen = this.#handleOtherDropdownOpen.bind(this);
  }

  init() {
    if (!this.#dropdownEl) return;

    Object.assign(this.#dropdownEl.style, {
      position: 'absolute',
      top: '0',
      left: '0'
    });

    this.#dropdownEl.addEventListener('dropdown:close', () => this.close());
    this.#bindEvents();
  }

  #bindEvents() {
    this.#triggerEl.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggle();
    });

    if (this.#options.trigger === 'hover' && this.#wrapperEl) {
      this.#wrapperEl.addEventListener('mouseenter', this.#boundHandleMouseEnter);
      this.#wrapperEl.addEventListener('mouseleave', this.#boundHandleMouseLeave);

      this.#triggerEl.addEventListener('focus', () => this.open());
      this.#dropdownEl.addEventListener('focusout', (e) => {
        if (!this.#wrapperEl.contains(e.relatedTarget)) {
          this.close();
        }
      });
    }

    // Patrón Pub/Sub: Suscribirse al FloatingManager
    FloatingManager.subscribe(this.#boundHandleOtherDropdownOpen);
  }

  toggle() {
    this.#isOpen ? this.close() : this.open();
  }

  open() {
    if (this.#isOpen) return;
    this.#isOpen = true;

    // Notificar globalmente a las demás instancias flotantes
    FloatingManager.notifyOpen(this.#dropdownEl.id, this.#triggerEl);

    this.#triggerEl.setAttribute('aria-expanded', 'true');
    if (this.#caretEl) this.#caretEl.classList.add('rotate-180');

    window.requestAnimationFrame(() => {
      this.#dropdownEl.classList.replace('opacity-0', 'opacity-100');
      this.#dropdownEl.classList.replace('visibility-hidden', 'visibility-visible');
      this.#dropdownEl.classList.replace('pointer-events-none', 'pointer-events-auto');
      this.#dropdownEl.classList.replace('translate-y--2', 'translate-y-none');
    });

    this.#startPositioning();
    this.#updateFocusTrap();

    document.addEventListener('click', this.#boundHandleClickOutside);
    window.addEventListener('keydown', this.#boundHandleKeyDown);
  }

  close() {
    if (!this.#isOpen) return;
    this.#isOpen = false;

    this.#triggerEl.setAttribute('aria-expanded', 'false');
    if (this.#caretEl) this.#caretEl.classList.remove('rotate-180');

    window.requestAnimationFrame(() => {
      this.#dropdownEl.classList.replace('opacity-100', 'opacity-0');
      this.#dropdownEl.classList.replace('visibility-visible', 'visibility-hidden');
      this.#dropdownEl.classList.replace('pointer-events-auto', 'pointer-events-none');
      this.#dropdownEl.classList.replace('translate-y-none', 'translate-y--2');
    });

    if (this.#cleanupAutoUpdate) {
      this.#cleanupAutoUpdate();
      this.#cleanupAutoUpdate = null;
    }

    document.removeEventListener('click', this.#boundHandleClickOutside);
    window.removeEventListener('keydown', this.#boundHandleKeyDown);
  }

  #handleOtherDropdownOpen(event) {
    const { id, triggerEl } = event.detail;
    if (this.#isOpen && id !== this.#dropdownEl.id && !this.#dropdownEl.contains(triggerEl)) {
      this.close();
    }
  }

  #handleMouseEnter() {
    clearTimeout(this.#hoverTimeout);
    this.open();
  }

  #handleMouseLeave() {
    this.#hoverTimeout = setTimeout(() => {
      this.close();
    }, 150);
  }

  #updatePosition() {
    return computePosition(this.#triggerEl, this.#dropdownEl, {
      placement: this.#options.placement,
      middleware: [
        offset(this.#options.offset),
        flip(),
        shift({ padding: 8 })
      ],
    }).then(({ x, y }) => {
      const dpr = window.devicePixelRatio || 1;
      const roundByDPR = value => Math.round(value * dpr) / dpr;

      Object.assign(this.#dropdownEl.style, {
        left: `${roundByDPR(x)}px`,
        top: `${roundByDPR(y)}px`,
      });
    });
  }

  #startPositioning() {
    this.#cleanupAutoUpdate = autoUpdate(
      this.#triggerEl,
      this.#dropdownEl,
      () => this.#updatePosition()
    );
  }

  #updateFocusTrap() {
    const selectors = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
    const elements = this.#dropdownEl.querySelectorAll(selectors);

    this.#focusableElements = Array.from(elements).filter(el => el.offsetWidth > 0 || el.offsetHeight > 0);
    this.#firstFocusableElement = this.#focusableElements[0];
    this.#lastFocusableElement = this.#focusableElements[this.#focusableElements.length - 1];
  }

  #handleClickOutside(event) {
    if (!this.#triggerEl.contains(event.target) && !this.#dropdownEl.contains(event.target)) {
      this.close();
    }
  }

  #handleKeyDown(event) {
    if (!this.#isOpen) return;

    if (event.key === 'Escape') {
      this.close();
      this.#triggerEl.focus();
      return;
    }

    if (event.key === 'Tab' && this.#focusableElements?.length > 0) {
      if (event.shiftKey && document.activeElement === this.#firstFocusableElement) {
        event.preventDefault();
        this.#lastFocusableElement.focus();
      } else if (!event.shiftKey && document.activeElement === this.#lastFocusableElement) {
        event.preventDefault();
        this.#firstFocusableElement.focus();
      }
    }
  }
}

export default class Dropdown {
  #selector;
  #config;
  #instances;

  constructor(selector = '[data-dropdown-trigger]', config = {}) {
    this.#selector = selector;
    this.#config = config;
    this.#instances = [];
  }

  init() {
    const triggers = document.querySelectorAll(this.#selector);

    if (!triggers.length) return this.#instances;

    triggers.forEach(trigger => {
      const instance = new DropdownController(trigger, this.#config);
      instance.init();
      this.#instances.push(instance);
    });

    return this.#instances;
  }
}
