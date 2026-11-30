/* ==========================================================================
   Memoria verde — Campus Central UTP
   Recorrido horizontal por años · un parche a escala por cada año perdido
   ========================================================================== */

'use strict';

const fmtInt = (v) => new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0 }).format(Math.round(v));
const fmt1 = (v) => new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v);
const fmt2 = (v) => new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const state = {
  years: [],
  panels: [],
  ticks: [],
  current: 0
};

const track = document.getElementById('track');
const railTicks = document.getElementById('railTicks');
const barYear = document.getElementById('barYear');
const barEra = document.getElementById('barEra');
const barCount = document.getElementById('barCount');
const barProgress = document.getElementById('barProgress');

/* ------------------------------------------------------------------ datos --- */

init();

async function init() {
  let data;
  try {
    const res = await fetch('data/timeline.json', { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status + ' · data/timeline.json');
    data = await res.json();
  } catch (err) {
    showLoadError(err);
    return;
  }

  state.years = data.years;
  const base = state.years[0].areaM2;

  state.years.forEach((rec, i) => {
    rec.lossM2 = i ? Math.max(0, state.years[i - 1].areaM2 - rec.areaM2) : 0;
    rec.cumM2 = base - rec.areaM2;
    rec.pct = (rec.cumM2 / base) * 100;
    rec.share = (rec.areaM2 / base) * 100;
  });

  build();
  wire();
  start();
}

function showLoadError(err) {
  track.innerHTML = `
    <section class="year" data-index="0">
      <div class="year__inner">
        <div class="cover">
          <div class="cover__copy">
            <span class="eyebrow">No se pudo cargar la serie</span>
            <h1 class="cover__title">Abre la página con el servidor local</h1>
            <p class="cover__lead">El navegador bloquea la lectura de <b>data/timeline.json</b> desde <code>file://</code>.
            Ejecuta <b>node serve.js</b> en la carpeta del proyecto y entra a <b>http://localhost:8000</b>.</p>
            <p class="eyebrow">Detalle técnico: ${escapeXml(err.message)}</p>
          </div>
        </div>
      </div>
    </section>`;
  barYear.textContent = 'Error';
  barCount.textContent = '00';
}

/* ------------------------------------------------------------------ build --- */

function build() {
  const years = state.years;
  track.innerHTML = coverMarkup() + years.map((rec, i) => panelMarkup(rec, i)).join('') + sourcesMarkup();

  state.panels = Array.from(track.querySelectorAll('.year'));

  railTicks.innerHTML = years
    .map((rec, i) => `<button class="tick" type="button" data-jump="${i + 1}" data-year="${rec.year}" aria-label="Ir a ${rec.year}"><i></i></button>`)
    .join('');
  state.ticks = Array.from(railTicks.querySelectorAll('.tick'));
}

function start() {
  const hash = location.hash.replace('#', '');
  let index = 0;
  if (hash === 'fuentes') {
    index = state.years.length + 1;
  } else if (hash && hash !== 'portada') {
    const found = state.years.findIndex((rec) => String(rec.year) === hash);
    if (found >= 0) index = found + 1;
  }
  activate(index, { silent: true });
  track.scrollTo({ left: index * track.clientWidth, behavior: 'auto' });
}

/* ----------------------------------------------------------------- portada --- */

function coverMarkup() {
  const years = state.years;
  const first = years[0];
  const last = years[years.length - 1];
  const lostHa = (first.areaM2 - last.areaM2) / 10000;
  const remaining = (last.areaM2 / first.areaM2) * 100;

  return `
  <section class="year year--cover" data-index="0" data-year="portada" aria-label="Portada">
    <div class="year__inner">
      <div class="cover">
        <div class="cover__copy">
          <span class="eyebrow">Trabajo semestral · <b>Universidad Tecnológica de Panamá</b></span>

          <h1 class="cover__title">Lo que el campus<br><em>dejó de ser verde</em></h1>

          <p class="cover__lead">Cuarenta años de crecimiento sobre el bosque de Tumba Muerto, contados con un solo
          gesto: cada año ocupa una página y en ella se dibuja, a escala, el pedazo de vegetación que se perdió.
          Avanza hacia la derecha para pasar de un año al siguiente.</p>

          <form class="jump" id="jumpForm">
            <label class="jump__label" for="jumpYear">Ir al año</label>
            <input class="jump__range" id="jumpYear" type="range" min="0" max="${years.length - 1}" step="1" value="0"
              aria-describedby="jumpOut" />
            <output class="jump__out" id="jumpOut">${first.year}</output>
            <button class="jump__go" type="submit">Ver</button>
          </form>

          <div class="figs figs--cover">
            <div class="fig"><span>Área perdida</span><strong class="is-berry">${fmt2(lostHa)} <i>ha</i></strong></div>
            <div class="fig"><span>Cobertura restante</span><strong>${fmt1(remaining)} <i>%</i></strong></div>
            <div class="fig"><span>Obras registradas</span><strong>${state.years.filter((y) => y.project).length} <i>hitos</i></strong></div>
          </div>

          <div class="cover__foot">
            <button class="cta" type="button" data-start>Empezar en ${first.year} <span>→</span></button>
            <span class="hint"><b>↔</b> años · <b>↑↓</b> desplaza la página</span>
          </div>
        </div>

        <div class="cover__art" aria-hidden="true">
          <figure class="scene scene--cover">${coverArt()}</figure>
        </div>
      </div>
    </div>
  </section>`;
}

/* -------------------------------------------------------------- cada año --- */

function panelMarkup(rec, i) {
  const project = rec.project;
  const ha = rec.areaM2 / 10000;
  const canchas = rec.lossM2 / 7140;
  const aulas = Math.round(rec.lossM2 / 60);

  return `
  <section class="year" data-index="${i + 1}" data-year="${rec.year}" aria-label="Año ${rec.year}">
    <div class="year__inner">

      <div class="chapter">
        <div class="chapter__copy">
          <div class="chapter__top">
            <span class="eyebrow">Capítulo ${String(i + 1).padStart(2, '0')} · ${state.years.length} años</span>
            <span class="era">${rec.era}</span>
          </div>

          <h2 class="chapter__year">${rec.year}</h2>

          <p class="chapter__headline">${rec.headline}</p>
          <p class="chapter__note">${rec.note}</p>

          <div class="figs">
            <div class="fig"><span>Área verde</span><strong>${fmt2(ha)} <i>ha</i></strong></div>
            <div class="fig fig--berry"><span>Perdido este año</span><strong>${fmtInt(rec.lossM2)} <i>m²</i></strong></div>
          </div>

          <ul class="chips" aria-label="Equivalencias de la pérdida">
            <li><b>${fmt1(canchas)}</b> canchas de fútbol</li>
            <li><b>${fmtInt(aulas)}</b> salones de 60 m²</li>
            <li><b>${fmt2(rec.cumM2 / 10000)}</b> ha desde 1985</li>
          </ul>
        </div>

        <div class="chapter__art">
          <figure class="scene">
            ${sceneMarkup(rec)}
            <figcaption>
              ${rec.lossM2 > 0
                ? `El parche dibujado mide exactamente lo que se perdió en ${rec.year}. Las figuras del borde son decorativas; la barra de 20 m sí es exacta.`
                : 'Punto de partida: en 1985 el campus conserva toda su superficie verde.'}
            </figcaption>
          </figure>
        </div>
      </div>

      <div class="details">
        <article class="card">
          <div class="card__head">
            <h3>Obra del año</h3>
            <span>${project ? project.type : 'sin registro'}</span>
          </div>
          ${project ? projectMarkup(project) : `
          <p class="card__empty">Este año no se registra una edificación nueva. La pérdida se asocia a vialidad,
          mantenimiento y tala selectiva.</p>`}
        </article>

        <article class="card">
          <div class="card__head">
            <h3>Especies afectadas</h3>
            <span>${rec.species.length} ${rec.species.length === 1 ? 'registro' : 'registros'}</span>
          </div>
          <ul class="species">${rec.species.map(speciesMarkup).join('')}</ul>
        </article>
      </div>

      <footer class="foot">
        <span>Serie anual de área verde: <b>modelo ilustrativo</b> · ${esc(rec.era)}</span>
        <span class="foot__warn">Las cifras, las especies y las obras son parte del modelo; el perímetro del campus y su superficie son datos reales (ver Fuentes).</span>
      </footer>

    </div>
  </section>`;
}

const STATUS = {
  perdido: { label: 'Perdido', cls: 's-perdido' },
  reducido: { label: 'Reducido', cls: 's-reducido' },
  'en riesgo': { label: 'En riesgo', cls: 's-riesgo' },
  reubicado: { label: 'Reubicado', cls: 's-reubicado' }
};

function speciesMarkup(rec) {
  const st = STATUS[rec.status] || STATUS.reducido;
  return `<li class="sp">
    <span class="sp__name">${esc(rec.name)}</span>
    <span class="pill ${st.cls}">${st.label}</span>
  </li>`;
}

function projectMarkup(project) {
  return `<div class="project">
    <h4>${esc(project.name)}</h4>
    <p>${esc(project.note)}</p>
    <dl class="project__meta">
      <div><dt>Huella</dt><dd>${fmtInt(project.areaM2)} m²</dd></div>
      <div><dt>Niveles</dt><dd>${project.floors}</dd></div>
      <div><dt>Año</dt><dd>${project.year}</dd></div>
    </dl>
  </div>`;
}

/* -------------------------------------------------------------- escena SVG --- */

/* Escala del dibujo: 4,4 unidades por metro. Un parche de 9.600 m² mide 98 m
   de lado y ocupa 431 unidades; el mismo parche en 1990 (2.000 m²) mide 45 m.
   La barra de 20 m al pie fija la escala para quien mira. */

const SCENE = { W: 1000, H: 620, S: 4.4, base: 522 };

function sceneMarkup(rec) {
  const { W, H, S, base } = SCENE;
  const side = Math.sqrt(Math.max(0, rec.lossM2)) * S;
  const show = rec.lossM2 > 0 && side > 4;

  const cx = 566;
  const x0 = cx - side / 2;
  const x1 = cx + side / 2;
  const depth = side * 0.34;
  const inset = side * 0.16;
  const top = base - depth;

  const fs = clamp(side * 0.115, 15, 42);
  const uid = 'h' + rec.year;

  const patch = show ? `
      <g class="scene__patch">
        <polygon points="${x0.toFixed(1)},${base} ${x1.toFixed(1)},${base} ${(x1 - inset).toFixed(1)},${top.toFixed(1)} ${(x0 + inset).toFixed(1)},${top.toFixed(1)}"
          fill="#F1E3C7" stroke="#C4436B" stroke-width="3" stroke-dasharray="10 7" stroke-linejoin="round" />
        <polygon points="${x0.toFixed(1)},${base} ${x1.toFixed(1)},${base} ${(x1 - inset).toFixed(1)},${top.toFixed(1)} ${(x0 + inset).toFixed(1)},${top.toFixed(1)}"
          fill="url(#${uid})" opacity=".55" />
        <text x="${cx.toFixed(1)}" y="${(base - depth * 0.52).toFixed(1)}" text-anchor="middle"
          class="scene__num" style="font-size:${fs.toFixed(1)}px">${fmtInt(rec.lossM2)}</text>
        <text x="${cx.toFixed(1)}" y="${(base - depth * 0.52 + fs * 0.95).toFixed(1)}" text-anchor="middle"
          class="scene__unit" style="font-size:${Math.max(11, fs * 0.34).toFixed(1)}px">m² perdidos en ${rec.year}</text>
      </g>` : `
      <g class="scene__start">
        <text x="${cx}" y="${(base - 26).toFixed(1)}" text-anchor="middle" class="scene__num" style="font-size:30px">1985</text>
        <text x="${cx}" y="${(base - 2).toFixed(1)}" text-anchor="middle" class="scene__unit" style="font-size:13px">el bosque, todavía entero</text>
      </g>`;

  return `<svg class="scene__svg" viewBox="0 0 ${W} ${H}" role="img"
      aria-label="Parche de ${fmtInt(rec.lossM2)} metros cuadrados perdidos en ${rec.year}, a escala">
    <defs>
      <pattern id="${uid}" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
        <line x1="0" y1="0" x2="0" y2="16" stroke="#E7B551" stroke-width="2.4" opacity=".5" />
      </pattern>
      <clipPath id="${uid}c"><rect x="0" y="0" width="${W}" height="${H}" rx="26" /></clipPath>
    </defs>

    <g clip-path="url(#${uid}c)">
      <rect width="${W}" height="${H}" fill="#FCF7EC" />

      <ellipse cx="150" cy="120" rx="150" ry="96" fill="#EFE3C8" opacity=".8" />
      <ellipse cx="880" cy="90" rx="120" ry="80" fill="#EFE3C8" opacity=".7" />
      <circle cx="846" cy="128" r="46" fill="#E7B551" opacity=".85" />
      <circle cx="846" cy="128" r="64" fill="none" stroke="#E7B551" stroke-width="2" opacity=".45" stroke-dasharray="4 8" />

      <path d="M-20 470 C 140 372, 340 404, 520 436 C 690 466, 860 420, 1020 452 L1020 640 L-20 640 Z" fill="#A9B77C" />
      <path d="M-20 512 C 180 452, 360 500, 560 512 C 760 524, 900 486, 1020 508 L1020 640 L-20 640 Z" fill="#7C8B46" />
      <path d="M-20 560 C 220 528, 420 566, 640 556 C 820 548, 940 530, 1020 548 L1020 640 L-20 640 Z" fill="#5E6E38" opacity=".55" />

      ${patch}

      ${treeMarkup(110, 512, 148, '#3E6B4A')}
      ${treeMarkup(182, 534, 96, '#4F7D52')}
      ${carMarkup(226, 552, 66)}
      ${personMarkup(306, 540, 62)}

      <g class="scene__scale">
        <line x1="66" y1="580" x2="${(66 + 20 * S).toFixed(1)}" y2="580" stroke="#25391F" stroke-width="2.4" />
        <line x1="66" y1="573" x2="66" y2="587" stroke="#25391F" stroke-width="2.4" />
        <line x1="${(66 + 20 * S).toFixed(1)}" y1="573" x2="${(66 + 20 * S).toFixed(1)}" y2="587" stroke="#25391F" stroke-width="2.4" />
        <text x="66" y="568" class="scene__unit" style="font-size:13px">20 m</text>
      </g>

      ${sparkle(690, 150, 12)}
      ${sparkle(742, 196, 8)}
      ${sparkle(636, 116, 7)}
      ${sparkle(178, 236, 9)}
    </g>

    <rect x="1.5" y="1.5" width="${W - 3}" height="${H - 3}" rx="26" fill="none" stroke="#20301F" stroke-opacity=".14" stroke-width="2" />
  </svg>`;
}

function treeMarkup(x, y, h, tone) {
  const r = h * 0.3;
  return `<g>
    <rect x="${(x - h * 0.035).toFixed(1)}" y="${(y - h * 0.3).toFixed(1)}" width="${(h * 0.07).toFixed(1)}" height="${(h * 0.3).toFixed(1)}" rx="${(h * 0.02).toFixed(1)}" fill="#7A5E3C" />
    <circle cx="${x.toFixed(1)}" cy="${(y - h * 0.62).toFixed(1)}" r="${r.toFixed(1)}" fill="${tone}" />
    <circle cx="${(x - r * 0.62).toFixed(1)}" cy="${(y - h * 0.46).toFixed(1)}" r="${(r * 0.68).toFixed(1)}" fill="${tone}" />
    <circle cx="${(x + r * 0.6).toFixed(1)}" cy="${(y - h * 0.48).toFixed(1)}" r="${(r * 0.72).toFixed(1)}" fill="${tone}" />
    <circle cx="${(x - r * 0.2).toFixed(1)}" cy="${(y - h * 0.82).toFixed(1)}" r="${(r * 0.6).toFixed(1)}" fill="${tone}" />
  </g>`;
}

function personMarkup(x, y, h) {
  const head = h * 0.15;
  const shoulder = y - h * 0.72;
  return `<g>
    <circle cx="${x.toFixed(1)}" cy="${(y - h + head).toFixed(1)}" r="${head.toFixed(1)}" fill="#2B3D2C" />
    <path d="M${(x - h * 0.2).toFixed(1)} ${shoulder.toFixed(1)}
             q${(h * 0.2).toFixed(1)} ${(-h * 0.12).toFixed(1)} ${(h * 0.4).toFixed(1)} 0
             l${(h * 0.07).toFixed(1)} ${(h * 0.3).toFixed(1)}
             h${(-h * 0.54).toFixed(1)} Z" fill="#C4436B" />
    <rect x="${(x - h * 0.13).toFixed(1)}" y="${(y - h * 0.38).toFixed(1)}" width="${(h * 0.1).toFixed(1)}" height="${(h * 0.38).toFixed(1)}" fill="#2B3D2C" />
    <rect x="${(x + h * 0.03).toFixed(1)}" y="${(y - h * 0.38).toFixed(1)}" width="${(h * 0.1).toFixed(1)}" height="${(h * 0.38).toFixed(1)}" fill="#2B3D2C" />
  </g>`;
}

function carMarkup(x, y, w) {
  const h = w * 0.36;
  return `<g>
    <rect x="${x.toFixed(1)}" y="${(y - h).toFixed(1)}" width="${w.toFixed(1)}" height="${(h * 0.62).toFixed(1)}" rx="${(h * 0.16).toFixed(1)}" fill="#C4436B" />
    <path d="M${(x + w * 0.22).toFixed(1)} ${(y - h).toFixed(1)} l${(w * 0.12).toFixed(1)} ${(-h * 0.42).toFixed(1)} h${(w * 0.3).toFixed(1)} l${(w * 0.12).toFixed(1)} ${(h * 0.42).toFixed(1)} Z" fill="#D9759A" />
    <circle cx="${(x + w * 0.22).toFixed(1)}" cy="${(y - h * 0.38).toFixed(1)}" r="${(h * 0.19).toFixed(1)}" fill="#F6EFE1" stroke="#2B3D2C" stroke-width="2" />
    <circle cx="${(x + w * 0.78).toFixed(1)}" cy="${(y - h * 0.38).toFixed(1)}" r="${(h * 0.19).toFixed(1)}" fill="#F6EFE1" stroke="#2B3D2C" stroke-width="2" />
  </g>`;
}

function sparkle(x, y, r) {
  return `<path d="M${x} ${y - r} L${x + r * 0.3} ${y - r * 0.3} L${x + r} ${y} L${x + r * 0.3} ${y + r * 0.3}
    L${x} ${y + r} L${x - r * 0.3} ${y + r * 0.3} L${x - r} ${y} L${x - r * 0.3} ${y - r * 0.3} Z"
    fill="#E7B551" opacity=".8" />`;
}

/* ------------------------------------------------------------ arte portada --- */

function coverArt() {
  return `<svg class="scene__svg" viewBox="0 0 1000 760" role="img" aria-label="Colina verde con árboles y una persona">
    <defs>
      <clipPath id="coverClip"><rect x="0" y="0" width="1000" height="760" rx="34" /></clipPath>
    </defs>
    <g clip-path="url(#coverClip)">
      <rect width="1000" height="760" fill="#FCF7EC" />
      <ellipse cx="240" cy="150" rx="210" ry="130" fill="#EFE3C8" opacity=".85" />
      <ellipse cx="840" cy="110" rx="150" ry="100" fill="#EFE3C8" opacity=".7" />
      <circle cx="792" cy="176" r="62" fill="#E7B551" />
      <circle cx="792" cy="176" r="86" fill="none" stroke="#E7B551" stroke-width="2.5" stroke-dasharray="5 10" opacity=".5" />

      <path d="M-30 470 C 130 380, 330 402, 520 440 C 700 476, 880 418, 1030 452 L1030 780 L-30 780 Z" fill="#A9B77C" />
      <path d="M-30 540 C 160 470, 380 520, 580 534 C 780 548, 920 508, 1030 530 L1030 780 L-30 780 Z" fill="#7C8B46" />
      <path d="M-30 606 C 200 566, 420 610, 660 596 C 840 586, 950 566, 1030 584 L1030 780 L-30 780 Z" fill="#5E6E38" opacity=".6" />

      ${treeMarkup(200, 596, 250, '#3E6B4A')}
      ${treeMarkup(330, 620, 150, '#4F7D52')}
      ${treeMarkup(760, 590, 200, '#3E6B4A')}
      ${treeMarkup(640, 626, 110, '#4F7D52')}
      ${personMarkup(470, 640, 118)}
      ${carMarkup(546, 664, 118)}

      ${sparkle(690, 300, 16)}
      ${sparkle(742, 350, 10)}
      ${sparkle(596, 268, 9)}
      ${sparkle(300, 300, 11)}
      ${sparkle(880, 420, 8)}
    </g>
    <rect x="1.5" y="1.5" width="997" height="757" rx="34" fill="none" stroke="#20301F" stroke-opacity=".14" stroke-width="2" />
  </svg>`;
}

/* ----------------------------------------------------------------- fuentes --- */

function sourcesMarkup() {
  const totalHa = state.years[0].areaM2 / 10000;
  return `
  <section class="year year--sources" data-index="${state.years.length + 1}" data-year="fuentes" aria-label="Fuentes y método">
    <div class="year__inner">
      <div class="chapter chapter--sources">
        <div class="chapter__copy">
          <div class="chapter__top">
            <span class="eyebrow">Anexo</span>
            <span class="era">Fuentes y método</span>
          </div>
          <h2 class="chapter__year chapter__year--sm">Fuentes</h2>
          <p class="chapter__headline">Qué es dato y qué es modelo</p>
          <p class="chapter__note">El campus, sus edificios y su superficie vienen de fuentes verificables.
          La serie anual de metros cuadrados perdidos, las especies afectadas y la mayoría de las obras son un modelo
          ilustrativo: todavía no se midió con imágenes. Esta página lo dice en cada capítulo.</p>
          <div class="figs">
            <div class="fig"><span>Superficie del campus</span><strong>${fmt1(totalHa)} <i>ha</i></strong></div>
            <div class="fig fig--berry"><span>Total perdido en el modelo</span><strong>${fmt1((state.years[state.years.length - 1].cumM2) / 10000)} <i>ha</i></strong></div>
          </div>
        </div>
      </div>

      <div class="warncard">
        <b>Las cifras anuales son un modelo, no una medición.</b> Se generaron para el trabajo semestral y no
        constituyen un inventario oficial de la UTP.
      </div>

      <div class="sources">
        <article class="source">
          <span class="source__tag">Dato real</span>
          <h3>Geometría del campus</h3>
          <p>Polígono del campus y huellas de edificios desde OpenStreetMap, en metros locales.</p>
          <a href="https://www.openstreetmap.org/way/570814678" target="_blank" rel="noopener">OpenStreetMap · way 570814678 (ODbL)</a>
        </article>

        <article class="source">
          <span class="source__tag">Fuente oficial</span>
          <h3>Superficie del campus</h3>
          <p>60 hectáreas asignadas en 1986 para la sede definitiva; 64 ha en la descripción institucional de 2010.</p>
          <a href="https://utp.ac.pa/introduccion-la-universidad-tecnologica-de-panama" target="_blank" rel="noopener">UTP · Introducción</a>
          <a href="https://utp.ac.pa/la-utp-y-los-tratados-torrijos-carter" target="_blank" rel="noopener">UTP · Los terrenos del campus</a>
        </article>

        <article class="source">
          <span class="source__tag">Fuente oficial</span>
          <h3>Arbolado</h3>
          <p>57 especies arbóreas al fundarse la universidad; 72 tras reforestar con 3.803 plantones.</p>
          <a href="https://revistas.utp.ac.pa/index.php/el-tecnologico/article/download/197/pdf" target="_blank" rel="noopener">El Tecnológico n.º 6 (2010)</a>
        </article>

        <article class="source">
          <span class="source__tag">Fuente oficial</span>
          <h3>Hitos de obra</h3>
          <p>Edificio 1 (1994), Postgrado (2003), Edificio 3 (2009), cuatro edificios (2021) y Edificio TIC (2023).</p>
          <a href="https://utp.ac.pa/aniversario" target="_blank" rel="noopener">UTP · 36 aniversario</a>
          <a href="https://utp.ac.pa/inauguran-edificio-de-tecnologia-de-la-informacion-y-comunicaciones" target="_blank" rel="noopener">UTP · Edificio TIC (2023)</a>
        </article>

        <article class="source source--model">
          <span class="source__tag">Modelo</span>
          <h3>Serie anual de área verde</h3>
          <p>La única capa sin medición. El método previsto está escrito en <code>gee/ndvi_export.js</code> y
          <code>README.md</code>: mediana de la estación seca y umbral de NDVI dentro del polígono del campus.</p>
          <a href="README.md" target="_blank" rel="noopener">README · cómo medirla</a>
        </article>
      </div>

      <footer class="foot">
        <span>Base geográfica: OpenStreetMap (ODbL)</span>
        <span class="foot__warn">Serie anual modelada. No usar estas cifras como inventario oficial.</span>
      </footer>
    </div>
  </section>`;
}

function escapeXml(text) {
  return String(text).replace(/[<>&'"]/g, (c) => ({
    '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;'
  }[c]));
}
const esc = escapeXml;

