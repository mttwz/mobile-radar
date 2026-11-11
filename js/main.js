// Entry point: wires the stores, the player and the views together.
import { REGIONS, LAYERS, SPEEDS, STEP_MS, INITIAL_FRAMES } from './config.js';
import { loadPrefs, savePref } from './prefs.js';
import { findRegion, productFor } from './products.js';
import { FrameStore } from './frame-store.js';
import { Player } from './player.js';
import { FrameView } from './frame-view.js';
import { renderLayers } from './layer-view.js';
import { Timeline } from './timeline.js';
import { ZoomController } from './zoom.js';
import { preventPageZoom } from './page-zoom-guard.js';
import { bindKeyboard } from './keyboard.js';
import { renderRegionTabs, renderSpeedPicker, renderLayerPicker, renderHdToggle } from './ui/pickers.js';
import { renderTimeReadout } from './ui/time-readout.js';
import { renderRefreshButton } from './ui/refresh-button.js';
import { renderStageStatus } from './ui/stage-status.js';
import { renderPlayButton } from './ui/play-button.js';

const CLOCK_TICK_MS = 15 * 1000;   // re-renders the "x perce" texts, the new-frame dot and the stale colour
const REQUEST_DELAY_MS = 150;      // while dragging, a frame is requested once the finger rests this long

const byId = id => document.getElementById(id);
const dom = {
  productName: byId('productName'),
  regionTabs: byId('regionTabs'),
  refresh: { button: byId('refreshButton'), time: byId('refreshedAt') },
  stage: byId('stage'),
  frames: byId('frames'),
  layers: byId('layers'),
  status: { progress: byId('progress'), message: byId('stageMessage') },
  readout: { time: byId('frameTime'), detail: byId('frameDetail'), age: byId('frameAge') },
  timeline: byId('timeline'),
  play: { button: byId('playButton'), playIcon: byId('playIcon'), pauseIcon: byId('pauseIcon') },
  previousButton: byId('previousButton'),
  nextButton: byId('nextButton'),
  speedPicker: byId('speedPicker'),
  layerPicker: byId('layerPicker'),
  hd: { group: byId('hdGroup'), button: byId('hdButton') },
};

const prefs = loadPrefs();
const stores = new Map();          // product code -> FrameStore, kept for the whole visit
let store = null;                  // the store on screen
let pendingSlot = null;            // picked slot whose frame is still loading (map shows the nearest one, blurred)
let pendingRequest = null;         // { timer, send } – request waiting for the finger to rest
let fadeInNextFrame = false;       // the next frame shown is one the user waited for: cross-fade it in

const player = new Player(prefs.speed);
const frameView = new FrameView(dom.frames);
const zoom = new ZoomController({ stage: dom.stage, content: byId('zoomContent'), resetButton: byId('zoomReset') });
const timeline = new Timeline(dom.timeline, {
  startLabel: byId('timelineStart'),
  endLabel: byId('timelineEnd'),
  onSeek: t => pick(snapToSlot(t), { whileDragging: true }),
  onSeekEnd: sendPendingRequest,
});

const snapToSlot = t => Math.round(t / STEP_MS) * STEP_MS;
const inWindow = slot => store.newest != null && slot >= store.windowStart && slot <= store.newest;

// ---------- products ----------

function currentProduct() {
  return productFor(findRegion(prefs.region), prefs.hd);
}

function storeFor(code) {
  if (!stores.has(code)) {
    const created = new FrameStore(code);
    created.addEventListener('frames', () => { if (created === store) onFramesChanged(); });
    created.addEventListener('status', () => { if (created === store) renderStatus(); });
    stores.set(code, created);
  }
  return stores.get(code);
}

/** Shows the current region / HD product. Its images are only fetched the first time it's shown. */
function showProduct() {
  const product = currentProduct();
  store?.setActive(false);
  store = storeFor(product.code);
  clearPick();
  zoom.reset();
  frameView.clear();
  player.reset();
  dom.stage.style.setProperty('--ar', product.aspectRatio);
  renderRegionControls();
  renderLayerControls();
  player.setFrames(store.frames);
  renderStatus();
  store.setActive(true);
}

/** New frames (or newly known gaps): keep the player in sync and finish a pick that was waiting. */
function onFramesChanged() {
  player.setFrames(store.frames);
  if (pendingSlot == null || !store.isSettled(pendingSlot)) return;
  const slot = pendingSlot;
  fadeInNextFrame = store.hasFrame(slot);      // a gap on the server just shows the nearest frame
  pendingSlot = null;
  player.goToTime(slot);
  renderFrame();
}

// ---------- picking a time ----------

/**
 * Goes to `slot`. A loaded frame (or a known gap) shows at once. An unloaded one keeps the thumb and
 * time there, shows the nearest frame blurred, and requests the frame: right away, or – while
 * dragging – once the finger rests, so slots swiped past aren't requested.
 */
