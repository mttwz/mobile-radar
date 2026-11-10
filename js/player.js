import { NEWEST_FRAME_HOLD } from './config.js';

/** Which frame is on screen, and the playback loop. Emits 'change' whenever either changes. */
export class Player extends EventTarget {
  frames = [];
  index = 0;
  playing = false;
  #follow = true;          // stay on the newest frame when new ones arrive
  #timer = null;

  constructor(speedMs) {
    super();
    this.speedMs = speedMs;
  }

  get current() {
    return this.frames[this.index] ?? null;
  }

  get isNewest() {
    return this.index === this.frames.length - 1;
  }

  /** Replaces the frame list, keeping the same frame on screen (or the newest one, when following). */
  setFrames(frames) {
    const shownTime = this.current?.t;
    this.frames = frames;
    const found = frames.findIndex(f => f.t === shownTime);
    this.index = this.#follow || found < 0 ? Math.max(0, frames.length - 1) : found;
    this.#emit();
  }

  reset() {
    this.#halt();
    this.frames = [];
    this.index = 0;
    this.#follow = true;
    this.#emit();
  }

  goTo(index) {
    const wasPlaying = this.playing;
    this.#halt();
    if (!this.frames.length) return;
    const target = Math.min(this.frames.length - 1, Math.max(0, index));
    if (target === this.index && !wasPlaying) return;
    this.index = target;
    this.#follow = this.isNewest;
    this.#emit();
  }

  /** Goes to the frame closest to time t. */
  goToTime(t) {
    if (!this.frames.length) return;
    let closest = 0;
    this.frames.forEach((frame, i) => {
      if (Math.abs(frame.t - t) < Math.abs(this.frames[closest].t - t)) closest = i;
    });
    this.goTo(closest);
  }

  step(delta) {
    this.goTo(this.index + delta);
  }

  toggle() {
    if (this.playing) this.stop();
    else this.play();
  }

  /** Loops through the loaded frames, lingering on the newest one. */
  play() {
    if (this.frames.length < 2) return;
    clearTimeout(this.#timer);
    this.playing = true;
    this.#follow = false;
    this.#tick();
  }

  stop() {
    this.#halt();
    this.#emit();
  }

  setSpeed(ms) {
    this.speedMs = ms;
    if (this.playing) this.play();
  }

  #tick() {
    this.index = this.isNewest ? 0 : this.index + 1;
    this.#emit();
    const delay = this.speedMs * (this.isNewest ? NEWEST_FRAME_HOLD : 1);
    this.#timer = setTimeout(() => this.#tick(), delay);
  }

  /** Stops playback without emitting. */
  #halt() {
    clearTimeout(this.#timer);
    this.#timer = null;
    if (this.playing) {
      this.playing = false;
      this.#follow = this.isNewest;
    }
  }

  #emit() {
    this.dispatchEvent(new Event('change'));
  }
}