/* -------------------------------------------------------------- navegación --- */

function wire() {
  track.addEventListener('scroll', () => {
    const index = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
    if (index !== state.current && index >= 0 && index < state.panels.length) {
      activate(index, { fromScroll: true });
    }
  }, { passive: true });

  document.addEventListener('keydown', (event) => {
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    const tag = (event.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

    if (event.key === 'ArrowRight') { event.preventDefault(); stepBy(1); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); stepBy(-1); }
    if (event.key === 'Home') { event.preventDefault(); goTo(0, { instant: true }); }
    if (event.key === 'End') { event.preventDefault(); goTo(state.panels.length - 1, { instant: true }); }
  });

  let wheelLock = 0;
  track.addEventListener('wheel', (event) => {
    if (event.ctrlKey) return;
    const panel = state.panels[state.current];
    if (!panel) return;

    const now = Date.now();
    if (now < wheelLock) return;

    if (Math.abs(event.deltaX) > Math.abs(event.deltaY) * 1.1 && Math.abs(event.deltaX) > 10) {
      wheelLock = now + 520;
      goTo(state.current + Math.sign(event.deltaX), { instant: true });
      return;
    }

    const dir = Math.sign(event.deltaY);
    if (!dir) return;
    const atTop = panel.scrollTop <= 2;
    const atEnd = panel.scrollTop + panel.clientHeight >= panel.scrollHeight - 4;
    if ((dir > 0 && atEnd) || (dir < 0 && atTop)) {
      wheelLock = now + 560;
      goTo(state.current + dir);
    }
  }, { passive: true });

  railTicks.addEventListener('click', (event) => {
    const tick = event.target.closest('.tick');
    if (!tick) return;
    goTo(Number(tick.dataset.jump), { instant: true });
  });

  document.querySelectorAll('[data-step]').forEach((button) => {
    button.addEventListener('click', () => stepBy(Number(button.dataset.step)));
  });

  document.querySelector('[data-home]').addEventListener('click', (event) => {
    event.preventDefault();
    goTo(0, { instant: true });
  });

  const jump = document.getElementById('jumpForm');
  const range = document.getElementById('jumpYear');
  const out = document.getElementById('jumpOut');

  if (jump && range) {
    const sync = () => { out.textContent = state.years[Number(range.value)].year; };
    range.addEventListener('input', sync);
    jump.addEventListener('submit', (event) => {
      event.preventDefault();
      goTo(Number(range.value) + 1);
    });
  }

  window.addEventListener('hashchange', () => {
    const hash = location.hash.replace('#', '');
    if (!hash) return;
    const index = hash === 'portada'
      ? 0
      : hash === 'fuentes'
        ? state.years.length + 1
        : state.years.findIndex((rec) => String(rec.year) === hash) + 1;
    if (index > 0 && index < state.panels.length && index !== state.current) {
      goTo(index, { instant: true });
    }
  });

  track.addEventListener('click', (event) => {
    if (event.target.closest('[data-start]')) goTo(1);
  });

  let resizeRaf = 0;
  window.addEventListener('resize', () => {
    if (resizeRaf) return;
    resizeRaf = requestAnimationFrame(() => {
      resizeRaf = 0;
      track.scrollTo({ left: state.current * track.clientWidth, behavior: 'auto' });
    });
  });
}

