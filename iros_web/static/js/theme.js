(() => {
  const storageKey = 'iros.theme';
  const choices = ['day', 'night', 'device'];
  const device = window.matchMedia('(prefers-color-scheme: dark)');
  const root = document.documentElement;
  const themeColor = document.querySelector('meta[name="theme-color"]');
  const lightThemeColor = themeColor.content || '#fffaef';
  const darkThemeColor = themeColor.dataset.darkColor || '#211f1b';
  let preference = 'device';
  let controls = [];
  let options = [];
  let labels = [];

  function applyTheme() {
    const dark = preference === 'night' || (preference === 'device' && device.matches);
    const scheme = dark ? 'dark' : 'light';
    if (root.dataset.colorScheme !== scheme) {
      root.dataset.colorScheme = scheme;
      themeColor.content = dark ? darkThemeColor : lightThemeColor;
      window.dispatchEvent(new Event('iros:themechange'));
    }
    controls.forEach(control => { control.value = preference; });
    for (const option of options) {
      const selected = option.dataset.themeOption === preference;
      option.setAttribute('aria-pressed', String(selected));
      if (selected) labels.forEach(label => { label.textContent = option.querySelector('span').textContent; });
    }
  }

  function restoreTheme() {
    try {
      const saved = localStorage.getItem(storageKey);
      preference = choices.includes(saved) ? saved : 'device';
    } catch {
      // The current tab can still change appearance when storage is unavailable.
    }
    applyTheme();
  }

  function setTheme(value) {
    if (!choices.includes(value)) return false;
    preference = value;
    try {
      localStorage.setItem(storageKey, preference);
    } catch {
      // Keep the selection active in this page.
    }
    applyTheme();
    return true;
  }

  window.irosTheme = Object.freeze({ set: setTheme });

  restoreTheme();
  device.addEventListener('change', applyTheme);
  window.addEventListener('pageshow', event => { if (event.persisted) restoreTheme(); });
  window.addEventListener('storage', event => {
    if (event.key === storageKey || event.key === null) restoreTheme();
  });

  document.addEventListener('DOMContentLoaded', () => {
    controls = document.querySelectorAll('[data-theme-select]');
    controls.forEach(control => {
      control.value = preference;
      control.closest('.theme-picker').hidden = false;
      control.addEventListener('change', () => setTheme(control.value));
    });
    options = document.querySelectorAll('[data-theme-option]');
    labels = document.querySelectorAll('[data-theme-current]');
    options.forEach(option => option.addEventListener('click', () => setTheme(option.dataset.themeOption)));
    applyTheme();
  });
})();
