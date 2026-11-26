"""Sentinel-2 L2A sun'iy yo'ldosh tahlili.

Manba: Element 84 Earth Search (AWS Open Data) STAC katalogi — bepul, kalit talab qilinmaydi.
Hisoblanadi:
  NDVI = (NIR - Red) / (NIR + Red)                          — o'simlik holati
  SI   = sqrt(Blue * Red)  (Khan va boshq., 2005)           — sho'rlanish indeksi
Bulut, soya va sirrus pikselllari SCL (Scene Classification) qatlami bilan chiqarib tashlanadi.
Mutlaq ECe qiymati faqat laboratoriya namunalari bilan kalibrovka qilingandan keyin hisoblanadi.
"""
import base64
import datetime as dt
import io
import math

import httpx
import numpy as np

STAC_URL = "https://earth-search.aws.element84.com/v1/search"
COLLECTION = "sentinel-2-l2a"
VALID_SCL = (4, 5)  # 4 — o'simlik, 5 — o'simliksiz yer
BAND_KEYS = {
    "red": ("red", "B04"), "green": ("green", "B03"), "blue": ("blue", "B02"),
    "nir": ("nir", "B08"), "scl": ("scl", "SCL"),
}

try:
    import rasterio
    from rasterio.enums import Resampling
    from rasterio.features import geometry_mask
    from rasterio.warp import transform, transform_bounds, transform_geom
    from rasterio.windows import bounds as win_bounds
    from rasterio.windows import from_bounds
    AVAILABLE = True
    IMPORT_ERROR = ""
except Exception as e:  # rasterio o'rnatilmagan bo'lsa ilova baribir ishlaydi
    AVAILABLE = False
    IMPORT_ERROR = str(e)


class SatelliteError(RuntimeError):
    pass


def _bbox(geom):
    xs = [p[0] for p in geom["coordinates"][0]]
    ys = [p[1] for p in geom["coordinates"][0]]
    return min(xs), min(ys), max(xs), max(ys)


def search(geom, days=75, max_cloud=40):
    end = dt.datetime.utcnow()
    start = end - dt.timedelta(days=days)
    body = {
        "collections": [COLLECTION],
        "intersects": geom,
        "datetime": f"{start:%Y-%m-%dT00:00:00Z}/{end:%Y-%m-%dT23:59:59Z}",
        "limit": 30,
        "query": {"eo:cloud_cover": {"lt": max_cloud}},
        "sortby": [{"field": "properties.datetime", "direction": "desc"}],
    }
    with httpx.Client(timeout=60) as c:
        r = c.post(STAC_URL, json=body)
        if r.status_code >= 400:  # kengaytmalar qo'llab-quvvatlanmasa, oddiy so'rov
            body.pop("query"); body.pop("sortby")
            r = c.post(STAC_URL, json=body)
        r.raise_for_status()
        feats = r.json().get("features", [])
    feats = [f for f in feats if (f["properties"].get("eo:cloud_cover") or 0) < max_cloud]
    feats.sort(key=lambda f: f["properties"].get("datetime", ""), reverse=True)
    return feats


def _asset(item, band):
    for k in BAND_KEYS[band]:
        if k in item["assets"]:
            return item["assets"][k]
    raise SatelliteError(f"Tasvirda {band} kanali topilmadi")


def _scale_offset(item, asset):
    rb = (asset.get("raster:bands") or [{}])[0]
    scale = rb.get("scale", 0.0001)
    offset = rb.get("offset")
    if offset is None:
        try:
            baseline = float(item["properties"].get("s2:processing_baseline", "0"))
        except ValueError:
            baseline = 0
        offset = -0.1 if baseline >= 4 else 0.0
    return scale, offset


def _colorize(arr, valid, stops):
    """arr — qiymatlar, stops — [(qiymat, (r,g,b)), ...]. Yaroqsiz piksellar shaffof."""
    h, w = arr.shape
    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    vals = np.array([s[0] for s in stops], dtype="float32")
    cols = np.array([s[1] for s in stops], dtype="float32")
    a = np.clip(np.nan_to_num(arr, nan=vals[0]), vals[0], vals[-1])
    for ch in range(3):
        rgba[..., ch] = np.interp(a, vals, cols[:, ch]).astype(np.uint8)
    rgba[..., 3] = np.where(valid, 215, 0)
    from PIL import Image
    img = Image.fromarray(rgba, "RGBA")
    scale = max(1, int(320 / max(h, w)))
    if scale > 1:
        img = img.resize((w * scale, h * scale), Image.NEAREST)
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()


NDVI_STOPS = [(0.05, (201, 166, 96)), (0.35, (214, 200, 92)), (0.8, (40, 120, 40))]
SI_STOPS = [(0.05, (70, 130, 80)), (0.15, (230, 190, 90)), (0.30, (245, 242, 235))]


