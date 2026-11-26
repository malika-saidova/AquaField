/* AquaField — hisoblash yadrosi
   FAO-56: ETc = Kc·ET0, kunlik tuproq suv balansi (TAW, RAW)
   FAO-29 (Ayers–Westcot): hosil yo'qotish va sho'r yuvish ulushi */
"use strict";

const lerp = (a, b, t) => a + (b - a) * t;
const fmt = (n, d = 0) => {
  if (n === null || n === undefined || !isFinite(n)) return "—";
  const [i, f] = Math.abs(Number(n)).toFixed(d).split(".");
  return (n < 0 ? "−" : "") + i.replace(/\B(?=(\d{3})+(?!\d))/g, " ") + (f ? "," + f : "");
};
const dstr = d => d.getDate() + "-" + MONTHS[d.getMonth()];
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const parseISO = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

function cropLength(c) { return c.L.reduce((a, b) => a + b, 0); }

function kcAt(c, day) {
  const [L1, L2, L3, L4] = c.L, [ki, km, ke] = c.kc;
  if (day < L1) return { kc: ki, ph: 0 };
  if (day < L1 + L2) return { kc: lerp(ki, km, (day - L1) / L2), ph: 1 };
  if (day < L1 + L2 + L3) return { kc: km, ph: 2 };
  return { kc: lerp(km, ke, Math.min(1, (day - L1 - L2 - L3) / L4)), ph: 3 };
}
function rootDepth(c, day) { return lerp(c.zr[0], c.zr[1], Math.min(1, day / (c.L[0] + c.L[1]))); }

/* Samarali yog'in: 3 mm dan kichik yog'in bug'lanib ketadi, qolganining 80% tuproqqa singadi */
function effRain(p) { return p < 3 ? 0 : 0.8 * p; }

/* Sho'r yuvish ulushi: LR = ECw / (5·ECe_chegara − ECw) */
function leaching(c, ecw) {
  if (!(ecw > 0)) return 0;
  return Math.min(0.5, ecw / Math.max(0.1, 5 * c.a - ecw));
}
/* Hosil yo'qotish, %: Y = b·(ECe − a) */
function yieldLoss(c, ece) { return Math.max(0, Math.min(100, c.b * Math.max(0, ece - c.a))); }

/* ---------- Zaxira iqlim modeli (internet bo'lmasa): Hargreaves–Samani ---------- */
function nearestRegion(lat, lon) {
  let best = null, bd = 1e9;
  for (const [k, r] of Object.entries(REGIONS)) {
    const d = (r.lat - lat) ** 2 + ((r.lon - lon) * Math.cos(lat * Math.PI / 180)) ** 2;
    if (d < bd) { bd = d; best = k; }
  }
  return best;
}
function monthlyInterp(arr, date) {
  const y = date.getFullYear(), m = date.getMonth(), mid = new Date(y, m, 15);
  let m2, other;
  if (date >= mid) { m2 = (m + 1) % 12; other = new Date(m === 11 ? y + 1 : y, m2, 15); }
  else { m2 = (m + 11) % 12; other = new Date(m === 0 ? y - 1 : y, m2, 15); }
  return lerp(arr[m], arr[m2], Math.abs(date - mid) / Math.abs(other - mid));
}
function extraterrestrial(latDeg, J) {
  const phi = latDeg * Math.PI / 180, dr = 1 + 0.033 * Math.cos(2 * Math.PI * J / 365);
  const del = 0.409 * Math.sin(2 * Math.PI * J / 365 - 1.39);
  const ws = Math.acos(Math.max(-1, Math.min(1, -Math.tan(phi) * Math.tan(del))));
  return (24 * 60 / Math.PI) * 0.0820 * dr * (ws * Math.sin(phi) * Math.sin(del) + Math.cos(phi) * Math.cos(del) * Math.sin(ws));
}
function fallbackSeason(lat, lon, crop) {
  const reg = REGIONS[nearestRegion(lat, lon)], c = CROPS[crop], len = cropLength(c);
  const now = new Date(), y = now.getFullYear() - 1;
  const start = new Date(y, c.plant[0] - 1, c.plant[1]);
  const days = [];
  for (let i = 0; i < len; i++) {
    const d = addDays(start, i);
    const tx = monthlyInterp(reg.tmax, d), tn = monthlyInterp(reg.tmin, d), tm = (tx + tn) / 2;
    const J = Math.round((d - new Date(d.getFullYear(), 0, 0)) / 864e5);
    const et0 = Math.max(0, 0.0023 * (tm + 17.8) * Math.sqrt(Math.max(0, tx - tn)) * 0.408 * extraterrestrial(reg.lat, J));
    const pm = reg.p[d.getMonth()], nd = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    // oylik yog'inni 4 ta yomg'irli kunga taqsimlash
    const rain = [3, 10, 18, 25].includes(d.getDate()) ? pm / 4 : 0;
    days.push({ date: iso(d), et0, rain, nd });
  }
  return { source: `Zaxira model: ${reg.name} ko'p yillik o'rtachalari (Hargreaves)`, start: iso(start), days, fallback: true };
}

