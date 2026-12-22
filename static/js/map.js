// "خريطة": Leaflet map, trip route, built-in GPS + turn-by-turn navigation, offline region download.
import { state, subscribe, commit, getTrip, setActive, hasCoords, dayColor } from './store.js';
import { t, getLang, locale } from './i18n.js';
import { h, icon, ic, toast, sheet, api, online, getConfig, debounce } from './ui.js';
import { router } from './router.js';
import { haversine, bearing, routeKey, fmtDist, fmtDur } from './geo.js';
import { stepText, stepAngle } from './navtext.js';
import * as offline from './offline.js';

let root, map = null, tileLayer = null, cfg = null;
let markers, routes, navLine, meMarker, meCircle;
let dayFilter = 'all';
let chipsEl, controlsEl, bannerEl, panelEl, emptyEl, locBtn;
let watchId = null, last = null, following = false, prevFix = null;
let pickResolve = null;
let nav = null;
const failedRoutes = new Set();

export function init(el) {
  root = el;
  chipsEl = h('div', { class: 'map-chips' });
  bannerEl = h('div', { class: 'pick-banner', hidden: true });
  panelEl = h('div', { class: 'nav-panel', hidden: true });
  emptyEl = h('div', { class: 'card map-empty', hidden: true });
  locBtn = h('button', { 'aria-label': t('myLocation'), 'aria-pressed': 'false', html: icon('locate'), onclick: toggleGps });
  controlsEl = h('div', { class: 'map-controls' },
    h('button', { 'aria-label': 'zoom in', text: '+', onclick: () => map?.zoomIn() }),
    h('button', { 'aria-label': 'zoom out', text: '−', onclick: () => map?.zoomOut() }),
    locBtn,
    h('button', { 'aria-label': t('fitTrip'), html: icon('layers'), onclick: () => fit() }),
    h('button', { 'aria-label': t('downloadMap'), html: icon('download'), onclick: downloadSheet }),
  );
  root.append(h('div', { id: 'map' }), chipsEl, controlsEl, bannerEl, panelEl, emptyEl);
  subscribe((topic) => {
    if (!map) return;
    if (['trips', 'active', 'routes'].includes(topic)) { redraw(); if (topic !== 'routes') { renderChips(); } if (nav) renderPanel(); }
    if (topic === 'settings') renderChips();
  });
}

let creating = null;
const ensureMap = () => (map ? Promise.resolve() : (creating ||= create()));

export async function onShow() {
  await ensureMap();
  setTimeout(() => { map.invalidateSize(); }, 60);
  renderChips();
  redraw();
  if (!create.fitted) { create.fitted = true; fit(false); }
}

export function onHide() {
  if (pickResolve) cancelPick();
  if (!nav && watchId != null) stopGps();
}

async function create() {
  cfg = await getConfig();
  let v = [33.5, 36.3, 6];
  try { const saved = JSON.parse(localStorage.getItem('khattet:view')); if (Array.isArray(saved) && saved.length === 3) v = saved; } catch (e) { /* default view */ }
  map = L.map('map', { zoomControl: false, worldCopyJump: true }).setView([v[0], v[1]], v[2]);
  tileLayer = L.tileLayer(cfg.tile_url, {
    maxZoom: 19, attribution: cfg.tile_attribution,
    errorTileUrl: 'data:image/gif;base64,R0lGODlhAQABAIAAAOjmdwAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==',
  }).addTo(map);
  routes = L.layerGroup().addTo(map);
  navLine = L.layerGroup().addTo(map);
  markers = L.layerGroup().addTo(map);
  map.on('click', (e) => { if (pickResolve) finishPick(e.latlng); });
  map.on('dragstart', () => { if (following) setFollowing(false); });
  map.on('moveend', debounce(() => {
    const c = map.getCenter();
    try { localStorage.setItem('khattet:view', JSON.stringify([+c.lat.toFixed(4), +c.lng.toFixed(4), map.getZoom()])); } catch (e) { /* ignore */ }
  }, 500));
}

// ------------------------------------------------------------------ day chips / drawing
function renderChips() {
  chipsEl.replaceChildren();
  const trip = getTrip();
  if (!trip) return;
  if (dayFilter !== 'all' && !trip.days.some((d) => d.id === dayFilter)) dayFilter = 'all';
  const mk = (id, label) => h('button', { class: 'tab', 'aria-selected': dayFilter === id, text: label, onclick: () => { dayFilter = id; if (id !== 'all') { state.activeDayId = id; commit('active'); } renderChips(); redraw(); fit(); } });
  chipsEl.append(mk('all', t('allDays')), ...trip.days.map((d, i) => mk(d.id, t('dayN', { n: i + 1 }))));
}

