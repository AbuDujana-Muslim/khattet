// "مشتريات": a plain checklist — add items, tick them off. No expense splitting.
import { state, subscribe, commit, uid } from './store.js';
import { t } from './i18n.js';
import { h, icon, ic, toast } from './ui.js';

let root, listEl, input, progress, suggestEl, clearBtn;

export function init(el) {
  root = el;
  input = h('input', { class: 'input', placeholder: t('itemPh'), maxlength: 80, autocomplete: 'off', enterkeyhint: 'done' });
  const form = h('form', { class: 'add-row', onsubmit: (e) => { e.preventDefault(); add(input.value); input.value = ''; input.focus(); } }, input, h('button', { class: 'btn', 'aria-label': t('add'), html: icon('plus') }));
  progress = h('p', { class: 'progress-line' });
  listEl = h('ul', { class: 'items' });
  suggestEl = h('div', {});
  clearBtn = h('button', { class: 'btn ghost small', onclick: () => { state.shopping = state.shopping.filter((i) => !i.done); commit('shop'); } }, t('clearDone'));
  root.append(form, progress, listEl, suggestEl);
  subscribe((topic) => { if (topic === 'shop') render(); });
  render();
}

function add(text) {
  text = text.trim();
  if (!text) return;
  if (state.shopping.some((i) => i.text === text && !i.done)) { toast(t('itemExists'), 'warn'); return; }
  state.shopping.unshift({ id: uid(), text, done: false });
  commit('shop');
}

function render() {
  const items = [...state.shopping].sort((a, b) => a.done - b.done);
  const done = items.filter((i) => i.done).length;
  listEl.replaceChildren(...items.map((it) => h('li', { class: 'item' + (it.done ? ' done' : '') },
    h('label', {}, h('input', { type: 'checkbox', checked: it.done, onchange: (e) => { it.done = e.target.checked; commit('shop'); } }), h('span', { text: it.text })),
    h('button', { class: 'icon-btn on-surface', 'aria-label': t('delete'), html: icon('x', 20), onclick: () => { state.shopping = state.shopping.filter((i) => i.id !== it.id); commit('shop'); } }),
  )));
  progress.replaceChildren(h('span', { text: items.length ? t('doneOf', { done, total: items.length }) : t('listEmpty') }), done ? clearBtn : '');
  const have = new Set(state.shopping.map((i) => i.text));
  const sugg = t('shopSuggest').split('|').filter((s) => !have.has(s));
  suggestEl.replaceChildren(sugg.length ? h('div', {}, h('p', { class: 'sec-title', text: t('suggestions') }), h('div', { class: 'quick', style: { flexWrap: 'wrap' } }, sugg.map((s) => h('button', { type: 'button', text: '+ ' + s, onclick: () => add(s) })))) : '');
}
