// Keep only bounded text in this tab. Neither model owns the conversation history.
export function createVoiceContext() {
  const messages = [];
  let input = '', output = '', interrupted = false;

  function record(role, value) {
    const text = typeof value === 'string' ? value.trim().slice(0, 500) : '';
    if (!text) return;
    messages.push({ role, text });
    if (messages.length > 12) messages.shift();
  }

  function discardPartial() {
    input = output = '';
    interrupted = false;
  }

  return {
    record,
    discardPartial,
    clear() { messages.length = 0; discardPartial(); },
    live(content) {
      if (typeof content.inputTranscription?.text === 'string') input = (input + content.inputTranscription.text).slice(0, 500);
      if (typeof content.outputTranscription?.text === 'string') output = (output + content.outputTranscription.text).slice(0, 500);
      interrupted ||= content.interrupted === true;
      if (!content.turnComplete) return;
      record('user', input);
      if (!interrupted) record('assistant', output);
      discardPartial();
    },
    recent() { return messages.filter(message => message.role !== 'catalog').slice(-6); },
    snapshot(pending) {
      const history = messages.slice();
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
