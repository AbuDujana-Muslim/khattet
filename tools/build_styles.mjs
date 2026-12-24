// Generates static/styles/{light,dark}-{ar,en}.json from the official Protomaps style generator,
// tinted with Khattet's olive palette. Run:  cd tools && npm install && node build_styles.mjs
import { layers, namedFlavor } from '@protomaps/basemaps';
import { writeFileSync, mkdirSync } from 'node:fs';

const OLIVE = {
  light: {
    background: '#f3f0e6', earth: '#f3f0e6', park_a: '#d9e3bd', park_b: '#cfdcae', wood_a: '#c9d8a6', wood_b: '#bfd09a',
    scrub_a: '#dfe5c4', scrub_b: '#d6deb8', water: '#a8cdd6', buildings: '#e4dccb', sand: '#eadfbf', beach: '#eadfbf',
    pedestrian: '#ebe6d6', hospital: '#efe0dc', school: '#ece6cf', industrial: '#e6e2d3',
  },
  dark: {
    background: '#1b1e19', earth: '#1b1e19', park_a: '#232b1d', park_b: '#262f1f', wood_a: '#222c1c', wood_b: '#273220',
    scrub_a: '#242a1f', scrub_b: '#272e21', water: '#16313a', buildings: '#262a23', sand: '#2b2a21', beach: '#2b2a21',
    pedestrian: '#242722', hospital: '#2b2322', school: '#262720', industrial: '#22241f',
  },
};

mkdirSync('../static/styles', { recursive: true });
for (const theme of ['light', 'dark']) {
  const flavor = { ...namedFlavor(theme), ...OLIVE[theme] };
  for (const lang of ['ar', 'en']) {
    const style = {
      version: 8,
      name: `khattet-${theme}-${lang}`,
      // placeholders are replaced in js/map.js with this server's origin
      glyphs: '__ORIGIN__/map-assets/fonts/{fontstack}/{range}.pbf',
      sprite: `__ORIGIN__/map-assets/sprites/v4/${theme}`,
      sources: { protomaps: { type: 'vector', url: 'pmtiles://__PMTILES__', attribution: 'Protomaps © OpenStreetMap' } },
      layers: layers('protomaps', flavor, { lang }),
    };
    writeFileSync(`../static/styles/${theme}-${lang}.json`, JSON.stringify(style));
    console.log(theme, lang, style.layers.length, 'layers');
  }
}
