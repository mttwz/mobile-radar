export function renderPlayButton({ button, playIcon, pauseIcon }, playing) {
  playIcon.toggleAttribute('hidden', playing);
  pauseIcon.toggleAttribute('hidden', !playing);
  button.setAttribute('aria-label', playing ? 'Szünet' : 'Lejátszás');
}
