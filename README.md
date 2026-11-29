# 🌿 Memoria verde — Campus Central Dr. Víctor Levi Sasso (UTP)

Recorrido horizontal por 40 años (1985–2024). Dentro de cada año, un modelo 3D
del **campus principal de Tumba Muerto** (Vía Centenario, Ancón) para dimensionar
la superficie perdida y, más abajo, la leyenda con áreas, arbolado y obra.

## Ejecutar

```bash
node serve.js
```

Abrir <http://localhost:8000>. No requiere claves de API.

## Qué es dato real y qué es modelo

| Capa | Origen | Estado |
| --- | --- | --- |
| Polígono del campus (67,72 ha), 25 huellas de edificios, alturas | OpenStreetMap, way [570814678](https://www.openstreetmap.org/way/570814678) (ODbL) | **real**, extraído 2026-11-29 |
| Imagen satelital de base (z17, 30 teselas) | Esri World Imagery — Esri, Maxar, Earthstar Geographics | **real** |
| Superficie del campus (60 ha asignadas en 1986) | UTP, [Introducción](https://utp.ac.pa/introduccion-la-universidad-tecnologica-de-panama) | **oficial** |
| Arbolado (57 especies → 72; 3.803 plantones) | El Tecnológico n.º 6 (2010), Ing. Teodoro Núñez | **oficial** |
| Serie anual de área verde (ha) y NDVI | `data/timeline.json` | **modelo ilustrativo**, no medido |

La página muestra esta distinción en cada capítulo y en el anexo **Fuentes**
(último panel, `#fuentes`).

## Regenerar la geometría y la imagen

```bash
node tools/build-campus.js     # OSM → data/campus.json (metros locales)
node tools/fetch-imagery.js 17 # Esri → assets/img/campus/ + manifest.json
```

`build-campus.js` cachea la respuesta cruda de la API de OSM en `.tmp/osm/map.osm`.
El modelo 3D se dibuja en SVG: el suelo es una transformación afín de la imagen y
las huellas se extruyen con `height` o `building:levels`.

## Convertir el modelo en medición

`gee/ndvi_export.js` está listo para Google Earth Engine (cuenta gratuita):
Landsat 5/7/8/9 Colección 2 Nivel 2, mediana de la estación seca (ene–abr),
NDVI > 0,30. Exporta un CSV de estadísticas por año y un GeoJSON de máscaras.

1. Pegar el script en <https://code.earthengine.google.com> y ejecutarlo.
2. Ajustar el umbral y usar el polígono del campus en lugar del radio de 500 m.
3. Descargar el CSV y convertirlo: `node convertir.js utp_stats_csv.csv`.
4. Copiar las cifras medidas a `data/timeline.json` (campo `years`).

## Sobre Google Earth

Google Earth no permite descargar su malla 3D: es un servicio propietario que solo
se consume en streaming. Las dos vías legales para incrustarlo son Google Maps
Platform (Photorealistic 3D Tiles) o Cesium ion, ambas con clave y facturación.
Este proyecto usa la alternativa sin clave: imagen de Esri + huellas reales de OSM
extruidas, que da el mismo efecto de volumen sobre el campus real.

## Estructura

- `index.html` — armazón de la página
- `css/style.css` — sistema visual completo
- `js/app.js` — recorrido, modelo 3D, leyenda, anexo de fuentes
- `data/timeline.json` — narrativa y serie anual (modelo)
- `data/campus.json` — geometría real del campus
- `assets/img/campus/` — teselas satelitales y manifiesto
- `tools/` — extracción de OSM y descarga de imagen
- `gee/ndvi_export.js`, `convertir.js` — vía para medir de verdad
