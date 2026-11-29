"""
Recorta una imagen Landsat (30 m/píxel) del campus para cada año anterior a las
capturas de alta resolución, y escribe un manifiesto con la escena usada.

Uso:  python tools/fetch-landsat.py [desde] [hasta]

Fuente: USGS Landsat Collection 2 Level-2, servido en abierto por Microsoft
Planetary Computer (token anónimo, sin cuenta ni clave de pago).

Requiere: rasterio, Pillow. Y `assets/img/campus/manifest.json` para tomar el
mismo encuadre 3:2 que la imagen reciente.
"""
import json
import math
import os
import sys
import urllib.request

import numpy as np
import rasterio
from PIL import Image
from rasterio.windows import Window

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CAMPUS = os.path.join(ROOT, 'data', 'campus.json')
MAIN_MANIFEST = os.path.join(ROOT, 'assets', 'img', 'campus', 'manifest.json')
OUT_DIR = os.path.join(ROOT, 'assets', 'img', 'campus', 'landsat')
OUT_MANIFEST = os.path.join(OUT_DIR, 'manifest.json')
CACHE = os.path.join(ROOT, '.tmp', 'landsat')

FROM = int(sys.argv[1]) if len(sys.argv) > 1 else 1985
TO = int(sys.argv[2]) if len(sys.argv) > 2 else 2013

STAC = 'https://planetarycomputer.microsoft.com/api/stac/v1'
TOKEN_URL = 'https://planetarycomputer.microsoft.com/api/sas/v1/token/landsat-c2-l2'
UPSCALE = 8  # el recorte nativo son ~61x41 px; se interpola para que no se vea un mosaico


def utm_forward(lat, lon):
    a, f = 6378137.0, 1 / 298.257223563
    k0 = 0.9996
    zone = int((lon + 180) / 6) + 1
    lon0 = math.radians((zone - 1) * 6 - 180 + 3)
    e2 = f * (2 - f)
    ep2 = e2 / (1 - e2)
    phi, lam = math.radians(lat), math.radians(lon)
    n = a / math.sqrt(1 - e2 * math.sin(phi) ** 2)
    t = math.tan(phi) ** 2
    c = ep2 * math.cos(phi) ** 2
    aa = (lam - lon0) * math.cos(phi)
    m = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * phi
             - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * math.sin(2 * phi)
             + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * math.sin(4 * phi)
             - (35 * e2 ** 3 / 3072) * math.sin(6 * phi))
    x = k0 * n * (aa + (1 - t + c) * aa ** 3 / 6 + (5 - 18 * t + t * t + 72 * c - 58 * ep2) * aa ** 5 / 120) + 500000.0
    y = k0 * (m + n * math.tan(phi) * (aa * aa / 2 + (5 - t + 9 * c + 4 * c * c) * aa ** 4 / 24
             + (61 - 58 * t + t * t + 600 * c - 330 * ep2) * aa ** 6 / 720))
    return x, y, zone


SENSOR_RANK = {'landsat-5': 0, 'landsat-8': 1, 'landsat-7': 2, 'landsat-9': 1}


