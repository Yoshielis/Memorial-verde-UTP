const url = "https://archive-api.open-meteo.com/v1/archive"
  + "?latitude=8.9833&longitude=-79.5333"
  + "&start_date=2026-01-01&end_date=2026-11-29"
  + "&daily=temperature_2m_mean,precipitation_sum"
  + "&timezone=America%2FPanama";

const res = await fetch(url);
const data = await res.json();
const fs = await import("node:fs/promises");
await fs.writeFile("data/clima-historico.json", JSON.stringify(data.daily, null, 2));
console.log("Listo: data/clima-historico.json");
