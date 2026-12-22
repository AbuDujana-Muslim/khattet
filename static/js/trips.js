// "رحلاتي": trips list, trip creation (city / wild templates), day tabs, drag & drop places.
import { state, subscribe, commit, getTrip, getDay, setActive, createTrip, deleteTrip, newDay, newPlace, hasCoords, tripStats, movePlaceToDay, dayColor } from './store.js';
import { t, getLang, locale } from './i18n.js';
import { h, icon, ic, toast, sheet, confirmDialog, debounce, api, online, download } from './ui.js';
import { router } from './router.js';
import { optimizeOrder, pathLength, dayStats, fmtDist, fmtDur } from './geo.js';
import * as mapView from './map.js';

let root;
let view = 'list';
let sortable = null;

const CURRENCIES = ['USD', 'EUR', 'TRY', 'SYP', 'SAR', 'AED', 'JOD', 'EGP'];
export const dayLabel = (i) => t('dayN', { n: i + 1 });

export function init(el) {
  root = el;
  subscribe((topic) => { if (['trips', 'active', 'settings', 'routes'].includes(topic)) render(); });
  router.hooks.openTrip = (id) => { setActive(id); view = 'detail'; render(); };
  router.hooks.editPlace = (placeId) => {
    const trip = getTrip();
    const day = trip?.days.find((d) => d.places.some((p) => p.id === placeId));
    if (day) { router.go('trips'); view = 'detail'; placeSheet({ placeId, dayId: day.id }); }
  };
  render();
}

function render() {
  const top = root.scrollTop;
  if (sortable) { sortable.destroy(); sortable = null; }
  root.replaceChildren();
  const trip = view === 'detail' ? getTrip() : null;
  if (!trip) { view = 'list'; renderList(); } else renderDetail(trip);
  root.scrollTop = top;
}

// ------------------------------------------------------------------ list
function renderList() {
  if (!state.trips.length) {
    root.append(
      h('div', { class: 'empty' },
        h('div', { html: icon('trips', 64), style: { color: 'var(--primary)' } }),
        h('h2', { text: t('noTripsTitle') }),
        h('p', { text: t('noTripsText') }),
        h('button', { class: 'btn', onclick: newTripSheet }, ic('plus'), t('newTrip')),
      ),
    );
    return;
  }
  for (const trip of state.trips) {
    const st = tripStats(trip);
    root.append(
      h('button', { class: 'card trip-card', onclick: () => { setActive(trip.id); view = 'detail'; render(); } },
        h('span', { class: 'badge ' + (trip.template === 'wild' ? 'wild' : '') }, ic(trip.template === 'wild' ? 'tree' : 'city', 16), t(trip.template === 'wild' ? 'tplWild' : 'tplCity')),
        h('h3', { text: trip.name }),
        h('div', { class: 'meta' },
          h('span', { text: t('nDays', { n: trip.days.length }) }),
          h('span', { text: t('nPlaces', { n: st.places }) }),
          trip.budget > 0 && h('span', { text: `${Number(trip.budget).toLocaleString(locale())} ${trip.currency}` }),
        ),
      ),
    );
  }
  root.append(h('button', { class: 'btn fab', onclick: newTripSheet }, ic('plus'), t('newTrip')));
}

// ------------------------------------------------------------------ new trip
function select(options, value) {
  const s = h('select', { class: 'input' }, options.map(([v, label]) => h('option', { value: v, text: label })));
  s.value = value;
  return s;
}
const field = (label, input, hint) => h('div', { class: 'field' }, h('label', { text: label }), input, hint && h('span', { class: 'hint', text: hint }));

