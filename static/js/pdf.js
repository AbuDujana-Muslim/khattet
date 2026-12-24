// Trip → PDF, fully in the browser (no server, works offline with cached tiles).
// Pages are painted on <canvas> (the browser shapes Arabic correctly), then wrapped in a minimal PDF.
import { t, getLang, locale } from './i18n.js';
import { getConfig } from './ui.js';
import { dayColor, hasCoords, tripStats } from './store.js';
import { styleFor, MapGL } from './map.js';
import { routeKey, dayStats, fmtDist, fmtDur } from './geo.js';

const W = 1240, H = 1754, M = 76;
const FONT = '"Cairo","Noto Naskh Arabic","Segoe UI",Tahoma,sans-serif';
const C = { bg: '#fffdf8', ink: '#25281f', muted: '#6b6f60', olive: '#5a6b2a', soft: '#e4e9cf', line: '#ddd7c7' };

const lonToPx = (lng, z, s) => ((lng + 180) / 360) * 256 * 2 ** z * s;
const latToPx = (lat, z, s) => {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 256 * 2 ** z * s;
};

function loadTile(url) {
  return new Promise((res) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => res(img);
    img.onerror = () => res(null);
    setTimeout(() => res(null), 9000);
    img.src = url;
  });
}


/** Paints the basemap with an offscreen MapLibre map; returns a point → canvas projector, or null when vector tiles are unavailable. */
async function renderVector(ctx, x, y, w, h, pts) {
  let map = null, box = null;
  try {
    const { style, vector } = await styleFor({ dark: false, quiet: true });
    if (!vector) return null;
    box = document.createElement('div');
    box.style.cssText = `position:fixed;left:-10000px;top:0;width:${w}px;height:${h}px;pointer-events:none`;
    document.body.append(box);
    const lngs = pts.map((p) => p.lng), lats = pts.map((p) => p.lat);
    const opts = { container: box, style, interactive: false, attributionControl: false, fadeDuration: 0, canvasContextAttributes: { preserveDrawingBuffer: true }, pixelRatio: 1.5, maxZoom: 17 };
    if (pts.length > 1) { opts.bounds = [[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]]; opts.fitBoundsOptions = { padding: 80, maxZoom: 16 }; }
    else { opts.center = [lngs[0], lats[0]]; opts.zoom = 14; }
    map = new MapGL(opts);
    await new Promise((res, rej) => { map.once('load', res); setTimeout(() => rej(new Error('timeout')), 15000); });
    const t0 = Date.now();
    while (!map.loaded() && Date.now() - t0 < 15000) await new Promise((r) => setTimeout(r, 100));
    await new Promise((r) => setTimeout(r, 300));
    const rendered = new Promise((r) => map.once('render', r));
    map.triggerRepaint();
    await rendered;
    ctx.drawImage(map.getCanvas(), x, y, w, h);
    const z = map.getZoom(), c = map.getCenter();
    const cx = lonToPx(c.lng, z, 2), cy = latToPx(c.lat, z, 2);
    map.remove(); box.remove();
    return (p) => [x + w / 2 + lonToPx(p.lng, z, 2) - cx, y + h / 2 + latToPx(p.lat, z, 2) - cy];
  } catch (e) {
    try { map?.remove(); } catch (err) { /* ignore */ }
    box?.remove();
    return null;
  }
}

