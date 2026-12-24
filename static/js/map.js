// "خريطة": MapLibre GL map on a local PMTiles basemap, trip route, built-in GPS + turn-by-turn navigation.
import { Map as GLMap, Marker, Popup, LngLatBounds, addProtocol } from '/vendor/maplibre/maplibre-gl.mjs';
import { state, subscribe, commit, getTrip, setActive, hasCoords, dayColor } from './store.js';
import { t, getLang } from './i18n.js';
import { h, icon, ic, toast, api, online, getConfig, debounce } from './ui.js';
import { router } from './router.js';
import { haversine, bearing, routeKey, fmtDist, fmtDur } from './geo.js';
import { stepText, stepAngle } from './navtext.js';
import * as offline from './offline.js';

let root, map = null, cfg = null, creating = null;
let pins = [];                       // HTML markers for trip places
let meMarker = null, meEl = null, searchMarker = null;
let dayFilter = 'all';
let chipsEl, controlsEl, bannerEl, panelEl, emptyEl, locBtn;
let watchId = null, last = null, following = false, prevFix = null;
let pickResolve = null;
let nav = null;
let fitted = false;
let styleKey = '';
let protocolReady = false;
const failedRoutes = new Set();
const EMPTY = { type: 'FeatureCollection', features: [] };
const data = { routes: EMPTY, nav: EMPTY, acc: EMPTY };   // survives style switches (light/dark)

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
    h('button', { 'aria-label': t('downloadMap'), html: icon('download'), onclick: () => (offline.openDownloadSheet ? offline.openDownloadSheet() : toast(t('mapFileMissing'), 'warn')) }),
  );
  root.append(h('div', { id: 'map' }), chipsEl, controlsEl, bannerEl, panelEl, emptyEl);
  subscribe((topic) => {
    if (!map) return;
    if (['trips', 'active', 'routes'].includes(topic)) { redraw(); if (topic !== 'routes') renderChips(); if (nav) renderPanel(); }
  });
  // light/dark follows the app theme (also when it flips with the OS in "auto")
  new MutationObserver(() => { if (map) applyStyle(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}

const ensureMap = () => (map ? Promise.resolve() : (creating ||= create()));

export async function onShow() {
  await ensureMap();
  map.resize();
  renderChips();
  redraw();
  if (!fitted) { fitted = true; fit(false); }
}

export function onHide() {
  if (pickResolve) cancelPick();
  if (!nav && watchId != null) stopGps();
}

// ------------------------------------------------------------------ style + map creation
const isDark = () => document.documentElement.dataset.theme === 'dark';

/** Basemap style for the current theme/language (or an explicit one, e.g. light for PDF). */
export async function styleFor({ dark = isDark(), lang = getLang(), quiet = false } = {}) {
  const pm = (cfg ||= await getConfig()).pmtiles;
  if (pm?.available && window.pmtiles) {
    if (!protocolReady) { addProtocol('pmtiles', new window.pmtiles.Protocol().tile); protocolReady = true; }
    const key = `${dark ? 'dark' : 'light'}-${lang === 'en' ? 'en' : 'ar'}`;
    const res = await fetch(`/styles/${key}.json`);
    const text = (await res.text())
      .replaceAll('__ORIGIN__', location.origin)
      .replaceAll('__PMTILES__', `${location.origin}${pm.url}?v=${pm.version}`);
    return { key, style: JSON.parse(text), vector: true };
  }
  // no local file on the server: plain raster tiles so the app is still usable while developing
  if (!quiet) toast(t('mapFileMissing'), 'warn', 6000);
  return {
    key: 'raster', vector: false,
    style: { version: 8, sources: { r: { type: 'raster', tiles: [cfg.tile_url.replace('{s}', 'a')], tileSize: 256, maxzoom: 19, attribution: cfg.tile_attribution } }, layers: [{ id: 'r', type: 'raster', source: 'r' }] },
  };
}
export { GLMap as MapGL };

async function create() {
  cfg = await getConfig();
  let v = [33.5, 36.3, 6];   // lat, lng, zoom
  try { const saved = JSON.parse(localStorage.getItem('khattet:view')); if (Array.isArray(saved) && saved.length === 3) v = saved; } catch (e) { /* default view */ }
  const { key, style } = await styleFor();
  styleKey = key;
  map = new GLMap({ container: 'map', style, center: [v[1], v[0]], zoom: v[2], minZoom: 4, maxZoom: 19, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false, fadeDuration: 100 });
  map.touchZoomRotate.disableRotation();
  if (localStorage.getItem('khattet:debug')) window.__khattetMap = map;   // used by the automated UI tests
  map.on('style.load', addOverlays);
  map.on('error', (e) => { if (e?.error && !/404|Failed to fetch|AbortError/i.test(String(e.error.message || e.error))) console.warn('map', e.error); });
  map.on('click', (e) => { if (pickResolve) finishPick(e.lngLat); });
  map.on('dragstart', () => { if (following) setFollowing(false); });
  map.on('moveend', debounce(() => {
    const c = map.getCenter();
    try { localStorage.setItem('khattet:view', JSON.stringify([+c.lat.toFixed(4), +c.lng.toFixed(4), +map.getZoom().toFixed(2)])); } catch (e) { /* ignore */ }
  }, 500));
}

async function applyStyle() {
  const { key, style } = await styleFor();
  if (key === styleKey) return;
  styleKey = key;
  map.setStyle(style);     // 'style.load' re-adds the route / nav / accuracy layers
}

function addOverlays() {
  const src = (id) => { if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: data[id] }); };
  src('routes'); src('nav'); src('acc');
  const L = (layer) => { if (!map.getLayer(layer.id)) map.addLayer(layer); };
  L({ id: 'acc-fill', type: 'fill', source: 'acc', paint: { 'fill-color': '#2f7be0', 'fill-opacity': 0.12 } });
  L({ id: 'routes-casing', type: 'line', source: 'routes', filter: ['==', ['get', 'dashed'], false], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 9, 'line-opacity': 0.9 } });
  L({ id: 'routes-solid', type: 'line', source: 'routes', filter: ['==', ['get', 'dashed'], false], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 5, 'line-opacity': 0.92 } });
  L({ id: 'routes-dashed', type: 'line', source: 'routes', filter: ['==', ['get', 'dashed'], true], layout: { 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 4, 'line-dasharray': [2, 2], 'line-opacity': 0.9 } });
  L({ id: 'nav-line', type: 'line', source: 'nav', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#2f7be0', 'line-width': 6, 'line-opacity': 0.88 } });
}

function setData(id, fc) {
  data[id] = fc;
  map?.getSource(id)?.setData(fc);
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
  fitted = false;
}
export { showDayOnMap as showDay };

function visibleDays(trip) {
  return trip.days.map((d, i) => ({ d, i })).filter(({ d }) => dayFilter === 'all' || d.id === dayFilter);
}

function pinElement(n, color, target) {
  return h('div', { class: 'pin-wrap', style: { width: '30px', height: '30px' } },
    h('div', { class: 'pin' + (target ? ' target' : ''), style: { '--c': color } }, h('span', { text: n })));
}

export function currentCenter() {
  if (map) {
    const center = map.getCenter();
    return { lat: center.lat, lng: center.lng };
  }
  try {
    const saved = JSON.parse(localStorage.getItem('khattet:view'));
    if (Array.isArray(saved) && saved.length === 3 && saved.slice(0, 2).every(Number.isFinite)) {
      return { lat: saved[0], lng: saved[1] };
    }
  } catch (error) {
    console.warn('Could not read the saved map center', error);
  }
  return { lat: 33.5, lng: 36.3 };
}

export async function showSearchResult(place, { pin = false } = {}) {
  await ensureMap();
  map.resize();
  searchMarker?.remove();
  searchMarker = null;
  if (pin) {
    searchMarker = new Marker({ element: pinElement(1, '#d64545', true), anchor: 'bottom' })
      .setLngLat([place.lng, place.lat])
      .addTo(map);
    searchMarker.getElement().setAttribute('title', place.name || place.display_name || '');
  }
  map.easeTo({ center: [place.lng, place.lat], zoom: Math.max(map.getZoom(), 15), duration: 600 });
}

function redraw() {
  if (!map) return;
  pins.forEach((m) => m.remove());
  pins = [];
  const trip = getTrip();
  emptyEl.hidden = true;
  if (!trip) {
    setData('routes', EMPTY);
    emptyEl.hidden = false;
    emptyEl.replaceChildren(h('p', { text: t('mapNoTrip') }), h('button', { class: 'btn small', style: { marginTop: '8px' }, onclick: () => router.go('trips') }, t('goToTrips')));
    return;
  }
  let any = false;
  const features = [];
  for (const { d, i } of visibleDays(trip)) {
    const color = dayColor(i);
    const pts = [];
    d.places.forEach((p, idx) => {
      if (!hasCoords(p)) return;
      any = true;
      pts.push([p.lng, p.lat]);
      const popup = new Popup({ offset: [0, -32], closeButton: true, maxWidth: '260px' }).setDOMContent(popupFor(trip, p));
      const m = new Marker({ element: pinElement(idx + 1, color, nav && nav.placeId === p.id), anchor: 'bottom' }).setLngLat([p.lng, p.lat]).setPopup(popup).addTo(map);
      m.getElement().setAttribute('title', p.name);
      pins.push(m);
    });
    if (pts.length >= 2) {
      const r = trip.routes?.[d.id];
      const cached = r && r.key === routeKey(trip, d);
      features.push({ type: 'Feature', properties: { color, dashed: !cached }, geometry: { type: 'LineString', coordinates: cached ? r.geometry.map(([la, ln]) => [ln, la]) : pts } });
      if (!cached) scheduleRoutes();
    }
  }
  setData('routes', { type: 'FeatureCollection', features });
  if (!any) {
    emptyEl.hidden = false;
    emptyEl.replaceChildren(h('p', { text: t('mapNoLocated') }));
  }
}

function popupFor(trip, p) {
  return h('div', { class: 'popup' },
    h('b', { text: p.name }),
    (p.time || p.cost) && h('small', { text: [p.time, Number(p.cost) > 0 ? `${p.cost} ${trip.currency}` : ''].filter(Boolean).join(' · ') }),
    h('button', { class: 'btn', onclick: () => { pins.forEach((m) => m.getPopup()?.remove()); navigateTo(p.id); } }, ic('nav', 18), t('startNav')),
    h('button', { class: 'btn secondary small', onclick: () => { pins.forEach((m) => m.getPopup()?.remove()); router.hooks.editPlace?.(p.id); } }, ic('edit', 16), t('editPlace')),
  );
}

export function fit(animate = true) {
  if (!map) return;
  const trip = getTrip();
  if (!trip) return;
  const pts = visibleDays(trip).flatMap(({ d }) => d.places.filter(hasCoords).map((p) => [p.lng, p.lat]));
  if (!pts.length) return;
  if (pts.length === 1) { map.easeTo({ center: pts[0], zoom: 15, duration: animate ? 500 : 0 }); return; }
  const b = pts.reduce((acc, p) => acc.extend(p), new LngLatBounds(pts[0], pts[0]));
  map.fitBounds(b, { padding: { top: 70, bottom: 90, left: 40, right: 70 }, maxZoom: 17, duration: animate ? 600 : 0 });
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
  else if (last) map.easeTo({ center: [last.lng, last.lat], zoom: Math.max(map.getZoom(), 16) });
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
  meMarker?.remove(); meMarker = meEl = null;
  setData('acc', EMPTY);
}

function circle(lat, lng, r) {
  const pts = [];
  const dLat = r / 111320, dLng = r / (111320 * Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i <= 48; i++) { const a = (i / 48) * 2 * Math.PI; pts.push([lng + dLng * Math.cos(a), lat + dLat * Math.sin(a)]); }
  return { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [pts] } }] };
}