def _read_item(item, geom, samples):
    red_a = _asset(item, "red")
    scale, offset = _scale_offset(item, red_a)
    env = rasterio.Env(
        GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", AWS_NO_SIGN_REQUEST="YES",
        CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif,.TIF,.tiff", GDAL_HTTP_MAX_RETRY="3",
        GDAL_HTTP_RETRY_DELAY="1",
    )
    bbox = _bbox(geom)
    with env:
        with rasterio.open(red_a["href"]) as ds:
            crs = ds.crs
            b = transform_bounds("EPSG:4326", crs, *bbox, densify_pts=21)
            pad = 30
            win = from_bounds(b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad, ds.transform)
            win = win.round_offsets().round_lengths()
            if win.width < 2 or win.height < 2:
                raise SatelliteError("Dala juda kichik")
            red = ds.read(1, window=win, boundless=True, fill_value=0).astype("float32")
            tr = ds.window_transform(win)
            wb = win_bounds(win, ds.transform)
        shape = red.shape

        def grid(band, resampling):
            a = _asset(item, band)
            with rasterio.open(a["href"]) as d:
                w = from_bounds(*wb, d.transform)
                return d.read(1, window=w, out_shape=shape, boundless=True,
                              fill_value=0, resampling=resampling).astype("float32")

        nir = grid("nir", Resampling.bilinear)
        blue = grid("blue", Resampling.bilinear)
        scl = grid("scl", Resampling.nearest)

    geom_utm = transform_geom("EPSG:4326", crs, geom)
    inside = geometry_mask([geom_utm], out_shape=shape, transform=tr, invert=True)
    raw_ok = (red > 0) & (nir > 0) & (blue > 0)
    clear = np.isin(scl.astype(int), VALID_SCL)
    valid = inside & raw_ok & clear
    n_in = int(inside.sum())
    n_ok = int(valid.sum())
    if n_in == 0:
        raise SatelliteError("Dala tasvir ichida emas")
    frac = n_ok / n_in

    R = red * scale + offset
    N = nir * scale + offset
    B = blue * scale + offset
    with np.errstate(divide="ignore", invalid="ignore"):
        ndvi = (N - R) / (N + R)
        si = np.sqrt(np.clip(B, 0, None) * np.clip(R, 0, None))
    ndvi[~valid] = np.nan
    si[~valid] = np.nan

    # namuna nuqtalaridagi SI qiymatlari (3x3 piksel o'rtachasi)
    sample_si = {}
    if samples:
        xs, ys = transform("EPSG:4326", crs, [s["lon"] for s in samples], [s["lat"] for s in samples])
        inv = ~tr
        for s, x, y in zip(samples, xs, ys):
            col, row = inv * (x, y)
            r0, c0 = int(math.floor(row)), int(math.floor(col))
            patch = si[max(0, r0 - 1):r0 + 2, max(0, c0 - 1):c0 + 2]
            if patch.size and np.isfinite(patch).any():
                sample_si[s["id"]] = float(np.nanmean(patch))

    outline = transform_bounds(crs, "EPSG:4326", *wb, densify_pts=21)
    return {
        "valid_fraction": frac, "ndvi": ndvi, "si": si, "valid": valid,
        "bounds": [[outline[1], outline[0]], [outline[3], outline[2]]],
        "sample_si": sample_si, "pixels": n_ok,
    }


def _stats(a):
    v = a[np.isfinite(a)]
    if not v.size:
        return None
    return {"mean": float(v.mean()), "p10": float(np.percentile(v, 10)),
            "p50": float(np.percentile(v, 50)), "p90": float(np.percentile(v, 90))}


def calibrate(pairs):
    """Chiziqli regressiya ECe = a + b·SI. pairs — [(si, ece), ...]."""
    if len(pairs) < 3:
        return None
    x = np.array([p[0] for p in pairs], dtype="float64")
    y = np.array([p[1] for p in pairs], dtype="float64")
    if np.ptp(x) < 1e-6:
        return None
    b, a = np.polyfit(x, y, 1)
    pred = a + b * x
    ss_res = float(((y - pred) ** 2).sum())
    ss_tot = float(((y - y.mean()) ** 2).sum()) or 1e-9
    return {"a": float(a), "b": float(b), "r2": 1 - ss_res / ss_tot, "n": len(pairs)}


def analyze(geom, samples, calibration_pairs_extra, min_valid=0.5):
    if not AVAILABLE:
        raise SatelliteError("rasterio kutubxonasi o'rnatilmagan: " + IMPORT_ERROR)
    items = search(geom)
    if not items:
        raise SatelliteError("So'nggi 75 kunda bulutsiz Sentinel-2 tasviri topilmadi")
    last_err = None
    for item in items[:6]:
        try:
            res = _read_item(item, geom, samples)
        except SatelliteError as e:
            last_err = e
            continue
        except Exception as e:  # tarmoq xatolari va h.k.
            last_err = e
            continue
        if res["valid_fraction"] < min_valid:
            last_err = SatelliteError("Dala ustida bulut ko'p")
            continue
        pairs = [(res["sample_si"][s["id"]], s["ece"]) for s in samples if s["id"] in res["sample_si"]]
        cal = calibrate(pairs + list(calibration_pairs_extra))
        out = {
            "scene_id": item["id"],
            "date": item["properties"].get("datetime", "")[:10],
            "cloud_cover": item["properties"].get("eo:cloud_cover"),
            "valid_fraction": round(res["valid_fraction"], 3),
            "pixels": res["pixels"],
            "bounds": res["bounds"],
            "ndvi": _stats(res["ndvi"]),
            "si": _stats(res["si"]),
            "ndvi_png": _colorize(res["ndvi"], res["valid"], NDVI_STOPS),
            "si_png": _colorize(res["si"], res["valid"], SI_STOPS),
            "sample_si": res["sample_si"],
            "calibration": cal,
            "ece_png": None, "ece": None,
        }
        if cal:
            ece = np.clip(cal["a"] + cal["b"] * res["si"], 0, 30)
            ece[~res["valid"]] = np.nan
            out["ece"] = _stats(ece)
            out["ece_png"] = _colorize(ece, res["valid"], [(0, (70, 130, 80)), (6, (230, 190, 90)), (14, (178, 58, 46))])
        return out
    raise SatelliteError(f"Yaroqli tasvir topilmadi ({last_err})")
