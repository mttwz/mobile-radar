import { STEP_MS, WINDOW_FRAMES } from './config.js';
import { formatTime } from './time.js';

const SPAN_MS = (WINDOW_FRAMES - 1) * STEP_MS;
const THUMB_PX = 26;

/**
 * The time bar. It always spans the whole 3-hour window; the part that isn't loaded yet is dashed.
 * Tapping or dragging anywhere on it calls onSeek(time).
 */
export class Timeline {
  #root;
  #startLabel;
  #endLabel;
  #onSeek;
  #start = null;          // time at the left end of the bar
  #pointerId = null;

  constructor(root, { startLabel, endLabel, onSeek }) {
    this.#root = root;
    this.#startLabel = startLabel;
    this.#endLabel = endLabel;
    this.#onSeek = onSeek;
    root.addEventListener('pointerdown', e => this.#onPointerDown(e));
    root.addEventListener('pointermove', e => this.#onPointerMove(e));
    root.addEventListener('pointerup', e => this.#onPointerEnd(e));
    root.addEventListener('pointercancel', e => this.#onPointerEnd(e));
  }

  /**
   * @param {object} view
   * @param {number|null} view.start       time at the left end (null while nothing is loaded)
   * @param {number|null} view.loadedFrom  where the loaded part begins
   * @param {Array} view.frames            loaded frames, oldest first
   * @param {number} view.index            index of the frame on screen
   */
  render({ start, loadedFrom, frames, index }) {
    this.#start = start;
    const current = frames[index];
    const position = t => (start == null || t == null ? 1 : Math.min(1, Math.max(0, (t - start) / SPAN_MS)));

    this.#root.style.setProperty('--loaded', position(loadedFrom));
    this.#root.style.setProperty('--p', position(current?.t));
    this.#root.setAttribute('aria-valuemax', String(Math.max(0, frames.length - 1)));
    this.#root.setAttribute('aria-valuenow', String(index));
    this.#root.setAttribute('aria-valuetext', current ? formatTime(current.t) : '');
    this.#startLabel.textContent = start == null ? '' : formatTime(start);
    this.#endLabel.textContent = start == null ? '' : formatTime(start + SPAN_MS);
  }

  #timeAt(clientX) {
    const rect = this.#root.getBoundingClientRect();
    const position = (clientX - rect.left - THUMB_PX / 2) / (rect.width - THUMB_PX);
    return this.#start + Math.min(1, Math.max(0, position)) * SPAN_MS;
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
    if (e.pointerId === this.#pointerId) this.#pointerId = null;
  }
}