function onPos(pos) {
  const c = pos.coords;
  const cur = { lat: c.latitude, lng: c.longitude, acc: c.accuracy, heading: Number.isFinite(c.heading) ? c.heading : null };
  if (prevFix && cur.heading == null && haversine(prevFix, cur) > 6) cur.heading = bearing(prevFix, cur);
  if (!prevFix || haversine(prevFix, cur) > 6) prevFix = cur;
  const first = !last;
  last = cur;
  if (!map) return;
  if (!meMarker) {
    meEl = h('div', { class: 'me' });
    meMarker = new Marker({ element: h('div', { style: { width: '20px', height: '20px' } }, meEl) }).setLngLat([cur.lng, cur.lat]).addTo(map);
  } else meMarker.setLngLat([cur.lng, cur.lat]);
  meEl.classList.toggle('has-heading', cur.heading != null);
  meEl.style.setProperty('--hd', (cur.heading || 0) + 'deg');
  setData('acc', circle(cur.lat, cur.lng, Math.min(cur.acc || 0, 500)));
  if (following) map.easeTo({ center: [cur.lng, cur.lat], zoom: first ? Math.max(map.getZoom(), 16) : map.getZoom(), duration: first ? 600 : 300 });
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
  setData('nav', EMPTY);
  redraw();
  panelEl.hidden = false;
  renderPanel();
  if (last) beginRoute(); else toast(t('gpsSearching'), 'info', 3000);
}

