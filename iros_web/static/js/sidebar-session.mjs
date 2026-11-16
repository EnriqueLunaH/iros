export function updateSidebarSession(document, authenticated) {
  document.querySelectorAll('[data-sidebar-authenticated]').forEach(element => {
    element.hidden = !authenticated;
  });
  document.querySelector('#catalog-login').hidden = authenticated;
}
