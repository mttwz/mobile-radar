/** Loads an image. Resolves with the element, or null if it doesn't exist (404) or fails to load. */
export function loadImage(url) {
  return new Promise(resolve => {
    const img = new Image();
    img.alt = '';
    img.draggable = false;
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/**
 * Runs `worker` on items taken one by one from `nextItem()`, with at most `limit` running at once.
 * Items are picked when a lane frees up, so the order can change while it runs.
 * Stops when `nextItem()` returns undefined or `shouldContinue()` returns false.
 */
export async function runPool(nextItem, limit, worker, shouldContinue = () => true) {
  const lane = async () => {
    while (shouldContinue()) {
      const item = nextItem();
      if (item === undefined) return;
      await worker(item);
    }
  };
  await Promise.all(Array.from({ length: limit }, lane));
}
