// Khattet entry point: theme, language, bottom navigation, service worker.
import { state, subscribe, setSaveErrorHandler, flush } from './store.js';
import { t, setLang, getLang } from './i18n.js';
import { applyTheme } from './theme.js';
import { h, icon, $, toast } from './ui.js';
import { router } from './router.js';
import * as trips from './trips.js';
import * as mapView from './map.js';
import * as ai from './ai.js';
import * as shop from './shop.js';
import * as settings from './settings.js';

setLang(state.settings.lang);
applyTheme();
setSaveErrorHandler(() => toast(t('storageFull'), 'error', 6000));

const VIEWS = [
  ['trips', 'navTrips', 'trips'],
  ['map', 'navMap', 'map'],
  ['ai', 'navAi', 'ai'],
  ['shop', 'navShop', 'cart'],
  ['settings', 'navSettings', 'settings'],
];
const sections = Object.fromEntries(VIEWS.map(([id]) => [id, $(`#v-${id}`)]));
const nav = $('#bottomNav');

VIEWS.forEach(([id, key, ico]) => {
  nav.append(h('button', { class: 'nav-btn', dataset: { view: id }, onclick: () => router.go(id) }, h('span', { html: icon(ico, 24), style: { display: 'inline-flex' } }), h('span', { text: t(key) })));
});

router.go = (id) => {
  if (!sections[id]) return;
  const prev = router.current;
  if (prev === 'map' && id !== 'map') mapView.onHide();
  router.current = id;
  for (const [vid, el] of Object.entries(sections)) el.hidden = vid !== id;
  nav.querySelectorAll('.nav-btn').forEach((b) => (b.dataset.view === id ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  const key = VIEWS.find(([v]) => v === id)[1];
  $('#screenTitle').textContent = id === 'trips' ? t('appName') : t(key);
  if (id === 'map') mapView.onShow();
  if (id === 'ai') ai.onShow();
};

trips.init(sections.trips);
mapView.init(sections.map);
ai.init(sections.ai);
shop.init(sections.shop);
settings.init(sections.settings);
router.go('trips');

window.addEventListener('offline', () => toast(t('nowOffline'), 'warn', 4500));
window.addEventListener('online', () => toast(t('nowOnline'), 'success'));
window.addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });

// keep the OS from evicting saved maps when storage is tight
navigator.storage?.persist?.().catch(() => {});

if ('serviceWorker' in navigator) {
  let had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) toast(t('updated'), 'info', 6000); had = true; });
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
void subscribe; void getLang;
