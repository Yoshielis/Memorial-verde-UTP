// js/clima.js — Open-Meteo para Memorial Verde
const CACHE_KEY = "mv_clima_v1";
const CACHE_MIN = 30; // minutos antes de volver a pedir

function claveCache(anio) {
  return `mv_clima_v1_${anio}`;
}

function leerCache(anio) {
  try {
    const raw = localStorage.getItem(claveCache(anio));
    if (!raw) return null;
    const { ts, data } = JSON.parse(raw);
    const minutos = (Date.now() - ts) / 60000;
    return minutos < CACHE_MIN ? data : null;
  } catch { return null; }
}

function guardarCache(anio, data) {
  try {
    localStorage.setItem(claveCache(anio), JSON.stringify({ ts: Date.now(), data }));
  } catch { /* modo privado o cuota llena: se ignora */ }
}

async function pedirClimaAnio(lat, lon, anio) {
  const hoy = new Date();
  const mm = String(hoy.getMonth() + 1).padStart(2, '0');
  const dd = String(hoy.getDate()).padStart(2, '0');
  const fecha = `${anio}-${mm}-${dd}`;

  const url = "https://archive-api.open-meteo.com/v1/archive"
    + `?latitude=${lat}&longitude=${lon}`
    + `&start_date=${fecha}&end_date=${fecha}`
    + "&daily=temperature_2m_max,temperature_2m_min,precipitation_sum"
    + "&timezone=America%2FPanama";

  const res = await fetch(url);
  if (!res.ok) throw new Error(`Open-Meteo respondió ${res.status}`);
  return res.json();
}

export async function cargarClima(campus, contenedor, anio) {
  const cache = leerCache(anio);
  if (cache) { pintarClima(cache, contenedor, anio); return; }

  const lat = Number(campus?.meta?.center?.lat);
  const lon = Number(campus?.meta?.center?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    contenedor.innerHTML = '<p class="error">Sin coordenadas del campus.</p>';
    return;
  }

  contenedor.innerHTML = "<p>Cargando condiciones…</p>";
  try {
    const data = await pedirClimaAnio(lat, lon, anio);
    guardarCache(anio, data);
    pintarClima(data, contenedor, anio);
  } catch (err) {
    contenedor.innerHTML = `<p class="error">No se pudo obtener el clima: ${err.message}</p>`;
  }
}

function pintarClima(data, el, anio) {
  const d = data.daily;
  const tmax = d?.temperature_2m_max?.[0];
  const tmin = d?.temperature_2m_min?.[0];
  const lluvia = d?.precipitation_sum?.[0];

  if (tmax == null) {
    el.innerHTML = `<p class="error">Open-Meteo no tiene datos para ${anio}.</p>`;
    return;
  }

  el.innerHTML = `
    <div class="clima-panel">
      <h3>Clima del ${new Date(d.time[0] + 'T12:00').toLocaleDateString("es-PA")} de ${anio}</h3>
      <p><strong>${tmax} °C</strong> máx · ${tmin} °C mín</p>
      <p>Lluvia del día: <strong>${lluvia ?? 0} mm</strong></p>
      <small>Fuente: Open-Meteo Archive</small>
    </div>`;
}
