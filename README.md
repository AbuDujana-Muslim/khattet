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
- **بلاط الخرائط:** الافتراضي خادم OpenStreetMap العام، وسياسته تسمح بتحميل محدود فقط (التطبيق يحدّ كل منطقة بـ 2000 مربع). للاستخدام الواسع اضبط `TILE_URL` على مزوّد خاص بك (MapTiler, Stadia, أو خادم ذاتي) واضبط `TILE_ATTRIBUTION`.
- البحث عن الأماكن (Nominatim) والمسارات (OSRM) تمر عبر الخادم مع تحديد معدل وذاكرة مؤقتة؛ اضبط `CONTACT_EMAIL`، ويمكن تغيير الخوادم عبر `NOMINATIM_URL` و`OSRM_FOOT_URL` و`OSRM_DRIVING_URL`.
- دون إنترنت: الرحلات والمشتريات والمناطق المحمّلة والترتيب الذكي تعمل؛ المسارات الطرقية المحسوبة سابقاً تبقى، أما حساب مسار جديد أو البحث أو المساعد (عدا الترتيب) فيحتاج اتصالاً، والملاحة تتحول لتوجيه بخط مستقيم.
- تصدير PDF يُبنى داخل المتصفح (النص صورة وليس نصاً قابلاً للتحديد).
- عند إصدار نسخة جديدة غيّر `VERSION` في `static/sw.js`.
