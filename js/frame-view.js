/**
 * Shows a frame by putting its own already-loaded <img> on top. The src is never changed, so no
 * browser (Safari included) re-requests or revalidates an image while scrubbing or playing.
 * Only the current frame and the previous one stay in the DOM; the previous one stays underneath
 * until the new one is painted, so there's no flicker.
 */
export class FrameView {
  #container;
  #current = null;
  #previous = null;

  constructor(container) {
    this.#container = container;
  }

  show(frame) {
    if (frame === this.#current) return;
    if (this.#previous && this.#previous !== frame) this.#previous.img.remove();
    this.#previous = this.#current;
    this.#previous?.img.classList.replace('on', 'prev');
    this.#current = frame;
    if (!frame) return;
    frame.img.classList.remove('prev');
    frame.img.classList.add('on');
    if (frame.img.parentNode !== this.#container) this.#container.append(frame.img);
  }

  clear() {
    this.#container.replaceChildren();
    this.#current = null;
    this.#previous = null;
  }
}
