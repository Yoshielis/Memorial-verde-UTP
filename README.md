# 🌿 Memoria verde — Campus Central Dr. Víctor Levi Sasso (UTP)

Recorrido horizontal por 40 años (1985–2024) del campus de Tumba Muerto
(Vía Centenario, Ancón). Cada año ocupa una página y en ella se dibuja, **a
escala**, el parche de vegetación que se perdió ese año: el lado del cuadrado es
la raíz de los metros cuadrados perdidos, de modo que un año de 11.200 m² ocupa
casi tres veces más que uno de 3.200 m². Una barra de 20 m al pie de la escena
fija la escala. No se usan imágenes satelitales.

## Ejecutar

```bash
node serve.js
```

Abrir <http://localhost:8000>. No requiere claves de API.

Navegación: flechas del teclado, rueda del ratón (baja la página y al llegar al
final avanza de año), la barra inferior o el control «Ir al año» de la portada.
Cada año tiene su ancla: `#1985` … `#2024`, además de `#portada` y `#fuentes`.

## Qué es dato real y qué es modelo

| Capa | Origen | Estado |
| --- | --- | --- |
| Polígono del campus (67,72 ha), 25 huellas de edificios | OpenStreetMap, way [570814678](https://www.openstreetmap.org/way/570814678) (ODbL) | **real**, extraído 2026-11-29 |
| Superficie del campus (60 ha asignadas en 1986) | UTP, [Introducción](https://utp.ac.pa/introduccion-la-universidad-tecnologica-de-panama) | **oficial** |
| Arbolado (57 especies → 72; 3.803 plantones) | El Tecnológico n.º 6 (2010), Ing. Teodoro Núñez | **oficial** |
| Serie anual de área verde (ha) y NDVI | `data/timeline.json` | **modelo ilustrativo**, no medido |

La página muestra esta distinción en cada capítulo y en el anexo **Fuentes**
(último panel, `#fuentes`).

## De dónde sale el tamaño del parche

Para cada año:

```
perdido = área(año anterior) − área(año)
lado    = √perdido            (metros)
dibujo  = lado × 4,4          (unidades del SVG; la barra de 20 m = 88 unidades)
```

El parche se dibuja en perspectiva (frente recto, fondo más angosto) para que
parezca un terreno y no un gráfico. Los árboles, el auto y la persona del borde
son decorativos y no están a escala; el parche y la barra sí.

## Convertir el modelo en medición

`gee/ndvi_export.js` está listo para Google Earth Engine (cuenta gratuita):
Landsat 5/7/8/9 Colección 2 Nivel 2, mediana de la estación seca (ene–abr),
NDVI > 0,30. Exporta un CSV de estadísticas por año y un GeoJSON de máscaras.

1. Pegar el script en <https://code.earthengine.google.com> y ejecutarlo.
2. Ajustar el umbral y usar el polígono del campus en lugar del radio de 500 m.
3. Descargar el CSV y convertirlo: `node convertir.js utp_stats_csv.csv`.
4. Copiar las cifras medidas a `data/timeline.json` (campo `years`).

Con cifras medidas la página funciona igual: sólo cambia el tamaño de los
parches y las equivalencias.

## Estructura

- `index.html` — armazón de la página
- `css/style.css` — sistema visual (crema, verde bosque, oliva, mostaza, frambuesa)
- `js/app.js` — recorrido por años y generación de la escena a escala
- `data/timeline.json` — narrativa y serie anual (modelo)
- `data/campus.json` — geometría real del campus
- `tools/` — extracción de OSM y descargas de imagen de versiones anteriores
  (`build-campus.js`, `fetch-imagery.js`, `fetch-wayback.js`, `fetch-landsat.py`);
  la página ya no carga esas imágenes
- `assets/img/campus/` — teselas y capturas de esas versiones, sin uso en la página
- `gee/ndvi_export.js`, `convertir.js` — vía para medir de verdad
