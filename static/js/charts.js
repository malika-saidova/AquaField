/* AquaField — SVG grafiklar */
"use strict";
function drawSeasonChart(svg, R) {
  const W = 720, H = 300, m = { l: 44, r: 12, t: 14, b: 34 };
  const n = R.days.length;
  if (n < 2) { svg.innerHTML = ""; return; }
  const maxY = Math.max(...R.days.map(d => Math.max(d.RAW, d.Dr))) * 1.15 || 10;
  const X = i => m.l + (W - m.l - m.r) * i / (n - 1), Y = v => H - m.b - (H - m.t - m.b) * v / maxY;
  let s = "";
  for (let k = 0; k <= 4; k++) {
    const v = maxY * k / 4;
    s += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="11" fill="var(--muted)">${Math.round(v)}</text>`;
  }
  R.days.forEach((d, i) => {
    if (d.date.getDate() === 1) s += `<text x="${X(i)}" y="${H - 12}" font-size="11" fill="var(--muted)" text-anchor="middle">${MONTHS[d.date.getMonth()]}</text><line x1="${X(i)}" x2="${X(i)}" y1="${H - m.b}" y2="${H - m.b + 5}" stroke="var(--muted)"/>`;
  });
  s += `<polyline fill="none" stroke="var(--danger)" stroke-width="1.6" stroke-dasharray="5 4" points="${R.days.map((d, i) => X(i) + "," + Y(d.RAW)).join(" ")}"/>`;
  R.days.forEach((d, i) => { if (d.irr) s += `<rect x="${X(i) - 2}" y="${Y(d.irr)}" width="4" height="${H - m.b - Y(d.irr)}" fill="var(--water)" opacity=".35"/>`; });
  const pts = [];
  R.days.forEach((d, i) => { pts.push(X(i) + "," + Y(d.Dr)); if (d.irr) pts.push(X(i) + "," + Y(0)); });
  s += `<polyline fill="none" stroke="var(--water)" stroke-width="2" points="${pts.join(" ")}"/>`;
  s += `<text x="${m.l}" y="${m.t - 2}" font-size="11" fill="var(--muted)">mm</text>`;
  s += `<g font-size="11" fill="var(--muted)"><line x1="${W - 250}" x2="${W - 226}" y1="${m.t + 6}" y2="${m.t + 6}" stroke="var(--water)" stroke-width="2"/><text x="${W - 220}" y="${m.t + 10}">tuproqdan sarflangan suv</text><line x1="${W - 250}" x2="${W - 226}" y1="${m.t + 22}" y2="${m.t + 22}" stroke="var(--danger)" stroke-dasharray="5 4"/><text x="${W - 220}" y="${m.t + 26}">stress chegarasi</text></g>`;
  svg.innerHTML = s;
}

function drawForecastChart(svg, rows, today) {
  const W = 520, H = 170, m = { l: 30, r: 8, t: 18, b: 26 };
  const n = rows.length;
  if (!n) { svg.innerHTML = ""; return; }
  const maxE = Math.max(6, ...rows.map(r => r.et0)), maxR = Math.max(10, ...rows.map(r => r.rain || 0));
  const bw = (W - m.l - m.r) / n;
  const X = i => m.l + bw * i, YE = v => H - m.b - (H - m.t - m.b) * v / maxE, YR = v => (H - m.t - m.b) * v / maxR;
  let s = "";
  rows.forEach((r, i) => {
    const past = r.dt < today;
    if (r.rain > 0) s += `<rect x="${X(i) + 2}" y="${H - m.b - YR(r.rain)}" width="${bw - 4}" height="${YR(r.rain)}" fill="var(--water)" opacity="${past ? .25 : .55}"/>`;
    if (i % 3 === 0) s += `<text x="${X(i) + bw / 2}" y="${H - 8}" font-size="10" fill="var(--muted)" text-anchor="middle">${dstr(r.dt)}</text>`;
  });
  const ti = rows.findIndex(r => r.dt >= today);
  if (ti >= 0) s += `<line x1="${X(ti)}" x2="${X(ti)}" y1="${m.t}" y2="${H - m.b}" stroke="var(--ink)" stroke-dasharray="3 3"/><text x="${X(ti) + 4}" y="${m.t + 8}" font-size="10" fill="var(--ink)">bugun</text>`;
  s += `<polyline fill="none" stroke="var(--salt)" stroke-width="2" points="${rows.map((r, i) => (X(i) + bw / 2) + "," + YE(r.et0)).join(" ")}"/>`;
  s += `<g font-size="10" fill="var(--muted)"><line x1="${W - 200}" x2="${W - 184}" y1="8" y2="8" stroke="var(--salt)" stroke-width="2"/><text x="${W - 180}" y="11">ET₀, mm/kun</text><rect x="${W - 100}" y="3" width="10" height="10" fill="var(--water)" opacity=".55"/><text x="${W - 86}" y="11">yog'in, mm</text></g>`;
  svg.innerHTML = s;
}
