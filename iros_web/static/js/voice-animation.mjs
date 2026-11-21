import { t } from './i18n.mjs';
// Presentation only. Playback state comes from the output audio nodes, never the mic.
export function createVoiceAnimation({ container, fallback, status, loadAnimation,
  motion = globalThis.matchMedia('(prefers-reduced-motion: reduce)'), document = globalThis.document }) {
  // An older cached template must keep its working voice controls after a deploy.
  if (!container || !fallback || !status) return { setSpeaking() {}, destroy() {} };
  let animation, loaded = false, destroyed = false, speaking = false;
  const render = () => {
    if (!loaded || destroyed) return;
    try {
      if (speaking && !motion.matches && !document.hidden) animation.play();
      else animation.goToAndStop(0, true);
    } catch { fail(); }
  };
  const fail = () => {
    loaded = false;
    container.hidden = true;
    fallback.hidden = false;
    try { animation?.destroy(); } catch {}
    animation = null;
  };
  try {
    animation = loadAnimation({
      container, path: container.dataset.animation, renderer: 'svg', loop: true, autoplay: false,
      // Crop the export's large transparent margins without modifying the original JSON.
      rendererSettings: { viewBoxSize: '1100 700 1300 2100', preserveAspectRatio: 'xMidYMid meet' },
    });
    animation.addEventListener('DOMLoaded', () => {
      if (destroyed || !animation) return;
      loaded = true;
      container.hidden = false;
      fallback.hidden = true;
      render();
    });
    animation.addEventListener('data_failed', fail);
    animation.addEventListener('error', fail);
  } catch { fail(); }
  motion.addEventListener('change', render);
  document.addEventListener('visibilitychange', render);
  return {
    setSpeaking(active) {
      speaking = !!active;
      status.textContent = speaking ? t('Roni está hablando.') : t('Roni en silencio.');
      render();
    },
    destroy() {
      destroyed = true;
      motion.removeEventListener('change', render);
      document.removeEventListener('visibilitychange', render);
      fail();
    },
  };
}
