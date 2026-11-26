# 💧 AquaField

> **English summary.** Field-level smart irrigation and soil-salinity monitoring. For each field AquaField answers when and how much to irrigate, how much yield salinity costs, and how quickly drip irrigation pays for itself, combining three real data sources: satellite imagery, weather data and a soil sensor.
>
> - **Backend:** Python, FastAPI, SQLite, NumPy, Rasterio (Sentinel-2 NDVI and salinity index), FAO-56 water balance
> - **Data:** Copernicus Sentinel-2 L2A, Open-Meteo (ERA5 archive and forecast)
> - **Hardware:** ESP32 firmware with a capacitive soil-moisture sensor, plus a sensor simulator
> - **AI:** optional farmer advice via the Claude API, with a rule-based fallback
> - **Run locally:** `pip install -r requirements.txt`, then `python main.py`
>
> The detailed documentation below is in Uzbek.

---

**Dala darajasida aqlli sug'orish va tuproq sho'rlanishi monitoringi.**

Har bir dala uchun AquaField quyidagi savollarga javob beradi: qachon va qancha suv berish kerak, sho'rlanish hosilni qancha kamaytiradi, tomchilatib sug'orishga o'tish necha yilda o'zini oqlaydi. Javoblar uchta haqiqiy manbaga tayanadi: sun'iy yo'ldosh, ob-havo va tuproq sensori.

---

## 1. Tez ishga tushirish

**Talab:** Python 3.10 yoki undan yangi versiya va internet.

### VS Code
1. `AquaField` papkasini oching: **File → Open Folder**.
2. `main.py` faylini oching va **Run** (▶) tugmasini bosing yoki `F5` ni bosing.
3. Birinchi ishga tushirishda kutubxonalar avtomatik o'rnatiladi (1–3 daqiqa). Keyin brauzerda **http://127.0.0.1:8000** sahifasi o'zi ochiladi.

### PyCharm
Loyihani oching, `main.py` ustida o'ng tugmani bosing va **Run 'main'** ni tanlang.

### Terminal
```bash
cd AquaField
python main.py
```

Kutubxonalar avtomatik o'rnatilmasa, qo'lda o'rnating:
```bash
pip install -r requirements.txt
```

### AI tavsiyani yoqish (ixtiyoriy)
`.env.example` faylidan nusxa olib, uni `.env` deb nomlang va kalitni kiriting:
```
ANTHROPIC_API_KEY=sk-ant-...
```
Kalit bo'lmasa ham tavsiya bo'limi ishlaydi. Bu holda matn qoidalar asosida tuziladi.

---

## 2. Imkoniyatlar

| Modul | Nima qiladi | Ma'lumot manbasi |
|---|---|---|
| Xarita | Sun'iy yo'ldosh xaritasida dalani chizasiz, maydon avtomatik hisoblanadi | Esri World Imagery |
| Sun'iy yo'ldosh | So'nggi bulutsiz tasvirdan dala bo'yicha NDVI va sho'rlanish indeksi xaritasi | Copernicus Sentinel-2 L2A (Element 84 Earth Search, AWS) |
| Iqlim | O'tgan mavsumning haqiqiy kunlik ET₀ (FAO Penman–Monteith) va yog'in qiymatlari | Open-Meteo arxivi (ERA5) |
| Bugungi qaror | "Bugun sug'oring" yoki "N kundan keyin" — 16 kunlik prognoz va sensor asosida | Open-Meteo prognozi va ESP32 sensori |
| Sug'orish jadvali | Mavsum davomidagi sanalar, mm va m³; CSV eksport | FAO-56 suv balansi |
| Sho'rlanish | Hosil yo'qotish va sho'r yuvish suvi; lab namunalari bilan ECe kalibrovkasi | FAO-29, Sentinel-2 |
| Iqtisod | Suv tejash, hosil oshishi, subsidiya, o'zini oqlash muddati | Xo'jalik kiritgan ma'lumotlar |
| Sensor | ESP32 va sig'imli namlik datchigi; real vaqtda tuproq namligi | `firmware/` |
| Tavsiya | Fermerga o'zbek tilida amaliy tavsiya | Claude API yoki qoidalar |

Internet bo'lmasa, ilova to'xtab qolmaydi. Iqlim hisoblari ko'p yillik o'rtacha qiymatlar va Hargreaves formulasi asosidagi zaxira modelga o'tadi. Bu holat sahifa tepasidagi nishonda ko'rsatiladi.

---

## 3. Hakamlar uchun demo ssenariysi (5 daqiqa)

1. **Muammo.** Tepadagi nishonlar uchta manba ulanganini ko'rsatadi. Demo dalalardan birini tanlang.
2. **Yangi dala.** «Yangi dala chizish» tugmasini bosing, haqiqiy dala burchaklarini bosing va «Tugatish» ni bosing. Maydon avtomatik chiqadi.
3. **Sun'iy yo'ldosh.** «Sun'iy yo'ldosh tahlili» tugmasini bosing. 20–60 soniyada dala ustida NDVI qatlami paydo bo'ladi, keyin «Sho'r indeksi» qatlamiga o'ting.
4. **Bugungi qaror.** Ob-havo prognozi va sensor asosida aniq sana va mm ko'rsatiladi.
5. **Sho'rlanish.** ECe qiymatini 11 ga oshiring. Hosil yo'qotish qizil rangga o'tadi va zarar so'mda ko'rsatiladi.
6. **Tejash.** Usulni «Tomchilatib» qilib, ming m³ hisobidagi tejash va o'zini oqlash muddatini ko'rsating.
7. **Sensor.** Ikkinchi terminalda `python tools/sensor_simulator.py --field 1` ni ishga tushiring. Bir daqiqada namlik qiymati sahifada paydo bo'ladi.
8. **Tavsiya.** «Tavsiya yozish» tugmasini bosing.

