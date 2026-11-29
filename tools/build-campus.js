/**
 * Extrae la geometría real del Campus Central Dr. Víctor Levi Sasso (UTP)
 * desde OpenStreetMap y la guarda, proyectada a metros locales, en
 * data/campus.json para el visor 3D de la página.
 *
 * Uso:  node tools/build-campus.js
 *
 * Fuente: OpenStreetMap contributors (ODbL 1.0) — api.openstreetmap.org
 * Polígono del campus: way 570814678
 */
const fs = require('fs');
const path = require('path');
const https = require('https');

const BBOX = { south: 9.0180, west: -79.5400, north: 9.0300, east: -79.5260 };
const CAMPUS_WAY = '570814678';
const OUT = path.join(__dirname, '..', 'data', 'campus.json');
const CACHE = path.join(__dirname, '..', '.tmp', 'osm', 'map.osm');

const get = (url) =>
  new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'memoria-verde/1.0 (proyecto universitario UTP)' } }, (res) => {
      if (res.statusCode !== 200) return reject(new Error('HTTP ' + res.statusCode + ' ' + url));
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    }).on('error', reject);
  });

function parse(xml) {
  const nodes = new Map();
  let m;
  const reNode = /<node id="(-?\d+)"[^>]*lat="(-?[\d.]+)"[^>]*lon="(-?[\d.]+)"/g;
  while ((m = reNode.exec(xml))) nodes.set(m[1], { lat: +m[2], lon: +m[3] });

  const ways = [];
  const reWay = /<way id="(-?\d+)"[^>]*>([\s\S]*?)<\/way>/g;
  while ((m = reWay.exec(xml))) {
    const refs = [];
    let r;
    const reRef = /<nd ref="(-?\d+)"\/>/g;
    while ((r = reRef.exec(m[2]))) refs.push(r[1]);
    const tags = {};
    let t;
    const reTag = /<tag k="([^"]+)" v="([^"]*)"\/>/g;
    while ((t = reTag.exec(m[2]))) tags[t[1]] = t[2];
    ways.push({ id: m[1], refs, tags });
  }
  return { nodes, ways };
}

/* Douglas–Peucker para no arrastrar miles de vértices del bosque */
function simplify(pts, tol) {
  if (pts.length < 4) return pts;
  const sqTol = tol * tol;
  const sqSegDist = (p, a, b) => {
    let x = a[0], y = a[1];
    let dx = b[0] - x, dy = b[1] - y;
    if (dx !== 0 || dy !== 0) {
      const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
      if (t > 1) { x = b[0]; y = b[1]; } else if (t > 0) { x += dx * t; y += dy * t; }
    }
    dx = p[0] - x; dy = p[1] - y;
    return dx * dx + dy * dy;
  };
  const step = (first, last, out) => {
    let maxD = sqTol, idx = -1;
    for (let i = first + 1; i < last; i++) {
      const d = sqSegDist(pts[i], pts[first], pts[last]);
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (idx > 0) { step(first, idx, out); out.push(pts[idx]); step(idx, last, out); }
  };
  const out = [pts[0]];
  step(0, pts.length - 1, out);
  out.push(pts[pts.length - 1]);
  return out;
}

const round = (v) => Math.round(v * 10) / 10;

function area(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s) / 2;
}

function centroid(pts) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    const f = x1 * y2 - x2 * y1;
    a += f;
    cx += (x1 + x2) * f;
    cy += (y1 + y2) * f;
  }
  a *= 0.5;
  return [cx / (6 * a), cy / (6 * a)];
}

