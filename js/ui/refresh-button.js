import { STALE_AFTER_MS } from '../config.js';
import { formatTime } from '../time.js';

/**
 * The refresh button: spins while loading, shows when the current view was last refreshed
 * (orange once that's old), and a dot when a newer frame is probably published.
 * The dot is worked out from the clock, so it costs no request.
 */
export function renderRefreshButton({ button, time }, store, now = Date.now()) {
  const { busy, refreshedAt } = store;
  const stale = refreshedAt > 0 && now - refreshedAt > STALE_AFTER_MS;
  const newFrameLikely = !busy && now >= store.nextFrameExpectedAt;

  button.classList.toggle('spin', busy);
  button.classList.toggle('stale', stale);
  button.classList.toggle('has-new', newFrameLikely);
  time.textContent = refreshedAt ? formatTime(refreshedAt) : '';

  const label = [
    'Frissítés',
    refreshedAt && `utoljára ${formatTime(refreshedAt)}`,
    newFrameLikely && 'újabb kép érhető el',
  ].filter(Boolean).join(' · ');
  button.setAttribute('aria-label', label);
  button.title = label;
}
