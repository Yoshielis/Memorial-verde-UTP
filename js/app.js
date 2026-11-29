/* ==========================================================================
   Memoria verde — Campus Central UTP
   Recorrido horizontal por años + maqueta axonométrica + leyenda
   ========================================================================== */

'use strict';

import { cargarClima } from "./clima.js";

/* ------------------------------------------------------------ utilidades --- */

const fmtInt = (v) => new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0 }).format(Math.round(v));
const fmt1 = (v) => new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v);
const fmt2 = (v) => new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const SPECIES = {
  'Guayacán': 'Tabebuia guayacán',
  'Roble de sabana': 'Tabebuia rosea',
  'Jacaranda': 'Jacaranda mimosifolia',
  'Mango': 'Mangifera indica',
  'Almendro de playa': 'Terminalia catappa',
  'Flamboyán': 'Delonix regia',
  'Ceiba': 'Ceiba pentandra',
  'Espavé': 'Anacardium excelsum',
  'Guácimo': 'Guazuma ulmifolia',
  'Corotú': 'Enterolobium cyclocarpum',
  'Níspero': 'Manilkara zapota',
  'Jobo': 'Spondias mombin'
};

const STATUS = {
  perdido: { label: 'Perdido', cls: 's-perdido' },
  reducido: { label: 'Reducido', cls: 's-reducido' },
  'en riesgo': { label: 'En riesgo', cls: 's-riesgo' },
  reubicado: { label: 'Reubicado', cls: 's-reubicado' }
};

const state = {
  years: [],
  projects: [],
  panels: [],
  ticks: [],
  current: 0,
  views: new Map()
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
  let data, campus, imagery;
  try {
    const [resData, resCampus, resImagery] = await Promise.all([
      fetch('data/timeline.json', { cache: 'no-store' }),
      fetch('data/campus.json', { cache: 'no-store' }),
      fetch('assets/img/campus/manifest.json', { cache: 'no-store' }).catch(() => null)
    ]);
    if (!resData.ok) throw new Error('HTTP ' + resData.status + ' · data/timeline.json');
    if (!resCampus.ok) throw new Error('HTTP ' + resCampus.status + ' · data/campus.json');
    data = await resData.json();
    campus = await resCampus.json();
    imagery = resImagery && resImagery.ok ? await resImagery.json() : null;
  } catch (err) {
    showLoadError(err);
    return;
  }

  state.campus = campus;
  state.imagery = imagery;




  const xs = campus.polygon.map((p) => p[0]);
  const ys = campus.polygon.map((p) => p[1]);
  state.campusBounds = {
    minX: Math.min(...xs), maxX: Math.max(...xs),
    minY: Math.min(...ys), maxY: Math.max(...ys)
  };

  state.years = data.years;
  const base = state.years[0].areaM2;

  state.years.forEach((rec, i) => {
    rec.lossM2 = i ? Math.max(0, state.years[i - 1].areaM2 - rec.areaM2) : 0;
    rec.cumM2 = base - rec.areaM2;
    rec.pct = (rec.cumM2 / base) * 100;
    rec.share = (rec.areaM2 / base) * 100;
  });

  state.projects = state.years
    .filter((rec) => rec.project)
    .map((rec) => Object.assign({}, rec.project, { year: rec.year }));

  build();
  wire();
  start();
}

