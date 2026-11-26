"""Fermerga tavsiya: Claude API (kalit bo'lsa) yoki qoidalarga asoslangan matn."""
import json
import os

import httpx

API_URL = "https://api.anthropic.com/v1/messages"

PROMPT = (
    "Sen O'zbekistondagi tajribali agronom va meliorator-sen. Quyidagi hisob natijalari asosida "
    "fermerga o'zbek tilida (lotin yozuvida) amaliy tavsiya yoz. Oddiy, tushunarli tilda, 7-9 gap, "
    "ro'yxatsiz, ikki paragraf. Raqamlarni faqat ma'lumotdan ol, yangi raqam to'qima. Qamra: "
    "yaqin kunlardagi sug'orish qarori, mavsumiy sug'orish rejimi, sho'rlanish bo'yicha choralar "
    "(yuvish, drenaj, ekin almashlash), sun'iy yo'ldosh ko'rsatkichlari nimani bildirishi, suv tejash "
    "usuli va iqtisodiy foydasi. Formatlash belgilari ishlatma.\n\nMa'lumot: "
)


def ai_enabled() -> bool:
    return bool(os.getenv("ANTHROPIC_API_KEY", "").strip())


def ai_advice(summary: dict) -> str:
    key = os.getenv("ANTHROPIC_API_KEY", "").strip()
    model = os.getenv("ANTHROPIC_MODEL", "claude-sonnet-5-5").strip()
    r = httpx.post(
        API_URL,
        headers={"x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json"},
        json={"model": model, "max_tokens": 1200,
              "messages": [{"role": "user", "content": PROMPT + json.dumps(summary, ensure_ascii=False)}]},
        timeout=90,
    )
    r.raise_for_status()
    parts = [b.get("text", "") for b in r.json().get("content", []) if b.get("type") == "text"]
    return "\n".join(parts).strip()


def _n(x, d=0):
    try:
        return f"{float(x):,.{d}f}".replace(",", " ")
    except (TypeError, ValueError):
        return "—"


def rule_advice(s: dict) -> str:
    """Kalitsiz ishlaydigan, hisob natijalariga tayangan tavsiya."""
    p1, p2 = [], []
    nxt = s.get("keyingi_sugorish")
    if nxt:
        p1.append(f"Tuproq namligi balansiga ko'ra keyingi sug'orish {nxt} atrofida kerak bo'ladi; "
                  f"16 kunlik prognozda {_n(s.get('prognoz_yogin_mm'), 0)} mm yog'in kutilmoqda.")
    elif s.get("mavsum_holati"):
        p1.append(s["mavsum_holati"])
    p1.append(f"Mavsum davomida {s.get('ekin')} uchun ekin suv ehtiyoji taxminan {_n(s.get('mavsum_ETc_mm'))} mm, "
              f"bu {_n(s.get('sugorishlar_soni'))} marta sug'orishga to'g'ri keladi.")
    if s.get("ndvi_ortacha") is not None:
        nd = s["ndvi_ortacha"]
        holat = "yaxshi" if nd >= 0.6 else "o'rtacha" if nd >= 0.35 else "zaif yoki dala bo'sh"
        p1.append(f"Sun'iy yo'ldosh bo'yicha o'rtacha NDVI {nd:.2f} — o'simlik holati {holat}.")
    y = s.get("hosil_yoqotish_foiz", 0) or 0
    if y == 0:
        p2.append("Tuproq sho'rligi ekin chidamlilik chegarasidan past, hosilga sezilarli ta'sir qilmaydi.")
    elif y < 25:
        p2.append(f"Sho'rlanish hosilni taxminan {y}% kamaytiradi: har sug'orishga {s.get('shor_yuvish_foiz')}% "
                  "yuvish suvi qo'shing va kollektor-drenaj tarmog'ining ishlashini tekshiring.")
    else:
        p2.append(f"Sho'rlanish jiddiy: hosil yo'qotish {y}% ga yetadi. Kuz-qishda sho'r yuvish, drenajni "
                  "tozalash va shu dalada sho'rga chidamliroq ekin yoki nav tanlashni ko'rib chiqing.")
    if s.get("tejaladigan_m3"):
        p2.append(f"Tomchilatib sug'orishga o'tish mavsumda {_n(s['tejaladigan_m3'])} m³ suvni tejaydi"
                  + (f", investitsiya taxminan {s['oqlash_muddati']} mavsumda qaytadi." if s.get("oqlash_muddati") else "."))
    return " ".join(p1) + "\n\n" + " ".join(p2)