---

## 4. Ilmiy asos

**Ekin suv ehtiyoji (FAO-56).** Ekin bug'lanishi `ETc = Kc × ET₀` formulasi bilan hisoblanadi. Bunda ET₀ Open-Meteo'dan olinadigan Penman–Monteith qiymati, Kc esa ekin fazasiga qarab chiziqli o'zgaradi.

**Tuproq suv balansi.** Har kuni quyidagi hisob yuritiladi:
- `TAW = 1000 · (θFC − θWP) · Zr` — ildiz qatlamidagi foydali suv
- `RAW = p · TAW` — ekin stress olmasdan sarflashi mumkin bo'lgan suv
- `Dr(t) = Dr(t−1) + ETc − Peff` — sarflangan suv. U `RAW` ga yetganda sug'orish belgilanadi.

Samarali yog'in quyidagicha olinadi: 3 mm dan kam yog'in hisobga olinmaydi, qolgan yog'inning 80% tuproqqa singadi deb hisoblanadi.

**Sho'rlanish (FAO-29, Ayers–Westcot).**
- Hosil yo'qotish: `Y = b · (ECe − a)`, bunda `a` va `b` har bir ekin uchun jadvaldan olinadi.
- Sho'r yuvish ulushi: `LR = ECw / (5 · a − ECw)`.

**Sun'iy yo'ldosh indekslari (Sentinel-2, 10 m).**
- `NDVI = (B08 − B04) / (B08 + B04)`
- `SI = √(B02 · B04)` (Khan va boshq., 2005)

Bulut, soya va sirrus piksellari SCL qatlami orqali chiqarib tashlanadi.

**ECe kalibrovkasi.** Sho'rlanish indeksi (SI) va laboratoriyada o'lchangan ECe o'rtasidagi bog'liqlik chiziqli regressiya bilan topiladi: `ECe = a + b · SI`. Kamida 3 ta namuna kerak. R² ko'rsatkichi va bog'liqlik yo'nalishi ham tekshiriladi.

---

## 5. ESP32 sensorini ulash

| Komponent | ESP32 pini |
|---|---|
| Sig'imli namlik sensori v1.2 (AOUT) | GPIO34 |
| DS18B20 (DATA, 4.7 kOm pull-up bilan) | GPIO4 |
| VCC / GND | 3V3 / GND |

1. Arduino IDE'da `firmware/aquafield_sensor/aquafield_sensor.ino` faylini oching.
2. Wi-Fi nomi va parolini, `SERVER_URL` (kompyuteringiz IP manzili), `FIELD_ID` va `SENSOR_TOKEN` ni kiriting.
3. Kalibrovka qiling: sensorni havoda va suvda o'qib, `RAW_DRY` va `RAW_WET` qiymatlarini yozing.
4. Proshivkani yuklang. Qurilma har 15 daqiqada o'lchov yuboradi va oraliqda uyquga ketib, batareyani tejaydi.

---

## 6. Loyiha tuzilishi

```
AquaField/
├── main.py                 # ishga tushirish (Run)
├── requirements.txt
├── .env.example
├── app/
│   ├── server.py           # FastAPI: API va sahifa
│   ├── db.py               # SQLite (data/aquafield.db)
│   ├── weather.py          # Open-Meteo
│   ├── satellite.py        # Sentinel-2: NDVI, SI, kalibrovka
│   └── advice.py           # Claude API va qoidaviy tavsiya
├── static/
│   ├── index.html
│   ├── css/style.css
│   └── js/
│       ├── data.js         # ekinlar, tuproqlar, hududlar
│       ├── model.js        # FAO-56 / FAO-29 hisoblash yadrosi
│       ├── api.js, charts.js, map.js, app.js
├── firmware/aquafield_sensor/aquafield_sensor.ino
└── tools/sensor_simulator.py
```

**API ro'yxati:**
- `GET /api/status`
- `GET|POST /api/fields`, `PUT|DELETE /api/fields/{id}`
- `GET /api/weather/season`, `GET /api/weather/forecast`
- `POST|GET /api/satellite/{id}`
- `GET|POST /api/samples`, `DELETE /api/samples/{id}`
- `POST /api/sensor` (`X-Token` sarlavhasi bilan), `GET /api/sensor/{id}`
- `POST /api/advice`

To'liq interaktiv hujjat server ishlab turganda **http://127.0.0.1:8000/docs** manzilida.

---

## 7. Hisobga olish kerak bo'lgan narsalar

- **Sun'iy yo'ldosh sho'rlanishning faqat nisbiy xaritasini beradi.** Mutlaq ECe qiymati uchun laboratoriya namunalari bilan kalibrovka shart. Bu ilmiy amaliyotda ham standart yondashuv.
- **Iqtisodiy qiymatlar xo'jalikdan olinishi kerak.** Hosildorlik, narx, tomchilatishda hosil oshishi va subsidiya maydonlariga xo'jalikning haqiqiy ko'rsatkichlarini kiriting. Boshlang'ich qiymatlar faqat taxminiy.
- **Xarita qatlami biroz siljishi mumkin.** NDVI qatlami UTM proyeksiyasidan veb-xaritaga oddiy usulda qo'yiladi, shuning uchun bir necha metr farq bo'lishi mumkin. Hisob-kitoblarga bu ta'sir qilmaydi, ular asl piksellarda bajariladi.
