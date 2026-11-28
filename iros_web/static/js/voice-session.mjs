import { t } from './i18n.mjs';
const greeting = () => t('Saluda brevemente en español: preséntate como Roni, asistente de IROS Business. Puedes consultar mi catálogo y preparar propuestas para crear, editar o archivar productos. Los cambios requieren mi confirmación en pantalla. Pregunta en qué puedes ayudar.');
// Owns session lifetime independently of the dashboard and Firebase transport.
export class VoiceSession {
  constructor({ connect, startAudio, onChange, opening = greeting }) {
    Object.assign(this, { connectModel: connect, startAudio, onChange, opening });
    this.state = 'idle';
    this.version = 0;
  }

  update(state, error) {
    this.state = state;
    this.onChange(state, error);
  }

  async release(session, controller) {
    try { await controller?.stop(); }
    finally { await session?.close(); }
  }

  async fail(error, version) {
    if (version !== this.version) return;
    const stoppedVersion = this.version + 1;
    await this.stop();
    if (this.version === stoppedVersion) this.update('error', error);
  }

  async connect() {
    if (!['idle', 'error'].includes(this.state)) return;
    const version = ++this.version;
    this.update('connecting');
    try {
      const session = await this.connectModel();
      if (version !== this.version) { await session.close(); return; }
      this.session = session;
      this.update('ready');
    } catch (error) { await this.fail(error, version); }
  }

  async start() {
    if (this.state !== 'ready') return;
    const version = this.version;
    const session = this.session;
    this.update('starting');
    try {
      // Called directly by the second click, preserving browser audio activation.
      const controller = await this.startAudio(session);
      if (version !== this.version) {
        await this.release(session, controller);
        return;
      }
      this.controller = controller;
      this.update('active');
      await session.send(this.opening() || greeting(), true);
    } catch (error) { await this.fail(error, version); }
  }

  async send(text) {
    if (this.state !== 'active') return false;
    const version = this.version;
    try {
      await this.session.send(text, true);
      return true;
    } catch (error) { await this.fail(error, version); return false; }
  }

  async stop() {
    const version = ++this.version;
    const { session, controller } = this;
    this.session = this.controller = null;
    this.update('stopping');
    try { await this.release(session, controller); }
    catch { /* Cleanup still closes the socket when audio shutdown fails. */ }
    if (version === this.version) this.update('idle');
  }
}
