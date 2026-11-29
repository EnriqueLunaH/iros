// Keep only bounded text in this tab. Neither model owns the conversation history.
export function createVoiceContext({ onChange = () => {} } = {}) {
  const messages = [];
  let input = '', output = '', interrupted = false;

  function record(role, value, source) {
    const text = typeof value === 'string' ? value.trim().slice(0, role === 'assistant' ? 2000 : 500) : '';
    if (!text) return;
    messages.push({ role, text, ...(source && { source }) });
    if (messages.length > 12) messages.shift();
    if (role !== 'catalog') onChange();
  }

  function discardPartial() {
    input = output = '';
    interrupted = false;
  }

  return {
    record,
    discardPartial,
    clear() { messages.length = 0; discardPartial(); onChange(); },
    live(content) {
      if (typeof content.inputTranscription?.text === 'string') input = (input + content.inputTranscription.text).slice(0, 500);
      if (typeof content.outputTranscription?.text === 'string') output = (output + content.outputTranscription.text).slice(0, 2000);
      interrupted ||= content.interrupted === true;
      if (!content.turnComplete) return;
      record('user', input);
      const replied = !interrupted && Boolean(output.trim());
      if (replied) record('assistant', output, 'Gemini Live');
      discardPartial();
      return replied;
    },
    recent() { return messages.filter(message => message.role !== 'catalog').slice(-6); },
    snapshot(pending) {
      const history = messages.map(({ role, text }) => ({ role, text: text.slice(0, 500) }));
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
