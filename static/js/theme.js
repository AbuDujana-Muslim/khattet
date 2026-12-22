import { state } from './store.js';

const mq = window.matchMedia('(prefers-color-scheme: dark)');

export function applyTheme() {
  const pref = state.settings.theme;
  const dark = pref === 'dark' || (pref === 'auto' && mq.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = dark ? '#252b1b' : '#5a6b2a';
}
mq.addEventListener?.('change', applyTheme);
