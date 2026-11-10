(() => {
  // Images are fetched only on page load, on the first view of a region / HD, or on a refresh tap.
  // Nothing is fetched automatically after that.
  const BASE = 'https://met.hu';
  const STEP = 5 * 60 * 1000;                    // radar frames every 5 minutes
  const MAX_FRAMES = 36;                         // same as the original page (3 hours)
  // A frame is published ~4m50s after its slot time (slot 13:00 -> file appears 13:04:52 UTC).
  const MIN_AGE = 4.5 * 60 * 1000;               // never probe a slot younger than this, it can't exist yet
  const GAP_AGE = 15 * 60 * 1000;                // a slot still missing at this age is a real gap
  const ANCHOR_PROBES = 12;                      // look back at most 1 hour for the newest frame
  const CONCURRENCY = 4;                         // parallel image downloads
  const MAX_ZOOM = 6;

  // Products as on met.hu. `layer` = map-layer set id, `hd` = 1920x1080 variant.
  const REGIONS = [
    { id: 'W', label: 'Országos',    code: 'RccW', hd: 'RccV', layer: '1', name: 'csapadékintenzitás' },
    { id: 'E', label: 'Északnyugat', code: 'RccE', layer: '5', name: 'csapadékintenzitás' },
    { id: 'F', label: 'Délnyugat',   code: 'RccF', layer: '6', name: 'csapadékintenzitás' },
    { id: 'H', label: 'Északkelet',  code: 'RccH', layer: '8', name: 'csapadékintenzitás' },
    { id: 'G', label: 'Délkelet',    code: 'RccG', layer: '7', name: 'csapadékintenzitás' },
    { id: 'c', label: 'CMAX',        code: 'Rccc', hd: 'RccC', layer: '1', name: 'max. reflektivitás' },
  ];
  const LAYERS = [
    { key: 'relief',     hd: 'KmHD_varosok',    label: 'Települések' },
    { key: 'boundaries', hd: 'KmHD_jarasok',    label: 'Járások' },
    { key: 'freeways',   hd: 'KmHD_autopalyak', label: 'Autópályák' },
    { key: 'borders',    hd: 'KmHD_megyek',     label: 'Vármegyék' },
  ];
  const SPEEDS = [ { label: 'Lassú', ms: 1000 }, { label: 'Közepes', ms: 500 }, { label: 'Gyors', ms: 250 } ];

  const store = {
    get(k, d) { try { const v = localStorage.getItem('radar.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('radar.' + k, JSON.stringify(v)); } catch {} },
  };

  const state = {
    region: store.get('region', 'W'),
    hd: store.get('hd', false),
    speed: store.get('speed', 500),
    layers: store.get('layers', {}),
    frames: [], idx: 0, follow: true, shown: null, prev: null,
    playing: false, timer: null,
  };
  if (!REGIONS.some(r => r.id === state.region)) state.region = 'W';

  const $ = id => document.getElementById(id);
  const el = {
    tabs: $('tabs'), stage: $('stage'), zoom: $('zoom'), zoomReset: $('zoomReset'),
    frames: $('frames'), layers: $('layers'), progress: $('progress'), msg: $('msg'),
    tLocal: $('tLocal'), tSub: $('tSub'), tAge: $('tAge'), slider: $('slider'), tFirst: $('tFirst'), tLast: $('tLast'),
    prev: $('prevBtn'), play: $('playBtn'), next: $('nextBtn'), icoPlay: $('icoPlay'), icoPause: $('icoPause'),
    speed: $('speed'), layerGroup: $('layerGroup'), layerChips: $('layerChips'), hdGroup: $('hdGroup'), hdBtn: $('hdBtn'),
    refresh: $('refreshBtn'), refreshedAt: $('refreshedAt'), productName: $('productName'),
  };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // ---------- time helpers ----------
  const pad = n => String(n).padStart(2, '0');
  const stamp = ms => { const d = new Date(ms);
    return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}_${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}`; };
  const TZ = 'Europe/Budapest';
  const fmtHM = new Intl.DateTimeFormat('hu-HU', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
  const fmtDay = new Intl.DateTimeFormat('hu-HU', { timeZone: TZ, month: 'short', day: 'numeric', weekday: 'short' });
  const utcHM = ms => { const d = new Date(ms); return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };
  function ago(ms) {
    const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
    if (m < 1) return 'most';
    if (m < 60) return `${m} perce`;
    const h = Math.floor(m / 60), r = m % 60;
    return r ? `${h} ó ${r} perce` : `${h} órája`;
  }

  // ---------- data ----------
  const region = () => REGIONS.find(r => r.id === state.region);
  const useHd = () => state.hd && !!region().hd;
  const code = () => useHd() ? region().hd : region().code;
  const urlFor = (c, t) => `${BASE}/img/${c}/${c}${stamp(t)}.jpg`;
  const loadImg = url => new Promise(res => {
    const i = new Image();
    i.alt = ''; i.draggable = false;
    i.decoding = 'async';
    i.referrerPolicy = 'no-referrer';
    i.onload = () => res(i);
    i.onerror = () => res(null);
    i.src = url;
  });

  // In-memory cache per product code (region / HD): each is fetched once, then only on a refresh tap.
  // `tried` = slots already downloaded or known to be missing, never requested again.
  // `dirty` = its load hasn't finished yet (never started, or interrupted by switching away).
  const cache = new Map();
  function entry(c) {
    if (!cache.has(c)) cache.set(c, { code: c, frames: new Map(), tried: new Set(), newest: null,
                                      busy: false, rerun: false, dirty: true, checkedAt: 0 });
    return cache.get(c);
  }

  function addFrame(e, f) {
    e.frames.set(f.t, f); e.tried.add(f.t);
    if (e.newest == null || f.t > e.newest) e.newest = f.t;
    const oldest = e.newest - (MAX_FRAMES - 1) * STEP;
    for (const [t, old] of e.frames) if (t < oldest) { e.frames.delete(t); old.img.remove(); }
    for (const t of e.tried) if (t < oldest) e.tried.delete(t);
    if (e.code === code()) setFrames([...e.frames.values()]);
  }

  async function fetchFrame(e, t) {
    const img = await loadImg(urlFor(e.code, t));
    if (img) addFrame(e, { t, url: img.src, img });
    return !!img;
  }

  // One update = find the newest frame (newest slot first, one request at a time),
  // then fill the 36-frame window with whatever hasn't been fetched yet.
  async function update(e) {
    const active = () => e.code === code();
    const top = Math.floor((Date.now() - MIN_AGE) / STEP) * STEP;
    const bottom = Math.max(e.newest == null ? -Infinity : e.newest + STEP, top - (ANCHOR_PROBES - 1) * STEP);
    if (!e.frames.size && top >= bottom) setProgress(0.03);
    for (let t = top; t >= bottom && active(); t -= STEP) {
      if (e.tried.has(t)) continue;
      if (await fetchFrame(e, t)) break;
      if (Date.now() - t > GAP_AGE && navigator.onLine !== false) e.tried.add(t);
    }
    if (e.newest == null || !active()) return;

    const todo = [];
    for (let k = 0; k < MAX_FRAMES; k++) { const t = e.newest - k * STEP; if (!e.tried.has(t)) todo.push(t); }
    if (!todo.length) return;
    const show = todo.length > 2;
    let i = 0, done = 0;
    const worker = async () => {
      while (i < todo.length && active()) {        // stop early if the user switched product
        const t = todo[i++];
        if (!(await fetchFrame(e, t)) && navigator.onLine !== false) e.tried.add(t);
        if (show && active()) setProgress(++done / todo.length);
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, todo.length) }, worker));
  }

  // Fetch what's missing or new for a product. Only called on page load, on the first view of a
  // product (or one whose load was interrupted), and from the refresh button.
  async function load(e) {
    if (e.busy) { e.rerun = true; return; }       // switched back mid-load: finish the window
    e.busy = true; e.dirty = true;
    el.refresh.classList.add('spin');
    try { do { e.rerun = false; await update(e); } while (e.rerun && e.code === code()); }
    finally { e.busy = false; }
    if (e.code !== code()) return;                // switched away mid-load: stays dirty, resumes when shown again
    e.dirty = false; e.checkedAt = Date.now();
    el.refresh.classList.remove('spin');
    setProgress(1);
    renderRefreshed();
    if (e.newest == null) showError();
  }

  function showError() {
    el.msg.textContent = 'Nem sikerült betölteni a radarképeket. Ellenőrizd a kapcsolatot, majd frissíts a ↻ gombbal.';
    el.msg.hidden = false;
  }

  // Switch to the current region/HD product: show its cached frames; fetch only if it was never loaded.
  function activate() {
    stop(); resetZoom();
    const e = entry(code());
    state.frames = []; state.idx = 0; state.follow = true;
    el.frames.replaceChildren(); state.shown = state.prev = null;
    el.msg.hidden = true;
    setProgress(1);
    el.refresh.classList.toggle('spin', e.busy);
    renderRefreshed();
    setFrames([...e.frames.values()]);
    if (e.dirty || e.busy) load(e);
    else if (e.newest == null) showError();
  }

  function setFrames(list) {
    const curT = state.frames[state.idx]?.t;
    state.frames = list.sort((a, b) => a.t - b.t).slice(-MAX_FRAMES);
    const last = state.frames.length - 1;
    if (state.follow || curT == null) state.idx = Math.max(0, last);
    else { const j = state.frames.findIndex(f => f.t === curT); state.idx = j < 0 ? Math.max(0, last) : j; }
    if (last >= 0) el.msg.hidden = true;
    el.tFirst.textContent = last >= 0 ? fmtHM.format(state.frames[0].t) : '';
    el.tLast.textContent = last >= 0 ? fmtHM.format(state.frames[last].t) : '';
    render();
  }

  // time of the last completed fetch for the current view, shown next to the refresh arrow
  function renderRefreshed() {
    const t = entry(code()).checkedAt;
    el.refreshedAt.textContent = t ? fmtHM.format(t) : '';
    const label = t ? `Frissítés (utoljára ${fmtHM.format(t)})` : 'Frissítés';
    el.refresh.setAttribute('aria-label', label);
    el.refresh.title = label;
  }

  // ---------- rendering ----------
  function setProgress(p) {
    el.progress.style.width = (p * 100).toFixed(1) + '%';
    el.progress.style.opacity = p >= 1 ? '0' : '1';
  }

  // Show a frame by making its own loaded <img> visible. No src is ever changed, so no browser
  // (Safari included) re-requests or revalidates an image while scrubbing or playing.
  function render() {
    const f = state.frames[state.idx] || null;
    if (f !== state.shown) {
      state.prev?.img.classList.remove('prev');
      state.prev = state.shown;
      state.prev?.img.classList.replace('on', 'prev');
      if (f) {
        if (f.img.parentNode !== el.frames) el.frames.appendChild(f.img);
        f.img.classList.remove('prev');
        f.img.classList.add('on');
      }
      state.shown = f;
    }
    renderSlider();
    renderTime();
  }

  function renderSlider() {
    const last = state.frames.length - 1, f = state.frames[state.idx];
    el.slider.style.setProperty('--p', last > 0 ? state.idx / last : 1);
    el.slider.setAttribute('aria-valuemax', String(Math.max(0, last)));
    el.slider.setAttribute('aria-valuenow', String(state.idx));
    el.slider.setAttribute('aria-valuetext', f ? fmtHM.format(f.t) : '');
  }

  function renderTime() {
    const f = state.frames[state.idx];
    if (!f) { el.tLocal.textContent = '--:--'; el.tSub.textContent = 'betöltés…'; el.tAge.hidden = true; return; }
    el.tLocal.textContent = fmtHM.format(f.t);
    el.tSub.textContent = `${fmtDay.format(f.t)} · ${utcHM(f.t)} UTC`;
    const isLast = state.idx === state.frames.length - 1;
    el.tAge.hidden = false;
    el.tAge.textContent = isLast ? `legfrissebb · ${ago(f.t)}` : ago(f.t);
    el.tAge.classList.toggle('live', isLast);
  }

  function renderTabs() {
    el.tabs.innerHTML = '';
    for (const r of REGIONS) {
      const b = document.createElement('button');
      b.className = 'tab'; b.setAttribute('role', 'tab'); b.textContent = r.label;
      b.setAttribute('aria-selected', String(r.id === state.region));
      b.onclick = () => {
        if (r.id === state.region) return;
        state.region = r.id; store.set('region', r.id);
        renderTabs(); renderOptions(); activate();
      };
      el.tabs.appendChild(b);
      if (r.id === state.region) requestAnimationFrame(() => b.scrollIntoView({ inline: 'nearest', block: 'nearest' }));
    }
    el.productName.textContent = region().name;
  }

  function renderSpeed() {
    el.speed.innerHTML = '';
    for (const s of SPEEDS) {
      const b = document.createElement('button');
      b.setAttribute('role', 'radio'); b.textContent = s.label;
      b.setAttribute('aria-checked', String(s.ms === state.speed));
      b.onclick = () => { state.speed = s.ms; store.set('speed', s.ms); renderSpeed(); if (state.playing) play(); };
      el.speed.appendChild(b);
    }
  }

  function renderOptions() {
    const r = region();
    el.hdGroup.hidden = !r.hd;
    el.hdBtn.setAttribute('aria-pressed', String(useHd()));
    el.stage.style.setProperty('--ar', useHd() ? '16/9' : '4/3');

    el.layerChips.innerHTML = '';
    for (const L of LAYERS) {
      const b = document.createElement('button');
      b.className = 'chip'; b.textContent = L.label;
      b.setAttribute('aria-pressed', String(!!state.layers[L.key]));
      b.onclick = () => { state.layers[L.key] = !state.layers[L.key]; store.set('layers', state.layers); renderOptions(); };
      el.layerChips.appendChild(b);
    }
    el.layers.innerHTML = '';
    for (const L of LAYERS) {
      if (!state.layers[L.key]) continue;
      const img = document.createElement('img');
      img.alt = ''; img.referrerPolicy = 'no-referrer';
      img.src = useHd() ? `${BASE}/images/layers/hd/${L.hd}.png` : `${BASE}/images/layers/normal/${L.key}_${r.layer}.png`;
      el.layers.appendChild(img);
    }
  }

  // ---------- playback ----------
  function tick() {
    const last = state.frames.length - 1;
    state.idx = state.idx >= last ? 0 : state.idx + 1;
    render();
    state.timer = setTimeout(tick, state.speed * (state.idx === last ? 4 : 1));   // pause on newest frame
  }
  function play() {
    if (state.frames.length < 2) return;
    clearTimeout(state.timer);
    state.playing = true; state.follow = false;
    updatePlayBtn(); tick();
  }
  function stop() {
    clearTimeout(state.timer); state.timer = null;
    if (state.playing) { state.playing = false; state.follow = state.idx === state.frames.length - 1; }
    updatePlayBtn();
  }
  function updatePlayBtn() {
    el.icoPlay.style.display = state.playing ? 'none' : '';
    el.icoPause.style.display = state.playing ? '' : 'none';
    el.play.setAttribute('aria-label', state.playing ? 'Szünet' : 'Lejátszás');
  }
  function goTo(i) {
    stop();
    const last = state.frames.length - 1;
    if (last < 0) return;
    state.idx = clamp(i, 0, last);
    state.follow = state.idx === last;
    render();
  }

  // ---------- time bar: tap anywhere to jump, drag to scrub ----------
  const THUMB = 26;
  function idxAt(clientX) {
    const r = el.slider.getBoundingClientRect();
    const p = clamp((clientX - r.left - THUMB / 2) / (r.width - THUMB), 0, 1);
    return Math.round(p * (state.frames.length - 1));
  }
  let scrubId = null;
  el.slider.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !state.frames.length) return;
    e.preventDefault();
    if (e.pointerType === 'mouse') el.slider.focus({ preventScroll: true });
    scrubId = e.pointerId;
    el.slider.setPointerCapture(e.pointerId);
    goTo(idxAt(e.clientX));
  });
  el.slider.addEventListener('pointermove', e => {
    if (e.pointerId !== scrubId) return;
    const i = idxAt(e.clientX);
    if (i !== state.idx) goTo(i);
  });
  const endScrub = e => { if (e.pointerId === scrubId) scrubId = null; };
  el.slider.addEventListener('pointerup', endScrub);
  el.slider.addEventListener('pointercancel', endScrub);

  // ---------- zoom & pan on the map ----------
  const z = { s: 1, x: 0, y: 0 };
  function applyZoom(anim) {
    const W = el.stage.clientWidth, H = el.stage.clientHeight;
    z.s = clamp(z.s, 1, MAX_ZOOM);
    z.x = clamp(z.x, W - W * z.s, 0);
    z.y = clamp(z.y, H - H * z.s, 0);
    el.zoom.classList.toggle('anim', !!anim);
    el.zoom.style.transform = z.s === 1 ? '' : `translate(${z.x}px, ${z.y}px) scale(${z.s})`;
    el.stage.classList.toggle('zoomed', z.s > 1);
    el.zoomReset.hidden = z.s === 1;
  }
  function zoomAt(p, s, anim) {        // zoom to scale s keeping the map point under p in place
    s = clamp(s, 1, MAX_ZOOM);
    z.x = p.x - (p.x - z.x) * s / z.s;
    z.y = p.y - (p.y - z.y) * s / z.s;
    z.s = s;
    applyZoom(anim);
  }
  function resetZoom(anim) { z.s = 1; z.x = 0; z.y = 0; applyZoom(anim); }
  const toggleZoom = p => z.s > 1 ? resetZoom(true) : zoomAt(p, 2.5, true);
  const local = (cx, cy) => { const r = el.stage.getBoundingClientRect(); return { x: cx - r.left, y: cy - r.top }; };

  // touch: pinch = zoom, one finger = pan (only while zoomed, otherwise the page scrolls), double-tap = toggle
  let g = null, lastTap = null, lastTouch = 0;
  const tdist = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  const tmid = (a, b) => local((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
  const startPan = t => { g = { pan: true, p0: local(t.clientX, t.clientY), x0: z.x, y0: z.y, moved: false, at: Date.now() }; };
  const startPinch = (a, b) => { g = { pinch: true, d0: tdist(a, b) || 1, m0: tmid(a, b), s0: z.s, x0: z.x, y0: z.y }; };

  el.stage.addEventListener('touchstart', e => {
    lastTouch = Date.now();
    if (e.target.closest('button')) return;
    if (e.touches.length >= 2) { e.preventDefault(); startPinch(e.touches[0], e.touches[1]); lastTap = null; }
    else startPan(e.touches[0]);
  }, { passive: false });

  el.stage.addEventListener('touchmove', e => {
    if (!g) return;
    if (g.pinch && e.touches.length >= 2) {
      e.preventDefault();
      const [a, b] = e.touches, m = tmid(a, b);
      const s = clamp(g.s0 * tdist(a, b) / g.d0, 1, MAX_ZOOM);
      z.x = m.x - (g.m0.x - g.x0) * s / g.s0;
      z.y = m.y - (g.m0.y - g.y0) * s / g.s0;
      z.s = s;
      applyZoom();
    } else if (g.pan && e.touches.length === 1) {
      const p = local(e.touches[0].clientX, e.touches[0].clientY);
      if (Math.hypot(p.x - g.p0.x, p.y - g.p0.y) > 8) g.moved = true;
      if (z.s > 1) { e.preventDefault(); z.x = g.x0 + p.x - g.p0.x; z.y = g.y0 + p.y - g.p0.y; applyZoom(); }
    }
  }, { passive: false });

  el.stage.addEventListener('touchend', e => {
    lastTouch = Date.now();
    if (!g) return;
    if (e.touches.length === 1) { startPan(e.touches[0]); g.moved = true; return; }   // pinch -> keep panning
    if (e.touches.length) return;
    if (g.pan && !g.moved && Date.now() - g.at < 300) {
      const p = g.p0;
      if (lastTap && Date.now() - lastTap.at < 320 && Math.hypot(p.x - lastTap.p.x, p.y - lastTap.p.y) < 30) {
        e.preventDefault(); lastTap = null; toggleZoom(p);
      } else lastTap = { at: Date.now(), p };
    } else lastTap = null;
    g = null;
    if (z.s > 1 && z.s < 1.05) resetZoom(true);
  });
  el.stage.addEventListener('touchcancel', () => { g = null; });

  // mouse / trackpad: wheel = zoom at cursor, drag = pan, double-click = toggle
  el.stage.addEventListener('wheel', e => {
    if (z.s === 1 && e.deltaY > 0) return;            // zooming out at 1x: let the page scroll
    e.preventDefault();
    const d = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    zoomAt(local(e.clientX, e.clientY), z.s * Math.exp(-d * (e.ctrlKey ? 0.01 : 0.002)));
  }, { passive: false });
  let drag = null;
  el.stage.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || z.s === 1 || e.target.closest('button')) return;
    drag = { id: e.pointerId, cx: e.clientX, cy: e.clientY, x0: z.x, y0: z.y };
    el.stage.setPointerCapture(e.pointerId);
    el.stage.classList.add('dragging');
  });
  el.stage.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    z.x = drag.x0 + e.clientX - drag.cx; z.y = drag.y0 + e.clientY - drag.cy;
    applyZoom();
  });
  const endDrag = () => { drag = null; el.stage.classList.remove('dragging'); };
  el.stage.addEventListener('pointerup', endDrag);
  el.stage.addEventListener('pointercancel', endDrag);
  el.stage.addEventListener('dblclick', e => {
    if (Date.now() - lastTouch < 1000 || e.target.closest('button')) return;
    toggleZoom(local(e.clientX, e.clientY));
  });
  el.zoomReset.onclick = () => resetZoom(true);

  // keep the zoomed view in place when the stage is resized (rotation, window resize)
  let stageW = 0;
  new ResizeObserver(() => {
    const W = el.stage.clientWidth;
    if (stageW && W && W !== stageW && z.s > 1) { const k = W / stageW; z.x *= k; z.y *= k; applyZoom(); }
    stageW = W;
  }).observe(el.stage);

  // ---------- no page zoom (iOS ignores user-scalable=no) ----------
  for (const t of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(t, e => e.preventDefault(), { passive: false });
  document.addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });

  // ---------- events ----------
  el.play.onclick = () => state.playing ? stop() : play();
  el.prev.onclick = () => goTo(state.idx - 1);
  el.next.onclick = () => goTo(state.idx + 1);
  el.hdBtn.onclick = () => { state.hd = !state.hd; store.set('hd', state.hd); renderOptions(); activate(); };
  el.refresh.onclick = () => { const e = entry(code()); if (!e.busy) load(e); };

  document.addEventListener('keydown', e => {
    if (e.target.closest('button') && e.key === ' ') return;
    if (e.key === 'ArrowLeft') goTo(state.idx - 1);
    else if (e.key === 'ArrowRight') goTo(state.idx + 1);
    else if (e.key === 'Home' && e.target === el.slider) { e.preventDefault(); goTo(0); }
    else if (e.key === 'End' && e.target === el.slider) { e.preventDefault(); goTo(state.frames.length - 1); }
    else if (e.key === ' ') { e.preventDefault(); state.playing ? stop() : play(); }
  });

  // only the "x perce" label ticks; nothing is fetched in the background
  setInterval(renderTime, 30 * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) renderTime(); });

  renderTabs(); renderSpeed(); renderOptions(); updatePlayBtn(); activate();
})();
