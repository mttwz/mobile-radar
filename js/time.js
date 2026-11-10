import { STEP_MS, MIN_FRAME_AGE_MS } from './config.js';

const TIME_ZONE = 'Europe/Budapest';
const timeFormat = new Intl.DateTimeFormat('hu-HU', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit' });
const dayFormat = new Intl.DateTimeFormat('hu-HU', { timeZone: TIME_ZONE, month: 'short', day: 'numeric', weekday: 'short' });
const pad = n => String(n).padStart(2, '0');

/** Local (Budapest) time, e.g. "14:05". */
export const formatTime = t => timeFormat.format(t);

/** Local date, e.g. "nov. 10., K". */
export const formatDay = t => dayFormat.format(t);

/** UTC time, e.g. "13:05". */
export function formatUtcTime(t) {
  const d = new Date(t);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** Timestamp used in met.hu file names, e.g. "20261110_1305" (UTC). */
export function slotStamp(t) {
  const d = new Date(t);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}_${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}`;
}

/** The newest 5-minute slot whose image could already be published. */
export function latestPossibleSlot(now = Date.now()) {
  return Math.floor((now - MIN_FRAME_AGE_MS) / STEP_MS) * STEP_MS;
}

/** How long ago: "most", "12 perce", "1 órája", "2 ó 5 perce". */
export function formatAge(t, now = Date.now()) {
  const minutes = Math.max(0, Math.round((now - t) / 60000));
  if (minutes < 1) return 'most';
  if (minutes < 60) return `${minutes} perce`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} ó ${rest} perce` : `${hours} órája`;
}
