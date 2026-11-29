# 🌿 Memoria verde — Campus Central Dr. Víctor Levi Sasso (UTP)

Recorrido horizontal por 40 años (1985–2024). Dentro de cada año, una imagen
satelital del **campus principal de Tumba Muerto** (Vía Centenario, Ancón) con la
superficie perdida marcada en parches de 500 m² y, más abajo, la leyenda con
áreas, arbolado y obra.

## Ejecutar

```bash
node serve.js
```

Abrir <http://localhost:8000>. No requiere claves de API.

## Qué es dato real y qué es modelo

| Capa | Origen | Estado |
| --- | --- | --- |
| Polígono del campus (67,72 ha), 25 huellas de edificios, alturas | OpenStreetMap, way [570814678](https://www.openstreetmap.org/way/570814678) (ODbL) | **real**, extraído 2026-11-29 |
| Imagen satelital de base (z17, 35 teselas) | Esri World Imagery — Esri, Maxar, Earthstar Geographics | **real** |
| Capturas históricas 2014–2017, 2019 y 2023 (1,2 m) | Esri World Imagery [Wayback](https://livingatlas.arcgis.com/wayback/) | **real** |
| Recortes 1985–2013 (30 m) | [Landsat 5/7 Collection 2 L2](https://planetarycomputer.microsoft.com/dataset/landsat-c2-l2) · USGS / Planetary Computer | **real** |
| Superficie del campus (60 ha asignadas en 1986) | UTP, [Introducción](https://utp.ac.pa/introduccion-la-universidad-tecnologica-de-panama) | **oficial** |
| Arbolado (57 especies → 72; 3.803 plantones) | El Tecnológico n.º 6 (2010), Ing. Teodoro Núñez | **oficial** |
| Serie anual de área verde (ha) y NDVI | `data/timeline.json` | **modelo ilustrativo**, no medido |

La página muestra esta distinción en cada capítulo y en el anexo **Fuentes**
(último panel, `#fuentes`).

## Regenerar la geometría y la imagen

```bash
node tools/build-campus.js       # OSM → data/campus.json (metros locales)
node tools/fetch-imagery.js 17   # Esri → assets/img/campus/ + manifest.json
node tools/fetch-wayback.js      # capturas históricas → assets/img/campus/wayback/<año>/
python tools/fetch-landsat.py    # recortes Landsat → assets/img/campus/landsat/
```

Los dos scripts de Python necesitan `pillow` y `rasterio` (`pip install --user pillow rasterio`).
`fetch-landsat.py` elige la escena con más píxeles despejados dentro del propio
recorte (no el dato global de nubes) y, cuando ningún año tiene una escena
limpia, arma la mediana de varias escenas del mismo año usando la banda de
calidad: así se rellenan las franjas sin datos de Landsat 7 y desaparecen las
nubes. Los años que quedan sin imagen propia (1985, 1989, 1993, 1995, 2011) usan
la más cercana y el mapa lo indica en pantalla.

`fetch-wayback.js` descarga, para cada año con captura publicada, el mismo
encuadre que la imagen actual y anota en el manifiesto qué carpeta corresponde a
cada año. El archivo Wayback de Esri empieza en 2014, así que antes de esa fecha
la página usa Landsat; entre 2018 y 2024 no hay vuelo nuevo, y esos años muestran
la captura más cercana de 1,2 m (la fecha real va escrita en el mapa, junto a
«sin imagen de 2024») en lugar de bajar a los 10 m de Sentinel. Cuando un año no
tiene imagen propia, el mapa lo dice en pantalla («sin imagen de 1993»).

`fetch-sentinel.py` sigue en el repositorio por si se quiere volver a los mosaicos
de 10 m, pero la página ya no los carga: la prioridad es la captura de 1,2 m.

`build-campus.js` cachea la respuesta cruda de la API de OSM en `.tmp/osm/map.osm`.
El mapa se dibuja en SVG: la imagen se compone con una transformación afín (norte
arriba) y encima se pintan el perímetro del campus y los parches de pérdida del año.

## Convertir el modelo en medición

`gee/ndvi_export.js` está listo para Google Earth Engine (cuenta gratuita):
Landsat 5/7/8/9 Colección 2 Nivel 2, mediana de la estación seca (ene–abr),
NDVI > 0,30. Exporta un CSV de estadísticas por año y un GeoJSON de máscaras.

1. Pegar el script en <https://code.earthengine.google.com> y ejecutarlo.
2. Ajustar el umbral y usar el polígono del campus en lugar del radio de 500 m.
3. Descargar el CSV y convertirlo: `node convertir.js utp_stats_csv.csv`.
4. Copiar las cifras medidas a `data/timeline.json` (campo `years`).

## Sobre Google Earth

Google Earth no permite descargar ni su imagen ni su malla 3D: es un servicio
propietario que solo se consume en streaming. Las vías legales para incrustarlo son
Google Maps Platform (Photorealistic 3D Tiles) o Cesium ion, ambas con clave y
facturación. Este proyecto usa la alternativa sin clave: Esri World Imagery, que se
alimenta de la misma familia de proveedores (Maxar, Earthstar Geographics), con
atribución visible en el mapa.

## Estructura

- `index.html` — armazón de la página
- `css/style.css` — sistema visual completo
- `js/app.js` — recorrido, mapa satelital, leyenda, anexo de fuentes
- `data/timeline.json` — narrativa y serie anual (modelo)
- `data/campus.json` — geometría real del campus
- `assets/img/campus/` — teselas satelitales, capturas Wayback y Landsat por año, y manifiestos
- `tools/` — extracción de OSM, descarga de imagen actual e histórica
- `gee/ndvi_export.js`, `convertir.js` — vía para medir de verdad
