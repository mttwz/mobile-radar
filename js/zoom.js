import { MAX_ZOOM } from './config.js';

const DOUBLE_TAP_ZOOM = 2.5;
const DOUBLE_TAP_MS = 320;
const DOUBLE_TAP_DISTANCE_PX = 30;
const TAP_MAX_MS = 300;
const TAP_MOVE_TOLERANCE_PX = 8;
const SNAP_BACK_BELOW = 1.05;            // a pinch released just above 1x springs back to 1x
const DBLCLICK_AFTER_TOUCH_MS = 1000;    // ignore the synthetic dblclick that follows a double-tap
const WHEEL_SPEED = 0.002;
const TRACKPAD_PINCH_SPEED = 0.01;       // trackpad pinch arrives as wheel + ctrlKey
const LINE_HEIGHT_PX = 16;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * Zoom and pan of the map. `content` (radar frames + layers) is transformed as one, so the
 * overlays stay aligned. Touch: pinch zooms, one finger pans while zoomed, double-tap toggles.
 * Mouse: wheel zooms at the cursor, drag pans, double-click toggles. At 1x a drag scrolls the page.
 */
export class ZoomController {
  #stage;
  #content;
  #resetButton;
  #scale = 1;
  #x = 0;
  #y = 0;
  #gesture = null;       // touch gesture in progress: { kind: 'pan' | 'pinch', … }
  #lastTap = null;
  #lastTouchAt = 0;
  #drag = null;          // mouse drag in progress
  #stageWidth = 0;

  constructor({ stage, content, resetButton }) {
    this.#stage = stage;
    this.#content = content;
    this.#resetButton = resetButton;
    resetButton.addEventListener('click', () => this.reset(true));
    this.#bindTouch();
    this.#bindMouse();
    this.#keepViewOnResize();
  }

  reset(animate = false) {
    this.#scale = 1;
    this.#x = 0;
    this.#y = 0;
    this.#apply(animate);
  }