function newTripSheet() {
  let tpl = 'city';
  sheet({
    title: t('newTrip'),
    build: ({ close }) => {
      const name = h('input', { class: 'input', maxlength: 60, placeholder: t('tripNamePh'), autocomplete: 'off' });
      const places = h('textarea', { class: 'input', placeholder: t('placesPh') });
      const budget = h('input', { class: 'input', type: 'number', inputmode: 'decimal', min: 0, placeholder: '0' });
      const cur = select(CURRENCIES.map((c) => [c, c]), localStorage.getItem('khattet:cur') || 'USD');
      const days = h('input', { class: 'input', type: 'number', inputmode: 'numeric', min: 1, max: 14, value: 1 });
      const people = h('input', { class: 'input', type: 'number', inputmode: 'numeric', min: 1, max: 99, value: 4 });
      const transport = select([['foot', t('walk')], ['driving', t('car')]], 'foot');
      const pace = select([['relaxed', t('paceRelaxed')], ['normal', t('paceNormal')], ['packed', t('pacePacked')]], 'normal');
      const diff = select([['easy', t('diffEasy')], ['medium', t('diffMedium')], ['hard', t('diffHard')]], 'medium');
      const overnight = h('input', { type: 'checkbox' });
      const essentials = h('input', { type: 'checkbox', checked: true });

      const cityBox = h('div', {}, field(t('transport'), transport), field(t('pace'), pace));
      const wildBox = h('div', { hidden: true },
        field(t('difficulty'), diff),
        h('label', { class: 'check' }, overnight, t('overnight')),
        h('label', { class: 'check' }, essentials, t('addEssentials')),
      );
      const btnCity = h('button', { type: 'button', 'aria-pressed': 'true' }, ic('city', 30), t('tplCity'), h('small', { text: t('tplCityHint') }));
      const btnWild = h('button', { type: 'button', 'aria-pressed': 'false' }, ic('tree', 30), t('tplWild'), h('small', { text: t('tplWildHint') }));
      const setTpl = (v) => {
        tpl = v;
        btnCity.setAttribute('aria-pressed', v === 'city');
        btnWild.setAttribute('aria-pressed', v === 'wild');
        cityBox.hidden = v !== 'city';
        wildBox.hidden = v !== 'wild';
        if (v === 'wild' && !name.value) name.placeholder = t('tripNameWildPh');
        if (v === 'city' && !name.value) name.placeholder = t('tripNamePh');
      };
      btnCity.onclick = () => setTpl('city');
      btnWild.onclick = () => setTpl('wild');

      const submit = () => {
        const nm = name.value.trim();
        const nDays = Math.round(Number(days.value));
        if (!nm) { toast(t('errName'), 'error'); name.focus(); return; }
        if (!(nDays >= 1 && nDays <= 14)) { toast(t('errDays'), 'error'); return; }
        const list = places.value.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 40);
        localStorage.setItem('khattet:cur', cur.value);
        const trip = createTrip({
          name: nm, template: tpl, places: list, days: nDays,
          budget: Math.max(0, Number(budget.value) || 0), currency: cur.value,
          people: Math.max(1, Math.round(Number(people.value)) || 1),
          transport: tpl === 'city' ? transport.value : 'foot',
          pace: tpl === 'city' ? pace.value : null,
          difficulty: tpl === 'wild' ? diff.value : null,
          overnight: tpl === 'wild' && overnight.checked,
        });
        if (tpl === 'wild' && essentials.checked) {
          const have = new Set(state.shopping.map((i) => i.text));
          t('essentials').split('|').forEach((text) => { if (!have.has(text)) state.shopping.push({ id: Math.random().toString(36).slice(2), text, done: false }); });
          commit('shop');
        }
        setActive(trip.id);
        view = 'detail';
        close();
        render();
        toast(t('tripCreated'), 'success');
        geocodeTrip(trip.id);
      };

      return {
        body: h('div', {},
          h('div', { class: 'tpl' }, btnCity, btnWild),
          field(t('tripName'), name),
          field(t('placesToVisit'), places, t('placesHint')),
          h('div', { class: 'row' }, field(t('budget'), budget), field(t('currency'), cur)),
          h('div', { class: 'row' }, field(t('duration'), days, t('days')), field(t('people'), people)),
          cityBox, wildBox,
        ),
        foot: [h('button', { class: 'btn block', onclick: submit }, ic('check'), t('createTrip'))],
      };
    },
  });
}

async function geocodeTrip(tripId) {
  const trip = getTrip(tripId);
  if (!trip) return;
  const todo = trip.days.flatMap((d) => d.places).filter((p) => !hasCoords(p) && p.name);
  if (!todo.length) return;
  if (!online()) { toast(t('locOfflineHint'), 'warn', 5000); return; }
  let found = 0;
  toast(t('locating', { n: todo.length }), 'info', 2500);
  for (const p of todo) {
    try {
      const anchor = trip.days.flatMap((d) => d.places).find(hasCoords);
      const q = new URLSearchParams({ q: p.name, limit: 1, lang: getLang() });
      if (anchor) { q.set('lat', anchor.lat); q.set('lon', anchor.lng); }
      const res = await api('/api/geocode?' + q);
      if (res[0] && getTrip(tripId)) { p.lat = res[0].lat; p.lng = res[0].lng; found++; commit('trips'); }
    } catch (e) { if (e.status === 429) break; }
  }
  toast(t('locatedN', { n: found, total: todo.length }), found ? 'success' : 'warn', 4500);
}