function inside([x, y], ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

async function main() {
  let xml;
  if (fs.existsSync(CACHE)) {
    xml = fs.readFileSync(CACHE, 'utf8');
    console.log('OSM: usando caché', path.relative(process.cwd(), CACHE));
  } else {
    const url = `https://api.openstreetmap.org/api/0.6/map?bbox=${BBOX.west},${BBOX.south},${BBOX.east},${BBOX.north}`;
    console.log('OSM: descargando', url);
    xml = await get(url);
    fs.mkdirSync(path.dirname(CACHE), { recursive: true });
    fs.writeFileSync(CACHE, xml);
  }

  const { nodes, ways } = parse(xml);
  const campusWay = ways.find((w) => w.id === CAMPUS_WAY);
  if (!campusWay) throw new Error('No se encontró el polígono del campus ' + CAMPUS_WAY);

  const rawRing = campusWay.refs.map((ref) => nodes.get(ref)).filter(Boolean).map((n) => ({ lat: n.lat, lon: n.lon }));

  const lat0 = rawRing.reduce((s, p) => s + p.lat, 0) / rawRing.length;
  const lon0 = rawRing.reduce((s, p) => s + p.lon, 0) / rawRing.length;
  const M_LAT = 110574;
  const M_LON = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const project = (n) => [(n.lon - lon0) * M_LON, (n.lat - lat0) * M_LAT];

  let ring = rawRing.map(project);
  if (Math.hypot(ring[0][0] - ring[ring.length - 1][0], ring[0][1] - ring[ring.length - 1][1]) < 0.5) ring.pop();
  const campusPoly = simplify(ring, 1.5).map(([x, y]) => [round(x), round(y)]);

  const buildings = [];
  for (const w of ways) {
    if (!w.tags.building || w.tags.building === 'no') continue;
    const pts = w.refs.map((r) => nodes.get(r)).filter(Boolean).map(project);
    if (pts.length < 4) continue;
    if (Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 0.5) pts.pop();
    if (pts.length < 3) continue;
    const c = centroid(pts);
    const levels = Number(w.tags['building:levels']) || null;
    const height = Number(String(w.tags.height || '').replace(',', '.')) || null;
    const item = {
      name: w.tags.name || w.tags['name:es'] || null,
      levels,
      height: height || (levels ? +(levels * 3.4).toFixed(1) : null),
      area: Math.round(area(pts)),
      center: [round(c[0]), round(c[1])],
      outline: simplify(pts, 0.8).map(([x, y]) => [round(x), round(y)])
    };
    if (inside(c, ring)) buildings.push(item);
  }
  buildings.sort((a, b) => b.area - a.area);

  const roads = [];
  const ROAD_WIDTH = {
    motorway: 14, motorway_link: 9, trunk: 12, trunk_link: 8,
    primary: 11, primary_link: 7, secondary: 9, secondary_link: 6,
    tertiary: 8, residential: 6, unclassified: 6, service: 4.5,
    footway: 2.2, path: 2, cycleway: 2.5, pedestrian: 3.5
  };
  for (const w of ways) {
    const hw = w.tags.highway;
    if (!hw || !ROAD_WIDTH[hw]) continue;
    const pts = w.refs.map((r) => nodes.get(r)).filter(Boolean).map(project);
    if (pts.length < 2) continue;
    if (!pts.some(([x, y]) => Math.abs(x) <= 780 && Math.abs(y) <= 780)) continue;
    roads.push({
      kind: hw,
      w: ROAD_WIDTH[hw],
      pts: simplify(pts, 1.5).map(([x, y]) => [round(x), round(y)])
    });
  }

  const green = [];
  const isGreen = (t) =>
    ['grass', 'forest', 'meadow', 'village_green', 'recreation_ground'].includes(t.landuse) ||
    ['park', 'garden', 'pitch', 'playground'].includes(t.leisure) ||
    ['wood', 'scrub', 'grassland', 'tree_row'].includes(t.natural);

  for (const w of ways) {
    if (!isGreen(w.tags)) continue;
    const pts = w.refs.map((r) => nodes.get(r)).filter(Boolean).map(project);
    if (pts.length < 4) continue;
    if (Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 0.5) pts.pop();
    if (pts.length < 3) continue;
    const c = centroid(pts);
    if (!inside(c, ring)) continue;
    green.push({
      kind: w.tags.landuse || w.tags.leisure || w.tags.natural,
      name: w.tags.name || null,
      area: Math.round(area(pts)),
      outline: simplify(pts, 2.5).map(([x, y]) => [round(x), round(y)])
    });
  }
  green.sort((a, b) => b.area - a.area);

  const data = {
    meta: {
      name: 'Campus Central Dr. Víctor Levi Sasso — Universidad Tecnológica de Panamá',
      center: { lat: +lat0.toFixed(6), lon: +lon0.toFixed(6) },
      campusAreaM2: Math.round(area(ring)),
      buildingCount: buildings.length,
      greenMappedM2: green.reduce((s, g) => s + g.area, 0),
      source: 'OpenStreetMap contributors (ODbL 1.0)',
      sourceUrl: 'https://www.openstreetmap.org/way/' + CAMPUS_WAY,
      osmWay: CAMPUS_WAY,
      extracted: new Date().toISOString().slice(0, 10),
      projection: 'metros locales, equirectangular sobre el centroide del campus'
    },
    polygon: campusPoly,
    buildings,
    roads,
    green
  };

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(data, null, 1));

  console.log('campus', (data.meta.campusAreaM2 / 10000).toFixed(2), 'ha ·', data.polygon.length, 'vértices');
  console.log('edificios', buildings.length, '· vías', roads.length);
  console.log('verde mapeado', (data.meta.greenMappedM2 / 10000).toFixed(2), 'ha en', green.length, 'polígonos');
  console.log('→', path.relative(process.cwd(), OUT), (fs.statSync(OUT).size / 1024).toFixed(0) + ' KB');
}

main().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
