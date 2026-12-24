// The assistant is limited to Syrian place lookup/recommendations and daily route ordering.
import { state, subscribe, commit, getTrip, getDay, newPlace } from './store.js';
import { t, getLang } from './i18n.js';
import { h, icon, ic, esc, toast, api, online } from './ui.js';
import { router } from './router.js';
import * as mapView from './map.js';

let root, list, input, typingEl = null, form, engineNote;
let busy = false;

const routeIntent = (text) => {
  const context = /مسار|الطريق|طريق|محطات|محطة|route|stops|day|اليوم/i;
  const action = /ترتيب|رتّ?ب|أقصر|اقصر|اختصر|shortest|shorter|order|optimi[sz]e|reorder/i;
  return (context.test(text) && action.test(text)) || (action.test(text) && context.test(text));
};
const recommendIntent = (text) => /اقترح|اقتراح|رشح|رشّح|معالم|أماكن.{0,20}(?:قريب|مناسب)|recommend|suggest|nearby|what.{0,20}visit/i.test(text);
const searchIntent = (text) => /ابحث|أبحث|بحث|اعثر|دور.{0,12}على|أين|وين|find|search|where is|look up/i.test(text);
const SYRIA_BOUNDS = { west: 35.6, east: 42.5, south: 32.2, north: 37.4 };

export function init(el) {
  root = el;
  list = h('div', { class: 'chat' });
  const scroll = h('div', { class: 'chat-scroll' }, list, (engineNote = h('p', { class: 'engine' })));
  input = h('input', { class: 'input', placeholder: t('aiPlaceholder'), maxlength: 500, autocomplete: 'off', enterkeyhint: 'send' });
  form = h('form', { onsubmit: (e) => { e.preventDefault(); send(input.value); } },
    input,
    h('button', { class: 'btn send', 'aria-label': t('send'), html: icon('send') }),
  );
  const quick = h('div', { class: 'quick' }, [
    ['aiQuickRoute', 'route'],
    ['aiQuickRecommend', 'recommend'],
    ['aiQuickSearch', 'search'],
  ].map(([key, intent]) => h('button', {
    type: 'button', text: t(key), onclick: () => send(t(key), intent),
  })));
  root.append(scroll, h('div', { class: 'ai-bar' }, quick, form));
  subscribe((topic) => { if (['chat', 'trips', 'active'].includes(topic)) render(); });
  window.addEventListener('online', renderConnectionStatus);
  window.addEventListener('offline', renderConnectionStatus);
  render();
}

export function onShow() { const s = root.querySelector('.chat-scroll'); s.scrollTop = s.scrollHeight; }

