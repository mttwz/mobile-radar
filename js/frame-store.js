import {
  STEP_MS, WINDOW_FRAMES, INITIAL_FRAMES, PUBLISH_DELAY_MS, GAP_AGE_MS,
  NEWEST_PROBE_LIMIT, DOWNLOAD_CONCURRENCY,
} from './config.js';
import { latestPossibleSlot } from './time.js';
import { frameUrl } from './products.js';
import { loadImage, runPool } from './image-loader.js';

const isOnline = () => navigator.onLine !== false;

/**
 * The radar frames of one product (a region, or its HD variant). Every image is fetched at most once.
 *
 * Nothing is fetched on its own:
 *  - refresh() looks up the newest frame and fills the newest hour,
 *  - loadFrom(t) fills older history back to time t.
 * Work only runs while the store is active (on screen); switching away pauses it.
 *
 * Events: 'frames' – the visible frames changed; 'status' – busy, progress or refreshedAt changed.
 */
export class FrameStore extends EventTarget {
  #frames = new Map();     // slot time -> { t, img }
  #settled = new Set();    // slots downloaded or known to be missing: never requested again
  #wantFrom = Infinity;    // oldest slot the user asked to see
  #probePending = true;    // the newest frame still has to be looked up
  #active = false;
  #rerun = false;

  newest = null;           // time of the newest frame
  busy = false;
  progress = { done: 0, total: 0 };
  refreshedAt = 0;         // when the newest frame was last looked up

  constructor(code) {
    super();
    this.code = code;
  }

  /** First slot of the 3-hour window. */
  get windowStart() {
    return this.newest - (WINDOW_FRAMES - 1) * STEP_MS;
  }

  /** Oldest slot from which every slot up to the newest is settled: the solid part of the time bar. */
  get loadedFrom() {
    if (this.newest == null) return null;
    let t = this.newest;
    while (t - STEP_MS >= this.windowStart && this.#settled.has(t - STEP_MS)) t -= STEP_MS;
    return t;
  }

  /** The frames that can be shown, oldest first. */
  get frames() {
    const from = this.loadedFrom;
    if (from == null) return [];
    return [...this.#frames.values()].filter(f => f.t >= from).sort((a, b) => a.t - b.t);
  }

  /** Whether part of the 3-hour window isn't loaded yet. */
  get hasOlder() {
    return this.newest != null && this.loadedFrom > this.windowStart;
  }

  /** When the next frame is normally published. Worked out from the clock, no request needed. */
  get nextFrameExpectedAt() {
    return this.newest == null ? Infinity : this.newest + STEP_MS + PUBLISH_DELAY_MS;
  }

  get failed() {
    return !this.busy && !this.#probePending && this.newest == null;
  }

  setActive(active) {
    this.#active = active;
    if (active && (this.#probePending || this.#pendingSlots().length)) this.#run();
  }

  refresh() {
    this.#probePending = true;
    this.#run();
  }

  loadFrom(t) {
    if (this.newest == null) return;
    this.#wantFrom = Math.min(this.#wantFrom, Math.max(t, this.windowStart));
    this.#run();
  }

  async #run() {
    if (!this.#active) return;
    if (this.busy) {
      this.#rerun = true;
      return;
    }
    this.#setBusy(true);
    try {
      do {
        this.#rerun = false;
        if (this.#probePending) await this.#probeNewest();
        await this.#fillPending();
      } while (this.#rerun && this.#active);
    } finally {
      this.#setBusy(false);
    }
  }

  /** Looks for a frame newer than the newest one: newest slot first, one request at a time. */
  async #probeNewest() {
    const previous = this.newest;
    const top = latestPossibleSlot();
    const lowest = top - (NEWEST_PROBE_LIMIT - 1) * STEP_MS;
    const bottom = previous == null ? lowest : Math.max(lowest, previous + STEP_MS);
    for (let t = top; t >= bottom; t -= STEP_MS) {
      if (!this.#active) return;                   // interrupted: looked up again when shown
      if (this.#settled.has(t)) continue;
      if (await this.#fetch(t)) break;
      if (Date.now() - t > GAP_AGE_MS) this.#markMissing(t);   // younger ones may just not be out yet
    }
    this.#probePending = false;
    this.refreshedAt = Date.now();
    if (this.newest !== previous) this.#showNewestHour(previous);
    this.#emit('status');
  }

  /**
   * After a new frame is found the newest hour is filled. History loaded earlier stays in view
   * if it connects to that hour; otherwise it's hidden (but kept) until the user scrolls back.
   */
  #showNewestHour(previous) {
    const hourStart = this.newest - (INITIAL_FRAMES - 1) * STEP_MS;
    const connects = previous != null && previous >= hourStart - STEP_MS;
    this.#wantFrom = connects ? Math.min(this.#wantFrom, hourStart) : hourStart;
  }

  /** Downloads every slot from #wantFrom up to the newest that isn't settled yet, newest first. */
  async #fillPending() {
    const slots = this.#pendingSlots();
    if (!slots.length) return;
    let done = 0;
    this.#setProgress(done, slots.length);
    await runPool(slots, DOWNLOAD_CONCURRENCY, async t => {
      if (!(await this.#fetch(t))) {
        this.#markMissing(t);
        this.#emit('frames');                      // a gap can extend the loaded part
      }
      this.#setProgress(++done, slots.length);
    }, () => this.#active);
  }

  #pendingSlots() {
    if (this.newest == null) return [];
    const from = Math.max(this.#wantFrom, this.windowStart);
    const slots = [];
    for (let t = this.newest; t >= from; t -= STEP_MS) {
      if (!this.#settled.has(t)) slots.push(t);
    }
    return slots;
  }

  async #fetch(t) {
    const img = await loadImage(frameUrl(this.code, t));
    if (img) this.#addFrame({ t, img });
    return Boolean(img);
  }

  #addFrame(frame) {
    if (this.newest != null && frame.t < this.windowStart) return;   // arrived after the window moved on
    this.#frames.set(frame.t, frame);
    this.#settled.add(frame.t);
    if (this.newest == null || frame.t > this.newest) {
      this.newest = frame.t;
      this.#dropOutsideWindow();
    }
    this.#emit('frames');
  }

  /** A failed slot is a gap, unless we're offline (then it's tried again next time). */
  #markMissing(t) {
    if (isOnline()) this.#settled.add(t);
  }

  #dropOutsideWindow() {
    const start = this.windowStart;
    for (const t of this.#frames.keys()) if (t < start) this.#frames.delete(t);
    for (const t of this.#settled) if (t < start) this.#settled.delete(t);
  }

  #setBusy(busy) {
    this.busy = busy;
    this.#emit('status');
  }

  #setProgress(done, total) {
    this.progress = { done, total };
    this.#emit('status');
  }

  #emit(type) {
    this.dispatchEvent(new Event(type));
  }
}
