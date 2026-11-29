"""
Recortes anuales del campus a partir de Landsat Collection 2 L2.

Dos mejoras sobre una escena suelta:
  - se usa la banda pancromática (15 m) de Landsat 7 y 8 para afinar el color
    de 30 m (transformada de Brovey), así que 1999 en adelante se ve al doble
    de detalle;
  - cuando un año no tiene una escena limpia (nubes, y desde 2003 las franjas
    sin datos de Landsat 7), se combina la mediana de varias escenas del mismo
    año usando la banda de calidad: los huecos quedan rellenos y las nubes
    desaparecen.

Uso:  python tools/fetch-landsat.py [desde] [hasta]

Fuente: USGS Landsat Collection 2 Level-2 servido por Microsoft Planetary
Computer (token anónimo, sin cuenta).

Requiere: pillow, rasterio y numpy.
"""
import json
import os
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import rasterio
from PIL import Image, ImageEnhance, ImageFilter
from rasterio.windows import Window

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CAMPUS = os.path.join(ROOT, 'data', 'campus.json')
MAIN_MANIFEST = os.path.join(ROOT, 'assets', 'img', 'campus', 'manifest.json')
OUT_DIR = os.path.join(ROOT, 'assets', 'img', 'campus', 'landsat')
OUT_MANIFEST = os.path.join(OUT_DIR, 'manifest.json')
CACHE = os.path.join(ROOT, '.tmp', 'landsat')

STAC = 'https://planetarycomputer.microsoft.com/api/stac/v1'
TOKEN_URL = 'https://planetarycomputer.microsoft.com/api/sas/v1/token/landsat-c2-l2'

FROM = int(sys.argv[1]) if len(sys.argv) > 1 else 1985
TO = int(sys.argv[2]) if len(sys.argv) > 2 else 2013

CLEAR_MIN = 0.35   # fracción del recorte sin nube/sombra para aceptar una escena
CLEAR_GOOD = 0.97  # con esto basta una sola escena
FILL_MAX = 0.02    # franja sin datos tolerada al usar una escena sola
MAX_SCENES = 6     # escenas combinadas cuando no hay una sola limpia

OUT_WIDTH = 900
SHARPEN = (2.0, 160, 2)

SENSOR_RANK = {'landsat-5': 0, 'landsat-8': 1, 'landsat-9': 1, 'landsat-7': 2}

BANDS = {
    'landsat-c2-l2': {'red': 'red', 'green': 'green', 'blue': 'blue', 'qa': 'qa_pixel', 'pan': 'pan'},
    'landsat-8-c2-l2': {'red': 'SR_B4', 'green': 'SR_B3', 'blue': 'SR_B2', 'qa': 'QA_PIXEL', 'pan': 'pan'},
}

ENV = rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',
                   CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.TIF',
                   GDAL_HTTP_MULTIPLEX='YES')


def utm_forward(lat, lon):
    """WGS84 -> UTM 17N (suficiente para Panamá: el campus cae en esa zona)."""
    a, f = 6378137.0, 1 / 298.257223563
    e2 = 2 * f - f * f
    lon0, k0 = -81.0, 0.9996
    phi, lam = np.radians(lat), np.radians(lon - lon0)
    n = a / np.sqrt(1 - e2 * np.sin(phi) ** 2)
    t = np.tan(phi) ** 2
    c = e2 / (1 - e2) * np.cos(phi) ** 2
    A = np.cos(phi) * lam
    M = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * phi
             - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * np.sin(2 * phi)
             + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * np.sin(4 * phi)
             - (35 * e2 ** 3 / 3072) * np.sin(6 * phi))
    east = k0 * n * (A + (1 - t + c) * A ** 3 / 6 + (5 - 18 * t + t ** 2) * A ** 5 / 120) + 500000.0
    north = k0 * (M + n * np.tan(phi) * (A ** 2 / 2 + (5 - t + 9 * c + 4 * c ** 2) * A ** 4 / 24
                                         + (61 - 58 * t + t ** 2) * A ** 6 / 720))
    return float(east), float(north), 17