async function drawMap(ctx, x, y, w, h, trip, days, tpl) {
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 18); ctx.clip();
  ctx.fillStyle = '#e8e4d6'; ctx.fillRect(x, y, w, h);

  const pts = days.flatMap(({ d }) => d.places.filter(hasCoords));
  if (!pts.length) {
    ctx.fillStyle = C.muted; ctx.font = `600 30px ${FONT}`; ctx.textAlign = 'center'; ctx.direction = 'inherit';
    ctx.fillText(t('mapNoLocated'), x + w / 2, y + h / 2);
    ctx.restore();
    return;
  }
  let P = await renderVector(ctx, x, y, w, h, pts);
  if (!P) {
    const S = 1.5;
    const lats = pts.map((p) => p.lat), lngs = pts.map((p) => p.lng);
    const bb = { n: Math.max(...lats), s: Math.min(...lats), e: Math.max(...lngs), w: Math.min(...lngs) };
    let z = 17;
    if (pts.length > 1) {
      for (; z > 3; z--) {
        const dx = lonToPx(bb.e, z, S) - lonToPx(bb.w, z, S), dy = latToPx(bb.s, z, S) - latToPx(bb.n, z, S);
        if (dx <= w - 140 && dy <= h - 140) break;
      }
    } else z = 15;
    const cx = (lonToPx(bb.e, z, S) + lonToPx(bb.w, z, S)) / 2, cy = (latToPx(bb.s, z, S) + latToPx(bb.n, z, S)) / 2;
    const ox = cx - w / 2, oy = cy - h / 2;
    const T = 256 * S;
    const tx0 = Math.floor(ox / T), tx1 = Math.floor((ox + w) / T), ty0 = Math.floor(oy / T), ty1 = Math.floor((oy + h) / T);
    const jobs = [];
    const maxT = 2 ** z;
    for (let tx = tx0; tx <= tx1; tx++) for (let ty = ty0; ty <= ty1; ty++) {
      if (ty < 0 || ty >= maxT) continue;
      const wx = ((tx % maxT) + maxT) % maxT;
      jobs.push(loadTile(tpl.replace('{z}', z).replace('{x}', wx).replace('{y}', ty).replace('{s}', 'a').replace('{r}', '')).then((img) => ({ img, tx, ty })));
    }
    for (const { img, tx, ty } of await Promise.all(jobs)) {
      if (img) ctx.drawImage(img, x + tx * T - ox, y + ty * T - oy, T, T);
    }
    P = (p) => [x + lonToPx(p.lng, z, S) - ox, y + latToPx(p.lat, z, S) - oy];
  }

  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  for (const { d, i } of days) {
    const loc = d.places.filter(hasCoords);
    if (loc.length < 2) continue;
    const r = trip.routes?.[d.id];
    const line = r && r.key === routeKey(trip, d) ? r.geometry.map(([la, ln]) => P({ lat: la, lng: ln })) : loc.map(P);
    ctx.beginPath(); line.forEach(([px, py], k) => (k ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 13; ctx.stroke();
    ctx.strokeStyle = dayColor(i); ctx.lineWidth = 7;
    if (!(r && r.key === routeKey(trip, d))) ctx.setLineDash([18, 12]);
    ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.direction = 'ltr';
  for (const { d, i } of days) {
    d.places.filter(hasCoords).forEach((p, k) => {
      const [px, py] = P(p);
      ctx.beginPath(); ctx.arc(px, py, 21, 0, 7); ctx.fillStyle = '#fff'; ctx.fill();
      ctx.beginPath(); ctx.arc(px, py, 17, 0, 7); ctx.fillStyle = dayColor(i); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = `800 19px ${FONT}`;
      ctx.fillText(String(d.places.indexOf(p) + 1), px, py + 1);
    });
  }
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.fillRect(x + w - 330, y + h - 28, 330, 28);
  ctx.fillStyle = '#444'; ctx.font = `400 15px ${FONT}`; ctx.textAlign = 'right'; ctx.fillText('© OpenStreetMap contributors', x + w - 8, y + h - 8);
  ctx.restore();
}

export async function buildTripPdf(trip) {
  const cfg = await getConfig();
  const rtl = getLang() === 'ar';
  try { await Promise.all([document.fonts.load(`700 30px Cairo`), document.fonts.load(`400 24px Cairo`)]); } catch (e) { /* fallback fonts */ }

  const pages = [];
  let cv, ctx, y;
  const newPage = () => {
    cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    ctx = cv.getContext('2d');
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    pages.push(cv);
    y = M;
  };
  const edge = () => (rtl ? W - M : M);
  const setText = (size, weight, color) => { ctx.font = `${weight} ${size}px ${FONT}`; ctx.fillStyle = color; ctx.direction = rtl ? 'rtl' : 'ltr'; ctx.textAlign = rtl ? 'right' : 'left'; ctx.textBaseline = 'alphabetic'; };
  const wrap = (str, maxW) => {
    const lines = [];
    for (const para of String(str).split('\n')) {
      let cur = '';
      for (const word of para.split(/\s+/)) {
        const test = cur ? cur + ' ' + word : word;
        if (ctx.measureText(test).width > maxW && cur) { lines.push(cur); cur = word; } else cur = test;
      }
      lines.push(cur);
    }
    return lines;
  };
  const room = (need) => { if (y + need > H - 90) newPage(); };

  newPage();
  // header band
  ctx.fillStyle = C.olive; ctx.fillRect(0, 0, W, 230);
  setText(60, 800, '#fff'); ctx.fillText(trip.name, edge(), 110, W - 2 * M);
  setText(28, 600, '#e4e9cf');
  ctx.fillText(`${t(trip.template === 'wild' ? 'tplWild' : 'tplCity')} · ${t('nDays', { n: trip.days.length })} · ${t('people')}: ${trip.people} · ${t(trip.transport === 'driving' ? 'car' : 'walk')}`, edge(), 165, W - 2 * M);
  y = 275;

  // summary
  const st = tripStats(trip);
  const totalDist = trip.days.reduce((s, d) => s + (dayStats(trip, d)?.distance || 0), 0);
  const nf = (n) => Number(n).toLocaleString(locale());
  const cells = [
    [t('places'), nf(st.places)],
    trip.budget > 0 ? [t('budget'), `${nf(trip.budget)} ${trip.currency}`] : null,
    [t('planned'), `${nf(st.planned)} ${trip.currency}`],
    totalDist > 0 ? [t('distance'), fmtDist(totalDist, getLang())] : null,
  ].filter(Boolean);
  const cw = (W - 2 * M - (cells.length - 1) * 16) / cells.length;
  cells.forEach(([label, value], i) => {
    const cx = rtl ? W - M - (i + 1) * cw - i * 16 : M + i * (cw + 16);
    ctx.fillStyle = C.soft; ctx.beginPath(); ctx.roundRect(cx, y, cw, 110, 16); ctx.fill();
    ctx.direction = rtl ? 'rtl' : 'ltr'; ctx.textAlign = 'center';
    ctx.fillStyle = C.muted; ctx.font = `600 22px ${FONT}`; ctx.fillText(label, cx + cw / 2, y + 38);
    ctx.fillStyle = C.olive; ctx.font = `800 30px ${FONT}`; ctx.fillText(value, cx + cw / 2, y + 85, cw - 20);
  });
  y += 140;

  // overall map
  const all = trip.days.map((d, i) => ({ d, i }));
  await drawMap(ctx, M, y, W - 2 * M, 700, trip, all, cfg.tile_url);
  y += 700 + 24;
  // legend
  if (trip.days.length > 1) {
    ctx.textBaseline = 'middle';
    let lx = edge();
    trip.days.forEach((d, i) => {
      const label = t('dayN', { n: i + 1 });
      setText(24, 700, C.ink);
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = dayColor(i); ctx.beginPath(); ctx.arc(rtl ? lx - 12 : lx + 12, y + 14, 12, 0, 7); ctx.fill();
      setText(24, 700, C.ink); ctx.textBaseline = 'middle';
      ctx.fillText(label, rtl ? lx - 34 : lx + 34, y + 14);
      lx += (rtl ? -1 : 1) * (tw + 80);
    });
    ctx.textBaseline = 'alphabetic';
    y += 50;
  }

  // days
  for (let i = 0; i < trip.days.length; i++) {
    const d = trip.days[i];
    const color = dayColor(i);
    const needMap = trip.days.length > 1 && d.places.some(hasCoords);
    newPage();
    ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(M, y, W - 2 * M, 84, 18); ctx.fill();
    setText(38, 800, '#fff'); ctx.fillText(t('dayN', { n: i + 1 }), edge() + (rtl ? -28 : 28), y + 56);
    const ds = dayStats(trip, d);
    if (ds) {
      ctx.direction = rtl ? 'rtl' : 'ltr';
      ctx.textAlign = rtl ? 'left' : 'right'; ctx.font = `600 24px ${FONT}`; ctx.fillStyle = '#fff';
      ctx.fillText(`${fmtDist(ds.distance, getLang())} · ${fmtDur(ds.duration, getLang())}${ds.road ? '' : ' ~'}`, rtl ? M + 28 : W - M - 28, y + 54);
    }
    y += 112;
    if (needMap) { await drawMap(ctx, M, y, W - 2 * M, 440, trip, [{ d, i }], cfg.tile_url); y += 440 + 26; }
    if (!d.places.length) { setText(26, 400, C.muted); ctx.fillText(t('noPlacesDay'), edge(), y + 30); y += 50; continue; }

    for (let k = 0; k < d.places.length; k++) {
      const p = d.places[k];
      const textW = W - 2 * M - 90;
      setText(26, 400, C.muted);
      const meta = [p.time, Number(p.cost) > 0 ? `${nf(p.cost)} ${trip.currency}` : '', !hasCoords(p) ? t('noLocation') : ''].filter(Boolean).join('  ·  ');
      const noteLines = p.note ? wrap(p.note, textW) : [];
      const need = 56 + (meta ? 36 : 0) + noteLines.length * 36 + 26;
      room(need);
      const cx = rtl ? W - M - 25 : M + 25;
      ctx.fillStyle = color; ctx.beginPath(); ctx.arc(cx, y + 28, 25, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = `800 26px ${FONT}`; ctx.textAlign = 'center'; ctx.direction = 'ltr'; ctx.textBaseline = 'middle'; ctx.fillText(String(k + 1), cx, y + 30); ctx.textBaseline = 'alphabetic';
      const tx = rtl ? W - M - 75 : M + 75;
      setText(31, 700, C.ink); ctx.fillText(p.name || t('unnamed'), tx, y + 38, textW);
      let yy = y + 38;
      if (meta) { yy += 38; setText(25, 600, C.olive); ctx.fillText(meta, tx, yy, textW); }
      if (noteLines.length) { setText(25, 400, C.muted); noteLines.forEach((ln) => { yy += 36; ctx.fillText(ln, tx, yy, textW); }); }
      y = yy + 30;
      ctx.strokeStyle = C.line; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(M, y - 12); ctx.lineTo(W - M, y - 12); ctx.stroke();
    }
  }

  // footers
  pages.forEach((pg, n) => {
    const c = pg.getContext('2d');
    c.direction = 'ltr'; c.textAlign = 'center'; c.fillStyle = C.muted; c.font = `400 20px ${FONT}`;
    c.fillText(`خطط · Khattet — ${trip.name} — ${n + 1}/${pages.length}`, W / 2, H - 36, W - 2 * M);
  });

  const jpegs = [];
  for (const pg of pages) {
    const blob = await new Promise((r) => pg.toBlob(r, 'image/jpeg', 0.86));
    jpegs.push(new Uint8Array(await blob.arrayBuffer()));
  }
  return makePdf(jpegs);
}

function makePdf(jpegs) {
  const enc = new TextEncoder();
  const parts = [];
  let offset = 0;
  const offsets = [];
  const push = (d) => { const b = typeof d === 'string' ? enc.encode(d) : d; parts.push(b); offset += b.length; };
  const obj = (n, body) => { offsets[n] = offset; push(`${n} 0 obj\n${body}\nendobj\n`); };

  push('%PDF-1.4\n');
  const kids = jpegs.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Kids [${kids}] /Count ${jpegs.length} >>`);
  jpegs.forEach((bytes, i) => {
    const pn = 3 + i * 3, cn = pn + 1, inn = pn + 2;
    obj(pn, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 ${inn} 0 R >> >> /Contents ${cn} 0 R >>`);
    const content = 'q 595.28 0 0 841.89 0 0 cm /Im0 Do Q';
    obj(cn, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    offsets[inn] = offset;
    push(`${inn} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${W} /Height ${H} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`);
    push(bytes);
    push('\nendstream\nendobj\n');
  });
  const total = 3 + jpegs.length * 3;
  const xref = offset;
  push(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let n = 1; n < total; n++) push(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts, { type: 'application/pdf' });
}