export function showDayOnMap(tripId, dayId) {
  dayFilter = dayId;
  if (state.activeTripId !== tripId || state.activeDayId !== dayId) setActive(tripId, dayId);
  create.fitted = false;
}
export { showDayOnMap as showDay };

function visibleDays(trip) {
  return trip.days.map((d, i) => ({ d, i })).filter(({ d }) => dayFilter === 'all' || d.id === dayFilter);
}

function pinIcon(n, color, target) {
  return L.divIcon({ className: '', html: `<div class="pin${target ? ' target' : ''}" style="--c:${color}"><span>${n}</span></div>`, iconSize: [30, 30], iconAnchor: [15, 30], popupAnchor: [0, -28] });
}

function redraw() {
  if (!map) return;
  markers.clearLayers(); routes.clearLayers();
  const trip = getTrip();
  emptyEl.hidden = true;
  if (!trip) {
    emptyEl.hidden = false;
    emptyEl.replaceChildren(h('p', { text: t('mapNoTrip') }), h('button', { class: 'btn small', style: { marginTop: '8px' }, onclick: () => router.go('trips') }, t('goToTrips')));
    return;
  }
  let any = false;
  for (const { d, i } of visibleDays(trip)) {
    const color = dayColor(i);
    const pts = [];
    d.places.forEach((p, idx) => {
      if (!hasCoords(p)) return;
      any = true;
      pts.push([p.lat, p.lng]);
      const m = L.marker([p.lat, p.lng], { icon: pinIcon(idx + 1, color, nav && nav.placeId === p.id), keyboard: true, title: p.name });
      m.bindPopup(() => popupFor(trip, p, d), { closeButton: true });
      markers.addLayer(m);
    });
    if (pts.length >= 2) {
      const r = trip.routes?.[d.id];
      if (r && r.key === routeKey(trip, d)) routes.addLayer(L.polyline(r.geometry, { color, weight: 5, opacity: 0.85 }));
      else { routes.addLayer(L.polyline(pts, { color, weight: 4, opacity: 0.8, dashArray: '8 8' })); scheduleRoutes(); }
    }
  }
  if (!any) {
    emptyEl.hidden = false;
    emptyEl.replaceChildren(h('p', { text: t('mapNoLocated') }));
  }
}

function popupFor(trip, p, day) {
  return h('div', { class: 'popup' },
    h('b', { text: p.name }),
    (p.time || p.cost) && h('small', { text: [p.time, Number(p.cost) > 0 ? `${p.cost} ${trip.currency}` : ''].filter(Boolean).join(' · ') }),
    h('button', { class: 'btn', onclick: () => { map.closePopup(); navigateTo(p.id); } }, ic('nav', 18), t('startNav')),
    h('button', { class: 'btn secondary small', onclick: () => { map.closePopup(); router.hooks.editPlace?.(p.id); } }, ic('edit', 16), t('editPlace')),
  );
}

export function fit(animate = true) {
  if (!map) return;
  const trip = getTrip();
  if (!trip) return;
  const pts = visibleDays(trip).flatMap(({ d }) => d.places.filter(hasCoords).map((p) => [p.lat, p.lng]));
  if (!pts.length) return;
  const b = L.latLngBounds(pts);
  if (pts.length === 1) map.setView(pts[0], 15, { animate }); else map.fitBounds(b.pad(0.15), { animate, maxZoom: 17 });
}

// ------------------------------------------------------------------ road routes between stops
const scheduleRoutes = debounce(ensureRoutes, 700);