  get #zoomed() {
    return this.#scale > 1;
  }

  #apply(animate = false) {
    const width = this.#stage.clientWidth;
    const height = this.#stage.clientHeight;
    this.#scale = clamp(this.#scale, 1, MAX_ZOOM);
    this.#x = clamp(this.#x, width - width * this.#scale, 0);
    this.#y = clamp(this.#y, height - height * this.#scale, 0);
    this.#content.classList.toggle('anim', animate);
    this.#content.style.transform = this.#zoomed
      ? `translate(${this.#x}px, ${this.#y}px) scale(${this.#scale})`
      : '';
    this.#stage.classList.toggle('zoomed', this.#zoomed);
    this.#resetButton.hidden = !this.#zoomed;
  }

  /** Zooms to `scale`, keeping the map point under `point` in place. */
  #zoomAt(point, scale, animate = false) {
    const next = clamp(scale, 1, MAX_ZOOM);
    this.#x = point.x - (point.x - this.#x) * next / this.#scale;
    this.#y = point.y - (point.y - this.#y) * next / this.#scale;
    this.#scale = next;
    this.#apply(animate);
  }

  #toggleAt(point) {
    if (this.#zoomed) this.reset(true);
    else this.#zoomAt(point, DOUBLE_TAP_ZOOM, true);
  }

  #toLocal(clientX, clientY) {
    const rect = this.#stage.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  }

  // ---------- touch ----------

  #bindTouch() {
    this.#stage.addEventListener('touchstart', e => this.#onTouchStart(e), { passive: false });
    this.#stage.addEventListener('touchmove', e => this.#onTouchMove(e), { passive: false });
    this.#stage.addEventListener('touchend', e => this.#onTouchEnd(e));
    this.#stage.addEventListener('touchcancel', () => { this.#gesture = null; });
  }

  #touchPoint(touch) {
    return this.#toLocal(touch.clientX, touch.clientY);
  }

  #startPan(touch, moved = false) {
    this.#gesture = { kind: 'pan', start: this.#touchPoint(touch), x: this.#x, y: this.#y, moved, at: Date.now() };
  }

  #startPinch(a, b) {
    const pa = this.#touchPoint(a);
    const pb = this.#touchPoint(b);
    this.#gesture = {
      kind: 'pinch', distance: distance(pa, pb) || 1, center: midpoint(pa, pb),
      scale: this.#scale, x: this.#x, y: this.#y,
    };
  }

  #onTouchStart(e) {
    this.#lastTouchAt = Date.now();
    if (e.target.closest('button')) return;
    if (e.touches.length >= 2) {
      e.preventDefault();
      this.#lastTap = null;
      this.#startPinch(e.touches[0], e.touches[1]);
    } else {
      this.#startPan(e.touches[0]);
    }
  }

  #onTouchMove(e) {
    const gesture = this.#gesture;
    if (!gesture) return;
    if (gesture.kind === 'pinch' && e.touches.length >= 2) {
      e.preventDefault();
      this.#pinchTo(gesture, this.#touchPoint(e.touches[0]), this.#touchPoint(e.touches[1]));
    } else if (gesture.kind === 'pan' && e.touches.length === 1) {
      const point = this.#touchPoint(e.touches[0]);
      if (distance(point, gesture.start) > TAP_MOVE_TOLERANCE_PX) gesture.moved = true;
      if (!this.#zoomed) return;                          // at 1x the page scrolls
      e.preventDefault();
      this.#x = gesture.x + point.x - gesture.start.x;
      this.#y = gesture.y + point.y - gesture.start.y;
      this.#apply();
    }
  }

  /** Scales by the change in finger distance, keeping the map point under the fingers' midpoint under it. */
  #pinchTo(gesture, a, b) {
    const center = midpoint(a, b);
    const scale = clamp(gesture.scale * distance(a, b) / gesture.distance, 1, MAX_ZOOM);
    this.#x = center.x - (gesture.center.x - gesture.x) * scale / gesture.scale;
    this.#y = center.y - (gesture.center.y - gesture.y) * scale / gesture.scale;
    this.#scale = scale;
    this.#apply();
  }

  #onTouchEnd(e) {
    this.#lastTouchAt = Date.now();
    const gesture = this.#gesture;
    if (!gesture) return;
    if (e.touches.length === 1) {                         // one finger left a pinch: keep panning
      this.#startPan(e.touches[0], true);
      return;
    }
    if (e.touches.length) return;
    this.#gesture = null;
    const isTap = gesture.kind === 'pan' && !gesture.moved && Date.now() - gesture.at < TAP_MAX_MS;
    if (isTap) this.#onTap(gesture.start, e);
    else this.#lastTap = null;
    if (this.#zoomed && this.#scale < SNAP_BACK_BELOW) this.reset(true);
  }

  #onTap(point, e) {
    const last = this.#lastTap;
    const isDoubleTap = last && Date.now() - last.at < DOUBLE_TAP_MS && distance(point, last.point) < DOUBLE_TAP_DISTANCE_PX;
    if (isDoubleTap) {
      e.preventDefault();
      this.#lastTap = null;
      this.#toggleAt(point);
    } else {
      this.#lastTap = { at: Date.now(), point };
    }
  }

  // ---------- mouse / trackpad ----------

  #bindMouse() {
    this.#stage.addEventListener('wheel', e => this.#onWheel(e), { passive: false });
    this.#stage.addEventListener('pointerdown', e => this.#onPointerDown(e));
    this.#stage.addEventListener('pointermove', e => this.#onPointerMove(e));
    this.#stage.addEventListener('pointerup', () => this.#endDrag());
    this.#stage.addEventListener('pointercancel', () => this.#endDrag());
    this.#stage.addEventListener('dblclick', e => this.#onDoubleClick(e));
  }

  #onWheel(e) {
    if (!this.#zoomed && e.deltaY > 0) return;           // zooming out at 1x: let the page scroll
    e.preventDefault();
    const delta = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * LINE_HEIGHT_PX : e.deltaY;
    const speed = e.ctrlKey ? TRACKPAD_PINCH_SPEED : WHEEL_SPEED;
    this.#zoomAt(this.#toLocal(e.clientX, e.clientY), this.#scale * Math.exp(-delta * speed));
  }

  #onPointerDown(e) {
    if (e.pointerType !== 'mouse' || e.button !== 0 || !this.#zoomed || e.target.closest('button')) return;
    this.#drag = { id: e.pointerId, clientX: e.clientX, clientY: e.clientY, x: this.#x, y: this.#y };
    this.#stage.setPointerCapture(e.pointerId);
    this.#stage.classList.add('dragging');
  }

  #onPointerMove(e) {
    const drag = this.#drag;
    if (!drag || e.pointerId !== drag.id) return;
    this.#x = drag.x + e.clientX - drag.clientX;
    this.#y = drag.y + e.clientY - drag.clientY;
    this.#apply();
  }

  #endDrag() {
    this.#drag = null;
    this.#stage.classList.remove('dragging');
  }

  #onDoubleClick(e) {
    if (Date.now() - this.#lastTouchAt < DBLCLICK_AFTER_TOUCH_MS || e.target.closest('button')) return;
    this.#toggleAt(this.#toLocal(e.clientX, e.clientY));
  }

  /** Keeps the zoomed view in place when the stage is resized (rotation, window resize). */
  #keepViewOnResize() {
    new ResizeObserver(() => {
      const width = this.#stage.clientWidth;
      if (this.#stageWidth && width && width !== this.#stageWidth && this.#zoomed) {
        const ratio = width / this.#stageWidth;
        this.#x *= ratio;
        this.#y *= ratio;
        this.#apply();
      }
      this.#stageWidth = width;
    }).observe(this.#stage);
  }
}
