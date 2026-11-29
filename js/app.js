/* ==========================================================================
   Memoria verde — Campus Central UTP
   Recorrido horizontal por años + maqueta axonométrica + leyenda
   ========================================================================== */

'use strict';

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
  let data, campus, imagery, landsat;
  try {
    const json = (url) => fetch(url, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const [resData, resCampus] = await Promise.all([
      fetch('data/timeline.json', { cache: 'no-store' }),
      fetch('data/campus.json', { cache: 'no-store' })
    ]);
    if (!resData.ok) throw new Error('HTTP ' + resData.status + ' · data/timeline.json');
    if (!resCampus.ok) throw new Error('HTTP ' + resCampus.status + ' · data/campus.json');
    data = await resData.json();
    campus = await resCampus.json();
    [imagery, landsat] = await Promise.all([
      json('assets/img/campus/manifest.json'),
      json('assets/img/campus/landsat/manifest.json')
    ]);
  } catch (err) {
    showLoadError(err);
    return;
  }

  state.campus = campus;
  state.imagery = imagery;
  state.landsat = landsat || {};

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

  // Las celdas de pérdida se reparten por año según la serie anual.
  assignLossTiles();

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
          <p>Imagen satelital del campus en ${rec.year} y la superficie perdida ese año, marcada en parches de 500 m². La resolución cambia según el archivo: 1,2 m en las capturas de Esri y 30 m en Landsat.</p>
        </div>

        <div class="map">
          <div class="map__stage">
            <div class="diorama-wrap" data-diorama></div>
            <span class="map__hint">norte arriba</span>
            <div class="map__tools">
              <button class="tool is-on" type="button" data-act="ghost" aria-label="Mostrar u ocultar el perímetro del campus">perímetro</button>
            </div>
          </div>

          <aside class="aside">
            <div>
              <p class="aside__label">Pérdida del año</p>
              <p class="aside__big">${fmtInt(rec.lossM2)}<small>m² ≈ ${fmt2(rec.lossM2 / 10000)} ha</small></p>
            </div>

            <div class="aside__eq">
              <span><b>${blocks}</b> ${blocks === 1 ? 'parche' : 'parches'} de 500 m²</span>
              <span><b>${fmt1(rec.lossM2 / 7140)}</b> canchas de fútbol</span>
              <span><b>${fmtInt(rec.lossM2 / 60)}</b> apartamentos de 60 m²</span>
            </div>

            <div class="key">
              <span class="key__row"><i class="swatch swatch--veg"></i> cobertura vegetal en la imagen</span>
              <span class="key__row"><i class="swatch swatch--loss"></i> pérdida de ${rec.year} · parches de 500 m²</span>
              <span class="key__row"><i class="swatch swatch--ghost"></i> perímetro del campus</span>
            </div>

            <p class="aside__note">Imagen del año: captura de Esri/Maxar (1,2 m) desde 2014; si ese año no tiene vuelo
            propio se muestra la captura más cercana y el mapa escribe su fecha. 1985–2013 es Landsat (30 m) y se nota en
            la resolución. Los parches y la serie anual de pérdida son un modelo — ver Fuentes.</p>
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
          <span class="foot__warn">Las cifras anuales, los estados del arbolado y la mayoría de las obras son parte del modelo; la imagen satelital y el perímetro sí son datos reales (ver Fuentes).</span>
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
    case 'ghost':
      view.ghost = !view.ghost;
      button.classList.toggle('is-on', view.ghost);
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

/* ------------------------------------------------------------------ mapa --- */
/* Base: teselas satelitales (Esri/Maxar, la misma familia de imágenes que usa
   Google Earth). Sin modelado 3D: mapa plano, norte arriba, y la pérdida del
   año marcada como parches de 500 m². */

const MAP_W = 900;
const MAP_H = 600;
const MAP_PAD = 0;
const TILE_M2 = 500;
const VIEW_DEFAULT = { ghost: true };

function mapFit() {
  const b = (state.imagery && state.imagery.bounds) || state.campusBounds;
  const spanX = Math.max(1, b.maxX - b.minX);
  const spanY = Math.max(1, b.maxY - b.minY);
  const s = Math.min((MAP_W - MAP_PAD * 2) / spanX, (MAP_H - MAP_PAD * 2) / spanY);
  return {
    s,
    ox: MAP_W / 2 - ((b.minX + b.maxX) / 2) * s,
    oy: MAP_H / 2 + ((b.minY + b.maxY) / 2) * s
  };
}

/* Metros locales → píxeles, con el norte hacia arriba. */
function groundMatrix() {
  const f = mapFit();
  return `matrix(${f.s.toFixed(5)} 0 0 ${(-f.s).toFixed(5)} ${f.ox.toFixed(1)} ${f.oy.toFixed(1)})`;
}

function toScreen(f, x, y) {
  return [f.ox + x * f.s, f.oy - y * f.s];
}

function polyPath(pts) {
  return 'M' + pts.map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L') + 'Z';
}

function linePath(pts) {
  return 'M' + pts.map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L');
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

/* Retícula única de 500 m² sobre el verde del campus. Cada año consume las
   celdas siguientes (las más cercanas a lo ya construido), así ninguna se
   repite y la pérdida acumulada coincide con la serie anual. */
function lossTilePool() {
  const campus = state.campus;
  const poly = campus.polygon;
  const greens = campus.green.map((g) => g.outline);
  const centers = campus.buildings.map((b) => b.center);
  const step = Math.sqrt(TILE_M2);
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const pool = [];

  for (let x = minX; x <= maxX; x += step) {
    for (let y = minY; y <= maxY; y += step) {
      const cx = x + step / 2;
      const cy = y + step / 2;
      if (!insidePolygon(cx, cy, poly)) continue;
      if (!greens.some((g) => insidePolygon(cx, cy, g))) continue;
      if (campus.buildings.some((b) => insidePolygon(cx, cy, b.outline))) continue;

      let d = Infinity;
      for (const c of centers) d = Math.min(d, Math.hypot(cx - c[0], cy - c[1]));
      const seed = Math.abs(Math.sin(cx * 12.9898 + cy * 78.233) * 43758.5453) % 1;
      pool.push({ cx, cy, d: d + seed * 8 });
    }
  }

  pool.sort((a, b) => a.d - b.d);
  return pool;
}

function assignLossTiles() {
  const pool = lossTilePool();
  let i = 0;
  for (const rec of state.years) {
    const n = rec.lossM2 > 0 ? Math.max(1, Math.round(rec.lossM2 / TILE_M2)) : 0;
    rec.tiles = pool.slice(i, i + n);
    i += n;
  }
}

function lossBlocks(rec) {
  const list = rec.tiles || [];
  const layout = { list, count: list.length, cx: 0, cy: 0 };
  if (!list.length) return layout;
  layout.cx = list.reduce((s, t) => s + t.cx, 0) / list.length;
  layout.cy = list.reduce((s, t) => s + t.cy, 0) / list.length;
  return layout;
}

/* Dos archivos por año, del más nítido al más antiguo: capturas Wayback de
   Esri/Maxar (1,2 m, 2014+) y recortes Landsat (30 m, 1985+). Wayback manda:
   si el año no tiene vuelo propio se usa la captura más cercana y el mapa
   escribe su fecha real. */
const WAYBACK_SINCE = 2014;

function sourceFor(year) {
  const wb = (state.imagery && state.imagery.wayback) || {};
  const ls = state.landsat || {};

  // El año que cuenta es el de la captura, no la clave del archivo: 2020 puede
  // seguir mostrando la imagen tomada en 2019. Varias claves apuntan a la misma
  // carpeta, así que se deduplica por carpeta.
  const way = [];
  const seen = {};
  for (const y of Object.keys(wb)) {
    const w = wb[y];
    if (seen[w.folder]) continue;
    seen[w.folder] = true;
    way.push({ year: Number(String(w.date).slice(0, 4)) || +y, kind: 'wayback', file: w.folder, date: w.date, mpp: 1.18 });
  }
  const landsat = Object.keys(ls).map((y) => ({
    year: +y, kind: 'landsat', file: `landsat/${ls[y].file}`, date: ls[y].date, mpp: ls[y].mpp || 30
  }));

  // El archivo de Esri empieza en 2014: desde ahí siempre hay una captura nítida.
  if (year >= WAYBACK_SINCE && way.length) {
    const hit = pixelFor(way, year);
    if (hit) return hit;
  }
  return pixelFor(landsat, year);
}

// Captura exacta del año; si no existe, la más cercana (a igual distancia, la anterior).
function pixelFor(list, year) {
  if (!list.length) return null;
  const exact = list.find((s) => s.year === year);
  if (exact) return Object.assign({}, exact, { exact: true });
  const best = list.reduce((acc, s) => {
    const d = Math.abs(s.year - year);
    if (!acc || d < acc.d || (d === acc.d && s.year < acc.s.year)) return { s, d };
    return acc;
  }, null);
  return Object.assign({}, best.s, { exact: false });
}

function creditFor(src) {
  if (!src) return 'Imagen satelital: Esri, Maxar, Earthstar Geographics';
  if (src.kind === 'wayback') return 'Imagen satelital: Esri, Maxar · Wayback';
  return 'Landsat 5/7 · USGS · Planetary Computer';
}

function sourceLabel(src) {
  if (!src) return 'IMAGEN ACTUAL';
  if (src.kind === 'wayback') return `CAPTURA ${src.date}`;
  return `LANDSAT · ${src.mpp} M/PX · ${src.date}`;
}

/* Teselas satelitales en metros locales. El ráster se voltea para que el norte
   quede arriba en el mundo. */
function groundMarkup(rec) {
  const imagery = state.imagery;
  let out = `<rect x="-3000" y="-3000" width="6000" height="6000" fill="#0a1210"/>`;

  if (!imagery) {
    const f = mapFit();
    const site = state.campus.polygon.map(([x, y]) => toScreen(f, x, y));
    return out + `<path d="${polyPath(site)}" fill="#1b2a21"/>`;
  }

  const src = sourceFor(rec ? rec.year : 9999);
  const b = imagery.bounds;

  if (src && src.kind !== 'wayback') {
    // Landsat ya viene recortado exactamente a este encuadre.
    const width = (b.maxX - b.minX).toFixed(1);
    const height = (b.maxY - b.minY).toFixed(1);
    return out + `<image href="assets/img/campus/${src.file}" x="${b.minX.toFixed(1)}" y="${(-b.maxY).toFixed(1)}" width="${width}" height="${height}" preserveAspectRatio="none" transform="scale(1,-1)"/>`;
  }

  const prefix = src ? src.file + '/' : '';
  for (const tile of imagery.tiles) {
    const span = imagery.tileSize * tile.mpp;
    out += `<image href="assets/img/campus/${prefix}${tile.file}" x="${tile.x.toFixed(1)}" y="${(-tile.y).toFixed(1)}" width="${span.toFixed(1)}" height="${span.toFixed(1)}" preserveAspectRatio="none" transform="scale(1,-1)"/>`;
  }
  return out;
}

function overlayMarkup(rec, view) {
  const f = mapFit();
  const out = [];
  const labels = [];

  const site = state.campus.polygon.map(([x, y]) => toScreen(f, x, y));
  if (view.ghost) {
    out.push(`<path d="${polyPath(site)}" fill="none" stroke="rgba(215,242,107,.8)" stroke-width="1.4" stroke-dasharray="8 6"/>`);
  }

  const layout = lossBlocks(rec);
  if (layout.count) {
    const side = Math.sqrt(TILE_M2);
    let d = '';
    for (const t of layout.list) {
      const x0 = t.cx - side / 2;
      const y0 = t.cy - side / 2;
      d += polyPath([
        toScreen(f, x0, y0),
        toScreen(f, x0 + side, y0),
        toScreen(f, x0 + side, y0 + side),
        toScreen(f, x0, y0 + side)
      ]);
    }
    out.push(`<path d="${d}" fill="rgba(226,104,63,.34)" stroke="rgba(255,198,170,.85)" stroke-width="0.9"/>`);

    const c = toScreen(f, layout.cx, layout.cy);
    const lx = clamp(c[0], 150, 750);
    const ly = clamp(c[1] - 46, 70, 500);
    labels.push(`<g>
      <line x1="${c[0].toFixed(1)}" y1="${c[1].toFixed(1)}" x2="${lx.toFixed(1)}" y2="${(ly + 10).toFixed(1)}" stroke="rgba(255,198,170,.7)" stroke-width="1"/>
      <circle cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="2.4" fill="#f2a98d"/>
      <text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" class="lbl lbl--big lbl--clay halo">≈ ${fmtInt(rec.lossM2)} m²</text>
      <text x="${lx.toFixed(1)}" y="${(ly + 15).toFixed(1)}" text-anchor="middle" class="lbl lbl--mute halo">${layout.count} ${layout.count === 1 ? 'parche' : 'parches'} de 500 m²</text>
    </g>`);
  }

  const src = sourceFor(rec.year);
  if (src) {
    const txt = src.exact
      ? sourceLabel(src)
      : `${sourceLabel(src)} · SIN IMAGEN DE ${rec.year}`;
    labels.push(`<text x="858" y="26" text-anchor="end" class="lbl lbl--mute halo">${txt}</text>`);
  }

  const bar = 100 * f.s;
  const credit = creditFor(src);
  labels.push(`<g>
    <line x1="42" y1="552" x2="${(42 + bar).toFixed(1)}" y2="552" stroke="rgba(236,231,220,.6)"/>
    <line x1="42" y1="547" x2="42" y2="557" stroke="rgba(236,231,220,.6)"/>
    <line x1="${(42 + bar).toFixed(1)}" y1="547" x2="${(42 + bar).toFixed(1)}" y2="557" stroke="rgba(236,231,220,.6)"/>
    <text x="42" y="542" class="lbl lbl--mute halo">100 m</text>
    <text x="42" y="574" class="lbl lbl--mute halo">${escapeXml(credit)}</text>
  </g>`);

  return out.join('') + labels.join('');
}

function dioramaSvg(rec, view) {
  return `<svg class="diorama" viewBox="0 0 900 600" role="img" aria-label="Imagen satelital del Campus Dr. Víctor Levi Sasso en ${rec.year}, con la superficie verde perdida ese año">
    <g class="diorama__ground" transform="${groundMatrix()}">${groundMarkup(rec)}</g>
    <g class="diorama__solids">${overlayMarkup(rec, view)}</g>
  </svg>`;
}

function drawDiorama(panel, index, rebuildGround = false) {
  const wrap = panel.querySelector('[data-diorama]');
  if (!wrap) return;
  const rec = state.years[index - 1];
  const view = state.views.get(index) || Object.assign({}, VIEW_DEFAULT);
  const svg = wrap.querySelector('svg');

  if (!svg || rebuildGround) {
    wrap.innerHTML = dioramaSvg(rec, view);
    return;
  }

  const ground = svg.querySelector('.diorama__ground');
  if (ground && rebuildGround) ground.innerHTML = groundMarkup(rec);

  const solids = svg.querySelector('.diorama__solids');
  if (solids) solids.innerHTML = overlayMarkup(rec, view);
}

function attachDiorama(panel, index) {
  if (!state.views.has(index)) state.views.set(index, Object.assign({}, VIEW_DEFAULT));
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
            <p class="hero__note">La geometría del campus, los edificios y las áreas verdes son datos reales con fuente
            verificable. La serie anual de metros cuadrados perdidos y el arbolado son un modelo ilustrativo: todavía no
            se midió con imágenes. Esta página lo dice en cada capítulo.</p>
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
            <h3>Imagen satelital por año</h3>
            <p>Cada capítulo muestra la imagen de su época, de la más nítida a la más antigua: <b>Wayback</b> de Esri
            (1,2 m/píxel, capturas de 2014–2017, 2019 y 2023, la misma que sirve de base al mapa) y <b>Landsat 5/7</b>
            del USGS (30 m/píxel, 1985–2013). Entre 2018 y 2024 no hay vuelo nuevo en el archivo: esos años repiten la
            captura más cercana y el mapa escribe su fecha. 1993 y 1995 tampoco tienen escena despejada y el mapa lo
            advierte. Google Earth no permite descargar ni su imagen ni su malla.</p>
            <a href="https://livingatlas.arcgis.com/wayback/" target="_blank" rel="noopener">Esri World Imagery Wayback</a>
            <a href="https://planetarycomputer.microsoft.com/dataset/landsat-c2-l2" target="_blank" rel="noopener">Landsat Collection 2 · USGS / Planetary Computer</a>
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