function fmt(text) {
  return esc(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
}

function renderConnectionStatus() {
  if (!engineNote) return;
  const isOnline = online();
  engineNote.textContent = isOnline ? t('engineBuiltin') : t('aiInternetRequired');
  engineNote.classList.toggle('offline', !isOnline);
}

function render() {
  list.replaceChildren();
  if (!state.chat.length) list.append(h('div', { class: 'msg bot', html: fmt(t('aiWelcome')) }));
  state.chat.forEach((m, i) => {
    const el = h('div', { class: 'msg ' + m.role, html: fmt(m.text) });
    (m.results || []).forEach((place, resultIndex) => {
      const trip = getTrip();
      const day = getDay(trip);
      const name = place.name || place.display?.split(',')[0] || t('unnamed');
      const actions = h('div', { class: 'assistant-result-actions' },
        h('button', { class: 'btn small secondary', type: 'button', onclick: () => showOnMap(place, false) }, t('aiShowOnMap')),
        h('button', { class: 'btn small secondary', type: 'button', onclick: () => showOnMap(place, true) }, t('aiPinOnMap')),
        h('button', {
          class: 'btn small',
          type: 'button',
          disabled: !trip || !day,
          onclick: () => addToDay(i, resultIndex),
        }, t('aiAddToDay')),
      );
      el.append(h('div', { class: 'assistant-result' },
        h('strong', { text: name }),
        (place.display || place.display_name) && h('small', { class: 'assistant-result-address', text: place.display || place.display_name }),
        h('code', { class: 'assistant-result-coordinates', text: `${place.lat}, ${place.lng}` }),
        actions,
      ));
    });
    (m.actions || []).forEach((a, k) => {
      el.append(h('div', { class: 'act' }, h('button', {
        class: 'btn small', disabled: !!a.applied, onclick: () => applyAction(i, k),
      }, ic(a.applied ? 'check' : 'route', 18), a.applied ? t('applied') : a.label || t('apply'))));
    });
    list.append(el);
  });
  if (typingEl) list.append(typingEl);
  renderConnectionStatus();
  const scroll = root.querySelector('.chat-scroll');
  requestAnimationFrame(() => { scroll.scrollTop = scroll.scrollHeight; });
}

function compactTrip() {
  const trip = getTrip();
  if (!trip) return null;
  return {
    name: trip.name,
    transport: trip.transport,
    activeDayId: state.activeDayId,
    days: trip.days.map((day, i) => ({
      id: day.id,
      label: t('dayN', { n: i + 1 }),
      places: day.places.map((place) => ({ id: place.id, name: place.name, lat: place.lat, lng: place.lng })),
    })),
  };
}

function placeQuery(text, intent) {
  let query = text
    .replace(/^(?:اقترح|اقتراح|رشّح|رشح|ابحث|أبحث|بحث|اعثر|find|search|look up|recommend|suggest)\s*/i, '')
    .replace(/^(?:لي\s*)?(?:عن\s*)?/i, '')
    .replace(/(?:على الخريطة|قريبة من موقعي|قريب(?:ة)? من هنا|قريب(?:ة)?|near me|nearby)/gi, '')
    .trim()
    .replace(/^[،,:;\s]+|[،,:;\s]+$/g, '');
  const generic = /^(?:مكان|أماكن|معالم|places?|spots?)(?:\s+(?:في|in)\s+(?:سوريا|syria))?$/i.test(query);
  if (generic || query.length < 2) {
    query = intent === 'recommend'
      ? t('aiRecommendDefault')
      : t('aiSearchDefault');
  }
  if (!/(?:سوريا|\bsyria\b)/i.test(query)) query += getLang() === 'ar' ? '، سوريا' : ', Syria';
  return query.slice(0, 120);
}

function isInSyria(place) {
  return Number.isFinite(place.lat) && Number.isFinite(place.lng)
    && place.lng >= SYRIA_BOUNDS.west && place.lng <= SYRIA_BOUNDS.east
    && place.lat >= SYRIA_BOUNDS.south && place.lat <= SYRIA_BOUNDS.north;
}

async function lookupPlaces(text, intent) {
  const center = mapView.currentCenter();
  const params = new URLSearchParams({
    q: placeQuery(text, intent),
    lat: String(center.lat),
    lon: String(center.lng),
    lang: getLang(),
    limit: '10',
  });
  const response = await api(`/api/geocode?${params}`);
  return (Array.isArray(response) ? response : []).filter(isInSyria).slice(0, 5);
}

function addBot(text, extra = {}) {
  state.chat.push({ role: 'bot', text, actions: [], ...extra });
}

async function send(text, forcedIntent = null) {
  text = text.trim();
  if (!text || busy) return;
  busy = true;
  input.value = '';
  state.chat.push({ role: 'user', text });
  typingEl = h('div', { class: 'msg bot' }, h('span', { class: 'typing' }, h('i'), h('i'), h('i')));
  commit('chat');

  const intent = forcedIntent || (routeIntent(text) ? 'route' : recommendIntent(text) ? 'recommend' : searchIntent(text) ? 'search' : 'out_of_scope');
  try {
    if (!online()) {
      addBot(t('aiInternetRequired'));
    } else if (intent === 'route') {
      const response = await api('/api/assistant', {
        method: 'POST',
        body: JSON.stringify({ message: text, lang: getLang(), trip: compactTrip() }),
      });
      addBot(response.reply, { actions: response.actions || [] });
    } else if (intent === 'search' || intent === 'recommend') {
      const results = await lookupPlaces(text, intent);
      addBot(results.length ? t('aiResultsFound', { n: results.length }) : t('aiNoMatches'), { results });
    } else {
      addBot(t('aiOutOfScope'));
    }
  } catch (error) {
    if (error.status === 429) addBot(t('aiBusy'));
    else if (!online()) addBot(t('aiInternetRequired'));
    else {
      console.error('Assistant request failed', error);
      addBot(t('aiRequestFailed'));
    }
  }
  typingEl = null;
  if (state.chat.length > 40) state.chat = state.chat.slice(-40);
  busy = false;
  commit('chat');
}

async function showOnMap(place, pin) {
  try {
    router.go('map');
    await mapView.showSearchResult(place, { pin });
  } catch (error) {
    console.error('Could not show assistant search result on map', error);
    toast(t('aiMapFailed'), 'error');
  }
}

function addToDay(messageIndex, resultIndex) {
  const place = state.chat[messageIndex]?.results?.[resultIndex];
  const trip = getTrip();
  const day = getDay(trip);
  if (!place || !trip || !day) {
    toast(t('aiAddRequiresTrip'), 'warn');
    return;
  }
  day.places.push(newPlace({
    name: place.name || place.display?.split(',')[0] || t('unnamed'),
    lat: place.lat,
    lng: place.lng,
  }));
  commit('trips');
  toast(t('aiAddedToDay'), 'success');
}

function applyAction(messageIndex, actionIndex) {
  const action = state.chat[messageIndex]?.actions?.[actionIndex];
  const trip = getTrip();
  if (!action || !trip) return;
  const day = trip.days.find((item) => item.id === action.dayId);
  if (!day) { toast(t('aiDayGone'), 'error'); return; }
  if (action.type === 'reorder') {
    day.places.sort((a, b) => action.order.indexOf(a.id) - action.order.indexOf(b.id));
  }
  action.applied = true;
  commit('trips');
  commit('chat');
  toast(t('applyDone'), 'success');
}
