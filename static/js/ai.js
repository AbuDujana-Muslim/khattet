// "المساعد الذكي": chat with the backend assistant; suggestions can be applied to the trip in one tap.
import { state, subscribe, commit, getTrip, getDay, hasCoords } from './store.js';
import { t, getLang } from './i18n.js';
import { h, icon, ic, esc, toast, api, getConfig, online } from './ui.js';
import { optimizeOrder, pathLength } from './geo.js';

let root, list, input, typingEl = null, form, engineNote;
let busy = false;

export function init(el) {
  root = el;
  list = h('div', { class: 'chat' });
  const scroll = h('div', { class: 'chat-scroll' }, list, (engineNote = h('p', { class: 'engine' })));
  input = h('input', { class: 'input', placeholder: t('aiPlaceholder'), maxlength: 500, autocomplete: 'off', enterkeyhint: 'send' });
  form = h('form', { onsubmit: (e) => { e.preventDefault(); send(input.value); } }, input, h('button', { class: 'btn send', 'aria-label': t('send'), html: icon('send') }));
  const quick = h('div', { class: 'quick' }, ['q1', 'q2', 'q3', 'q4'].map((k) => h('button', { type: 'button', text: t(k), onclick: () => send(t(k)) })));
  root.append(scroll, h('div', { class: 'ai-bar' }, quick, form));
  subscribe((topic) => { if (topic === 'chat') render(); });
  render();
  getConfig().then((c) => { engineNote.textContent = c.ai_engine === 'llm' ? t('engineLlm') : t('engineBuiltin'); });
}

export function onShow() { const s = root.querySelector('.chat-scroll'); s.scrollTop = s.scrollHeight; }

function fmt(text) {
  return esc(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
}

function render() {
  list.replaceChildren();
  if (!state.chat.length) list.append(h('div', { class: 'msg bot', html: fmt(t('aiWelcome')) }));
  state.chat.forEach((m, i) => {
    const el = h('div', { class: 'msg ' + m.role, html: fmt(m.text) });
    (m.actions || []).forEach((a, k) => {
      el.append(h('div', { class: 'act' }, h('button', { class: 'btn small', disabled: !!a.applied, onclick: () => applyAction(i, k) }, ic(a.applied ? 'check' : 'route', 18), a.applied ? t('applied') : a.label || t('apply'))));
    });
    list.append(el);
  });
  if (typingEl) list.append(typingEl);
  const s = root.querySelector('.chat-scroll');
  requestAnimationFrame(() => { s.scrollTop = s.scrollHeight; });
}

function compactTrip() {
  const trip = getTrip();
  if (!trip) return null;
  return {
    name: trip.name, template: trip.template, budget: trip.budget, currency: trip.currency, people: trip.people,
    transport: trip.transport, difficulty: trip.difficulty, overnight: trip.overnight, activeDayId: state.activeDayId,
    days: trip.days.map((d, i) => ({ id: d.id, label: t('dayN', { n: i + 1 }), places: d.places.map((p) => ({ id: p.id, name: p.name, lat: p.lat, lng: p.lng, cost: p.cost, time: p.time })) })),
  };
}

function localFallback(text) {
  const trip = getTrip();
  const day = getDay(trip);
  if (trip && day && /ترتيب|مسار|route|order|optimi/i.test(text)) {
    const loc = day.places.filter(hasCoords);
    if (loc.length >= 3) {
      const pts = loc.map((p) => ({ lat: p.lat, lng: p.lng }));
      const order = optimizeOrder(pts);
      const ids = order.map((i) => loc[i].id).concat(day.places.filter((p) => !hasCoords(p)).map((p) => p.id));
      const saved = Math.round((1 - pathLength(pts, order) / (pathLength(pts, pts.map((_, i) => i)) || 1)) * 100);
      return { reply: t('aiOfflineRoute', { names: order.map((i) => loc[i].name).join(' ← '), pct: Math.max(0, saved) }), actions: [{ type: 'reorder', dayId: day.id, order: ids, label: t('applyOrder') }] };
    }
  }
  return { reply: t('aiOffline'), actions: [] };
}

async function send(text) {
  text = text.trim();
  if (!text || busy) return;
  busy = true;
  input.value = '';
  state.chat.push({ role: 'user', text });
  typingEl = h('div', { class: 'msg bot' }, h('span', { class: 'typing' }, h('i'), h('i'), h('i')));
  commit('chat');
  const history = state.chat.slice(-7, -1).map((m) => ({ role: m.role === 'bot' ? 'assistant' : 'user', text: m.text }));
  let res;
  try {
    if (!online()) throw new Error('offline');
    res = await api('/api/assistant', { method: 'POST', body: JSON.stringify({ message: text, lang: getLang(), trip: compactTrip(), history }) });
  } catch (e) {
    res = e.status === 429 ? { reply: t('aiBusy'), actions: [] } : localFallback(text);
  }
  typingEl = null;
  state.chat.push({ role: 'bot', text: res.reply, actions: res.actions || [] });
  if (state.chat.length > 40) state.chat = state.chat.slice(-40);
  busy = false;
  commit('chat');
}

function applyAction(msgIdx, k) {
  const a = state.chat[msgIdx]?.actions?.[k];
  const trip = getTrip();
  if (!a || !trip) return;
  const day = trip.days.find((d) => d.id === a.dayId);
  if (!day) { toast(t('aiDayGone'), 'error'); return; }
  if (a.type === 'reorder') {
    day.places.sort((x, y) => a.order.indexOf(x.id) - a.order.indexOf(y.id));
  } else if (a.type === 'times') {
    day.places.forEach((p) => { if (a.times[p.id]) p.time = a.times[p.id]; });
  }
  a.applied = true;
  commit('trips');
  commit('chat');
  toast(t('applyDone'), 'success');
}