/* Los saltos relativos se calculan desde la posición real del recorrido, no
   desde `state.current`: así dos clics seguidos no retroceden ni se pierden
   mientras llega el evento de scroll. */
function stepBy(delta) {
  const width = Math.max(1, track.clientWidth);
  const base = Math.round(track.scrollLeft / width);
  goTo(base + delta);
}

/* `behavior: 'smooth'` no está disponible en todos los Chromium (con el
   desplazamiento suave desactivado el recorrido no se mueve), así que el salto
   es directo: el ajuste por tramos de CSS se encarga de alinear cada página. */
function goTo(index, options = {}) {
  const target = clamp(index, 0, state.panels.length - 1);
  const left = target * track.clientWidth;

  if (options.instant) {
    const prev = track.style.scrollBehavior;
    track.style.scrollBehavior = 'auto';
    track.scrollTo({ left, behavior: 'auto' });
    track.style.scrollBehavior = prev;
  } else {
    track.scrollTo({ left, behavior: 'auto' });
  }

  /* El estado se actualiza aquí y no sólo al recibir el evento de scroll:
     así el encabezado y el ancla cambian en el mismo instante del salto. */
  activate(target, { silent: options.silent });
}

function activate(index, options = {}) {
  const i = clamp(index, 0, state.panels.length - 1);
  state.current = i;
  const isSources = i > state.years.length;
  const rec = i === 0 || isSources ? null : state.years[i - 1];

  barYear.textContent = rec ? String(rec.year) : isSources ? 'Fuentes' : '1985–2024';
  barEra.textContent = rec ? rec.era : isSources ? 'Anexo · trazabilidad' : 'Portada · línea de tiempo';
  barCount.textContent = isSources ? 'AN' : String(i).padStart(2, '0');
  barProgress.style.width = ((i / (state.panels.length - 1)) * 100).toFixed(2) + '%';

  state.ticks.forEach((tick, k) => tick.classList.toggle('is-active', k === i - 1));

  const prev = document.querySelector('[data-step="-1"]');
  const next = document.querySelector('[data-step="1"]');
  if (prev) prev.disabled = i === 0;
  if (next) next.disabled = i === state.panels.length - 1;

  const range = document.getElementById('jumpYear');
  const out = document.getElementById('jumpOut');
  if (range && document.activeElement !== range && rec) {
    range.value = String(i - 1);
    if (out) out.textContent = rec.year;
  }

  if (!options.silent) {
    const hash = i === 0 ? '#portada' : isSources ? '#fuentes' : '#' + rec.year;
    if (location.hash !== hash) history.replaceState(null, '', hash);
  }
}
