const MIN_BATCH_FOR_PROGRESS = 3;   // fetching just one or two images doesn't flash the bar
const SEARCHING_PROGRESS = 0.03;    // a sliver while the newest frame is being looked for

const ERROR_TEXT = 'Nem sikerült betölteni a radarképeket. Ellenőrizd a kapcsolatot, majd frissíts a ↻ gombbal.';

/** Thin progress bar on top of the map, and the error message when nothing could be loaded. */
export function renderStageStatus({ progress, message }, store) {
  const { done, total } = store.progress;
  let fraction = 1;
  if (store.busy && store.newest == null) fraction = SEARCHING_PROGRESS;
  else if (store.busy && total >= MIN_BATCH_FOR_PROGRESS) fraction = done / total;

  progress.style.width = `${(fraction * 100).toFixed(1)}%`;
  progress.style.opacity = fraction >= 1 ? '0' : '1';

  message.hidden = !store.failed;
  message.textContent = store.failed ? ERROR_TEXT : '';
}
