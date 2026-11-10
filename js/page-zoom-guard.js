/**
 * Blocks pinch zoom of the whole page on phones. Android respects the viewport meta;
 * iOS ignores user-scalable=no, so its gesture events and two-finger moves are cancelled here.
 * (The map has its own zoom, see zoom.js.)
 */
export function preventPageZoom() {
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(type, e => e.preventDefault(), { passive: false });
  }
  document.addEventListener('touchmove', e => {
    if (e.touches.length > 1) e.preventDefault();
  }, { passive: false });
}
