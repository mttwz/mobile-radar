import { formatTime, formatDay, formatUtcTime, formatAge } from '../time.js';

/**
 * Big local time, date + UTC time, and a badge: how old the frame is, or "betöltés…"
 * while the picked frame is still loading.
 */
export function renderTimeReadout({ time, detail, age }, { t, isNewest, loading }) {
  if (t == null) {
    time.textContent = '--:--';
    detail.textContent = 'betöltés…';
    age.hidden = true;
    return;
  }
  time.textContent = formatTime(t);
  detail.textContent = `${formatDay(t)} · ${formatUtcTime(t)} UTC`;
  age.hidden = false;
  age.classList.toggle('live', isNewest && !loading);
  if (loading) age.textContent = 'betöltés…';
  else age.textContent = isNewest ? `legfrissebb · ${formatAge(t)}` : formatAge(t);
}