def query(collection, year, bbox):
    body = json.dumps({
        'collections': [collection],
        'bbox': bbox,
        'datetime': f'{year}-01-01T00:00:00Z/{year}-12-31T23:59:59Z',
        'limit': 60,
        'query': {'eo:cloud_cover': {'lt': 85}},
    }).encode()
    req = urllib.request.Request(f'{STAC}/search', data=body, headers={'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=90) as res:
            return json.load(res).get('features', [])
    except Exception:  # noqa: BLE001
        return []


def search(year, bbox):
    # No se pueden mezclar colecciones en una búsqueda: se consultan por separado.
    items = query('landsat-c2-l2', year, bbox)
    if year >= 2013:
        items += query('landsat-8-c2-l2', year, bbox)

    def score(item):
        p = item['properties']
        cloud = p.get('eo:cloud_cover', 100)
        month = int(p['datetime'][5:7])
        # Landsat 5 antes que 8, y 7 al final: desde 2003 sus escenas traen franjas
        # sin datos por el fallo del corrector de barrido.
        sensor = SENSOR_RANK.get((p.get('platform') or '').lower(), 3)
        return cloud + sensor * 25 + abs(month - 4) * 1.5

    return sorted(items, key=score)


BANDS = {
    'landsat-c2-l2': {'red': 'red', 'green': 'green', 'blue': 'blue', 'qa': 'qa_pixel'},
    'landsat-8-c2-l2': {'red': 'SR_B4', 'green': 'SR_B3', 'blue': 'SR_B2', 'qa': 'QA_PIXEL'},
}


def keys(item):
    return BANDS.get(item.get('collection'), BANDS['landsat-c2-l2'])


def clear_fraction(item, token, x0, y0, width, height):
    """Proporción de píxeles sin nube, sombra ni hueco dentro del recorte."""
    k = keys(item)
    qa = item['assets'].get(k['qa'])
    if not qa:
        return 0.5
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.TIF'):
        with rasterio.open(f'/vsicurl/{qa["href"]}?{token}') as ds:
            col, row = ds.index(x0, y0)
            w = max(1, int(round(width / ds.res[0])) + 1)
            h = max(1, int(round(height / abs(ds.res[1]))) + 1)
            band = ds.read(1, window=Window(col, row, w, h))
    bad = ((band & 0b1111) != 0)
    return float(1.0 - bad.mean())


def window_for(bounds, cx, cy):
    return (
        cx + bounds['minX'],
        cy + bounds['maxY'],
        bounds['maxX'] - bounds['minX'],
        bounds['maxY'] - bounds['minY'],
    )


def read_band(url, token, x0, y0, width, height):
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.TIF'):
        with rasterio.open(f'/vsicurl/{url}?{token}') as ds:
            col, row = ds.index(x0, y0)
            w = max(1, int(round(width / ds.res[0])) + 1)
            h = max(1, int(round(height / abs(ds.res[1]))) + 1)
            data = ds.read(1, window=Window(col, row, w, h)).astype('float32')
            return data * 2.75e-5 - 0.2  # reflectancia Collection 2 L2


def main():
    campus = json.load(open(CAMPUS, encoding='utf-8'))
    manifest = json.load(open(MAIN_MANIFEST, encoding='utf-8'))
    bounds = manifest['bounds']
    lat = campus['meta']['center']['lat']
    lon = campus['meta']['center']['lon']
    cx, cy, zone = utm_forward(lat, lon)
    if zone != 17:
        print('aviso: zona UTM', zone)

    pad = 0.02
    bbox = [lon - pad, lat - pad, lon + pad, lat + pad]

    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(CACHE, exist_ok=True)
    with urllib.request.urlopen(TOKEN_URL, timeout=60) as res:
        token = json.load(res)['token']

    out = {}
    if os.path.exists(OUT_MANIFEST):
        out = json.load(open(OUT_MANIFEST, encoding='utf-8'))

    x0, y0, width, height = window_for(bounds, cx, cy)

    for year in range(FROM, TO + 1):
        cache_file = os.path.join(CACHE, f'{year}.json')
        item = None
        if os.path.exists(cache_file):
            item = json.load(open(cache_file, encoding='utf-8'))
            if not item.get('clear'):
                item = None

        if not item:
            best = None
            for cand in search(year, bbox):
                clear = clear_fraction(cand, token, x0, y0, width, height)
                k = keys(cand)
                entry = {'id': cand['id'], 'date': cand['properties']['datetime'][:10],
                         'cloud': cand['properties'].get('eo:cloud_cover'), 'clear': round(clear, 3),
                         'assets': {b: cand['assets'][k[b]]['href'] for b in ('red', 'green', 'blue') if k[b] in cand['assets']}}
                if best is None or clear > best['clear']:
                    best = entry
                if clear >= 0.9:
                    break
            item = best
            if item:
                json.dump(item, open(cache_file, 'w', encoding='utf-8'))

        if not item:
            print(f'{year}: sin escena despejada')
            continue

        if item['clear'] < 0.55:
            print(f'{year}: sin recorte limpio ({item["clear"]:.0%})')
            continue

        try:
            bands = [read_band(item['assets'][k], token, x0, y0, width, height) for k in ('red', 'green', 'blue')]
        except Exception as err:  # noqa: BLE001
            print(f'{year}: error leyendo {item["id"]}: {err}')
            continue

        rgb = np.dstack(bands)
        lo, hi = np.percentile(rgb, 2), np.percentile(rgb, 98)
        rgb = np.clip((rgb - lo) / max(1e-6, hi - lo), 0, 1) ** (1 / 1.7)
        img = Image.fromarray((rgb * 255).astype('uint8')).resize(
            (rgb.shape[1] * UPSCALE, rgb.shape[0] * UPSCALE), Image.LANCZOS)

        name = f'{year}.jpg'
        img.save(os.path.join(OUT_DIR, name), quality=88, optimize=True)
        out[str(year)] = {
            'file': name,
            'scene': item['id'],
            'date': item['date'],
            'cloud': item['cloud'],
            'nativePx': [rgb.shape[1], rgb.shape[0]],
            'clear': item['clear'],
            'mpp': 30,
        }
        print(f'{year}: {item["date"]} | {rgb.shape[1]}x{rgb.shape[0]} px | despejado {item["clear"]:.0%}')

    json.dump(out, open(OUT_MANIFEST, 'w', encoding='utf-8'), indent=1)
    size = sum(os.path.getsize(os.path.join(OUT_DIR, v['file'])) for v in out.values())
    print(f'\n{len(out)} años | {size / 1048576:.1f} MB')
    print('->', os.path.relpath(OUT_MANIFEST, ROOT))


if __name__ == '__main__':
    main()
