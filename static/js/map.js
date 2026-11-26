/* AquaField — sun'iy yo'ldosh xaritasi (Leaflet): dalalar, chizish, qatlamlar, namunalar */
"use strict";
const FieldMap = {
  map: null, polys: {}, overlay: null, sampleLayer: null,
  drawing: null, sampleMode: null, onSelect: null, onDrawn: null, onSample: null,

  init(el) {
    const map = L.map(el, { zoomControl: true }).setView([40.47, 68.645], 15);
    const sat = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 19, attribution: "Tasvir: Esri, Maxar, Earthstar Geographics"
    }).addTo(map);
    const labels = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19 });
    const osm = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" });
    L.control.layers({ "Sun'iy yo'ldosh": sat, "Xarita (OSM)": osm }, { "Nomlar": labels }).addTo(map);
    this.sampleLayer = L.layerGroup().addTo(map);
    map.on("click", e => this._click(e));
    map.on("dblclick", e => { if (this.drawing) { L.DomEvent.stop(e); this.finish(); } });
    this.map = map;
  },

  setFields(fields, selId) {
    Object.values(this.polys).forEach(p => p.remove());
    this.polys = {};
    fields.forEach(f => {
      const latlngs = f.geometry.coordinates[0].slice(0, -1).map(([lon, lat]) => [lat, lon]);
      const p = L.polygon(latlngs, this._style(f.id === selId)).addTo(this.map);
      p.bindTooltip(f.name, { sticky: true });
      p.on("click", e => { if (this.drawing || this.sampleMode) return; L.DomEvent.stop(e); this.onSelect && this.onSelect(f.id); });
      this.polys[f.id] = p;
    });
  },
  _style(sel) { return { color: sel ? "#ffffff" : "#D4E9EC", weight: sel ? 3 : 2, fillOpacity: sel ? 0.08 : 0.15, fillColor: "#1F7A8C" }; },
  highlight(id) { Object.entries(this.polys).forEach(([k, p]) => p.setStyle(this._style(+k === id))); },
  focus(id) { const p = this.polys[id]; if (p) this.map.fitBounds(p.getBounds(), { padding: [30, 30], maxZoom: 17 }); },

  showOverlay(url, bounds) {
    if (this.overlay) { this.overlay.remove(); this.overlay = null; }
    if (url && bounds) this.overlay = L.imageOverlay(url, bounds, { opacity: 0.9, interactive: false }).addTo(this.map);
  },

  setSamples(samples, onDelete) {
    this.sampleLayer.clearLayers();
    samples.forEach(s => {
      const m = L.circleMarker([s.lat, s.lon], { radius: 7, color: "#fff", weight: 2, fillColor: "#C98A1B", fillOpacity: 1 });
      m.bindTooltip(`ECe ${s.ece} dS/m` + (s.si != null ? ` · SI ${s.si.toFixed(3)}` : ""));
      m.addTo(this.sampleLayer);
    });
  },

  /* ---- Dala chizish ---- */
  startDraw() {
    this.cancelDraw();
    this.drawing = { pts: [], line: L.polyline([], { color: "#fff", weight: 2, dashArray: "6 4" }).addTo(this.map), marks: [] };
    this.map.doubleClickZoom.disable();
    this.map.getContainer().classList.add("drawing");
  },
  finish() {
    const d = this.drawing;
    if (!d) return;
    const pts = d.pts;
    this.cancelDraw();
    if (pts.length < 3) return;
    const ring = pts.map(p => [+p.lng.toFixed(6), +p.lat.toFixed(6)]);
    ring.push(ring[0]);
    this.onDrawn && this.onDrawn({ type: "Polygon", coordinates: [ring] });
  },
  cancelDraw() {
    if (!this.drawing) return;
    this.drawing.line.remove();
    this.drawing.marks.forEach(m => m.remove());
    this.drawing = null;
    this.map.doubleClickZoom.enable();
    this.map.getContainer().classList.remove("drawing");
  },

  startSample(cb) { this.sampleMode = cb; this.map.getContainer().classList.add("drawing"); },
  stopSample() { this.sampleMode = null; this.map.getContainer().classList.remove("drawing"); },

  _click(e) {
    if (this.drawing) {
      this.drawing.pts.push(e.latlng);
      this.drawing.line.setLatLngs([...this.drawing.pts, this.drawing.pts[0]]);
      this.drawing.marks.push(L.circleMarker(e.latlng, { radius: 4, color: "#fff", fillOpacity: 1 }).addTo(this.map));
      return;
    }
    if (this.sampleMode) { const cb = this.sampleMode; this.stopSample(); cb(e.latlng); }
  }
};