function showLoadError(err) {
  track.innerHTML = `
    <section class="year" data-index="0">
      <div class="year__inner">
        <div class="cover">
          <span class="eyebrow">No se pudo cargar la serie</span>
          <h1 class="cover__title">Abre la página con el servidor local</h1>
          <p class="cover__lead">El navegador bloquea la lectura de <b>data/timeline.json</b> desde <code>file://</code>.
          Ejecuta <b>node serve.js</b> en la carpeta del proyecto y entra a <b>http://localhost:8000</b>.</p>
          <p class="eyebrow">Detalle técnico: ${escapeXml(err.message)}</p>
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

  state.panels.forEach((panel, index) => {
    if (index > 0) attachDiorama(panel, index);
  });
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
  const lostHa = (years[0].areaM2 - years[years.length - 1].areaM2) / 10000;
  const remaining = (years[years.length - 1].areaM2 / years[0].areaM2) * 100;

  return `
  <section class="year" data-index="0" data-year="portada" aria-label="Portada">
    <div class="year__inner">
      <div class="cover">
        <div class="cover__top">
          <span class="eyebrow">Trabajo semestral · <b>Universidad Tecnológica de Panamá</b></span>
          <span class="eyebrow">1985 — 2024 · 40 registros</span>
        </div>

        <h1 class="cover__title">Memoria <em>verde</em></h1>

        <div class="cover__grid">
          <div>
            <p class="cover__lead">Cuatro décadas de un campus que creció sobre su propio bosque. Avanza de izquierda a
            derecha para cambiar de año; dentro de cada año, baja para medir la superficie perdida y leer qué se construyó
            y qué especies se afectaron.</p>
            <div class="cover__figures" style="margin-top:26px">
              <div class="figure"><span>Área perdida</span><strong class="is-clay">${fmt2(lostHa)} <i>ha</i></strong></div>
              <div class="figure"><span>Cobertura restante</span><strong>${fmt1(remaining)} <i>%</i></strong></div>
              <div class="figure"><span>Obras registradas</span><strong>${state.projects.length} <i>hitos</i></strong></div>
            </div>
          </div>
          <div class="spark">
            ${sparklineMarkup()}
            <div class="spark__cap"><span>1985 · ${fmt2(years[0].areaM2 / 10000)} ha</span><span>2024 · ${fmt2(years[years.length - 1].areaM2 / 10000)} ha</span></div>
          </div>
        </div>

        <div class="cover__foot">
          <button class="cta" type="button" data-start>Empezar en ${years[0].year} <span>→</span></button>
          <div class="legend-inline">
            <span><b>↔</b> años</span>
            <span><b>↕</b> mapa y leyenda</span>
            <span><b>arrastra</b> el mapa para girarlo</span>
          </div>
        </div>
      </div>
    </div>
  </section>`;
}

function sparklineMarkup() {
  const years = state.years;
  const w = 520, h = 116, pad = 8;
  const values = years.map((rec) => rec.areaM2);
  const min = Math.min(...values), max = Math.max(...values);
  const x = (i) => pad + (i * (w - pad * 2)) / (values.length - 1);
  const y = (v) => h - pad - ((v - min) / (max - min)) * (h - pad * 2);
  const line = values.map((v, i) => `${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('L');
  const area = `M${x(0).toFixed(1)} ${h - pad}L${line}L${x(values.length - 1).toFixed(1)} ${h - pad}Z`;
  const lastX = x(values.length - 1).toFixed(1);
  const lastY = y(values[values.length - 1]).toFixed(1);

  return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Área verde del campus entre 1985 y 2024">
    <path d="${area}" fill="rgba(215,242,107,.10)"/>
    <path d="M${line}" fill="none" stroke="rgba(215,242,107,.78)" stroke-width="1.4"/>
    <line x1="${pad}" y1="${y(values[0]).toFixed(1)}" x2="${w - pad}" y2="${y(values[0]).toFixed(1)}" stroke="rgba(236,231,220,.16)" stroke-dasharray="3 5"/>
    <circle cx="${lastX}" cy="${lastY}" r="3.2" fill="#e2683f"/>
    <circle cx="${lastX}" cy="${lastY}" r="7" fill="none" stroke="rgba(226,104,63,.45)"/>
  </svg>`;
}

/* -------------------------------------------------------------- cada año --- */

function panelMarkup(rec, i) {
  const project = rec.project;
  const last = lastProject(rec.year);
  const blocks = rec.lossM2 > 0 ? Math.max(1, Math.round(rec.lossM2 / 500)) : 0;
  const ha = rec.areaM2 / 10000;

  return `
  <section class="year" data-index="${i + 1}" data-year="${rec.year}" aria-label="Año ${rec.year}">
    <div class="year__inner">

      <header class="hero">
        <div class="hero__top">
          <span class="eyebrow">Capítulo ${String(i + 1).padStart(2, '0')} / ${state.years.length}</span>
          <span class="hero__era"><b>${rec.era}</b></span>
        </div>

        <h2 class="hero__year">${rec.year}</h2>

        <div class="hero__body">
          <div>
            <p class="hero__headline">${rec.headline}</p>
            <p class="hero__note">${rec.note}</p>
            <button class="cue" type="button" data-goto="map">Desliza para dimensionar <span>↓</span></button>
          </div>
          <div class="hero__figures">
            <div><span>Área verde</span><strong>${fmt2(ha)} <i>ha</i></strong></div>
            <div><span>Pérdida del año</span><strong class="is-clay">${fmtInt(rec.lossM2)} <i>m²</i></strong></div>
          </div>
        </div>
      </header>

      <section class="section section--map">
        <div class="section__head">
          <span class="idx">01</span>
          <h2>Dimensión</h2>
          <p>Modelo 3D del campus real: imagen satelital, ${state.campus.buildings.length} edificios y la superficie perdida en ${rec.year} como bloques de 500 m². Arrastra para girar.</p>
        </div>

        <div class="map">
          <div class="map__stage">
            <div class="diorama-wrap" data-diorama></div>
            <span class="map__hint">arrastra · doble clic restablece</span>
            <div class="map__tools">
              <button class="tool" type="button" data-act="rot-l" aria-label="Girar a la izquierda">⟲ girar</button>
              <button class="tool" type="button" data-act="rot-r" aria-label="Girar a la derecha">⟳</button>
              <button class="tool" type="button" data-act="top">planta</button>
              <button class="tool" type="button" data-act="iso">3D</button>
              <button class="tool is-on" type="button" data-act="ghost" aria-label="Mostrar u ocultar el perímetro del campus">perímetro</button>
              <button class="tool" type="button" data-act="reset">restablecer</button>
            </div>
          </div>

          <aside class="aside">
            <div>
              <p class="aside__label">Pérdida del año</p>
              <p class="aside__big">${fmtInt(rec.lossM2)}<small>m² ≈ ${fmt2(rec.lossM2 / 10000)} ha</small></p>
            </div>

            <div class="aside__eq">
              <span><b>${blocks}</b> ${blocks === 1 ? 'bloque' : 'bloques'} de 500 m²</span>
              <span><b>${fmt1(rec.lossM2 / 7140)}</b> canchas de fútbol</span>
              <span><b>${fmtInt(rec.lossM2 / 60)}</b> apartamentos de 60 m²</span>
            </div>

            <div class="key">
              <span class="key__row"><i class="swatch swatch--veg"></i> campus y áreas verdes mapeadas</span>
              <span class="key__row"><i class="swatch swatch--loss"></i> pérdida de ${rec.year} (modelo)</span>
              <span class="key__row"><i class="swatch swatch--built"></i> edificios del campus (OSM)</span>
              <span class="key__row"><i class="swatch swatch--ghost"></i> perímetro del campus</span>
            </div>

            <p class="aside__note">Base real: satélite Esri y huellas de OpenStreetMap. La superficie construida
            (${fmt2(state.campus.buildings.reduce((s, b) => s + b.area, 0) / 10000)} ha) está medida; la serie anual de pérdida es un modelo — ver Fuentes.</p>
          </aside>
        </div>
      </section>

      <section class="section section--legend">
        <div class="section__head">
          <span class="idx">02</span>
          <h2>Leyenda</h2>
          <p>Superficie, especies afectadas y la obra que se ejecuta en ${rec.year}.</p>
        </div>

        <div class="stats">
          <div class="stat">
            <span>Área verde restante</span>
            <strong>${fmt2(ha)} <i>ha</i></strong>
            <em>${fmtInt(rec.areaM2)} m²</em>
          </div>
          <div class="stat">
            <span>Pérdida del año</span>
            <strong class="is-clay">${fmtInt(rec.lossM2)} <i>m²</i></strong>
            <em>${fmt2(rec.lossM2 / 10000)} ha</em>
          </div>
          <div class="stat">
            <span>Acumulado desde 1985</span>
            <strong>${fmt2(rec.cumM2 / 10000)} <i>ha</i></strong>
            <em>${fmt1(rec.pct)} % del bosque inicial</em>
          </div>
          <div class="stat">
            <span>NDVI medio</span>
            <strong>${rec.ndvi.toFixed(3).replace('.', ',')}</strong>
            <em>${ndviLabel(rec.ndvi)}</em>
          </div>
        </div>

        <div class="bar-cover"><i style="width:${rec.share}%"></i></div>
        <div class="bar-cover__legend">
          <span>Cobertura de ${rec.year} · ${fmt1(rec.share)} % de 1985</span>
          <span>${fmt2(state.years[0].areaM2 / 10000)} ha en 1985</span>
        </div>

        <div class="legend">
          <div>
            <div class="block__head">
              <h3>Especies afectadas</h3>
              <span>${rec.species.length} ${rec.species.length === 1 ? 'registro' : 'registros'}</span>
            </div>
            <ul class="species">${rec.species.map(speciesMarkup).join('')}</ul>
          </div>

          <div>
            <div class="block__head">
              <h3>Obra del año</h3>
              <span>${project ? project.type : 'sin registro'}</span>
            </div>
            ${project ? projectMarkup(project, true) : projectMarkup(last, false, rec.year)}
          </div>
        </div>

        <footer class="foot">
          <span>Serie: <b>modelo ilustrativo</b> · polígono del campus ${fmt1(state.campus.meta.campusAreaM2 / 10000)} ha (OSM) · ${rec.era}</span>
          <span class="foot__warn">Las cifras anuales, los estados del arbolado y la mayoría de las obras son parte del modelo; la geometría y la imagen sí son datos reales (ver Fuentes).</span>
        </footer>
      </section>

    </div>
  </section>`;
}

function speciesMarkup(rec) {
  const st = STATUS[rec.status] || STATUS.reducido;
  return `<li class="sp">
    <span class="sp__name">${rec.name}</span>
    <span class="sp__sci">${SPECIES[rec.name] || 'especie registrada'}</span>
    <span class="pill ${st.cls}">${st.label}</span>
  </li>`;
}

function lastProject(year) {
  const list = state.projects.filter((p) => p.year <= year);
  return list.length ? list[list.length - 1] : null;
}

function projectMarkup(project, isThisYear, year) {
  if (!project) {
    return `<div class="project project--empty">
      <div class="project__top"><span class="tag tag--muted">Sin obra nueva</span></div>
      <h3>Este año no se registra una edificación nueva</h3>
      <p class="project__note">La pérdida de ${year} se asocia a vialidad, mantenimiento y tala selectiva.</p>
    </div>`;
  }

  return `<div class="project">
    <div class="project__top">
      <span class="tag">${isThisYear ? 'Obra del año' : 'Última obra registrada'}</span>
      <span class="mono">${project.type}</span>
    </div>
    <h3>${project.name}</h3>
    <p class="project__note">${project.note}</p>
    <dl class="project__meta">
      <div><dt>Huella</dt><dd>${fmtInt(project.areaM2)} m²</dd></div>
      <div><dt>Niveles</dt><dd>${project.floors}</dd></div>
      <div><dt>Año</dt><dd>${project.year}</dd></div>
    </dl>
  </div>`;
}

function ndviLabel(v) {
  if (v >= 0.45) return 'cobertura densa';
  if (v >= 0.42) return 'cobertura media';
  if (v >= 0.39) return 'cobertura fragmentada';
  return 'cobertura dispersa';
}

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
    if (tag === 'input' || tag === 'textarea') return;

    if (event.key === 'ArrowRight') { event.preventDefault(); goTo(state.current + 1); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); goTo(state.current - 1); }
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
    button.addEventListener('click', () => goTo(state.current + Number(button.dataset.step)));
  });

  document.querySelector('[data-home]').addEventListener('click', (event) => {
    event.preventDefault();
    goTo(0, { instant: true });
  });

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

  track.addEventListener('click', onTrackClick);

  let resizeRaf = 0;
  window.addEventListener('resize', () => {
    if (resizeRaf) return;
    resizeRaf = requestAnimationFrame(() => {
      resizeRaf = 0;
      track.scrollTo({ left: state.current * track.clientWidth, behavior: 'auto' });
    });
  });
}

function onTrackClick(event) {
  if (event.target.closest('[data-start]')) {
    goTo(1);
    return;
  }

  const cue = event.target.closest('[data-goto]');
  if (cue) {
    const panel = cue.closest('.year');
    const target = panel.querySelector('.section--map');
    if (target) {
      const offset = target.getBoundingClientRect().top - panel.getBoundingClientRect().top + panel.scrollTop - 18;
      panel.scrollTo({ top: offset, behavior: 'smooth' });
    }
    return;
  }

  const button = event.target.closest('[data-act]');
  if (!button) return;

  const panel = button.closest('.year');
  const index = Number(panel.dataset.index);
  const view = state.views.get(index);
  if (!view) return;

  switch (button.dataset.act) {
    case 'rot-l':
      tweenView(panel, index, view.az - 45, view.tilt);
      break;
    case 'rot-r':
      tweenView(panel, index, view.az + 45, view.tilt);
      break;
    case 'top':
      tweenView(panel, index, view.az, 22);
      break;
    case 'iso':
      tweenView(panel, index, view.az, 56);
      break;
    case 'ghost':
      view.ghost = !view.ghost;
      button.classList.toggle('is-on', view.ghost);
      drawDiorama(panel, index);
      break;
    case 'reset':
      view.az = 38;
      view.tilt = 56;
      view.ghost = true;
      panel.querySelectorAll('[data-act]').forEach((b) => {
        if (b.dataset.act === 'ghost') b.classList.add('is-on');
      });
      drawDiorama(panel, index);
      break;
    default:
      break;
  }
}

function goTo(index, options = {}) {
  const target = clamp(index, 0, state.panels.length - 1);
  if (target === state.current && options.instant) {
    track.scrollTo({ left: target * track.clientWidth, behavior: 'auto' });
    return;
  }
  track.scrollTo({
    left: target * track.clientWidth,
    behavior: options.instant ? 'auto' : 'smooth'
  });
}

function activate(index, options = {}) {
  const i = clamp(index, 0, state.panels.length - 1);
  state.current = i;
  const isSources = i > 0 && i > state.years.length;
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

  const panelClima = document.getElementById('panel-clima');
  if (panelClima && rec) cargarClima(state.campus, panelClima, rec.year);

  if (i > 0 && !isSources) ensureDiorama(i);

  if (!options.silent) {
    const hash = i === 0 ? '#portada' : isSources ? '#fuentes' : '#' + rec.year;
    if (location.hash !== hash) history.replaceState(null, '', hash);
  }
}

function ensureDiorama(index) {
  const panel = state.panels[index];
  if (!panel || panel.dataset.rendered === '1') return;
  panel.dataset.rendered = '1';
  drawDiorama(panel, index);
}

/* ---------------------------------------------------------------- maqueta --- */

const VIEW_DEFAULT = { az: 38, tilt: 56, ghost: true };
const Z_EXAGGERATION = 2.1;
const SCALE = 0.5;
const ORIGIN_X = 450;
const ORIGIN_Y = 330;
const TILE_M2 = 500;

const PAL_BUILT = {
  side: (f) => `hsl(36, 8%, ${(40 + f * 16).toFixed(1)}%)`,
  top: 'hsl(38, 10%, 66%)'
};
const PAL_NEW = {
  side: (f) => `hsl(76, 34%, ${(31 + f * 14).toFixed(1)}%)`,
  top: 'hsl(74, 52%, 66%)'
};
const PAL_LOSS = {
  side: (f) => `hsl(14, 52%, ${(32 + f * 14).toFixed(1)}%)`,
  top: 'hsl(16, 62%, 55%)'
};

function projector(az, tilt) {
  const a = (az * Math.PI) / 180;
  const t = (tilt * Math.PI) / 180;
  const ca = Math.cos(a), sa = Math.sin(a);
  const ct = Math.cos(t), st = Math.sin(t);

  return {
    ca, sa, ct, st, scale: SCALE,
    p(x, y, z = 0) {
      return [
        ORIGIN_X + (x * ca - y * sa) * SCALE,
        ORIGIN_Y + ((x * sa + y * ca) * ct - z * Z_EXAGGERATION * st) * SCALE
      ];
    },
    depth(x, y) {
      return x * sa + y * ca;
    }
  };
}

/* El plano del suelo es una transformación afín: una matriz de SVG basta para
   girar la imagen satelital y las huellas sin reconstruir el DOM. */
function groundMatrix(view) {
  const P = projector(view.az, view.tilt);
  return `matrix(${(P.ca * SCALE).toFixed(5)} ${(P.sa * P.ct * SCALE).toFixed(5)} ${(-P.sa * SCALE).toFixed(5)} ${(P.ca * P.ct * SCALE).toFixed(5)} ${ORIGIN_X} ${ORIGIN_Y})`;
}

function polyPath(pts) {
  return 'M' + pts.map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L') + 'Z';
}

function signedArea(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    s += x1 * y2 - x2 * y1;
  }
  return s / 2;
}

function insidePolygon(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function polyPrism(P, pts, height, palette, tip = '') {
  const h = Math.max(2, height);
  const out = [];
  const n = pts.length;
  if (n < 3) return out;
  const ccw = signedArea(pts) > 0;

  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    let nx = b[1] - a[1];
    let ny = -(b[0] - a[0]);
    if (!ccw) { nx = -nx; ny = -ny; }
    const len = Math.hypot(nx, ny) || 1;
    nx /= len;
    ny /= len;
    const facing = nx * P.sa + ny * P.ca;
    if (facing <= 0.02) continue;

    const quad = [
      P.p(a[0], a[1], 0), P.p(b[0], b[1], 0),
      P.p(b[0], b[1], h), P.p(a[0], a[1], h)
    ];
    out.push({
      depth: P.depth((a[0] + b[0]) / 2, (a[1] + b[1]) / 2),
      el: `<path d="${polyPath(quad)}" fill="${palette.side(facing)}" stroke="rgba(6,10,8,.42)" stroke-width=".6">${tip}</path>`
    });
  }

  const top = pts.map(([x, y]) => P.p(x, y, h));
  const cx = pts.reduce((s, p) => s + p[0], 0) / n;
  const cy = pts.reduce((s, p) => s + p[1], 0) / n;
  out.push({
    depth: P.depth(cx, cy) - 0.01,
    el: `<path d="${polyPath(top)}" fill="${palette.top}" stroke="rgba(6,10,8,.4)" stroke-width=".6">${tip}</path>`
  });
  return out;
}

function square(cx, cy, side) {
  const h = side / 2;
  return [[cx - h, cy - h], [cx + h, cy - h], [cx + h, cy + h], [cx - h, cy + h]];
}

/* Base: teselas satelitales locales (Esri World Imagery) + áreas verdes
   mapeadas en OpenStreetMap. Todo en metros del campus, sin claves de API. */
function groundMarkup() {
  const imagery = state.imagery;
  let out = '';

  if (imagery) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;

    for (const tile of imagery.tiles) {
      const span = imagery.tileSize * tile.mpp;
      x0 = Math.min(x0, tile.x);
      y0 = Math.min(y0, tile.y - span);
      x1 = Math.max(x1, tile.x + span);
      y1 = Math.max(y1, tile.y);
      // el ráster trae el norte arriba; el mundo local crece hacia el norte,
      // así que se refleja en Y para que las huellas caigan sobre la imagen
      out += `<image href="assets/img/campus/${tile.file}" x="${tile.x.toFixed(1)}" y="${(-tile.y).toFixed(1)}" width="${span.toFixed(1)}" height="${span.toFixed(1)}" preserveAspectRatio="none" transform="scale(1,-1)"/>`;
    }
    out += `<rect x="${x0.toFixed(1)}" y="${y0.toFixed(1)}" width="${(x1 - x0).toFixed(1)}" height="${(y1 - y0).toFixed(1)}" fill="#08120c" opacity="0.3"/>`;
  } else {
    const b = state.campusBounds;
    out += `<rect x="${b.minX.toFixed(1)}" y="${b.minY.toFixed(1)}" width="${(b.maxX - b.minX).toFixed(1)}" height="${(b.maxY - b.minY).toFixed(1)}" fill="#13261b"/>`;
  }

  // Zonas verdes específicas (parques, canchas, bosquetes): el polígono
  // genérico de bosque cubre casi todo el campus y solo enturbiaría la imagen.
  for (const g of state.campus.green) {
    if (g.area > 26000) continue;
    out += `<path d="${polyPath(g.outline)}" fill="rgba(126,176,124,.14)" stroke="rgba(126,176,124,.26)" stroke-width=".8"/>`;
  }

  return out;
}

function matchedBuilding(rec) {
  const name = rec.project && rec.project.osm;
  if (!name) return null;
  return state.campus.buildings.find((b) => b.name === name) || null;
}

function lossAnchor(rec) {
  const building = matchedBuilding(rec);
  const campus = state.campus.polygon;
  const base = building ? building.center : [0, 0];
  const angle = ((rec.year * 47) % 360) * Math.PI / 180;
  const radius = building ? 55 : 120;

  for (let step = 0; step < 4; step++) {
    const a = angle + step * 1.1;
    const x = base[0] + Math.cos(a) * (radius + step * 55);
    const y = base[1] + Math.sin(a) * (radius + step * 55);
    if (insidePolygon(x, y, campus)) return [x, y];
  }
  return [base[0], base[1]];
}

function solidsMarkup(rec, view) {
  const P = projector(view.az, view.tilt);
  const faces = [];
  const labels = [];
  const newName = rec.project && rec.project.osm;
  let newBuilding = null;

  for (const b of state.campus.buildings) {
    const isNew = newName && b.name === newName;
    const height = b.height || (b.levels ? b.levels * 3.4 : 11);
    const tip = b.name
      ? `<title>${escapeXml(b.name)}${b.area ? ' · ' + fmtInt(b.area) + ' m² de huella' : ''}</title>`
      : '';
    faces.push(...polyPrism(P, b.outline, height, isNew ? PAL_NEW : PAL_BUILT, tip));
    if (isNew) newBuilding = { b, height };
  }

  if (newBuilding) {
    const { b, height } = newBuilding;
    const anchor = P.p(b.center[0], b.center[1], height + 4);
    const lx = clamp(anchor[0] + 26, 90, 700);
    const ly = clamp(anchor[1] - 26, 46, 540);
    labels.push(`<g>
      <line x1="${anchor[0].toFixed(1)}" y1="${anchor[1].toFixed(1)}" x2="${lx.toFixed(1)}" y2="${(ly + 8).toFixed(1)}" stroke="rgba(215,242,107,.55)" stroke-width="1"/>
      <circle cx="${anchor[0].toFixed(1)}" cy="${anchor[1].toFixed(1)}" r="2.2" fill="#d7f26b"/>
      <text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" class="lbl lbl--big halo" style="fill:#d7f26b">${escapeXml(b.name || rec.project.name)}</text>
      <text x="${lx.toFixed(1)}" y="${(ly + 14).toFixed(1)}" class="lbl lbl--mute halo">${fmtInt(b.area)} m² de huella</text>
    </g>`);
  }

  const count = rec.lossM2 > 0 ? Math.max(1, Math.round(rec.lossM2 / TILE_M2)) : 0;

  if (count > 0) {
    const anchor = lossAnchor(rec);
    const side = Math.sqrt(TILE_M2);
    const gap = 5;
    const cols = Math.ceil(Math.sqrt(count));
    const rows = Math.ceil(count / cols);
    const angle = ((rec.year * 31) % 360) * Math.PI / 180;
    const ox = Math.cos(angle) * 22;
    const oy = Math.sin(angle) * 22;
    const totalW = cols * side + (cols - 1) * gap;
    const totalD = rows * side + (rows - 1) * gap;

    let n = 0;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols && n < count; col++, n++) {
        const cx = anchor[0] + ox + (col - (cols - 1) / 2) * (side + gap);
        const cy = anchor[1] + oy + (row - (rows - 1) / 2) * (side + gap);
        faces.push(...polyPrism(P, square(cx, cy, side), 9, PAL_LOSS,
          `<title>Bloque de 500 m² · pérdida de ${rec.year}</title>`));
      }
    }

    const top = P.p(anchor[0] + ox, anchor[1] + oy, 9);
    const labelX = clamp(top[0], 140, 760);
    const labelY = clamp(top[1] - 46, 44, 520);
    const mid = P.p(anchor[0] + ox + totalW / 2, anchor[1] + oy - totalD / 2);
    labels.push(`<g>
      <line x1="${top[0].toFixed(1)}" y1="${(top[1] - 8).toFixed(1)}" x2="${labelX.toFixed(1)}" y2="${(labelY + 10).toFixed(1)}" stroke="rgba(242,169,141,.55)" stroke-width="1"/>
      <text x="${labelX.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" class="lbl lbl--big lbl--clay halo">≈ ${fmtInt(rec.lossM2)} m²</text>
      <text x="${labelX.toFixed(1)}" y="${(labelY + 15).toFixed(1)}" text-anchor="middle" class="lbl lbl--mute halo">${count} ${count === 1 ? 'bloque' : 'bloques'} de 500 m² · modelo</text>
      <line x1="${(mid[0] - totalW * 0.25).toFixed(1)}" y1="${(mid[1] + 6).toFixed(1)}" x2="${(mid[0] + totalW * 0.25).toFixed(1)}" y2="${(mid[1] + 6).toFixed(1)}" stroke="rgba(242,169,141,.45)"/>
    </g>`);
  }

  if (view.ghost) {
    labels.push(`<path d="${polyPath(state.campus.polygon.map(([x, y]) => P.p(x, y, 0)))}" fill="none" stroke="rgba(215,242,107,.5)" stroke-width="1.2" stroke-dasharray="7 7"/>`);
  }

  const o = P.p(0, 0);
  const north = P.p(0, 140);
  const ndx = north[0] - o[0];
  const ndy = north[1] - o[1];
  const nlen = Math.hypot(ndx, ndy) || 1;
  const ux = ndx / nlen;
  const uy = ndy / nlen;

  labels.push(`<g>
    <line x1="822" y1="86" x2="${(822 + ux * 24).toFixed(1)}" y2="${(86 + uy * 24).toFixed(1)}" stroke="rgba(236,231,220,.7)" stroke-width="1.2"/>
    <circle cx="${(822 + ux * 24).toFixed(1)}" cy="${(86 + uy * 24).toFixed(1)}" r="2" fill="#d7f26b"/>
    <text x="${(822 + ux * 34).toFixed(1)}" y="${(86 + uy * 34 + 3).toFixed(1)}" class="lbl">N</text>
  </g>`);

  const barW = 100 * SCALE;
  labels.push(`<g>
    <line x1="42" y1="552" x2="${(42 + barW).toFixed(1)}" y2="552" stroke="rgba(236,231,220,.55)"/>
    <line x1="42" y1="547" x2="42" y2="557" stroke="rgba(236,231,220,.55)"/>
    <line x1="${(42 + barW).toFixed(1)}" y1="547" x2="${(42 + barW).toFixed(1)}" y2="557" stroke="rgba(236,231,220,.55)"/>
    <text x="42" y="542" class="lbl lbl--mute">100 m</text>
    <text x="42" y="574" class="lbl lbl--mute">CAMPUS · ${fmt1(state.campus.meta.campusAreaM2 / 10000)} HA (OSM) · ${rec.year}</text>
  </g>`);

  faces.sort((a, b) => a.depth - b.depth);
  return faces.map((f) => f.el).join('') + labels.join('');
}

function dioramaSvg(rec, view) {
  return `<svg class="diorama" viewBox="0 0 900 600" role="img" aria-label="Modelo 3D del Campus Dr. Víctor Levi Sasso en ${rec.year}: imagen satelital real, edificios y la superficie perdida del año">
    <g class="diorama__ground" transform="${groundMatrix(view)}">${groundMarkup()}</g>
    <g class="diorama__solids">${solidsMarkup(rec, view)}</g>
  </svg>`;
}

function drawDiorama(panel, index) {
  const wrap = panel.querySelector('[data-diorama]');
  if (!wrap) return;
  const rec = state.years[index - 1];
  const view = state.views.get(index) || Object.assign({}, VIEW_DEFAULT);
  const svg = wrap.querySelector('svg');

  if (!svg) {
    wrap.innerHTML = dioramaSvg(rec, view);
    return;
  }

  const ground = svg.querySelector('.diorama__ground');
  const solids = svg.querySelector('.diorama__solids');
  if (ground) ground.setAttribute('transform', groundMatrix(view));
  if (solids) solids.innerHTML = solidsMarkup(rec, view);
}

function attachDiorama(panel, index) {
  const wrap = panel.querySelector('[data-diorama]');
  if (!wrap) return;

  state.views.set(index, Object.assign({}, VIEW_DEFAULT));

  let drag = null;
  let raf = 0;

  wrap.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    drag = { x: event.clientX, y: event.clientY };
    wrap.classList.add('is-drag');
    wrap.setPointerCapture(event.pointerId);
    if (event.pointerType !== 'touch') event.preventDefault();
  });

  wrap.addEventListener('pointermove', (event) => {
    if (!drag) return;
    const view = state.views.get(index);
    view.az = (view.az + (event.clientX - drag.x) * 0.45) % 360;
    view.tilt = clamp(view.tilt - (event.clientY - drag.y) * 0.26, 20, 78);
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (!raf) {
      raf = requestAnimationFrame(() => {
        raf = 0;
        drawDiorama(panel, index);
      });
    }
  });

  const stop = () => {
    drag = null;
    wrap.classList.remove('is-drag');
  };

  wrap.addEventListener('pointerup', stop);
  wrap.addEventListener('pointercancel', stop);

  wrap.addEventListener('dblclick', () => {
    const view = state.views.get(index);
    view.az = VIEW_DEFAULT.az;
    view.tilt = VIEW_DEFAULT.tilt;
    drawDiorama(panel, index);
  });
}

function tweenView(panel, index, toAz, toTilt, ms = 520) {
  const view = state.views.get(index);
  if (!view) return;
  const az0 = view.az;
  const tilt0 = view.tilt;
  const start = performance.now();

  const step = (now) => {
    const k = Math.min(1, (now - start) / ms);
    const eased = 1 - Math.pow(1 - k, 3);
    view.az = az0 + (toAz - az0) * eased;
    view.tilt = tilt0 + (toTilt - tilt0) * eased;
    drawDiorama(panel, index);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ----------------------------------------------------------------- fuentes --- */

function sourcesMarkup() {
  return `
  <section class="year year--sources" data-index="${state.years.length + 1}" data-year="fuentes" aria-label="Fuentes y método">
    <div class="year__inner">
      <header class="hero">
        <div class="hero__top">
          <span class="eyebrow">Anexo</span>
          <span class="hero__era"><b>Fuentes y método</b></span>
        </div>
        <h2 class="hero__year">Fuentes</h2>
        <div class="hero__body">
          <div>
            <p class="hero__headline">Qué es dato y qué es modelo</p>
            <p class="hero__note">La geometría del campus, los edificios y la imagen satelital son datos reales con fuente
            verificable. La serie anual de metros cuadrados perdidos es un modelo ilustrativo: todavía no se midió con
            imágenes. Esta página lo dice en cada capítulo.</p>
          </div>
          <div class="hero__figures">
            <div><span>Campus (polígono OSM)</span><strong>${fmt1(state.campus.meta.campusAreaM2 / 10000)} <i>ha</i></strong></div>
            <div><span>Huella construida</span><strong>${fmt2(state.campus.buildings.reduce((s, b) => s + b.area, 0) / 10000)} <i>ha</i></strong></div>
          </div>
        </div>
      </header>

      <section class="section section--sources">
        <div class="section__head">
          <span class="idx">03</span>
          <h2>Trazabilidad</h2>
          <p>Cada capa de la maqueta, con su origen y su fecha de extracción.</p>
        </div>

        <div class="warncard">
          <b>Las cifras anuales de área verde y NDVI de esta maqueta son un modelo, no una medición.</b>
          Se generaron para el trabajo semestral y no constituyen un inventario oficial de la UTP. La superficie, las
          especies y las obras citadas en cada año son ilustrativas salvo los hitos marcados abajo como verificados.
        </div>

        <div class="sources">
          <article class="source">
            <span class="source__tag">Dato real</span>
            <h3>Geometría 3D del campus</h3>
            <p>Polígono del campus (${fmt1(state.campus.meta.campusAreaM2 / 10000)} ha), ${state.campus.buildings.length} huellas de edificios
            (${fmt2(state.campus.buildings.reduce((s, b) => s + b.area, 0) / 10000)} ha) y alturas desde <code>height</code> y
            <code>building:levels</code>. Extraído el ${state.campus.meta.extracted}.</p>
            <a href="https://www.openstreetmap.org/way/570814678" target="_blank" rel="noopener">OpenStreetMap · way 570814678 (ODbL)</a>
          </article>

          <article class="source">
            <span class="source__tag">Dato real</span>
            <h3>Imagen satelital</h3>
            <p>Teselas z17 descargadas a <code>assets/img/campus/</code> y compuestas en el navegador. Es la misma familia
            de imágenes de alta resolución que usa Google Earth; su malla 3D no es descargable, por eso el modelo se
            levanta con huellas reales sobre esta imagen.</p>
            <a href="https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9" target="_blank" rel="noopener">Esri World Imagery · Esri, Maxar, Earthstar Geographics</a>
          </article>

          <article class="source">
            <span class="source__tag">Fuente oficial</span>
            <h3>Superficie del campus</h3>
            <p>60 hectáreas asignadas en 1986 para la sede definitiva; 64 ha en la descripción institucional de 2010.
            El polígono de OpenStreetMap mide ${fmt1(state.campus.meta.campusAreaM2 / 10000)} ha porque incluye bordes y vías perimetrales.</p>
            <a href="https://utp.ac.pa/introduccion-la-universidad-tecnologica-de-panama" target="_blank" rel="noopener">UTP · Introducción a la Universidad Tecnológica de Panamá</a>
            <a href="https://utp.ac.pa/la-utp-y-los-tratados-torrijos-carter" target="_blank" rel="noopener">UTP · Los terrenos del campus (60 ha)</a>
          </article>

          <article class="source">
            <span class="source__tag">Fuente oficial</span>
            <h3>Arbolado</h3>
            <p>Al fundarse la universidad se inventariaron 57 especies arbóreas; tras reforestar con 3.803 plantones la
            cifra subió a 72. El texto cita guayacán, roble, palo de rosas, cedro amargo, cativo, espavé y cuipo: son las
            especies que aparecen en la leyenda de cada año.</p>
            <a href="https://revistas.utp.ac.pa/index.php/el-tecnologico/article/download/197/pdf" target="_blank" rel="noopener">El Tecnológico n.º 6 (2010) · Ambiente natural del Campus Víctor Levi Sasso</a>
          </article>

          <article class="source">
            <span class="source__tag">Fuente oficial</span>
            <h3>Hitos de obra verificados</h3>
            <p>Edificio 1 (Plan Maestro de 1994, recursos gestionados en el gobierno de Pérez Balladares), Edificio de
            Postgrado (2003), Edificio 3 (2009), cuatro edificios y facilidades (agosto de 2021), Edificio de Tecnología
            de la Información y las Comunicaciones (enero de 2023) y pasarela peatonal de 175 m (2015).</p>
            <a href="https://utp.ac.pa/aniversario" target="_blank" rel="noopener">UTP · 36 aniversario</a>
            <a href="https://utp.ac.pa/presidente-inaugura-cuatro-edificios-en-la-utp" target="_blank" rel="noopener">UTP · Cuatro edificios (2021)</a>
            <a href="https://utp.ac.pa/inauguran-edificio-de-tecnologia-de-la-informacion-y-comunicaciones" target="_blank" rel="noopener">UTP · Edificio TIC (2023)</a>
          </article>

          <article class="source source--model">
            <span class="source__tag">Modelo</span>
            <h3>Serie anual de área verde y NDVI</h3>
            <p>Es la única capa sin medición. El método previsto está escrito y listo para ejecutarse: Landsat 5/7/8/9
            Colección 2 Nivel 2, mediana de la estación seca (enero–abril), NDVI &gt; 0,30 dentro del polígono del campus.
            Mientras no se corra, las cifras son una reconstrucción narrativa.</p>
            <a href="gee/ndvi_export.js" target="_blank" rel="noopener">gee/ndvi_export.js</a>
            <a href="README.md" target="_blank" rel="noopener">README · cómo exportar y convertir</a>
          </article>
        </div>

        <div class="method">
          <h3>Cómo convertir la serie en una medición</h3>
          <ol>
            <li>Abrir <a href="https://code.earthengine.google.com" target="_blank" rel="noopener">Google Earth Engine</a> con una cuenta gratuita y pegar <code>gee/ndvi_export.js</code>.</li>
            <li>Ajustar el umbral NDVI y el polígono si se quiere medir solo el campus (hoy usa un radio de 500 m).</li>
            <li>Ejecutar las dos tareas de exportación y descargar el CSV y el GeoJSON.</li>
            <li>Convertir el CSV con <code>node convertir.js utp_stats_csv.csv</code> y copiar las cifras medidas a <code>data/timeline.json</code>.</li>
            <li>Guardar el GeoJSON en <code>data/masks/</code> para dibujar las manchas reales de vegetación por año.</li>
          </ol>
        </div>

        <footer class="foot">
          <span>Base geográfica: OpenStreetMap (ODbL) · Imagen: Esri, Maxar, Earthstar Geographics</span>
          <span class="foot__warn">Serie anual modelada. No usar estas cifras como inventario oficial.</span>
        </footer>
      </section>
    </div>
  </section>`;
}

function escapeXml(text) {
  return String(text).replace(/[<>&'"]/g, (c) => ({
    '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;'
  }[c]));
}
