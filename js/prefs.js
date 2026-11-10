import { REGIONS, SPEEDS, DEFAULT_SPEED_MS } from './config.js';

const PREFIX = 'radar.';

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

/** Remembers a choice for the next visit; silently does nothing if storage is unavailable. */
export function savePref(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch { /* private mode or blocked storage: the choice just isn't remembered */ }
}

/** The user's remembered choices, with invalid values replaced by defaults. */
export function loadPrefs() {
  const region = read('region', REGIONS[0].id);
  const speed = read('speed', DEFAULT_SPEED_MS);
  const layers = read('layers', {});
  return {
    region: REGIONS.some(r => r.id === region) ? region : REGIONS[0].id,
    hd: read('hd', false) === true,
    speed: SPEEDS.some(s => s.ms === speed) ? speed : DEFAULT_SPEED_MS,
    layers: layers && typeof layers === 'object' ? layers : {},
  };
}
