// Shared language preference UI. Translation and Roni integration are deferred.
const options = document.querySelector('#language-options');
const form = document.querySelector('#add-language-form');
const nameInput = document.querySelector('#language-name');
const codeInput = document.querySelector('#language-code');
const status = document.querySelector('#language-status');
const template = options.querySelector('label').cloneNode(true);

function selectLanguage() {
  options.querySelectorAll('label').forEach(label => {
    const radio = label.querySelector('input');
    const row = label.querySelector('.language-row');
    row.classList.toggle('tone-lime', radio.checked);
    row.classList.toggle('language-selected', radio.checked);
    row.classList.toggle('bg-white', !radio.checked);
    label.querySelector('[data-language-check]').hidden = !radio.checked;
    if (radio.checked) {
      document.querySelector('#workspace').dataset.language = radio.value;
      document.querySelector('#roni-command').dataset.language = radio.value;
      status.textContent = `${radio.dataset.name} (${radio.value}) seleccionado para la plataforma y Roni. La traducción se conectará después.`;
    }
  });
}
options.addEventListener('change', selectLanguage);
document.querySelector('#workspace').dataset.language = 'es-ES';
document.querySelector('#roni-command').dataset.language = 'es-ES';

nameInput.addEventListener('input', () => nameInput.setCustomValidity(''));
codeInput.addEventListener('input', () => codeInput.setCustomValidity(''));
form.addEventListener('submit', event => {
  event.preventDefault();
  const name = nameInput.value.trim();
  if (!name) { nameInput.setCustomValidity('Escribe el nombre del idioma.'); nameInput.reportValidity(); return; }
  let code;
  try {
    [code] = Intl.getCanonicalLocales(codeInput.value.trim());
    if (!code) throw new Error('Empty locale');
  } catch {
    codeInput.setCustomValidity('Usa un código de idioma válido, por ejemplo pt-BR.');
    codeInput.reportValidity(); return;
  }
  if ([...options.querySelectorAll('input')].some(radio => radio.value.toLowerCase() === code.toLowerCase())) {
    codeInput.setCustomValidity('Este código de idioma ya está en la lista.');
    codeInput.reportValidity(); return;
  }
  const label = template.cloneNode(true);
  const radio = label.querySelector('input');
  radio.value = code; radio.dataset.name = name;
  label.querySelector('strong').textContent = name;
  label.querySelector('.business-mono').textContent = code;
  options.append(label);
  radio.checked = true;
  selectLanguage();
  form.reset();
  radio.focus();
});
