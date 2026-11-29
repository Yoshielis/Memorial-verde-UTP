/**
 * Google Earth Engine — Pérdida de área verde en el campus UTP (Panamá)
 * ====================================================================
 * Ejecutar en: https://code.earthengine.google.com  (requiere cuenta gratuita)
 *
 * Salidas (menú Tasks → Run):
 *   1) utp_stats_csv  → CSV con estadísticas por año (área verde en ha, NDVI medio)
 *   2) utp_veg_masks  → GeoJSON con los polígonos de vegetación por año
 *
 * Después de descargar:
 *   - Convierte el CSV a data/vegetation.json (ver README.md)
 *   - Copia el GeoJSON a data/masks/veg_masks.geojson
 */

// --- Configuración -------------------------------------------------------
var UTP_CENTER = [-79.5330, 9.0236];   // [lon, lat] Campus Víctor Levi Sasso
var STUDY_RADIUS_M = 500;              // radio del área de estudio (metros)
var NDVI_THRESHOLD = 0.3;              // umbral para considerar "vegetación"
var START_YEAR = 1985;
var END_YEAR = 2024;
var DRY_SEASON = [1, 4];               // estación seca (enero–abril)

var region = ee.Geometry.Point(UTP_CENTER).buffer(STUDY_RADIUS_M);

// --- Colecciones Landsat (Colección 2, Nivel 2, reflectancia superficial)
var l5 = ee.ImageCollection('LANDSAT/LT05/C02/T1_L2')
  .filterBounds(region).filter(ee.Filter.calendarRange(1984, 2011, 'year'));
var l7 = ee.ImageCollection('LANDSAT/LE07/C02/T1_L2')
  .filterBounds(region).filter(ee.Filter.calendarRange(1999, 2021, 'year'));
var l8 = ee.ImageCollection('LANDSAT/LC08/C02/T1_L2')
  .filterBounds(region).filter(ee.Filter.calendarRange(2013, 2024, 'year'));
var l9 = ee.ImageCollection('LANDSAT/LC09/C02/T1_L2')
  .filterBounds(region).filter(ee.Filter.calendarRange(2021, 2024, 'year'));

// NDVI — bandas armonizadas SR_B4 (NIR) y SR_B3 (rojo) en toda la Colección 2
function addNdvi(img) {
  return img.addBands(img.normalizedDifference(['SR_B4', 'SR_B3']).rename('ndvi'));
}

// Mascarar nubes, sombras y nieve/hielo con QA_PIXEL (Colección 2)
function maskClouds(img) {
  var qa = img.select('QA_PIXEL');
  var dilated = qa.bitwiseAnd(1 << 1).eq(0);
  var cirrus  = qa.bitwiseAnd(3 << 2).eq(0);
  var cloud   = qa.bitwiseAnd(1 << 3).eq(0);
  var shadow  = qa.bitwiseAnd(1 << 4).eq(0);
  var snow    = qa.bitwiseAnd(3 << 5).eq(0);
  return img.updateMask(dilated.and(cirrus).and(cloud).and(shadow).and(snow));
}

var ndvi = ee.ImageCollection(l5.merge(l7).merge(l8).merge(l9))
  .map(maskClouds).map(addNdvi)
  .select('ndvi');

// Composición mediana por año, en estación seca (menos nubes en Panamá)
function compositeOf(year) {
  return ndvi
    .filter(ee.Filter.calendarRange(year, year, 'year'))
    .filter(ee.Filter.calendarRange(DRY_SEASON[0], DRY_SEASON[1], 'month'))
    .median()
    .clip(region);
}

var years = ee.List.sequence(START_YEAR, END_YEAR);

// --- 1) Estadísticas por año → CSV --------------------------------------
var stats = ee.FeatureCollection(years.map(function (y) {
  var img = compositeOf(y);
  var veg = img.gt(NDVI_THRESHOLD);
  var sum = ee.Reducer.sum();
  return ee.Feature(null, {
    year: y,
    area_ha: veg.multiply(ee.Image.pixelArea()).divide(10000)
      .reduceRegion({reducer: sum, geometry: region, scale: 30, maxPixels: 1e9}).get('ndvi'),
    ndvi_mean: img.reduceRegion({reducer: ee.Reducer.mean(), geometry: region, scale: 30, maxPixels: 1e9}).get('ndvi'),
    veg_pixels: veg.reduceRegion({reducer: sum, geometry: region, scale: 30, maxPixels: 1e9}).get('ndvi')
  });
}));

Export.table.toDrive({
  collection: stats,
  description: 'utp_stats_csv',
  fileFormat: 'CSV',
  selectors: ['year', 'area_ha', 'ndvi_mean', 'veg_pixels']
});

// --- 2) Máscaras de vegetación por año → GeoJSON -----------------------
var masks = ee.FeatureCollection(years.map(function (y) {
  var veg = compositeOf(y).gt(NDVI_THRESHOLD).selfMask();
  return veg.reduceToVectors({
    geometry: region,
    scale: 30,
    geometryType: 'polygon',
    eightConnected: false,
    reducer: ee.Reducer.countEvery()
  }).map(function (f) { return f.set('year', y); });
})).flatten();

Export.table.toDrive({
  collection: masks,
  description: 'utp_veg_masks',
  fileFormat: 'GeoJSON'
});

// --- Vista previa en el mapa del Code Editor ---------------------------
Map.centerObject(region, 16);
Map.addLayer(compositeOf(END_YEAR),
  {min: 0.1, max: 0.7, palette: ['red', 'yellow', 'green']},
  'NDVI ' + END_YEAR);
