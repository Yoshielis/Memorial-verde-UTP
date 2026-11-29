"""
Arma un JPEG por año con el mosaico anual de Sentinel-2 (10 m/píxel) recortado al
mismo encuadre 3:2 que la imagen reciente y las capturas Wayback.

Uso:  python tools/fetch-sentinel.py [desde] [hasta]

Fuente: EOX::Maps Sentinel-2 cloudless (Sentinel-2 L2A de Copernicus, mosaico
anual sin nubes). Uso libre con atribución «Sentinel-2 cloudless by EOX».

Requiere: Pillow y `assets/img/campus/manifest.json`.
"""
import io
import json
import math
import os
import sys
import urllib.request

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CAMPUS = os.path.join(ROOT, 'data', 'campus.json')
MAIN_MANIFEST = os.path.join(ROOT, 'assets', 'img', 'campus', 'manifest.json')
OUT_DIR = os.path.join(ROOT, 'assets', 'img', 'campus', 'sentinel')
OUT_MANIFEST = os.path.join(OUT_DIR, 'manifest.json')

FROM = int(sys.argv[1]) if len(sys.argv) > 1 else 2017
TO = int(sys.argv[2]) if len(sys.argv) > 2 else 2024
Z = 17
TILE = 256
UA = {'User-Agent': 'memoria-verde/1.0 (proyecto universitario UTP)'}


def ll2px(lat, lon, z):
    n = TILE * (2 ** z)
    r = math.radians(lat)
    x = (lon + 180.0) / 360.0 * n
    y = (1.0 - math.log(math.tan(r) + 1.0 / math.cos(r)) / math.pi) / 2.0 * n
    return x, y


def fetch(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=60) as res:
        return res.read()


def main():
    campus = json.load(open(CAMPUS, encoding='utf-8'))
    bounds = json.load(open(MAIN_MANIFEST, encoding='utf-8'))['bounds']
    lat = campus['meta']['center']['lat']
    lon = campus['meta']['center']['lon']

    mLat = 110574.0
    mLon = 111320.0 * math.cos(math.radians(lat))
    west = lon + bounds['minX'] / mLon
    east = lon + bounds['maxX'] / mLon
    south = lat + bounds['minY'] / mLat
    north = lat + bounds['maxY'] / mLat

    x0, y0 = ll2px(north, west, Z)
    x1, y1 = ll2px(south, east, Z)
    out_w, out_h = int(round(x1 - x0)), int(round(y1 - y0))
    tx0, ty0 = int(x0 // TILE), int(y0 // TILE)
    tx1, ty1 = int(x1 // TILE), int(y1 // TILE)

    os.makedirs(OUT_DIR, exist_ok=True)
    manifest = {}
    if os.path.exists(OUT_MANIFEST):
        manifest = json.load(open(OUT_MANIFEST, encoding='utf-8'))

    for year in range(FROM, TO + 1):
        layer = f's2cloudless-{year}_3857'
        canvas = Image.new('RGB', ((tx1 - tx0 + 1) * TILE, (ty1 - ty0 + 1) * TILE))
        ok = 0
        missing = 0
        for tx in range(tx0, tx1 + 1):
            for ty in range(ty0, ty1 + 1):
                url = f'https://tiles.maps.eox.at/wmts/1.0.0/{layer}/default/GoogleMapsCompatible/{Z}/{ty}/{tx}.jpg'
                try:
                    img = Image.open(io.BytesIO(fetch(url))).convert('RGB')
                except Exception:  # noqa: BLE001
                    missing += 1
                    continue
                canvas.paste(img, ((tx - tx0) * TILE, (ty - ty0) * TILE))
                ok += 1

        if ok == 0:
            print(f'{year}: sin mosaico publicado')
            continue

        crop = canvas.crop((int(x0 - tx0 * TILE), int(y0 - ty0 * TILE),
                            int(x0 - tx0 * TILE) + out_w, int(y0 - ty0 * TILE) + out_h))
        name = f'{year}.jpg'
        crop.save(os.path.join(OUT_DIR, name), quality=86, optimize=True)
        manifest[str(year)] = {
            'file': name,
            'layer': layer,
            'mpp': round(156543.03392 * math.cos(math.radians(lat)) / (2 ** Z), 2),
            'tiles': ok,
            'missing': missing,
        }
        print(f'{year}: {out_w}x{out_h} px | {ok} teselas' + (f' | {missing} sin datos' if missing else ''))

    json.dump(manifest, open(OUT_MANIFEST, 'w', encoding='utf-8'), indent=1)
    size = sum(os.path.getsize(os.path.join(OUT_DIR, v['file'])) for v in manifest.values())
    print(f'\n{len(manifest)} años | {size / 1048576:.1f} MB')
    print('->', os.path.relpath(OUT_MANIFEST, ROOT))


if __name__ == '__main__':
    main()