// ------------------------------------------------------------------ detail
function renderDetail(trip) {
  const day = getDay(trip);
  const di = trip.days.indexOf(day);
  const color = dayColor(di);
  const st = tripStats(trip);

  root.append(
    h('div', { class: 'detail-head' },
      h('button', { class: 'icon-btn on-surface', 'aria-label': t('back'), html: icon('back'), onclick: () => { view = 'list'; render(); } }),
      h('h2', { text: trip.name }),
      h('button', { class: 'icon-btn on-surface', 'aria-label': t('exportPdf'), html: icon('share'), onclick: () => exportSheet(trip) }),
      h('button', { class: 'icon-btn on-surface', 'aria-label': t('editTrip'), html: icon('edit'), onclick: () => editTripSheet(trip) }),
      h('button', { class: 'icon-btn danger', 'aria-label': t('deleteTrip'), html: icon('trash'), onclick: async () => {
        if (await confirmDialog({ title: t('deleteTrip'), message: t('deleteTripMsg', { name: trip.name }), ok: t('delete'), danger: true })) { view = 'list'; deleteTrip(trip.id); toast(t('deleted'), 'success'); }
      } }),
    ),
  );

  const chips = h('div', { class: 'chips' },
    h('span', { class: 'badge ' + (trip.template === 'wild' ? 'wild' : '') }, ic(trip.template === 'wild' ? 'tree' : 'city', 16), t(trip.template === 'wild' ? 'tplWild' : 'tplCity')),
    h('span', { class: 'chip' }, ic('users', 16), trip.people),
    h('span', { class: 'chip' }, ic('route', 16), t(trip.transport === 'driving' ? 'car' : 'walk')),
    trip.difficulty && h('span', { class: 'chip', text: t('diff' + trip.difficulty[0].toUpperCase() + trip.difficulty.slice(1)) }),
    trip.overnight && h('span', { class: 'chip', text: t('overnight') }),
  );
  const summary = h('div', { class: 'summary' }, chips);
  if (trip.budget > 0) {
    const pct = Math.min(100, (st.planned / trip.budget) * 100);
    const over = st.planned > trip.budget;
    summary.append(
      h('div', {},
        h('div', { class: 'bar' + (over ? ' over' : ''), role: 'progressbar', 'aria-valuenow': Math.round(pct), 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('i', { style: { width: pct + '%' } })),
        h('div', { class: 'bar-label' },
          h('span', { text: `${t('planned')}: ${st.planned.toLocaleString(locale())} ${trip.currency}` }),
          h('span', { text: `${t('budget')}: ${Number(trip.budget).toLocaleString(locale())} ${trip.currency}` }),
        ),
      ),
    );
  }
  root.append(summary);

  // day tabs
  const tabs = h('div', { class: 'day-tabs', role: 'tablist' });
  trip.days.forEach((d, i) => tabs.append(h('button', { class: 'tab', role: 'tab', 'aria-selected': d.id === day.id, text: dayLabel(i), onclick: () => setActive(trip.id, d.id) })));
  tabs.append(h('button', { class: 'tab add', 'aria-label': t('addDay'), html: icon('plus', 20), onclick: () => {
    if (trip.days.length >= 14) { toast(t('errDays'), 'error'); return; }
    const d = newDay(); trip.days.push(d); commit('trips'); setActive(trip.id, d.id);
  } }));
  root.append(tabs);

  // places (drag & drop)
  const ul = h('ul', { class: 'places', style: { '--day': color } });
  day.places.forEach((p, i) => {
    ul.append(
      h('li', { class: 'place', dataset: { id: p.id } },
        h('div', { class: 'grip', html: icon('grip'), 'aria-label': t('drag'), title: t('drag') }),
        h('div', { class: 'num', text: i + 1 }),
        h('button', { class: 'body', onclick: () => placeSheet({ placeId: p.id, dayId: day.id }) },
          h('span', { class: 'name', text: p.name || t('unnamed') }),
          h('span', { class: 'sub' },
            p.time && h('span', { text: p.time }),
            Number(p.cost) > 0 && h('span', { text: `${Number(p.cost).toLocaleString(locale())} ${trip.currency}` }),
            !hasCoords(p) && h('span', { class: 'warn', text: t('noLocation') }),
            p.note && h('span', { text: p.note.length > 28 ? p.note.slice(0, 28) + '…' : p.note }),
          ),
        ),
        hasCoords(p) && h('button', { class: 'icon-btn on-surface', 'aria-label': t('navigate'), html: icon('nav'), onclick: () => { router.go('map'); mapView.navigateTo(p.id); } }),
      ),
    );
  });
  if (!day.places.length) root.append(h('div', { class: 'empty' }, h('p', { text: t('noPlacesDay') })));
  else root.append(ul);

  root.append(h('div', { style: { marginTop: '14px' } }, h('button', { class: 'btn block', onclick: () => placeSheet({ dayId: day.id }) }, ic('plus'), t('addPlace'))));

  const ds = dayStats(trip, day);
  if (ds) {
    root.append(h('div', { class: 'day-stats' },
      h('span', { text: `${t('distance')}: ${fmtDist(ds.distance, getLang())}` }),
      h('span', { text: `${t('travelTime')}: ${fmtDur(ds.duration, getLang())}` }),
      !ds.road && h('span', { text: t('estimated') }),
    ));
  }

  const located = day.places.filter(hasCoords).length;
  root.append(h('div', { class: 'day-footer' },
    h('button', { class: 'btn secondary small', onclick: () => optimizeDay(trip, day) }, ic('route', 18), t('smartOrder')),
    h('button', { class: 'btn secondary small', onclick: () => { mapView.showDay(trip.id, day.id); router.go('map'); } }, ic('map', 18), t('showOnMap')),
    trip.days.length > 1 && h('button', { class: 'btn danger-ghost small', onclick: async () => {
      if (await confirmDialog({ title: t('deleteDay'), message: t('deleteDayMsg', { n: day.places.length }), ok: t('delete'), danger: true })) {
        trip.days = trip.days.filter((d) => d.id !== day.id); commit('trips'); setActive(trip.id, trip.days[Math.max(0, di - 1)].id);
      }
    } }, ic('trash', 18), t('deleteDay')),
  ));

  if (ul.isConnected && typeof Sortable !== 'undefined') {
    sortable = Sortable.create(ul, {
      handle: '.grip', animation: 160, ghostClass: 'sortable-ghost', chosenClass: 'sortable-chosen', forceFallback: false,
      onEnd: () => {
        const ids = [...ul.children].map((li) => li.dataset.id);
        day.places.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
        commit('trips'); // map picks this up and redraws markers + route in the new order
      },
    });
  }
  void located;
}

function optimizeDay(trip, day) {
  const loc = day.places.filter(hasCoords);
  if (loc.length < 3) { toast(t('needThree'), 'warn'); return; }
  const pts = loc.map((p) => ({ lat: p.lat, lng: p.lng }));
  const before = pathLength(pts, pts.map((_, i) => i));
  const order = optimizeOrder(pts);
  const after = pathLength(pts, order);
  const rest = day.places.filter((p) => !hasCoords(p));
  const next = order.map((i) => loc[i]).concat(rest);
  if (next.every((p, i) => p === day.places[i])) { toast(t('alreadyBest'), 'success'); return; }
  day.places = next;
  commit('trips');
  const pct = before ? Math.round((1 - after / before) * 100) : 0;
  toast(t('optimized', { pct: Math.max(0, pct) }), 'success');
}

// ------------------------------------------------------------------ edit trip
function editTripSheet(trip) {
  sheet({
    title: t('editTrip'),
    build: ({ close }) => {
      const name = h('input', { class: 'input', value: trip.name, maxlength: 60 });
      const budget = h('input', { class: 'input', type: 'number', inputmode: 'decimal', min: 0, value: trip.budget || '' });
      const cur = select(CURRENCIES.map((c) => [c, c]), trip.currency);
      const people = h('input', { class: 'input', type: 'number', min: 1, max: 99, value: trip.people });
      const transport = select([['foot', t('walk')], ['driving', t('car')]], trip.transport);
      return {
        body: h('div', {}, field(t('tripName'), name), h('div', { class: 'row' }, field(t('budget'), budget), field(t('currency'), cur)), h('div', { class: 'row' }, field(t('people'), people), field(t('transport'), transport))),
        foot: [h('button', { class: 'btn block', onclick: () => {
          if (!name.value.trim()) { toast(t('errName'), 'error'); return; }
          Object.assign(trip, { name: name.value.trim(), budget: Math.max(0, Number(budget.value) || 0), currency: cur.value, people: Math.max(1, Math.round(Number(people.value)) || 1), transport: transport.value });
          commit('trips'); close(); toast(t('saved'), 'success');
        } }, ic('check'), t('save'))],
      };
    },
  });
}

// ------------------------------------------------------------------ place sheet
export function placeSheet({ placeId = null, dayId, draft = null }) {
  const trip = getTrip();
  if (!trip) return;
  const existing = placeId ? trip.days.flatMap((d) => d.places).find((p) => p.id === placeId) : null;
  const data = draft || { name: existing?.name || '', lat: existing?.lat ?? null, lng: existing?.lng ?? null, note: existing?.note || '', time: existing?.time || '', cost: existing?.cost || '', dayId };

  sheet({
    title: existing ? t('editPlace') : t('addPlace'),
    build: ({ close }) => {
      const name = h('input', { class: 'input', value: data.name, maxlength: 80, placeholder: t('placeNamePh'), autocomplete: 'off' });
      const sugg = h('ul', { class: 'suggest', hidden: true });
      const locText = h('span', { class: 'muted' });
      const note = h('textarea', { class: 'input', placeholder: t('notePh'), maxlength: 400 }); note.value = data.note;
      const time = h('input', { class: 'input', type: 'time', value: data.time });
      const cost = h('input', { class: 'input', type: 'number', inputmode: 'decimal', min: 0, value: data.cost, placeholder: '0' });
      const daySel = select(trip.days.map((d, i) => [d.id, dayLabel(i)]), data.dayId || dayId);

      const paintLoc = () => { locText.textContent = hasCoords(data) ? `${data.lat.toFixed(5)}, ${data.lng.toFixed(5)}` : t('noLocation'); };
      paintLoc();
      const snapshot = () => ({ name: name.value, note: note.value, time: time.value, cost: cost.value, dayId: daySel.value, lat: data.lat, lng: data.lng });

      const search = debounce(async () => {
        const q = name.value.trim();
        sugg.replaceChildren(); sugg.hidden = true;
        if (q.length < 3 || !online()) return;
        try {
          const anchor = trip.days.flatMap((d) => d.places).find(hasCoords);
          const params = new URLSearchParams({ q, lang: getLang() });
          if (anchor) { params.set('lat', anchor.lat); params.set('lon', anchor.lng); }
          const res = await api('/api/geocode?' + params);
          if (name.value.trim() !== q) return;
          res.slice(0, 5).forEach((r) => sugg.append(h('li', {}, h('button', { type: 'button', onclick: () => {
            name.value = r.name || q; data.lat = r.lat; data.lng = r.lng; paintLoc(); sugg.hidden = true;
          } }, h('b', { text: r.name || r.display.split(',')[0] }), h('small', { text: r.display })))));
          sugg.hidden = !res.length;
        } catch (e) { /* offline or throttled: manual location still works */ }
      }, 700);
      name.addEventListener('input', search);

      const useMine = () => {
        if (!navigator.geolocation) { toast(t('gpsUnavailable'), 'error'); return; }
        navigator.geolocation.getCurrentPosition(
          (pos) => { data.lat = pos.coords.latitude; data.lng = pos.coords.longitude; paintLoc(); toast(t('locationSet'), 'success'); },
          () => toast(t('gpsDenied'), 'error'),
          { enableHighAccuracy: true, timeout: 12000 },
        );
      };
      const pickOnMap = () => {
        const snap = snapshot();
        close();
        router.go('map');
        mapView.pickLocation().then((ll) => {
          router.go('trips');
          placeSheet({ placeId, dayId, draft: ll ? { ...snap, lat: ll.lat, lng: ll.lng } : snap });
        });
      };

      const save = () => {
        const nm = name.value.trim();
        if (!nm) { toast(t('errPlaceName'), 'error'); name.focus(); return; }
        const vals = { name: nm, lat: data.lat, lng: data.lng, note: note.value.trim(), time: time.value, cost: Math.max(0, Number(cost.value) || 0) };
        if (existing) {
          Object.assign(existing, vals);
          if (daySel.value !== dayId) movePlaceToDay(trip, existing.id, daySel.value);
        } else {
          trip.days.find((d) => d.id === daySel.value).places.push(newPlace(vals));
        }
        if (daySel.value !== state.activeDayId) state.activeDayId = daySel.value;
        commit('trips'); close(); toast(t('saved'), 'success');
      };

      const foot = [h('button', { class: 'btn block', onclick: save }, ic('check'), t('save'))];
      if (existing) foot.push(h('button', { class: 'btn danger-ghost', style: { flex: '0 0 auto' }, 'aria-label': t('delete'), html: icon('trash'), onclick: async () => {
        trip.days.forEach((d) => { d.places = d.places.filter((p) => p.id !== existing.id); });
        commit('trips'); close(); toast(t('deleted'), 'success');
      } }));

      return {
        body: h('div', {},
          h('div', { class: 'field' }, h('label', { text: t('placeName') }), name, sugg),
          h('div', { class: 'field' }, h('span', { class: 'lbl', text: t('location') }), locText,
            h('div', { class: 'row' },
              h('button', { class: 'btn secondary small', onclick: useMine }, ic('locate', 18), t('myLocation')),
              h('button', { class: 'btn secondary small', onclick: pickOnMap }, ic('pin', 18), t('pickOnMap')),
            ),
            hasCoords(data) && h('button', { class: 'btn ghost small', onclick: () => { data.lat = null; data.lng = null; paintLoc(); } }, t('clearLocation')),
          ),
          field(t('day'), daySel),
          h('div', { class: 'row' }, field(t('time'), time), field(t('cost'), cost)),
          field(t('note'), note),
        ),
        foot,
      };
    },
  });
}

// ------------------------------------------------------------------ export
function exportSheet(trip) {
  sheet({
    title: t('exportPdf'),
    build: ({ close }) => {
      const status = h('p', { class: 'muted', text: t('exportHint') });
      let blob = null;
      const buttons = [];
      const make = async () => {
        if (blob) return blob;
        status.textContent = t('generating');
        try {
          const { buildTripPdf } = await import('./pdf.js');
          blob = await buildTripPdf(trip);
          status.textContent = t('pdfReady');
          return blob;
        } catch (e) {
          console.error(e);
          status.textContent = t('pdfFailed');
          toast(t('pdfFailed'), 'error');
          return null;
        }
      };
      const fname = `${trip.name.replace(/[^\p{L}\p{N}\s._-]/gu, '').trim() || 'trip'}.pdf`;
      const dl = h('button', { class: 'btn block', onclick: async (ev) => {
        const b = ev.currentTarget; b.disabled = true;
        const f = await make();
        b.disabled = false;
        if (f) { download(f, fname); toast(t('pdfSaved'), 'success'); }
      } }, ic('download'), t('downloadPdf'));
      buttons.push(dl);
      if (navigator.canShare && navigator.share) {
        buttons.push(h('button', { class: 'btn secondary block', style: { marginTop: '10px' }, onclick: async (ev) => {
          const b = ev.currentTarget; b.disabled = true;
          const f = await make();
          b.disabled = false;
          if (!f) return;
          const file = new File([f], fname, { type: 'application/pdf' });
          if (navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: trip.name }); } catch (e) { /* user cancelled */ } }
          else toast(t('shareUnsupported'), 'warn');
        } }, ic('share'), t('shareFile')));
      }
      buttons.push(h('button', { class: 'btn ghost block', style: { marginTop: '10px' }, onclick: async () => {
        const text = tripText(trip);
        try { await navigator.clipboard.writeText(text); toast(t('copied'), 'success'); } catch (e) { toast(t('copyFailed'), 'error'); }
      } }, t('copyText')));
      return { body: h('div', {}, status, h('div', { style: { marginTop: '14px' } }, buttons)) };
    },
  });
}

export function tripText(trip) {
  const L = getLang();
  const lines = [`${trip.name}`, `${t(trip.template === 'wild' ? 'tplWild' : 'tplCity')} · ${t('nDays', { n: trip.days.length })} · ${t('people')}: ${trip.people}`];
  if (trip.budget) lines.push(`${t('budget')}: ${Number(trip.budget).toLocaleString(L)} ${trip.currency}`);
  trip.days.forEach((d, i) => {
    lines.push('', dayLabel(i));
    d.places.forEach((p, j) => lines.push(`${j + 1}. ${p.time ? p.time + ' ' : ''}${p.name}${Number(p.cost) ? ` (${p.cost} ${trip.currency})` : ''}${hasCoords(p) ? ` https://maps.google.com/?q=${p.lat},${p.lng}` : ''}`));
  });
  return lines.join('\n');
}
