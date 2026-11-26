/* AquaField — asosiy ilova */
"use strict";
(function () {
  const $ = id => document.getElementById(id);
  const S = {
    fields: [], selId: null, layer: "none",
    status: {}, season: {}, forecast: {}, analysis: {}, samples: [], sensor: null,
    R: null, eco: null, now: null, saveTimer: null, calcToken: 0
  };
  const cur = () => S.fields.find(f => f.id === S.selId);
  const areaOf = f => polygonAreaHa(f.geometry);

  /* ---------- Holat nishonlari ---------- */
  function renderStatus(extra) {
    const st = S.status, b = [];
    b.push(`<span class="badge ${st.satellite ? "on" : "off"}">Sentinel-2: ${st.satellite ? "ulangan" : "o'chiq"}</span>`);
    b.push(`<span class="badge ${extra && extra.climate === false ? "off" : "on"}">Iqlim: ${extra && extra.climate === false ? "zaxira model" : "Open-Meteo"}</span>`);
    b.push(`<span class="badge ${st.ai ? "on" : ""}">Tavsiya: ${st.ai ? "Claude AI" : "qoidaviy"}</span>`);
    $("status").innerHTML = b.join("");
  }

  /* ---------- Forma ---------- */
  function fillSelect(el, obj) { el.innerHTML = Object.entries(obj).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join(""); }

  function loadForm() {
    const f = cur();
    if (!f) return;
    $("fname").value = f.name; $("crop").value = f.crop; $("soil").value = f.soil; $("method").value = f.method;
    $("area").value = fmt(areaOf(f), 2);
    $("ece").value = f.ece; $("ecw").value = f.ecw;
    const c = centroid(f.geometry);
    $("fieldMeta").textContent = `${c.lat.toFixed(4)}° N, ${c.lon.toFixed(4)}° E` + (f.demo ? " · demo dala — o'z dalangizni chizib qo'shing" : "");
    const e = Object.assign({}, ECON_DEFAULTS.common, ECON_DEFAULTS[f.crop], f.econ || {});
    $("eWater").value = e.waterPrice; $("eDrip").value = e.dripCost; $("eSub").value = e.subsidy;
    $("eGain").value = e.dripGain; $("eYield").value = e.yield; $("ePrice").value = e.price;
  }

  function readForm() {
    const f = cur();
    const num = (id, def) => { const v = parseFloat($(id).value); return isFinite(v) && v >= 0 ? v : def; };
    const cropChanged = f.crop !== $("crop").value;
    f.name = $("fname").value.trim() || f.name;
    f.crop = $("crop").value; f.soil = $("soil").value; f.method = $("method").value;
    f.ece = num("ece", f.ece); f.ecw = num("ecw", f.ecw);
    const econ = { waterPrice: num("eWater", 0), dripCost: num("eDrip", 0), subsidy: Math.min(100, num("eSub", 0)), dripGain: num("eGain", 0) };
    if (cropChanged) {
      // ekin almashganda hosildorlik va narx shu ekinning boshlang'ich qiymatiga qaytadi
      $("eYield").value = ECON_DEFAULTS[f.crop].yield; $("ePrice").value = ECON_DEFAULTS[f.crop].price;
    }
    econ.yield = num("eYield", ECON_DEFAULTS[f.crop].yield); econ.price = num("ePrice", ECON_DEFAULTS[f.crop].price);
    f.econ = econ;
    return cropChanged;
  }

  function scheduleSave() {
    clearTimeout(S.saveTimer);
    const f = cur();
    S.saveTimer = setTimeout(() => {
      API.updateField(f.id, { name: f.name, crop: f.crop, soil: f.soil, method: f.method, ece: f.ece, ecw: f.ecw, econ: f.econ })
        .catch(e => console.warn("Saqlanmadi:", e.message));
      renderFieldList();
    }, 600);
  }

  function renderFieldList() {
    $("fieldList").innerHTML = S.fields.map(f =>
      `<button type="button" class="chip" data-id="${f.id}" aria-pressed="${f.id === S.selId}">${escapeHtml(f.name)} · ${fmt(areaOf(f), 1)} ga</button>`).join("");
    $("fieldList").querySelectorAll(".chip").forEach(b => b.addEventListener("click", () => select(+b.dataset.id, true)));
  }
  function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

  /* ---------- Dala tanlash ---------- */
  async function select(id, focus) {
    S.selId = id;
    FieldMap.highlight(id);
    if (focus) FieldMap.focus(id);
    renderFieldList();
    loadForm();
    S.sensor = null;
    await Promise.all([loadSamples(), loadLastAnalysis(), loadSensor()]);
    await recalc(true);
  }

  async function loadSamples() {
    try { S.samples = await API.samples(S.selId); } catch (e) { S.samples = []; }
    FieldMap.setSamples(S.samples);
    renderSamples();
  }
  async function loadLastAnalysis() {
    if (!S.analysis[S.selId]) {
      try { S.analysis[S.selId] = await API.lastSatellite(S.selId); } catch (e) { /* hali tahlil yo'q */ }
    }
    renderSatellite();
  }
  async function loadSensor() {
    try { const r = await API.sensor(S.selId); S.sensor = r[0] || null; S.sensorHist = r; } catch (e) { S.sensor = null; }
  }

  /* ---------- Hisob ---------- */
  async function getSeason(f) {
    const c = CROPS[f.crop], p = centroid(f.geometry);
    const key = `${p.lat.toFixed(2)}:${p.lon.toFixed(2)}:${f.crop}`;
    if (S.season[key]) return S.season[key];
    try {
      S.season[key] = await API.season(p.lat, p.lon, c);
    } catch (e) {
      console.warn(e.message);
      S.season[key] = fallbackSeason(p.lat, p.lon, f.crop);
    }
    return S.season[key];
  }
  async function getForecast(f) {
    const p = centroid(f.geometry), key = `${p.lat.toFixed(2)}:${p.lon.toFixed(2)}`;
    if (S.forecast[key]) return S.forecast[key];
    try { S.forecast[key] = await API.forecast(p.lat, p.lon); } catch (e) { S.forecast[key] = null; }
    return S.forecast[key];
  }

  async function recalc(fetchNew) {
    const f = cur();
    if (!f) return;
    const token = ++S.calcToken;
    const [season, fc] = await Promise.all([getSeason(f), getForecast(f)]);
    if (token !== S.calcToken) return;
    S.R = simulate(f, season);
    S.eco = economics(S.R, f, areaOf(f));
    S.now = fc ? nowcast(f, fc, S.sensor) : null;
    renderStatus({ climate: !season.fallback });
    renderResults();
    renderNow(fc);
  }

  /* ---------- Natijalarni chizish ---------- */
  function renderResults() {
    const f = cur(), R = S.R, E = S.eco, A = areaOf(f);
    $("kNeed").textContent = fmt(R.etcSum * 10) + " m³/ga";
    $("kNow").textContent = fmt(E.cur / 1000, 1) + " ming m³";
    $("kSave").textContent = f.method === "tomchi" ? "allaqachon" : fmt(E.savedM3 / 1000, 1) + " ming m³";
    const ky = $("kYield");
    ky.textContent = R.yieldPct.toFixed(0) + "%";
    ky.className = "v " + (R.yieldPct === 0 ? "good" : R.yieldPct < 25 ? "warn" : "bad");
    $("climateSrc").textContent = R.fallback
      ? `Iqlim manbasi: ${R.source}. Open-Meteo bilan aloqa yo'q — internet ulanganda haqiqiy ma'lumotga avtomatik o'tiladi.`
      : `Iqlim manbasi: ${R.source}. Hisob ${R.start.getFullYear()}-yil mavsumining haqiqiy kunlik ob-havosi bo'yicha.`;

    // sho'rlanish izohi
    const c = R.c, sb = $("saltBox");
    let msg, cls = "saltbox";
    if (f.ece <= c.a) msg = `Tuproq sho'rligi ${c.name.toLowerCase()} uchun chegaradan (${c.a} dS/m) past — hosilga ta'sir qilmaydi.`;
    else {
      msg = `ECe ${f.ece} dS/m — ${c.name.toLowerCase()} chegarasi ${c.a} dS/m dan ${(f.ece - c.a).toFixed(1)} birlik yuqori, har birlik hosilni ${c.b}% kamaytiradi.`;
      if (R.yieldPct >= 25) cls += " bad";
    }
    msg += ` Sho'r yuvish uchun har sug'orishga ${(R.LR * 100).toFixed(0)}% qo'shimcha suv qo'shildi.`;
    if (R.yieldPct >= 50) msg += " Bu dalada sho'rga chidamliroq ekin, kuz-qish yuvish va drenajni tozalashni ko'rib chiqing.";
    sb.className = cls; sb.textContent = msg;

    // taqqoslash
    const rows = ["egat", "yomgir", "tomchi"].map(k => [k, R.m3ha[k]]);
    const max = Math.max(...rows.map(r => r[1])) || 1;
    $("compare").innerHTML = rows.map(([k, v]) =>
      `<tr><td style="width:38%">${METHODS[k].name}${k === f.method ? " <span class='note'>(hozir)</span>" : ""}</td><td style="width:34%"><div class="bar ${k === "egat" ? "old" : ""}" style="width:${(v / max * 100).toFixed(0)}%"></div></td><td>${fmt(v * A / 1000, 1)} ming m³</td></tr>`).join("")
      + `<tr><td>Foydali ish koeffitsienti</td><td colspan="2" class="note">egat ${METHODS.egat.eff * 100}%, yomg'irlatish ${METHODS.yomgir.eff * 100}%, tomchilatish ${METHODS.tomchi.eff * 100}%</td></tr>`;

    // iqtisod
    const pb = E.payback;
    $("ecoOut").innerHTML = [
      [fmt(E.saltLossSom / 1e6, 1) + " mln", "sho'rlanish zarari, so'm/mavsum"],
      [f.method === "tomchi" ? "—" : fmt(E.waterSom / 1e6, 1) + " mln", "tejalgan suv qiymati, so'm/mavsum"],
      [f.method === "tomchi" ? "—" : fmt(E.gainSom / 1e6, 1) + " mln", "hosil oshishidan daromad, so'm/mavsum"],
      [f.method === "tomchi" ? "joriy qilingan" : pb ? pb.toFixed(1) + " mavsum" : "—",
        f.method === "tomchi" ? "tomchilatish tizimi" : `o'zini oqlash (investitsiya ${fmt(E.invest / 1e6, 0)} mln so'm)`]
    ].map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join("");

    // jadval
    const eff = METHODS[f.method].eff, tb = document.querySelector("#sched tbody");
    tb.innerHTML = R.events.map(e => {
      const g = e.net / eff * (1 + R.LR) * 10;
      return `<tr><td>${dstr(e.date)}</td><td>${PHASES[e.ph]}</td><td>${e.net.toFixed(0)}</td><td>${fmt(g)}</td><td>${fmt(g * A)}</td></tr>`;
    }).join("") || `<tr><td colspan="5">Bu sharoitda mavsum davomida sug'orish talab qilinmadi.</td></tr>`;
    const end = addDays(R.start, R.len - 1);
    $("schedSub").textContent = `${R.c.name}: ${dstr(R.start)} — ${dstr(end)} ${end.getFullYear()} (namuna mavsum). ${R.events.length} marta sug'orish, usul: ${METHODS[f.method].name.toLowerCase()}.`;
    drawSeasonChart($("chart"), R);
  }

  function renderNow(fc) {
    const d = $("decision"), note = $("decisionNote"), N = S.now, f = cur(), c = CROPS[f.crop];
    if (!fc || !N) {
      d.className = "decision off"; d.textContent = "Prognoz mavjud emas";
      note.textContent = "Internetga ulanishni tekshiring — qaror 16 kunlik ob-havo prognozi asosida chiqariladi.";
      $("fchart").innerHTML = "";
    } else {
      drawForecastChart($("fchart"), N.rows, parseISO(fc.today));
      if (!N.win.inSeason) {
        d.className = "decision off";
        d.textContent = `${c.name}: mavsum tashqarisida`;
        note.textContent = `Keyingi ekish ${dstr(N.win.nextStart)} ${N.win.nextStart.getFullYear()}. Prognoz bo'yicha 16 kunda ${fmt(N.rainForecast, 0)} mm yog'in, ET₀ ${fmt(N.et0Forecast, 0)} mm. Kuz-qish sho'r yuvish uchun qulay davr.`;
      } else if (N.late) {
        d.className = "decision off"; d.textContent = "Yig'im oldi: sug'orish to'xtatiladi";
        note.textContent = `${c.name} mavsumi ${dstr(N.win.end)} da tugaydi — so'nggi 12 kunda sug'orilmaydi. Hosildan keyin kuz-qish sho'r yuvishni rejalashtiring.`;
      } else if (N.now) {
        d.className = "decision go"; d.textContent = `Bugun sug'oring: ${fmt(N.Dr, 0)} mm`;
        note.textContent = `Ildiz qatlamidagi suv stress chegarasidan (${fmt(N.RAW, 0)} mm) o'tdi. Faza: ${PHASES[N.phase]}. Manba: ${N.drSource}.`;
      } else if (N.next) {
        const days = Math.round((N.next.date - parseISO(fc.today)) / 864e5);
        d.className = days <= 0 ? "decision go" : "decision wait"; d.textContent = days <= 0 ? `Bugun sug'oring: ${fmt(N.next.net, 0)} mm` : `${days} kundan keyin: ${dstr(N.next.date)}`;
        note.textContent = `Taxminiy norma ${fmt(N.next.net, 0)} mm (${fmt(N.next.net * 10 / METHODS[f.method].eff * (1 + S.R.LR) * areaOf(f))} m³ butun dalaga). Hozir sarflangan: ${fmt(N.Dr, 0)} / ${fmt(N.RAW, 0)} mm. Manba: ${N.drSource}.`;
      } else {
        d.className = "decision wait"; d.textContent = "16 kun ichida sug'orish shart emas";
        note.textContent = `Sarflangan: ${fmt(N.Dr, 0)} / ${fmt(N.RAW, 0)} mm, kutilayotgan yog'in ${fmt(N.rainForecast, 0)} mm. Manba: ${N.drSource}.`;
      }
    }
    // sensor
    const sb = $("sensorBox");
    if (S.sensor) {
      const age = (Date.now() / 1000 - S.sensor.ts) / 3600;
      sb.innerHTML = `<div class="sensor-v">${fmt(S.sensor.moisture, 1)}%</div>hajmiy namlik · ${S.sensor.temp != null ? fmt(S.sensor.temp, 1) + " °C · " : ""}${age < 1 ? "hozirgina" : fmt(age, 0) + " soat oldin"}<br>Qurilma: ${escapeHtml(S.sensor.device_id)} · so'nggi ${S.sensorHist.length} o'lchov`;
    } else {
      sb.innerHTML = "Sensor ulanmagan. ESP32 qurilmasini ulang yoki <code>tools/sensor_simulator.py</code> ni ishga tushiring.";
    }
  }

  /* ---------- Sun'iy yo'ldosh ---------- */
  function renderSatellite() {
    const a = S.analysis[S.selId];
    $("eceLayerBtn").hidden = !(a && a.ece);
    $("eceFromSat").hidden = !(a && a.ece);
    if (!a) {
      $("satSub").textContent = S.status.satellite ? "Tahlil hali bajarilmagan — «Sun'iy yo'ldosh tahlili» tugmasini bosing." : "rasterio o'rnatilmagan — sun'iy yo'ldosh moduli o'chiq.";
      $("satTable").innerHTML = "";
      FieldMap.showOverlay(null);
      renderLegend();
      return;
    }
    $("satSub").textContent = `Sentinel-2 L2A, ${a.date} · bulut ${fmt(a.cloud_cover, 0)}% · yaroqli piksellar ${fmt(a.valid_fraction * 100, 0)}% (${fmt(a.pixels)} ta, 10 m)`;
    const row = (n, s, d) => s ? `<tr><td>${n}</td><td>${s.mean.toFixed(d)}</td><td>${s.p10.toFixed(d)} – ${s.p90.toFixed(d)}</td></tr>` : "";
    const nd = a.ndvi ? a.ndvi.mean : null;
    $("satTable").innerHTML = `<tr><th style="text-align:left">Ko'rsatkich</th><th>O'rtacha</th><th>10–90 persentil</th></tr>`
      + row("NDVI", a.ndvi, 2) + row("Sho'rlanish indeksi SI", a.si, 3) + row("ECe (kalibrovka), dS/m", a.ece, 1)
      + (nd != null ? `<tr><td colspan="3" class="note">${nd >= 0.6 ? "O'simlik qoplami qalin va sog'lom." : nd >= 0.35 ? "O'simlik qoplami o'rtacha — notekis joylarni tekshiring." : "Qoplam siyrak yoki dala hozir bo'sh (yig'im-terimdan keyin bu normal)."}</td></tr>` : "");
    applyLayer();
  }
  function applyLayer() {
    const a = S.analysis[S.selId];
    const key = { ndvi: "ndvi_png", si: "si_png", ece: "ece_png" }[S.layer];
    FieldMap.showOverlay(a && key ? a[key] : null, a ? a.bounds : null);
    renderLegend();
  }
  function renderLegend() {
    const lg = $("legend");
    const L = {
      ndvi: ["Siyrak", "linear-gradient(90deg,rgb(201,166,96),rgb(214,200,92),rgb(40,120,40))", "Qalin, sog'lom"],
      si: ["Past", "linear-gradient(90deg,rgb(70,130,80),rgb(230,190,90),rgb(245,242,235))", "Yuqori sho'r indeksi"],
      ece: ["0 dS/m", "linear-gradient(90deg,rgb(70,130,80),rgb(230,190,90),rgb(178,58,46))", "14+ dS/m"]
    }[S.layer];
    lg.innerHTML = L ? `<span>${L[0]}</span><span class="ramp" style="background:${L[1]}"></span><span>${L[2]}</span>` : "";
  }

  async function runSatellite() {
    const btn = $("satBtn"), msg = $("satMsg");
    btn.disabled = true; msg.textContent = "Sentinel-2 katalogidan so'nggi bulutsiz tasvir qidirilmoqda va dala kesib olinmoqda (20–60 soniya)…";
    try {
      const a = await API.satellite(S.selId);
      S.analysis[S.selId] = a;
      msg.textContent = `Tayyor: ${a.date} sanasidagi tasvir.`;
      if (S.layer === "none") setLayer("ndvi");
      renderSatellite();
      await loadSamples();
      renderCalibration();
    } catch (e) {
      msg.textContent = "Tahlil bajarilmadi: " + e.message;
    } finally { btn.disabled = false; }
  }

  function setLayer(l) {
    S.layer = l;
    document.querySelectorAll("[data-layer]").forEach(x => x.setAttribute("aria-pressed", x.dataset.layer === l ? "true" : "false"));
    applyLayer();
  }

  /* ---------- Kalibrovka ---------- */
  function renderSamples() {
    $("sampleTable").innerHTML = S.samples.length
      ? `<tr><th style="text-align:left">#</th><th>ECe, dS/m</th><th>SI</th><th></th></tr>` + S.samples.map((s, i) =>
        `<tr><td>${i + 1}</td><td>${s.ece}</td><td>${s.si != null ? s.si.toFixed(3) : "<span class='note'>tahlildan keyin</span>"}</td><td><button class="btn small ghost" data-del="${s.id}" type="button">O'chirish</button></td></tr>`).join("")
      : `<tr><td class="note">Bu dalada laboratoriya namunalari yo'q.</td></tr>`;
    $("sampleTable").querySelectorAll("[data-del]").forEach(b => b.addEventListener("click", async () => {
      await API.deleteSample(+b.dataset.del); await loadSamples();
    }));
    renderCalibration();
  }
  function renderCalibration() {
    const a = S.analysis[S.selId], cal = a && a.calibration, out = $("calOut");
    if (cal) out.textContent = `Kalibrovka: ECe = ${cal.a.toFixed(2)} + ${cal.b.toFixed(1)}·SI (n = ${cal.n}, R² = ${cal.r2.toFixed(2)}). ${cal.b <= 0 ? "Diqqat: SI oshganda ECe kamayyapti — namunalar joyini tekshiring." : cal.r2 < 0.5 ? "Bog'liqlik kuchsiz — ko'proq namuna oling." : "Bog'liqlik yetarli."}`;
    else out.textContent = `Namunalar: ${S.samples.length}. Kalibrovka uchun kamida 3 ta namuna kiriting va sun'iy yo'ldosh tahlilini qayta bajaring.`;
  }

  /* ---------- Tavsiya ---------- */
  async function runAdvice() {
    const f = cur(), R = S.R, E = S.eco, N = S.now, a = S.analysis[S.selId];
    const btn = $("aiBtn"), out = $("aiOut");
    btn.disabled = true; out.textContent = "Tavsiya tayyorlanmoqda…"; $("aiNote").textContent = "";
    const summary = {
      dala: f.name, ekin: R.c.name, maydon_ga: +areaOf(f).toFixed(2), tuproq: R.s.name, usul: METHODS[f.method].name,
      ECe: f.ece, ECw: f.ecw, shor_chegarasi: R.c.a, hosil_yoqotish_foiz: +R.yieldPct.toFixed(0),
      shor_yuvish_foiz: +(R.LR * 100).toFixed(0), mavsum_ETc_mm: +R.etcSum.toFixed(0),
      sugorishlar_soni: R.events.length, hozirgi_suv_m3: Math.round(E.cur), tomchilatishda_m3: Math.round(E.drip),
      tejaladigan_m3: f.method === "tomchi" ? 0 : Math.round(E.savedM3),
      shor_zarari_mln_som: +(E.saltLossSom / 1e6).toFixed(1),
      oqlash_muddati: E.payback ? +E.payback.toFixed(1) : null,
      ndvi_ortacha: a && a.ndvi ? +a.ndvi.mean.toFixed(2) : null,
      sun_iy_yoldosh_sanasi: a ? a.date : null,
      prognoz_yogin_mm: N ? +N.rainForecast.toFixed(0) : null,
      keyingi_sugorish: N && N.win.inSeason ? (N.now ? "bugun" : N.next ? dstr(N.next.date) : "16 kun ichida kerak emas") : null,
      mavsum_holati: N && !N.win.inSeason ? `${R.c.name} hozir mavsum tashqarisida, keyingi ekish ${dstr(N.win.nextStart)}.` : null,
      sensor_namlik_foiz: S.sensor ? S.sensor.moisture : null
    };
    try {
      const r = await API.advice(summary);
      out.textContent = r.text;
      $("aiNote").textContent = r.note || (r.source === "ai" ? "Claude AI tomonidan yozildi." : "Qoidalarga asoslangan tavsiya (AI uchun .env faylga ANTHROPIC_API_KEY kiriting).");
    } catch (e) { out.textContent = "Tavsiya olinmadi: " + e.message; }
    finally { btn.disabled = false; }
  }

  /* ---------- CSV ---------- */
  function downloadCSV() {
    const f = cur(), R = S.R, eff = METHODS[f.method].eff, A = areaOf(f);
    const lines = ["Sana;Faza;Sof norma mm;m3/ga;Jami m3"].concat(R.events.map(e => {
      const g = e.net / eff * (1 + R.LR) * 10;
      return [iso(e.date), PHASES[e.ph], e.net.toFixed(0), g.toFixed(0), (g * A).toFixed(0)].join(";");
    }));
    const blob = new Blob(["\ufeff" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `aquafield_${f.name.replace(/[^\w-]+/g, "_")}_jadval.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  /* ---------- Hodisalar ---------- */
  function bind() {
    ["fname", "crop", "soil", "method", "ece", "ecw", "eWater", "eDrip", "eSub", "eGain", "eYield", "ePrice"].forEach(id => {
      const ev = $(id).tagName === "SELECT" ? "change" : "input";
      $(id).addEventListener(ev, async () => {
        if (!cur()) return;
        const cropChanged = readForm();
        scheduleSave();
        await recalc(cropChanged);
      });
    });
    document.querySelectorAll("[data-layer]").forEach(b => b.addEventListener("click", () => setLayer(b.dataset.layer)));

    $("drawBtn").addEventListener("click", () => {
      FieldMap.startDraw();
      $("drawBtn").hidden = true; $("finishBtn").hidden = false; $("cancelBtn").hidden = false;
      $("mapHint").textContent = "Dala burchaklarini ketma-ket bosing; tugatish uchun «Tugatish» yoki ikki marta bosing.";
    });
    const endDrawUI = () => {
      $("drawBtn").hidden = false; $("finishBtn").hidden = true; $("cancelBtn").hidden = true;
      $("mapHint").textContent = "Dalani tanlang yoki «Yangi dala chizish» orqali o'z dalangizni belgilang.";
    };
    $("finishBtn").addEventListener("click", () => { FieldMap.finish(); endDrawUI(); });
    $("cancelBtn").addEventListener("click", () => { FieldMap.cancelDraw(); endDrawUI(); });
    FieldMap.onDrawn = async geom => {
      endDrawUI();
      try {
        const f = await API.createField({ name: `Dala ${S.fields.length + 1}`, crop: "paxta", soil: "ortaqumoq", method: "egat", ece: 2, ecw: 1, geometry: geom });
        S.fields.push(f);
        FieldMap.setFields(S.fields, f.id);
        await select(f.id, false);
      } catch (e) { alert("Dala saqlanmadi: " + e.message); }
    };
    FieldMap.onSelect = id => select(id, false);

    $("delBtn").addEventListener("click", async () => {
      const f = cur();
      if (!f || !confirm(`«${f.name}» va unga tegishli namunalar o'chirilsinmi?`)) return;
      await API.deleteField(f.id);
      S.fields = S.fields.filter(x => x.id !== f.id);
      delete S.analysis[f.id];
      FieldMap.setFields(S.fields, null);
      if (S.fields.length) await select(S.fields[0].id, true);
      else location.reload();
    });

    $("satBtn").addEventListener("click", runSatellite);
    $("eceFromSat").addEventListener("click", async () => {
      const a = S.analysis[S.selId];
      if (!a || !a.ece) return;
      $("ece").value = a.ece.mean.toFixed(1);
      readForm(); scheduleSave(); await recalc(false);
    });

    $("sampleBtn").addEventListener("click", () => {
      const ece = parseFloat($("sampleEce").value);
      if (!(ece >= 0)) { $("sampleEce").focus(); return; }
      $("sampleBtn").textContent = "Xaritada nuqtani bosing…";
      FieldMap.startSample(async ll => {
        $("sampleBtn").textContent = "Xaritada joyini belgilash";
        await API.addSample({ field_id: S.selId, lat: ll.lat, lon: ll.lng, ece });
        await loadSamples();
      });
    });

    $("aiBtn").addEventListener("click", runAdvice);
    $("csvBtn").addEventListener("click", downloadCSV);
  }

  /* ---------- Ishga tushirish ---------- */
  async function start() {
    fillSelect($("crop"), CROPS); fillSelect($("soil"), SOILS); fillSelect($("method"), METHODS);
    FieldMap.init($("lmap"));
    bind();
    try { S.status = await API.status(); } catch (e) { S.status = {}; }
    renderStatus();
    S.fields = await API.fields();
    S.fields.forEach(f => { if (f.analysis) { /* to'liq tahlil keyin yuklanadi */ } });
    FieldMap.setFields(S.fields, S.fields[0] && S.fields[0].id);
    if (S.fields.length) {
      const all = L.featureGroup(Object.values(FieldMap.polys));
      FieldMap.map.fitBounds(all.getBounds(), { padding: [30, 30], maxZoom: 16 });
      await select(S.fields[0].id, false);
    }
    // sensor ma'lumotini har daqiqada yangilash
    setInterval(async () => { if (!S.selId) return; const before = S.sensor && S.sensor.ts; await loadSensor(); if ((S.sensor && S.sensor.ts) !== before) recalc(false); }, 60000);
  }
  start().catch(e => { document.body.insertAdjacentHTML("afterbegin", `<p style="padding:12px;background:#B23A2E;color:#fff">Ilova ishga tushmadi: ${escapeHtml(e.message)}. Serverni main.py orqali ishga tushirganingizni tekshiring.</p>`); });
})();
