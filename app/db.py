"""SQLite ma'lumotlar bazasi: dalalar, laboratoriya namunalari, sensor ko'rsatkichlari, kesh."""
import json
import sqlite3
import threading
import time
from pathlib import Path

DB_PATH = Path(__file__).resolve().parent.parent / "data" / "aquafield.db"
_lock = threading.Lock()


def _conn() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    c = sqlite3.connect(DB_PATH, check_same_thread=False)
    c.row_factory = sqlite3.Row
    return c


def init() -> None:
    with _lock, _conn() as c:
        c.executescript(
            """
            CREATE TABLE IF NOT EXISTS fields(
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                data TEXT NOT NULL,
                created REAL NOT NULL
            );
            CREATE TABLE IF NOT EXISTS samples(
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                field_id INTEGER NOT NULL,
                lat REAL NOT NULL, lon REAL NOT NULL,
                ece REAL NOT NULL,
                si REAL,
                created REAL NOT NULL
            );
            CREATE TABLE IF NOT EXISTS sensor(
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                device_id TEXT NOT NULL,
                field_id INTEGER NOT NULL,
                moisture REAL NOT NULL,
                temp REAL,
                ts REAL NOT NULL
            );
            CREATE TABLE IF NOT EXISTS analyses(
                field_id INTEGER PRIMARY KEY,
                data TEXT NOT NULL,
                ts REAL NOT NULL
            );
            CREATE TABLE IF NOT EXISTS cache(
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                ts REAL NOT NULL
            );
            """
        )
    _seed()


# ---------- Dalalar ----------
def _rect(lat, lon, dlat, dlon):
    return {
        "type": "Polygon",
        "coordinates": [[
            [lon, lat], [lon + dlon, lat], [lon + dlon, lat + dlat],
            [lon, lat + dlat], [lon, lat],
        ]],
    }


def _seed() -> None:
    with _lock, _conn() as c:
        if c.execute("SELECT COUNT(*) FROM fields").fetchone()[0]:
            return
        demo = [
            {"name": "Demo 1-dala", "crop": "paxta", "soil": "ortaqumoq", "method": "egat",
             "ece": 3.2, "ecw": 1.1, "geometry": _rect(40.4720, 68.6400, 0.0030, 0.0042)},
            {"name": "Demo 2-dala", "crop": "bugdoy", "soil": "soz", "method": "egat",
             "ece": 8.4, "ecw": 1.6, "geometry": _rect(40.4720, 68.6450, 0.0030, 0.0040)},
            {"name": "Demo 3-dala", "crop": "paxta", "soil": "soz", "method": "egat",
             "ece": 11.5, "ecw": 2.1, "geometry": _rect(40.4682, 68.6400, 0.0032, 0.0090)},
        ]
        for d in demo:
            d["demo"] = True
            c.execute("INSERT INTO fields(data, created) VALUES(?, ?)", (json.dumps(d), time.time()))


def list_fields():
    with _lock, _conn() as c:
        rows = c.execute("SELECT id, data FROM fields ORDER BY id").fetchall()
    return [{"id": r["id"], **json.loads(r["data"])} for r in rows]


def get_field(fid: int):
    with _lock, _conn() as c:
        r = c.execute("SELECT id, data FROM fields WHERE id=?", (fid,)).fetchone()
    return {"id": r["id"], **json.loads(r["data"])} if r else None


def create_field(data: dict) -> dict:
    data.pop("id", None)
    with _lock, _conn() as c:
        cur = c.execute("INSERT INTO fields(data, created) VALUES(?, ?)", (json.dumps(data), time.time()))
        fid = cur.lastrowid
    return {"id": fid, **data}


def update_field(fid: int, data: dict):
    cur = get_field(fid)
    if not cur:
        return None
    cur.pop("id", None)
    data.pop("id", None)
    cur.update(data)
    with _lock, _conn() as c:
        c.execute("UPDATE fields SET data=? WHERE id=?", (json.dumps(cur), fid))
    return {"id": fid, **cur}


def delete_field(fid: int) -> None:
    with _lock, _conn() as c:
        c.execute("DELETE FROM fields WHERE id=?", (fid,))
        c.execute("DELETE FROM samples WHERE field_id=?", (fid,))
        c.execute("DELETE FROM sensor WHERE field_id=?", (fid,))
        c.execute("DELETE FROM analyses WHERE field_id=?", (fid,))


# ---------- Laboratoriya namunalari (kalibrovka) ----------
def list_samples(field_id=None):
    q, args = "SELECT * FROM samples", ()
    if field_id is not None:
        q, args = q + " WHERE field_id=?", (field_id,)
    with _lock, _conn() as c:
        return [dict(r) for r in c.execute(q + " ORDER BY id", args).fetchall()]


def add_sample(field_id, lat, lon, ece) -> dict:
    with _lock, _conn() as c:
        cur = c.execute(
            "INSERT INTO samples(field_id, lat, lon, ece, created) VALUES(?,?,?,?,?)",
            (field_id, lat, lon, ece, time.time()),
        )
        sid = cur.lastrowid
    return {"id": sid, "field_id": field_id, "lat": lat, "lon": lon, "ece": ece, "si": None}


def set_sample_si(sid, si) -> None:
    with _lock, _conn() as c:
        c.execute("UPDATE samples SET si=? WHERE id=?", (si, sid))


def delete_sample(sid) -> None:
    with _lock, _conn() as c:
        c.execute("DELETE FROM samples WHERE id=?", (sid,))


# ---------- Sensorlar ----------
def add_reading(device_id, field_id, moisture, temp) -> None:
    with _lock, _conn() as c:
        c.execute(
            "INSERT INTO sensor(device_id, field_id, moisture, temp, ts) VALUES(?,?,?,?,?)",
            (device_id, field_id, moisture, temp, time.time()),
        )


def readings(field_id, limit=200):
    with _lock, _conn() as c:
        rows = c.execute(
            "SELECT * FROM sensor WHERE field_id=? ORDER BY ts DESC LIMIT ?", (field_id, limit)
        ).fetchall()
    return [dict(r) for r in rows]


# ---------- Sun'iy yo'ldosh tahlillari ----------
def save_analysis(field_id, data) -> None:
    with _lock, _conn() as c:
        c.execute(
            "INSERT OR REPLACE INTO analyses(field_id, data, ts) VALUES(?,?,?)",
            (field_id, json.dumps(data), time.time()),
        )


def get_analysis(field_id):
    with _lock, _conn() as c:
        r = c.execute("SELECT data FROM analyses WHERE field_id=?", (field_id,)).fetchone()
    return json.loads(r["data"]) if r else None


# ---------- Kesh ----------
def cache_get(key, max_age):
    with _lock, _conn() as c:
        r = c.execute("SELECT value, ts FROM cache WHERE key=?", (key,)).fetchone()
    if r and time.time() - r["ts"] < max_age:
        return json.loads(r["value"])
    return None


def cache_set(key, value) -> None:
    with _lock, _conn() as c:
        c.execute(
            "INSERT OR REPLACE INTO cache(key, value, ts) VALUES(?,?,?)",
            (key, json.dumps(value), time.time()),
        )
