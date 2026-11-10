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
 * Runs `worker` over `items` with at most `limit` running at once.
 * Stops starting new items as soon as `shouldContinue()` returns false.
 */
export async function runPool(items, limit, worker, shouldContinue = () => true) {
  let next = 0;
  const lane = async () => {
    while (next < items.length && shouldContinue()) await worker(items[next++]);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
}
