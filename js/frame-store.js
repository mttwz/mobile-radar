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
 *  - loadHistory(slot) fetches that frame first, then fills the history between it and the loaded part.
 * Work only runs while the store is active (on screen); switching away pauses it.
 *
 * Events: 'frames' – frames or loaded ranges changed; 'status' – busy, progress or refreshedAt changed.
 */
export class FrameStore extends EventTarget {
  #frames = new Map();             // slot time -> { t, img }
  #settled = new Set();            // slots downloaded or known to be missing: never requested again
  #inFlight = new Set();           // slots being downloaded right now
  #wantFrom = Infinity;            // oldest slot the user asked to see
  #probePending = true;            // the newest frame still has to be looked up
  #priority = Promise.resolve();   // background downloads wait for the frame the user picked
  #active = false;
  #running = false;
  #rerun = false;

  newest = null;                   // time of the newest frame
  refreshedAt = 0;                 // when the newest frame was last looked up

  constructor(code) {
    super();
    this.code = code;
  }

  /** First slot of the 3-hour window. */
  get windowStart() {
    return this.newest - (WINDOW_FRAMES - 1) * STEP_MS;
  }

  /** All loaded frames, oldest first. There can be unloaded holes between them. */
  get frames() {
    return [...this.#frames.values()].sort((a, b) => a.t - b.t);
  }

  /** Stretches of slots that are loaded (or known to be missing), oldest first: the solid parts of the time bar. */
  get loadedRanges() {
    if (this.newest == null) return [];
    const ranges = [];
    let current = null;
    for (let t = this.windowStart; t <= this.newest; t += STEP_MS) {
      if (!this.#settled.has(t)) {
        current = null;
      } else if (current) {
        current.to = t;
      } else {
        current = { from: t, to: t };
        ranges.push(current);
      }
    }
    return ranges;
  }

  get busy() {
    return this.#running || this.#inFlight.size > 0;
  }

  /** How much of the requested range is loaded (or known to be missing). */
  get progress() {
    if (this.newest == null) return { done: 0, total: 0 };
    let done = 0;
    let total = 0;
    for (let t = this.newest; t >= this.#fillFrom(); t -= STEP_MS) {
      total++;
      if (this.#settled.has(t)) done++;
    }
    return { done, total };
  }

  /** When the next frame is normally published. Worked out from the clock, no request needed. */
  get nextFrameExpectedAt() {
    return this.newest == null ? Infinity : this.newest + STEP_MS + PUBLISH_DELAY_MS;
  }

  get failed() {
    return !this.busy && !this.#probePending && this.newest == null;
  }

  hasFrame(t) {
    return this.#frames.has(t);
  }

  /** Loaded, or known to be missing on the server. */
  isSettled(t) {
    return this.#settled.has(t);
  }

  setActive(active) {
    this.#active = active;
    if (active && (this.#probePending || this.#nextPendingSlot() !== undefined)) this.#run();
  }

  refresh() {
    this.#probePending = true;
    this.#run();
  }

  /** Fetches the frame at `slot` right away, then fills the history from `fillFrom` up to the loaded part. */
  loadHistory(slot, fillFrom = slot) {
    if (this.newest == null || !this.#active || slot < this.windowStart) return;
    this.#wantFrom = Math.min(this.#wantFrom, Math.max(fillFrom, this.windowStart));
    this.#downloadFirst(slot);
    this.#run();
  }

  async #run() {
    if (!this.#active) return;
    if (this.#running) {
      this.#rerun = true;
      return;
    }
    this.#running = true;
    this.#emit('status');
    try {
      do {
        this.#rerun = false;
        if (this.#probePending) await this.#probeNewest();
        await this.#fillPending();
      } while (this.#rerun && this.#active);
    } finally {
      this.#running = false;
      this.#emit('status');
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
   * After a new frame is found the newest hour is filled. History loaded earlier stays requested
   * if it connects to that hour; otherwise only what's already loaded of it stays (as an island).
   */
  #showNewestHour(previous) {
    const hourStart = this.newest - (INITIAL_FRAMES - 1) * STEP_MS;
    const connects = previous != null && previous >= hourStart - STEP_MS;
    this.#wantFrom = connects ? Math.min(this.#wantFrom, hourStart) : hourStart;
  }

  /** Downloads the requested range in the background, a few at a time, after any frame the user picked. */
  async #fillPending() {
    await runPool(
      () => this.#reserveNextSlot(),
      DOWNLOAD_CONCURRENCY,
      async t => {
        await this.#priority;
        await this.#download(t);
      },
      () => this.#active,
    );
  }

  #fillFrom() {
    return Math.max(this.#wantFrom, this.windowStart);
  }

  /** Newest requested slot that isn't loaded, missing or already on its way. */
  #nextPendingSlot() {
    for (let t = this.newest; t >= this.#fillFrom(); t -= STEP_MS) {
      if (!this.#settled.has(t) && !this.#inFlight.has(t)) return t;
    }
    return undefined;
  }

  #reserveNextSlot() {
    const slot = this.newest == null ? undefined : this.#nextPendingSlot();
    if (slot !== undefined) this.#reserve(slot);
    return slot;
  }

  /** Starts the picked frame at once; background downloads that haven't started yet wait for it. */
  #downloadFirst(slot) {
    if (this.#settled.has(slot) || this.#inFlight.has(slot)) return;
    this.#reserve(slot);
    this.#priority = this.#download(slot);
  }

  #reserve(t) {
    this.#inFlight.add(t);
    this.#emit('status');
  }

  async #download(t) {
    try {
      if (!(await this.#fetch(t))) this.#markMissing(t);
    } finally {
      this.#inFlight.delete(t);
      this.#emit('status');
    }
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

  /** A failed slot is a gap on the server, unless we're offline (then it's tried again next time). */
  #markMissing(t) {
    if (!isOnline()) return;
    this.#settled.add(t);
    this.#emit('frames');
  }

  #dropOutsideWindow() {
    const start = this.windowStart;
    for (const t of this.#frames.keys()) if (t < start) this.#frames.delete(t);
    for (const t of this.#settled) if (t < start) this.#settled.delete(t);
  }

  #emit(type) {
    this.dispatchEvent(new Event(type));
  }
}
