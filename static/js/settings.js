// "إعدادات": theme, language, offline maps manager, clear data, install.
import { state, commit, wipe, flush } from './store.js';
import { t, getLang, setLang, locale } from './i18n.js';
import { h, icon, ic, toast, confirmDialog } from './ui.js';
import { router } from './router.js';
import * as offline from './offline.js';
import { applyTheme } from './theme.js';

let root, deferredPrompt = null;
export const VERSION = '2.0.0';

window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; if (root) render(); });
window.addEventListener('appinstalled', () => { deferredPrompt = null; toast(t('installed'), 'success'); if (root) render(); });

export function init(el) { root = el; render(); offline.onChange(() => render()); }

const seg = (items, current, onPick) => h('div', { class: 'seg', role: 'group' }, items.map(([v, label, ico]) => h('button', { type: 'button', 'aria-pressed': String(current === v), onclick: () => onPick(v) }, ico && ic(ico, 18), label)));

async function render() {
  const top = root.scrollTop;
  root.replaceChildren();
  const s = state.settings;

  root.append(
    h('div', { class: 'group' }, h('h3', { text: t('appearance') }),
      seg([['auto', t('themeAuto'), 'auto'], ['light', t('themeLight'), 'sun'], ['dark', t('themeDark'), 'moon']], s.theme, (v) => { s.theme = v; commit('settings'); applyTheme(); render(); })),
    h('div', { class: 'group' }, h('h3', { text: t('language') }),
      seg([['ar', 'العربية'], ['en', 'English']], s.lang, (v) => { if (v === s.lang) return; s.lang = v; flush(); setLang(v); location.reload(); })),
  );

  // offline map (one PMTiles file)
  const st = await offline.status();
  const box = h('div', { class: 'group' }, h('h3', { text: t('offlineMaps') }));
  if (st.saved) {
    box.append(h('div', { class: 'region' },
      h('div', { class: 'info' }, h('b', { text: t('mapOnDevice') }), h('small', { text: `\u2066${offline.fmtBytes(st.size)}${st.date ? ' · ' + new Date(st.date).toLocaleDateString(locale()) : ''}\u2069${st.outdated ? ' · ' + t('dlOutdated') : ''}` })),
      h('button', { class: 'icon-btn danger', 'aria-label': t('delete'), html: icon('trash'), onclick: async () => {
        if (await confirmDialog({ title: t('deleteMap'), message: t('deleteMapMsg'), ok: t('delete'), danger: true })) { await offline.deleteMap(); toast(t('deleted'), 'success'); }
      } })));
  } else box.append(h('p', { class: 'muted', text: t('noMapYet') }));
  box.append(h('button', { class: 'btn secondary block', style: { marginTop: '12px' }, onclick: () => offline.openDownloadSheet() }, ic('download', 18), st.saved ? t('manageMap') : t('downloadNewRegion')));
  root.append(box);

  // install
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.matchMedia('(display-mode: standalone)').matches;
  if (deferredPrompt || isIos) {
    root.append(h('div', { class: 'group' }, h('h3', { text: t('installApp') }),
      deferredPrompt
        ? h('button', { class: 'btn block', onclick: async () => { deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt = null; render(); } }, ic('install', 18), t('installApp'))
        : h('p', { class: 'muted', text: t('installIos') })));
  }

  // storage + clear
  let usage = '';
  try { if (navigator.storage?.estimate) { const e = await navigator.storage.estimate(); usage = `${t('storageUsed')}: ${offline.fmtBytes(e.usage || 0)}`; } } catch (e) { /* ignore */ }
  root.append(
    h('div', { class: 'group' }, h('h3', { text: t('data') }), usage && h('p', { class: 'muted', text: usage }),
      h('button', { class: 'btn danger-ghost block', style: { marginTop: '10px' }, onclick: async () => {
        if (!(await confirmDialog({ title: t('clearData'), message: t('clearDataMsg'), ok: t('clearData'), danger: true }))) return;
        await offline.clearAll();
        wipe();
        location.reload();
      } }, ic('trash', 18), t('clearData'))),
    h('p', { class: 'version', text: `خطط · Khattet v${VERSION}` }),
  );
  root.scrollTop = top;
}
