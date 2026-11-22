import { t } from './i18n.mjs';
import { BREAKPOINTS } from '../vendor/osbi-components/constants/breakpoints.js';

export function initSignInVideo(access) {
  const media = access.querySelector('[data-signin-media]');
  if (!media) return;
  const video = media.querySelector('video');
  const toggle = media.querySelector('[data-signin-video-toggle]');
  const desktop = matchMedia(`(min-width: ${BREAKPOINTS.lg})`);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let playbackRequested;

  function updateToggle() {
    toggle.querySelector('[data-video-play-icon]').hidden = !video.paused;
    toggle.querySelector('[data-video-pause-icon]').hidden = video.paused;
    toggle.querySelector('[data-video-action]').textContent = video.paused ? t('Reproducir video') : t('Pausar video');
  }

  function syncPlayback() {
    const shouldPlay = playbackRequested ?? (desktop.matches && !reducedMotion.matches);
    if (shouldPlay && !access.hidden && !media.hidden && !document.hidden) {
      // The poster remains available if the browser blocks autoplay.
      void video.play().catch(updateToggle);
    } else {
      video.pause();
    }
  }

  for (const event of ['play', 'pause']) video.addEventListener(event, updateToggle);
  toggle.addEventListener('click', () => { playbackRequested = video.paused; syncPlayback(); });
  desktop.addEventListener('change', syncPlayback);
  reducedMotion.addEventListener('change', () => { playbackRequested = undefined; syncPlayback(); });
  document.addEventListener('visibilitychange', syncPlayback);
  window.addEventListener('pagehide', () => video.pause());
  window.addEventListener('pageshow', syncPlayback);
  toggle.hidden = false;
  syncPlayback();
  return syncPlayback;
}
