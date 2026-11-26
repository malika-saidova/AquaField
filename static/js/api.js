/* AquaField — backend API bilan ishlash */
"use strict";
const API = {
  async req(method, url, body) {
    const opt = { method, headers: {} };
    if (body !== undefined) { opt.headers["Content-Type"] = "application/json"; opt.body = JSON.stringify(body); }
    const r = await fetch(url, opt);
    let data = null;
    try { data = await r.json(); } catch (e) { /* bo'sh javob */ }
    if (!r.ok) throw new Error((data && data.detail) || `Server xatosi (${r.status})`);
    return data;
  },
  status: () => API.req("GET", "/api/status"),
  fields: () => API.req("GET", "/api/fields"),
  createField: f => API.req("POST", "/api/fields", f),
  updateField: (id, f) => API.req("PUT", `/api/fields/${id}`, f),
  deleteField: id => API.req("DELETE", `/api/fields/${id}`),
  season: (lat, lon, c) => API.req("GET", `/api/weather/season?lat=${lat}&lon=${lon}&month=${c.plant[0]}&day=${c.plant[1]}&length=${cropLength(c)}`),
  forecast: (lat, lon) => API.req("GET", `/api/weather/forecast?lat=${lat}&lon=${lon}`),
  satellite: id => API.req("POST", `/api/satellite/${id}`),
  lastSatellite: id => API.req("GET", `/api/satellite/${id}`),
  samples: id => API.req("GET", `/api/samples?field_id=${id}`),
  addSample: s => API.req("POST", "/api/samples", s),
  deleteSample: id => API.req("DELETE", `/api/samples/${id}`),
  sensor: id => API.req("GET", `/api/sensor/${id}?limit=50`),
  advice: s => API.req("POST", "/api/advice", s)
};
