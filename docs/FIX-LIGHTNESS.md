# ورق: الخفّة (FIX-LIGHTNESS)

سجل جلسة «الخفة» (2026-12-17): حجم حزم JS/CSS، التقسيم والتحميل عند الحاجة، الاعتماديات والشيفرة الميتة، وزن
الخطوط والملفات، حجم المثبّت وAPK، حجم ملف Rust التنفيذي، والذاكرة والتطبيق خامل. دفعات من 20 بندًا، كل دفعة
تُقاس وتُختبر وتُصدر. بقية المجالات (التصميم، السرعة، الأداء، التحرير، القراءة، تجربة الاستخدام، الأمان) لها جلساتها.

**طريقة القياس:** `vite build` ثم سكربت يجمع حجم `dist/` خامًا ومضغوطًا بـbrotli (Tauri يضمّن الواجهة في الملف
التنفيذي مضغوطة بـbrotli، فهذا هو الوزن الفعلي في المثبّت، ويتضاعف في APK لأن فيه مكتبتين: arm64 وarmv7، وفي
macOS العام). «الإقلاع» = ما يحمّله `index.html` (السكربت والـCSS وكل `modulepreload`) قبل رسم الرئيسية.
مقارنةً بـ`origin/main` عند v0.4.36.

## الدفعة 1 (v0.4.36 →)

**الحصيلة:** الإقلاع **1.91 → 0.53 MB** (−72%)، منها CSS ‏122.6 → 78.8 KB. الواجهة كلها 22.38 → 21.44 MB خامًا
(11.84 → 11.26 MB brotli)، وفي بناء أندرويد 3.9 MB أخرى أقل لكل معمارية. أحجام v0.4.34 المنشورة للمقارنة بعد
الإصدار: APK ‏52.0 MB، مثبّت ويندوز 15.7 MB (MSI ‏17.3)، DMG ‏34.0 MB.

### ما يُحمَّل عند الإقلاع
1. **القارئ يُحمَّل عند أول فتح ملف**: `ReaderScreen` كان مستوردًا مباشرة في `App.tsx`. ← `lazy()`، ويبدأ جلبه
   مع بداية `openDocument` (بالتوازي مع قراءة الملف) فلا انتظار إضافي. الكتلة 93.7 KB وCSS القارئ معها.
2. **شاشة التحويل تُحمَّل عند فتحها** (`lazy()`)، 12.9 KB + `convert.css`.
3. **pdf.js (500 KB) يُحمَّل عند أول فتح ملف لا عند الإقلاع**: `openPdf.ts` يستورده بـ`pdfjs()`، و`src/pdf/pdfjs.ts`
   يضبط العامل داخل `setPdfLoader`. الرئيسية لا تحتاجه (المصغّرات محفوظة صورًا). بعد الدمج مع جلسة السرعة
   (`warmPdfWorker`): يُحمَّل في وقت الفراغ بعد رسم أول شاشة ليجهّز العامل الاحتياطي، لا قبل الرسم.
4. **pdf-lib (≈315 KB مع pako وupng والخطوط القياسية) خرج من الحزمة الأولى**: كان يدخلها عبر
   `print.ts → stripComments`. ← استيراد ديناميكي عند «الطباعة بلا تعليقات» فقط.
5. **مكتبة docx (241 KB) وturndown خرجتا من الإقلاع**: عرض النص (`ReflowView`) يستورد `fromPdf` الذي كان يستورد
   `fromHtml` (ومعه docx). ← `pdfToDocx` يستورد `fromHtml` عند الحاجة.

### التحويل: كل محرك عند الحاجة
6. **كاتب DOCX في ملف خاص** (`src/convert/toDocx.ts`): `fromHtml.htmlToDocx` صار غلافًا يحمّله، فتحويل إلى نص أو
   Markdown أو PDF لا يجلب docx (241 KB).
7. **قارئات الصيغ عند الحاجة** (`toHtml.ts`): mammoth (مع xmldom وxmlbuilder وunderscore، 212 KB) لـDOCX فقط،
   marked (49 KB) لـMarkdown فقط، cfb (33 KB) لـDOC فقط.
8. **jszip (96 KB) لملفات ZIP فقط**: قراءة ODT/EPUB/DOCX وكتابة ODT/EPUB/XLSX تُحمَّل عند الحاجة (`run.ts`،
   `toHtml.ts`). كتلة `run` نفسها **419 → 11 KB**: تحويل PDF إلى صور لم يعد يجلب نصف ميغابايت من محركات لا يستعملها.
