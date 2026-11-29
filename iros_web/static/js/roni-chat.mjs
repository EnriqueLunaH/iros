import { t } from './i18n.mjs';

export function initRoniChat(context, onBusy = () => {}) {
  const panel = document.querySelector('#roni-chat');
  const list = document.querySelector('#roni-chat-messages');
  const pending = document.querySelector('#roni-chat-pending');
  const model = document.querySelector('#roni-chat-model');

  function render() {
    const messages = context.recent();
    const wasHidden = panel.hidden;
    panel.hidden = messages.length === 0 && pending.hidden;
    list.replaceChildren(...messages.map(({ role, text, source }) => {
      const item = document.createElement('li');
      item.className = 'p-sm border-b-1 border-b-solid border-subtle';
      const speaker = document.createElement('strong');
      speaker.textContent = role === 'user' ? t('Tú') : source || 'Roni';
      const body = document.createElement('div');
      body.className = 'roni-chat-message';
      body.textContent = text;
      item.append(speaker, body);
      return item;
    }));
    list.scrollTop = list.scrollHeight;
    if (wasHidden && !panel.hidden) panel.scrollIntoView?.({ block: 'nearest' });
  }

  return {
    get busy() { return !pending.hidden; },
    render,
    setPending(source) {
      model.textContent = source || '';
      pending.hidden = !source;
      onBusy(Boolean(source));
      render();
      if (source) pending.scrollIntoView?.({ block: 'nearest' });
    },
  };
}
