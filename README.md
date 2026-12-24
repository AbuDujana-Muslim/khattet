# خطط (Khattet) — تطبيق PWA لتخطيط رحلات المدن والخلاء

واجهة PWA (HTML/CSS/JS + Leaflet) وخادم FastAPI واحد. بلا حسابات: البيانات تُحفظ على جهاز المستخدم.

## الهيكل
```
app/main.py        API: /api/config /api/geocode /api/route /api/assistant + تقديم الواجهة
app/assistant.py   المساعد: نموذج LLM خفيف (اختياري) + محرك قواعد مدمج يعمل دائماً
app/geo.py         ترتيب المسار (أقرب جار + 2-opt)
static/            الواجهة: index.html, sw.js, manifest, css/, js/, vendor/ (Leaflet, SortableJS)
render.yaml        إعداد النشر على Render
```

## الخريطة بلا إنترنت (ملف `syria.pmtiles`)
الخريطة تعمل بـ MapLibre GL على ملف PMTiles واحد لسوريا (حوالي 300 MB). يحمّله المستخدم مرة واحدة من زر ⬇ في تبويب الخريطة (أو من الإعدادات)، فيُحفظ في المتصفح وتعمل الخريطة بعدها بلا إنترنت بالكامل (الخطوط والأيقونات والأنماط محفوظة معه).

**1) استخراج الملف (لينكس، مرة واحدة)**
```bash
# حمّل أداة pmtiles من https://github.com/protomaps/go-pmtiles/releases ثم:
pmtiles extract https://build.protomaps.com/YYYYMMDD.pmtiles syria.pmtiles --bbox=35.6,32.2,42.5,37.4 --maxzoom=15
```
(استبدل `YYYYMMDD` بتاريخ حديث من https://maps.protomaps.com/builds/). ضع الملف في `data/syria.pmtiles`.

**2) محلياً:** يقدّمه الخادم من `data/syria.pmtiles` مع دعم `Range`. غيّر المسار بالمتغير `PMTILES_PATH`.

**3) على Render:** الملف أكبر من حد GitHub (100 MB)، لذا ارفعه إلى مكان يعطي رابط تحميل مباشر (GitHub Releases أو Cloudflare R2 العام) واضبط `PMTILES_URL` على الرابط. ينزّله الخادم في الخلفية عند الإقلاع إلى `PMTILES_PATH` (`/tmp/syria.pmtiles` في `render.yaml`)، وفي هذه الدقائق تظهر خريطة OSM بديلة. القرص المجاني مؤقت فيُعاد التنزيل عند كل إقلاع (بعد النوم)؛ لتفادي ذلك أضف Persistent Disk (خطة مدفوعة) واضبط `PMTILES_PATH` على مساره.

**4) تعديل شكل الخريطة:** الأنماط مولّدة مسبقاً في `static/styles/`. لإعادة توليدها: `cd tools && npm install && node build_styles.mjs` ثم `python3 tools/build_asset_index.py` (يحدّث قائمة الملفات التي يخزّنها الـ Service Worker).

## التشغيل محلياً
```bash
python -m venv .venv && source .venv/bin/activate     # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
افتح http://localhost:8000. للتجربة على الهاتف (نفس الشبكة): شغّل `--host 0.0.0.0` وافتح `http://IP-الحاسوب:8000`.
ملاحظة: GPS والتثبيت كتطبيق وخدمة الـ Service Worker تتطلب **HTTPS** (أو localhost)، لذا اختبر هذه على Render.

## النشر على Render
1. ارفع المجلد إلى مستودع GitHub.
2. Render ← **New +** ← **Blueprint** ← اختر المستودع (يقرأ `render.yaml`)، أو **Web Service** يدوياً:
   - Build: `pip install -r requirements.txt`
   - Start: `uvicorn app.main:app --host 0.0.0.0 --port $PORT --proxy-headers --forwarded-allow-ips="*"`
   - Health check: `/api/health`
3. (اختياري) متغيرات البيئة لتفعيل نموذج الذكاء الاصطناعي:
   - `LLM_API_KEY` مفتاح OpenRouter (أو أي خدمة متوافقة مع OpenAI عبر `LLM_BASE_URL`)
   - `LLM_MODEL` مثل `meta-llama/llama-3.2-3b-instruct:free` (غيّره إن لم يعد متاحاً)
   بدون مفتاح يعمل المساعد بمحرك القواعد المدمج (ترتيب المسار، الميزانية، الجدول، النصائح).
4. بعد النشر افتح الرابط على الهاتف ← «إضافة إلى الشاشة الرئيسية» (أو زر «تثبيت التطبيق» في الإعدادات).

الخطة المجانية على Render تنام بعد خمول؛ أول طلب قد يتأخر قليلاً (الرحلات محفوظة على الجهاز فلا تتأثر).

## ملاحظات مهمة
- **بلاط OSM (`TILE_URL`)** لا يُستخدم إلا كبديل مؤقت حين يكون ملف PMTiles غير موجود على الخادم.
- البحث عن الأماكن (Nominatim) والمسارات (OSRM) تمر عبر الخادم مع تحديد معدل وذاكرة مؤقتة؛ اضبط `CONTACT_EMAIL`، ويمكن تغيير الخوادم عبر `NOMINATIM_URL` و`OSRM_FOOT_URL` و`OSRM_DRIVING_URL`.
- دون إنترنت: الرحلات والمشتريات والخريطة المحمّلة والترتيب الذكي تعمل؛ المسارات الطرقية المحسوبة سابقاً تبقى، أما حساب مسار جديد أو البحث أو المساعد (عدا الترتيب) فيحتاج اتصالاً، والملاحة تتحول لتوجيه بخط مستقيم.
- تصدير PDF يُبنى داخل المتصفح (النص صورة وليس نصاً قابلاً للتحديد).
- عند إصدار نسخة جديدة غيّر `VERSION` في `static/sw.js`.
