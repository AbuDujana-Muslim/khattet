// Offline map: one-time download of the whole syria.pmtiles into Cache Storage.
// The service worker answers the map's HTTP Range requests from that cached copy (see sw.js).
import { t, locale } from './i18n.js';
import { h, ic, toast, sheet, confirmDialog, getConfig, online } from './ui.js';

export const PM_CACHE = 'khattet-pmtiles-v1';   // must match sw.js
export const PM_KEY = '/data/syria.pmtiles';

export const supported = () => 'caches' in window && 'serviceWorker' in navigator;
export const fmtBytes = (b) => (b >= 1e6 ? (b / 1e6).toFixed(b >= 1e8 ? 0 : 1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB');

const listeners = new Set();
export const onChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => listeners.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });

let job = null;   // { ctrl, loaded, total, promise }
export const activeJob = () => job;

/** { saved, size, version, date, outdated } — what is stored on this device. */
export async function status() {
  const cfg = await getConfig().catch(() => null);
  const current = cfg?.pmtiles?.available ? cfg.pmtiles : null;
  let saved = null;
  if ('caches' in window && await caches.has(PM_CACHE)) {
    try {
      const hit = await (await caches.open(PM_CACHE)).match(PM_KEY);
      if (hit) saved = { size: Number(hit.headers.get('content-length')) || 0, version: hit.headers.get('x-khattet-version') || '', date: Number(hit.headers.get('x-khattet-date')) || 0 };
    } catch (e) { /* ignore */ }
  }
  return { saved: !!saved, ...(saved || {}), outdated: !!(saved && current && online() && saved.version !== current.version), current };
}

/** Downloads the file once. Resolves true when saved, false when cancelled. Throws on failure. */
export function startDownload(onProgress) {
  if (job) return job.promise;
  const ctrl = new AbortController();
  job = { ctrl, loaded: 0, total: 0 };
  job.promise = (async () => {
    const cfg = await getConfig();
    const pm = cfg?.pmtiles;
    if (!pm?.available) throw new Error('missing');
    job.total = pm.size;
    try {
      const est = await navigator.storage?.estimate?.();
      if (est?.quota && est.quota - (est.usage || 0) < pm.size * 1.05) throw new Error('quota');
    } catch (e) { if (e.message === 'quota') throw e; }
    try { await navigator.storage?.persist?.(); } catch (e) { /* optional */ }

    const res = await fetch(`${pm.url}?dl=${pm.version}`, { signal: ctrl.signal, cache: 'no-store', headers: { 'X-Khattet-DL': '1' } });
    if (!res.ok || !res.body) throw new Error('http ' + res.status);
    const total = Number(res.headers.get('content-length')) || pm.size;
    job.total = total;
    const counter = new TransformStream({
      transform(chunk, c) { job.loaded += chunk.byteLength; onProgress && onProgress(job.loaded, total); c.enqueue(chunk); },
    });
    const headers = new Headers({
      'Content-Type': 'application/octet-stream', 'Content-Length': String(total),
      'X-Khattet-Version': pm.version, 'X-Khattet-Date': String(Date.now()),
    });
    const etag = res.headers.get('etag'); if (etag) headers.set('ETag', etag);
    const cache = await caches.open(PM_CACHE);
    try {
      await cache.put(PM_KEY, new Response(res.body.pipeThrough(counter), { headers }));
    } catch (e) {
      await cache.delete(PM_KEY);
      if (ctrl.signal.aborted) return false;
      throw e;
    }
    if (job.loaded < total) { await cache.delete(PM_KEY); throw new Error('incomplete'); }
    notifySW();
    return true;
  })().finally(() => { job = null; emit(); });
  emit();
  return job.promise;
}

export const cancelDownload = () => job?.ctrl.abort();

export async function deleteMap() {
  if ('caches' in window) await caches.delete(PM_CACHE);
  notifySW();
  emit();
}

function notifySW() {
  try { navigator.serviceWorker?.controller?.postMessage({ type: 'pmtiles-changed' }); } catch (e) { /* ignore */ }
}

/** Wipes everything map related (used by "clear data"). */
export async function clearAll() { await deleteMap(); }

// ------------------------------------------------------------------ UI
export function openDownloadSheet() {
  if (!supported()) { toast(t('offlineUnsupported'), 'warn'); return; }
  let unsub = null;
  sheet({
    title: t('downloadMap'),
    onClose: () => unsub && unsub(),
    build: ({ close }) => {
      const body = h('div'), foot = h('div', { style: { display: 'contents' } });
      let busy = false;
      const render = async () => {
        if (busy) return;
        busy = true;
        const st = await status();
        busy = false;
        body.replaceChildren(); foot.replaceChildren();
        const j = activeJob();
        if (!st.current && !st.saved) {
          body.append(h('p', { text: t('mapFileMissing') }));
          foot.append(h('button', { class: 'btn ghost', text: t('close'), onclick: close }));
          return;
        }
        if (j) {
          const pct = j.total ? Math.min(100, (j.loaded / j.total) * 100) : 0;
          body.append(
            h('p', { text: t('dlRunning') }),
            h('div', { class: 'dl-progress' },
              h('div', { class: 'bar' }, h('i', { style: { width: pct.toFixed(1) + '%' } })),
              h('div', { class: 'bar-label' }, h('span', { text: `${fmtBytes(j.loaded)} / ${fmtBytes(j.total)}` }), h('span', { text: pct.toFixed(0) + '%' }))),
            h('p', { class: 'muted', text: t('dlKeepOpen') }));
          foot.append(h('button', { class: 'btn danger-ghost', text: t('cancel'), onclick: () => cancelDownload() }));
          return;
        }
        if (st.saved) {
          body.append(
            h('p', { text: st.outdated ? t('dlOutdated') : t('dlReady') }),
            h('p', { class: 'muted', text: `\u2066${fmtBytes(st.size)}${st.date ? ' · ' + new Date(st.date).toLocaleDateString(locale()) : ''}\u2069` }));
          foot.append(
            h('button', { class: 'btn danger-ghost', onclick: async () => { if (await confirmDialog({ title: t('deleteMap'), message: t('deleteMapMsg'), ok: t('delete'), danger: true })) { await deleteMap(); toast(t('deleted'), 'success'); } } }, ic('trash', 18), t('delete')),
            st.outdated ? h('button', { class: 'btn', text: t('dlUpdate'), onclick: () => go() }) : h('button', { class: 'btn', text: t('close'), onclick: close }));
          return;
        }
        body.append(
          h('p', { text: t('downloadHint') }),
          h('p', { class: 'muted', text: `${t('estSize')}: ${fmtBytes(st.current.size)}` }),
          !online() && h('p', { class: 'muted', text: t('needInternet') }));
        foot.append(h('button', { class: 'btn ghost', text: t('cancel'), onclick: close }),
          h('button', { class: 'btn', disabled: !online(), onclick: () => go() }, ic('download', 18), t('startDownload')));
      };
      const go = () => {
        startDownload().then((ok) => { if (ok) toast(t('mapSaved'), 'success'); }).catch((e) => {
          toast(e.message === 'quota' ? t('storageFull') : t('downloadFailed'), 'error', 5000);
        });
        render();
      };
      unsub = onChange(render);
      // progress is repainted by cheap polling while a job runs (avoids a re-render per chunk)
      const timer = setInterval(() => { if (!document.body.contains(body)) { clearInterval(timer); return; } if (activeJob()) render(); }, 500);
      render();
      return { body, foot: foot };
    },
  });
}
