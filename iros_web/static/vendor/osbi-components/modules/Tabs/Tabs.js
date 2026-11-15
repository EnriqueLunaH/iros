// osbi-v1/src/js/modules/Tabs/Tabs.js

export default class Tabs {
  /**
   * Initializes a reusable Tabs module with event delegation for maximum performance.
   * @param {string} selector - Selector for the tab group container (e.g., the <ul> wrapper).
   * @param {Object} config - Configuration options.
   * @param {Object} config.ui - UI classes for the tabs.
   * @param {Array<string>} [config.ui.tab.active] - CSS classes to apply when a tab is active.
   * @param {Array<string>} [config.ui.tab.inactive] - CSS classes to apply when a tab is inactive.
   * @param {Function} [config.onTabChange] - Callback triggered when the active tab changes.
   */
  constructor(selector, config = {}) {
    this.groups = document.querySelectorAll(selector);
    this.ui = config.ui || {};
    this.onTabChange = config.onTabChange || null;
  }

  init() {
    if (!this.groups.length) return;

    this.groups.forEach(group => {
      // Aplicar delegación de eventos al contenedor padre para evitar múltiples event listeners
      group.addEventListener('click', (e) => this.#handleClick(e, group));
    });
  }

  #handleClick(e, group) {
    // Buscar el botón más cercano que contenga el atributo 'aria-controls'
    const clickedTab = e.target.closest('[aria-controls]');

    // Si el clic no fue en una tab, o la tab no pertenece a este grupo, ignorar
    if (!clickedTab || !group.contains(clickedTab)) return;

    e.preventDefault();

    // Regla de negocio: Si la tab ya está activa, no hace nada y retorna silenciosamente
    if (clickedTab.getAttribute('aria-selected') === 'true') return;

    this.#switchTab(clickedTab, group);
  }

  #switchTab(newTab, group) {
    // Aislar la búsqueda al grupo actual para no afectar otras instancias de Tabs en la página
    const currentTab = group.querySelector('[aria-selected="true"]');

    if (currentTab) {
      // 1. Desactivar la tab actual
      currentTab.setAttribute('aria-selected', 'false');
      this.#replaceClasses(currentTab, this.ui.tab?.active, this.ui.tab?.inactive);

      // 2. Ocultar el panel de la tab actual
      const currentPanelId = currentTab.getAttribute('aria-controls');
      const currentPanel = document.getElementById(currentPanelId);
      if (currentPanel) {
        currentPanel.classList.remove('d-block');
        currentPanel.classList.add('d-none');
      }
    }

    // 3. Activar la nueva tab
    newTab.setAttribute('aria-selected', 'true');
    this.#replaceClasses(newTab, this.ui.tab?.inactive, this.ui.tab?.active);

    // 4. Mostrar el nuevo panel
    const newPanelId = newTab.getAttribute('aria-controls');
    const newPanel = document.getElementById(newPanelId);
    if (newPanel) {
      newPanel.classList.remove('d-none');
      newPanel.classList.add('d-block');
    }

    // Ejecutar callback si existe
    if (typeof this.onTabChange === 'function') {
      this.onTabChange(newTab, newPanel);
    }
  }

  #replaceClasses(element, toRemove = [], toAdd = []) {
    if (toRemove && toRemove.length) element.classList.remove(...toRemove);
    if (toAdd && toAdd.length) element.classList.add(...toAdd);
  }
}
