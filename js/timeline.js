import { STEP_MS, WINDOW_FRAMES } from './config.js';
import { formatTime } from './time.js';

const SPAN_MS = (WINDOW_FRAMES - 1) * STEP_MS;
const HALF_SLOT = STEP_MS / 2 / SPAN_MS;   // on the bar a slot covers half a step either side
const THUMB_PX = 26;
const clamp01 = v => Math.min(1, Math.max(0, v));
const percent = v => `${(v * 100).toFixed(3)}%`;

/**
 * The time bar. It always spans the whole 3-hour window: loaded stretches are solid (blue up to the
 * thumb), the rest is dashed. The thumb shows the picked time, even while that frame is still loading.
 * Tapping or dragging calls onSeek(time) on every move and onSeekEnd() when the finger lifts.
 */
export class Timeline {
  #root;
  #loaded;
  #startLabel;
  #endLabel;
  #onSeek;
  #onSeekEnd;
  #start = null;          // time at the left end of the bar
  #pointerId = null;

  constructor(root, { startLabel, endLabel, onSeek, onSeekEnd }) {
    this.#root = root;
    this.#loaded = root.querySelector('.scrub-loaded');
    this.#startLabel = startLabel;
    this.#endLabel = endLabel;
    this.#onSeek = onSeek;
    this.#onSeekEnd = onSeekEnd;
    root.addEventListener('pointerdown', e => this.#onPointerDown(e));
    root.addEventListener('pointermove', e => this.#onPointerMove(e));
    root.addEventListener('pointerup', e => this.#onPointerEnd(e));
    root.addEventListener('pointercancel', e => this.#onPointerEnd(e));
  }

  /**
   * @param {object} view
   * @param {number|null} view.start      time at the left end (null while nothing is loaded)
   * @param {Array<{from:number,to:number}>} view.ranges  loaded stretches
   * @param {number|null} view.selected   picked time: where the thumb goes
   * @param {boolean} view.loading        the picked frame is still loading
   * @param {number} view.index           index of the frame on screen, for screen readers
   * @param {number} view.count           number of loaded frames, for screen readers
   */
  render({ start, ranges, selected, loading, index, count }) {
    this.#start = start;
    const position = t => (start == null || t == null ? 1 : clamp01((t - start) / SPAN_MS));
    const thumb = position(selected);

    this.#root.style.setProperty('--p', thumb);
    this.#root.classList.toggle('loading', loading);
    this.#loaded.style.backgroundImage = solidParts(
      ranges.map(r => [position(r.from) - HALF_SLOT, position(r.to) + HALF_SLOT]),
      thumb,
    );

    this.#root.setAttribute('aria-valuemax', String(Math.max(0, count - 1)));
    this.#root.setAttribute('aria-valuenow', String(index));
    this.#root.setAttribute('aria-valuetext', selected == null ? '' : formatTime(selected) + (loading ? ', betöltés' : ''));
    this.#startLabel.textContent = start == null ? '' : formatTime(start);
    this.#endLabel.textContent = start == null ? '' : formatTime(start + SPAN_MS);
  }

  #timeAt(clientX) {
    const rect = this.#root.getBoundingClientRect();
    const position = (clientX - rect.left - THUMB_PX / 2) / (rect.width - THUMB_PX);
    return this.#start + clamp01(position) * SPAN_MS;
  }

  #onPointerDown(e) {
    if (e.button !== 0 || this.#start == null) return;
    e.preventDefault();
    if (e.pointerType === 'mouse') this.#root.focus({ preventScroll: true });
    this.#pointerId = e.pointerId;
    this.#root.setPointerCapture(e.pointerId);
    this.#onSeek(this.#timeAt(e.clientX));
  }

  #onPointerMove(e) {
    if (e.pointerId === this.#pointerId) this.#onSeek(this.#timeAt(e.clientX));
  }

  #onPointerEnd(e) {
    if (e.pointerId !== this.#pointerId) return;
    this.#pointerId = null;
    this.#onSeekEnd();
  }
}

/**
 * Background for the solid parts of the bar: each [from, to] stretch (0–1) is blue up to the thumb
 * and grey after it; everything else is transparent, so the dashed layer below shows through.
 */
function solidParts(stretches, thumb) {
  const stops = [];
  for (const [from, to] of stretches.map(([a, b]) => [clamp01(a), clamp01(b)])) {
    const split = Math.min(to, Math.max(from, thumb));
    if (split > from) stops.push(['var(--accent)', from, split]);
    if (to > split) stops.push(['var(--line)', split, to]);
  }
  if (!stops.length) return 'none';
  const colorStops = stops.flatMap(([color, from, to]) => [
    `transparent ${percent(from)}`, `${color} ${percent(from)}`, `${color} ${percent(to)}`, `transparent ${percent(to)}`,
  ]);
  return `linear-gradient(90deg, ${colorStops.join(', ')})`;
}