9. **node-forge جزئيًا** (`sign.ts`): بدل المكتبة كاملة (فيها TLS وSSH وed25519) تُستورد `forge` و`pkcs12`
   و`pkcs7` و`md.all` فقط. كتلة التوقيع 301.7 → 241.3 KB. أنواعها من `src/sign/forge.d.ts`.

### الخطوط والملفات المشحونة
10. **لا ملفات WOFF احتياطية للواجهة**: كل `@font-face` في fontsource يذكر WOFF2 ثم WOFF، وكل WebView يقرأ WOFF2.
    ← `scripts/fontsource-lite-plugin.mjs` يحذف المرجع قبل البناء. (ملفات WOFF الثمانية التي يضمّنها المحرّر في
    PDF باقية: fontkit يفشل في تقطيع WOFF2، `TTFSubset` RangeError، جُرّب ورُجع عنه.)
11. **لا مجموعات سيريلية ولا رياضية**: `cyrillic-ext` من IBM Plex و`math` من Noto Naskh حُذفتا (نصها يقع على خط
    النظام كأي كتابة أخرى). مع البند 10: ملفات الخطوط 50 → 25، و987 → 743 KB.
12. **محرك JavaScript داخل ملفات PDF (quickjs، 475 KB) لا يُشحن**: التطبيق لا يفعّل `enableScripting`، ولا يذكره
    pdf.js إلا لذلك. ← `copy-pdfjs-assets.mjs` يتخطاه مع رخصته.
13. **خطوط Courier وTimes البديلة (FoxitFixed*، FoxitSerif*، 154 KB) لا تُشحن**: مع خطوط النظام (افتراض pdf.js في
    المتصفح) لا يجلب من `standard_fonts` إلا Symbol وZapfDingbats، ويذكر LiberationSans احتياطًا في CSS فبقيت.
14. **أندرويد بلا محرك OCR بدون SIMD (3.9 MB لكل معمارية)**: WebView أندرويد يشغّل WebAssembly تحت CSP التطبيق
    (`'wasm-unsafe-eval'`) من Chrome 97 فقط، وكلها فيها SIMD (من 91)، فالمحرك الآخر لا يعمل هناك أبدًا.
    ← `shipsOn()` في `ocr-assets-plugin.mjs` حسب `TAURI_ENV_PLATFORM`. الكمبيوتر يبقيه (WebKit القديم في ماك).
15. **سطرا ترجمة غير مستعملين** (`onlyPdf`، `filesCount`) حُذفا من اللغتين، وهما في الحزمة الأولى.

### Rust والمثبّت
16. **ملف تنفيذي أصغر** (`[profile.release]`): `lto = true`، `codegen-units = 1`، `opt-level = "s"`،
    `strip = true`. يصغّر المثبّتين وDMG ومكتبتي APK. الأعطال ما زالت `unwind` (لا `panic = "abort"`).
17. **ملحق fs لأندرويد فقط**: الكمبيوتر يقرأ المسارات بأمره `read_file`، والملحق يُستعمل فقط لـ`content://`.
    ← الاعتماد تحت `cfg(target_os = "android")`، والصلاحية `fs:allow-read-file` في `capabilities/android.json`
    (`platforms: ["android"]`، كما يفعل `updater.json` للكمبيوتر)، والحزمة JS تُستورد عند قراءة URI فقط.
18. **ureq بلا gzip**: التنزيلان (LibreOffice وملفات الإصدار) يصلان كما هما، وفحص حجم LibreOffice يقرأ الطول على
    الشبكة. ← `default-features = false, features = ["tls"]`.

### الذاكرة والتطبيق خامل
19. **عمّال الوضع الليلي يتوقفون بعد 30 ثانية بلا عمل** (`NIGHT_WORKER_IDLE_MS`، `night.ts`): كانوا يبقون حتى
    إغلاق التطبيق بعد أول صفحة ليلية (وصاروا اثنين مع جلسة الأداء). الصفحة التالية تبدأ عمّالًا جددًا.
20. **نصوص البحث في الملفات الأخيرة تُترك بعد 5 دقائق بلا بحث** (`cachedText`، `searchAll.ts`): كانت تبقى طوال
    الجلسة، حتى 20 ملفًا × 300 صفحة من النص.

**أدوات:** `copy-pdfjs-assets.mjs` يجد pdf.js عبر `require.resolve` فيعمل من worktree بلا `node_modules` خاص.
**اختبارات جديدة:** `tests/scripts/fontsourceLite.test.ts`، `tests/scripts/ocrAssets.test.ts`، عامل الليل الخامل
(`tests/reader/night.test.ts`)، ونسيان النصوص (`tests/files/searchAll.test.ts`).
