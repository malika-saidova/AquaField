"""Open-Meteo orqali haqiqiy ob-havo ma'lumotlari (API kalit talab qilinmaydi).

- Arxiv (ERA5 reanalizi): o'tgan mavsumning kunlik ET0 (FAO Penman-Monteith) va yog'in qiymatlari
- Prognoz: o'tgan 7 kun va keyingi 16 kun
"""
import datetime as dt

import httpx

from . import db

ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"
FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
DAILY = "et0_fao_evapotranspiration,precipitation_sum,temperature_2m_max,temperature_2m_min"
ARCHIVE_DELAY_DAYS = 7  # arxiv ma'lumotlari bir necha kun kechikib keladi


def _parse(js: dict) -> list:
    d = js.get("daily") or {}
    times = d.get("time") or []
    et0 = d.get("et0_fao_evapotranspiration") or []
    rain = d.get("precipitation_sum") or []
    tmax = d.get("temperature_2m_max") or []
    tmin = d.get("temperature_2m_min") or []
    out = []
    for i, t in enumerate(times):
        out.append({
            "date": t,
            "et0": float(et0[i]) if i < len(et0) and et0[i] is not None else None,
            "rain": float(rain[i]) if i < len(rain) and rain[i] is not None else 0.0,
            "tmax": tmax[i] if i < len(tmax) else None,
            "tmin": tmin[i] if i < len(tmin) else None,
        })
    # bo'sh ET0 qiymatlarini qo'shni kunlar bilan to'ldirish
    last = None
    for row in out:
        if row["et0"] is None:
            row["et0"] = last if last is not None else 0.0
        last = row["et0"]
    return out


def reference_season(plant_month: int, plant_day: int, length: int, today=None):
    """Arxivda to'liq mavjud bo'lgan eng so'nggi mavsumni topadi."""
    today = today or dt.date.today()
    limit = today - dt.timedelta(days=ARCHIVE_DELAY_DAYS)
    year = today.year
    while True:
        try:
            start = dt.date(year, plant_month, plant_day)
        except ValueError:
            start = dt.date(year, plant_month, 28)
        end = start + dt.timedelta(days=length - 1)
        if end <= limit:
            return start, end
        year -= 1


def season(lat: float, lon: float, plant_month: int, plant_day: int, length: int) -> dict:
    start, end = reference_season(plant_month, plant_day, length)
    key = f"season:{lat:.2f}:{lon:.2f}:{start}:{end}"
    cached = db.cache_get(key, max_age=30 * 86400)
    if cached:
        return cached
    params = {
        "latitude": round(lat, 4), "longitude": round(lon, 4),
        "start_date": start.isoformat(), "end_date": end.isoformat(),
        "daily": DAILY, "timezone": "auto",
    }
    r = httpx.get(ARCHIVE_URL, params=params, timeout=40)
    r.raise_for_status()
    days = _parse(r.json())
    if len(days) < length * 0.9:
        raise RuntimeError("Arxivdan to'liq mavsum ma'lumoti kelmadi")
    res = {"source": "Open-Meteo arxivi (ERA5)", "start": start.isoformat(), "end": end.isoformat(), "days": days}
    db.cache_set(key, res)
    return res


def forecast(lat: float, lon: float) -> dict:
    key = f"forecast:{lat:.2f}:{lon:.2f}"
    cached = db.cache_get(key, max_age=3 * 3600)
    if cached:
        return cached
    params = {
        "latitude": round(lat, 4), "longitude": round(lon, 4),
        "daily": DAILY, "timezone": "auto", "past_days": 7, "forecast_days": 16,
    }
    r = httpx.get(FORECAST_URL, params=params, timeout=30)
    r.raise_for_status()
    res = {"source": "Open-Meteo prognozi", "today": dt.date.today().isoformat(), "days": _parse(r.json())}
    db.cache_set(key, res)
    return res