async function ensureRoutes() {
  const trip = getTrip();
  if (!trip || !online()) return;
  for (const d of trip.days) {
    const pts = d.places.filter(hasCoords);
    if (pts.length < 2 || pts.length > 25) continue;
    const key = routeKey(trip, d);
    if (trip.routes?.[d.id]?.key === key || failedRoutes.has(key)) continue;
    try {
      const coords = pts.map((p) => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`).join(';');
      const r = await api(`/api/route?coords=${coords}&mode=${trip.transport}`);
      (trip.routes ||= {})[d.id] = { key, distance: r.distance, duration: r.duration, geometry: r.geometry };
      commit('routes');
    } catch (e) { failedRoutes.add(key); }
  }
}

// ------------------------------------------------------------------ GPS
function setFollowing(v) { following = v; locBtn.setAttribute('aria-pressed', String(v)); }

function toggleGps() {
  if (!navigator.geolocation) { toast(t('gpsUnavailable'), 'error'); return; }
  if (watchId != null && following) { setFollowing(false); if (!nav) stopGps(); return; }
  setFollowing(true);
  if (watchId == null) { startGps(); toast(t('gpsSearching'), 'info', 2200); }
  else if (last) map.setView([last.lat, last.lng], Math.max(map.getZoom(), 16));
}

function startGps() {
  if (watchId != null || !navigator.geolocation) return;
  watchId = navigator.geolocation.watchPosition(onPos, (err) => {
    toast(err.code === 1 ? t('gpsDenied') : t('gpsWeak'), 'error', 5000);
    if (err.code === 1) stopGps();
  }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 25000 });
}

function stopGps() {
  if (watchId != null) navigator.geolocation.clearWatch(watchId);
  watchId = null; last = null; prevFix = null; setFollowing(false);
  meMarker?.remove(); meCircle?.remove(); meMarker = meCircle = null;
}

function onPos(pos) {
  const c = pos.coords;
  const cur = { lat: c.latitude, lng: c.longitude, acc: c.accuracy, heading: Number.isFinite(c.heading) ? c.heading : null };
  if (prevFix && cur.heading == null && haversine(prevFix, cur) > 6) cur.heading = bearing(prevFix, cur);
  if (!prevFix || haversine(prevFix, cur) > 6) prevFix = cur;
  const first = !last;
  last = cur;
  if (!map) return;
  const html = `<div class="me${cur.heading != null ? ' has-heading' : ''}" style="--hd:${cur.heading || 0}deg"></div>`;
  const icn = L.divIcon({ className: '', html, iconSize: [20, 20], iconAnchor: [10, 10] });
  if (!meMarker) { meMarker = L.marker([cur.lat, cur.lng], { icon: icn, interactive: false, zIndexOffset: 1000 }).addTo(map); meCircle = L.circle([cur.lat, cur.lng], { radius: cur.acc, weight: 1, color: '#2f7be0', fillOpacity: 0.1, interactive: false }).addTo(map); }
  else { meMarker.setLatLng([cur.lat, cur.lng]).setIcon(icn); meCircle.setLatLng([cur.lat, cur.lng]).setRadius(cur.acc); }
  if (first && following) map.setView([cur.lat, cur.lng], Math.max(map.getZoom(), 16));
  else if (following) map.panTo([cur.lat, cur.lng], { animate: true });
  if (nav) { if (nav.waiting) { nav.waiting = false; beginRoute(); } else updateNav(); }
}

// ------------------------------------------------------------------ navigation
export async function navigateTo(placeId) {
  await ensureMap();
  const trip = getTrip();
  const p = trip?.days.flatMap((d) => d.places).find((x) => x.id === placeId);
  if (!p || !hasCoords(p)) { toast(t('noLocation'), 'warn'); return; }
  if (!navigator.geolocation) { toast(t('gpsUnavailable'), 'error'); return; }
  nav = { tripId: trip.id, placeId, dest: { lat: p.lat, lng: p.lng }, name: p.name, route: null, idx: 1, waiting: !last, lastFetch: 0, off: 0, arrived: false };
  setFollowing(true);
  startGps();
  redraw();
  panelEl.hidden = false;
  renderPanel();
  if (last) beginRoute(); else toast(t('gpsSearching'), 'info', 3000);
}

export function stopNav() {
  nav = null; navLine.clearLayers(); panelEl.hidden = true;
  if (!following) stopGps();
  redraw();
}

async function beginRoute() {
  if (!nav || !last) return;
  nav.lastFetch = Date.now();
  nav.idx = 1; nav.off = 0;
  const trip = getTrip(nav.tripId);
  if (online()) {
    try {
      const coords = `${last.lng.toFixed(5)},${last.lat.toFixed(5)};${nav.dest.lng.toFixed(5)},${nav.dest.lat.toFixed(5)}`;
      const r = await api(`/api/route?coords=${coords}&mode=${trip?.transport || 'foot'}&steps=1`);
      if (!nav) return;
      nav.route = r;
      nav.idx = r.steps.length > 1 ? 1 : 0;
      navLine.clearLayers();
      navLine.addLayer(L.polyline(r.geometry, { color: '#2f7be0', weight: 6, opacity: 0.85 }));
      if (!following) map.fitBounds(L.latLngBounds(r.geometry).pad(0.2));
    } catch (e) { if (nav) { nav.route = null; toast(t('navStraight'), 'warn', 4500); } }
  } else { nav.route = null; toast(t('navStraight'), 'warn', 4500); }
  updateNav();
}

function updateNav() {
  if (!nav || !last) return;
  const toDest = haversine(last, nav.dest);
  if (toDest < 25 && !nav.arrived) { nav.arrived = true; toast(t('arrivedAt', { name: nav.name }), 'success', 5000); }
  if (nav.route && !nav.arrived) {
    const steps = nav.route.steps;
    while (nav.idx < steps.length - 1 && haversine(last, steps[nav.idx]) < 25) nav.idx++;
    // off-route check against the road geometry
    let min = Infinity;
    for (const g of nav.route.geometry) { const d = haversine(last, { lat: g[0], lng: g[1] }); if (d < min) min = d; if (min < 40) break; }
    nav.off = min > 70 ? nav.off + 1 : 0;
    if (nav.off >= 3 && online() && Date.now() - nav.lastFetch > 15000) { toast(t('rerouting'), 'info', 2500); beginRoute(); return; }
  }
  renderPanel();
}

function renderPanel() {
  if (!nav) return;
  panelEl.hidden = false;
  const L = getLang();
  const trip = getTrip(nav.tripId);
  let angle = 0, title = '', dist = '', sub = [];
  const toDest = last ? haversine(last, nav.dest) : null;

  if (nav.arrived) {
    title = t('arrivedAt', { name: nav.name });
  } else if (!last) {
    title = t('gpsSearching');
  } else if (nav.route) {
    const steps = nav.route.steps;
    const s = steps[Math.min(nav.idx, steps.length - 1)];
    angle = stepAngle(s);
    title = stepText(s, L, nav.name);
    dist = fmtDist(haversine(last, s), L);
    let rem = haversine(last, s);
    for (let j = nav.idx; j < steps.length; j++) rem += steps[j].distance;
    const eta = nav.route.distance ? (nav.route.duration * rem) / nav.route.distance : 0;
    sub = [`${t('remaining')}: ${fmtDist(rem, L)}`, eta ? `${t('eta')}: ${fmtDur(eta, L)}` : ''];
  } else {
    const b = bearing(last, nav.dest);
    angle = last.heading != null ? b - last.heading : b;
    title = t('headTo', { name: nav.name });
    dist = fmtDist(toDest, L);
    sub = [last.heading != null ? t('straightLine') : t('straightLineNorth')];
  }

  const arrow = h('div', { class: 'nav-arrow' }, nav.arrived ? ic('flag', 28) : h('span', { html: icon('up', 30), style: { display: 'inline-flex', transform: `rotate(${angle}deg)`, transition: 'transform .25s' } }));
  const next = nav.arrived ? nextStop(trip) : null;
  panelEl.replaceChildren(
    h('div', { class: 'nav-main' }, arrow, h('div', { style: { flex: 1, minWidth: 0 } }, dist && h('div', { class: 'nav-dist', text: dist }), h('div', { class: 'nav-instr', text: title }))),
    ...(sub.filter(Boolean).length ? [h('div', { class: 'nav-sub' }, sub.filter(Boolean).map((s) => h('span', { text: s })))] : []),
    h('div', { class: 'nav-actions' },
      next ? h('button', { class: 'btn', onclick: () => navigateTo(next.id) }, ic('nav', 18), t('nextStop', { name: next.name })) : '',
      h('button', { class: 'btn ghost', onclick: () => { if (last) { setFollowing(true); map.setView([last.lat, last.lng], Math.max(map.getZoom(), 16)); } } }, ic('locate', 18)),
      h('button', { class: 'btn danger-ghost', onclick: stopNav }, ic('x', 18), t('endNav')),
    ),
  );
}

function nextStop(trip) {
  if (!trip) return null;
  const day = trip.days.find((d) => d.places.some((p) => p.id === nav.placeId));
  if (!day) return null;
  const i = day.places.findIndex((p) => p.id === nav.placeId);
  return day.places.slice(i + 1).find(hasCoords) || null;
}

// ------------------------------------------------------------------ pick a location
export function pickLocation() {
  return new Promise((resolve) => {
    pickResolve = resolve;
    bannerEl.hidden = false;
    bannerEl.replaceChildren(h('span', { text: t('pickHint') }), h('button', { text: t('cancel'), onclick: cancelPick }));
    root.style.cursor = 'crosshair';
    if (map) map.getContainer().style.cursor = 'crosshair';
  });
}
function endPick() { bannerEl.hidden = true; if (map) map.getContainer().style.cursor = ''; const r = pickResolve; pickResolve = null; return r; }
function finishPick(ll) { const r = endPick(); r && r({ lat: ll.lat, lng: ll.lng }); }
function cancelPick() { const r = endPick(); r && r(null); }

// ------------------------------------------------------------------ offline download sheet
function downloadSheet() {
  if (!map) return;
  if (!offline.supported()) { toast(t('offlineUnsupported'), 'error'); return; }
  const zNow = Math.round(map.getZoom());
  const b = map.getBounds();
  const bounds = { n: b.getNorth(), s: b.getSouth(), e: b.getEast(), w: b.getWest() };
  const trip = getTrip();
  sheet({
    title: t('downloadMap'),
    build: ({ close }) => {
      const name = h('input', { class: 'input', value: trip ? trip.name : t('regionN', { n: state.regions.length + 1 }), maxlength: 50 });
      const zmin = Math.max(3, zNow - 1);
      const zmaxLo = Math.min(zNow, 17), zmaxHi = 17;
      const zmax = h('input', { type: 'range', min: zmaxLo, max: zmaxHi, value: Math.min(Math.max(zNow + 3, zmaxLo), 16), style: { width: '100%', accentColor: 'var(--primary)' } });
      const zLabel = h('b');
      const stats = h('div', {});
      const warn = h('div', { class: 'warn-box', hidden: true });
      const bar = h('div', { class: 'bar dl-progress', hidden: true }, h('i', { style: { width: '0%' } }));
      const progText = h('p', { class: 'muted', hidden: true });
      let ctrl = null;
      const goBtn = h('button', { class: 'btn block' }, ic('download'), t('startDownload'));
      const cancelBtn = h('button', { class: 'btn ghost', text: t('cancel') });

      const calc = () => {
        const zm = Number(zmax.value);
        zLabel.textContent = zm;
        const e = offline.estimate(bounds, zmin, zm);
        const over = e.tiles > cfg.max_offline_tiles;
        stats.replaceChildren(
          h('div', { class: 'stat' }, h('span', { text: t('zoomRange') }), h('b', { text: `${zmin} – ${zm}` })),
          h('div', { class: 'stat' }, h('span', { text: t('tiles') }), h('b', { text: e.tiles.toLocaleString(locale()) })),
          h('div', { class: 'stat' }, h('span', { text: t('estSize') }), h('b', { text: '≈ ' + offline.fmtBytes(e.bytes) })),
        );
        warn.hidden = !over;
        if (over) warn.textContent = t('areaTooLarge', { max: cfg.max_offline_tiles.toLocaleString(locale()) });
        goBtn.disabled = over;
      };
      zmax.addEventListener('input', calc);
      calc();

      goBtn.onclick = async () => {
        if (!online()) { toast(t('needInternet'), 'error'); return; }
        ctrl = new AbortController();
        goBtn.disabled = true; zmax.disabled = true; name.disabled = true;
        bar.hidden = false; progText.hidden = false;
        try {
          const region = await offline.downloadRegion({
            name: name.value.trim() || t('regionN', { n: state.regions.length + 1 }), bounds, zmin, zmax: Number(zmax.value), tpl: cfg.tile_url, signal: ctrl.signal,
            onProgress: ({ done, total, failed }) => { bar.firstChild.style.width = (done / total) * 100 + '%'; progText.textContent = `${done.toLocaleString(locale())} / ${total.toLocaleString(locale())}${failed ? ` · ${t('failed')}: ${failed}` : ''}`; },
          });
          if (region) { toast(t('mapSaved', { name: region.name }), 'success', 4500); close(); }
        } catch (e) {
          toast(t('downloadFailed'), 'error', 5000);
          goBtn.disabled = false; zmax.disabled = false; name.disabled = false; bar.hidden = true; progText.hidden = true;
        }
      };
      cancelBtn.onclick = () => { if (ctrl) ctrl.abort(); close(); };

      return {
        body: h('div', {},
          h('p', { class: 'muted', text: t('downloadHint') }),
          h('div', { class: 'field', style: { marginTop: '12px' } }, h('label', { text: t('regionName') }), name),
          h('div', { class: 'field' }, h('label', {}, t('maxZoom'), ' ', zLabel), zmax, h('span', { class: 'hint', text: t('maxZoomHint') })),
          stats, warn, bar, progText,
        ),
        foot: [cancelBtn, goBtn],
      };
    },
  });
}
