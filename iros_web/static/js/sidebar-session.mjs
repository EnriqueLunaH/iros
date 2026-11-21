import { t } from './i18n.mjs';

export function updateSidebarSession(document, user) {
  const authenticated = !!user;
  document.body.dataset.authenticated = String(authenticated);
  document.querySelectorAll('[data-sidebar-authenticated]').forEach(element => {
    element.hidden = !authenticated;
  });
  document.querySelector('#catalog-login').hidden = authenticated;

  const account = document.querySelector('#sidebar-account');
  if (!account) return;
  const google = user?.providerData?.find(provider => provider.providerId === 'google.com');
  const name = google?.displayName?.trim() || user?.displayName?.trim() || '';
  const email = google?.email?.trim() || user?.email?.trim() || '';
  account.querySelector('#sidebar-account-name').textContent = name || (user ? t('Cuenta de Google') : '');
  const emailLine = account.querySelector('#sidebar-account-email');
  emailLine.textContent = email;
  emailLine.hidden = !email;

  const initials = name ? name.split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('') : email[0];
  account.querySelector('#sidebar-account-initials').textContent = initials?.toUpperCase() || (user ? '—' : '');
  const photo = account.querySelector('#sidebar-account-photo');
  const url = google?.photoURL || user?.photoURL;
  const src = url?.startsWith('https://') ? url : null;
  if (src !== photo.getAttribute('src')) {
    photo.hidden = true;
    if (src) {
      photo.onload = () => { photo.hidden = !photo.naturalWidth; };
      photo.src = src;
    } else {
      photo.onload = null;
      photo.removeAttribute('src');
    }
  }
}
