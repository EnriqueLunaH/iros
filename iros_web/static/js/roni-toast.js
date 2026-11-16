// A single viewport notification; new messages replace the current one.
export function createRoniToast(element, message, close) {
  let timer;
  let clearTimer;
  let duration = 12000;
  function schedule() {
    clearTimeout(timer);
    if (!element.matches(':hover, :focus-within')) timer = setTimeout(hide, duration);
  }
  function hide() {
    clearTimeout(timer);
    element.classList.remove('is-visible');
    if (element.contains(document.activeElement)) close.blur();
    element.inert = true;
    clearTimer = setTimeout(() => { message.textContent = ''; }, 300);
  }
  close.addEventListener('click', hide);
  element.addEventListener('keydown', event => {
    if (event.key === 'Escape') hide();
  });
  ['mouseenter', 'focusin'].forEach(type => element.addEventListener(type, () => clearTimeout(timer)));
  ['mouseleave', 'focusout'].forEach(type => element.addEventListener(type, schedule));
  return (text, milliseconds = 12000) => {
    clearTimeout(clearTimer);
    duration = milliseconds;
    message.textContent = text;
    element.inert = false;
    element.classList.add('is-visible');
    schedule();
  };
}