export function stopNav() {
  nav = null; setData('nav', EMPTY); panelEl.hidden = true;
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
      setData('nav', { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: r.geometry.map(([la, ln]) => [ln, la]) } }] });
      if (!following) {
        const b = r.geometry.reduce((acc, [la, ln]) => acc.extend([ln, la]), new LngLatBounds([r.geometry[0][1], r.geometry[0][0]], [r.geometry[0][1], r.geometry[0][0]]));
        map.fitBounds(b, { padding: 80, maxZoom: 17 });
      }
    } catch (e) { if (nav) { nav.route = null; setData('nav', EMPTY); toast(t('navStraight'), 'warn', 4500); } }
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
  const subs = sub.filter(Boolean);
  panelEl.replaceChildren(
    h('div', { class: 'nav-main' }, arrow, h('div', { style: { flex: 1, minWidth: 0 } }, dist && h('div', { class: 'nav-dist', text: dist }), h('div', { class: 'nav-instr', text: title }))),
    ...(subs.length ? [h('div', { class: 'nav-sub' }, subs.map((s) => h('span', { text: s })))] : []),
    h('div', { class: 'nav-actions' },
      next ? h('button', { class: 'btn', onclick: () => navigateTo(next.id) }, ic('nav', 18), t('nextStop', { name: next.name })) : '',
      h('button', { class: 'btn ghost', 'aria-label': t('myLocation'), onclick: () => { if (last) { setFollowing(true); map.easeTo({ center: [last.lng, last.lat], zoom: Math.max(map.getZoom(), 16) }); } } }, ic('locate', 18)),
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
    ensureMap().then(() => { map.getCanvas().style.cursor = 'crosshair'; });
  });
}
function endPick() { bannerEl.hidden = true; if (map) map.getCanvas().style.cursor = ''; const r = pickResolve; pickResolve = null; return r; }
function finishPick(ll) { const r = endPick(); r && r({ lat: ll.lat, lng: ll.lng }); }
function cancelPick() { const r = endPick(); r && r(null); }