/* ---------- Mavsumiy simulyatsiya ---------- */
function simulate(f, season) {
  const c = CROPS[f.crop], s = SOILS[f.soil];
  const len = Math.min(cropLength(c), season.days.length);
  const LR = leaching(c, f.ecw);
  let Dr = 0, etcSum = 0, netSum = 0, rainSum = 0;
  const days = [], events = [];
  for (let i = 0; i < len; i++) {
    const w = season.days[i], d = parseISO(w.date);
    const { kc, ph } = kcAt(c, i);
    const zr = rootDepth(c, i), TAW = 1000 * (s.fc - s.wp) * zr, RAW = c.p * TAW;
    const etc = kc * w.et0, pe = effRain(w.rain);
    etcSum += etc; rainSum += Math.min(pe, etc + Dr);
    Dr = Math.max(0, Dr + etc - pe);
    let irr = 0;
    if (Dr >= RAW && i < len - 12) { irr = Dr; netSum += irr; events.push({ date: d, ph, net: irr }); Dr = 0; }
    days.push({ date: d, Dr: irr || Dr, RAW, irr });
  }
  const gross = eff => netSum / eff * (1 + LR) * 10; // m³/ga
  return {
    c, s, LR, etcSum, netSum, rainSum, days, events,
    start: parseISO(season.days[0].date), len, source: season.source, fallback: !!season.fallback,
    m3ha: { egat: gross(METHODS.egat.eff), yomgir: gross(METHODS.yomgir.eff), tomchi: gross(METHODS.tomchi.eff) },
    yieldPct: yieldLoss(c, f.ece)
  };
}

/* ---------- Hozirgi holat va keyingi sug'orish ---------- */
function currentSeasonWindow(c, today) {
  const len = cropLength(c);
  for (const y of [today.getFullYear(), today.getFullYear() - 1]) {
    const st = new Date(y, c.plant[0] - 1, c.plant[1]), en = addDays(st, len - 1);
    if (today >= st && today <= en) return { inSeason: true, start: st, end: en, day: Math.round((today - st) / 864e5) };
  }
  let st = new Date(today.getFullYear(), c.plant[0] - 1, c.plant[1]);
  if (st < today) st = new Date(today.getFullYear() + 1, c.plant[0] - 1, c.plant[1]);
  return { inSeason: false, nextStart: st };
}

function nowcast(f, fc, sensor) {
  const c = CROPS[f.crop], s = SOILS[f.soil];
  const today = parseISO(fc.today);
  const win = currentSeasonWindow(c, today);
  const rows = fc.days.map(d => ({ ...d, dt: parseISO(d.date) }));
  const future = rows.filter(r => r.dt >= today);
  const rainForecast = future.reduce((a, r) => a + (r.rain || 0), 0);
  const et0Forecast = future.reduce((a, r) => a + (r.et0 || 0), 0);
  const out = { rows, rainForecast, et0Forecast, win };
  if (!win.inSeason) return out;

  const zr = rootDepth(c, win.day), TAW = 1000 * (s.fc - s.wp) * zr, RAW = c.p * TAW;
  let Dr, drSource;
  const fresh = sensor && (Date.now() / 1000 - sensor.ts) < 3 * 86400;
  if (fresh) {
    const theta = sensor.moisture / 100;
    Dr = Math.max(0, Math.min(TAW, (s.fc - theta) * 1000 * zr));
    drSource = `sensor (${sensor.device_id})`;
  } else {
    Dr = 0;
    for (const r of rows.filter(r => r.dt < today)) {
      const day = Math.round((r.dt - win.start) / 864e5);
      if (day < 0) continue;
      Dr = Math.max(0, Dr + kcAt(c, day).kc * r.et0 - effRain(r.rain));
    }
    drSource = "so'nggi 7 kun balansi (sensor yo'q — taxmin)";
  }
  let next = null, D = Dr;
  for (const r of future) {
    const day = Math.round((r.dt - win.start) / 864e5);
    if (day >= cropLength(c) - 12) break;
    D = Math.max(0, D + kcAt(c, day).kc * r.et0 - effRain(r.rain));
    if (D >= RAW) { next = { date: r.dt, net: D }; break; }
  }
  const late = win.day >= cropLength(c) - 12;
  Object.assign(out, { phase: kcAt(c, win.day).ph, Dr, RAW, TAW, drSource, next, late, now: !late && Dr >= RAW });
  return out;
}

/* ---------- Iqtisod ---------- */
function economics(R, f, area) {
  const e = Object.assign({}, ECON_DEFAULTS.common, ECON_DEFAULTS[f.crop], f.econ || {});
  const cur = R.m3ha[f.method] * area, drip = R.m3ha.tomchi * area;
  const savedM3 = Math.max(0, cur - drip);
  const waterSom = savedM3 * e.waterPrice;
  const potential = e.yield * area * e.price;                    // sho'rlanishsiz hosil qiymati
  const saltLossSom = potential * R.yieldPct / 100;              // sho'rlanish zarari
  const actual = potential - saltLossSom;
  const gainSom = f.method === "tomchi" ? 0 : actual * e.dripGain / 100;
  const invest = f.method === "tomchi" ? 0 : e.dripCost * area * (1 - e.subsidy / 100);
  const benefit = waterSom + gainSom;
  return { e, cur, drip, savedM3, waterSom, saltLossSom, gainSom, invest, benefit,
           payback: benefit > 0 && invest > 0 ? invest / benefit : null };
}

/* Poligon maydoni, ga (sferik formula) */
function polygonAreaHa(geom) {
  const ring = geom.coordinates[0], Rm = 6378137;
  let s = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [l1, p1] = ring[i], [l2, p2] = ring[i + 1];
    s += (l2 - l1) * Math.PI / 180 * (2 + Math.sin(p1 * Math.PI / 180) + Math.sin(p2 * Math.PI / 180));
  }
  return Math.abs(s * Rm * Rm / 2) / 10000;
}
function centroid(geom) {
  const ring = geom.coordinates[0].slice(0, -1);
  return { lon: ring.reduce((a, p) => a + p[0], 0) / ring.length, lat: ring.reduce((a, p) => a + p[1], 0) / ring.length };
}
