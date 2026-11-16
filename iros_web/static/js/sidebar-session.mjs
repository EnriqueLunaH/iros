export function updateSidebarSession(document, authenticated) {
  document.body.dataset.authenticated = String(authenticated);
  const name = document.body.dataset.configuredStoreName || '';
  document.querySelectorAll('[data-sidebar-authenticated]').forEach(element => {
    element.hidden = !authenticated || (element.hasAttribute('data-sidebar-store') && !name);
  });
  document.querySelectorAll('[data-store-name]').forEach(element => {
    element.textContent = authenticated ? name : '';
    element.hidden = !authenticated || !name;
  });
  document.querySelector('#catalog-login').hidden = authenticated;
}
