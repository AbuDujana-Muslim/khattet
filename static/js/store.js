// Central state: everything lives on the device (localStorage). No accounts.
const KEY = 'khattet:v1';

const defaults = () => ({
  v: 1,
  trips: [],
  activeTripId: null,
  activeDayId: null,
  shopping: [],
  chat: [],
  regions: [],
  settings: { theme: 'auto', lang: 'ar' },
});

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...defaults(), ...JSON.parse(raw) };
  } catch (e) { /* corrupted or blocked storage */ }
  return defaults();
}

export const state = load();
state.settings = { ...defaults().settings, ...state.settings };

const listeners = new Set();
export const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

let timer = null;
let onSaveError = null;
export const setSaveErrorHandler = (fn) => { onSaveError = fn; };

let locked = false;
function save() {
  if (locked) return;
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch (e) { onSaveError && onSaveError(e); }
}

/** Notify views. topic: trips | active | shop | chat | regions | settings */
export function commit(topic = 'trips') {
  clearTimeout(timer);
  timer = setTimeout(save, 120);
  listeners.forEach((fn) => { try { fn(topic); } catch (e) { console.error(e); } });
}

export const flush = () => { clearTimeout(timer); save(); };
export const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);

export const DAY_COLORS = ['#5a6b2a', '#c2692b', '#2b7a8c', '#8e4a8a', '#b58b1f', '#3b6fb5', '#a33b3b'];
export const dayColor = (i) => DAY_COLORS[i % DAY_COLORS.length];

export function getTrip(id = state.activeTripId) {
  return state.trips.find((t) => t.id === id) || null;
}
export function getDay(trip, id = state.activeDayId) {
  return trip?.days.find((d) => d.id === id) || trip?.days[0] || null;
}
export function setActive(tripId, dayId = null) {
  state.activeTripId = tripId;
  const t = getTrip(tripId);
  state.activeDayId = (t && (t.days.find((d) => d.id === dayId) || t.days[0]))?.id || null;
  commit('active');
}
export function newDay() { return { id: uid(), places: [] }; }
export function newPlace(p = {}) {
  return { id: uid(), name: '', lat: null, lng: null, note: '', time: '', cost: 0, ...p };
}
export const hasCoords = (p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lng);

export function createTrip(form) {
  const days = Array.from({ length: form.days }, newDay);
  const names = form.places;
  const per = Math.max(1, Math.ceil(names.length / form.days));
  names.forEach((name, i) => days[Math.min(days.length - 1, Math.floor(i / per))].places.push(newPlace({ name })));
  const trip = {
    id: uid(),
    created: Date.now(),
    name: form.name,
    template: form.template,
    budget: form.budget,
    currency: form.currency,
    people: form.people,
    transport: form.transport,
    pace: form.pace || null,
    difficulty: form.difficulty || null,
    overnight: !!form.overnight,
    days,
    routes: {},
  };
  state.trips.unshift(trip);
  return trip;
}

export function deleteTrip(id) {
  state.trips = state.trips.filter((t) => t.id !== id);
  if (state.activeTripId === id) { state.activeTripId = null; state.activeDayId = null; }
  commit('trips');
}

export function tripStats(trip) {
  const places = trip.days.flatMap((d) => d.places);
  const planned = places.reduce((s, p) => s + (Number(p.cost) || 0), 0);
  return { places: places.length, planned, located: places.filter(hasCoords).length };
}

export function movePlaceToDay(trip, placeId, toDayId) {
  let moved = null;
  for (const d of trip.days) {
    const i = d.places.findIndex((p) => p.id === placeId);
    if (i >= 0) { moved = d.places.splice(i, 1)[0]; break; }
  }
  const to = trip.days.find((d) => d.id === toDayId);
  if (moved && to) to.places.push(moved);
}

/** Erase everything stored on this device and stop further saves (caller reloads the page). */
export function wipe() {
  locked = true;
  clearTimeout(timer);
  try { localStorage.clear(); } catch (e) { /* ignore */ }
}
