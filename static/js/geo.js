// Geometry helpers shared by map, trips list and PDF export.
const R = 6371000;
const rad = (d) => (d * Math.PI) / 180;

export function haversine(a, b) {
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function bearing(a, b) {
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export const pathLength = (pts, order) => order.slice(1).reduce((s, idx, i) => s + haversine(pts[order[i]], pts[idx]), 0);

/** Nearest-neighbour + 2-opt on an open path; the first point stays the start. */
export function optimizeOrder(pts) {
  const n = pts.length;
  if (n <= 2) return pts.map((_, i) => i);
  let order = [0];
  const left = new Set(pts.map((_, i) => i).slice(1));
  while (left.size) {
    const cur = order[order.length - 1];
    let best = null, bd = Infinity;
    for (const j of left) { const d = haversine(pts[cur], pts[j]); if (d < bd) { bd = d; best = j; } }
    order.push(best); left.delete(best);
  }
  let improved = true, guard = 0;
  while (improved && guard++ < 60) {
    improved = false;
    for (let i = 1; i < n - 1; i++) {
      for (let j = i + 1; j < n; j++) {
        const cand = order.slice(0, i).concat(order.slice(i, j + 1).reverse(), order.slice(j + 1));
        if (pathLength(pts, cand) + 1e-6 < pathLength(pts, order)) { order = cand; improved = true; }
      }
    }
  }
  return order;
}

export const estimateSeconds = (m, mode) => (mode === 'driving' ? (m * 1.35) / (28 / 3.6) : (m * 1.3) / (4.5 / 3.6));

const located = (day) => day.places.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));

/** Key identifying the coordinate list + mode, to know when a cached road route is stale. */
export function routeKey(trip, day) {
  return trip.transport + '|' + located(day).map((p) => p.lat.toFixed(5) + ',' + p.lng.toFixed(5)).join(';');
}

/** Distance (m) and duration (s) of a day, from the cached road route when valid, else estimated. */
export function dayStats(trip, day) {
  const pts = located(day);
  if (pts.length < 2) return null;
  const r = trip.routes?.[day.id];
  if (r && r.key === routeKey(trip, day)) return { distance: r.distance, duration: r.duration, road: true };
  let d = 0;
  for (let i = 1; i < pts.length; i++) d += haversine(pts[i - 1], pts[i]);
  d *= 1.3;
  return { distance: d, duration: estimateSeconds(d / 1.3, trip.transport), road: false };
}

export function fmtDist(m, lang) {
  if (m < 1000) return Math.round(m / 10) * 10 + (lang === 'ar' ? ' م' : ' m');
  return (m / 1000).toFixed(m < 10000 ? 1 : 0) + (lang === 'ar' ? ' كم' : ' km');
}
export function fmtDur(s, lang) {
  const m = Math.max(1, Math.round(s / 60));
  const h = Math.floor(m / 60), r = m % 60;
  if (!h) return m + (lang === 'ar' ? ' د' : ' min');
  return h + (lang === 'ar' ? ' س' : ' h') + (r ? ' ' + r + (lang === 'ar' ? ' د' : ' m') : '');
}

// ---- slippy-map tile math
export const lng2x = (lng, z) => Math.floor(((lng + 180) / 360) * 2 ** z);
export const lat2y = (lat, z) => {
  const l = rad(lat);
  return Math.floor(((1 - Math.log(Math.tan(l) + 1 / Math.cos(l)) / Math.PI) / 2) * 2 ** z);
};
export function tileRange(b, z) {
  const max = 2 ** z - 1;
  const x0 = Math.max(0, lng2x(b.w, z)), x1 = Math.min(max, lng2x(b.e, z));
  const y0 = Math.max(0, lat2y(b.n, z)), y1 = Math.min(max, lat2y(b.s, z));
  return { x0, x1, y0, y1 };
}
export function countTiles(b, zmin, zmax) {
  let n = 0;
  for (let z = zmin; z <= zmax; z++) { const r = tileRange(b, z); n += (r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1); }
  return n;
}
export function* tilesOf(b, zmin, zmax) {
  for (let z = zmin; z <= zmax; z++) {
    const r = tileRange(b, z);
    for (let x = r.x0; x <= r.x1; x++) for (let y = r.y0; y <= r.y1; y++) yield { z, x, y };
  }
}
export const tileUrl = (tpl, t) => tpl.replace('{z}', t.z).replace('{x}', t.x).replace('{y}', t.y).replace('{s}', 'a').replace('{r}', '');
