// Keep bounded written conversation history and read results in this tab.
export function createRoniContext({ onChange = () => {} } = {}) {
  const messages = [];

  function record(role, value, source, catalog, salesReport) {
    const text = typeof value === 'string' ? value.trim().slice(0, role === 'assistant' ? 2000 : 500) : '';
    if (!text) return;
    messages.push({ role, text, ...(source && { source }), ...(catalog && { catalog }), ...(salesReport && { salesReport }) });
    if (messages.length > 12) messages.shift();
    onChange();
  }

  return {
    record,
    clear() { messages.length = 0; onChange(); },
    recent() { return messages.slice(-6); },
    snapshot(pending) {
      const history = messages.map(({ role, text, catalog }) => ({
        role, text: text.slice(0, 500), ...(catalog && { catalog }),
      }));
      if (!history.length && !pending) return '';
      let snapshot = JSON.stringify({ history, pending });
      while (snapshot.length > 2800 && history.length) {
        history.shift();
        snapshot = JSON.stringify({ history, pending });
      }
      return snapshot;
    },
  };
}
