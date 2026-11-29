// Convierte el CSV exportado desde Google Earth Engine a data/vegetation.json
// Uso:  node convertir.js utp_stats_csv.csv
const fs = require('fs');

const csv = fs
  .readFileSync(process.argv[2] || 'utp_stats_csv.csv', 'utf8')
  .trim()
  .split('\n');
const [head, ...rows] = csv;
const cols = head.split(',').map(c => c.trim());

const data = {
  meta: {
    site: 'Campus Central Dr. Víctor Levi Sasso — Universidad Tecnológica de Panamá',
    center: { lat: 9.0236, lon: -79.5330 },
    studyRadiusM: 500,
    baselineYear: 1985,
    ndviThreshold: 0.3,
    source: 'Google Earth Engine — Landsat Colección 2 Nivel 2 (NDVI > 0.3, estación seca ene–abr)'
  },
  years: rows.map(line => {
    const v = line.split(',');
    const rec = Object.fromEntries(cols.map((c, i) => [c, v[i]]));
    return { year: +rec.year, areaHa: +rec.area_ha, ndviMean: +rec.ndvi_mean };
  })
};

fs.writeFileSync('data/vegetation.json', JSON.stringify(data, null, 2));
console.log('Listo: data/vegetation.json con ' + data.years.length + ' años');
