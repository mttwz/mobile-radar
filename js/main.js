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
let seekTarget = null;             // time scrubbed to while older frames are still loading

const player = new Player(prefs.speed);
const frameView = new FrameView(dom.frames);
const zoom = new ZoomController({ stage: dom.stage, content: byId('zoomContent'), resetButton: byId('zoomReset') });
const timeline = new Timeline(dom.timeline, {
  startLabel: byId('timelineStart'),
  endLabel: byId('timelineEnd'),
  onSeek: seekTo,
});

// ---------- products ----------

function currentProduct() {
  return productFor(findRegion(prefs.region), prefs.hd);
}

function storeFor(code) {
  if (!stores.has(code)) {
    const created = new FrameStore(code);
    created.addEventListener('frames', () => { if (created === store) onFramesChanged(); });
    created.addEventListener('status', () => { if (created === store) onStatusChanged(); });
    stores.set(code, created);
  }
  return stores.get(code);
}

/** Shows the current region / HD product. Its images are only fetched the first time it's shown. */
function showProduct() {
  const product = currentProduct();
  store?.setActive(false);
  store = storeFor(product.code);
  seekTarget = null;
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

function onFramesChanged() {
  player.setFrames(store.frames);
  if (seekTarget != null) player.goToTime(seekTarget);
}

function onStatusChanged() {
  if (!store.busy) seekTarget = null;
  renderStatus();
}

// ---------- navigation ----------

/** Timeline tap/drag. Scrubbing into the dashed (not loaded) part loads history back to that point. */
function seekTo(t) {
  const slot = Math.round(t / STEP_MS) * STEP_MS;          // the frame the user pointed at
  const intoUnloaded = store.hasOlder && slot < store.loadedFrom;
  seekTarget = intoUnloaded ? slot : null;
  if (intoUnloaded) store.loadFrom(slot);
  player.goToTime(slot);
}

/** Previous frame; at the oldest loaded one, loads one more hour of history and steps into it. */
function stepBack() {
  const atOldest = player.current && player.index === 0;
  if (atOldest && store.hasOlder) {
    seekTarget = player.current.t - STEP_MS;
    store.loadFrom(player.current.t - INITIAL_FRAMES * STEP_MS);
    return;
  }
  seekTarget = null;
  player.step(-1);
}

function stepForward() {
  seekTarget = null;
  player.step(1);
}

function togglePlay() {
  seekTarget = null;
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
  frameView.show(player.current);
  timeline.render({
    start: store?.newest == null ? null : store.windowStart,
    loadedFrom: store?.loadedFrom ?? null,
    frames: player.frames,
    index: player.index,
  });
  renderTimeReadout(dom.readout, player.current, player.isNewest);
  renderPlayButton(dom.play, player.playing);
}

function renderStatus() {
  renderRefreshButton(dom.refresh, store);
  renderStageStatus(dom.status, store);
}

function renderClock() {
  renderTimeReadout(dom.readout, player.current, player.isNewest);
  renderRefreshButton(dom.refresh, store);
}

// ---------- start ----------

player.addEventListener('change', renderFrame);
dom.play.button.addEventListener('click', togglePlay);
dom.previousButton.addEventListener('click', stepBack);
dom.nextButton.addEventListener('click', stepForward);
dom.hd.button.addEventListener('click', toggleHd);
dom.refresh.button.addEventListener('click', refresh);
bindKeyboard({
  timeline: dom.timeline,
  onStep: delta => (delta < 0 ? stepBack() : stepForward()),
  onFirst: () => player.goTo(0),
  onLast: () => player.goTo(player.frames.length - 1),
  onTogglePlay: togglePlay,
});
setInterval(renderClock, CLOCK_TICK_MS);
document.addEventListener('visibilitychange', () => { if (!document.hidden) renderClock(); });

preventPageZoom();
renderSpeedPicker(dom.speedPicker, SPEEDS, prefs.speed, selectSpeed);
showProduct();
