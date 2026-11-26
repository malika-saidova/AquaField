"""Sensor simulyatori — ESP32 bo'lmasa, demo uchun soxta o'lchovlarni serverga yuboradi.

Ishlatish (server ishlab turgan holda, alohida terminalda):
    python tools/sensor_simulator.py --field 1
"""
import argparse
import math
import random
import time

import httpx

p = argparse.ArgumentParser()
p.add_argument("--server", default="http://127.0.0.1:8000")
p.add_argument("--field", type=int, default=1)
p.add_argument("--token", default="aquafield-demo-token")
p.add_argument("--interval", type=float, default=10, help="soniya")
p.add_argument("--start", type=float, default=27.0, help="boshlang'ich namlik, %")
a = p.parse_args()

theta = a.start
print(f"Simulyator: dala #{a.field} -> {a.server}  (to'xtatish: Ctrl+C)")
while True:
    theta -= random.uniform(0.15, 0.45)          # bug'lanish bilan namlik kamayadi
    if theta < 14:                                # "sug'orildi"
        theta = 29 + random.uniform(-1, 1)
    temp = 18 + 6 * math.sin(time.time() / 3600) + random.uniform(-0.5, 0.5)
    body = {"device_id": "simulator-1", "field_id": a.field, "moisture": round(theta, 1), "temp": round(temp, 1)}
    try:
        r = httpx.post(a.server + "/api/sensor", json=body, headers={"X-Token": a.token}, timeout=10)
        print(r.status_code, body)
    except Exception as e:
        print("Xato:", e)
    time.sleep(a.interval)
