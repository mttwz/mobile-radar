import { formatTime, formatDay, formatUtcTime, formatAge } from '../time.js';

/** Big local time, date + UTC time, and how old the frame on screen is. */
export function renderTimeReadout({ time, detail, age }, frame, isNewest) {
  if (!frame) {
    time.textContent = '--:--';
    detail.textContent = 'betöltés…';
    age.hidden = true;
    return;
  }
  time.textContent = formatTime(frame.t);
  detail.textContent = `${formatDay(frame.t)} · ${formatUtcTime(frame.t)} UTC`;
  age.hidden = false;
  age.textContent = isNewest ? `legfrissebb · ${formatAge(frame.t)}` : formatAge(frame.t);
  age.classList.toggle('live', isNewest);
}
