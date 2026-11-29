/**
 * Descarga las capturas históricas de Esri World Imagery (Wayback) para el
 * mismo encuadre que la imagen actual, una carpeta por año, y anota en el
 * manifiesto qué captura corresponde a cada año.
 *
 * Uso:  node tools/fetch-wayback.js [desde] [hasta]
 *
 * Fuente: Esri, Maxar, Earthstar Geographics — ArcGIS World Imagery Wayback.
 * Requiere assets/img/campus/manifest.json (ejecutar antes fetch-imagery.js).
 */
const fs = require('fs');
const path = require('path');
const https = require('https');
const crypto = require('crypto');

const OUT_DIR = path.join(__dirname, '..', 'assets', 'img', 'campus');
const MANIFEST = path.join(OUT_DIR, 'manifest.json');
const CONFIG_URL = 'https://s3-us-west-2.amazonaws.com/config.maptiles.arcgis.com/waybackconfig.json';
const UA = 'memoria-verde/1.0 (proyecto universitario UTP)';

const FROM_YEAR = Number(process.argv[2]) || 2014;
const TO_YEAR = Number(process.argv[3]) || new Date().getFullYear();

if (!fs.existsSync(MANIFEST)) {
  console.error('Falta assets/img/campus/manifest.json. Ejecuta primero: node tools/fetch-imagery.js 17');
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
const Z = manifest.zoom;

const get = (url, binary = false) =>
  new Promise((resolve, reject) => {
    https
      .get(url, { headers: { 'User-Agent': UA } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          const next = res.headers.location.startsWith('http')
            ? res.headers.location
            : new URL(res.headers.location, url).toString();
          return resolve(get(next, binary));
        }
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error('HTTP ' + res.statusCode + ' ' + url));
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve(binary ? Buffer.concat(chunks) : Buffer.concat(chunks).toString('utf8')));
      })
      .on('error', reject);
  });

async function pool(jobs, size, worker) {
  let next = 0;
  const runners = Array.from({ length: Math.min(size, jobs.length) }, async () => {
    while (next < jobs.length) {
      const job = jobs[next++];
      await worker(job);
    }
  });
  await Promise.all(runners);
}

(async () => {
  const config = JSON.parse(await get(CONFIG_URL));

  // Una captura por año: la última publicada de ese año.
  const byYear = new Map();
  for (const [release, info] of Object.entries(config)) {
    const m = /Wayback (\d{4})-(\d{2})-(\d{2})/.exec(info.itemTitle || '');
    if (!m) continue;
    const year = Number(m[1]);
    const prev = byYear.get(year);
    if (!prev || m[2] + m[3] > prev.md) byYear.set(year, { release, md: m[2] + m[3], date: m[0].slice(8) });
  }

  const years = [...byYear.keys()].filter((y) => y >= FROM_YEAR && y <= TO_YEAR).sort();
  if (!years.length) {
    console.error('No hay capturas Wayback en ese rango.');
    process.exit(1);
  }

  const wayback = manifest.wayback && typeof manifest.wayback === 'object' ? manifest.wayback : {};
  let total = 0;

  for (const year of years) {
    const { release, date } = byYear.get(year);
    const dir = path.join(OUT_DIR, 'wayback', String(year));
    fs.mkdirSync(dir, { recursive: true });

    let ok = 0;
    let failed = 0;
    await pool(manifest.tiles, 6, async (tile) => {
      const dest = path.join(dir, tile.file);
      if (fs.existsSync(dest) && fs.statSync(dest).size > 1000) {
        ok++;
        return;
      }
      const m = /^(\d+)-(\d+)-(\d+)\.jpg$/.exec(tile.file);
      const url = `https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/${release}/${Z}/${m[3]}/${m[2]}`;
      try {
        const buf = await get(url, true);
        fs.writeFileSync(dest, buf);
        ok++;
      } catch (err) {
        failed++;
      }
    });

    if (ok >= manifest.tiles.length * 0.5) {
      // Si la captura es idéntica a la del año anterior, no se duplica: se apunta
      // al mismo juego de teselas.
      const hash = crypto.createHash('sha1');
      for (const tile of manifest.tiles) hash.update(fs.readFileSync(path.join(dir, tile.file)));
      const digest = hash.digest('hex');
      const same = Object.values(wayback).find((w) => w.digest === digest);
      if (same) {
        fs.rmSync(dir, { recursive: true, force: true });
        wayback[year] = { folder: same.folder, date: same.date, digest };
        console.log(`${year}: misma captura que ${same.date}`);
      } else {
        wayback[year] = { folder: `wayback/${year}`, date, digest };
        total += ok;
        console.log(`${year}: ${ok}/${manifest.tiles.length} teselas · captura ${date}`);
      }
    } else {
      console.log(`${year}: sin cobertura suficiente (${ok} ok, ${failed} fallidas), se omite`);
      fs.rmSync(dir, { recursive: true, force: true });
      delete wayback[year];
    }
  }

  manifest.wayback = wayback;
  fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 1));
  const bytes = Object.values(wayback).reduce((s, w) => {
    const dir = path.join(OUT_DIR, w.folder);
    if (!fs.existsSync(dir)) return s;
    return s + fs.readdirSync(dir).reduce((a, f) => a + fs.statSync(path.join(dir, f)).size, 0);
  }, 0);
  console.log(`\n${Object.keys(wayback).length} años · ${total} teselas · ${(bytes / 1048576).toFixed(1)} MB`);
  console.log('→', path.relative(process.cwd(), MANIFEST));
})().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
