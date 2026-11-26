"""AquaField — ishga tushirish.

IDE'da shu faylni ochib Run tugmasini bosing (yoki terminalda: python main.py).
Birinchi ishga tushirishda kerakli kutubxonalar avtomatik o'rnatiladi,
so'ng brauzerda http://127.0.0.1:8000 sahifasi ochiladi.
"""
import importlib.util
import os
import subprocess
import sys
import threading
import time
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
REQUIRED = ["fastapi", "uvicorn", "httpx", "numpy", "PIL", "dotenv"]
OPTIONAL = ["rasterio"]  # sun'iy yo'ldosh tahlili uchun


def missing(mods):
    return [m for m in mods if importlib.util.find_spec(m) is None]


def ensure_dependencies():
    need = missing(REQUIRED) + missing(OPTIONAL)
    if not need:
        return
    print(f"[AquaField] Kutubxonalar o'rnatilmoqda: {', '.join(need)} ...")
    cmd = [sys.executable, "-m", "pip", "install", "-r", str(ROOT / "requirements.txt")]
    if subprocess.call(cmd) != 0:
        still = missing(REQUIRED)
        if still:
            print("[AquaField] Asosiy kutubxonalarni o'rnatib bo'lmadi:", ", ".join(still))
            print("Qo'lda o'rnating: pip install -r requirements.txt")
            sys.exit(1)
        print("[AquaField] rasterio o'rnatilmadi — sun'iy yo'ldosh tahlili o'chiq, qolgan qismlar ishlaydi.")


def main():
    os.chdir(ROOT)
    ensure_dependencies()
    from dotenv import load_dotenv
    load_dotenv(ROOT / ".env")
    import uvicorn

    port = int(os.getenv("PORT", "8000"))
    url = f"http://127.0.0.1:{port}"

    def open_browser():
        time.sleep(1.5)
        webbrowser.open(url)

    threading.Thread(target=open_browser, daemon=True).start()
    print(f"[AquaField] Sahifa: {url}   (to'xtatish: Ctrl+C)")
    uvicorn.run("app.server:app", host="0.0.0.0", port=port, log_level="info")


if __name__ == "__main__":
    main()
