// DOM helpers, icons, in-app toasts and sheets (no system notifications, no alert()/confirm()).
import { t } from './i18n.js';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k.startsWith('aria-') && typeof v === 'boolean') { el.setAttribute(k, String(v)); continue; }
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------------------------------------------------------------- icons
const P = {
  trips: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  map: '<path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="M9 3v15M15 6v15"/>',
  ai: '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  cart: '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.7 12.4a1 1 0 001 .8h9.6a1 1 0 001-.8L21 7H6"/>',
  settings: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  back: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  pin: '<path d="M12 21s7-6.2 7-11.5A7 7 0 005 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  locate: '<circle cx="12" cy="12" r="3.5"/><circle cx="12" cy="12" r="8"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  nav: '<path d="M12 3l7 17-7-4-7 4z"/>',
  up: '<path d="M12 20V5M6 11l6-6 6 6"/>',
  download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
  share: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.2 10.8l7.6-3.6M8.2 13.2l7.6 3.6"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>',
  moon: '<path d="M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z"/>',
  auto: '<circle cx="12" cy="12" r="8"/><path d="M12 4v16" /><path d="M12 4a8 8 0 010 16z" fill="currentColor"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l5 5"/>',
  route: '<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H15a3 3 0 000-6H9a3 3 0 010-6h6.5"/>',
  file: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>',
  send: '<path d="M4 12l16-8-6 16-3-7z"/>',
  city: '<path d="M4 21V9l6-4v16M10 21V3l10 5v13M3 21h18M13 11h2M13 15h2"/>',
  tree: '<path d="M12 3l5 7h-3l4 6H6l4-6H7z"/><path d="M12 16v5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  wallet: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M16 12.5h3M3 10h18"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0112 0M16 5a3 3 0 010 6M18 20a5 5 0 00-3-4.6"/>',
  more: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
  install: '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M12 8v6M9.5 11.5L12 14l2.5-2.5"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
};
const FILLED = { grip: '<circle cx="9" cy="6" r="1.4"/><circle cx="15" cy="6" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="18" r="1.4"/>' };

export function icon(name, size = 22) {
  const fill = FILLED[name];
  const cls = name === 'back' ? 'icon i-back' : 'icon';
  return `<svg class="${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" ${fill ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'}>${fill || P[name] || ''}</svg>`;
}
export const ic = (name, size) => h('span', { html: icon(name, size), style: { display: 'inline-flex' } });

// ---------------------------------------------------------------- toast
export function toast(msg, type = 'info', ms = 3400) {
  const root = $('#toasts');
  const el = h('div', { class: 'toast ' + type, role: 'status' }, msg);
  root.append(el);
  while (root.children.length > 3) root.firstChild.remove();
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 260); }, ms);
}

// ---------------------------------------------------------------- sheets
const openSheets = [];
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openSheets.length) openSheets[openSheets.length - 1](); });

/**
 * Bottom sheet. build(api) returns {body, foot?}; api.close() closes it.
 * Returns the close function.
 */
export function sheet({ title, center = false, build, onClose }) {
  const root = $('#modalRoot');
  const wrap = h('div', { class: 'backdrop' + (center ? ' center' : ''), role: 'presentation' });
  const panel = h('div', { class: 'sheet' + (center ? ' center' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title });
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    const i = openSheets.indexOf(close);
    if (i >= 0) openSheets.splice(i, 1);
    wrap.remove();
    onClose && onClose();
  };
  const head = h('div', { class: 'sheet-head' }, h('h2', { text: title }), h('button', { class: 'icon-btn on-surface', 'aria-label': t('close'), html: icon('x'), onclick: close }));
  const parts = build({ close, panel });
  panel.append(head, h('div', { class: 'sheet-body' }, parts.body));
  if (parts.foot) panel.append(h('div', { class: 'sheet-foot' }, parts.foot));
  wrap.append(panel);
  wrap.addEventListener('pointerdown', (e) => { if (e.target === wrap) close(); });
  root.append(wrap);
  openSheets.push(close);
  const first = panel.querySelector('input:not([type=checkbox]), textarea, select');
  if (first && !center) setTimeout(() => first.focus({ preventScroll: true }), 60);
  return close;
}

export function confirmDialog({ title, message, ok = t('ok'), danger = false }) {
  return new Promise((resolve) => {
    let result = false;
    sheet({
      title, center: true,
      onClose: () => resolve(result),
      build: ({ close }) => ({
        body: h('p', { text: message }),
        foot: [
          h('button', { class: 'btn ghost', text: t('cancel'), onclick: close }),
          h('button', { class: 'btn ' + (danger ? 'danger' : ''), text: ok, onclick: () => { result = true; close(); } }),
        ],
      }),
    });
  });
}

export const debounce = (fn, ms) => { let id; return (...a) => { clearTimeout(id); id = setTimeout(() => fn(...a), ms); }; };

export function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export const online = () => navigator.onLine !== false;

export async function api(path, opts = {}) {
  const r = await fetch(path, { headers: opts.body ? { 'Content-Type': 'application/json' } : undefined, ...opts });
  if (!r.ok) { const e = new Error('http ' + r.status); e.status = r.status; throw e; }
  return r.json();
}

let cfg = null;
export async function getConfig() {
  if (cfg) return cfg;
  try { cfg = await api('/api/config'); localStorage.setItem('khattet:cfg', JSON.stringify(cfg)); }
  catch (e) { try { cfg = JSON.parse(localStorage.getItem('khattet:cfg')); } catch (_) { /* none */ } }
  return (cfg ||= { tile_url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', tile_attribution: '© OpenStreetMap contributors', max_offline_tiles: 2000, ai_engine: 'builtin' });
}
