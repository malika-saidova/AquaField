"""AquaField API serveri va statik sahifa."""
import os
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import __version__, advice, db, satellite, weather

STATIC = Path(__file__).resolve().parent.parent / "static"

app = FastAPI(title="AquaField API", version=__version__)
db.init()


# ---------- Modellar ----------
class FieldIn(BaseModel):
    name: str = "Yangi dala"
    crop: str = "paxta"
    soil: str = "ortaqumoq"
    method: str = "egat"
    ece: float = 2.0
    ecw: float = 1.0
    geometry: dict
    econ: Optional[dict] = None


class FieldPatch(BaseModel):
    name: Optional[str] = None
    crop: Optional[str] = None
    soil: Optional[str] = None
    method: Optional[str] = None
    ece: Optional[float] = None
    ecw: Optional[float] = None
    geometry: Optional[dict] = None
    econ: Optional[dict] = None


class SampleIn(BaseModel):
    field_id: int
    lat: float
    lon: float
    ece: float = Field(ge=0, le=60)


class Reading(BaseModel):
    device_id: str
    field_id: int
    moisture: float = Field(ge=0, le=100, description="Hajmiy namlik, %")
    temp: Optional[float] = None


# ---------- Holat ----------
@app.get("/api/status")
def status():
    return {
        "version": __version__,
        "ai": advice.ai_enabled(),
        "satellite": satellite.AVAILABLE,
        "satellite_error": satellite.IMPORT_ERROR,
    }


# ---------- Dalalar ----------
@app.get("/api/fields")
def fields():
    out = []
    for f in db.list_fields():
        a = db.get_analysis(f["id"])
        if a:
            f["analysis"] = {k: a[k] for k in ("date", "ndvi", "si", "ece", "calibration") if k in a}
        out.append(f)
    return out


@app.post("/api/fields")
def create(f: FieldIn):
    return db.create_field(f.model_dump())


@app.put("/api/fields/{fid}")
def update(fid: int, f: FieldPatch):
    res = db.update_field(fid, {k: v for k, v in f.model_dump().items() if v is not None})
    if not res:
        raise HTTPException(404, "Dala topilmadi")
    return res


@app.delete("/api/fields/{fid}")
def delete(fid: int):
    db.delete_field(fid)
    return {"ok": True}


# ---------- Ob-havo ----------
@app.get("/api/weather/season")
def weather_season(lat: float, lon: float, month: int, day: int, length: int):
    try:
        return weather.season(lat, lon, month, day, length)
    except Exception as e:
        raise HTTPException(502, f"Iqlim ma'lumotini olib bo'lmadi: {e}")


@app.get("/api/weather/forecast")
def weather_forecast(lat: float, lon: float):
    try:
        return weather.forecast(lat, lon)
    except Exception as e:
        raise HTTPException(502, f"Prognozni olib bo'lmadi: {e}")


# ---------- Sun'iy yo'ldosh ----------
@app.post("/api/satellite/{fid}")
def satellite_analyze(fid: int):
    f = db.get_field(fid)
    if not f:
        raise HTTPException(404, "Dala topilmadi")
    samples = db.list_samples(fid)
    others = [(s["si"], s["ece"]) for s in db.list_samples() if s["field_id"] != fid and s["si"] is not None]
    try:
        res = satellite.analyze(f["geometry"], samples, others)
    except satellite.SatelliteError as e:
        raise HTTPException(422, str(e))
    except Exception as e:
        raise HTTPException(502, f"Sun'iy yo'ldosh ma'lumotini olib bo'lmadi: {e}")
    for sid, si in res["sample_si"].items():
        db.set_sample_si(sid, si)
    db.save_analysis(fid, res)
    return res


@app.get("/api/satellite/{fid}")
def satellite_last(fid: int):
    a = db.get_analysis(fid)
    if not a:
        raise HTTPException(404, "Tahlil hali bajarilmagan")
    return a


# ---------- Laboratoriya namunalari ----------
@app.get("/api/samples")
def samples(field_id: Optional[int] = None):
    return db.list_samples(field_id)


@app.post("/api/samples")
def sample_add(s: SampleIn):
    return db.add_sample(s.field_id, s.lat, s.lon, s.ece)


@app.delete("/api/samples/{sid}")
def sample_del(sid: int):
    db.delete_sample(sid)
    return {"ok": True}


# ---------- Sensorlar (ESP32) ----------
@app.post("/api/sensor")
def sensor_post(r: Reading, x_token: Optional[str] = Header(default=None)):
    if x_token != os.getenv("SENSOR_TOKEN", "aquafield-demo-token"):
        raise HTTPException(401, "Noto'g'ri sensor tokeni")
    if not db.get_field(r.field_id):
        raise HTTPException(404, "Dala topilmadi")
    db.add_reading(r.device_id, r.field_id, r.moisture, r.temp)
    return {"ok": True}


@app.get("/api/sensor/{fid}")
def sensor_get(fid: int, limit: int = 200):
    return db.readings(fid, min(limit, 2000))


# ---------- Tavsiya ----------
@app.post("/api/advice")
def make_advice(summary: dict):
    if advice.ai_enabled():
        try:
            return {"source": "ai", "text": advice.ai_advice(summary)}
        except Exception as e:
            return {"source": "rules", "text": advice.rule_advice(summary),
                    "note": f"AI javob bermadi ({e}); qoidaviy tavsiya ko'rsatildi."}
    return {"source": "rules", "text": advice.rule_advice(summary)}


# ---------- Statik sahifa ----------
@app.get("/")
def index():
    return FileResponse(STATIC / "index.html")


app.mount("/", StaticFiles(directory=STATIC), name="static")
