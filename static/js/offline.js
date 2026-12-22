// Offline map regions: tiles are stored in Cache Storage and served by the service worker.
import { state, commit, uid } from './store.js';
import { tilesOf, tileUrl, countTiles } from './geo.js';

export const TILE_CACHE = 'khattet-tiles-v1';
export const AVG_TILE_BYTES = 18000;

export const supported = () => 'caches' in window;

/** Downloads every tile of bounds/zoom range. Resolves with the saved region, or null if cancelled. */
export async function downloadRegion({ name, bounds, zmin, zmax, tpl, signal, onProgress }) {
  const cache = await caches.open(TILE_CACHE);
  const list = [...tilesOf(bounds, zmin, zmax)];
  const total = list.length;
  const added = [];
  let done = 0, failed = 0, bytes = 0, i = 0, fatal = false;

  const worker = async () => {
    while (i < list.length && !signal.aborted && !fatal) {
      const tile = list[i++];
      const url = tileUrl(tpl, tile);
      try {
        if (!(await cache.match(url))) {
          const res = await fetch(url, { mode: 'cors', credentials: 'omit', signal });
          if (!res.ok) throw new Error('http ' + res.status);
          const copy = res.clone();
          bytes += (await res.arrayBuffer()).byteLength;
          await cache.put(url, copy);
          added.push(url);
        } else bytes += AVG_TILE_BYTES;
      } catch (e) {
        if (signal.aborted) return;
        failed++;
      }
      done++;
      onProgress && onProgress({ done, total, failed });
      if (failed > 25 && failed / Math.max(done, 1) > 0.2) { fatal = true; throw new Error('too many failures'); }
    }
  };

  try {
    await Promise.all(Array.from({ length: 4 }, worker));
  } catch (e) {
    await Promise.all(added.map((u) => cache.delete(u)));
    throw e;
  }
  if (signal.aborted) { await Promise.all(added.map((u) => cache.delete(u))); return null; }

  const region = { id: uid(), name, bounds, zmin, zmax, tiles: total, bytes, date: Date.now() };
  state.regions.push(region);
  commit('regions');
  return region;
}

/** Removes a region's tiles, keeping tiles that another saved region still needs. */
export async function deleteRegion(id) {
  const region = state.regions.find((r) => r.id === id);
  if (!region) return;
  state.regions = state.regions.filter((r) => r.id !== id);
  const keep = new Set();
  for (const r of state.regions) for (const t of tilesOf(r.bounds, r.zmin, r.zmax)) keep.add(`${t.z}/${t.x}/${t.y}`);
  if (supported()) {
    const cache = await caches.open(TILE_CACHE);
    const keys = await cache.keys();
    const mine = new Set();
    for (const t of tilesOf(region.bounds, region.zmin, region.zmax)) if (!keep.has(`${t.z}/${t.x}/${t.y}`)) mine.add(`${t.z}/${t.x}/${t.y}`);
    await Promise.all(keys.filter((rq) => {
      const m = rq.url.match(/\/(\d+)\/(\d+)\/(\d+)(?:@2x)?\.\w+(?:\?.*)?$/);
      return m && mine.has(`${m[1]}/${m[2]}/${m[3]}`);
    }).map((rq) => cache.delete(rq)));
  }
  commit('regions');
}

export async function clearAllTiles() {
  if (supported()) await caches.delete(TILE_CACHE);
  state.regions = [];
  commit('regions');
}

export const estimate = (bounds, zmin, zmax) => {
  const n = countTiles(bounds, zmin, zmax);
  return { tiles: n, bytes: n * AVG_TILE_BYTES };
};

export const fmtBytes = (b) => (b >= 1e6 ? (b / 1e6).toFixed(b >= 1e8 ? 0 : 1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB');