function pick(slot, { whileDragging = false, fillFrom = slot } = {}) {
  if (!inWindow(slot)) return;
  if (store.isSettled(slot)) {
    clearPick();
    player.goToTime(slot);
    renderFrame();
    return;
  }
  if (slot !== pendingSlot) {
    pendingSlot = slot;
    player.goToTime(slot);
    renderFrame();
  }
  const send = () => store.loadHistory(slot, fillFrom);
  cancelPendingRequest();
  if (whileDragging) pendingRequest = { timer: setTimeout(sendPendingRequest, REQUEST_DELAY_MS), send };
  else send();
}

function sendPendingRequest() {
  const request = pendingRequest;
  cancelPendingRequest();
  request?.send();
}

function cancelPendingRequest() {
  if (pendingRequest) clearTimeout(pendingRequest.timer);
  pendingRequest = null;
}

function clearPick() {
  cancelPendingRequest();
  pendingSlot = null;
}

/** One frame back or forward. Skips gaps on the server; going back into unloaded history also loads one more hour. */
function stepBy(delta) {
  const from = pendingSlot ?? player.current?.t;
  if (from == null) return;
  let slot = from + delta * STEP_MS;
  while (inWindow(slot) && store.isSettled(slot) && !store.hasFrame(slot)) slot += delta * STEP_MS;
  const fillFrom = delta < 0 ? slot - (INITIAL_FRAMES - 1) * STEP_MS : slot;
  pick(slot, { fillFrom });
}

function goToEnd(first) {
  clearPick();
  player.goTo(first ? 0 : player.frames.length - 1);
  renderFrame();
}

function togglePlay() {
  clearPick();
  player.toggle();
}

function refresh() {
  if (!store.busy) store.refresh();
}

// ---------- preferences ----------

function selectRegion(id) {
  prefs.region = id;
  savePref('region', id);
  showProduct();
}

function toggleHd() {
  prefs.hd = !prefs.hd;
  savePref('hd', prefs.hd);
  showProduct();
}

function toggleLayer(key) {
  prefs.layers = { ...prefs.layers, [key]: !prefs.layers[key] };
  savePref('layers', prefs.layers);
  renderLayerControls();
}

function selectSpeed(ms) {
  prefs.speed = ms;
  savePref('speed', ms);
  player.setSpeed(ms);
  renderSpeedPicker(dom.speedPicker, SPEEDS, prefs.speed, selectSpeed);
}

// ---------- rendering ----------

function renderRegionControls() {
  const region = findRegion(prefs.region);
  renderRegionTabs(dom.regionTabs, REGIONS, prefs.region, selectRegion);
  renderHdToggle(dom.hd, region, currentProduct().hd);
  dom.productName.textContent = region.name;
}

function renderLayerControls() {
  renderLayerPicker(dom.layerPicker, LAYERS, prefs.layers, toggleLayer);
  renderLayers(dom.layers, prefs.layers, currentProduct());
}

function renderFrame() {
  const frame = player.current;
  const waiting = pendingSlot != null;
  const selected = waiting ? pendingSlot : frame?.t ?? null;

  frameView.show(frame, { fadeIn: fadeInNextFrame });
  fadeInNextFrame = false;
  dom.stage.classList.toggle('waiting', waiting);   // blur + spinner, see style.css
  timeline.render({
    start: store?.newest == null ? null : store.windowStart,
    ranges: store?.loadedRanges ?? [],
    selected,
    loading: waiting,
    index: player.index,
    count: player.frames.length,
  });
  renderTimeReadout(dom.readout, { t: selected, isNewest: player.isNewest, loading: waiting });
  renderPlayButton(dom.play, player.playing);
}

function renderStatus() {
  renderRefreshButton(dom.refresh, store);
  renderStageStatus(dom.status, store);
}

function renderClock() {
  renderFrame();
  renderRefreshButton(dom.refresh, store);
}

// ---------- start ----------

player.addEventListener('change', renderFrame);
dom.play.button.addEventListener('click', togglePlay);
dom.previousButton.addEventListener('click', () => stepBy(-1));
dom.nextButton.addEventListener('click', () => stepBy(1));
dom.hd.button.addEventListener('click', toggleHd);
dom.refresh.button.addEventListener('click', refresh);
bindKeyboard({
  timeline: dom.timeline,
  onStep: stepBy,
  onFirst: () => goToEnd(true),
  onLast: () => goToEnd(false),
  onTogglePlay: togglePlay,
});
setInterval(renderClock, CLOCK_TICK_MS);
document.addEventListener('visibilitychange', () => { if (!document.hidden) renderClock(); });

preventPageZoom();
renderSpeedPicker(dom.speedPicker, SPEEDS, prefs.speed, selectSpeed);
showProduct();
