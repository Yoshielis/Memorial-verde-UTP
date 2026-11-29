/**
 * Descarga las teselas de imagen satelital (Esri World Imagery) que cubren
 * el campus y escribe su manifiesto para que la página las componga en un
 * lienzo local, sin claves de API y sin depender de la red en tiempo de uso.
 *
 * Uso:  node tools/fetch-imagery.js [zoom]
 *
 * Fuente: Esri, Maxar, Earthstar Geographics — ArcGIS World Imagery.
 * Requiere data/campus.json (ejecutar antes tools/build-campus.js).
 */
const fs = require('fs');
const path = require('path');
const https = require('https');

const Z = Number(process.argv[2]) || 17;
const CAMPUS = path.join(__dirname, '..', 'data', 'campus.json');
const OUT_DIR = path.join(__dirname, '..', 'assets', 'img', 'campus');
const MANIFEST = path.join(OUT_DIR, 'manifest.json');
const UA = 'memoria-verde/1.0 (proyecto universitario UTP)';

if (!fs.existsSync(CAMPUS)) {
  console.error('Falta data/campus.json. Ejecuta primero: node tools/build-campus.js');
  process.exit(1);
}

const campus = JSON.parse(fs.readFileSync(CAMPUS, 'utf8'));
const { lat, lon } = campus.meta.center;
const poly = campus.polygon;

const M_LAT = 110574;
const M_LON = 111320 * Math.cos((lat * Math.PI) / 180);

// límites del campus en metros locales
const xs = poly.map((p) => p[0]);
const ys = poly.map((p) => p[1]);
// Encuadre 3:2 (el del visor 900×600) para que la imagen llene el lienzo sin
// recortar el campus: se amplía el margen horizontal hasta esa proporción.
const padY = 90;
const spanX0 = Math.max(...xs) - Math.min(...xs);
const spanY0 = Math.max(...ys) - Math.min(...ys);
const targetH = spanY0 + padY * 2;
const targetW = Math.max(spanX0 + padY * 2, targetH * 1.5);
const padX = (targetW - spanX0) / 2;
const bounds = {
  minX: Math.min(...xs) - padX,
  maxX: Math.max(...xs) + padX,
  minY: Math.min(...ys) - padY,
  maxY: Math.max(...ys) + padY
};

const t2ll = (x, y, z) => {
  const n = Math.pow(2, z);
  const lon = (x / n) * 360 - 180;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
  return { lat, lon };
};
const ll2t = (lat, lon, z) => {
  const n = Math.pow(2, z);
  const r = (lat * Math.PI) / 180;
  return {
    x: ((lon + 180) / 360) * n,
    y: ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n
  };
};

const sw = ll2t(lat + bounds.minY / M_LAT, lon + bounds.minX / M_LON, Z);
const ne = ll2t(lat + bounds.maxY / M_LAT, lon + bounds.maxX / M_LON, Z);
const x0 = Math.floor(sw.x), x1 = Math.floor(ne.x);
const y0 = Math.floor(ne.y), y1 = Math.floor(sw.y);

const tiles = [];
const jobs = [];
for (let x = x0; x <= x1; x++) {
  for (let y = y0; y <= y1; y++) {
    const nw = t2ll(x, y, Z);
    const c = t2ll(x + 0.5, y + 0.5, Z);
    tiles.push({
      file: `${Z}-${x}-${y}.jpg`,
      // esquina noroeste de la tesela en metros locales
      x: Math.round((nw.lon - lon) * M_LON),
      y: Math.round((nw.lat - lat) * M_LAT),
      // tamaño de píxel real de la tesela: circunferencia / (256 px · 2^z)
      mpp: Math.round((40075016.686 * Math.cos((c.lat * Math.PI) / 180)) / (256 * Math.pow(2, Z)) * 1000) / 1000
    });
    jobs.push({ x, y, file: `${Z}-${x}-${y}.jpg` });
  }
}

const download = ({ x, y, file }) =>
  new Promise((resolve, reject) => {
    const dest = path.join(OUT_DIR, file);
    if (fs.existsSync(dest) && fs.statSync(dest).size > 1000) return resolve('cache');
    const url = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${Z}/${y}/${x}`;
    https.get(url, { headers: { 'User-Agent': UA } }, (res) => {
      if (res.statusCode !== 200) return reject(new Error('HTTP ' + res.statusCode + ' ' + url));
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        fs.writeFileSync(dest, Buffer.concat(chunks));
        resolve('ok');
      });
    }).on('error', reject);
  });

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  let ok = 0;
  for (const job of jobs) {
    await download(job);
    ok++;
  }
  const manifest = {
    zoom: Z,
    tileSize: 256,
    bounds,
    tiles,
    attribution: 'Imagen satelital: Esri, Maxar, Earthstar Geographics',
    source: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer',
    fetched: new Date().toISOString().slice(0, 10)
  };
  fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 1));
  const bytes = tiles.reduce((s, t) => s + fs.statSync(path.join(OUT_DIR, t.file)).size, 0);
  console.log(`${ok} teselas z${Z} en ${x1 - x0 + 1}×${y1 - y0 + 1} · ${(bytes / 1048576).toFixed(2)} MB`);
  console.log('→', path.relative(process.cwd(), MANIFEST));
})().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