def query(collection, year, bbox):
    body = json.dumps({
        'collections': [collection],
        'bbox': bbox,
        'datetime': f'{year}-01-01T00:00:00Z/{year}-12-31T23:59:59Z',
        'limit': 80,
        'query': {'eo:cloud_cover': {'lt': 90}},
    }).encode()
    req = urllib.request.Request(f'{STAC}/search', data=body, headers={'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=90) as res:
            return json.load(res).get('features', [])
    except Exception:  # noqa: BLE001
        return []


def search(year, bbox):
    items = query('landsat-c2-l2', year, bbox)
    if year >= 2013:
        items += query('landsat-8-c2-l2', year, bbox)

    def score(item):
        p = item['properties']
        cloud = p.get('eo:cloud_cover', 100)
        month = int(p['datetime'][5:7])
        # Landsat 5 y 8 antes que el 7, cuyas escenas traen franjas sin datos.
        sensor = SENSOR_RANK.get((p.get('platform') or '').lower(), 3)
        return cloud + sensor * 20 + abs(month - 4) * 1.5

    return sorted(items, key=score)


def keys(item):
    return BANDS.get(item.get('collection'), BANDS['landsat-c2-l2'])


def read_asset(url, token, x0, y0, width, height):
    with ENV:
        with rasterio.open(f'/vsicurl/{url}?{token}') as ds:
            row, col = ds.index(x0, y0)  # rasterio devuelve (fila, columna)
            w = max(1, int(round(width / ds.res[0])) + 1)
            h = max(1, int(round(height / abs(ds.res[1]))) + 1)
            data = ds.read(1, window=Window(col, row, w, h)).astype('float32')
            return data * 2.75e-5 - 0.2  # reflectancia Collection 2 L2


def qa_mask(item, token, x0, y0, width, height):
    """True donde el píxel no sirve (nube, cirro, sombra o hueco sin datos)."""
    k = keys(item)
    qa = item['assets'].get(k['qa'])
    if not qa:
        return None
    with ENV:
        with rasterio.open(f'/vsicurl/{qa["href"]}?{token}') as ds:
            row, col = ds.index(x0, y0)
            w = max(1, int(round(width / ds.res[0])) + 1)
            h = max(1, int(round(height / abs(ds.res[1]))) + 1)
            band = ds.read(1, window=Window(col, row, w, h))
    return ((band & 0b11111) != 0)


def to_shape(arr, shape):
    img = Image.fromarray(arr.astype('float32'), mode='F')
    return np.array(img.resize((shape[1], shape[0]), Image.BILINEAR))


def scene_crop(item, token, x0, y0, width, height):
    """RGB del recorte, afinado con la pancromática si la escena la tiene."""
    k = keys(item)
    try:
        bands = [read_asset(item['assets'][k[c]]['href'], token, x0, y0, width, height)
                 for c in ('red', 'green', 'blue')]
    except Exception:  # noqa: BLE001
        return None, None

    mask = qa_mask(item, token, x0, y0, width, height)
    if mask is not None:
        bad = mask | ~np.isfinite(bands[0])
    else:
        bad = ~np.isfinite(bands[0])

    pan_asset = item['assets'].get(k['pan'])
    if pan_asset:
        try:
            pan = read_asset(pan_asset['href'], token, x0, y0, width, height)
        except Exception:  # noqa: BLE001
            pan = None
        if pan is not None and pan.shape[0] > 4:
            # Brovey: el detalle de 15 m modula el color de 30 m.
            shape = pan.shape
            rgb = [to_shape(b, shape) for b in bands]
            bad = np.array(Image.fromarray(bad.astype('uint8') * 255, mode='L')
                           .resize((shape[1], shape[0]), Image.NEAREST)) > 127
            mean = np.mean(rgb, axis=0)
            mean[mean < 1e-3] = 1e-3
            rgb = [np.clip(b * (pan / mean), -0.2, 1.2) for b in rgb]
            out = np.dstack(rgb)
            return out, bad

    return np.dstack(bands), bad


def normalize(rgb):
    """Estiramiento por canal (2–98 %): corrige el velo y el color verdoso sin
    inventar tono, que es lo que pasa al estirar los tres canales juntos."""
    out = np.empty_like(rgb)
    for i in range(rgb.shape[2]):
        ch = rgb[..., i]
        lo, hi = np.percentile(ch, 2), np.percentile(ch, 98)
        out[..., i] = np.clip((ch - lo) / max(1e-6, hi - lo), 0, 1)
    return out ** (1 / 1.15)


def usable(rgb):
    """Descarta recortes planos, velados o con nubes que la banda QA no marca."""
    n = normalize(rgb)
    bright = float((rgb.max(axis=2) > 0.30).mean())  # nubes y neblina son muy reflectantes
    return float(n.std()) >= 0.045 and float(n.mean()) <= 0.74 and bright <= 0.10


def build_year(year, bbox, token, x0, y0, width, height):
    """Devuelve (item, rgb) o (None, motivo)."""
    cands = search(year, bbox)[:10]
    if not cands:
        return None, 'sin escenas'

    cache_file = os.path.join(CACHE, f'{year}.json')
    if os.path.exists(cache_file):
        cached = json.load(open(cache_file, encoding='utf-8'))
        if cached.get('clear', 0) >= CLEAR_GOOD and cached.get('usable'):
            for cand in cands:
                if cand['id'] == cached['id']:
                    rgb, bad = scene_crop(cand, token, x0, y0, width, height)
                    if rgb is not None:
                        return cached, (rgb, bad)
                    break

    pool = ThreadPoolExecutor(max_workers=5)
    stats = list(pool.map(lambda c: qa_clear(c, token, x0, y0, width, height), cands))
    pool.shutdown()

    picked = [(c, cl) for c, cl in zip(cands, stats) if cl >= CLEAR_MIN]
    picked.sort(key=lambda p: -p[1])
    if not picked:
        return None, 'sin escena despejada'

    # Una sola escena limpia: mejor detalle y más rápido que combinar.
    for cand, cl in picked[:3]:
        if cl >= CLEAR_GOOD:
            rgb, bad = scene_crop(cand, token, x0, y0, width, height)
            if rgb is not None and usable(rgb):
                entry = describe(cand, cl, 1, ['pan' in keys(cand) and 'pan' in cand['assets']])
                json.dump(dict(entry, usable=True), open(cache_file, 'w', encoding='utf-8'))
                return entry, (rgb, bad)

    # Varias escenas del año: mediana por píxel sobre lo que sí sirve.
    layers = []
    for cand, cl in picked[:MAX_SCENES]:
        rgb, bad = scene_crop(cand, token, x0, y0, width, height)
        if rgb is None:
            continue
        if bad is not None and bad.shape == rgb.shape[:2]:
            rgb = np.where(bad[..., None], np.nan, rgb)
        layers.append((cand, rgb))

    layers = [(c, l) for c, l in layers if np.isfinite(l).any()]
    if not layers:
        return None, 'sin píxeles válidos'

    shape = min(l.shape[:2] for _c, l in layers)
    stack = np.stack([l[:shape[0], :shape[1]] for _c, l in layers])
    with np.errstate(all='ignore'):
        rgb = np.nanmedian(stack, axis=0)
    rgb = np.nan_to_num(rgb, nan=float(np.nanmedian(rgb)))

    if not usable(rgb):
        return None, 'recorte velado'

    pan_used = all('pan' in keys(c) and 'pan' in c['assets'] for c, _l in layers)
    entry = describe(layers[0][0], picked[0][1], len(layers), [pan_used])
    entry['note'] = f'mediana de {len(layers)} escenas'
    json.dump(dict(entry, usable=True), open(cache_file, 'w', encoding='utf-8'))
    return entry, (rgb, None)


def qa_clear(item, token, x0, y0, width, height):
    mask = qa_mask(item, token, x0, y0, width, height)
    if mask is None:
        return 0.5
    return float(1.0 - mask.mean())


def describe(cand, clear, scenes, pan):
    p = cand['properties']
    return {
        'id': cand['id'],
        'date': p['datetime'][:10],
        'sensor': (p.get('platform') or '').replace('landsat-', 'Landsat ').replace('LANDSAAT-', 'Landsat ').strip(),
        'cloud': p.get('eo:cloud_cover'),
        'clear': round(clear, 3),
        'scenes': scenes,
        'pan': bool(pan and pan[0]),
    }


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

    x0 = cx + bounds['minX']
    y0 = cy + bounds['maxY']
    width = bounds['maxX'] - bounds['minX']
    height = bounds['maxY'] - bounds['minY']

    for year in range(FROM, TO + 1):
        entry, payload = build_year(year, bbox, token, x0, y0, width, height)
        if entry is None:
            print(f'{year}: {payload}')
            out.pop(str(year), None)
            continue

        rgb, _bad = payload
        n = normalize(rgb)
        scale = OUT_WIDTH / n.shape[1]
        img = Image.fromarray((n * 255).astype('uint8')).resize(
            (OUT_WIDTH, int(round(n.shape[0] * scale))), Image.LANCZOS)
        # El recorte de 30 m pierde saturación al interpolar: se recupera color
        # y se enfoca para que caminos, techos y arbolado se distingan.
        img = ImageEnhance.Color(img).enhance(1.12)
        img = ImageEnhance.Contrast(img).enhance(1.08)
        img = img.filter(ImageFilter.UnsharpMask(radius=SHARPEN[0], percent=SHARPEN[1], threshold=SHARPEN[2]))

        name = f'{year}.jpg'
        img.save(os.path.join(OUT_DIR, name), quality=90, optimize=True)
        mpp = 15 if entry.get('pan') else 30
        out[str(year)] = {
            'file': name,
            'scene': entry['id'],
            'date': entry['date'],
            'sensor': entry['sensor'],
            'cloud': entry['cloud'],
            'clear': entry['clear'],
            'scenes': entry['scenes'],
            'mpp': mpp,
            'nativePx': [n.shape[1], n.shape[0]],
        }
        note = f" | {entry['note']}" if entry.get('note') else ''
        print(f"{year}: {entry['date']} | {entry['sensor']} | {mpp} m | despejado {entry['clear']:.0%}{note}")

    json.dump(out, open(OUT_MANIFEST, 'w', encoding='utf-8'), indent=1)
    size = sum(os.path.getsize(os.path.join(OUT_DIR, v['file'])) for v in out.values())
    print(f'\n{len(out)} años | {size / 1048576:.1f} MB')
    print('->', os.path.relpath(OUT_MANIFEST, ROOT))


if __name__ == '__main__':
    main()
