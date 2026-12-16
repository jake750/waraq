# Waraq: مراجعة شاملة · 1248 تحسينًا

> **قديم:** كُتب مقابل v0.3.1 وتجاوزته الإصدارات اللاحقة. الخطة الجارية في `docs/REVIEW-3x100.md`.

ملف العمل لجلسات Claude وقائمة المستخدم (طُلبت 2026-12-09: «مراجعة كاملة للتطبيق، على الأقل 1000 تحسين، في أكثر من شات»).
ستّ مراجعات متوازية قرأت الكود كاملًا (v0.3.1، الالتزام 54589ab) وأخرجت هذه البنود. البنود المتبقية من
`docs/REVIEW-TODO.md` و`docs/IMPROVE-100.md` فُحصت مقابل الكود؛ ما بقي صحيحًا منها أُعيدت كتابته هنا (القسم F)،
فهذا الملف يحلّ محلّهما.

## المراحل ونقطة التوقف

قرار المستخدم: نقطة توقف بعد الثلث الأول. تُنجَز **المرحلة 1** ثم يُصدَر إصدار على GitHub، ونتوقف حتى يقول المستخدم «كمّل».

| المرحلة | ماذا فيها | العدد |
|---|---|---|
| **م1** | كل P1، وكل P2 ما عدا ux/feature (أعطال، أمان، أداء، اختبارات، وصول، ترجمة، جودة كود، CI) | 407 |
| **م2** | P2 من نوع ux/feature، وP3 من نوع bug/security/perf/a11y/i18n/ci/build | 423 |
| **م3** | بقية P3 (جودة الكود، ux، ميزات، تصميم، اختبارات، توثيق) | 418 |

| القسم | المجال | البنود | م1 | م2 | م3 |
|---|---|---|---|---|---|
| A | الجانب الأصلي والبناء والإصدار والأمان (src-tauri, Android, CI, scripts, configs) | 1–220 | 110 | 68 | 42 |
| B | الواجهة العامة والتصميم والترجمة (App, shell, ui, styles, i18n, files, update) | 221–435 | 50 | 76 | 89 |
| C | القارئ (src/reader, src/pdf, src/text) | 436–631 | 50 | 75 | 71 |
| D | المحرّر (src/editor) | 632–832 | 53 | 73 | 75 |
| E | التحويل والأدوات (src/convert, src/tools) | 833–1058 | 55 | 104 | 67 |
| F | الاختبارات وصحة الكود والتوثيق والبنود المتبقية من المراجعات السابقة | 1059–1248 | 89 | 27 | 74 |

## طريقة العمل (لكل جلسة)

- **عندما يقول المستخدم «كمّل» في أي شات:** اقرأ هذا الملف، وابدأ من أول مجموعة فيها بند `[ ]` من المرحلة
  الحالية (الآن `م1`)، بالترتيب A1 → A11 → B1 … → F12. أنجز بنود تلك المرحلة في المجموعة كلها، ثم التالية،
  حتى ينتهي الشات أو المرحلة. بنود المراحل الأخرى في نفس المجموعة تبقى لمرحلتها. سجّل أين توقفت في «سجل التقدم».
- اقرأ CLAUDE.md. ابحث عن الكود بالرمز لا بأرقام الأسطر. البنود الموسومة "(verify)" تحقّق منها أولًا.
- علّم المنجز `[x]`. ما تبيّن أنه خطأ أو منجز سابقًا أو مكرّر لبند في قسم آخر: `[~]` مع السبب في نفس السطر
  (بعض البنود تتكرر بين الأقسام، مثل pdf-lib في devDependencies؛ يُنجزها أول من يصل إليها). المستخدم يريد
  البنود منجزة لا متروكة: لا تُسقط بندًا إلا إن كان لا يمكن بناؤه حقًا.
- بند يحتاج قرار المستخدم (إذن نشر، حذف ميزة، تغيير سلوك ظاهر كبير): اسأله بدل التخمين.
- بعد كل مجموعة (A1، A2، …): `npx tsc --noEmit -p .` و`npm run lint` و`npm test` (و`cargo test` لتغييرات Rust)،
  ثم commit صغير، `git fetch && git rebase origin/main`، و`git push origin HEAD:main`. التزام لكل مجموعة يجعل
  الاستئناف من شات آخر سهلًا.
- كل نص جديد بالإنجليزية والعربية. تغييرات الواجهة تُرى في المعاينة بعرض 375px وفي الوضع الداكن.
- **الإصدار:** لا إصدار بعد كل مجموعة. عند إنجاز آخر بند `م1` (أو إن طلب المستخدم إصدارًا) شغّل `npm run release`
  مرة واحدة، أبلغ المستخدم، وتوقّف. لا تبدأ `م2` حتى يقول «كمّل» بعد نقطة التوقف.

## سجل التقدم

- 2026-12-09 · المراجعة كُتبت.
- 2026-12-10 · A1–A3 منجزة (م1)؛ الاختبار الذاتي الحقيقي (WARAQ_SELFTEST) نجح في 18/18 تحويلًا. A4: البنود 66–70 منجزة.
  **التالي: البند 79 (A4، MainActivity.kt)، ثم `م1` من المجموعة A5.**

## A · الجانب الأصلي والبناء والإصدار والأمان (src-tauri, Android, CI, scripts, configs)


### A1 · حفظ الملفات وقراءتها (files.rs, docRef.ts, native.ts)

- [x] **1** م1 · P1 · bug · src/files/docRef.ts `folderOf` · ملف في جذر القرص `C:\a.pdf` يعطي المجلد `"C:"` (مسار نسبي للقرص) فيُحفظ الناتج في المجلد الحالي لذلك القرص لا في الجذر، و`/a.pdf` على ماك يعطي "" فيذهب إلى الكاش ← أبقِ الفاصل للجذور (`C:\` و`/`) مع اختبار
- [x] **2** م1 · P2 · bug · src/files/docRef.ts `docName` · يفك `decodeURIComponent` لمسارات سطح المكتب أيضًا فملف اسمه حرفيًا `a%20b.pdf` يظهر "a b.pdf" ويُشتق منه اسم الناتج، ويقطع الاسم عند `:` ← فك الترميز والقطع عند `:` لـ `kind:"uri"` فقط
- [x] **3** م1 · P1 · bug · src-tauri/src/files.rs `save_output` · `x-dir` لا يُتحقق أنه مطلق، فقيمة مثل `"C:"` أو مسار نسبي تكتب بالنسبة لمجلد عمل العملية ← ارفض `!Path::is_absolute()` بـ `write-failed: dir`
- [x] **4** م1 · P2 · bug · src-tauri/src/office.rs `office_convert` · `out_dir` يُفحص بـ `trim().is_empty()` فقط فيُقبل مسار نسبي أو `"C:"` ← نفس فحص `is_absolute` المشترك مع save_output
- [x] **5** م1 · P2 · bug · src-tauri/src/files.rs `write_new` · لا حد لطول الاسم؛ اسم عربي طويل (حد NTFS 255 وحدة UTF-16 وحد ext4/أندرويد 255 بايت) يفشل بـ write-failed غامض ← قصّ الجذع ليبقى الاسم مع " (n)" والامتداد ضمن الحد، مع اختبار
- [x] **6** م1 · P2 · bug · src-tauri/src/files.rs `write_new` · لا تنظيف لمحارف ويندوز الممنوعة (`<>:"|?*`) ولا للأسماء المحجوزة (CON, NUL, COM1) ولا للنقطة/المسافة في النهاية؛ `:` في اسم من عنوان PDF ينشئ Alternate Data Stream ← دالة `sanitize_file_name` مع اختبارات
- [~] **7** م1 · P2 · bug · src-tauri/tauri.conf.json `bundle.windows` · لا `longPathAware` في manifest التطبيق فمسارات أطول من 260 حرفًا (مجلدات عربية عميقة) تفشل في `write_new` و`read_bytes` ← أضف manifest بـ longPathAware أو بادئة `\\?\` (verify) · ⟵ غير لازم: مكتبة Rust القياسية تضيف \\?\ تلقائيًا للمسارات المطلقة الطويلة في كل عمليات std::fs
- [ ] **8** م3 · P3 · quality · src-tauri/src/files.rs `write_new` · سلوك الأسماء الحدية غير مختبر: `.pdf` يُعامل كجذع، و`a.` و`a..pdf` ← وثّق السلوك واختبره
- [x] **9** م1 · P2 · perf · src-tauri/src/files.rs `save_output` · `b.clone()` ينسخ جسم الطلب كاملًا (قد يكون مئات الميغابايت) قبل الكتابة ← اكتب من الشريحة المستعارة (`block_in_place`) أو مرّر `Arc<[u8]>` بدل النسخ (verify)
- [x] **10** م1 · P2 · perf · src-tauri/src/files.rs `body_bytes` · مسار JSON الاحتياطي في أندرويد يحوّل كل بايت إلى رقم JSON (ملف 50MB ≈ 200MB نص) ← سجّل متى يحدث، وإن تكرر فأرسل قطعًا base64
- [x] **11** م1 · P2 · bug · src-tauri/src/files.rs `body_bytes` · كائن بمفاتيح رقمية ناقصة (فجوة) يُملأ بأصفار صامتة بدل الخطأ ← تحقق أن كل فهرس من 0 إلى n-1 ظهر مرة واحدة
- [x] **12** م1 · P2 · bug · src-tauri/src/files.rs `read_bytes_max` · فحص الحجم ثم القراءة (TOCTOU): ملف ينمو بعد الفحص يُقرأ كله ← اقرأ بـ `File::take(max + 1)` وارفض إن تجاوز
- [x] **13** م1 · P2 · perf · src-tauri/src/files.rs `MAX_READ_BYTES` · حد 1GiB واحد لكل المنصات؛ WebView أندرويد ينفد قبل ذلك بكثير فيتعطل بدل رسالة too-large ← حد لكل منصة (مثلًا 300MB على أندرويد)
- [ ] **14** م3 · P3 · quality · src-tauri/src/files.rs `percent_decode` · يقسم `&str` بفهارس بايت فقد يُذعر لو وصل محرف غير ASCII بعد `%` (لا يصل اليوم لأن الترويسات ASCII) ← فك على البايتات بدل شرائح النص
- [ ] **15** م3 · P3 · quality · src-tauri/src/files.rs `write_new` · `x-name` بعد فك `%2F` يُقص بصمت إلى آخر جزء ← ارفض الاسم الذي يحوي فاصلًا بخطأ صريح
- [x] **16** م1 · P2 · bug · src-tauri/src/files.rs `temp_dir` · الاسم `pid-N` والعداد يبدأ من 0 كل تشغيل، و`remove_dir_all` على مجلد موجود قد يحذف عمل عملية أخرى (pid معاد استخدامه) ← أضف جزءًا عشوائيًا واستعمل `create_dir` يفشل إن وُجد
- [x] **17** م1 · P2 · bug · src-tauri/src/files.rs `clean_cache_dir` · يحذف `outputs` كله عند البدء؛ إن فشل `saveToDownloads` على أندرويد يكون الناتج الوحيد هناك فيُفقد ← احذف ما هو أقدم من يوم فقط
- [x] **18** م1 · P2 · bug · src-tauri/src/files.rs `save_output` · على سطح المكتب dir فارغ (من `folderOf` = "") يكتب إلى `cache/outputs` ويُعرض للمستخدم كمحفوظ ثم يُحذف في التشغيل التالي ← على سطح المكتب لا تجعل الكاش وجهة نهائية: Downloads أو سؤال عن مجلد
- [ ] **19** م2 · P3 · security · src-tauri/src/files.rs `remove_temp_dir` · رابط رمزي/junction داخل `work` يُتبع بعد canonicalize ← افحص `symlink_metadata` وارفض الروابط
- [ ] **20** م3 · P3 · ux · src-tauri/src/files.rs `reveal_output` · يقبل مسارًا غير موجود ويعيد نص خطأ نظام خام بلغة النظام ← تحقق `exists()` وأعد `file-missing`
- [x] **21** م1 · P2 · quality · src-tauri/src/files.rs `FileError` · رموز الخطأ نصوص حرة متفرقة و`write-failed: {e}` يسرّب نص نظام إلى الواجهة (بقية #90) ← enum واحد يُسلسل كنص ويطابق `CODES` في native.ts
- [x] **22** م1 · P2 · bug · src/convert/native.ts `toError` · رموز `busy` و`download-failed` و`hash-mismatch` و`extract-failed` (office_install) و`not-allowed` و`no-app` و`permission` ليست في `CODES` فتصير كلها engine-failed ← أضفها مع رسائل عربية وإنجليزية
- [ ] **23** م2 · P3 · bug · src/files/docRef.ts `toDocRef` · مسار `file://` (سحب من بعض التطبيقات) يُعامل كـ URI ويُقرأ عبر plugin-fs بلا نطاق فيفشل ← حوّل `file://` إلى `{kind:"path"}`
- [ ] **24** م3 · P3 · quality · src/platform.ts `isAndroid` · الكشف عبر userAgent هش، و`isDesktop` يصبح true على iOS والمتصفح ← `@tauri-apps/plugin-os` أو قيمة يمررها Rust عند البدء

### A2 · LibreOffice على ويندوز (office.rs)

- [x] **25** م1 · P1 · bug · src-tauri/src/office.rs `install` · عند فشل القراءة أو الكتابة أثناء التنزيل يبقى `libreoffice-download.msi` الجزئي (حتى 373MB) لأن المستدعي يحذف `dir` فقط ← احذف الـ msi في كل مسار خطأ عبر حارس Drop
- [x] **26** م1 · P1 · bug · src-tauri/src/office.rs `install` · يحذف النسخة العاملة (`remove_dir_all(dir)`) قبل بدء التنزيل؛ إلغاء أو انقطاع يترك المستخدم بلا محرك ← نزّل واستخرج إلى `libreoffice.new` ثم بدّل بإعادة تسمية
- [x] **27** م1 · P2 · security · src-tauri/src/office.rs `install` · لا سقف للحجم: جسم لا ينتهي من وكيل/خادم يملأ القرص قبل فحص الهاش ← تحقق من `Content-Length == LO_SIZE` وأوقف عند تجاوز `LO_SIZE`
- [ ] **28** م2 · P2 · ux · src-tauri/src/office.rs `install` · لا استئناف لتنزيل 373MB؛ أي انقطاع يبدأ من الصفر ← احتفظ بالجزء وأرسل `Range: bytes=n-` مع هاش الجزء الموجود
- [ ] **29** م2 · P2 · ux · src-tauri/src/office.rs `extract` · استخراج msiexec يأخذ دقائق بلا تقدم ولا إلغاء ولا مهلة والواجهة واقفة على 100% ← أرسل مرحلة "extracting" عبر القناة، وادعم الإلغاء بقتل msiexec، ومهلة 15 دقيقة
- [x] **30** م1 · P2 · bug · src-tauri/src/office.rs `extract` · رمز msiexec 1618 (تثبيت آخر جارٍ) أو 1603 يتحول إلى `extract-failed` عام ← رموز مميزة مثل `installer-busy` مع رسالة إعادة المحاولة
- [x] **31** م1 · P2 · security · src-tauri/src/office.rs `extract` `kill_tree` · `Command::new("msiexec")` و`"taskkill"` بالاسم، وبحث ويندوز يبدأ بمجلد التطبيق (قابل للكتابة في تثبيت لكل مستخدم) ← المسار المطلق `%SystemRoot%\System32\msiexec.exe` و`taskkill.exe`
- [x] **32** م1 · P1 · bug · src-tauri/src/office.rs `run_soffice` · إغلاق التطبيق أثناء تحويل يترك `soffice.bin` يعمل ويقفل `libreoffice-profile` فتفشل التحويلات التالية حتى المهلة ← ضع العملية في Job Object بـ `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`
- [x] **33** م1 · P2 · bug · src-tauri/src/office.rs `office_convert` · لا فحص لعملية soffice يتيمة من تشغيل سابق تستعمل ملفنا الشخصي ← عند أول تحويل اقتل العمليات التي سطر أوامرها يحوي `libreoffice-profile` واحذف ملف القفل (verify)
- [ ] **34** م2 · P2 · ux · src-tauri/src/office.rs `TIMEOUT` · 180 ثانية ثابتة؛ مستند كبير أو أول تشغيل (إنشاء الملف الشخصي) يتجاوزها ← مهلة تتناسب مع الحجم ومهلة أطول لأول تشغيل
- [x] **35** م1 · P2 · quality · src-tauri/src/office.rs `run_soffice` · stdout/stderr لا يُلتقطان فـ`engine-failed` بلا أي تفاصيل للتشخيص ← التقط آخر 2KB من stderr وأرفقه بالخطأ
- [x] **36** م1 · P2 · bug · src-tauri/src/office.rs `office_convert` · ناتج بحجم 0 أو أكثر من ملف ناتج يُقبل، والامتداد يُقارن بحساسية لحالة الأحرف ← ارفض الملف الفارغ بـ engine-failed وقارن بلا حالة
- [x] **37** م1 · P2 · perf · src-tauri/src/office.rs `office_convert` · يقرأ الناتج كاملًا في الذاكرة ثم `write_new` ← انسخه مباشرة (`io::copy` إلى ملف `create_new`) بلا تحميل كامل
- [x] **38** م1 · P2 · bug · src-tauri/src/office.rs `office_convert` · أي خطأ في `std::fs::copy` (ملف مقفل من Word، صلاحيات، قرص ممتلئ) يصبح `file-missing` ← فرّق NotFound عن PermissionDenied/مقفل (`file-locked`)
- [x] **39** م1 · P2 · bug · src-tauri/src/office.rs `office_convert` · مستند Office محمي بكلمة مرور يجعل soffice يفشل أو ينتظر حتى المهلة ← اكشف التشفير (حاوية OLE `EncryptionInfo`) قبل التشغيل وأعد `protected`
- [x] **40** م1 · P2 · security · src-tauri/src/office.rs `run_soffice` · لا تعطيل صريح للماكرو في الملف الشخصي الخاص؛ مستند بماكرو يُفتح بإعداد LibreOffice الافتراضي ← اكتب `registrymodifications.xcu` بـ `MacroSecurityLevel=3` و`DisableMacrosExecution=true` قبل أول تشغيل
- [x] **41** م1 · P2 · bug · src-tauri/src/office.rs `office_status` · `version` يعيد دائمًا `LO_VERSION` حتى حين تُستعمل نسخة Program Files أو نسخة قديمة منا ← اقرأ `program/version.ini` وأعد النسخة ومصدرها
- [ ] **42** م2 · P2 · feature · src-tauri/src/office.rs `locate` · لا مسار ترقية: عند تغيير `LO_VERSION` تبقى النسخة الخاصة القديمة إلى الأبد ← قارن `version.ini` بـ `LO_VERSION` واعرض "تحديث المحرك" اختياريًا
- [x] **43** م1 · P2 · perf · src-tauri/src/office.rs `office_status` · أمر متزامن يعمل على الخيط الرئيسي ويمسح المجلدات حتى 3 مستويات ← اجعله `async` مع `spawn_blocking` وخزّن النتيجة
- [x] **44** م1 · P1 · bug · src-tauri/src/lib.rs `mod office` · أوامر office مسجلة لويندوز فقط بينما الواجهة تعامل ماك كـ"desktop"، فـ`officeStatus()` ترفض بأمر غير معروف وزر التثبيت لا يعمل ← دعم `/Applications/LibreOffice.app` على ماك أو `office_status` يعيد `supported:false` وتُخفى الواجهة
- [ ] **45** م2 · P2 · ux · src-tauri/src/office.rs `CANCEL_CONVERT` · الإلغاء يوقف كل التحويلات المطلوبة حتى الآن لا المهمة المقصودة وحدها ← رمز إلغاء لكل مهمة (id)
- [ ] **46** م3 · P3 · quality · src-tauri/src/office.rs `sha256_hex` · مكررة: نسخة `#[cfg(test)]` وأخرى مضمنة في `install` ← دالة واحدة تُستعمل في الاثنين
- [ ] **47** م2 · P3 · security · src-tauri/src/office.rs `find_soffice` · `LIBREOFFICE_PATH` يجعل التطبيق يشغّل أي exe من متغير بيئة، وهو غير موثق ← اقبله فقط إن كان اسمه `soffice.exe/com` واعرضه في الإعدادات

### A3 · الطباعة إلى PDF (print.rs, WaraqPlugin.htmlToPdf, PdfPrinter.kt)

- [x] **48** م1 · P1 · bug · src-tauri/src/print.rs `html_to_pdf` · `on_page_load` Finished قد يتكرر (إعادة تحميل/تنقل) فيبدأ `PrintToPdf` مرتين على نفس الملف ← حارس `AtomicBool` لمرة واحدة
- [x] **49** م1 · P2 · bug · src-tauri/src/print.rs `html_to_pdf` · الطباعة تبدأ عند Finished قبل تحميل الخطوط والصور فقد يخرج PDF بخط بديل للعربية ← انتظر `document.fonts.ready` و`img.decode()` عبر `eval` ثم اطبع
- [x] **50** م1 · P2 · bug · src-tauri/src/print.rs `html_to_pdf` · خطأ `PrintToPdf` (غير المهلة) يترك PDF جزئيًا (بقية #96) ← احذف `out_path` في كل `Err`
- [x] **51** م1 · P2 · bug · src-tauri/src/print.rs `html_to_pdf` · بعد المهلة تُدمر النافذة والطباعة ربما ما زالت تكتب، و`remove_file` قد يسبق الكتابة ← اكتب إلى اسم مؤقت وأعد التسمية عند النجاح فقط
- [ ] **52** م2 · P2 · ux · src-tauri/src/print.rs `html_to_pdf` · لا إلغاء؛ `signal` في `printPdf` يُفحص قبل الاستدعاء فقط ← أمر `print_cancel` يدمر نافذة `print-N` ويعيد `cancelled`
- [ ] **53** م3 · P3 · ux · src-tauri/src/print.rs `html_to_pdf` · مهلة 90 ثانية ثابتة لمستند HTML/Markdown ضخم ← مهلة تتناسب مع حجم HTML
- [x] **54** م1 · P2 · security · src-tauri/src/print.rs `html_to_pdf` · `out_path` و`html_path` أي مسار، و`PrintToPdf` يكتب فوق ملف موجود (يخالف قاعدة عدم الكتابة فوق ملف) ← اقبل فقط مسارات داخل `cache/work/` وارفض `out_path` الموجود
- [x] **55** م1 · P2 · security · src-tauri/src/print.rs `html_to_pdf` · نافذة الطباعة لا تمنع الطلبات الخارجية إن تسرّب `<img src=http>` من المعقّم ← `on_navigation`/`on_web_resource_request` يرفض كل مخطط غير `file:`/`data:`
- [x] **56** م1 · P1 · bug · src-tauri/src/lib.rs `print::html_to_pdf` · مسجل لويندوز وأندرويد فقط، فعلى ماك محرك "html" (TXT/MD/HTML/EPUB/DOCX بلا LO → PDF) يفشل بأمر غير موجود ← نسخة ماك عبر WKWebView `createPDF` أو إخفاء هذه الأهداف على ماك · ⟵ أُنجز بالخيار الثاني: على ماك تُبلَّغ هذه التحويلات «غير متاحة» بدل خطأ أمر مفقود، وملفات Office تتحول عبر LibreOffice.app؛ طباعة WKWebView الحقيقية تحتاج جهاز ماك للاختبار
- [ ] **57** م2 · P2 · feature · src-tauri/src/print.rs `PaperSize` · A4 وLetter فقط ← أضف A3 وA5 وLegal في Rust وKotlin والواجهة
- [ ] **58** م3 · P3 · quality · src-tauri/src/print.rs `start_print` · كتلة `unsafe` تشمل كودًا آمنًا ← قلّصها إلى استدعاءات COM مع تعليق SAFETY
- [x] **59** م1 · P1 · bug · src-tauri/gen/android/.../WaraqPlugin.kt `htmlToPdf` · لا مهلة: إن لم يأتِ `onPageFinished` أو استدعاء `PdfPrinter` يبقى `invoke` معلقًا والتحويل لا ينتهي ← `Handler.postDelayed` بمهلة ترفض `timeout` وتدمر WebView
- [x] **60** م1 · P2 · bug · src-tauri/gen/android/.../PdfPrinter.kt `print` · `onLayoutCancelled` غير مُعاد تعريفه فلا تُستدعى `done` أبدًا ← أضفه مع `done(false,"cancelled")`
- [x] **61** م1 · P2 · bug · src-tauri/gen/android/.../PdfPrinter.kt `print` · `onLayoutFailed` لا يحذف `out`، و`pfd.close()` قد يرمي فلا تُستدعى `done` ← `try/finally` يضمن `done` مرة واحدة وحذف الجزئي
- [x] **62** م1 · P2 · security · src-tauri/gen/android/.../WaraqPlugin.kt `htmlToPdf` · WebView الطباعة لا يضبط `blockNetworkLoads = true` و`allowContentAccess = false` رغم صلاحية INTERNET ← اضبطهما (سياسة الشبكة)
- [x] **63** م1 · P2 · bug · src-tauri/gen/android/.../WaraqPlugin.kt `htmlToPdf` · استثناء `File(htmlPath).readText()` (ملف مفقود) أو `outPath` غير قابل للكتابة غير ملتقط ← `try/catch` يرفض `bad-input`
- [x] **64** م1 · P2 · perf · src-tauri/gen/android/.../WaraqPlugin.kt `htmlToPdf` · قراءة HTML كامل كنص على خيط الاستدعاء ثم `loadDataWithBaseURL` ← اقرأ في خيط خلفي (verify الخيط) أو حمّل الملف مباشرة
- [ ] **65** م2 · P3 · perf · src/convert/native.ts `printPdf` · الـ PDF يعبر IPC مرتين (Rust→JS بـ read_file ثم JS→Rust بـ save_output) ← خيار يطبع مباشرة إلى المجلد النهائي عبر `write_new` حين لا تلزم معالجة لاحقة

### A4 · فتح الملفات من النظام (launch.rs, single-instance, file associations, intents)

- [x] **66** م1 · P2 · bug · src-tauri/src/launch.rs `startup_file` · `std::env::args()` يُذعر إن كان أي وسيط ليس Unicode صالحًا (اسم ويندوز بـ surrogate منفرد) فيتعطل التطبيق عند الفتح ← `args_os()` مع تخطي غير الصالح
- [x] **67** م1 · P2 · bug · src-tauri/src/lib.rs single-instance callback · `_cwd` مُهمل فالمسار النسبي من التشغيل الثاني يُحل خطأ (بقية #95) ← اربطه بـ cwd مع اختبار cargo
- [x] **68** م1 · P2 · bug · src-tauri/src/launch.rs `startup_file` · المسار النسبي في التشغيل الأول من الطرفية لا يُحوّل لمطلق ← `std::path::absolute`
- [x] **69** م1 · P1 · bug · src-tauri/src/lib.rs `run` · على ماك النقر المزدوج على PDF يصل عبر `RunEvent::Opened { urls }` لا عبر argv وهو غير معالج، رغم إعلان ارتباط PDF ← عالج `Opened` في `.build()?.run(|app, e| …)` وأرسل `open-file` مع طابور لما يصل قبل الواجهة
- [x] **70** م1 · P2 · bug · src-tauri/src/lib.rs single-instance · حدث `open-file` يضيع إن وصل قبل تسجيل المستمع في App.tsx ← طابور في Rust يأخذه أمر `take_pending_files` كما في أندرويد
- [ ] **71** م2 · P2 · feature · src-tauri/src/launch.rs `pick_pdf_arg` · يأخذ أول PDF فقط ويتجاهل بقية الملفات وكل الأنواع القابلة للتحويل ← أعد قائمة بكل الملفات المدعومة ومرّرها إلى `handleFiles`
- [ ] **72** م2 · P3 · bug · src-tauri/src/launch.rs `pick_pdf_arg` · ملف يبدأ اسمه بـ `-` يُتجاهل و`--` غير محترم ← اعتبر ما بعد `--` ملفات وافحص `Path::is_file()` بدل البادئة
- [ ] **73** م2 · P2 · feature · src-tauri/tauri.conf.json `bundle.fileAssociations` · PDF فقط، فلا يظهر ورق في "فتح باستخدام" لـ DOCX/ODT/RTF/MD/TXT/صور التي يحوّلها ← أضف ارتباطات بدور `Viewer` و`rank: "Alternate"`
- [ ] **74** م2 · P2 · feature · src-tauri/gen/android/app/src/main/AndroidManifest.xml intent-filter · VIEW/SEND لـ PDF فقط، فمشاركة DOCX أو صورة من واتساب لا تُظهر ورق ← أضف أنواع MIME للمستندات والصور (من fileAssociations أو فلتر يدوي)
- [ ] **75** م2 · P3 · bug · src-tauri/gen/android/app/src/main/AndroidManifest.xml intent-filter · `pathPattern=".*\\.pdf"` بلا `scheme`/`host` لا يعمل، فمدير ملفات يرسل `application/octet-stream` لا يرى التطبيق ← فلتر ثانٍ بـ `scheme content/file` و`host *`
- [ ] **76** م2 · P3 · security · src-tauri/gen/android/app/src/main/AndroidManifest.xml intent-filter · `BROWSABLE` مع SEND لا معنى له، ومع VIEW يتيح لأي صفحة ويب فتح التطبيق ← افصل فلتر VIEW عن SEND وأبقِ BROWSABLE فقط إن كان مقصودًا
- [ ] **77** م2 · P2 · feature · src-tauri/src/lib.rs · لا تسجيل في "المستندات الأخيرة" للنظام (Jump List `SHAddToRecentDocs`، ماك `noteNewRecentDocumentURL`) ← أمر `os_note_recent(path)` يُستدعى عند الفتح
- [ ] **78** م3 · P3 · feature · src-tauri/src/lib.rs · لا مهام Jump List ("فتح ملف"، "صور إلى PDF") ولا قائمة Dock على ماك ← مهام ثابتة تفتح الشاشة المناسبة
- [ ] **79** م1 · P2 · bug · src-tauri/gen/android/.../MainActivity.kt `onCreate` · بعد موت العملية وإعادة الفتح من "الأخيرة" يُعاد تسليم intent الأصلي (العلم QUEUED لا يُحفظ في نسخة النظام) فيُفتح الملف المشارك القديم مجددًا ← تجاهل intent عند `FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY` أو `savedInstanceState != null` (verify)
- [ ] **80** م3 · P3 · feature · src-tauri/gen/android/.../IncomingFiles.kt `urisOf` · مشاركة نص (`EXTRA_TEXT`) تُتجاهل ← اقبل `text/plain` كمستند TXT يُعرض للتحويل إلى PDF
- [ ] **81** م2 · P3 · bug · src-tauri/gen/android/.../IncomingFiles.kt `offer` · مشاركتان سريعتان تفقدان الأولى (الأحدث يستبدل) ← ألحق بالطابور مع حد أقصى
- [ ] **82** م2 · P3 · bug · src-tauri/gen/android/.../WaraqPlugin.kt `tellPage` · يرسل الحدث في كل `onResume` والواجهة تأخذ أيضًا عند visibilitychange فيحدث استدعاءان ← اكتفِ بآلية واحدة
- [ ] **83** م3 · P3 · ux · src/App.tsx `onDragDropEvent` · المسارات المسقطة تُمرر بلا تصفية؛ مجلد أو exe يعطي خطأ غامض ← صفّها بـ `OPENABLE_EXTS` قبل `handleFiles` ورسالة لما رُفض

### A5 · إضافة أندرويد: التخزين والصلاحيات والمشاركة (WaraqPlugin.kt)

- [ ] **84** م1 · P2 · bug · src-tauri/gen/android/.../WaraqPlugin.kt `persist` · `takePersistableUriPermission` بلا `releasePersistableUriPermission` حين يخرج الملف من "الأخيرة"؛ أندرويد يحد المنح الدائمة (128، و512 على 11+) فتفشل لاحقًا بصمت ← أمر `release` يحرر ما يتجاوز RECENT_MAX
- [ ] **85** م1 · P2 · bug · src-tauri/gen/android/.../WaraqPlugin.kt `persist` · التنظيف يحذف ملفات `.part` لنسخ أخرى ما زالت تُكتب في خيوط متوازية ← احذف `.part` الأقدم من ساعة فقط
- [ ] **86** م1 · P2 · bug · src-tauri/gen/android/.../WaraqPlugin.kt `persist` · نسختان متزامنتان لنفس URI تكتبان نفس `.part` ← اسم مؤقت فريد (`File.createTempFile`) لكل نسخة
- [ ] **87** م1 · P2 · perf · src-tauri/gen/android/.../WaraqPlugin.kt `persist` · نسخة خاصة لكل ملف حتى 200MB × 20 = حتى 4GB في `filesDir` لا يمسحها "مسح الكاش" ← حد إجمالي (مثلًا 500MB) يحذف الأقدم
- [ ] **88** م1 · P2 · bug · src-tauri/gen/android/.../WaraqPlugin.kt `recentCopy` · النسخة الخاصة لا تُحدّث إن تغير الأصل فتُفتح نسخة قديمة دون تنبيه ← خزّن الحجم والتاريخ وأظهر أنها "نسخة محفوظة"
- [ ] **89** م1 · P2 · perf · src/files/docRef.ts `keepAccess` · `android_persist` يُستدعى لكل ملف مختار حتى ملفات التحويل، فينسخ ملفات كبيرة بلا داعٍ ← استدعه فقط عند الإضافة إلى "الأخيرة"
- [ ] **90** م1 · P2 · security · src-tauri/gen/android/.../WaraqPlugin.kt `saveToDownloads` · يقبل أي `path` وينسخه علنًا إلى Downloads ثم `src.delete()`؛ واجهة مخترقة تستطيع تسريب أو حذف ملفات التطبيق الخاصة ← اقبل فقط ملفات داخل `cacheDir/outputs`
- [ ] **91** م1 · P2 · security · src-tauri/gen/android/.../WaraqPlugin.kt `installApk` · يقبل أي مسار ← اقبل فقط `cacheDir/updates/*.apk`
- [ ] **92** م1 · P2 · bug · src-tauri/gen/android/.../WaraqPlugin.kt `saveToDownloads` · أندرويد 9 وأقدم يحفظ في `Android/data/<pkg>/files/Download/Waraq` (غير مرئي في Downloads ويُحذف مع إلغاء التثبيت) خلافًا لـ CLAUDE.md ← `WRITE_EXTERNAL_STORAGE` بـ `maxSdkVersion=28` والكتابة في Downloads العام
- [ ] **93** م1 · P2 · perf · src-tauri/gen/android/.../WaraqPlugin.kt `saveToDownloads` `displayName` · النسخ و`contentResolver.query` (قد يمر بالشبكة مع Drive) على خيط الاستدعاء (verify إن كان الخيط الرئيسي) ← Executor خلفي يحل `invoke` منه
- [ ] **94** م1 · P2 · bug · src-tauri/gen/android/.../WaraqPlugin.kt `saveToDownloads` · اسم طويل جدًا أو بمحارف ممنوعة يفشل في MediaStore ← نظّف الاسم وقصّه إلى 255 بايت
- [ ] **95** م3 · P3 · ux · src-tauri/gen/android/.../WaraqPlugin.kt `saveToDownloads` · `label` في أندرويد 9 مسار مطلق طويل وفي 10+ نسبي ← صيغة موحدة `Download/Waraq/<name>`
- [ ] **96** م1 · P2 · bug · src-tauri/gen/android/.../WaraqPlugin.kt `installApk` · `startActivity(ACTION_MANAGE_UNKNOWN_APP_SOURCES)` بلا try/catch؛ بعض الأجهزة المقيدة لا تملكه فيرمي ActivityNotFoundException ← التقطه وارجع إلى `ACTION_SECURITY_SETTINGS`
- [ ] **97** م3 · P3 · ux · src-tauri/gen/android/.../WaraqPlugin.kt `installApk` · لا تحقق مسبق من الحزمة وشهادة التوقيع (`getPackageArchiveInfo` + `GET_SIGNING_CERTIFICATES`) فيظهر "لم يتم تثبيت التطبيق" غامضًا ← أعد `bad-signature` برسالة واضحة
- [ ] **98** م1 · P2 · bug · src-tauri/gen/android/.../WaraqPlugin.kt `share` · `startActivity` بلا try/catch ولا `ClipData` صريح ← `clipData = ClipData.newRawUri(...)` والتقاط الاستثناء
- [ ] **99** م3 · P3 · feature · src-tauri/gen/android/.../WaraqPlugin.kt `share` · مشاركة ملف واحد فقط ← `ACTION_SEND_MULTIPLE` لنتائج دفعة تحويل
- [ ] **100** م2 · P3 · bug · src-tauri/gen/android/.../WaraqPlugin.kt `immersive` · الوضع الغامر يُفقد عند العودة من تطبيق آخر ← احفظ الحالة وأعد تطبيقها في `onResume`
- [ ] **101** م3 · P3 · quality · src-tauri/gen/android/.../WaraqPlugin.kt `persist` · `!!` على `openInputStream` ← `?: throw FileNotFoundException(...)`
- [ ] **102** م3 · P3 · quality · src-tauri/gen/android/.../WaraqPlugin.kt · رسائل الرفض نصوص حرة (`missing uri`, `no-app`, `install`) ← رموز ثابتة موحدة مع `toError` في native.ts
- [ ] **103** م1 · P2 · security · src-tauri/gen/android/app/src/main/res/xml/file_paths.xml · `external-path path="."` يكشف التخزين الخارجي كله و`cache-path "."` الكاش كله عبر FileProvider ← `external-files-path` لـ Download/Waraq و`cache-path` لـ updates/ وoutputs/ فقط
- [ ] **104** م2 · P2 · feature · src-tauri/gen/android/.../WaraqPlugin.kt · لا أمر لحذف النسخة الخاصة والمنح عند إزالة ملف من "الأخيرة" (خصوصية) ← أمر `forget(uri)` تستدعيه قائمة الأخيرة
- [ ] **105** م3 · P3 · feature · src-tauri/gen/android/.../WaraqPlugin.kt · لا "حفظ في مكان آخر" (`ACTION_CREATE_DOCUMENT`)؛ كل شيء يذهب إلى Download/Waraq ← خيار اختيار المكان عبر SAF

### A6 · بناء أندرويد وحجم APK والمظهر

- [ ] **106** م1 · P2 · security · src-tauri/gen/android/app/src/main/AndroidManifest.xml `<application>` · `allowBackup` غير مضبوط (افتراضي true) فتُرفع النسخ الخاصة للملفات والإعدادات إلى نسخ Google الاحتياطي ← `allowBackup="false"` أو `dataExtractionRules` تستثني `files/recent`
- [ ] **107** م1 · P2 · perf · src-tauri/gen/android/app/build.gradle.kts `release` · تقليص الموارد (`isShrinkResources`) غير مفعّل ← فعّله مع R8 (verify مع DSL في AGP 9)
- [ ] **108** م2 · P3 · perf · src-tauri/gen/android/app/build.gradle.kts dependencies · `com.google.android.material` لثيم Material3 فقط ← ثيم AppCompat DayNight وإزالة material (verify التبعيات العابرة)
- [ ] **109** م3 · P3 · quality · src-tauri/gen/android/app/build.gradle.kts dependencies · تبعيات قالب غير مستعملة (`espresso-core`, `androidx.test.ext:junit`) ← احذفها أو أضف اختبارات تستعملها
- [ ] **110** م3 · P3 · quality · src-tauri/gen/android/app/src/main/res/layout/activity_main.xml · تخطيط قالب "Hello World!" يشير إلى ConstraintLayout غير الموجودة وغير مستعمل ← احذفه
- [ ] **111** م3 · P3 · quality · src-tauri/gen/android/app/src/main/res/values/colors.xml · ألوان القالب purple/teal غير مستعملة ← احذفها
- [ ] **112** م3 · P3 · quality · src-tauri/gen/android/app/src/main/res/values-night/themes.xml · مطابق تمامًا لـ values/themes.xml ← احذفه أو اجعله يحمل الخلفية الداكنة فعلًا
- [ ] **113** م2 · P2 · ux · src-tauri/gen/android/app/src/main/res/values/themes.xml `Theme.waraq` · لا `windowBackground` ولا Splash Screen API فيظهر وميض فاتح قبل #0f1320 ← `windowSplashScreenBackground` و`windowBackground` بلون التطبيق مع `core-splashscreen`
- [ ] **114** م2 · P2 · ux · src-tauri/gen/android/.../MainActivity.kt `onCreate` · خلفية `#0f1320` وأشرطة نظام داكنة ثابتة حتى مع الثيم الفاتح ← أمر `android_system_bars(dark, color)` تستدعيه الواجهة عند تغيير الثيم
- [ ] **115** م3 · P3 · quality · src-tauri/gen/android/app/src/main/AndroidManifest.xml · `LEANBACK_LAUNCHER` و`leanback` بلا `android:banner` والتطبيق غير مصمم للتلفاز ← احذف دعم TV
- [ ] **116** م3 · P3 · feature · src-tauri/gen/android/app/src/main/AndroidManifest.xml · لا `enableOnBackInvokedCallback="true"` (الرجوع التنبئي، أندرويد 14+) ← فعّله فـ`OnBackPressedCallback` متوافق
- [ ] **117** م1 · P2 · build · src-tauri/gen/android/app/build.gradle.kts `signingConfigs` · غياب keystore.properties يبني APK إصدار غير موقّع بصمت ← افشل البناء عند `CI=true` بلا توقيع
- [ ] **118** م2 · P3 · build · src-tauri/gen/android/gradle.properties · `org.gradle.caching` غير مفعّل و`-Xmx2048m` قد لا يكفي R8 ← `org.gradle.caching=true` و`-Xmx4g`
- [ ] **119** م2 · P3 · build · src-tauri/gen/android/app/build.gradle.kts `android` · `ndkVersion` غير مثبّت وCI يأخذ `ANDROID_NDK_LATEST_HOME` ← ثبّت `ndkVersion` لبناء قابل للتكرار
- [ ] **120** م2 · P3 · build · src-tauri/gen/android/app/build.gradle.kts `compileOptions` · Java 1.8 ← 17 (verify التوافق مع minSdk 24 وdesugaring)
- [ ] **121** م3 · P3 · feature · src-tauri/gen/android/app/src/main/AndroidManifest.xml · لا `android:localeConfig` (لغة لكل تطبيق، أندرويد 13+) ← `locales_config.xml` بـ ar وen
- [ ] **122** م3 · P3 · ux · src-tauri/gen/android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml · لا طبقة `<monochrome>` للأيقونات حسب الثيم (أندرويد 13+) ← أضفها
- [ ] **123** م3 · P3 · ux · src-tauri/gen/android/app/src/main/res/values/strings.xml `app_name` · "Waraq" فقط بلا `values-ar` فاسم المشغّل لاتيني على هاتف عربي ← "ورق" في values-ar/strings.xml
- [ ] **124** م3 · P3 · quality · src-tauri/gen/android/app/proguard-rules.pro · ملف القالب كله تعليقات، ولا قاعدة keep لـ `PdfPrinter` (حزمة android.print) و`IncomingFiles` ← قواعد صريحة وتحقق من APK مصغّر (verify أن R8 لا يكسرها)

### A7 · التحديثات (update.rs, src/update/*)

- [ ] **125** م1 · P1 · ci · .github/workflows/release.yml `release` · الإصدار يُنشر علنًا (`releaseDraft: false`) وlatest.json يظهر عند انتهاء أول منصة، قبل إرفاق APK (حتى 40 دقيقة) وقبل ماك، فأندرويد يجد نسخة جديدة وتنزيلها 404 ← مسودة أولًا ثم job أخير ينشرها بعد نجاح الثلاثة
- [ ] **126** م1 · P2 · security · src-tauri/src/update.rs `android_download_update` · لا تحقق من هاش أو حجم APK (بقية #97) ← انشر `sha256` و`size` للـ APK في latest.json وتحقق قبل `rename`
- [ ] **127** م1 · P2 · bug · src-tauri/src/update.rs `android_download_update` · بلا `Content-Length` لا سقف للتنزيل ← أوقف عند 200MB
- [ ] **128** م1 · P2 · bug · src-tauri/src/update.rs `android_download_update` · نقرتان تبدآن تنزيلين يحذف كل منهما `updates/` للآخر ← حارس `AtomicBool` كما في office
- [ ] **129** م1 · P2 · bug · src-tauri/src/update.rs `android_download_update` · خطأ الشبكة يترك `download.part` ← احذفه في مسار الخطأ
- [ ] **130** م3 · P3 · ux · src-tauri/src/update.rs `android_download_update` · لا إلغاء ولا استئناف ← أمر إلغاء و`Range` للجزء الموجود
- [ ] **131** م3 · P3 · quality · src-tauri/src/update.rs `LATEST_JSON` · الرابط مكرر في tauri.conf.json وupdate.rs و`apk_url` و`apkUrl`/`RELEASES_URL` في src/update/native.ts ← مصدر واحد يقدمه Rust للواجهة
- [ ] **132** م1 · P2 · bug · src-tauri/src/update.rs `parse_latest` · لا تحقق من صيغة `version`؛ "1.0.0+build" تمر وتُعرض "تحديث متاح" ثم ترفضها `apk_url` ← طبّق قاعدة `apk_url` (أو semver) داخل `parse_latest`
- [ ] **133** م2 · P3 · bug · src-tauri/src/update.rs `parse_latest` · `notes` بلا حد طول ← قصّها (مثلًا 4KB) مع رابط الإصدار
- [ ] **134** م3 · P3 · ux · src-tauri/src/update.rs `latest_release` · كل الأخطاء (404، 500، DNS) تصبح "network" ← فرّق `http-<code>` عن انقطاع الشبكة
- [ ] **135** م2 · P2 · ux · src/update/native.ts `checkForUpdate` (Android `install`) · فشل التنزيل يفتح المتصفح بصمت ويعود "available" بلا رسالة ← أعد خطأ `download` تعرضه الواجهة مع زر "افتح في المتصفح"
- [ ] **136** م2 · P3 · perf · src/update/native.ts `checkForUpdate` · `apk` محفوظ داخل `Found` فقط؛ فحص جديد يعيد تنزيل APK كامل موجود في الكاش ← أمر `cached_update(version)` يعيد المسار إن كان الملف كاملًا
- [ ] **137** م3 · P3 · ux · src/update/native.ts `checkForUpdate` · `check()` على سطح المكتب بلا مهلة فقد يعلق "جارٍ الفحص" ← `check({ timeout: 20000 })`
- [ ] **138** م1 · P2 · bug · src/update/native.ts `install` (desktop) · `installMode: passive` على ويندوز يغلق التطبيق أثناء التثبيت فيضيع تحويل جارٍ أو تعديل غير محفوظ ← امنع التثبيت أثناء الطابور/التعديل أو اطلب تأكيدًا واحفظ المسودة
- [ ] **139** م3 · P3 · quality · src/update/useUpdates.ts `useUpdates` · التعليق يقول "daily automatic check" والكود كل ساعة (`AUTO_CHECK_EVERY`) ← صحح التعليق
- [ ] **140** م3 · P3 · feature · src/update/useUpdates.ts · لا "ما الجديد" بعد التحديث (بقية #94) ← احفظ آخر نسخة عُرضت ملاحظاتها واعرضها مرة
- [ ] **141** م2 · P3 · security · src-tauri/tauri.conf.json `plugins.updater.pubkey` · لا خطة موثقة لتدوير مفتاح minisign إن فُقد أو تسرّب ← وثّق الإجراء (نسخة وسيطة موقعة بالقديم تحمل المفتاح الجديد)
- [ ] **142** م3 · P3 · ux · src/update/native.ts `install` (desktop) · التقدم يُحسب فقط حين يرسل الخادم `contentLength`؛ وإلا يبقى شريطًا بلا نسبة ولا حجم ← اعرض الميغابايتات المنزلة

### A8 · الأمان: الصلاحيات وCSP ونطاق الأوامر

- [ ] **143** م1 · P2 · security · src-tauri/capabilities/default.json `opener:allow-open-url` · `https://*` و`http://*` تجعل الإدخالات المحددة بلا قيمة و`http` غير مشفر (بقية #99) ← أمر Rust `open_link` يعرض الرابط للتأكيد ويقبل https/mailto فقط، ثم ضيّق القائمة
- [ ] **144** م1 · P2 · security · src-tauri/capabilities/default.json `core:default` · يمنح كل الأوامر الافتراضية لـ window/webview/menu/tray/image/resources ← الأذونات المستعملة فعلًا فقط (event, path, app version, set-fullscreen…)
- [ ] **145** م1 · P2 · security · src-tauri/capabilities/default.json `fs:allow-read-file` · بلا نطاق ويشمل سطح المكتب حيث لا يُستعمل ← capability بـ `platforms:["android"]` (يكمل بند REVIEW-TODO عن plugin-fs)
- [ ] **146** م1 · P2 · security · src-tauri/build.rs `tauri_build::build` · أوامر التطبيق المخصصة بلا app manifest فهي مسموحة لكل نافذة بما فيها `print-*` ← `Attributes::app_manifest(AppManifest::new().commands(...))` ومنحها للنافذة main فقط (verify)
- [ ] **147** م1 · P2 · security · src-tauri/src/files.rs `read_file` `save_output` · قراءة وكتابة أي مسار متجاوزةً نطاق fs (بقية #18) ← نطاق مسارات مملوء من الحوار والسحب وargv ومجلد الحفظ مع `tauri-plugin-persisted-scope`
- [ ] **148** م1 · P2 · security · src-tauri/tauri.conf.json `app.security.csp` · لا `object-src 'none'` ولا `base-uri 'none'` ولا `form-action 'none'` ولا `frame-src 'none'` ← أضفها
- [ ] **149** م2 · P3 · security · src-tauri/tauri.conf.json `app.security` · `freezePrototype` غير مفعّل ← فعّله واختبر pdf.js بعده
- [ ] **150** م2 · P3 · security · src-tauri/tauri.conf.json `app.security.devCsp` · لا CSP في التطوير فتظهر أخطاء CSP في الإصدار فقط ← `devCsp` مماثل مع ws://localhost:1421
- [ ] **151** م2 · P3 · security · src-tauri/tauri.conf.json `app.security.csp` · `ipc:` و`http://ipc.localhost` في `default-src` بلا حاجة (موجودة في connect-src) ← احذفها من default-src
- [ ] **152** م1 · P2 · security · src-tauri/src/files.rs `reveal_output` · يقبل أي مسار بخلاف `open_output` ← طبّق نفس الفحص (`is_file` ونطاق المسارات)
- [ ] **153** م1 · P2 · security · src-tauri/src/lib.rs `run` · النافذة الرئيسية لا تمنع التنقل إلى أصل خارجي (رابط في PDF أو HTML محوّل) ← `on_navigation` يسمح فقط بأصل التطبيق وdevUrl ويرفض الباقي
- [ ] **154** م2 · P3 · security · src-tauri/src/lib.rs `generate_handler!` · أوامر `android_*` مسجلة على سطح المكتب (تعيد unsupported) فتوسع السطح ← سجّلها تحت `#[cfg(target_os = "android")]`
- [ ] **155** م2 · P3 · security · src-tauri/src/launch.rs `selftest_dir` · مسجل في بناء الإصدار أيضًا ← سجّله تحت `#[cfg(debug_assertions)]`
- [ ] **156** م3 · P3 · quality · src-tauri/capabilities/updater.json `platforms` · تحوي linux ولا بناء لينكس ← احذفها
- [ ] **157** م1 · P2 · security · .git/info/exclude · ملف docx شخصي في جذر المستودع العام مستثنى محليًا فقط؛ استنساخ أو worktree آخر لا يحميه من `git add -A` ← انقله خارج المستودع
- [ ] **158** م1 · P2 · security · .github/workflows/release.yml `check` · لا فحص يمنع دفع `*.keystore` أو `*.jks` أو `keystore.properties` أو `*.key` ← خطوة `git ls-files` تفشل إن وجدتها (دون لمس .gitignore إلا بإذن)
- [ ] **159** م2 · P3 · security · src-tauri/Cargo.toml `tauri` features · لا فحص يضمن أن ميزة `devtools` لا تُفعّل في الإصدار ← خطوة CI تتحقق من `features` وتعليق في Cargo.toml

### A9 · Cargo والأداء وnpm وVite وأدوات الفحص

- [ ] **160** م1 · P2 · perf · src-tauri/Cargo.toml `[profile.release]` · غير موجود ← `lto = true`, `codegen-units = 1`, `opt-level = "s"`, `strip = true`, `panic = "abort"` وقِس حجم المثبت وAPK قبل وبعد
- [ ] **161** م2 · P3 · perf · src-tauri/Cargo.toml `[profile.dev.package."*"]` · التبعيات بلا تحسين في التطوير ← `opt-level = 2` للتبعيات يسرّع `tauri dev`
- [ ] **162** م2 · P3 · build · src-tauri/Cargo.toml `crate-type` · `staticlib` لـ iOS فقط ولا بناء iOS ← احذفه لتسريع البناء (verify)
- [ ] **163** م2 · P3 · build · src-tauri/Cargo.toml `sha2` · يُبنى لكل المنصات ويُستعمل في office.rs (ويندوز) فقط ← انقله إلى `[target.'cfg(windows)'.dependencies]`
- [ ] **164** م2 · P3 · build · src-tauri/Cargo.toml `ureq = "2"` · ureq 2 في وضع صيانة ويجر `webpki-roots 0.26` مكررًا مع 1.0 (cargo tree -d) ← ureq 3
- [ ] **165** م2 · P3 · build · src-tauri/Cargo.toml `webview2-com` `windows-core` · يجب أن تطابق نسخ wry (0.39/0.62 اليوم) وإلا تُبنى مرتين وتفشل الأنواع عند ترقية tauri ← تعليق يربطها بـ wry وفحص `cargo tree -d -i webview2-com` في CI
- [ ] **166** م2 · P3 · build · src-tauri · لا `rust-toolchain.toml` (edition 2024 تحتاج 1.85+) ← ثبّت النسخة
- [ ] **167** م3 · P3 · quality · src-tauri · لا `cargo clippy -- -D warnings` ولا `cargo fmt --check` ← أضفهما محليًا وفي CI
- [ ] **168** م1 · P2 · build · package.json `pdf-lib` · في devDependencies لكنه مستورد في `src/` وقت التشغيل، و`npm audit --omit=dev` يتجاهله ← انقله إلى dependencies
- [ ] **169** م1 · P2 · security · package.json `pdf-lib@1.17.1` · غير مُصان منذ 2021 والمشروع يستعمل الفرع المُصان `@cantoo/pdf-lib` للـ fixtures ← قيّم الانتقال إليه في التطبيق
- [ ] **170** م1 · P2 · security · package-lock.json `cross-spawn` `minimatch` · `npm audit` يُظهر ثغرة حرجة (cross-spawn: حقن أوامر على ويندوز) وأخرى منخفضة في تبعيات التطوير ← `npm audit fix` وتحديث القفل
- [ ] **171** م1 · P2 · build · vite.config.ts `build.target` · غير محدد فيستهدف متصفحات حديثة بينما المشروع يدعم WebView أندرويد قديمة (minSdk 24) وWKWebView ماك ← `build.target` حسب `TAURI_ENV_PLATFORM` (verify أقدم WebView مدعومة)
- [ ] **172** م2 · P3 · build · vite.config.ts · لا `envPrefix: ["VITE_", "TAURI_ENV_"]` ولا `sourcemap` لبناء debug ← أضفهما حسب `TAURI_ENV_DEBUG`
- [ ] **173** م2 · P3 · build · vite.config.ts `commit` · لا علامة للشجرة المعدلة ← `git describe --always --dirty`
- [ ] **174** م2 · P3 · build · src-tauri/tauri.conf.json `bundle.macOS.minimumSystemVersion` · غير محدد (10.13 افتراضيًا) والواجهة تحتاج WebKit حديثًا ← حدده (مثلًا 11.0)
- [ ] **175** م2 · P3 · build · src-tauri/tauri.conf.json `bundle` · لا `publisher` ولا `copyright` ولا `category` ولا `homepage` ← أضفها (تظهر في المثبّت وخصائص الملف)
- [ ] **176** م1 · P2 · perf · src-tauri/tauri.conf.json `bundle.targets` · `"all"` يبني NSIS وMSI معًا على ويندوز (ضعف الوقت وملفات مكررة) ← `["nsis"]` لويندوز و`["app","dmg"]` لماك
- [ ] **177** م2 · P2 · ux · src-tauri/tauri.conf.json `app.windows[0]` · لا `backgroundColor` فيظهر وميض أبيض قبل تحميل الواجهة في الوضع الداكن ← `backgroundColor` بلون الخلفية أو `visible:false` ثم `show()` بعد أول رسم
- [ ] **178** م3 · P3 · feature · src-tauri/tauri.conf.json `app.windows` · حجم النافذة وموضعها لا يُحفظان بين التشغيلات ← `tauri-plugin-window-state`
- [ ] **179** م2 · P3 · build · tsconfig.json `types` · `node` ضمن أنواع كود الواجهة فيسمح باستعمال Buffer/process بلا خطأ ← tsconfig منفصل للاختبارات والسكربتات
- [ ] **180** م2 · P3 · build · eslint.config.js `files` · لا يفحص `scripts/*.mjs` و`vite.config.ts` ← أضف `**/*.{js,mjs}` بقواعد Node
- [ ] **181** م2 · P3 · build · package.json `build` · `tsc && vite build` يفحص `tests/` أيضًا في كل بناء tauri ← `tsc -p tsconfig.app.json`
- [ ] **182** م2 · P3 · perf · scripts/copy-pdfjs-assets.mjs · يحذف وينسخ كل `cmaps` و`standard_fonts` و`wasm` في كل dev/build ← انسخ عند تغير نسخة pdfjs فقط وقِس حجم ما يُشحن

### A10 · CI والإصدار (release.yml, build-macos.yml, release.mjs)

- [ ] **183** م1 · P2 · ci · .github/workflows/release.yml `check` · لا `cargo test` رغم أن تعريف الإنجاز يطلبه ← job على windows-latest يشغّل `cargo test` (office وprint مشروطة بويندوز)
- [ ] **184** م1 · P2 · ci · .github/workflows/release.yml `release` `android` · Node 22 في check وNode 20 في release وandroid وbuild-macos (pdf.js يحتاج 22) ← وحّد عبر `.nvmrc` و`node-version-file`
- [ ] **185** م1 · P2 · ci · .github/workflows/release.yml · لا `concurrency`؛ دفعتان متتاليتان تبنيان إصدارين متسابقين ← `concurrency: { group: release, cancel-in-progress: false }`
- [ ] **186** م1 · P2 · security · .github/workflows/release.yml · الأفعال مثبتة بوسوم متحركة (`tauri-action@v0`, `rust-cache@v2`) مع `contents: write` والأسرار ← ثبّت بـ SHA الالتزام وDependabot للأفعال
- [ ] **187** م2 · P3 · security · .github/workflows/release.yml `permissions` · `contents: write` لكل الملف حتى لـ check ← `read` افتراضيًا و`write` في jobs النشر فقط
- [ ] **188** م1 · P2 · ci · .github/workflows/release.yml `android` · يستطلع 40 دقيقة بالتوازي؛ إن فشل سطح المكتب يفشل بعد 40 دقيقة ← `needs: release` أو رفع إلى مسودة ينشئها job أول
- [ ] **189** م1 · P2 · ci · .github/workflows/release.yml `android` · لا تحقق من شهادة توقيع APK قبل الرفع؛ سر خاطئ ينشر APK لا يُثبت فوق القديم ← `apksigner verify --print-certs` ومقارنة SHA-256 ببصمة مثبتة (ليست سرًا)
- [ ] **190** م2 · P3 · security · .github/workflows/release.yml `android` · ملف keystore وkeystore.properties يبقيان على القرص طوال الـ job ← خطوة `if: always()` تحذفهما
- [ ] **191** م2 · P3 · ci · .github/workflows/release.yml `check` · `npm ci` بلا كاش ← `cache: npm`
- [ ] **192** م2 · P3 · ci · .github/workflows/release.yml `check` · لا `npm audit --omit=dev` ولا `cargo audit` (بقية #92) ← أضفهما غير مانعين أولًا
- [ ] **193** م2 · P3 · ci · .github/workflows/release.yml `release` · لا `SHA256SUMS` للمثبتات وAPK ← خطوة تولّد الهاشات وترفعها
- [ ] **194** م2 · P3 · ci · .github/workflows/release.yml `dtolnay/rust-toolchain@stable` · نسخة Rust غير مثبتة ← مع rust-toolchain.toml
- [ ] **195** م2 · P3 · ci · .github/workflows/release.yml `on.push` · `paths` مع `tags` في نفس الحدث قد يمنع تشغيل الوسم اليدوي (verify) ← افصل مشغّل الوسوم
- [ ] **196** م2 · P3 · ci · .github/workflows/release.yml `releaseBody` · نص إنجليزي ثابت يظهر في نافذة التحديث بدل ملاحظات حقيقية ← ولّد الملاحظات من رسائل الالتزامات منذ الوسم السابق
- [ ] **197** م2 · P3 · ci · .github/workflows/build-macos.yml · مكرر لـ job ماك في release.yml (بند REVIEW-TODO) ← احذفه أو اجعله `workflow_call`
- [ ] **198** م1 · P2 · build · src-tauri/tauri.conf.json `bundle.macOS.signingIdentity` · غير محدد؛ بلا توقيع ad-hoc قد يظهر "التطبيق تالف" على Apple Silicon بدل "فتح" بزر يمين (verify) ← `"signingIdentity": "-"`
- [ ] **199** م2 · P3 · ci · .github/workflows/release.yml `android` · APK شامل لـ aarch64 وarmv7 بلا x86_64 (Chromebook، محاكي) ← أضف x86_64 أو ارفع APK لكل ABI
- [ ] **200** م1 · P2 · build · scripts/release.mjs · لا يشغّل tsc وlint وtest قبل الدفع (بند REVIEW-TODO) ← شغّلها مع `--skip-checks` اختياري
- [ ] **201** م2 · P3 · bug · scripts/release.mjs `nextVersion` · نسخة حالية بلاحقة (`0.4.0-beta.1`) تعطي NaN ← حلّل semver كاملًا أو ارفض بوضوح
- [ ] **202** م2 · P3 · bug · scripts/release.mjs · إن فشل `git push` (سبقه دفع آخر) يبقى التزام إصدار محلي يتيم ← عند الفشل `git reset --soft HEAD~1` مع رسالة
- [ ] **203** م2 · P3 · ci · .github/workflows/release.yml · لا فحص بعد النشر أن latest.json يحوي windows-x86_64 وdarwin-aarch64 وdarwin-x86_64 وأن رابط APK يعيد 200 ← خطوة smoke أخيرة
- [ ] **204** م2 · P3 · ci · .github/workflows · لا CI على الدفعات العادية (فقط عند تغيير tauri.conf) فتظهر الأخطاء عند الإصدار ← `ci.yml` خفيف (tsc/lint/test/cargo test) على كل دفع
- [ ] **205** م2 · P3 · ci · .github/workflows/release.yml `release` · لا `timeout-minutes` ولا إعادة تلقائية عند "not acquired by Runner" على macos-15 ← أضفهما

### A11 · الاختبارات الناقصة (Rust, Kotlin, JS)

- [ ] **206** م1 · P2 · test · tests/docRef.test.ts `folderOf` · لا اختبار لجذر القرص `C:\a.pdf` ولا UNC `\\srv\share\a.pdf` ولا `/a.pdf` ← أضفها مع الإصلاح
- [ ] **207** م1 · P2 · test · tests/docRef.test.ts `docName` · لا اختبار لاسم سطح مكتب يحوي `%` أو `:` ← أضفه
- [ ] **208** م1 · P2 · test · src-tauri/src/files.rs `body_bytes` · بلا اختبار (مصفوفة، كائن بفجوة، قيم أكبر من 255) ← أضفه
- [ ] **209** م1 · P2 · test · src-tauri/src/files.rs `remove_temp_dir` · غير مختبر لأنه يحتاج AppHandle ← استخرج `is_scratch_dir(base, dir)` نقية واختبرها
- [ ] **210** م3 · P3 · test · src-tauri/src/files.rs `write_new` · لا اختبار لحذف الجزئي عند فشل الكتابة ولا لاسم "" و"." ← أضفها
- [ ] **211** م1 · P2 · test · src-tauri/src/launch.rs `pick_pdf_arg` · لا اختبار لوسيط غير Unicode ولا لمسار نسبي مع cwd ← أضفها بعد الإصلاح
- [ ] **212** م1 · P2 · test · src-tauri/src/update.rs `parse_latest` · لا اختبار لـ "1.0.0+meta" ولا لـ version رقمي لا نصي ولا لملاحظات طويلة ← أضفها
- [ ] **213** م1 · P2 · test · src-tauri/src/office.rs `install` · منطق التنزيل والتحقق مربوط بـ ureq فلا اختبار لهاش خاطئ وحذف الـ msi ← افصله بقارئ مُحقن واختبره
- [ ] **214** م3 · P3 · test · src-tauri/src/office.rs `extract` · سطر `raw_arg` (اقتباس مسار بمسافات وعربية) غير مختبر ← استخرج بناءه إلى دالة واختبرها
- [ ] **215** م1 · P2 · test · src-tauri/src/print.rs · لا اختبار لحارس المرة الواحدة ولا لرفض المسارات خارج work (بند REVIEW-TODO) ← استخرج `validate_print_paths` واختبرها
- [ ] **216** م1 · P2 · test · src-tauri/gen/android/.../IncomingFiles.kt · بلا اختبارات (VIEW/SEND/SEND_MULTIPLE/ClipData/QUEUED) ← اختبارات JVM بـ Robolectric
- [ ] **217** م3 · P3 · test · src-tauri/gen/android/.../WaraqPlugin.kt `copyName` · لا اختبار للثبات وطول 32 ← اختبار JVM
- [ ] **218** م1 · P2 · test · tests/convert/native.test.ts `toError` · لا ضمان أن كل رمز يصدره Rust أو Kotlin له رسالة i18n ← قائمة رموز مشتركة واختبار يطابقها مع i18n
- [ ] **219** م3 · P3 · test · scripts/release.mjs `nextVersion` · بلا اختبار، وأنماط الاستبدال غير مختبرة على ملفات CRLF ← صدّر الدوال واختبرها بـ vitest
- [ ] **220** م3 · P3 · test · tests/updates.test.ts `isNewer` · لا حالات "0.3.10" مقابل "0.3.9" و"rc.10" مقابل "rc.9" والفراغات ← أضفها

## B · الواجهة العامة والتصميم والترجمة (App, shell, ui, styles, i18n, files, update)


### B1 · App.tsx: فتح الملفات والتوجيه (أخطاء)

- [ ] **221** م1 · P2 · bug · src/App.tsx `ErrorBoundary onHome` · إذا انهارت الرئيسية نفسها فزر «العودة إلى الرئيسية» لا يفعل شيئًا لأن resetKey يبقى "home" فتعلق الشاشة على رسالة الانهيار ← عدّاد resetSeq يزيد مع كل onHome ويدخل في resetKey، أو أعد ضبط الخطأ داخل onHome مباشرة
- [ ] **222** م1 · P2 · bug · src/App.tsx `onHome={() => setRoute("home")}` · يتجاوز `go` بعد انهيار المحرّر فلا يُمسح `edit` (تبقى نسخة الملف في الذاكرة) ← استعمل go("home") مع setEdit(null)
- [ ] **223** م1 · P2 · bug · src/App.tsx `editDocument` · لا حارس تسلسل: نقرتا «تعديل» سريعتان على ملفين قد تفتحان الأبطأ أخيرًا ← عدّاد editSeq وتجاهل النتيجة القديمة كما في openDocument
- [ ] **224** م2 · P2 · ux · src/App.tsx `editDocument` · قراءة ملف كبير وloadPdf تمر بلا أي مؤشر انتظار (لا يُضبط opening) فيبدو أن النقرة لم تفعل شيئًا ← اضبط setOpening/openingName حول القراءة والتحميل
- [ ] **225** م1 · P2 · bug · src/App.tsx `EditorScreen key={edit.src.name + edit.src.bytes.length}` · ملفان بالاسم والحجم نفسيهما لا يعيدان تركيب المحرّر فتبقى حالة الملف السابق ← أضف id متزايدًا إلى edit واستعمله مفتاحًا
- [ ] **226** م1 · P2 · bug · src/App.tsx `openDocument` → `go("reader")` · فتح ملف (فتح باستخدام/سحب) أثناء المحرّر بتعديلات: يُستبدل open ويُتلف المستند السابق قبل جواب سؤال المغادرة، فإن اختار «متابعة التعديل» صار القارئ على ملف آخر (verify) ← اسأل leaveGuard أولًا ثم setOpen وتدمير prev
- [ ] **227** م1 · P2 · bug · src/App.tsx `onShare` · `showToast(String(e))` يعرض خطأ Rust الخام بالإنجليزية للمستخدم ← اعرض t.actionFailed واكتب e في console
- [ ] **228** م1 · P2 · bug · src/App.tsx `PasswordPrompt name={displayName(locked.ref)}` · على أندرويد مع URI معتم يظهر "Document.pdf" بدل اسم الملف لأن resolveName لم يُستدعَ ← احفظ الاسم المحلول داخل locked عند خطأ كلمة المرور
- [ ] **229** م1 · P2 · bug · src/App.tsx `openDocument` (file-missing) · يحذف الملف من الأخيرة بصمت بلا تراجع (قرص خارجي غير موصول مثلًا) ← toast مع «تراجع» يستدعي recentStore.restore
- [ ] **230** م2 · P2 · ux · src/App.tsx `handleFiles` · سحب عدة ملفات PDF إلى الرئيسية يرسلها دائمًا إلى طابور التحويل ← إن كانت كلها PDF اعرض اختيارًا: فتح الأول، دمجها، تحويلها
- [ ] **231** م2 · P2 · ux · src/App.tsx `onDragDropEvent` · السحب فوق القارئ أو الأدوات أو المحرّر بلا أي إشارة (dragOver تعرضه الرئيسية والتحويل فقط) ← طبقة إفلات عامة في Layout تظهر على كل الشاشات
- [ ] **232** م2 · P3 · bug · src/App.tsx `showToast` (`key={toast}`) · رسالة مطابقة للسابقة لا تُعاد حركتها ولا يُعاد مؤقتها فيبدو خطآن متتاليان واحدًا ← عدّاد toastId في المفتاح
- [ ] **233** م2 · P3 · bug · src/App.tsx `listen("open-file")` · الاشتراك غير متزامن، فملف من تشغيل ثانٍ يصل قبل اكتمال التسجيل قد يضيع (verify) ← طابور في Rust يسحبه JS كما في android_incoming
- [ ] **234** م2 · P3 · bug · src/App.tsx theme effect `onOs` · مستمع تغيّر ثيم النظام يُسجَّل حتى حين يكون الاختيار light/dark ← سجّله فقط عند theme === "system"
- [ ] **235** م2 · P3 · bug · src/App.tsx `refreshRecent` · `.catch(() => {})` يبتلع فشل قراءة القائمة فتظهر «لا توجد ملفات حديثة» كذبًا ← اعرض t.recentFailed مرة واحدة
- [ ] **236** م2 · P3 · bug · src/App.tsx `document.title` · يبقى اسم الملف في عنوان النافذة بعد مغادرة القارئ إلى الأدوات أو الإعدادات ← الاسم فقط حين route === "reader"
- [ ] **237** م2 · P3 · bug · src/App.tsx `onClose` · `refreshRecent()` قد يسبق حفظ آخر صفحة (onPageChange عند تفكيك القارئ) فتظهر صفحة قديمة في الأخيرة (verify) ← حدّث العنصر محليًا أو بعد setLastPage
- [ ] **238** م3 · P3 · ux · src/App.tsx `onConvert` (ReaderScreen) · «تحويل هذا الملف» ينقل إلى التحويل بلا طريق واضح للعودة إلى القارئ ← toast بزر «العودة إلى القارئ»
- [ ] **239** م2 · P3 · bug · src/App.tsx `useBack(route !== "home" …)` · الرجوع من قارئ فُتح من التحويل أو الأدوات يذهب إلى الرئيسية لا إلى الشاشة السابقة ← احفظ المسار السابق وارجع إليه

### B2 · App.tsx والإقلاع: البنية والأداء

- [ ] **240** م1 · P2 · perf · src/App.tsx imports `ReaderScreen`, `ConvertScreen` · مستوردان بشكل ثابت فيدخل القارئ وpdf.js والتحويل في الحزمة الأولى قبل رسم الرئيسية ← lazy() لهما مثل EditorScreen
- [ ] **241** م1 · P2 · perf · src/main.tsx `import "./pdf/pdfjs"` · تهيئة pdf.js عند الإقلاع قبل الحاجة إليه ← انقلها إلى openPdf عند أول فتح
- [ ] **242** م1 · P2 · perf · src/main.tsx `@fontsource/ibm-plex-sans-arabic/{400,600,700}.css` · كل وزن يجلب كل المجموعات (cyrillic, latin-ext…) إلى الحزمة ← استورد ملفات arabic-*.css وlatin-*.css فقط
- [ ] **243** م1 · P2 · quality · src/App.tsx `App` (570 سطرًا) · مكوّن واحد يجمع الفتح والسحب والملفات الواردة والأخيرة والرسائل ← افصل useOpenDocument وuseIncomingFiles وuseRecent وuseToast في hooks قابلة للاختبار
- [ ] **244** م1 · P2 · quality · src/App.tsx toast state · ثلاث حالات (toast, toastUndo, toastSaid) وتأثير لتصفير Undo ← حالة واحدة {id, msg, kind, undo} عبر useReducer
- [ ] **245** م3 · P3 · quality · src/App.tsx `opening`/`openingName` · تأثير useEffect لتصفير الاسم بدل اشتقاقه ← كائن واحد {seq, name} أو null
- [ ] **246** م3 · P3 · quality · src/App.tsx `inTauri` · الفحص `"__TAURI_INTERNALS__" in window` منسوخ في App وkv.ts وnative.ts وLayout.tsx وback.ts ← دالة inTauri() واحدة في src/platform.ts
- [ ] **247** م3 · P3 · quality · src/App.tsx `__waraqQueue` · يُسند إلى window في كل render ← useEffect مرة واحدة
- [ ] **248** م3 · P3 · quality · src/App.tsx `canOpen={(() => {…})()}` · IIFE داخل JSX ← useMemo أو دالة canOpenAsPdf(name)
- [ ] **249** م3 · P3 · quality · src/App.tsx `onShare` cast `(open.ref as { uri: string })` · تحويل نوع يدوي ← ضيّق بمتغير محلي `const r = open.ref` ثم `r.kind === "uri"`
- [ ] **250** م2 · P3 · perf · src/App.tsx props to Layout (`onTheme`, `onGetOffice`, `updates`) · كائنات ودوال جديدة كل render فتُعاد رسم Layout كاملة ← useCallback، وuseMemo لكائن useUpdates
- [ ] **251** م2 · P3 · perf · src/App.tsx `recent={<RecentList …/>}` · onOpen/onRemove تُنشأ كل render ← useCallback مع React.memo على RecentList
- [ ] **252** م3 · P3 · quality · src/App.tsx `errorText` · خريطة الرموز تُبنى في كل استدعاء ← ثابت على مستوى الوحدة
- [ ] **253** م3 · P3 · quality · src/App.tsx JSX داخل ErrorBoundary/Suspense · المسافات البادئة مسطّحة فيصعب تتبّع الشجرة ← نسّق الملف (prettier)
- [ ] **254** م3 · P3 · ux · src/App.tsx `Suspense fallback` `.screen-skeleton` · نفس هيكل القائمة يظهر للمحرّر والأدوات ولا يشبههما ← هيكل خاص بكل مسار
- [ ] **255** م3 · P3 · quality · src/main.tsx · تعليق «Development only: WARAQ_SELFTEST» موضوع فوق مستمع wheel لا فوق سطر devSelftest ← انقله إلى مكانه
- [ ] **256** م2 · P3 · a11y · src/main.tsx keydown Ctrl+0/+/- · منع التكبير في كل الشاشات بلا بديل لتكبير الواجهة (الرئيسية والإعدادات) ← إعداد «حجم الواجهة» يغيّر حجم خط :root

### B3 · Layout والإعدادات والتنقل

- [ ] **257** م1 · P2 · a11y · src/shell/Layout.tsx settings sheet · لا ينتقل التركيز إلى الورقة عند فتحها فلا يعمل حبس Tab (onKeyDown على صندوق Presence لا يُطلق والتركيز خارجه) ← ركّز عنوان الورقة (tabIndex=-1) أو زر الإغلاق عند الفتح
- [ ] **258** م1 · P2 · a11y · src/shell/Layout.tsx `.shell` · خلف الإعدادات تبقى .sidebar و.content و.tabbar قابلة للتركيز والقراءة ← `inert` عليها ما دام حوار modal مفتوحًا
- [ ] **259** م2 · P2 · ux · src/shell/Layout.tsx `Prefs` · الإعدادات قائمة طويلة واحدة بلا عناوين أقسام ← أقسام بعناوين h3: المظهر واللغة، القراءة، التحويل، التحديثات، حول
- [ ] **260** م1 · P2 · a11y · src/shell/Layout.tsx `.segmented` (اللغة والمظهر) · لا role="group" ولا aria-labelledby يربطها بـspan.field-label ← id للتسمية وrole="group"
- [ ] **261** م1 · P2 · a11y · src/shell/Layout.tsx `<nav>` (sidebar و tabbar) · عنصرا nav بلا aria-label فلا يتميّز المعلم ← aria-label بنص جديد t.mainNav بالعربية والإنجليزية
- [ ] **262** م2 · P2 · ux · src/shell/Layout.tsx Escape `window.addEventListener("keydown")` · يغلق الإعدادات حتى إن كان حوار آخر فوقها أو التركيز في حقل ← onKeyDown على الورقة نفسها بدل window
- [ ] **263** م1 · P2 · quality · src/shell/Layout.tsx `folded`/`toggleFold` · يقرأ ويكتب localStorage مباشرة متجاوزًا prefs.ts ← loadSidebarFolded/saveSidebarFolded في prefs.ts
- [ ] **264** م2 · P3 · bug · src/shell/Layout.tsx `fold-toggle` `.nav-label` · النص الظاهر دائمًا «طيّ الشريط الجانبي» حتى حين يكون مطويًا ← بدّل النص حسب folded
- [ ] **265** م2 · P3 · a11y · src/shell/Layout.tsx nav buttons `aria-label={i.label}` · تكرار للنص الظاهر ← aria-label فقط في وضع rail حين يختفي النص
- [ ] **266** م2 · P3 · a11y · src/shell/Layout.tsx `.badge-dot aria-label` · aria-label على span بلا role يُتجاهل ومكرّر مع aria-label الزر ← aria-hidden للنقطة
- [ ] **267** م3 · P3 · ux · src/shell/Layout.tsx `UpdatePrompt` · لا زر إغلاق ولا Escape ← Escape يساوي «لاحقًا»
- [ ] **268** م2 · P3 · a11y · src/shell/Layout.tsx `UpdatePrompt role="dialog"` · حوار غير modal بلا تركيز ولا aria-describedby ← role="region" مع aria-labelledby وaria-describedby
- [ ] **269** م3 · P3 · ux · src/shell/Layout.tsx `autoRail` · في القارئ والمحرّر يختفي زر الطي فلا يمكن توسيع الشريط يدويًا ← أبقِ زر التوسيع (يفتح الشريط طبقة فوق المحتوى)
- [ ] **270** م3 · P3 · ux · src/shell/Layout.tsx Report button · يفتح GitHub (حساب واتصال) ولا بديل ← زر «نسخ تفاصيل الإصدار والنظام» إلى الحافظة
- [ ] **271** م3 · P3 · ux · src/shell/Layout.tsx About · لا رقم إصدار ولا رابط المستودع والترخيص في «حول» (الإصدار في قسم التحديثات فقط) ← أضفها
- [ ] **272** م3 · P3 · quality · src/shell/Layout.tsx `UpdateSection` `status` · سلسلة ternary من سبعة مستويات ← دالة statusText(s, t) بـswitch
- [ ] **273** م3 · P3 · ux · src/shell/Layout.tsx tabbar · تبويب «الإعدادات» دائم في شريط الهاتف رغم أنه ورقة، ومع القارئ تصبح خمسة تبويبات ضيقة ← أيقونة إعدادات في رأس الرئيسية وتبويب أقل
- [ ] **274** م3 · P3 · ux · src/shell/Home.tsx `quick` · «تحويل ملفات» يكرّر تبويب التحويل (بقية من REVIEW-TODO) ← استبدله بتقسيم أو ترتيب الصفحات
- [ ] **275** م3 · P3 · design · src/shell/Layout.tsx `Wrench` / `Settings` · أيقونتا الأدوات والإعدادات متقاربتان معنًى (بقية من REVIEW-TODO) ← أيقونة LayoutGrid للأدوات
- [ ] **276** م3 · P3 · quality · src/shell/Layout.tsx `navIndex`/`tabOrder`/`tabIndex` · ترتيبان مختلفان للتبويبات في الشريطين يُحسبان في المكوّن ← دالة نقية navOrder() مع اختبار

### B4 · التحديثات (src/update)

- [ ] **277** م1 · P2 · bug · src/update/useUpdates.ts `install().catch` · فشل التنزيل أو التثبيت يضع status "error" فيظهر «تعذّر البحث عن تحديثات» الخاطئ ويضيع found فيختفي زر التثبيت ← حالة install-failed تحتفظ بـfound مع نص جديد updInstallFailed وزر إعادة
- [ ] **278** م2 · P2 · ux · src/shell/Layout.tsx `UpdatePrompt` · إذا فشل التنزيل بعد «حدّث الآن» تختفي البطاقة بصمت ← أبقها مع رسالة الخطأ وزر إعادة
- [ ] **279** م1 · P2 · perf · src/update/useUpdates.ts `found.install(onProgress)` · setState مع كل chunk فيُعاد رسم App كلها مئات المرات ← حدّث فقط حين تتغيّر النسبة الصحيحة
- [ ] **280** م1 · P2 · bug · src/update/native.ts `check()` · فحص سطح المكتب بلا timeout فقد تبقى «جارٍ البحث…» طويلًا على شبكة معلّقة ← `check({ timeout: 15000 })`
- [ ] **281** م2 · P2 · ux · src/update/native.ts android fallback `openUrl(apkUrl(...))` · عند فشل التنزيل داخل التطبيق يُفتح المتصفح دون إخبار والحالة تعود "available" ← حالة/نص «فُتح التنزيل في المتصفح»
- [ ] **282** م2 · P2 · ux · src/update/native.ts `relaunch()` · إعادة التشغيل فورًا دون سؤال إن كانت هناك تعديلات في المحرّر أو تحويل جارٍ ← تحقّق من leaveGuard وطابور التحويل قبل relaunch
- [ ] **283** م2 · P3 · bug · src/update/useUpdates.ts auto timer (4000ms) · إطفاء «البحث التلقائي» خلال الثواني الأولى لا يلغي الفحص المجدول ← اقرأ loadAutoUpdate داخل المؤقت
- [ ] **284** م2 · P3 · bug · src/update/useUpdates.ts `run` `busy.current` · «البحث عن تحديثات» أثناء الفحص التلقائي يُتجاهل بلا مؤشر ← اضبط checking وانتظر الوعد الجاري
- [ ] **285** م3 · P3 · quality · src/update/useUpdates.ts و src/prefs.ts تعليقات «daily» · الفاصل الحقيقي ساعة (AUTO_CHECK_EVERY) ← صحّح التعليقات
- [ ] **286** م3 · P3 · feature · src/update/useUpdates.ts `dismiss` · «لاحقًا» يخفي البطاقة للجلسة فقط فتعود مع كل فتح بعد ساعة ← «تخطّي هذا الإصدار» يحفظ الإصدار في prefs
- [ ] **287** م3 · P3 · ux · src/shell/Layout.tsx `UpdateSection` (idle) · لا يُعرض وقت آخر فحص ← «آخر فحص: قبل ٣ ساعات» من loadLastUpdateCheck
- [ ] **288** م3 · P3 · ux · src/shell/Layout.tsx `update-notes` · ملاحظات الإصدار Markdown تُعرض برموزها (##، -) ← تحويل نصي آمن بسيط بلا HTML
- [ ] **289** م3 · P3 · quality · src/update/native.ts `RELEASES_URL`/`apkUrl` و src/shell/report.ts `ISSUES_URL` · رابط المستودع منسوخ ثلاث مرات ← ثابت REPO_URL واحد
- [ ] **290** م2 · P3 · i18n · src/i18n.ts `updInstalling` · النسبة مكتوبة `${p}%` يدويًا (REVIEW-TODO: ٪ مقابل %) ← Intl.NumberFormat(t.locale, { style: "percent" })

### B5 · الملفات الأخيرة والتخزين (files, RecentList)

- [ ] **291** م1 · P2 · bug · src/shell/RecentList.tsx `shown` · إذا نقصت القائمة تحت FILTER_FROM والبحث غير فارغ يختفي حقل البحث وتبقى التصفية مطبّقة فتختفي ملفات بلا سبب ظاهر ← صفّ query عند إخفاء الحقل أو طبّق التصفية فقط حين يظهر
- [ ] **292** م1 · P2 · bug · src/files/recent.ts `read()` · لا تحقق من شكل البيانات؛ قيمة تالفة أو صيغة قديمة (ليست مصفوفة) تكسر RecentList فتنهار الرئيسية (وزر العودة لا يعمل فيها) ← Array.isArray وتصفية العناصر بلا key/ref
- [ ] **293** م1 · P2 · perf · src/files/recent.ts `thumb` في متجر "waraq" · الصور المصغّرة (حتى ~120 KB) داخل ملف الإعدادات الذي يُحمَّل عند الإقلاع ويُعاد كتابته كله مع كل تغيير ← متجر منفصل appKV("thumbs")
- [ ] **294** م1 · P2 · perf · src/App.tsx `onPageChange` → `recentStore.setLastPage` · كل تقليب صفحة يقرأ ويكتب القائمة كاملة ← debounce أو حفظ عند الإغلاق والإخفاء
- [ ] **295** م1 · P2 · bug · src/files/recent.ts `doTouch` `same` · دمج URIs بالاسم فقط يجعل ملفين مختلفين بالاسم نفسه (invoice.pdf من تطبيقين) مدخلًا واحدًا يرث صفحة الآخر ← قارن البصمة أو الحجم أيضًا
- [ ] **296** م1 · P2 · bug · src/files/kv.ts `load(...)` · ملف waraq.json تالف يجعل كل get يرفض فتبقى الأخيرة فارغة للأبد بصمت (verify) ← التقط الفشل، انقل الملف التالف جانبًا وابدأ متجرًا جديدًا
- [ ] **297** م2 · P3 · perf · src/files/kv.ts `appKV()` · يُستدعى في App وEditorScreen وSignaturePad وكل استدعاء يحمّل المتجر من جديد (verify مشاركة المثيل) ← ذاكرة مؤقتة لكل file على مستوى الوحدة
- [ ] **298** م2 · P3 · bug · src/files/kv.ts browser `set` · فشل localStorage (الحصة) يُبتلع فلا يُعرف أن القائمة لم تُحفظ ← أرجع الخطأ ليظهر recentFailed
- [ ] **299** م2 · P3 · bug · src/shell/RecentList.tsx `removing` · مفتاح واحد فقط: حذف صفين بسرعة يلغي حركة الأول ← Set من المفاتيح
- [ ] **300** م2 · P3 · bug · src/shell/RecentList.tsx `when()` (`Date.now()` وقت الرسم) · «الآن» يبقى كما هو ما دامت الرئيسية مفتوحة ← مؤقت كل دقيقة يعيد الرسم
- [ ] **301** م2 · P3 · i18n · src/shell/RecentList.tsx `daysAgo` · «قبل ٤٠٠ يوم» بلا حد ← بعد ٧ أيام اعرض التاريخ بـIntl.DateTimeFormat(t.locale)
- [ ] **302** م1 · P2 · i18n · src/shell/RecentList.tsx `.recent-meta` `join(" · ")` · المجلد اللاتيني وسط نص عربي ينقلب ترتيبه مع «صفحة ٣» ← لفّ كل جزء بـ<bdi>
- [ ] **303** م3 · P3 · quality · src/shell/RecentList.tsx `folderOf` · منطق مكرّر ومختلف عن folderOf في docRef.ts ← دالة shortFolder(ref) واحدة في docRef.ts
- [ ] **304** م3 · P3 · ux · src/shell/RecentList.tsx `title={item.key}` · التلميح يعرض content:// URI خامًا ← التلميح للمسارات فقط
- [ ] **305** م2 · P3 · a11y · src/shell/RecentList.tsx `Lock aria-label` · aria-label على svg بلا role="img" لا يُقرأ دائمًا ← نص مخفي .sr-only
- [ ] **306** م3 · P3 · ux · src/shell/RecentList.tsx `.recent-cap` · تظهر دائمًا متى امتلأت القائمة فتصير تذكيرًا دائمًا ← مرة واحدة أو داخل الإعدادات
- [ ] **307** م2 · P3 · perf · src/shell/RecentList.tsx `img.recent-thumb` · بلا width/height وdecoding="async" ← أضفها
- [ ] **308** م3 · P3 · quality · src/files/recent.ts doc comments · تعليق «Recently opened documents…» فوق RECENT_MAX لا فوق الصنف ← انقله
- [ ] **309** م2 · P3 · i18n · src/files/docRef.ts `displayName` "Document.pdf" · اسم إنجليزي ثابت يظهر في الواجهة العربية ← مرّر اسمًا مترجمًا (نص جديد untitledPdf)
- [ ] **310** م2 · P3 · bug · src/files/incoming.ts `incomingTaker` · قد يعمل استدعاءان معًا (حدث waraq-incoming وvisibilitychange) فيُفتح الملف مرتين إن لم يكن الأخذ ذريًا (verify) ← قفل inFlight داخل الدالة
- [ ] **311** م3 · P3 · quality · src/prefs.ts `docViews()` · لا تحقق من شكل كل زوج [key, view] ← صفِّ غير الصالح

### B6 · Presence والحوارات والرسائل والرجوع

- [ ] **312** م1 · P2 · a11y · src/ui/Presence.tsx `FOCUSABLE` · لا يشمل summary (تراخيص المصادر في الإعدادات) ولا [contenteditable] فيخرج التركيز من الحوار بـTab ← أضف `summary, [contenteditable="true"]`
- [ ] **313** م1 · P2 · bug · src/ui/Presence.tsx data-closing · المحتوى المغلق يبقى في ترتيب التركيز 240ms (pointer-events فقط معطّل) فيمكن Enter مرتين على زر الإرسال ← `inert` على الغلاف أثناء الإغلاق
- [ ] **314** م1 · P2 · a11y · src/ui/Presence.tsx modal · لا ينقل التركيز إلى الحوار إن لم يستعمل الطفل autoFocus ← ركّز أول عنصر قابل للتركيز عند show
- [ ] **315** م3 · P3 · quality · src/ui/Presence.tsx `reduced()` · فحص reduced-motion منسوخ في Presence وthemeSwitch وhaptic وuseCountUp وuseFlip ← دالة واحدة في src/ui/motion.ts
- [ ] **316** م3 · P3 · quality · src/ui/Presence.tsx `EXIT_MS = 240` · قيمة يدوية مرتبطة بـ--t-med/--t-exit في tokens.css ← اختبار يقارنها بأطول مدة خروج
- [ ] **317** م1 · P2 · a11y · src/shell/ToastSlip.tsx `Toast` · لا زر إغلاق ولا Escape؛ الإغلاق بالسحب فقط ← زر X صغير وEscape
- [ ] **318** م1 · P2 · a11y · src/shell/ToastSlip.tsx `toastMs` with action · رسالة فيها «تراجع» تختفي بعد ٤ ثوانٍ قبل أن يصلها مستخدم لوحة المفاتيح ← ١٠ ثوانٍ على الأقل مع action، واختصار Ctrl+Z للتراجع
- [ ] **319** م1 · P2 · a11y · src/App.tsx toast `<Presence>` · عنصر role=status/alert يُدرج مع نصه دفعة واحدة فلا تعلنه بعض قارئات الشاشة ← منطقة حيّة دائمة في Layout يتغيّر نصها
- [ ] **320** م2 · P3 · bug · src/shell/ToastSlip.tsx swipe `setTimeout(onDismiss, 180)` · لا يُلغى عند التفكيك ← احفظ المعرّف وامسحه
- [ ] **321** م2 · P3 · a11y · src/shell/ToastSlip.tsx `onFocus` · لا شيء قابل للتركيز إلا زر الإجراء، ولا طريقة للوصول بلوحة المفاتيح ← اختصار (F6) ينقل التركيز إلى الرسالة
- [ ] **322** م3 · P3 · quality · src/shell/toast.ts `toastKind` · تخمين النوع بمقارنة النص مع كل رسائل الخطأ هشّ ← kind صريح من كل showToast واحذف التخمين
- [ ] **323** م1 · P2 · bug · src/ui/useSheetDrag.ts / `.sheet-handle` · المقبض داخل محتوى قابل للتمرير فيختفي مع التمرير في ورقة الإعدادات الطويلة ← `position: sticky; top: 0` للمقبض
- [ ] **324** م3 · P3 · ux · src/ui/useSheetDrag.ts · السحب من المقبض فقط ← اسمح بالسحب من جسم الورقة حين scrollTop === 0
- [ ] **325** م3 · P3 · quality · src/ui/useSheetDrag.ts `.closest(".sheet, .reader-panel")` · مرتبط بأسماء أصناف شاشة أخرى ← مرّر ref الورقة كمعامل
- [ ] **326** م2 · P3 · bug · src/ui/useSheetDrag.ts `onPointerUp` (close) · يبقى inline transform على الورقة بعد الإغلاق؛ إعادة الفتح أثناء الخروج تُبقيها مزاحة (verify) ← امسح style.transform بعد onClose
- [ ] **327** م3 · P3 · feature · src/shell/back.ts · الرجوع في الرئيسية يغلق التطبيق فورًا ← «اضغط مرة أخرى للخروج» (toast) عند عدم وجود خطوات
- [ ] **328** م3 · P3 · ux · src/shell/ErrorBoundary.tsx `location.reload()` · «إعادة تشغيل ورق» تفقد طابور التحويل بلا تحذير ← أعد تركيب الشجرة بمفتاح بدل reload، أو نبّه
- [ ] **329** م3 · P3 · feature · src/shell/ErrorBoundary.tsx · لا زر لنسخ نص الخطأ والإصدار للإبلاغ ← احفظ error في الحالة وزر «نسخ التفاصيل»

### B7 · الوصولية العامة

- [ ] **330** م1 · P2 · a11y · src/shell/Layout.tsx `<div className="content">` · لا معلم <main> في التطبيق كله ← `<main className="content">`
- [ ] **331** م2 · P3 · a11y · src/shell/Layout.tsx · لا رابط «تخطٍّ إلى المحتوى» قبل الشريط الجانبي ← skip-link يظهر عند التركيز (نص جديد بلغتين)
- [ ] **332** م1 · P2 · a11y · src/shell/Home.tsx `h1` · لا عنوان صفحة؛ h1 عنوان بطاقة الإفلات ويتغيّر إلى «أفلِت الملف لفتحه» (بقية من REVIEW-TODO) ← h1 ثابت «ورق» أو «الرئيسية» وh2 للبطاقة
- [ ] **333** م2 · P3 · a11y · src/shell/Home.tsx `<nav className="quick">` · الإجراءات السريعة ليست تنقلًا ← `<section aria-labelledby>` بعنوان مرئي أو مخفي
- [ ] **334** م1 · P2 · a11y · src/styles/motion.css forced-colors · الحالة المختارة في .segmented و.nav-ink و.tab-ink و.icon-btn[aria-pressed] خلفية فقط فتختفي في التباين العالي ← outline/border بلون Highlight تحت `@media (forced-colors: active)`
- [ ] **335** م2 · P3 · a11y · src/styles/shell.css `.badge-dot` · خلفية فقط فتختفي في forced-colors ← forced-color-adjust: none أو border بلون Mark
- [ ] **336** م1 · P2 · a11y · src/styles/components.css `.recent-remove` (opacity 0.55 على اللمس) · زر X باهت تحت تباين 3:1 ← opacity 1 مع لون --text-3
- [ ] **337** م2 · P3 · a11y · src/styles/motion.css `.illustration` `float 5s infinite` · حركة لا نهائية في الحالات الفارغة (WCAG 2.2.2) ← دورتان أو ثلاث فقط
- [ ] **338** م2 · P3 · a11y · src/App.tsx `.opening role="status"` · نص «جارٍ التحميل» يُدرج مع العنصر فلا يُعلن ← منطقة حيّة دائمة
- [ ] **339** م2 · P3 · a11y · src/App.tsx `.screen-skeleton aria-label` · aria-label على role=status لا يُعلن ← نص .sr-only داخله
- [ ] **340** م1 · P2 · a11y · src/shell/RecentList.tsx `.recent-open` · لا اختصار لحذف عنصر والزر مخفي حتى hover ← مفتاح Delete على الصف يستدعي remove
- [ ] **341** م2 · P3 · a11y · src/styles/base.css · لا صنف .sr-only مشترك (مطلوب للبنود أعلاه) ← أضفه
- [ ] **342** م2 · P3 · a11y · src/styles/tokens.css `--focus-ring` · توكن غير مستعمل بينما التركيز outline في base.css ← استعمله في الحقول أو احذفه
- [ ] **343** م2 · P3 · a11y · src/shell/RecentList.tsx `.recent-empty` داخل ul · قائمة من عنصر واحد «لا توجد ملفات» تُقرأ قائمة ← <p> بدل ul في الحالة الفارغة
- [ ] **344** م2 · P3 · a11y · src/shell/themeSwitch.ts `reducedMotion` (`dataset.motion`) · لا شيء يضبط data-motion في الكود ← إعداد «تقليل الحركة» في الإعدادات يضبطه ويحترمه motion.css، أو احذف الفرع
- [ ] **345** م2 · P3 · a11y · src/styles/components.css `.btn-sm`, `.segmented button` on desktop · 36px بالفأرة مقبول لكن الإعدادات على شاشات اللمس الكبيرة (أجهزة ويندوز لوحية) تعتمد pointer: coarse فقط (verify) ← any-pointer: coarse

### B8 · نظام التصميم وCSS

- [ ] **346** م1 · P2 · perf · src/styles/motion.css (1635 سطرًا) · قواعد القارئ والمحرّر والتحويل والأدوات تُحمَّل في الحزمة الأولى ← انقل كل قسم إلى ورقة شاشته الكسولة (مع :root لرفع الخصوصية)
- [ ] **347** م3 · P3 · quality · src/styles/motion.css `.stagger` و src/styles/components.css `.screen-loading` · محدّدات غير مستعملة في src ← احذفها، وأضف فحصًا للأصناف الميتة
- [ ] **348** م3 · P3 · quality · src/styles/components.css press feedback و`.btn:disabled` · قواعد :active وdisabled مكرّرة ثم مُلغاة في motion.css (opacity 0.7 ثم 1) ← احذف النسخة القديمة
- [ ] **349** م3 · P3 · quality · src/styles/home.css `.recent-item .icon-btn` و components.css `.recent-remove` · قاعدتا إخفاء زر الحذف متعارضتان ← قاعدة واحدة
- [ ] **350** م3 · P3 · quality · src/styles/shell.css `.sheet`/`.scrim`/`.update-prompt` و home.css `.toast` `animation` · حركات معرّفة مرتين (rise ثم sheet-in في motion.css) ← أبقِ الحركات في motion.css وحده
- [ ] **351** م3 · P3 · design · src/styles/shell.css `.sidebar 232px`, `.shell.rail .sidebar 68px`, `.brand img 30px`, `.badge-dot 11px`, `.segmented padding 3px`, `.update-prompt 20px`, `max-height 120px` · قيم px خام ← توكنات --sidebar-w و--rail-w و--sp-*
- [ ] **352** م3 · P3 · design · src/styles/shell.css `.sheet` `calc(20px + env(safe-area-inset-bottom))` · 20px خام ← calc(var(--sp-5) + env(...))
- [ ] **353** م3 · P3 · design · src/styles/shell.css `.update-prompt bottom: calc(84px …)` و home.css `.toast bottom: 84px` · رقم سحري لارتفاع الشريط السفلي يبقى حين يختفي الشريط في rail ← توكن --tabbar-h و`.shell.rail` يصفّره
- [ ] **354** م3 · P3 · design · src/styles/components.css `.crash-actions gap: 10px; margin-top: 8px`, `.crash p line-height: 1.6` ← var(--sp-2-5) وvar(--sp-2) وvar(--lh-body)
- [ ] **355** م3 · P3 · design · src/styles/home.css `.toast line-height: 1.55`, shell.css `.update-prompt-head p 1.55`, home.css `.dropzone h1 1.4` · ارتفاعات أسطر خارج --lh-* ← توكن --lh-snug
- [ ] **356** م3 · P3 · design · src/styles/components.css `.update-commit font-family: ui-monospace, monospace` · خط خام ← توكن --font-mono
- [ ] **357** م3 · P3 · design · src/styles/shell.css `.spin 900ms`, `badge-pulse 1.4s`, motion.css `sweep 1.4s`, `shake 360ms`, `float 2.4s` · مدد خام خارج --t-* ← توكنات --t-loop و--t-shake
- [ ] **358** م3 · P3 · design · src/styles/shell.css `.has-update { color: var(--danger) !important }` و`.badge-dot` الأحمر · الأحمر يوحي بخطأ لا بتحديث، و!important ← --accent بلا !important
- [ ] **359** م3 · P3 · design · src/styles/components.css `.recent-filter margin-bottom: -16px`, home.css `.home-brand margin-bottom: -6px`, `.toast-action margin -6px/-8px` · هوامش سالبة تعويضية ← غلاف بفجوة gap صحيحة
- [ ] **360** م2 · P3 · perf · src/styles/motion.css `.sidebar transition: width, padding` و`.dropzone::after width/height` · تحريك خصائص تخطيط يخالف قاعدة transform/opacity ← clip-path/transform أو تعليق يبرّر الاستثناء
- [ ] **361** م3 · P3 · design · src/styles/motion.css `.nav-ink` (`height: 44px`، `translateY(… 44px …)`) · ينحرف الحبر حين يكبر خط النظام فيطول العنصر ← احسب الموضع من offsetTop في Layout ومرّره متغيرًا
- [ ] **362** م3 · P3 · design · src/styles/motion.css `.tab-ink width: calc(100% / var(--tabs))` · لا يحسب حشوة safe-area الجانبية فينحرف في الوضع الأفقي ← ضع الحبر داخل غلاف بلا حشوة
- [ ] **363** م3 · P3 · design · src/styles/shell.css `.theme-swatch-system linear-gradient(to right…)` · لا ينعكس في RTL فيظهر الفاتح يسارًا دائمًا ← قاعدة :dir(rtl) تعكس الاتجاه
- [ ] **364** م3 · P3 · design · src/styles/*.css `@media (max-width: 719px)` · نقطة الكسر منسوخة في أكثر من ستة مواضع ← custom-media في postcss أو تعليق مرجعي في tokens.css
- [ ] **365** م3 · P3 · design · src/styles/tokens.css dark `--elev-3`/`--elev-4` · تخلط ظلًا مزرقًا rgba(18,23,38) من الثيم الفاتح ← ظلال سوداء متسقة
- [ ] **366** م3 · P3 · design · src/styles/tokens.css `--cat-*` · ألوان الفئات بلا نسخة داكنة فتبهت بعد color-mix مع --text (verify بالتباين) ← قيم داكنة مخصّصة
- [ ] **367** م3 · P3 · design · src/styles/components.css `.btn-sm { margin-inline-end }` · معدّل حجم يضيف هامشًا فيكسر محاذاة الأزرار ← احذفه واستعمل gap في الحاوية
- [ ] **368** م3 · P3 · design · src/styles/components.css `.recent-name, .job-name { text-align: left }` + rtl override · قاعدتان فيزيائيتان ← `text-align: match-parent` (verify دعم WebView القديم)
- [ ] **369** م3 · P3 · design · src/styles/motion.css `select background-position calc(100% - 15px)` + `:root[dir="rtl"] select` · موضع السهم فيزيائي مع استثناء ← متغيّر --chev-x يُقلب بـ:dir(rtl)
- [ ] **370** م3 · P3 · design · src/styles/home.css `.dropzone`, `.quick` · قيم مكررة لـ--fold (34px/26px/40px/30px) في ملفين ← توكنات --fold-lg و--fold-lg-hover

### B9 · النصوص والترجمة (i18n)

- [ ] **371** م1 · P2 · i18n · src/i18n.ts `arCount` · للأعداد ١٠٠ فما فوق التي باقيها ٠–٢ يعطي «١٠١ ملفًا» والصحيح «١٠١ ملف»، وللصفر «0 ملفًا» ← فرع n ≥ 100 و m ≤ 2 بالمفرد المجرور، وصيغة للصفر
- [ ] **372** م2 · P3 · i18n · src/i18n.ts `arCount` doc comment · المثال بأرقام هندية «٣ دقائق» والواجهة بأرقام لاتينية ← وحّد المثال
- [ ] **373** م2 · P3 · i18n · src/i18n.ts ar `recentCap` · «آخر ${n} ملفًا» مكتوب يدويًا ← arCount
- [ ] **374** م2 · P3 · i18n · src/i18n.ts ar `edSelected`, `edMarksEmpty` · «عنصراً محدداً» و«شيئاً» بينما بقية النصوص «ملفًا» و«مجددًا» ← التنوين على الحرف قبل الألف «ًا» في كل مكان
- [ ] **375** م2 · P3 · i18n · src/i18n.ts ar `edEllipse` «شكل بيضوي» مقابل `edKinds.ellipse` «شكل بيضاوي» ← لفظ واحد
- [ ] **376** م2 · P3 · i18n · src/i18n.ts ar `edHighlight` «تظليل النص» مقابل `edKinds.highlight` «تمييز» و`edMarker` «قلم تمييز» ← مصطلح واحد للتظليل
- [ ] **377** م2 · P3 · i18n · src/i18n.ts ar `toneAuto` «حسب سمة التطبيق» · «سمة» بينما الإعداد اسمه «المظهر» ← «حسب مظهر التطبيق»
- [ ] **378** م2 · P3 · i18n · src/i18n.ts en spelling · en-GB مع «Centre/colour» لكن «Organize» و«licenses» ← «Organise» و«licences» (أو اعتمد en-US كله)
- [ ] **379** م2 · P3 · i18n · src/i18n.ts `onlyPdf` · نص غير مستعمل في أي ملف ← احذفه من en وar
- [ ] **380** م2 · P3 · i18n · src/i18n.ts ordering · `retryAll` و`scannedNotice` تحت قسم Home وهما للتحويل والقارئ، و`officeFailed` بترتيب مختلف في ar ← رتّب حسب الشاشة وبالترتيب نفسه
- [ ] **381** م1 · P2 · i18n · src/shell/RecentList.tsx `.recent-name` · اسم الملف بعد أيقونة القفل بلا <bdi>، فمع plaintext قد ينتقل القفل إلى الطرف الآخر ← <bdi> حول الاسم وحده
- [ ] **382** م1 · P2 · i18n · src/App.tsx `document.title` · `${open.name} — ${t.appName}` بلا عزل فيختلط اسم لاتيني مع «ورق» ← FSI/PDI (⁨…⁩) حول الاسم
- [ ] **383** م1 · P2 · i18n · src/i18n.ts `recentRemoved`, `savedAs`, `skippedOne`, `skippedMany`, `passwordSub`, `notPdfBody`, `useOpenFile` · الأسماء تُدرج بلا عزل ثنائي الاتجاه فتنقلب علامات «» والنقطتان مع أسماء لاتينية ← دالة iso(name) تلفّ بـ⁨…⁩
- [ ] **384** م2 · P3 · i18n · src/i18n.ts ar `badRanges` · علامات LRM مدسوسة يدويًا (بقية من REVIEW-TODO) ← iso() بدلها
- [ ] **385** م2 · P3 · i18n · src/i18n.ts en `minutesAgo`, `filesCount`… · الجمع يدوي بـn === 1 ← Intl.PluralRules، وIntl.RelativeTimeFormat(t.locale) لـ«قبل…»
- [ ] **386** م3 · P3 · feature · src/i18n.ts `locale: "ar-u-nu-latn"` · الأرقام اللاتينية مفروضة ولا خيار (REVIEW-TODO) ← إعداد «الأرقام: ١٢٣ / 123» يغيّر locale
- [ ] **387** م2 · P3 · i18n · src/shell/report.ts `reportIssueTitle` · بالعربية «مشكلة: » فتصل البلاغات بعناوين بلغتين ← عنوان إنجليزي ثابت مع لغة الواجهة في سطر facts
- [ ] **388** م2 · P3 · i18n · src/i18n.ts ar `updAuto` «البحث عند فتح التطبيق» · غامض (بحث عن ماذا؟) ← «البحث عن تحديثات عند فتح التطبيق»
- [ ] **389** م2 · P3 · i18n · src/i18n.ts ar `recentRemoved`, `recentCap` · «من الأخيرة» و«تحتفظ «الأخيرة»» ناقصة ← «من الملفات الأخيرة» و«تحتفظ قائمة الملفات الأخيرة بآخر…»
- [ ] **390** م2 · P3 · i18n · src/i18n.ts ar `removeFromRecent` «إزالة من القائمة» · غامض بجانب قوائم أخرى ← «إزالة من الملفات الأخيرة»
- [ ] **391** م2 · P3 · i18n · src/i18n.ts ar `skippedOne`/`skippedMany` «تخطّينا» · صيغة المتكلم الجمع وبقية النصوص بالمبني للمجهول ← «تم تخطّي «x»…»
- [ ] **392** م2 · P3 · i18n · src/i18n.ts ar `quickMerge`/`toolMerge` «دمج PDF» · ← «دمج ملفات PDF» ليطابق "Merge PDFs"
- [ ] **393** م2 · P3 · i18n · src/i18n.ts `settingsPrivacy` · يذكر تنزيل LibreOffice حتى على أندرويد حيث لا يوجد ← نص خاص بأندرويد (settingsPrivacyPhone)
- [ ] **394** م2 · P3 · i18n · src/i18n.ts ar `about` «حول ورق» مقابل `reportTitle` سؤال · عناوين الأقسام بأساليب مختلفة (سؤال، اسم، فعل) ← أسماء أقسام قصيرة موحّدة («المساعدة»، «حول»)
- [ ] **395** م3 · P3 · test · tests/i18n.test.ts · لا فحص لنصوص غير مستعملة ولا لحروف لاتينية دخيلة في ar ← اختبار يبحث عن كل مفتاح في src

### B10 · الثيم والإقلاع وindex.html وprefs/platform

- [ ] **396** م1 · P2 · bug · index.html `meta theme-color #f2f1ee` · الثيم الافتراضي داكن لكن boot.js لا يحدّث theme-color فيومض شريط الحالة/العنوان فاتحًا حتى يعمل React ← اضبطه في public/boot.js
- [ ] **397** م2 · P2 · ux · src/prefs.ts `loadTheme` (الافتراضي "dark") · مستخدم جديد بنظام فاتح يحصل على الداكن ← الافتراضي "system" (مع boot.js والاختبار)
- [ ] **398** م3 · P3 · quality · index.html inline style و src/shell/themeSwitch.ts `"#0f1117"/"#f2f1ee"` و tokens.css · لون الخلفية منسوخ في أربعة أماكن ← ثابت واحد واختبار يقارن القيم
- [ ] **399** م2 · P3 · bug · public/boot.js `matchMedia(...)` · بلا فحص وجود فيرمي في WebView قديم ويتوقف ضبط الاتجاه ← `window.matchMedia && …`
- [ ] **400** م3 · P3 · ux · index.html `<title>Waraq</title>` · قبل React يظهر الاسم الإنجليزي حتى للعربية ← boot.js يضبط document.title حسب اللغة
- [ ] **401** م2 · P3 · bug · src/shell/themeSwitch.ts `applyTheme` · `--theme-x/y/r` تبقى على :root بعد الانتهاء ← removeProperty عند finished
- [ ] **402** م3 · P3 · ux · src/App.tsx `onOs` · تغيّر ثيم النظام المجدول (الغروب) يشغّل دائرة 700ms مفاجئة أثناء القراءة ← تبديل فوري بلا حركة حين لم يضغط المستخدم شيئًا
- [ ] **403** م3 · P3 · quality · src/platform.ts `isAndroid` (userAgent) · اكتشاف المنصة من UA هشّ ← قيمة من Tauri (`@tauri-apps/plugin-os` أو أمر Rust) مع بقاء UA للمتصفح
- [ ] **404** م3 · P3 · quality · src/platform.ts `isDesktop` · غير مستعمل في src ← احذفه
- [ ] **405** م3 · P3 · quality · src/prefs.ts keys (`"waraq.theme"`, `"waraq.lang"`) · مفاتيح منسوخة نصيًا في public/boot.js ← ثوابت مصدّرة واختبار يطابق boot.js
- [ ] **406** م3 · P3 · feature · src/prefs.ts · لا «إعادة ضبط كل الإعدادات» ولا مسح البيانات المحلية ← زر في الإعدادات يمسح waraq.* بعد تأكيد
- [ ] **407** م2 · P3 · bug · src/ui/useCountUp.ts `useState(target)` · يُرسم الهدف أولًا ثم يقفز إلى 0 ويعدّ فيومض الرقم ← ابدأ من 0 أو من القيمة السابقة
- [ ] **408** م3 · P3 · quality · src/ui/useFlip.ts `countAt` · دالة عدّ داخل ملف FLIP ← انقلها إلى useCountUp.ts
- [ ] **409** م3 · P3 · quality · src/shell/thumb.ts `ctx.fillStyle = "#fff"` · لون خام في TS ← اقرأ --page-bg أو ثابت مسمّى PAGE_WHITE

### B11 · الاختبارات الناقصة

- [ ] **410** م1 · P2 · test · tests/ (App) · لا اختبار لتوجيه App: سباق openDocument، go مع leaveGuard، الرجوع ← اختبار happy-dom بعد استخراج hooks البند 2
- [ ] **411** م1 · P2 · test · tests/shell/errorBoundary.test.ts (جديد) · ErrorBoundary بلا اختبار ← انهيار في home وفي مسار آخر وإعادة الضبط
- [ ] **412** م1 · P2 · test · tests/recent.test.ts · لا حالة لبيانات تالفة (ليست مصفوفة) ولا لدمج ملفين مختلفين بالاسم ← حالتان
- [ ] **413** م1 · P2 · test · tests/shell/recentList.test.ts · يختبر matchesName فقط ← اختبار مكوّن: إخفاء الفلتر مع query، الحالة الفارغة، الحذف المزدوج
- [ ] **414** م3 · P3 · test · tests/ui/presence.test.ts · لا اختبار لحبس Tab (مع summary) ولا للتركيز عند الفتح ولا inert أثناء الإغلاق ← ثلاث حالات
- [ ] **415** م3 · P3 · test · tests/shell/toast.test.ts · لا اختبار لـtoastMs ولا لإيقاف المؤقت عند المرور والتركيز ← مؤقتات وهمية
- [ ] **416** م3 · P3 · test · tests/ui/sheetDrag.test.ts (جديد) · useSheetDrag بلا اختبار (العتبة، الارتداد، flick) ← أحداث pointer مصطنعة
- [ ] **417** م3 · P3 · test · tests/time.test.ts · حالة واحدة فقط ← now/دقائق/أمس/تغيير التوقيت الصيفي/ساعة الجهاز للخلف
- [ ] **418** م3 · P3 · test · tests/i18n.test.ts · لا اختبار لـarCount ← جدول ١، ٢، ٣، ١٠، ١١، ١٠٠، ١٠١، ٠
- [ ] **419** م3 · P3 · test · tests/prefs.test.ts · لا اختبار أن public/boot.js يطابق loadTheme/loadLang ← نفّذ boot.js في happy-dom وقارن
- [ ] **420** م3 · P3 · test · tests/updates.test.ts `"waits a day between automatic checks"` · الاسم يخالف القيمة (ساعة) ← أعد التسمية
- [ ] **421** م3 · P3 · test · tests/kv.test.ts (جديد) · appKV في المتصفح بلا اختبار (JSON تالف، فشل setItem) ← حالتان
- [ ] **422** م3 · P3 · test · tests/updates.test.ts · لا اختبار لـuseUpdates (install → permission → error، صمت الفحص التلقائي) ← checkForUpdate محقون عبر vi.mock
- [ ] **423** م3 · P3 · test · tests/ui/motion.test.ts · لا فحص أن EXIT_MS ≥ أطول مدة خروج في motion.css ← اقرأ tokens.css وقارن

### B12 · ميزات وتجربة الاستخدام

- [ ] **424** م2 · P2 · feature · src/shell/RecentList.tsx · لا تثبيت للملفات المهمة ← حقل pinned في RecentItem وقسم مثبّت أعلى القائمة لا يسقط بالحد
- [ ] **425** م2 · P2 · feature · src/shell/RecentList.tsx · لا «مسح كل الملفات الأخيرة» ← زر في رأس القسم مع تراجع
- [ ] **426** م2 · P2 · feature · src/shell/RecentList.tsx · لا قائمة سياقية (إظهار في المجلد، تعديل، تحويل، نسخ المسار) ← نقرة يمنى / ضغط طويل
- [ ] **427** م2 · P2 · feature · src/App.tsx · لا اختصارات عامة (Ctrl+O فتح، Ctrl+, الإعدادات، Ctrl+W إغلاق المستند) ← مستمع عام في App ويظهر في قائمة الاختصارات
- [ ] **428** م3 · P3 · ux · src/shell/Home.tsx · اختصارات لوحة المفاتيح لا تُكتشف خارج القارئ («?» يعمل فيه فقط) ← تلميح في الرئيسية وقسم في الإعدادات
- [ ] **429** م3 · P3 · ux · src/shell/Home.tsx · لا ترحيب في أول تشغيل (بقية من REVIEW-TODO) ← بطاقة مرة واحدة تشرح الخصوصية والإفلات وفتح باستخدام، وتُغلق
- [ ] **430** م3 · P3 · ux · src/shell/RecentList.tsx empty state · الحالة الفارغة بلا إجراء ← زر «فتح ملف» داخلها
- [ ] **431** م3 · P3 · feature · src/shell/Home.tsx · لا بطاقة «متابعة القراءة» لآخر ملف ← بطاقة استئناف بالصورة والصفحة
- [ ] **432** م3 · P3 · feature · src/shell/RecentList.tsx · لا تقدّم قراءة (صفحة ١٢ من ٣٠٠) ← خزّن numPages في RecentItem واعرض شريطًا رفيعًا
- [ ] **433** م3 · P3 · feature · src-tauri (desktop window) · لا حفظ لحجم النافذة وموضعها ← tauri-plugin-window-state
- [ ] **434** م3 · P3 · feature · src/shell/Layout.tsx `Prefs` · لا قسم «القراءة» (لون الصفحة الافتراضي، اتجاه القراءة الافتراضي للكتب العربية) ← قسم في الإعدادات يكتب NightPrefs/DocView الافتراضي
- [ ] **435** م3 · P3 · ux · src/i18n.ts `homeSubPhone` · لا يذكر «فتح باستخدام» و«مشاركة» كطريق لفتح الملفات على أندرويد ← سطر تلميح

## C · القارئ (src/reader, src/pdf, src/text)


### C1 · موارد pdf.js والرسم والذاكرة

- [ ] **436** م1 · P1 · perf · src/reader/ReaderScreen.tsx `layouts` · ذاكرة البحث تخزّن كائن `Box` لكل حرف لكل صفحة ولا تُفرَّغ أبدًا؛ كتاب 1000 صفحة ≈ ملايين الكائنات فيمتلئ هاتف أندرويد ← خزّن الصناديق في `Float32Array` (x,y,w,h متتالية) داخل `PageLayout` وحدّ الكاش (LRU) أو أعد بناءه عند الحاجة
- [ ] **437** م1 · P2 · perf · src/reader/PageView.tsx `leasePage`/cleanup · كل تغيير تكبير يُنهي الإيجار فيستدعي `page.cleanup()` فتُرمى قائمة الأوامر والصور المفكوكة ويعاد تحليل الصفحة في الـworker ← احتفظ بالإيجار في ref طوال بقاء الصفحة نفسها، وحرّره فقط عند تغيّر `doc/pageNumber` أو الإزالة
- [ ] **438** م1 · P2 · perf · src/reader/PageView.tsx `page.render` · كل الصفحات المركّبة (المرئية + 2 صف احتياط من كل جهة) تبدأ الرسم معًا بلا أولوية فتتأخر الصفحة الظاهرة ← طابور رسم مشترك يقدّم الصفحة الحالية ثم الأقرب، وحد أقصى 2 رسم متزامن
- [ ] **439** م1 · P2 · perf · src/reader/PageView.tsx `MAX_PIXELS` · الحد 16e6 بكسل لكل صفحة على سطح المكتب × 5–6 صفحات مركّبة ≈ 300+ MB عند تكبير كبير ← ميزانية بكسلات إجمالية: صفحات الاحتياط تُرسم بدقة أقل أو تُؤجَّل حتى تقترب
- [ ] **440** م1 · P2 · bug · src/reader/PageView.tsx `(async () => …).catch` · فشل `getPage` أو `render` لصفحة تالفة يُبتلع بصمت فتبقى صفحة بيضاء بلا تفسير ← حالة خطأ للصفحة تُظهر «تعذّر عرض هذه الصفحة» مع زر إعادة محاولة (نصان جديدان en/ar)
- [ ] **441** م1 · P2 · bug · src/styles/motion.css `.canvas-host canvas` · كل canvas جديدة (أي كل إعادة رسم بعد تكبير) تأخذ حركة `fade` من الشفافية فتومض الصفحة عند كل تكبير رغم أن الكود يُبقي الصورة القديمة ممطوطة (verify) ← اجعل الظهور التدريجي للرسم الأول فقط (صنف `first-paint`) أو `tone-in`، لا لتبديل الدقة
- [ ] **442** م1 · P2 · perf · src/reader/PageView.tsx `new TextLayer` · طبقة النص تُهدم وتُبنى من جديد مع كل تكبير ← استخدم `layer.update({ viewport })` من pdf.js عند تغيّر المقياس فقط
- [ ] **443** م2 · P3 · perf · src/text/search.ts `pageLayout` · يستدعي `page.cleanup()` حتى لو كانت الصفحة معروضة الآن فيُسقط كاش رسمها ← استخدم `leasePage` المشترك أو تخطَّ التنظيف حين تكون الصفحة مؤجَّرة
- [ ] **444** م2 · P3 · perf · src/reader/Reader.tsx `onGoTo={goTo}` · `goTo` يتغيّر مع كل تغيّر في `tops` (كل تصحيح مقاس أو تكبير) فيكسر `memo` لكل `PageView` ← مرّر callback ثابتًا يقرأ `goTo` من ref
- [ ] **445** م2 · P3 · perf · src/reader/ReaderScreen.tsx `highlights` · تغيّر `current` يعيد حساب `matchRects` لكل النتائج وينشئ مصفوفات جديدة لكل الصفحات فتعيد كل الصفحات رسم التظليل ← احسب لكل صفحة بكاش، وأعد إنشاء مصفوفتي الصفحتين اللتين تغيّر فيهما «الحالي» فقط
- [ ] **446** م2 · P3 · perf · src/reader/Reader.tsx `useEffect` كشف الاتجاه · حلقة `pageText` للصفحات 1–3 تستمر بعد إغلاق القارئ (لا تفحص `alive` إلا في النهاية) ← افحص `alive` بعد كل صفحة
- [ ] **447** م2 · P3 · bug · src/reader/Reader.tsx `doc.getPage(1).catch(() => {})` · إن فشلت الصفحة 1 تبقى `sizes` فارغة ويبقى الهيكل العظمي للأبد ← عند الفشل استخدم مقاس A4 افتراضيًا أو اعرض رسالة خطأ
- [ ] **448** م2 · P3 · perf · src/reader/night.ts `nightWorker` · العامل الواحد يعالج صفحات خرجت من الشاشة لأن الإلغاء لا يصل إليه، فيتراكم الطابور أثناء التمرير السريع ← أرسل رسالة `cancel(id)` يتخطاها العامل قبل البدء، أو تحقّق من `cancelled()` قبل `postMessage`
- [ ] **449** م2 · P3 · perf · src/reader/PageView.tsx `MAX_PIXELS`/`pixelRatio` · قيم تُحسب مرة عند تحميل الوحدة (`matchMedia` و`devicePixelRatio`) فلا تتغير عند نقل النافذة لشاشة أخرى أو جهاز قابل للتحويل ← احسبها عند كل رسم

### C2 · التكبير والتمرير وتثبيت الموضع

- [ ] **450** م1 · P1 · bug · src/reader/reader.css `.reader-scroll` · الحاوية ترث `dir="rtl"` في الواجهة العربية بينما `.page-row` تفيض يمينًا (`safe center`)، فقد يصبح الجزء الأيمن من صفحة مكبّرة غير قابل للتمرير (verify) ← اضبط `direction: ltr` على `.reader-scroll` (والنصوص الداخلية `dir="auto"`) واختبر التكبير 300% بالعربية
- [ ] **451** م1 · P2 · bug · src/reader/Reader.tsx `liveZoom`/`commitZoom` · حسابات `scrollLeft` تفترض LTR؛ في حاوية RTL تكون سالبة فينحرف أصل التكبير أثناء القرص (verify) ← نفس إصلاح `direction: ltr` أو تطبيع `scrollLeft` لـRTL
- [ ] **452** م1 · P2 · bug · src/reader/layout.ts `rowScales` · مقياس الملاءمة لا يُقيَّد بـ`MIN_SCALE..MAX_SCALE`؛ ملصق ضخم بملاءمة 0.1 ثم «تصغير» يقفز إلى 0.25 أي يكبّر ← قيّد ناتج الملاءمة، أو اجعل `clampScale` في `zoomBy` لا يتجاوز الاتجاه المطلوب
- [ ] **453** م1 · P2 · bug · src/reader/Reader.tsx `useEffect([fit, manualScale, box…])` · تغيّر حجم النافذة أو تدوير الهاتف أو فتح اللوحة يستدعي `goTo(anchor)` فيقفز لأعلى الصفحة ويضيع موضع القراءة داخلها ← احفظ (الصف، الكسر داخله) قبل التغيير وأعده بعده كما يفعل `focal`
- [ ] **454** م1 · P2 · bug · src/reader/Reader.tsx `onPageSize` · تصحيح مقاس صفحة فوق موضع العرض يغيّر `tops` فيقفز المحتوى أثناء التمرير لأعلى ← عند تغيّر ارتفاع صف قبل الصف الحالي عدّل `scrollTop` بالفرق (تثبيت تمرير)
- [ ] **455** م1 · P2 · perf · src/reader/Reader.tsx `sizes` · المقاسات تُفترض من الصفحة 1 وتُصحَّح فقط عند الرسم، فشريط التمرير والانتقال لصفحة بعيدة غير دقيقين ← اجلب مقاسات كل الصفحات في الخلفية على دفعات (`requestIdleCallback`) قبل أن تُرسم
- [ ] **456** م1 · P2 · bug · src/reader/Reader.tsx `rowScales`/`fitScale` · صفحة بـMediaBox عرضها أو ارتفاعها 0 تعطي مقياسًا لا نهائيًا وتنهار التخطيطات ← استبدل المقاسات الصفرية/غير المنتهية بمقاس الصفحة 1 في `withPageSize`، مع اختبار
- [ ] **457** م2 · P2 · ux · src/reader/reader.css `.zoom-ctl`/`.desk-only` · على الهاتف تُخفى أزرار التكبير والملاءمة، فبعد القرص لا توجد طريقة للعودة إلى «ملء العرض» ← أضف نقرًا مزدوجًا للتبديل بين الملاءمة والتكبير ×2 حول نقطة النقر
- [ ] **458** م2 · P2 · feature · src/reader/Reader.tsx `onPointerDown` · لا يوجد نقر مزدوج للتكبير (هاتف) ولا نقر مزدوج بالماوس ← `dblclick`/نقرتان سريعتان → `liveZoom`+`commitZoom` حول النقطة
- [ ] **459** م2 · P2 · feature · src/reader/Reader.tsx · لا يوجد تدوير للعرض (صفحات ممسوحة بالعرض) ← زر/اختصار `R` يدوّر العرض 90° لكل المستند (حالة عرض فقط تُحفظ في `saveDocView`، لا تكتب في الملف)، مع تمرير `rotation` إلى `getViewport`
- [ ] **460** م2 · P3 · bug · src/reader/Reader.tsx `PAD` · يُحسب مرة من `window.innerWidth` عند تحميل الوحدة فلا يتغير عند تكبير النافذة أو تدوير الجهاز ← احسبه من `box.w` داخل المكوّن
- [ ] **461** م3 · P3 · ux · src/reader/Reader.tsx `onPointerMove` · أثناء القرص يبقى أصل التحويل عند بداية الإيماءة فلا يتبع تحريك الإصبعين (تحريك+تكبير) ← حدّث الأصل والإزاحة من منتصف الإصبعين في كل حركة
- [ ] **462** م2 · P3 · bug · src/reader/Reader.tsx `settle.current = setTimeout(commitZoom)` · المؤقت يحتفظ بـ`commitZoom` قديم لو أعيد التصيير أثناء العجلة (تغيّر `current`) ← استدعِ `commitZoomRef.current()` داخل المؤقت
- [ ] **463** م3 · P3 · ux · src/reader/Reader.tsx `useEffect([p.focus])` + `PageView` `scrollIntoView` · الانتقال لنتيجة بحث يمرّر لأعلى الصفحة ثم يقفز لمنتصف النتيجة (قفزتان) ← إن كانت الصفحة معروفة المقاس مرّر مباشرة لموضع النتيجة المحسوب من `vp`
- [ ] **464** م2 · P3 · perf · src/reader/PageView.tsx `canvasPixels` · فوق تكبير معيّن يُخفَّض `ratio` فتصبح الصفحة ضبابية عند 400–500% ← ارسم المنطقة الظاهرة فقط (`transform`+قصّ) بدقة كاملة فوق الصورة المصغرة
- [ ] **465** م3 · P3 · ux · src/reader/Reader.tsx `.zoom-value` · النسبة نص ثابت ← اجعلها زرًا يفتح قائمة قيم (50/100/150/200%، ملء العرض، الصفحة كاملة)
- [ ] **466** م2 · P3 · perf · src/reader/Reader.tsx `onScroll` · يحسب `visiblePages` ويبدّل صنف الشريط مع كل حدث تمرير ← اجمعها في `requestAnimationFrame`
- [ ] **467** م2 · P3 · perf · src/reader/Reader.tsx `rowOf` · `findIndex` خطي يُستدعى عدة مرات في كل تصيير ← خريطة صفحة→صف تُحسب مع `rows`
- [ ] **468** م2 · P3 · bug · src/reader/PageView.tsx `scale` state · خلال مهلة `ZOOM_SETTLE_MS` يكبر صندوق الصفحة لكن طبقة النص والروابط والتظليل تبقى بمقياس قديم فتنحرف النقرات ← طبّق `transform: scale(wanted/scale)` على الطبقات الثلاث حتى تنتهي المهلة

### C3 · التنقل ولوحة المفاتيح ورقم الصفحة

- [ ] **469** م1 · P2 · bug · src/reader/Reader.tsx `submitPage` (onBlur) · مجرد التركيز على حقل الصفحة ثم مغادرته (نقرة عرضية على الهاتف) يستدعي `goTo(current)` فيقفز لأعلى الصفحة ← لا تنتقل إن لم تتغيّر القيمة؛ وأزل الاستدعاء المزدوج Enter ثم blur
- [ ] **470** م2 · P2 · ux · src/reader/Reader.tsx `onKey` Escape · Esc يغلق المستند فورًا حتى مع نص محدد أو لوحة مفتوحة ← Esc أولًا يلغي التحديد، ثم يغلق اللوحة على الهاتف، ثم يخرج من ملء الشاشة، وأخيرًا يغلق
- [ ] **471** م1 · P2 · i18n · src/reader/Reader.tsx `onKey` · `Ctrl+F` يُقارن بـ`e.key` فقد لا يعمل مع تخطيط لوحة مفاتيح عربي (verify) ← استخدم `e.code === "KeyF"` كما في `KeyN`، ومثلها `?` عبر `e.code === "Slash"` مع Shift (التخطيط العربي يعطي «؟»)
- [ ] **472** م2 · P2 · feature · src/reader/Reader.tsx `onKey` · لا يوجد F3 / Ctrl+G / Shift+F3 للنتيجة التالية/السابقة ← مرّر `onFindNext(dir)` من `ReaderScreen` واربطه بالاختصارات، وأضفها إلى `ShortcutsDialog`
- [ ] **473** م2 · P2 · feature · src/reader/ReaderScreen.tsx `backTo` · زر «عودة إلى الصفحة» خطوة واحدة فقط ← سجل تنقل (رجوع/تقدّم) مع Alt+← / Alt+→ وزر رجوع الهاتف داخل القارئ قبل الإغلاق
- [ ] **474** م2 · P2 · feature · src/reader/Reader.tsx · لا توجد علامات مرجعية للمستخدم ← علامات لكل مستند في `prefs` (بمفتاح `docKey`، لا تكتب في الملف) مع تبويب في اللوحة واختصار `Ctrl+D`
- [ ] **475** م2 · P2 · feature · src/reader/Reader.tsx · (بقية #77 من IMPROVE-100) لا يوجد شريط سحب سريع للكتب الطويلة ← مقبض على حافة التمرير مع فقاعة رقم الصفحة أثناء السحب
- [ ] **476** م2 · P2 · ux · src/reader/Reader.tsx `view === "single"` · في عرض الصفحة الواحدة لا تنقل العجلة في آخر الصفحة ولا السحب الأفقي إلى الصفحة التالية ← عجلة عند الحافة/سحب أفقي على الهاتف ينادي `step(±1)` حسب الاتجاه
- [ ] **477** م1 · P2 · a11y · src/reader/Reader.tsx `scroller` `tabIndex={-1}` · لا يأخذ التركيز عند الفتح فلا تعمل Space/PageDown/الأسهم للتمرير حتى ينقر المستخدم (verify) ← `focus({ preventScroll: true })` على الحاوية عند الفتح و`tabIndex={0}` مع `aria-label`
- [ ] **478** م2 · P3 · bug · src/reader/Reader.tsx `onScroll` → `setPageInput` · أثناء كتابة رقم في الحقل يستبدله التمرير (قصور ذاتي) ← لا تحدّث `pageInput` وهو مُركَّز عليه
- [ ] **479** م3 · P3 · ux · src/reader/Reader.tsx `onKey` · Space وShift+Space لا تقلب الصفحة في العرض المفرد ← اربطهما بـ`step(±1)` في `single`
- [ ] **480** م3 · P3 · ux · src/reader/Reader.tsx `onKey` ArrowLeft/Right · عند تكبير الصفحة أعرض من الشاشة تقفز الأسهم صفحة بدل التمرير الأفقي ← إن كان هناك تمرير أفقي متاح دع الأسهم تمرّر
- [ ] **481** م3 · P3 · ux · src/reader/Reader.tsx `onKey` · الأسهم تقلب الصفحات حتى والتركيز داخل قائمة المصغرات أو الفهرس ← تجاهلها حين يكون الهدف داخل `.reader-panel`
- [ ] **482** م3 · P3 · feature · src/reader/Reader.tsx `onKey` · لا يوجد Ctrl+1 (الحجم الفعلي) ولا اختصار «الصفحة كاملة» ← Ctrl+1 → `manualScale=1`، Ctrl+2 → `fit="page"`
- [ ] **483** م3 · P3 · feature · src/reader/Reader.tsx `pageInput` · تسميات الصفحات في الملف (iv، 12) غير مدعومة ← اقرأ `doc.getPageLabels()` واعرض التسمية بجانب الرقم واقبلها في الحقل
- [ ] **484** م3 · P3 · feature · src/reader/Reader.tsx `onPageChange` · يُحفظ رقم الصفحة فقط فيعود المستخدم لأعلاها ← احفظ الكسر داخل الصفحة أيضًا وأعده عند الفتح
- [ ] **485** م3 · P3 · feature · src/reader/layout.ts `spreadGroups(n, true)` · الصفحتان المتقابلتان تفرد الغلاف دائمًا ← خيار «بدون غلاف منفصل» محفوظ في `DocView`
- [ ] **486** م2 · P3 · bug · src/reader/Reader.tsx `goTo` (single) · يصفّر `scrollTop` لكن لا `scrollLeft` فتفتح الصفحة التالية من منتصفها عند التكبير ← صفّر `scrollLeft` أيضًا (أو لبداية اتجاه القراءة)
- [ ] **487** م2 · P3 · bug · src/reader/Reader.tsx `setFull` · ضغط F11 مرتين أثناء مهلة `EXIT_MS` يطلق مؤقتين، والمؤقت لا يُلغى عند الإغلاق ← خزّن المؤقت في ref وألغه عند التبديل وعند الإزالة

### C4 · صحة البحث العربي

- [ ] **488** م1 · P2 · bug · src/text/search.ts `findMatches` · السطر الجديد `\n` لا يطابق المسافة، فعبارة تمتد على سطرين لا تُوجد أبدًا ← في `fold` حوّل `\n` وكل تتابع مسافات إلى مسافة واحدة مع الحفاظ على `map`
- [ ] **489** م1 · P2 · bug · src/text/search.ts `findMatches` · الاستعلام لا يُطبَّع NFC بينما النص مطبَّع، فالبحث الدقيق بحركات مكتوبة بترتيب مختلف (شدة+فتحة) يفشل ← `query.normalize("NFC")` قبل الطي
- [ ] **490** م1 · P2 · bug · src/text/arabic.ts `REMOVABLE` · علامات المصحف U+06D6–U+06ED وعلامات U+0610–U+061A لا تُتجاهل في البحث المرن فلا تُوجد الآيات ← وسّع النطاق واختبره على نص قرآني
- [ ] **491** م1 · P2 · bug · src/text/arabic.ts `foldChar` · الأرقام الهندية «٢٠٢٤» والفارسية لا تطابق «2024» ← اطوِها إلى ASCII في الوضع المرن (`parsePageNumber` يفعل ذلك أصلًا)
- [ ] **492** م1 · P2 · bug · src/text/arabic.ts `foldChar` · المحارف غير المرئية (ZWNJ/ZWJ U+200C/D، LRM/RLM U+200E/F، الشرطة اللينة U+00AD) تكسر المطابقة ← اعتبرها قابلة للحذف في الوضع المرن
- [ ] **493** م3 · P3 · feature · src/text/arabic.ts `FOLD` · التاء المربوطة/الهاء في آخر الكلمة («مدرسه» مقابل «مدرسة») لا تُطوى ← اطوِ `ة`→`ه` في الوضع المرن مع اختبار
- [ ] **494** م3 · P3 · feature · src/text/search.ts `fold` · البحث المرن لا يتجاهل تشكيل اللاتينية («resume» لا تجد «résumé») ← NFD وحذف `\p{Mn}` لللاتينية في الوضع المرن
- [ ] **495** م2 · P3 · bug · src/text/search.ts `findMatches` · الكلمات المقسومة بشرطة في آخر السطر («exam-\nple») لا توجد ← عند الطي أسقط «-\n» بين حرفين
- [ ] **496** م2 · P3 · bug · src/reader/ReaderScreen.tsx `pageLayout(...).catch` · فشل عابر في قراءة صفحة يُخزَّن نصًا فارغًا للأبد فلا تُبحث أبدًا في هذه الجلسة ← لا تخزّن الفشل في `layouts`، أعد المحاولة في البحث التالي
- [ ] **497** م3 · P3 · ux · src/reader/SearchPanel.tsx · استعلام من حركات فقط يُطوى إلى فراغ فيظهر «لا نتائج» بلا تفسير ← رسالة توضح أن الحركات تُتجاهل، أو فعّل الوضع الدقيق تلقائيًا
- [ ] **498** م3 · P3 · feature · src/text/search.ts `SearchOpts` · لا يوجد خيار «كلمة كاملة» ← `wholeWord` يتحقق من حدود `\p{L}` حول المطابقة (مع مراعاة السوابق العربية و/ب/ال كخيار)
- [ ] **499** م3 · P3 · quality · src/text/search.ts `findMatches(pages[])` · تُستدعى بمصفوفة من عنصر واحد ثم يُعاد ضبط `page` ← دالة `findInPage(text, q, opts)` وتبقى `findMatches` غلافًا

### C5 · واجهة البحث وأداؤه

- [ ] **500** م1 · P2 · bug · src/reader/ReaderScreen.tsx `onPick` (SearchPanel) · كل Enter للنتيجة التالية يضبط `backTo` على الصفحة الحالية فيشير زر العودة إلى النتيجة السابقة لا إلى مكان بدء البحث ← اضبطه فقط إن كان `null`
- [ ] **501** م1 · P2 · bug · src/reader/ReaderScreen.tsx `onPick` · النقر على النتيجة الحالية نفسها بعد التمرير بعيدًا لا يفعل شيئًا لأن `current` لم يتغيّر ← أضف رمز تركيز (`focusSeq`) يُمرَّر إلى `Reader` ليُعاد الانتقال حتى لو كان الفهرس نفسه
- [ ] **502** م1 · P2 · bug · src/reader/SearchPanel.tsx `results.slice(0, 500)` · بعد النتيجة 500 لا يظهر العنصر الحالي ولا يُمرَّر إليه ← نافذة حول `current` أو قائمة افتراضية، مع سطر «تُعرض أول 500»
- [ ] **503** م2 · P2 · ux · src/reader/ReaderScreen.tsx · على الهاتف Enter يغلق اللوحة ولا يبقى أي زر «التالي/السابق» فيعاد فتح اللوحة لكل نتيجة ← شريط بحث عائم صغير (عدّاد + سابق/تالي + إغلاق) يظهر في القارئ ما دام هناك استعلام
- [ ] **504** م2 · P2 · ux · src/reader/ReaderScreen.tsx `search.current` · البحث يبدأ دائمًا من أول المستند فيقفز من الصفحة 200 إلى الصفحة 3 ← اجعل النتيجة الأولى المحددة أول نتيجة عند الصفحة الحالية أو بعدها
- [ ] **505** م3 · P3 · ux · src/reader/SearchPanel.tsx `onKeyDown` · Esc في حقل البحث يمسح فقط ولا يعيد التركيز للصفحة ← Esc على حقل فارغ يعيد التركيز إلى `.reader-scroll` (ويغلق اللوحة على الهاتف)
- [ ] **506** م3 · P3 · ux · src/reader/SearchPanel.tsx `useEffect([focusToken])` · التركيز يحدث عند كل تركيب للتبويب فتفتح لوحة المفاتيح على الهاتف بمجرد تبديل التبويب ← ركّز فقط عند تغيّر `focusToken` الفعلي (Ctrl+F) لا عند التركيب
- [ ] **507** م2 · P3 · bug · src/reader/PageView.tsx `lastHit` · متغير وحدة عام: إعادة فتح المستند نفسه والبحث نفسه لا يمرّر إلى أول نتيجة ← صفّره عند تغيّر الاستعلام أو انقل الحالة إلى `ReaderScreen`
- [ ] **508** م3 · P3 · ux · src/reader/SearchPanel.tsx `search-status` · أثناء المسح يُعرض «جارٍ البحث…» بدل عدد النتائج حتى الآن ← اعرض «12+ نتيجة · الصفحة 40 من 300»
- [ ] **509** م3 · P3 · ux · src/reader/ReaderScreen.tsx `noText` · مستند ممسوح يمر على كل الصفحات قبل قول «لا نص قابل للبحث» ← استخدم نتيجة `looksScanned` المحسوبة عند الفتح لعرض الرسالة فورًا
- [ ] **510** م2 · P3 · bug · src/reader/SearchPanel.tsx `snippet` · القص عند ±32 قد يبدأ بحركة يتيمة أو نصف زوج بدائل ← وسّع الحدود إلى أقرب حرف أساس/مسافة
- [ ] **511** م2 · P3 · perf · src/text/search.ts `fold` · نص كل صفحة يُطوى من جديد مع كل استعلام ← خزّن النص المطوي و`map` لكل (صفحة، خيارات)
- [ ] **512** م2 · P3 · perf · src/reader/ReaderScreen.tsx حلقة البحث · استخراج النص صفحة بعد صفحة تسلسليًا ← دفعات متوازية (3–4 صفحات) عبر `Promise.all`
- [ ] **513** م3 · P3 · feature · src/reader/SearchPanel.tsx · لا يوجد سجل لآخر عمليات البحث ← آخر 5 استعلامات (محليًا) تظهر تحت الحقل الفارغ
- [ ] **514** م3 · P3 · ux · src/reader/SearchPanel.tsx · تغيير «مطابقة الحالة» يظهر حتى في مستند عربي بالكامل ← أخفِه أو عطّله إن لم يحوِ النص حروفًا لاتينية

### C6 · استخراج النص والتحديد والنسخ

- [ ] **515** م1 · P2 · bug · src/text/search.ts `groupLines` · عمودان على خط الأساس نفسه يُدمجان في سطر واحد فيختلط البحث والنسخ والعناوين ← افصل السطر عند فجوة أفقية كبيرة (> 2× حجم الخط) إلى كتل/أعمدة قبل `logical`
- [ ] **516** م1 · P2 · bug · src/text/search.ts `explode` · النص المدوَّر (b/c ≠ 0) يُوضع على `x + step*i` فتخطئ مواضع الحروف والتظليل في الجداول والعناوين الجانبية ← طبّق مصفوفة التحويل على الخطوة (اتجاه السطر) وجمّع الأسطر حسب زاويتها
- [ ] **517** م1 · P2 · bug · src/reader/PageView.tsx `readingOrderSelection` · يأخذ العنصر كاملًا حتى لو حُدد جزء منه، فتحديد كلمة من سطر يُنسخ السطر كله ← قصّ أول وآخر عنصر حسب `range.startOffset/endOffset`
- [ ] **518** م2 · P3 · bug · src/reader/PageView.tsx `readingOrderSelection` · يعمل فقط إذا كان التحديد عربيًا في أغلبه؛ تحديد لاتيني فيه عربية يُنسخ معكوسًا ← طبّقه متى احتوى التحديد أي حرف RTL
- [ ] **519** م3 · P3 · ux · src/reader/PageView.tsx cleanup `textDiv.replaceChildren()` · التحديد يضيع مع كل تكبير أو تغيير لون الصفحة ← حافظ على الطبقة حتى تجهز الجديدة (مع `update`) أو أعد التحديد بالإزاحات
- [ ] **520** م3 · P3 · feature · src/reader/Reader.tsx · Ctrl+A يحدد واجهة التطبيق كلها ← اعترضه في القارئ ليحدد نص الصفحة الحالية، وأضف «نسخ نص الصفحة» للوحة
- [ ] **521** م2 · P3 · bug · src/text/search.ts `explode` `step` · عرض الحرف يُفترض متساويًا داخل العنصر فينحرف التظليل في الخطوط اللاتينية المتناسبة ← قِس العرض النسبي بـ`measureText` بخط عام أو استخدم مواضع `textDivs`
- [ ] **522** م2 · P3 · bug · src/text/search.ts `groupLines` · الأرقام العلوية والحواشي (انزياح > نصف الحجم) تصبح أسطرًا مستقلة فتقطع الجملة ← اضمّ العنصر الصغير المتداخل رأسيًا مع سطر أكبر إليه
- [ ] **523** م2 · P3 · perf · src/text/search.ts `groupLines` · `lines.find` خطي لكل حرف (O(حروف × أسطر)) ← رتّب حسب y ثم امشِ مرة واحدة، أو فهرس بالدلاء
- [ ] **524** م2 · P3 · perf · src/text/search.ts `clustersOf` · ربط كل حركة بحرفها يمر على كل حروف السطر (تربيعي في سطر مشكول طويل) ← بحث ثنائي على `bases` المرتبة حسب x
- [ ] **525** م3 · P3 · quality · src/reader/PageView.tsx `itemOf` · إن اختلف `textDivs.length` عن `items.length` يُتخلى عن النسخ المرتب بصمت ← سجّل تحذيرًا في التطوير واربط بالفهرس الأصلي بدل الطول
- [ ] **526** م3 · P3 · ux · src/reader/reader.css `.link-layer` z-index 3 · الروابط فوق طبقة النص تمنع تحديد نص داخل منطقة رابط (فهرس مرتبط بالكامل) ← اسمح بالتحديد بالسحب (pointer-events أثناء السحب) أو ضع الرابط تحت النص مع معالج نقر

### C7 · الوضع الليلي والبني وقائمة اللون

- [ ] **527** م1 · P2 · a11y · src/reader/ToneMenu.tsx `role="menu"` · القائمة تحوي أزرارًا مقسّمة ومربع اختيار ليست عناصر قائمة (ARIA غير صالح) ولا يُحبس Tab فيها ← اجعلها `role="dialog"` (popover) بعناوين مجموعات، أو افصل الإعدادات عن عناصر القائمة
- [ ] **528** م1 · P2 · a11y · src/reader/ToneMenu.tsx `onClose` · عند الإغلاق لا يعود التركيز إلى زر القمر ← مرّر ref الزر وأعد التركيز إليه
- [ ] **529** م3 · P3 · ux · src/reader/Reader.tsx `KeyN` · N من وضع «بني» أو «تلقائي» يحوّل إلى ليل/نهار ويضيع الاختيار ← N يبدّل بين النهار وآخر لون غير نهاري اختاره المستخدم
- [ ] **530** م2 · P3 · perf · src/reader/PageView.tsx `[night]` dep · تغيير اللون يعيد رسم الصفحة كاملة بـpdf.js ← احتفظ بنسخة الرسم العادية (ImageBitmap) لإعادة التلوين فقط
- [ ] **531** م2 · P3 · perf · src/reader/night.ts `recolour` · `getImageData`/`putImageData` لصفحة كاملة على الخيط الرئيسي (24–64 MB) تسبب تقطعًا ← `OffscreenCanvas`/`transferToImageBitmap` إلى العامل أو معالجة شرائح
- [ ] **532** م2 · P3 · bug · src/reader/night.ts `worker.onerror` · خطأ واحد يوقف العامل نهائيًا للجلسة فتعود كل الصفحات للخيط الرئيسي ← أعد إنشاءه مرة واحدة قبل التخلي
- [ ] **533** م2 · P3 · perf · src/reader/night.ts `softenEdges` · يمر على الصفحة كاملة مرتين حتى لو كانت المنطقة المحفوظة صغيرة ← قيّد المرور بصندوق المنطقة المحفوظة
- [ ] **534** م2 · P3 · perf · src/reader/night.ts `dropInk` · يخزن `queue.slice()` لكل حرف كبير (ذاكرة كبيرة في صفحات العناوين الضخمة) ← خزّن الصندوق فقط وأعد الملء عند المسح
- [ ] **535** م2 · P3 · bug · src/reader/reader.css `.thumb-canvas` · يوجد لون خلفية لـ`.night` فقط؛ المصغرات البنية تومض أبيض قبل الرسم ← أضف `.thumb-canvas.sepia { background: var(--page-bg-sepia) }`
- [ ] **536** م3 · P3 · ux · src/reader/ToneMenu.tsx · لا معاينة: تغيير المستوى يعيد رسم كل الصفحات دون مؤشر ← مؤشر انشغال صغير على زر القمر أثناء إعادة التلوين
- [ ] **537** م3 · P3 · feature · src/reader/ToneMenu.tsx · لا يوجد خيار «إبقاء الصور كما هي/تعتيمها» ولا تباين عالٍ ← مستوى «تباين عالٍ» (أسود/أبيض نقي) لضعاف البصر
- [ ] **538** م3 · P3 · test · tests/reader/night.test.ts · لا اختبار لـ`applyNight` مع `cancelled()` يصبح true أثناء العامل (لا يجب أن يكتب على اللوحة) ← اختبار happy-dom مع canvas وهمي
- [ ] **539** م3 · P3 · quality · src/reader/PageView.tsx `tone` · مفتاح النغمة يُبنى يدويًا هنا ومفتاح `nightLut` في night.ts بصيغة أخرى ← دالة `toneKey(o)` واحدة في night.ts

### C8 · الروابط والفهرس ومعلومات المستند

- [ ] **540** م1 · P2 · security · src/reader/PageView.tsx `<a href>` · النقر الأوسط/Ctrl+نقر على رابط لا يمر بـ`onClick` فقد يفتح الـwebview الرابط أو نافذة جديدة متجاوزًا `openLink` (verify) ← `onAuxClick` و`onMouseDown(button=1)` مع `preventDefault`، و`draggable={false}`
- [ ] **541** م1 · P2 · security · src/reader/links.ts `openLink` · رابط خارجي من PDF غير موثوق يُفتح بنقرة واحدة دون إظهار وجهته على الهاتف (لا يوجد `title` باللمس) ← تأكيد صغير يعرض النطاق قبل الفتح (مع «لا تسأل لهذا الملف»)
- [ ] **542** م2 · P2 · ux · src/reader/OutlinePanel.tsx `here` · الفصل الحالي غير ممرَّر إليه في الفهرس الطويل ← `scrollIntoView({block:"nearest"})` للعنصر `aria-current` عند الفتح وتغيّر الصفحة
- [ ] **543** م2 · P2 · feature · src/reader/outline.ts `flattenOutline` · الفهرس مسطّح دائمًا بلا طي، فكتاب بآلاف المداخل يصعب تصفحه ← احتفظ بالشجرة (`children`) واعرض أسهم طي/فتح مع `role="tree"`
- [ ] **544** م3 · P3 · feature · src/reader/links.ts `pageLinks` · روابط الأفعال المسماة (NextPage/PrevPage/FirstPage/LastPage) تُسقط ← اقرأ `a.action` وحوّلها إلى صفحة
- [ ] **545** م3 · P3 · feature · src/reader/outline.ts `pageOf` · الوجهة الصريحة XYZ تحمل موضعًا لكن يُستخدم رقم الصفحة فقط فيذهب لأعلاها ← أعد `{page, top}` وانتقل إلى `top` المحوَّل بـ`vp`
- [ ] **546** م2 · P3 · perf · src/reader/links.ts `pageLinks` · `await pageOf` تسلسلي لكل رابط ← `Promise.all`
- [ ] **547** م2 · P3 · perf · src/reader/outline.ts `flattenOutline` · `getDestination` تسلسلي لكل عقدة؛ فهرس كبير بطيء ← وازِ لكل مستوى مع الحفاظ على الترتيب
- [ ] **548** م2 · P3 · bug · src/reader/OutlinePanel.tsx · عنوان فارغ بعد `trim` يعطي زرًا فارغًا ← بديل «الصفحة N»
- [ ] **549** م2 · P3 · bug · src/reader/outline.ts `flattenOutline` · مداخل الفهرس التي هي روابط ويب أو أفعال تُسقط بصمت ← اعرض روابط الويب (عبر `safeUrl`) بأيقونة خارجية
- [ ] **550** م3 · P3 · ux · src/reader/OutlinePanel.tsx · بناء فهرس من العناوين يقرأ حتى 400 صفحة مع «جارٍ التحميل» فقط ← نسبة تقدم «يقرأ الصفحة 120 من 400»
- [ ] **551** م2 · P3 · bug · src/reader/OutlinePanel.tsx `here` · يفترض أن المداخل مرتبة حسب الصفحة ← اختر المدخل ذا أكبر `page <= current`، لا آخر واحد في الترتيب
- [ ] **552** م2 · P3 · bug · src/reader/InfoPanel.tsx `doc.getPage(1)` · بلا `catch` داخل `Promise.all`؛ فشلها يُفرغ اللوحة كلها ← `.catch(() => null)` واستبعاد صف المقاس فقط
- [ ] **553** م3 · P3 · feature · src/reader/InfoPanel.tsx · لا يعرض الموضوع والكلمات المفتاحية والتشفير والصلاحيات ولا تعدد مقاسات الصفحات ← صفوف `Subject` و`Keywords` و«محمي بكلمة مرور» و«مقاسات مختلطة» (نصوص en/ar)
- [ ] **554** م2 · P3 · bug · src/reader/docInfo.ts `formatBytes` · 1048575 بايت تُعرض «1024 KB» ← انتقل للوحدة التالية بعد التقريب
- [ ] **555** م2 · P3 · i18n · src/reader/docInfo.ts `formatBytes`/`paperLabel` · «KB/MB» و«mm» لاتينية في الواجهة العربية ← وحدات من `t` («ك.ب»، «مم»)
- [ ] **556** م2 · P3 · perf · src/reader/InfoPanel.tsx deps `[t]` · تغيير اللغة يعيد جلب البيانات الوصفية ← اجلب مرة لكل `doc` ونسّق عند التصيير
- [ ] **557** م3 · P3 · feature · src/reader/ReaderScreen.tsx · المرفقات داخل PDF غير معروضة ← تبويب «مرفقات» من `doc.getAttachments()` يحفظ كل مرفق كملف جديد
- [ ] **558** م3 · P3 · feature · src/reader/PageView.tsx · تعليقات PDF (Text/FreeText popups) مرسومة كأيقونات فقط ولا يُقرأ محتواها ← قائمة «تعليقات» في اللوحة من `getAnnotations` (`contentsObj`) مع الانتقال إليها
- [ ] **559** م3 · P3 · feature · src/reader/PageView.tsx · طبقات المحتوى الاختياري (OCG) لا يمكن إخفاؤها ← `doc.getOptionalContentConfig()` وتمريره إلى `render` مع قائمة تبديل

### C9 · المصغرات واللوحة الجانبية والهاتف

- [ ] **560** م1 · P2 · perf · src/reader/Thumbnails.tsx · يُنشئ زرًا ومراقبًا لكل صفحة (2000 صفحة = 2000 عنصر) ← قائمة افتراضية بارتفاع ثابت تركّب النافذة الظاهرة فقط
- [ ] **561** م1 · P2 · perf · src/pdf/useNear.ts `rootMargin` · المراقب على نافذة العرض، والهامش لا يُطبق على حاوية تمرير اللوحة فلا يُحمَّل مسبقًا شيء (verify) ← اقبل `root` (عنصر `.panel-body`) في `watchNear`
- [ ] **562** م1 · P2 · perf · src/pdf/PdfThumb.tsx · كل خروج/عودة للمصغرة أو تبديل تبويب يعيد الرسم (وتمريرة الليل) ← كاش `ImageBitmap` لكل (doc، صفحة، لون، عرض) بحجم محدود
- [ ] **563** م1 · P2 · bug · src/reader/ReaderScreen.tsx `ratio` · ارتفاع كل المصغرات من نسبة الصفحة 1، فصفحة أفقية تأخذ صندوقًا خاطئًا ← استخدم مقاسات الصفحات من `Reader` (`sizes`) لكل مصغرة
- [ ] **564** م2 · P3 · perf · src/pdf/PdfThumb.tsx · رسم المصغرات ينافس رسم الصفحة الرئيسية عند الفتح ← أجّلها حتى تنتهي الصفحة الظاهرة (نفس طابور الأولوية)
- [ ] **565** م3 · P3 · ux · src/reader/Thumbnails.tsx `scrollIntoView smooth` · أثناء التمرير السريع يتغير `current` باستمرار فتتصارع حركات التمرير، وقد يمرّر الحاويات الأب أيضًا (verify) ← اضبط `scrollTop` للوحة مباشرة، وsmooth فقط للقفزات وبلا smooth مع reduced-motion
- [ ] **566** م2 · P3 · bug · src/reader/Thumbnails.tsx `THUMB_W`/`WIDE` · يُحسبان مرة عند التحميل ← احسبهما من عرض اللوحة الفعلي (ResizeObserver)
- [ ] **567** م3 · P3 · ux · src/reader/ReaderScreen.tsx `panelOpen`/`tab` · حالة اللوحة والتبويب لا تُحفظ بين المستندات على سطح المكتب ← احفظهما في `prefs`
- [ ] **568** م3 · P3 · feature · src/reader/reader.css `.reader-panel` · عرض اللوحة ثابت 260/300px ← مقبض سحب لتغيير العرض يُحفظ
- [ ] **569** م2 · P3 · a11y · src/reader/Thumbnails.tsx `Thumb` · الزر يحمل رقمًا فقط ولا تنقل بالأسهم بين المصغرات ← `aria-label={t.recentPage(page)}` وأسهم أعلى/أسفل تنقل التركيز
- [ ] **570** م1 · P2 · bug · src/reader/reader.css `.reader-back-chip` · على الهاتف `bottom: 24px` فوق شريط القارئ السفلي فيغطي أزراره (verify) ← ارفعه فوق ارتفاع الشريط (`calc(var(--bar-h) + …)`)
- [ ] **571** م3 · P3 · ux · src/reader/ReaderScreen.tsx `pick` · على الهاتف اختيار مصغرة يغلق اللوحة دائمًا حتى لمن يريد تصفح عدة صفحات ← أبقها مفتوحة عند المصغرات واغلقها عند الفهرس/البحث، أو خيار
- [ ] **572** م3 · P3 · ux · src/reader/ReaderScreen.tsx `useBack` · على الهاتف رجوع النظام يغلق اللوحة، لكن رجوع آخر بعد قفزة لا يعود للصفحة السابقة ← اربط `backTo` بمكدس الرجوع قبل إغلاق القارئ
- [ ] **573** م3 · P3 · quality · src/reader/ReaderScreen.tsx `doc.getPage(1)` · يكرر جلب الصفحة 1 الذي يفعله `Reader` أصلًا ← مرّر المقاسات من `Reader` عبر `api`

### C10 · ملء الشاشة وكلمة المرور وفتح الملف

- [ ] **574** م1 · P2 · security · src/pdf/openPdf.ts `getDocument` · لا يُمرَّر `isEvalSupported: false`، وهو التخفيف الموصى به لثغرات تنفيذ الشيفرة في pdf.js (مثل CVE-2024-4367) (verify) ← أضفه (ومعه `enableXfa: false` صراحة) واختبر أن الخطوط تُرسم
- [ ] **575** م1 · P2 · bug · src/pdf/openPdf.ts `toPdfError` · كل خطأ غير كلمة المرور يصبح «not-a-pdf» حتى نفاد الذاكرة أو فشل العامل ← ميّز `InvalidPDFException` و`MissingPDFException` عن غيرهما وأعد «read-failed» للباقي
- [ ] **576** م1 · P2 · bug · src/reader/PasswordPrompt.tsx `useEffect([wrong])` · محاولتان خاطئتان متتاليتان لا تغيّران `wrong` فلا يُحدد الحقل ولا يُعاد إعلان الخطأ ← مرّر عدّاد محاولات أو `key` جديدًا، وامسح الحقل وحدّده
- [ ] **577** م1 · P2 · bug · src/reader/Reader.tsx `fullscreenchange` · في Tauri سطح المكتب الخروج من ملء الشاشة عبر النظام (زر macOS الأخضر/Esc) لا يُحدّث `full` فيبقى الشريط مخفيًا (verify) ← استمع إلى `onResized`/`isFullscreen()` من نافذة Tauri
- [ ] **578** م3 · P3 · ux · src/reader/PasswordPrompt.tsx `.scrim onClick` · نقرة خارج الحوار تلغي وتضيع كلمة المرور المكتوبة ← لا تلغِ بالنقر خارجًا إن كان الحقل غير فارغ
- [ ] **579** م3 · P3 · ux · src/reader/PasswordPrompt.tsx `onSubmit` · لا حالة انشغال أثناء الفتح فيمكن الإرسال مرتين ← `busy` يعطّل الزر ويُظهر مؤشرًا
- [ ] **580** م3 · P3 · ux · src/reader/PasswordPrompt.tsx · لا تنبيه عند تفعيل Caps Lock ← `e.getModifierState("CapsLock")` ونص تنبيه en/ar
- [ ] **581** م2 · P3 · perf · src/pdf/openPdf.ts `bytes.slice()` · نسخة كاملة دائمًا تضاعف الذاكرة لملف 200 MB على أندرويد ← انسخ فقط عند الحاجة لإعادة المحاولة (احتفظ بالأصل وأرسل نسخة في محاولة كلمة المرور فقط) (verify)
- [ ] **582** م2 · P3 · perf · src/pdf/openPdf.ts `getDocument` · لا حد لحجم الصور (`maxImageSize`/`canvasMaxAreaInBytes`) فصورة ضخمة قد تُسقط الـWebView على أندرويد ← قيم محافظة على `isAndroid()`
- [ ] **583** م2 · P3 · bug · src/pdf/openPdf.ts `await doc.getPage(1)` · ملف صفحته الأولى تالفة يُرفض كله رغم سلامة الباقي ← افتحه وأظهر خطأ الصفحة في `PageView` بدل رفض المستند
- [ ] **584** م3 · P3 · quality · src/pdf/openPdf.ts `hasText` · غير مستخدم إلا في الاختبار ويكرر `looksScanned` ← احذفه وانقل الاختبارين إلى `tests/pdf/scanned.test.ts`
- [ ] **585** م2 · P3 · perf · src/pdf/scanned.ts `looksScanned` · يقرأ نص الصفحات 1–3 ثانية بعد أن قرأها `Reader` لكشف الاتجاه ← كاش النص المشترك (المجموعة 12)
- [ ] **586** م3 · P3 · feature · src/reader/Reader.tsx `full` · في ملء الشاشة لا يظهر رقم الصفحة أبدًا ← مؤشر «12 / 300» يظهر لثانيتين عند تغيّر الصفحة ثم يختفي
- [ ] **587** م3 · P3 · feature · src/reader/Reader.tsx `full` · لا نقرة لإظهار الشريط مؤقتًا في ملء الشاشة (هاتف) ← نقرة في وسط الصفحة تُظهر الشريط ثم تخفيه بعد 3 ثوانٍ
- [ ] **588** م2 · P3 · bug · src/reader/reader.css `:root[data-fullscreen] .scrim` · تُخفي كل الستائر ومنها ستارة حوار الاختصارات ← قصرها على ستارة اللوحة (`.reader-body .scrim`)
- [ ] **589** م3 · P3 · feature · src/reader/Reader.tsx · لا طباعة من القارئ (Ctrl+P) (verify) ← على سطح المكتب افتح الملف في عارض النظام للطباعة، وعلى أندرويد استخدم طباعة WaraqPlugin الموجودة

### C11 · إمكانية الوصول والأنماط والنصوص

- [ ] **590** م1 · P2 · a11y · src/reader/PageView.tsx `.link-layer a` · الروابط بلا نص فيقرأها قارئ الشاشة «رابط» فارغًا ← `aria-label` = الرابط أو «انتقل إلى الصفحة N» (نص جديد en/ar)
- [ ] **591** م1 · P2 · a11y · src/reader/PageView.tsx `.page` · الصفحة لا تحمل اسمًا ولا دورًا فلا يعرف قارئ الشاشة أين هو ← `role="region"` و`aria-label={t.pageOfN(page, n)}`
- [ ] **592** م1 · P2 · a11y · src/reader/ReaderScreen.tsx `panel-tabs` · `role="tab"` بلا `aria-controls` ولا `tabpanel` ولا تنقل بالأسهم ← `id`/`aria-controls`، `role="tabpanel"` على `.panel-body`، أسهم وHome/End مع tabindex متنقل
- [ ] **593** م2 · P3 · a11y · src/reader/Reader.tsx `current` · تغيّر الصفحة لا يُعلن ← منطقة `aria-live="polite"` مخفية تعلن «الصفحة 5 من 20» بعد توقف التمرير
- [ ] **594** م2 · P3 · a11y · src/reader/Reader.tsx `.zoom-value` · تغيّر نسبة التكبير لا يُعلن ← `aria-live="polite"` أو إعلان عبر المنطقة نفسها
- [ ] **595** م2 · P3 · a11y · src/reader/SearchPanel.tsx `aria-live` · كل دفعة من 10 صفحات تعلن «جارٍ البحث…» فيثرثر قارئ الشاشة ← أعلن عند البدء والانتهاء فقط
- [ ] **596** م2 · P3 · a11y · src/reader/Reader.tsx `.reader-tools` · الأزرار الكثيرة بلا `role="toolbar"` ← `role="toolbar"` مع `aria-label` وتنقل بالأسهم
- [ ] **597** م2 · P3 · a11y · src/reader/Reader.tsx زر القمر · `aria-pressed` مع `aria-haspopup` على زر واحد متناقضان ← أزل `aria-pressed`
- [ ] **598** م2 · P3 · a11y · src/reader/reader.css `.hl` · التظليل خلفيات فقط فيختفي في `forced-colors` ← `@media (forced-colors: active)` بإطار `Highlight`
- [ ] **599** م2 · P3 · a11y · src/reader/reader.css `.reader-page input`/`.search-box input` · (بقية #66/#67) ارتفاعا 34 و38px دون 44px على اللمس، و`.check input` 16px ← وسّع منطقة اللمس على `pointer: coarse`
- [ ] **600** م3 · P3 · quality · src/reader/reader.css `.page-skeleton`/`@keyframes skeleton`/`.reader-progress transition: width` · قواعد ميتة يلغيها motion.css (`!important` و`sweep`) وتخالف قاعدة «كل keyframes في motion.css» ← احذفها
- [ ] **601** م3 · P3 · quality · src/reader/reader.css `@keyframes tone-menu-in` · keyframe خارج motion.css وبلا تسوية reduced-motion ← انقله إلى motion.css
- [ ] **602** م3 · P3 · quality · src/reader/reader.css · قيم خام كثيرة (56px، 34px، 22px، 260/300px، 9px، 3px 7px، 12px، 64px) ← رموز `--sp-*`/متغيرات `--reader-bar-h` و`--reader-panel-w` في tokens.css
- [ ] **603** م2 · P3 · bug · src/reader/reader.css `@media (max-width:719px) .page-row` · `padding-inline` معرّف مرتين (sp-2-5 ثم sp-2) ويخالف تعليق «يطابق PAD» (10px) ← قاعدة واحدة تطابق `PAD`
- [ ] **604** م3 · P3 · quality · src/reader/reader.css `.tone-menu` `bottom: calc(64px …)` · رقم سحري مرتبط بارتفاع الشريط ← متغير `--reader-bar-h` مشترك
- [ ] **605** م3 · P3 · quality · src/reader/reader.css `.reader-unfull` `transition: opacity var(--t-fast) ease` · `ease` خام ← `var(--ease-out)`
- [ ] **606** م2 · P3 · i18n · src/reader/SearchPanel.tsx `${current+1} / ${searchCount(n)}` · تركيب «1 / 5 نتائج» ركيك بالعربية ← نص `t.searchPosition(i, n)` («النتيجة 1 من 5»)
- [ ] **607** م2 · P3 · i18n · src/reader/SearchPanel.tsx `t.recentPage` · عنوان مجموعة النتائج يعيد استخدام نص «الأخيرة» ← نص مستقل `t.resultPage`
- [ ] **608** م2 · P3 · i18n · src/reader/ShortcutsDialog.tsx `rows` · لا يذكر PageUp/PageDown وCtrl+عجلة وEnter/Shift+Enter في البحث ← صفوف جديدة بنصوص en/ar
- [ ] **609** م3 · P3 · quality · src/reader/ShortcutsDialog.tsx `navigator.platform` · خاصية مهجورة ← `navigator.userAgentData?.platform` مع بديل
- [ ] **610** م2 · P3 · i18n · src/reader/Reader.tsx `Math.round(scale*100)%` · الأرقام وعلامة % دون `Intl.NumberFormat` (بقية #82) ← `fmtNum`/`style:"percent"`

### C12 · جودة الكود والاختبارات

- [ ] **611** م1 · P2 · quality · src/reader/Reader.tsx · 700 سطر تجمع التكبير والقرص والعجلة والمفاتيح وملء الشاشة والشريط ← (بقية #86) استخرج `useZoomScroller` (live/commit/focal/pinch/wheel) مشتركًا مع المحرر
- [ ] **612** م3 · P3 · quality · src/reader/Reader.tsx `onKey` · معالج المفاتيح الطويل داخل المكوّن ← `useReaderKeys(actions)` مع جدول اختصارات يقرأه `ShortcutsDialog` أيضًا (مصدر واحد)
- [ ] **613** م3 · P3 · quality · src/reader/Reader.tsx `<header>` · شريط الأدوات ~140 سطرًا من JSX ← مكوّن `ReaderToolbar`
- [ ] **614** م1 · P2 · quality · src/reader/ReaderScreen.tsx + Reader.tsx + OutlinePanel.tsx + scanned.ts · أربعة مسارات تستخرج نص الصفحات كلٌّ على حدة ← وحدة `src/text/layoutCache.ts` لكل مستند (WeakMap بالـdoc) يستخدمها الكل
- [ ] **615** م1 · P2 · quality · src/reader/pageImages.ts `drawnImages` · يعتمد على `_internalRenderTask.operatorList` الخاص بـpdf.js فيتعطل بصمت عند الترقية (الصور تُقلب في الليل) ← اختبار يفشل إن غاب الحقل، وبديل `page.getOperatorList()`
- [ ] **616** م3 · P3 · quality · src/reader/PageView.tsx + src/text/search.ts · (بقية #89) تحويلات `as never`/`as unknown as GlyphItem[]` ← دالة `textItems(content): GlyphItem[]` مكتوبة الأنواع
- [ ] **617** م3 · P3 · quality · src/reader/Reader.tsx `useAppDark` · يكرر حالة السمة بـMutationObserver ← صدّر `useTheme()` من `shell/themeSwitch.ts`
- [ ] **618** م3 · P3 · quality · src/reader/Reader.tsx `ReaderApi`/`api` · النوع المصدَّر لا يطابق ما يُمرر للوحة، والكائن يُنشأ كل تصيير ← نوع `PanelApi` كامل و`useMemo`
- [ ] **619** م3 · P3 · quality · src/reader/ReaderScreen.tsx `goRef`/`api` · مرجعان لنفس الشيء ← ref واحد
- [ ] **620** م3 · P3 · quality · tests/search.test.ts, tests/arabic.test.ts, tests/layout.test.ts, tests/highlight.test.ts, tests/outline.test.ts, tests/openPdf.test.ts, tests/pageCanvas.test.ts, tests/pageMemory.test.ts · لا تعكس بنية `src/` كما يشترط CLAUDE.md، وللفهرس ملفا اختبار في مكانين ← انقلها إلى `tests/text/` و`tests/reader/` و`tests/pdf/` وادمج اختباري outline
- [ ] **621** م1 · P2 · test · tests/reader · لا اختبار لـ`readingOrderSelection` (نسخ عربي بترتيب القراءة) ← اختبار happy-dom بطبقة نص وهمية و`Range`
- [ ] **622** م1 · P2 · test · tests/reader · لا اختبار لمكوّن `Reader` (مفاتيح، حقل الصفحة، Esc، blur) ← اختبار happy-dom بمستند وهمي يغطي `submitPage` و`onKey`
- [ ] **623** م1 · P2 · test · tests/reader · لا اختبار لحلقة البحث في `ReaderScreen` (إلغاء استعلام أقدم، الدفعات، `noText`) ← استخرجها إلى `searchDocument(doc, q, opts, onBatch, signal)` نقية واختبرها
- [ ] **624** م3 · P3 · test · tests/layout.test.ts · `parsePageNumber` بلا اختبار (أرقام هندية/فارسية/فارغ) ← حالات جدولية
- [ ] **625** م3 · P3 · test · tests/search.test.ts · لا اختبار للمطابقة عبر سطرين ولا لعلامات المصحف ولا للأرقام الهندية ولا لاستعلام غير مطبَّع NFC ← حالات تفشل الآن وتنجح بعد إصلاحات المجموعة 4
- [ ] **626** م3 · P3 · test · tests/search.test.ts · لا اختبار لعمودين على خط أساس واحد ولا لنص مدوَّر ← fixture صغيرة بـpdf-lib
- [ ] **627** م3 · P3 · test · tests/reader/links.test.ts · لا اختبار لوجهة مسماة غير موجودة ولا لوجهة فارغة في `pageOf` ← حالتان تعيدان null
- [ ] **628** م3 · P3 · test · tests/reader · لا اختبار لـ`SearchPanel` (`step` يلتف، Enter/Shift+Enter، ما بعد 500) ولا لـ`ToneMenu` (أسهم، Esc) ← اختبارات happy-dom
- [ ] **629** م3 · P3 · test · tests/reader · لا اختبار لـ`PasswordPrompt` (Esc يلغي، الإرسال معطل مع حقل فارغ، تكرار الخطأ) ← اختبار happy-dom
- [ ] **630** م3 · P3 · test · tests/reader · `setFullscreen` بلا اختبار (السمة `data-fullscreen` والمسار خارج Tauri) ← اختبار happy-dom مع `requestFullscreen` وهمي
- [ ] **631** م3 · P3 · test · tests/layout.test.ts · `rowScales` بلا حالة لصفحة بمقاس صفري ولا لتقييد الملاءمة ← حالتان تثبتان إصلاحي المجموعة 2

## D · المحرّر (src/editor)


### D1 · حفظ الملف وكتابة العلامات (write.ts)

- [ ] **632** م1 · P2 · bug · src/editor/write.ts `drawTextBox` · مربعات النص تُرسم دائمًا داخل محتوى الصفحة حتى بلا «تثبيت»، فلا يمكن تعديلها بعد إعادة الفتح وهذا يناقض نص edFlattenSub ← اكتبها كتعليق FreeText بمظهر مشكَّل (AP) وارسمها في الصفحة فقط عند flatten
- [ ] **633** م1 · P2 · bug · src/editor/write.ts `writeMarks` · النص يُرسم في المحتوى والتعليقات فوقه دائمًا، فترتيب «إلى الأمام/الخلف» (reorder) يُهمل لمربع نص فوق مستطيل معبّأ ← بعد تحويل النص إلى FreeText يتبع الترتيب ترتيب Annots، أو احسب الترتيب عند flatten
- [ ] **634** م1 · P2 · perf · src/editor/write.ts `writeMarks` · كل علامة صورة تستدعي embedPng/embedJpg، فالتوقيع نفسه على 10 صفحات يُضمَّن 10 مرات ← خزّن الصور المضمّنة في Map حسب هوية `m.bytes`
- [ ] **635** م1 · P2 · perf · src/editor/EditorScreen.tsx `save` · fillFields يحفظ الملف ثم writeMarks يحلّله ويضمّن الخطوط من جديد: تحليلان وحفظان ونسختان من الخطوط ← مرّر PDFDocument واحدًا وFonts واحدًا عبر الخطوتين واحفظ مرة واحدة
- [ ] **636** م1 · P2 · bug · src/editor/EditorScreen.tsx `save` · `await editorFonts()` يُنتظر دائمًا، فإن فشل جلب الخطوط فشل حفظ ملف فيه رسم بالقلم فقط ← اجلب الخطوط بكسل فقط عند وجود نص أو حقل نصي
- [ ] **637** م1 · P2 · security · src/editor/write.ts `writeMarks` · `pdf.save` يعيد كتابة الملف كاملًا فيُبطل أي توقيع رقمي موجود دون تنبيه ← اكتشف حقول /Sig ذات /V وحذّر قبل الحفظ (أو حفظ تزايدي incremental لاحقًا)
- [ ] **638** م2 · P3 · bug · src/editor/write.ts `embedFonts` · الخطّان يُضمَّنان دائمًا ولو كان النص لاتينيًا فقط، فيُكتب خط فرعي فارغ ← ضمّن كل خط عند أول استعمال فعلي (getter كسول)
- [ ] **639** م2 · P3 · bug · src/editor/write.ts `writeMarks` · `M: PDFString.fromDate(new Date())` يغيّر تاريخ تعديل كل التعليقات المستوردة غير المعدّلة ← احتفظ بـM والـNM الأصليين للعلامات المستوردة غير المتغيّرة
- [ ] **640** م3 · P3 · feature · src/editor/write.ts `writeMarks` · لا /T (الكاتب) ولا /CreationDate ولا /Subj في التعليقات ← أضف اسم كاتب اختياري من الإعدادات وتاريخ الإنشاء
- [ ] **641** م2 · P3 · bug · src/editor/write.ts `describe` note · تعليق Text بلا علَمي NoZoom|NoRotate (F=28) ولا Popup، فبعض القرّاء يكبّرون الأيقونة أو لا يعرضون المحتوى (verify) ← F: 4|8|16 وأضف تعليق Popup مرتبطًا
- [ ] **642** م2 · P3 · bug · src/editor/write.ts `describe` highlight · المظهر يرسم اللون معتمًا بـMultiply بينما المعاينة في EditorPage شفافة 0.4، فالناتج أغمق مما يُرى ← وحّد: Multiply معتم في المعاينة أيضًا أو ca مطابق
- [ ] **643** م3 · P3 · quality · src/editor/write.ts `describe` underline/strike · موضع الخط وسمكه (0.48، 0.07) يختلفان عن EditorPage (0.45، 0.05) ← ثوابت مشتركة في geometry.ts
- [ ] **644** م2 · P3 · bug · src/editor/write.ts `writeMarks` flatten · «التثبيت» يثبّت علامات المحرّر فقط ويترك تعليقات الملف غير المستوردة (Stamp، FreeText أجنبي) قابلة للتعديل ← ثبّت كل تعليق له AP ما عدا الروابط والملاحظات
- [ ] **645** م2 · P3 · security · src/editor/EditorScreen.tsx save dialog · التوقيع المضاف يُحفظ كتعليق Stamp يمكن لأي أحد نقله أو نسخه ← فعّل flatten تلقائيًا (أو اقترحه) عند وجود علامة توقيع
- [ ] **646** م3 · P3 · ux · src/editor/EditorScreen.tsx save dialog · لا اختيار لاسم الملف الناتج قبل الحفظ (بند REVIEW-TODO مفتوح) ← حقل اسم بقيمة suffixName الافتراضية
- [ ] **647** م3 · P3 · ux · src/editor/EditorScreen.tsx `saved` · بعد الحفظ لا زر «افتحه في القارئ» ← أضف إجراء يفتح الناتج عبر openDocument
- [ ] **648** م3 · P3 · feature · src/editor/EditorScreen.tsx Save button · زر الحفظ معطّل حين لا تغيير، فلا يمكن تثبيت نموذج أو تعليقات ملف دون لمسه ← اسمح بالحفظ مع flatten حتى بلا تغييرات
- [ ] **649** م3 · P3 · quality · src/editor/write.ts imports · سطر فارغ داخل قائمة الاستيراد من pdf-lib وأنواع `as never` في ctx.obj/fontkit.create ← أنواع مساعدة بدل as never (بند 89 من IMPROVE-100)

### D2 · التعليقات الموجودة في الملف (annots.ts)

- [ ] **650** م1 · P2 · bug · src/editor/annots.ts `markOf` FreeText · FreeText مستورد يُعاد كنص مرسوم في الصفحة، فيضيع كونه تعليقًا وتضيع الحدود والخلفية والنص المنسّق (RC) وخط الاستدعاء (CL) ← لا تستورد FreeText الذي له RC أو IT=FreeTextCallout أو BS/IC، أو احفظه كـFreeText
- [ ] **651** م1 · P2 · bug · src/editor/annots.ts `importAnnots` · ردود التعليقات (/IRT) تُستورد ملاحظات منفصلة ويبقى مرجعها إلى تعليق محذوف ← تجاهل التعليقات ذات IRT واتركها مع أصلها، أو لا تستورد أصلًا له ردود
- [ ] **652** م1 · P2 · bug · src/editor/annots.ts `markOf` · التعليقات المقفلة (F&128 Locked) أو ReadOnly (64) تُستورد قابلة للحذف والتحريك ← اتركها في الملف كما هي
- [ ] **653** م2 · P3 · bug · src/editor/annots.ts `markOf` · NoView (F&32) لا يُفحص مع Hidden، والكتابة تفرض F:4 فتضيع الأعلام الأصلية ← تجاهل NoView واحفظ F الأصلي في العلامة
- [ ] **654** م2 · P2 · feature · src/editor/annots.ts `markOf` Stamp · الصور والتواقيع والأختام التي كتبها ورق نفسه (Stamp) لا تعود علامات، فلا يمكن نقل التوقيع أو حذفه بعد إعادة الفتح ← تعرّف على Stamp بـNM/مفتاح خاص واستخرج XObject الصورة إلى علامة image
- [ ] **655** م2 · P3 · bug · src/editor/annots.ts `markOf` · T والـCreationDate والـSubj والـNM الأصلية تضيع عند إعادة الكتابة ← احملها في حقل `meta` اختياري في Mark وأعد كتابتها
- [ ] **656** م2 · P3 · bug · src/editor/annots.ts `markOf` Ink · نقاط InkList (مضلّع) تُرسم بعد الاستيراد بـsmoothCurve فيتغيّر شكل الحبر الأجنبي ← علم `smooth:false` للعلامات المستوردة يرسم خطوطًا مستقيمة
- [ ] **657** م2 · P3 · bug · src/editor/annots.ts `markOf` FreeText · `at: [x0 + 2, y1 - 2]` يفترض صفحة غير مدوّرة؛ على صفحة /Rotate 90 يقع النص في غير مكانه ← استعمل زاوية Rect المرئية حسب دوران الصفحة
- [ ] **658** م2 · P3 · bug · src/editor/annots.ts `parseDA` · ألوان CMYK (`k`) في DA تُقرأ أسود ← أضف نمط `c m y k k` وحوّله بـrgbOfArray
- [ ] **659** م2 · P3 · bug · src/editor/annots.ts `markOf` Line · رأس السهم يُقرأ من LE[1] فقط؛ سهم في البداية (LE[0]) يضيع ← دعم السهم المعكوس أو المزدوج (انظر ميزة السهم المزدوج)
- [ ] **660** م1 · P2 · perf · src/editor/annots.ts `importAnnots` · وجود تعليقات يجبر على `pdf.save` كامل قبل ظهور أي صفحة، بطيء في الملفات الكبيرة ← مرّر الأصل إلى pdf.js وأخفِ التعليقات المستوردة عند الرسم بمعرّفاتها (verify إمكان ذلك في PageView)
- [ ] **661** م2 · P3 · bug · src/editor/annots.ts `importAnnots` · الـPopup المحذوف يُعرف فقط من مفتاح /Popup في الأصل؛ Popup يشير إلى أصله بـ/Parent فقط يبقى يتيمًا ← احذف أيضًا كل Popup يشير Parent له إلى تعليق مستورد
- [ ] **662** م3 · P3 · feature · src/editor/annots.ts `markOf` · Polygon وPolyLine وSquiggly وCaret تبقى غير قابلة للتعديل ← استورد Squiggly كتسطير متموّج وPolyLine كحبر

### D3 · النماذج (forms.ts، FormsPanel.tsx)

- [ ] **663** م1 · P2 · bug · src/editor/forms.ts `textAppearance` · لون النص ثابت `0 g` ويُهمل لون DA ← اقرأ اللون من DA (parseDA في annots.ts)
- [ ] **664** م1 · P2 · bug · src/editor/forms.ts `textAppearance` · المظهر الجديد يُسقط خلفية الحقل وحدوده (MK /BG و/BC) ← ارسم BG وBC قبل النص
- [ ] **665** م1 · P2 · bug · src/editor/forms.ts `textAppearance` · الحجم التلقائي (DA 0) لسطر واحد لا يصغّر النص ليتسع عرضًا، فالنص الطويل يُقص ← صغّر الحجم حتى width <= inner (حد أدنى 6)
- [ ] **666** م1 · P2 · bug · src/editor/forms.ts `fillFields` PDFOptionList · قوائم الاختيار لا يُعاد رسم مظهرها، فتظهر القيمة القديمة في القرّاء الأخرى ← ارسم مظهر قائمة بالخيارات المحددة مظلّلة
- [ ] **667** م2 · P2 · feature · src/editor/forms.ts `textAppearance` · حقول Comb (Ff bit 25 مع MaxLen) تُكتب نصًا عاديًا بدل خانة لكل حرف ← وزّع الحروف على MaxLen خانة
- [ ] **668** م1 · P2 · security · src/editor/forms.ts `fillFields` · حقول كلمة المرور (Ff bit 14) يُكتب مظهرها نصًا صريحًا، وFormsPanel يعرضها input عاديًا ← ارسم نقاطًا وtype="password" في اللوحة
- [ ] **669** م1 · P2 · bug · src/editor/forms.ts `drawAppearance` · دوران الودجت (MK /R) يُهمل، فالنص في حقل مدوّر يُرسم مائلًا (verify) ← أضف Matrix للـXObject وبدّل w/h عند 90/270
- [ ] **670** م2 · P2 · ux · src/editor/forms.ts `listFields` · الاسم المعروض هو الاسم الكامل التقني (topmostSubform[0]...) ← اقرأ TU (الاسم البديل) واعرضه، والاسم التقني تلميحًا
- [ ] **671** م2 · P2 · feature · src/editor/forms.ts `kindOf` · حقول التوقيع (/Sig) تُهمل ← اعرضها وانقر لوضع توقيع محفوظ مُلائمًا لمستطيلها
- [ ] **672** م2 · P3 · bug · src/editor/forms.ts `listFields` · حقل له ودجتات على عدة صفحات يأخذ أول ودجت فقط، فالإجابة تظهر على صفحة واحدة ← احفظ `widgets: {page, rect}[]` واعرضها كلها
- [ ] **673** م3 · P3 · feature · src/editor/forms.ts `listFields` · لا قراءة لـRequired (Ff bit 2) ولا تحذير عند الحفظ بحقول إلزامية فارغة ← علامة * وتنبيه في حوار الحفظ
- [ ] **674** م3 · P3 · feature · src/editor/forms.ts `fillFields` · حقول الحساب (/CO) والتنسيق (/AA /F) لا تُحسب فتبقى قيم مشتقة قديمة ← على الأقل نبّه في اللوحة أن الحقل محسوب (verify وجود CO في fixtures)
- [ ] **675** م2 · P3 · bug · src/editor/forms.ts `fillFields` · DA وAcroForm /DR لا يُحدَّثان بخط عربي، فقارئ آخر يعيد توليد المظهر بـHelv فيكسر العربية ← أضف FAr/FLa إلى /DR (verify)
- [ ] **676** م2 · P3 · bug · src/editor/forms.ts `listFields` · الحقول المخفية (ودجت F&2) تُعرض في اللوحة ← تجاهلها
- [ ] **677** م2 · P3 · bug · src/editor/FormsPanel.tsx maxLength · input يعدّ وحدات UTF-16 وfillFields يقص بنقاط الترميز، فيختلف الحد مع الرموز التعبيرية ← وحّد على نقاط الترميز
- [ ] **678** م2 · P2 · ux · src/editor/EditorPage.tsx `answers` · الحقول القابلة للتعبئة غير ظاهرة على الصفحة إلا بالمرور بالفأرة (بند REVIEW-TODO مفتوح)، وعلى اللمس لا مؤشر ← تظليل خفيف دائم لكل حقل فارغ
- [ ] **679** م2 · P2 · ux · src/editor/FormsPanel.tsx · لا «التالي/السابق» ولا Enter للانتقال إلى الحقل التالي مع التمرير إليه في الصفحة (بند مفتوح) ← زرّا تنقّل وenterKeyHint="next"
- [ ] **680** م3 · P3 · ux · src/editor/FormsPanel.tsx · نموذج بمئات الحقول بلا بحث أو تجميع حسب الصفحة ← حقل تصفية وعناوين صفحات
- [ ] **681** م3 · P3 · ux · src/editor/EditorPage.tsx answers · أزرار الراديو لا تُعرض على الصفحة إطلاقًا ← ارسم ● على ودجت الخيار المختار
- [ ] **682** م3 · P3 · ux · src/editor/EditorScreen.tsx `dirty` · كتابة قيمة ثم إرجاعها للأصل يبقي الملف «معدّلًا» ← احذف المفتاح من values حين يساوي f.value
- [ ] **683** م3 · P3 · ux · src/editor/EditorScreen.tsx `openField` · النقر على حقل في الهاتف يفتح اللوحة دون تكبير أو تمرير يُبقي الحقل ظاهرًا فوق الورقة (بند مفتوح) ← مرّر الصفحة لتبقى الودجت فوق اللوحة

### D4 · الصفحات المدوّرة والإحداثيات (geometry.ts، EditorPage.tsx)

- [ ] **684** م1 · P2 · bug · src/editor/EditorScreen.tsx `nudge` · الأسهم تحرّك بمحاور PDF، فعلى صفحة /Rotate 90 يحرّك السهم الأيمن العلامة إلى الأسفل ← حوّل (dx,dy) الشاشية إلى فضاء PDF بمصفوفة viewport
- [ ] **685** م1 · P2 · bug · src/editor/geometry.ts `resizeTextBox` · سحب الحافة البدائية يغيّر at[0] بمحور x في PDF؛ على صفحة مدوّرة يتحرك المربع في الاتجاه الخطأ ← طبّق الإزاحة على اتجاه «يمين الشاشة» حسب الدوران
- [ ] **686** م1 · P2 · bug · src/editor/geometry.ts `markArea` text/note · مساحة مربع النص تُحسب بلا دوران، فالتحديد بالمستطيل على صفحة مدوّرة يلتقط مكانًا خاطئًا ← احسبها بنفس متجهات right/down في drawTextBox
- [ ] **687** م2 · P3 · bug · src/editor/geometry.ts `duplicateMark` · الإزاحة (12,-12) بمحاور PDF، فعلى صفحة مدوّرة لا تقع النسخة «أسفل يمين» ← إزاحة بإحداثيات الشاشة محوّلة
- [ ] **688** م2 · P3 · bug · src/editor/EditorPage.tsx `viewBox` text · `{x, y, w: width*scale}` يفترض صفحة غير مدوّرة، فالالتقاط المغناطيسي والشريط العائم ينحرفان ← استخدم screenBox لزوايا المربع الأربع
- [ ] **689** م2 · P3 · bug · src/editor/write.ts `describe` note · أيقونة الملاحظة 20×20 ممتدة بمحاور PDF، فعلى صفحة مدوّرة لا تقع تحت نقرة المستخدم كما في المحرّر (verify) ← ارسمها بالنسبة لركن الشاشة
- [ ] **690** م3 · P3 · test · tests/editor/geometry.test.ts · لا اختبار لصفحة بـMediaBox أصلها غير صفري ولا CropBox ← أضف fixture وتأكد أن نقطة الشاشة ↔ PDF ↔ المكتوب متطابقة
- [ ] **691** م2 · P3 · bug · src/editor/EditorScreen.tsx `place` · الصورة تُوضع في منتصف الصفحة بـconvertToPdfPoint لكن fitBox يمدّ العرض بمحور x في PDF، فعلى صفحة مدوّرة تبدو الصورة بأبعاد مقلوبة (verify) ← بدّل w/h عند الدوران 90/270 وطبّق دوران الصورة في المظهر
- [ ] **692** م2 · P3 · bug · src/editor/EditorPage.tsx `stretch` · تغيير حجم صورة على صفحة مدوّرة يتبع زوايا PDF لا الشاشة، فالمقبض قد يقلب المحور (verify) ← احسب السحب في فضاء الشاشة ثم حوّل
- [ ] **693** م2 · P3 · bug · src/editor/geometry.ts `selectText` · في صفحة بعمودين يلتقط السحب داخل عمود نصًا من العمود الآخر حسب ترتيب الفهرس ← قيّد الأسطر بمدى x الخاص بنقطتي البداية والنهاية

### D5 · مربعات النص والعربية (bidi.ts، write.ts، EditorPage.tsx)

- [ ] **694** م1 · P2 · bug · src/editor/write.ts `wrap` · الالتفاف عند المسافات فقط؛ كلمة أو رابط أطول من المربع يخرج منه في PDF بينما المحرّر يكسره (overflow-wrap: break-word) ← اكسر الكلمة الطويلة حرفيًا كما يفعل CSS
- [ ] **695** م1 · P2 · bug · src/editor/EditorPage.tsx `down` date · مربع التاريخ عرضه 96pt ثابت؛ بحجم 28 لا يتسع «07/11/2026» فيُكسر في المحرّر ويخرج من المربع في PDF ← احسب العرض من قياس النص بالحجم الحالي
- [ ] **696** م1 · P2 · bug · src/editor/write.ts `drawTextBox` · خط الأساس عند `row*lh + size` بينما HTML يضع السطر الأول وسط صندوق 1.45، فالنص المحفوظ أعلى بنحو 0.2em مما يُرى (verify) ← أضف (lh - size)/2 + ascent الفعلي للخط
- [ ] **697** م1 · P2 · bug · src/editor/EditorPage.tsx `down` text · العرض الافتراضي 240px على الشاشة ÷ scale، فيتغيّر حجم المربع بالنقاط حسب التكبير ← عرض افتراضي بالنقاط (مثل 200pt) مقيّد بعرض الصفحة
- [ ] **698** م1 · P2 · test · tests/editor/model.test.ts bidi · لا اختبار للأقواس داخل العربية ولا للأرقام العربية الهندية ولا لعلامات الترقيم (بند REVIEW-TODO مفتوح) ← حالات «(مرحبا)» و«٣ كتب» و«سعر: 10$» مع التحقق من الانعكاس في PDF المكتوب
- [ ] **699** م1 · P2 · bug · src/editor/bidi.ts `visualRuns` · لا انعكاس للأقواس (Bidi_Mirrored) في المقاطع RTL؛ يعتمد على rtlm في الخط وقد لا يوجد (verify) ← بدّل ( ) [ ] { } < > يدويًا في المقاطع rtl
- [ ] **700** م2 · P3 · bug · src/editor/bidi.ts `typeOf` · الأرقام العربية الهندية (AN) تُعامل EN، فبعد حرف لاتيني تصبح L خلافًا لـUAX#9 ← نوع AN منفصل لا تطبّق عليه W7
- [ ] **701** م2 · P3 · bug · src/editor/write.ts `pieces` · تقسيم المقطع حسب الخط داخل كلمة عربية (رمز غير موجود في الخط العربي) يكسر وصل الحروف ← أبقِ ZWJ/ZWNJ والتطويل والحركات مع الخط العربي دائمًا
- [ ] **702** م2 · P3 · bug · src/editor/write.ts `wrap` · التقسيم على " " فقط؛ المسافة غير المنقطعة وTab والمسافات المتتالية تختلف عن pre-wrap في المحرّر ← وحّد قواعد المسافات مع CSS
- [ ] **703** م3 · P3 · feature · src/editor/fonts.ts · خط بوزن 400 فقط، فلا غامق ولا مائل في مربعات النص ← أضف ملفات 700 من fontsource وزر B
- [ ] **704** م3 · P3 · feature · src/editor/EditorScreen.tsx `SIZES` · أربعة أحجام ثابتة فقط ← حقل رقمي أو A−/A+ بخطوة 1pt
- [ ] **705** م3 · P3 · feature · src/editor/marks.ts text · لا خلفية ولا إطار لمربع النص (مفيد لتغطية نص قديم) ← حقلا `fill` و`border` يكتبان في المظهر
- [ ] **706** م3 · P3 · quality · src/editor/EditorPage.tsx `.ed-text` · المعاينة تعتمد --font للواجهة بينما PDF يستعمل ملفّي arabic/latin بوزن 400؛ أي تغيير لخط الواجهة يكسر WYSIWYG ← عائلة خط مخصّصة للمحرّر تشير إلى نفس ملفات fonts.ts
- [ ] **707** م3 · P3 · ux · src/editor/EditorPage.tsx `TextEditor` · لا Ctrl+Enter للإنهاء ولا تلميح؛ Escape فقط ← Ctrl/Cmd+Enter ينهي
- [ ] **708** م2 · P3 · bug · src/editor/EditorPage.tsx `NoteEditor` · لوحة الملاحظة لا تُقيّد عموديًا، فقرب أسفل الصفحة تغطي الصفحة التالية أو تخرج من الشاشة ← ضعها فوق الأيقونة إن لم يتسع أسفلها
- [ ] **709** م3 · P3 · feature · src/editor/date.ts `todayLabel` · صيغة dd/mm/yyyy فقط ← خيارات: ISO، اسم الشهر بالعربية، هجري (Intl calendar islamic) تُحفظ في الإعدادات

### D6 · التراجع والمسودات (history.ts، drafts.ts)

- [ ] **710** م1 · P1 · bug · src/editor/EditorScreen.tsx `restoreDraft` · شريط المسودة يظهر قبل اكتمال فتح الملف؛ إن ضغط «استعادة» مبكرًا ثم انتهى الفتح وفيه تعليقات، `dispatch reset imp.marks` يمحو المسودة ← لا تعرض الشريط قبل setDoc، أو تجاهل reset الاستيراد إن استُعيدت مسودة
- [ ] **711** م1 · P2 · bug · src/editor/EditorScreen.tsx autosave effect · ما دام عرض المسودة قائمًا (`draft !== null`) لا يُحفظ أي تعديل جديد، و«استعادة» تمحو التعديلات الجديدة بلا تحذير ← أخفِ الشريط عند أول تعديل أو اسأل قبل الاستبدال
- [ ] **712** م1 · P2 · bug · src/editor/EditorScreen.tsx `draftKey` · المفتاح مسار + طول، فملف تغيّر بنفس الطول تُستعاد عليه مسودة قديمة (بند 98 من IMPROVE-100 مفتوح) ← بصمة رخيصة لأول وآخر 64KB
- [ ] **713** م1 · P2 · bug · src/editor/EditorScreen.tsx autosave · المهلة 800ms بلا تفريغ عند pagehide/visibilitychange، فقتل أندرويد للتطبيق مباشرة يضيع آخر تعديل ← احفظ فورًا عند visibilitychange=hidden
- [ ] **714** م1 · P2 · bug · src/App.tsx/EditorScreen.tsx · إغلاق نافذة الكمبيوتر أو إعادة تشغيل التحديث بتعديلات غير محفوظة يتم دون سؤال ← onCloseRequested يستدعي leaveGuard حين dirty
- [ ] **715** م1 · P2 · perf · src/editor/drafts.ts `put` · كل توقف يعيد قراءة وكتابة المخزن كله (حتى 24MB من صور مسودات أخرى) ويحسب JSON.stringify لكل مسودة ← مفتاح لكل مسودة وفهرس صغير منفصل
- [ ] **716** م1 · P2 · bug · src/editor/EditorPage.tsx text create · إنشاء مربع نص ثم تركه فارغًا يسجّل خطوتين (add ثم remove)؛ التراجع يعيد مربعًا فارغًا غير مرئي ← لا تُضف المربع إلى التاريخ إلا عند أول نص (مسودة محلية) أو ادمج الخطوتين
- [ ] **717** م1 · P2 · bug · src/editor/EditorPage.tsx `TextEditor onDone` · الكتابة الأولى في مربع جديد خطوة update منفصلة، فالتراجع يرجع مربعًا فارغًا لا يُرى بدل حذفه ← ادمج add+أول نص في خطوة واحدة (replace للخطوة الأخيرة)
- [ ] **718** م2 · P3 · bug · src/editor/history.ts `update` · يسجّل خطوة حتى لو لم يتغيّر شيء أو المعرّف غير موجود (نفس اللون مرتين) ← قارن الحقول وأعد h دون تغيير
- [ ] **719** م2 · P3 · perf · src/editor/history.ts `commit` · past بلا حد؛ جلسة طويلة تحفظ آلاف نسخ المصفوفة ← حد 200 خطوة
- [ ] **720** م3 · P3 · feature · src/editor/history.ts · لا دمج للخطوات المتتالية (كل ضغطة سهم nudge خطوة) ← دمج updates لنفس المعرّف خلال 500ms بمفتاح `coalesce`
- [ ] **721** م3 · P3 · ux · src/editor/EditorScreen.tsx draft banner · الشريط لا يذكر عمر المسودة ولا عدد العلامات ← «من {وقت} · {n} إضافات» من savedAt
- [ ] **722** م2 · P3 · bug · src/editor/drafts.ts `unpack` · لا تحقق من شكل المسودة المخزّنة؛ بيانات تالفة تُسقط المحرّر ← تحقق من kind والحقول الأساسية وأسقط غير الصالح
- [ ] **723** م2 · P3 · bug · src/editor/EditorScreen.tsx leave · «خروج» يحذف المسودة فورًا بلا إمكانية تراجع ← احتفظ بها دقيقة مع toast «تراجع»
- [ ] **724** م3 · P3 · ux · src/editor/EditorScreen.tsx leave dialog · الحوار «خروج / متابعة» فقط بلا «حفظ ثم خروج» ← زر ثالث يفتح حوار الحفظ ثم يكمل pendingGo
- [ ] **725** م2 · P3 · bug · src/editor/EditorScreen.tsx `cleanAt` · بعد الحفظ تُعتبر العلامات نظيفة، لكن الحفظ التالي يذهب لملف جديد «(edited) (2)» دون إشارة ← اذكر في الحوار أن نسخة جديدة ستُنشأ أو اعرض الاسم الفعلي

### D7 · التوقيع والأختام والصور

- [ ] **726** م1 · P2 · bug · src/editor/SignaturePad.tsx canvas setup · حجم اللوح يُضبط مرة عند الفتح؛ تدوير الهاتف أو تغيير حجم النافذة يمدّ اللوح فتنحرف الخطوط عن الإصبع ← ResizeObserver يعيد الضبط (مع نسخ الرسم)
- [ ] **727** م2 · P2 · feature · src/editor/SignaturePad.tsx · لا كتابة الاسم كتوقيع ولا استيراد صورة توقيع (بند REVIEW-TODO مفتوح) ← تبويبات: ارسم / اكتب (خط يدوي مضمّن) / صورة مع إزالة الخلفية البيضاء
- [ ] **728** م2 · P2 · ux · src/editor/EditorScreen.tsx `place` · التوقيع والختم والصورة تُوضع دائمًا وسط الصفحة الحالية ← وضع «انقر للوضع» بمعاينة شبحية تتبع المؤشر
- [ ] **729** م2 · P3 · bug · src/editor/EditorScreen.tsx SignaturePad onUse · `w: s.w / 2` يفترض نسبة بكسل 2؛ على شاشة 1x يخرج التوقيع بنصف الحجم ← قسّم على النسبة الفعلية المستعملة في اللوح
- [ ] **730** م3 · P3 · ux · src/editor/SignaturePad.tsx · ارتفاع 180px ثابت؛ في الوضع الأفقي للهاتف يأكل الحوار الشاشة (بند مفتوح) ← ارتفاع بنسبة الارتفاع المتاح وملء الشاشة في الأفقي
- [ ] **731** م3 · P3 · feature · src/editor/SignaturePad.tsx · لا تراجع عن آخر خط ← احفظ الخطوط وأعد رسمها بلا الأخير
- [ ] **732** م3 · P3 · feature · src/editor/SignaturePad.tsx `extend` · سمك ثابت 2.6 يتجاهل ضغط القلم ← lineWidth حسب e.pressure للقلم
- [ ] **733** م2 · P3 · a11y · src/editor/SignaturePad.tsx sig-pick · كل التواقيع المحفوظة بنفس aria-label «استخدام التوقيع» ← «استخدام التوقيع المحفوظ n من m»
- [ ] **734** م2 · P3 · security · src/editor/SignaturePad.tsx `keep` · تذكّر التوقيع مفعّل افتراضيًا فيُخزَّن في الإعدادات دون اختيار صريح ← افتراضي غير مفعّل أو تذكّر آخر اختيار
- [ ] **735** م2 · P3 · bug · src/editor/SignaturePad.tsx `kv` · `useRef(appKV())` ينشئ مخزنًا في كل render (بند 88 مفتوح) ← نسخة مشتركة واحدة
- [ ] **736** م3 · P3 · feature · src/editor/stamps.ts · قائمة أختام ثابتة؛ لا ختم بنص مخصّص ولا بدون تاريخ ← «ختم مخصّص» بنص ولون وخيار التاريخ
- [ ] **737** م2 · P3 · bug · src/editor/stamps.ts `renderStamp` · يطلب وزن 700 من IBM Plex Sans Arabic وقد لا يكون محمّلًا فيُستعمل غامق مصطنع أو خط النظام (verify) ← حمّل ملف 700 أو استخدم 600 الموجود
- [ ] **738** م2 · P3 · bug · src/editor/stamps.ts `renderStamp` · ctx.direction لا يُضبط؛ لوح خارج DOM اتجاهه ltr فيُرتّب نص مختلط عربي/لاتيني خطأ ← ctx.direction = "rtl" للتسميات العربية
- [ ] **739** م3 · P3 · feature · src/editor/stamps.ts · الختم صورة PNG نقطية: غير قابل للبحث وضبابي عند الطباعة ← ارسمه متجهيًا بمظهر نص مشكَّل وإطار مدوّر
- [ ] **740** م1 · P2 · perf · src/editor/EditorScreen.tsx `readImage` · صورة كاميرا 12MP تُضمَّن بدقتها الكاملة فيتضخم الملف ← صغّر إلى ~300dpi من حجم الوضع عند الإدراج
- [ ] **741** م2 · P3 · bug · src/editor/EditorScreen.tsx `readImage` · JPEG بنظام CMYK (Adobe) قد يظهر معكوس الألوان بعد embedJpg (verify) ← أعد رسمه PNG/JPEG RGB عند اكتشاف 4 مكوّنات
- [ ] **742** م3 · P3 · feature · src/editor/EditorScreen.tsx · لا لصق صورة من الحافظة ولا سحب صورة إلى الصفحة (السحب يمرّ إلى المحوّل عبر leaveGuard) ← paste للصور وdrop على .ed-pages يدرجها
- [ ] **743** م3 · P3 · feature · src/editor/EditorPage.tsx `reshape` image · لا تدوير للصور والتواقيع ← مقبض تدوير وحقل `rotate` يُكتب بمصفوفة cm
- [ ] **744** م3 · P3 · ux · src/editor/EditorPage.tsx `reshape` image · تغيير الحجم يحفظ النسبة دائمًا بلا Shift للتحرير الحر ← Shift يلغي حفظ النسبة
- [ ] **745** م2 · P3 · bug · src/editor/EditorScreen.tsx file input accept · HEIC/HEIF غير مقبول رغم شيوعه في صور الهواتف ← أضف image/heic إن دعمه createImageBitmap ورسالة واضحة وإلا

### D8 · أدوات الرسم والتحديد

- [ ] **746** م2 · P2 · ux · src/editor/editor.css `.ed-pages.drawing .ed-overlay` · مع القلم أو الأشكال `touch-action: none` فلا يمكن تمرير المستند بإصبعين على الهاتف ← إصبعان يمرّران ويكبّران وإصبع واحد يرسم
- [ ] **747** م1 · P2 · bug · src/editor/EditorPage.tsx `down` · إصبع ثانٍ أثناء الرسم يستبدل gesture فيقطع الخط ويبدأ آخر ← تجاهل المؤشرات غير الأساسية (!e.isPrimary) وأوقف الرسم عند لمسين
- [ ] **748** م2 · P2 · ux · src/editor/EditorPage.tsx text tools · التظليل يحتاج سحبًا دقيقًا بالإصبع (بند مفتوح) ← نقرة مزدوجة/ضغط مطوّل يحدد كلمة، ومقبضا امتداد للتحديد
- [ ] **749** م3 · P3 · feature · src/editor/EditorPage.tsx pen · راحة اليد: عند استعمال قلم (pointerType pen) تبقى اللمسات ترسم ← تجاهل اللمس للرسم بعد أول حدث قلم
- [ ] **750** م3 · P3 · feature · src/editor/geometry.ts `erases` · الممحاة تحذف العلامة كاملة؛ لا ممحاة جزئية للخطوط ← وضع يقسم مسار الحبر عند نقطة اللمس
- [ ] **751** م3 · P3 · ux · src/editor/geometry.ts `strokesOf` · الممحاة لا تمسح التظليل والتسطير والملاحظات ← اختبار تقاطع مع rects والأيقونة
- [ ] **752** م3 · P3 · ux · src/editor/editor.css `.tool-eraser` · مؤشر cell بلا دائرة تُظهر نصف قطر المسح ← دائرة SVG تتبع المؤشر بنصف قطر 8/scale
- [ ] **753** م3 · P3 · feature · src/editor/EditorPage.tsx ink · كل ضربة قلم تعليق Ink مستقل؛ خط اليد يصنع مئات التعليقات ← دمج الضربات المتتالية خلال ثانيتين في علامة واحدة بعدة paths
- [ ] **754** م3 · P3 · feature · src/editor/EditorPage.tsx shapes · لا سهم مزدوج ولا مضلّع/خط متعدد ولا Alt للرسم من المركز ← أضف LE للطرفين وأداة polyline
- [ ] **755** م3 · P3 · ux · src/editor/EditorScreen.tsx `showStroke` · عند تحديد مجموعة لا تظهر أزرار السمك (tool=select) رغم أن chooseStroke يدعم المجموعات ← اعرضها إن احتوت المجموعة علامة مرسومة
- [ ] **756** م3 · P3 · ux · src/editor/EditorScreen.tsx `chooseLook`/`chooseSize` · التعبئة والتقطّع والشفافية والحجم تطبَّق على `sel` فقط، لا على المجموعة ← groupUpdate لكل منها
- [ ] **757** م2 · P3 · bug · src/editor/EditorScreen.tsx `chooseColor` · تلوين ضربة قلم تمييز (kind ink) يغيّر لون القلم العادي الافتراضي ← استعمل مفتاح "marker" حين isMarker(sel)
- [ ] **758** م3 · P3 · quality · src/editor/EditorScreen.tsx `isMarker` · تمييز قلم التمييز بالتخمين (opacity<1 و width>=8) ← حقل صريح `pen: "marker"` في علامة ink
- [ ] **759** م3 · P3 · feature · src/editor/EditorScreen.tsx group · لا محاذاة/توزيع للمجموعة (يسار، وسط، توزيع متساوٍ) ← أزرار في selBar المجموعة
- [ ] **760** م3 · P3 · feature · src/editor/EditorScreen.tsx group · التحديد المتعدد محصور في صفحة واحدة ← اسمح بالمجموعة عبر الصفحات للحذف والتلوين
- [ ] **761** م2 · P3 · bug · src/editor/EditorScreen.tsx Ctrl+V · لصق العلامة نفسها مرارًا يضعها كل مرة على نفس الإزاحة 12 فوق بعضها ← زد الإزاحة مع كل لصق متتالٍ
- [ ] **762** م3 · P3 · feature · src/editor/EditorScreen.tsx clip · Ctrl+C ينسخ علامة واحدة فقط (لا المجموعة) ولا يوجد Ctrl+X ← نسخ وقص للمجموعة
- [ ] **763** م3 · P3 · ux · src/editor/EditorScreen.tsx selBar · لا زر «نسخ إلى كل الصفحات/صفحات محددة» (توقيع أو ختم على كل صفحة) ← إجراء يكرّر العلامة على نطاق صفحات
- [ ] **764** م3 · P3 · ux · src/editor/EditorScreen.tsx stamp menu · Escape على الكمبيوتر لا يغلق قائمة الأختام (المعالج يمسح التحديد فقط) ← أغلق stampMenu أولًا في onKey
- [ ] **765** م3 · P3 · ux · src/editor/EditorScreen.tsx stampMenu position · القائمة تُحاذى بـr.left حتى في الواجهة العربية ← حاذِ إلى r.right في RTL
- [ ] **766** م3 · P3 · ux · src/editor/EditorScreen.tsx Escape · Escape بلا تحديد لا يعيد الأداة إلى «تحديد» ← إن لا تحديد، setTool("select")
- [ ] **767** م3 · P3 · ux · src/editor/EditorScreen.tsx ed-hint · تلميح «اسحب فوق النص» يظهر كل مرة تُختار أداة نصية ← أظهره أول مرتين فقط (مخزّن)

### D9 · التكبير واللمس والأداء

- [ ] **768** م2 · P2 · feature · src/editor/EditorScreen.tsx zoom · لا تكبير بالقرص على اللمس (بند 86 مفتوح؛ touch-action pan-x pan-y يمنعه) ← hook مشترك useZoomScroller مع القارئ يدعم القرص
- [ ] **769** م1 · P2 · bug · src/editor/EditorScreen.tsx `scale` · maxW يُحسب من الصفحات المحمّلة فقط، فظهور صفحة أعرض لاحقًا يغيّر مقياس كل الصفحات ويقفز التمرير ← اقرأ أحجام كل الصفحات من pdf-lib (imp.pdf) مع الدوران عند الفتح
- [ ] **770** م1 · P2 · bug · src/editor/EditorScreen.tsx `currentPage`/`scrollToPage` · تفترض GAP=16 وحشوة 16، بينما CSS على الهاتف gap وحشوة 8px، فالصفحة «الحالية» خاطئة في المستندات الطويلة ← استعمل offsetTop لعنصر الصفحة (data-index)
- [ ] **771** م1 · P2 · perf · src/editor/EditorPage.tsx `page` · PDFPageProxy يُحتفظ به للأبد بعد اقترابه (near يبقى true)، فتصفّح كتاب طويل يراكم كل الصفحات في ذاكرة أندرويد ← page.cleanup() وإفلاتها حين تبتعد كثيرًا
- [ ] **772** م1 · P2 · perf · src/editor/EditorPage.tsx `move` ink · كل حدث يعيد `[...g.pts]` ويعيد رسم كل علامات الصفحة (svgStroke لكل مسار) ← ارسم الخط الحي في path بـref مباشرة، وMarkView مذكّرة لكل علامة
- [ ] **773** م1 · P2 · perf · src/editor/EditorPage.tsx `drawMark` · أثناء سحب علامة يعاد بناء كل علامات الصفحة في كل pointermove ← React.memo لكل علامة بمفتاح (mark, scale, selected)
- [ ] **774** م1 · P2 · perf · src/editor/EditorScreen.tsx open · src.bytes وbase.current ونسخة pdf.js وsrc.pdf (pdf-lib) تبقى معًا في الذاكرة (بند REVIEW-TODO مفتوح) ← أفرِغ src.pdf بعد listFields ولا تحتفظ بـsrc.bytes حين base مختلف
- [ ] **775** م2 · P3 · perf · src/editor/EditorScreen.tsx render · كل صفحات المستند تُنشأ مكوّنات EditorPage (ألف صفحة = ألف مراقب) ← نافذة افتراضية للصفحات البعيدة
- [ ] **776** م2 · P3 · perf · src/editor/EditorScreen.tsx `layouts` · تخطيط نص كل صفحة زارتها أداة نصية يبقى في Map بلا حد ← LRU لـ20 صفحة
- [ ] **777** م2 · P3 · perf · src/editor/EditorScreen.tsx `answers` · كل ضغطة في حقل تعيد بناء Map فتتغيّر مصفوفة كل صفحة فيها حقول وتعاد رسمها ← احتفظ بالمصفوفات غير المتغيّرة بالمقارنة
- [ ] **778** م2 · P3 · perf · src/editor/EditorPage.tsx `viewBox` · قراءة offsetHeight لكل مربع نص في grab وفي كل pointermove (reflow قسري) ← خزّن الارتفاعات مرة عند بدء السحب
- [ ] **779** م3 · P3 · ux · src/editor/EditorScreen.tsx zoom · لا عرض لنسبة التكبير ولا «ملاءمة العرض/الصفحة» ولا إعادة 100% ← نسبة قابلة للنقر بخيارات الملاءمة
- [ ] **780** م3 · P3 · ux · src/editor/EditorScreen.tsx · لا عدّاد صفحات ولا انتقال إلى صفحة في المحرّر ← «3 / 120» قابل للنقر
- [ ] **781** م3 · P3 · ux · src/editor/EditorScreen.tsx open · المحرّر يفتح دائمًا على الصفحة 1 حتى لو جاء من القارئ على صفحة 40 (بند مفتوح) ← مرّر الصفحة الحالية في EditSource
- [ ] **782** م2 · P3 · bug · src/editor/EditorPage.tsx ghosts · setTimeout الأشباح لا يُلغى عند إزالة المكوّن ← احفظ المعرّف ونظّفه
- [ ] **783** م2 · P3 · perf · src/editor/geometry.ts `charIndexAt` · مسح خطي لكل صناديق الصفحة في كل pointermove مرتين ← فهرس أسطر مرتّب بـy وبحث ثنائي
- [ ] **784** م2 · P3 · bug · src/editor/EditorScreen.tsx `isPhone()` · يُستدعى داخل render لحساب scale ولا يتفاعل مع تغيّر media query إلا عبر ResizeObserver ← useMediaQuery

### D10 · الإتاحة ولوحة المفاتيح والنصوص

- [ ] **785** م1 · P2 · a11y · src/editor/EditorPage.tsx `drawMark` · العلامات عناصر SVG بلا tabindex ولا role ولا اسم، فلا يمكن تحديد علامة بلوحة المفاتيح إلا عبر لوحة «إضافاتك» ← Tab/Shift+Tab يتنقّل بين علامات الصفحة مع aria-label من edKinds
- [ ] **786** م1 · P2 · a11y · src/editor/EditorPage.tsx overlay · لا يمكن إدراج مربع نص أو ملاحظة بلوحة المفاتيح (يتطلب نقرة على الصفحة) ← Enter مع أداة النص يضيف مربعًا في وسط الصفحة الحالية
- [ ] **787** م1 · P2 · a11y · src/editor/EditorScreen.tsx stamp menu · role="menu" بلا نقل التركيز إلى أول عنصر ولا أسهم للتنقل ولا إرجاع التركيز ← نمط menu كامل
- [ ] **788** م1 · P2 · i18n · src/i18n.ts `edOpacity` · العربية «الشفافية 100%» تعني شفافًا تمامًا بينما القيمة هي العتامة ← «العتامة 100%» أو اعكس الرقم
- [ ] **789** م2 · P3 · a11y · src/editor/EditorScreen.tsx tool strip · role="toolbar" بلا تنقّل بالأسهم (roving tabindex)، فالوصول إلى الألوان يتطلب 20 ضغطة Tab ← roving tabindex لكل مجموعة
- [ ] **790** م2 · P3 · a11y · src/editor/EditorPage.tsx handles · مقابض التحجيم لا تُستعمل إلا بالفأرة ← Alt+أسهم يغيّر الحجم للعلامة المحددة
- [ ] **791** م2 · P3 · a11y · src/editor/EditorScreen.tsx · لا إعلان (aria-live) عند الإضافة/الحذف/التراجع ← منطقة status تعلن «حُذف مستطيل» إلخ
- [ ] **792** م2 · P3 · a11y · src/editor/editor.css `.ed-text .handle.side` · مقبض جانب مربع النص 10×22px تحت الإصبع ← منطقة لمس 44px بعنصر زائف تحت pointer: coarse
- [ ] **793** م2 · P3 · a11y · src/editor/editor.css `.sig-forget` · زر نسيان التوقيع 22px (بند 66 مفتوح جزئيًا) ← 44px تحت pointer: coarse بحلقة غير مرئية
- [ ] **794** م2 · P3 · a11y · src/editor/EditorPage.tsx `handles` · نصف قطر المقبض 10px على اللمس (قطر 20px) ← دائرة hit شفافة نصف قطرها 22
- [ ] **795** م2 · P3 · a11y · src/editor/EditorScreen.tsx stroke radios · aria-label «السُّمك 1.5» برقم خام غير مفهوم ← «رفيع/متوسط/عريض»
- [ ] **796** م2 · P3 · i18n · src/editor/EditorScreen.tsx `ed-look` · نص الزر `${n}%` مكتوب في الكود بـ% لاتينية والواجهة العربية تستعمل ٪ ← نص من i18n
- [ ] **797** م2 · P3 · i18n · src/i18n.ts `edPage` · مكرّر مع pageN بنفس المعنى ← احذف edPage واستعمل pageN
- [ ] **798** م2 · P3 · i18n · src/editor/FormsPanel.tsx option «—» · خيار «لا شيء» رمز بلا نص للقارئ الصوتي ← t.edNone «بلا اختيار»
- [ ] **799** م2 · P3 · i18n · src/editor/EditorScreen.tsx `answers` · علامة الاختيار «✓» مكتوبة في الكود ← ثابت مشترك مع write
- [ ] **800** م2 · P3 · i18n · src/i18n.ts `edStamps` · أختام إنجليزية بحروف كبيرة فقط؛ لا خيار لغة الختم بمعزل عن لغة الواجهة ← اختيار لغة الختم في القائمة
- [ ] **801** م2 · P3 · i18n · src/i18n.ts `edFlattenSub` · لا يذكر أن مربعات النص تُثبّت دائمًا (الوضع الحالي) ← صحّح النص أو السلوك (انظر بند drawTextBox)
- [ ] **802** م3 · P3 · ux · src/i18n.ts `protected` · ملف مقيّد التعديل فقط (owner password) يُرفض برسالة «محمي بكلمة مرور» وهو يُفتح في القارئ بلا كلمة ← رسالة «هذا الملف ممنوع تعديله» منفصلة
- [ ] **803** م3 · P3 · feature · src/App.tsx `editDocument` · الملف المحمي بكلمة مرور يُفتح في القارئ ويُرفض في المحرّر ← فك التشفير بكلمة المرور قبل pdf-lib (verify مكتبة مناسبة) أو تلميح واضح

### D11 · جودة الكود وتقسيم EditorScreen

- [ ] **804** م1 · P2 · quality · src/editor/EditorScreen.tsx · 1082 سطرًا: حالة، لوحة مفاتيح، تكبير، حفظ، مسودة وواجهة معًا ← افصل useEditorKeys وuseEditorZoom وuseDraft وSaveDialog وLeaveDialog وToolStrip وStyleControls
- [ ] **805** م1 · P2 · quality · src/editor/EditorPage.tsx · 922 سطرًا تجمع الأدوات والرسم والمحرّرات ← افصل MarkView وTextEditor/NoteEditor/SelBar وusePageGestures
- [ ] **806** م1 · P2 · quality · src/editor/EditorScreen.tsx / reader · منطق التكبير بالعجلة والتمرير مكرّر مع القارئ (بند 86) ← وحدة مشتركة
- [ ] **807** م3 · P3 · quality · src/editor/EditorScreen.tsx `keyState` · كائن يُعاد بناؤه كل render ويُقرأ عبر ref بعشرة حقول ← useStable لدالة المعالج نفسها
- [ ] **808** م3 · P3 · quality · src/editor/EditorScreen.tsx FormsPanel onPage · تكرار حلقة حساب الموضع بدل scrollToPage ← استعمل scrollToPage
- [ ] **809** م3 · P3 · quality · src/editor/EditorScreen.tsx `remove` · selectPage/duplicate/... دوال جديدة كل render بينما remove وحده useCallback ← وحّد الأسلوب
- [ ] **810** م3 · P3 · quality · src/editor/EditorScreen.tsx `as Partial<Mark>` · patches مع cast في ثمانية مواضع ← دالة patchOf<K>(kind, patch) مضبوطة النوع
- [ ] **811** م3 · P3 · quality · src/editor/EditorPage.tsx `rectPts` · دالة باسم rectPts بمعنى مختلف (4 زوايا) عن rectPts في write.ts (زاويتان) ← وحّدها في geometry.ts
- [ ] **812** م3 · P3 · quality · src/editor/EditorPage.tsx/write.ts arrow head · حساب رأس السهم مكرّر في المكانين ← arrowHeadPts في geometry.ts
- [ ] **813** م3 · P3 · quality · src/editor/write.ts/bidi.ts `ARABIC` regex · نفس التعبير مكرّر ← صدّره من bidi.ts
- [ ] **814** م3 · P3 · quality · src/editor/EditorScreen.tsx TOOL_COLORS · `select` و`eraser` لهما ألوان بلا معنى ← Partial<Record> للأدوات الملوّنة فقط
- [ ] **815** م3 · P3 · quality · src/editor/EditorScreen.tsx tools groups · المجموعات تُقطع بأرقام (slice(1,4)…) ← عرّف المجموعات صراحة
- [ ] **816** م3 · P3 · quality · src/editor/EditorScreen.tsx `usedParses` · WeakSet على مستوى الوحدة لتفادي StrictMode ← انقل الاستيراد خارج React (في App قبل الفتح)
- [ ] **817** م3 · P3 · quality · src/editor/MarksPanel.tsx/FormsPanel.tsx · المكوّنان يستعملان صنف `.ed-forms` نفسه ← صنف مشترك `.ed-panel`

### D12 · الاختبارات

- [ ] **818** م1 · P2 · test · tests/editor (جديد) EditorScreen.test.tsx · لا اختبار واجهة للمحرّر (بند REVIEW-TODO مفتوح) ← happy-dom: فتح، إضافة ملاحظة، تراجع، حوار الخروج حين dirty
- [ ] **819** م1 · P2 · test · tests/editor/drafts.test.ts · لا اختبار لسباق استعادة المسودة مع استيراد التعليقات ← اختبار وحدة لمنطق الاستعادة بعد فصله في useDraft
- [ ] **820** م1 · P2 · test · tests/editor/write.test.ts · لا اختبار لعدم تكرار تضمين الصورة نفسها ← صورتان بنفس bytes → XObject واحد
- [ ] **821** م1 · P2 · test · tests/editor/write.test.ts · لا اختبار لكلمة أطول من المربع ولا لتطابق الالتفاف مع المعاينة ← حالة رابط طويل بعرض 80pt
- [ ] **822** م3 · P3 · test · tests/editor/write.test.ts · لا اختبار للحفظ على صفحة /Rotate 180 و270 ← تحقق من اتجاه النص والأيقونة
- [ ] **823** م3 · P3 · test · tests/editor/annots.test.ts · لا اختبار لتعليقات بأعلام Locked/ReadOnly/NoView ولا ردود IRT ← fixture يغطيها
- [ ] **824** م3 · P3 · test · tests/editor/forms.test.ts · لا اختبار لقوائم الاختيار المتعددة (PDFOptionList) ولا لمربعات الاختيار مع flatten ← أضفها
- [ ] **825** م3 · P3 · test · tests/editor/forms.test.ts · لا اختبار للون DA ولا للحجم التلقائي ولا لحقل comb ← بعد إصلاحها
- [ ] **826** م3 · P3 · test · tests/editor/model.test.ts history · لا اختبار لـreset ولا لـupdate لمعرّف غير موجود ← يجب ألا يضيف خطوة
- [ ] **827** م3 · P3 · test · tests/editor (جديد) stamps.test.ts · stampSize وحده مختبر ضمنيًا؛ لا اختبار لـrenderStamp ← اختبار بلوح happy-dom أو mock
- [ ] **828** م3 · P3 · test · tests/editor (جديد) SignaturePad.test.tsx · لا اختبار لـcropped ولا لحفظ/نسيان التواقيع ← happy-dom مع KV وهمي
- [ ] **829** م3 · P3 · test · tests/editor/geometry.test.ts · لا اختبار لـresizeTextBox وnudge على صفحة مدوّرة ← بعد إضافة المعامل
- [ ] **830** م3 · P3 · test · tests/editor/model.test.ts · لا اختبار لـmarkerWidth/isMarker ← اختبار التمييز بين القلم وقلم التمييز
- [ ] **831** م3 · P3 · test · tests/editor/annots.test.ts · round-trip لا يغطي underline والصورة ومربع النص ← أضف الثلاثة (الصورة بعد دعم Stamp)
- [ ] **832** م3 · P3 · test · tests/editor/write.test.ts · لا اختبار لملف موقّع رقميًا ← تأكد من ظهور التحذير بعد إضافته

## E · التحويل والأدوات (src/convert, src/tools)


### E1 · Sanitizing and blocking network access (sanitize.ts, htmlDocument)

- [ ] **833** م1 · P2 · security · src/convert/sanitize.ts `sanitizeElement` · فحص الروابط `/^\s*(javascript|vbscript|data):/` يفوته "java\tscript:" و"java&#10;script:" لأن المتصفح يحذف TAB/LF من الروابط ← احذف المحارف [\t\n\r\x00-\x1f] من القيمة قبل الفحص
- [ ] **834** م1 · P2 · security · src/convert/sanitize.ts `sanitizeElement` · روابط `<a href>` تقبل كل مخطط غير محظور (file:, blob:, intent:, ms-settings:) فتفتح ملفات محلية أو تطبيقات من HTML الناتج ← قائمة بيضاء: http, https, mailto, # فقط
- [ ] **835** م1 · P2 · security · src/convert/sanitize.ts `sanitizeElement` · سمات SVG مثل fill/filter/mask/clip-path/marker-* بقيمة `url(https://…)` لا تُفحص (style وحده يُفحص)، فلا يمنعها إلا CSP ← احذف كل سمة فيها url( إلا `url(#…)`
- [ ] **836** م2 · P3 · security · src/convert/sanitize.ts `BAD_STYLE` · لا يغطي الدوال التي تجلب عبر نص مثل `image("x")` و`cross-fade("x")` (verify دعم المتصفحات) ← أضفها إلى النمط
- [ ] **837** م2 · P3 · security · src/convert/sanitize.ts `DROP` · فيه `svg script` مكرر (`script` يغطيه)، وينقصه applet وportal وfencedframe ← أضفها واحذف المكرر
- [ ] **838** م1 · P2 · bug · src/convert/toHtml.ts `toHtml` · تحويل HTML يأخذ `doc.body` وحده، فيضيع `dir="rtl"` و`lang="ar"` الموضوعان على `<html>`/`<body>` ويخرج المستند العربي باتجاه LTR ← انقل dir/lang إلى غلاف `<div>` قبل التعقيم
- [ ] **839** م2 · P2 · ux · src/convert/sanitize.ts `DROP` · حذف كل عناصر `<style>` يمحو تنسيق HTML وEPUB (المحاذاة، الغامق المعرّف بالأصناف، المسافات) ← عقّم CSS (احذف url و@import و@font-face) واحتفظ بالقواعد الآمنة
- [ ] **840** م2 · P3 · security · src/convert/epub.ts `epubToHtml` · قيمة `dir` المأخوذة من الملف تُلصق في `<section dir="${dir}">` بلا تهريب ← اقبل rtl|ltr|auto فقط
- [ ] **841** م2 · P3 · security · src/convert/fromHtml.ts `htmlDocument` · سياسة CSP بلا `base-uri 'none'` ولا `form-action 'none'`، وdefault-src لا يغطيهما ← أضفهما احتياطًا
- [ ] **842** م2 · P3 · security · src/convert/fromHtml.ts `htmlToMarkdown` · روابط Markdown الناتجة تبقي href كما هو (حتى javascript: المموّه)، فيمكن النقر عليها في عارضات Markdown ← طبّق القائمة البيضاء نفسها
- [ ] **843** م3 · P3 · quality · src/convert/sanitize.ts `sanitizeElement` · نمط كشف الاتجاه للجداول يكرر `RTL_RE` في fromHtml.ts و`detectRtl` في text/arabic ← دالة واحدة من text/arabic
- [ ] **844** م1 · P2 · test · tests/convert/toHtml.test.ts `sanitized html` · لا حالات لـ"java\tscript:" ولا لـ`fill="url(http…)"` في SVG ولا لـ`<a href="file:">` ← أضفها

### E2 · Format detection and engine routing (formats.ts, run.ts)

- [ ] **845** م1 · P1 · bug · src/convert/formats.ts `engineFor` · على الكمبيوتر مع LibreOffice تذهب doc→md وdoc→html إلى "libreoffice"، لكن `filter_for` في office.rs لا يعرف إلا pdf/docx/txt، فيفشل التحويل بخطأ "unsupported" ← مرّر doc→md/html عبر LibreOffice→docx ثم mammoth، أو عبر محرك html
- [ ] **846** م1 · P2 · bug · src/convert/run.ts `runJob` · الصيغة تُؤخذ من الامتداد وحده (`job.fmt`)، فملف ‎.doc هو في الحقيقة docx يفشل "bad-input" على الكمبيوتر (الفحص بالبايتات موجود على أندرويد فقط في lookUpName) ← نادِ `sniffFmt` على البايتات المقروءة وصحّح fmt قبل اختيار المحرك
- [ ] **847** م1 · P2 · bug · src/convert/run.ts `runJob` · في محرك pdf يتحول خطأ PdfError "too-large" إلى "bad-input"، لأن catch لا يفحص إلا password ← افحص too-large أو استعمل asConvertError
- [ ] **848** م2 · P2 · feature · src/convert/run.ts `runJob` · ملف PDF محمي يُرفض "protected" بلا مكان لإدخال كلمة المرور في المحوّل ← اطلبها كما يفعل القارئ ومرّرها إلى openPdf
- [ ] **849** م2 · P2 · feature · src/convert/formats.ts `BOTH` · على أندرويد لا يوجد مسار odt/rtf/doc→docx مع أن `htmlToDocx` المدمج متاح ← أضف docx واجعل engineFor يرجع "html" حين يغيب LibreOffice
- [ ] **850** م2 · P2 · feature · src/convert/formats.ts `BOTH` · لا تحويل epub→docx/md/html مع أن epubToHtml يعطي HTML جاهزًا ← أضف هذه الأهداف
- [ ] **851** م3 · P3 · feature · src/convert/formats.ts `BOTH` · odt وrtf بلا هدفَي md/html، وpdf بلا html مع أن paragraphsToHtml موجودة ← أضفها
- [ ] **852** م2 · P2 · feature · src/convert/formats.ts `EXT` · لا دعم لتحويل pptx/xlsx/odp/ods/ppt/xls إلى PDF على الكمبيوتر رغم وجود LibreOffice ← أضفها إلى PC_ONLY بمحرك libreoffice ومرشحات impress/calc
- [ ] **853** م2 · P2 · feature · src/convert/formats.ts `EXT` · صور gif/bmp/avif غير مقبولة في تحويل الصور إلى PDF ← افتحها عبر canvas كما في webp، وأعطِ رسالة واضحة لـheic/tiff
- [ ] **854** م3 · P3 · feature · src/convert/formats.ts `BOTH` · لا تحويل بين png وjpg وwebp ← أضف أهداف png/jpg للصور عبر canvas
- [ ] **855** م3 · P3 · feature · src/convert/formats.ts `EXT` · لا قبول لـcsv (جدول) ولا للقوالب ‎.dotx/.docm/.ott ← قارئ csv بسيط واقبل القوالب بمسار صيغتها الأم
- [ ] **856** م2 · P3 · bug · src/convert/formats.ts `outputName` · اسم بلا أساس مثل ".md" يعطي " (converted).pdf" ← اسم احتياطي "document"
- [ ] **857** م3 · P3 · quality · src/convert/run.ts `runJob` · يمرّر `taken = () => false` إلى outputName فلا يمنع أي تصادم، والاعتماد كله على write_new الأصلي ← احذف المعامل أو مرّر فحصًا حقيقيًا ووثّق ذلك
- [ ] **858** م2 · P3 · bug · src/convert/formats.ts `sniffFmt` · كشف ODT/EPUB يقرأ عند إزاحة ثابتة 30، فيفوّت ملفًا في رأسه المحلي حقل extra ← اقرأ طول الاسم وطول الحقل من الرأس
- [ ] **859** م2 · P3 · bug · src/convert/formats.ts `sniffFmt` · لا يكشف HTML، ولا RTF يسبقه BOM أو مسافات ← تجاوز BOM/المسافات وأضف `<!doctype html`/`<html`
- [ ] **860** م3 · P3 · quality · src/convert/queue.ts `reduce` · إجراء "setTarget" يقبل هدفًا صالحًا على أي منصة، فيمكن ضبط odt→docx على أندرويد فيفشل office-missing ← مرّر platform كما في setAll
- [ ] **861** م2 · P3 · i18n · src/i18n.ts `convertErrors.protected` · نص "ملف PDF هذا محمي" يظهر أيضًا لملف ‎.doc مشفّر (docRawText) ← نص عام: "الملف محمي بكلمة مرور"
- [ ] **862** م2 · P3 · i18n · src/i18n.ts `convertErrors.unsupported` · نص "لا يمكن تحويل هذا النوع إلى PDF" يظهر لأهداف غير PDF ← "هذا التحويل غير متاح على هذا الجهاز"
- [ ] **863** م1 · P2 · test · tests/convert/formats.test.ts `engineFor` · لا اختبار يتأكد أن لكل هدف يذهب إلى libreoffice مرشحًا في office.rs ← قارن الأهداف بقائمة filter_for (pdf, docx, txt)

### E3 · Readers: DOC, RTF, DOCX, TXT, HTML, MD (docText.ts, rtf.ts, toHtml.ts)

- [ ] **864** م1 · P2 · bug · src/convert/docText.ts `docParagraphs` · خلية فارغة في وسط الصف تعطي "\x07\x07" فتُفهم نهايةَ صف وينكسر الجدول (verify) ← خذ نهايات الصفوف من PlcfBtePapx/TTP أو من عدد خلايا الصف الأول
- [ ] **865** م1 · P2 · bug · src/convert/docText.ts `docParagraphs` · خلية فيها أكثر من فقرة (\r داخل الخلية) تقطع الصف إلى أسطر منفصلة (verify) ← لا تُنهِ الصف إلا عند علامة الصف، واجمع فقرات الخلية بـ`<br>`
- [ ] **866** م3 · P3 · feature · src/convert/docText.ts `docToHtml` · العنوان دائمًا ""، وحقول HYPERLINK تفقد عناوينها ← اقرأ Title من SummaryInformation وحوّل HYPERLINK إلى `<a>`
- [ ] **867** م2 · P3 · bug · src/convert/docText.ts `docRawText` · ملفات Word 6/95 (nFib قديم) تنتهي بـRangeError فتظهر "تالف" ← افحص nFib وأرجع "unsupported" برسالة واضحة
- [ ] **868** م1 · P2 · bug · src/convert/rtf.ts `rtfToHtml` · `\binN` غير معالج، والبيانات الثنائية (داخل pict) قد تحتوي { } فيختل التداخل ويضيع ما بعدها ← عند \bin تخطَّ N بايت حرفيًا
- [ ] **869** م1 · P2 · bug · src/convert/rtf.ts `rtfToHtml` · الترميز يؤخذ من `\ansicpg` وحده، فنص خط عربي `\fcharset178` داخل مستند ansicpg1252 يخرج حروفًا لاتينية مشوهة ← ابنِ جدول fonttbl (fN→charset→codepage) وبدّل الترميز عند `\fN`
- [ ] **870** م1 · P2 · bug · src/convert/rtf.ts `rtfToHtml` · الأمران `\cell` و`\row` متجاهَلان، فتلتصق نصوص الخلايا بلا فاصل ← ابنِ منهما جدول HTML
- [ ] **871** م2 · P3 · bug · src/convert/rtf.ts `SKIP` · footnote وannotation وxe وtc غير مدرجة، فيظهر نص الحاشية في وسط الفقرة ← أضفها أو انقل الحواشي إلى آخر المستند
- [ ] **872** م3 · P3 · feature · src/convert/rtf.ts `rtfToHtml` · `\ul` و`\strike` و`\super` و`\sub` و`\page` متجاهلة ← حوّلها إلى u/s/sup/sub وفاصل صفحة
- [ ] **873** م2 · P3 · bug · src/convert/rtf.ts `rtfToHtml` · ملف يسبق `{\rtf` فيه BOM أو مسافة يُرفض "not rtf" ← تجاوز BOM/المسافات
- [ ] **874** م1 · P2 · bug · src/convert/toHtml.ts `toHtml` · `<meta charset>` في ملف HTML مُهمل، فملف ISO-8859-1 يُفك بـwindows-1256 ويظهر عربيًا مشوهًا ← اقرأ charset من meta قبل decodeText
- [ ] **875** م2 · P3 · bug · src/convert/toHtml.ts `decodeText` · الرجوع الأعمى إلى windows-1256 يشوه ملفات Latin-1/1252، وUTF-16 بلا BOM لا يُكتشف ← استدلّ (البايتات الصفرية، مدى البايتات العربية) أو أضف اختيار ترميز
- [ ] **876** م1 · P2 · bug · src/convert/toHtml.ts `toHtml` · صور EMF/WMF/TIFF من mammoth تبقى `data:image/x-emf` ويقبلها التعقيم، فتظهر أيقونة صورة مكسورة في PDF ← أسقط الأنواع غير القابلة للعرض (أو حوّلها) وأبلغ المستخدم
- [ ] **877** م2 · P3 · perf · src/convert/toHtml.ts `toHtml` · ملف DOCX يُفك مرتين (loadZip ثم mammoth)، وتُنسخ البايتات بـ`buffer.slice` ← افحص الحجم من الدليل المركزي ومرّر نسخة واحدة
- [ ] **878** م2 · P3 · bug · src/convert/toHtml.ts `toHtml` · العنوان المأخوذ من `<h1>` بتعبير منتظم يبقي كيانات مثل `&amp;`، فيظهر "&amp;amp;" في `<title>` وفي بيانات DOCX ← خذ textContent عبر DOMParser
- [ ] **879** م3 · P3 · feature · src/convert/toHtml.ts `toHtml` · الصور النسبية في md/html (`![](img.png)`) تُحذف مع أنها في مجلد الملف نفسه ← على الكمبيوتر اقرأها محليًا وضمّنها data: (بلا شبكة)
- [ ] **880** م3 · P3 · ux · src/convert/toHtml.ts `toHtml` · رسائل mammoth عن العناصر غير المدعومة مُهملة ← أظهر تنبيه "قد يختلف الشكل" في الصف (REVIEW-TODO 184)
- [ ] **881** م1 · P2 · test · tests/convert/docText.test.ts `docParagraphs` · لا fixture لخلية فارغة ولا لخلية من عدة فقرات ولا لجدول متداخل (REVIEW-TODO 364) ← أضفها
- [ ] **882** م1 · P2 · test · tests/convert/toHtml.test.ts `rtf` · لا حالات لـ\bin ولا لـfcharset178 ولا لـ\cell ← أضفها

### E4 · Readers: ODT and EPUB (odt.ts, epub.ts, zipGuard.ts)

- [ ] **883** م1 · P2 · bug · src/convert/odt.ts `block` · في حالة "list" تصير كل القوائم `<ul>` فيضيع الترقيم ← اقرأ text:list-style (list-level-style-number) وأخرج `<ol>`
- [ ] **884** م2 · P2 · feature · src/convert/odt.ts `odtToHtml` · الصور (draw:frame/draw:image xlink:href="Pictures/…") تضيع ← ضمّنها data: كما في epub.ts
- [ ] **885** م1 · P2 · bug · src/convert/odt.ts `block` · في حالة "table" يجمع `byLocal(el,"table-row")` صفوف الجداول المتداخلة فتتكرر، ويُهمل number-columns-repeated وcovered-table-cell ← خذ الأبناء المباشرين (مع table-header-rows) وكرّر الخلايا
- [ ] **886** م2 · P3 · bug · src/convert/odt.ts `styles` · الغامق لا يُعرف إلا بـ`font-weight="bold"` (لا 600/700)، ولا تُقرأ styles.xml ولا parent-style-name ولا أنماط الفقرات ← وسّع الكشف وادمج الأنماط الموروثة
- [ ] **887** م2 · P3 · bug · src/convert/odt.ts `inline` · `text:note` تُدرج نص الحاشية وسط الجملة، و`text:a` تفقد الرابط ← انقل الحواشي إلى النهاية وحوّل text:a إلى `<a>`
- [ ] **888** م1 · P2 · bug · src/convert/epub.ts `epubToHtml` · فصول XHTML تُحلَّل كـ"text/html"، فالعناصر المغلقة ذاتيًا (`<title/>`, `<div/>`) تكسر الشجرة وقد تبتلع النص ← حلّل كـ"application/xhtml+xml" وارجع إلى text/html عند parsererror
- [ ] **889** م1 · P2 · bug · src/convert/epub.ts `epubToHtml` · EPUB محمي بـDRM (META-INF/encryption.xml) يخرج نصًا مشوهًا على أنه نجاح ← اكشف encryption.xml وارمِ "protected"
- [ ] **890** م1 · P2 · perf · src/convert/epub.ts `epubToHtml` · كل الصور تتحول إلى base64 في سلسلة HTML واحدة، فالكتب المصورة تستنفد ذاكرة أندرويد (REVIEW-TODO 284) ← حد للحجم الإجمالي مع "too-large" أو صغّر الصور
- [ ] **891** م2 · P3 · bug · src/convert/epub.ts `resolvePath` · `decodeURIComponent` يرمي على "%" غير صالح فيفشل الكتاب كله ← try/catch وارجع إلى المسار الخام
- [ ] **892** م2 · P3 · bug · src/convert/epub.ts `epubToHtml` · امتداد الصورة يُؤخذ من `src` مع ?query/#frag فلا يطابق MIME ← خذ media-type من manifest
- [ ] **893** م3 · P3 · feature · src/convert/epub.ts `epubToHtml` · `page-progression-direction="rtl"` في spine و`xml:lang` مهملان ← طبّق dir وlang على الأقسام
- [ ] **894** م3 · P3 · feature · src/convert/epub.ts `epubToHtml` · الروابط الداخلية بين الفصول (`ch2.xhtml#x`) تنكسر في الملف الواحد، ولا صورة غلاف (REVIEW-TODO 81) ← أعد كتابة الروابط إلى `#x` وضع cover-image في البداية
- [ ] **895** م2 · P3 · bug · src/convert/zipGuard.ts `checkZip` · الحجم المفكوك يُقرأ من الحقل الخاص `_data.uncompressedSize`، فإن غاب (Zip64 أو data descriptor) يُحسب 0 ويمر الملف ← اعتبر الغياب غير آمن أو احسب الحجم أثناء فك التدفق (verify)
- [ ] **896** م3 · P3 · test · tests/convert/toHtml.test.ts `epub` · لا EPUB بصور ولا بـXHTML مغلق ذاتيًا ولا مشفّر (REVIEW-TODO 365) ← أضف fixtures
- [ ] **897** م3 · P3 · test · tests/convert/toHtml.test.ts `odt` · لا قائمة مرقمة ولا صورة ولا جدول متداخل في ODT ← أضف fixture

### E5 · Output writers: text, Markdown, HTML, DOCX (fromHtml.ts)

- [ ] **898** م1 · P2 · bug · src/convert/fromHtml.ts `blocks` · كل القوائم المرقمة تشترك في `reference: "ol"` بلا instance، فيستمر الترقيم من قائمة إلى أخرى (الثانية تبدأ من 4) ← أعطِ كل `<ol>` قيمة instance جديدة واحترم `start`
- [ ] **899** م1 · P2 · bug · src/convert/fromHtml.ts `blocks` · القوائم المتداخلة تُسطَّح إلى المستوى 0 ← مرّر level حسب العمق
- [ ] **900** م1 · P2 · bug · src/convert/fromHtml.ts `blocks` · في الجداول يجمع `el.querySelectorAll("tr")` صفوف الجداول المتداخلة فتتكرر، والجداول داخل الخلايا تُحذف بـ`filter(Paragraph)` ← خذ الصفوف المباشرة واسمح بجداول داخل الخلايا
- [ ] **901** م1 · P2 · bug · src/convert/fromHtml.ts `blocks` · colspan وrowspan مُهملان، و`<tr>` بلا خلايا يعطي TableRow فارغًا قد يجعل Word يقول إن الملف تالف (verify) ← columnSpan/rowSpan وتخطَّ الصفوف الفارغة
- [ ] **902** م1 · P2 · bug · src/convert/fromHtml.ts `runs` · المسافات والأسطر داخل `<pre>`/`<code>` تُطوى بـ`\s+ → " "` فيلتصق الكود في DOCX ← احفظ الأسطر بـbreak وخط أحادي
- [ ] **903** م1 · P2 · bug · src/convert/fromHtml.ts `htmlToText` · الطي نفسه يدمج أسطر `<pre>` في TXT ← اترك نص pre كما هو
- [ ] **904** م2 · P2 · feature · src/convert/fromHtml.ts `htmlToDocx` · إعدادات الصفحة (A4/Letter، الاتجاه، الهامش) لا تصل إلى DOCX ← مرّر PageOpts إلى `sections[].properties.page`
- [ ] **905** م2 · P3 · bug · src/convert/fromHtml.ts `htmlToMarkdown` · قاعدة table تكرر صفوف الجداول المتداخلة، وتجعل الصف الأول رأسًا حتى بلا `<th>` ← الصفوف المباشرة فقط، وصف رأس فارغ عند غياب th
- [ ] **906** م2 · P3 · bug · src/convert/fromHtml.ts `htmlToText` · ترقيم `<ol>` يتجاهل `start` و`value`، والقوائم المتداخلة بلا إزاحة ← احترمهما وأضف إزاحة
- [ ] **907** م3 · P3 · feature · src/convert/fromHtml.ts `runs` · sup وsub وs/del وcode والألوان تضيع في DOCX ← superScript/subScript/strike وخط أحادي
- [ ] **908** م2 · P3 · bug · src/convert/fromHtml.ts `runs` · روابط mailto: تُسقط، والصور داخل الروابط تُحذف بـ`filter TextRun` ← اقبل mailto وأبقِ الصور بجانب الرابط
- [ ] **909** م2 · P3 · bug · src/convert/fromHtml.ts `imageSize` · في JPEG تُفحص علامات SOF من C0 إلى C3 فقط (لا C5–CF)، وصور webp/svg تُسقط بصمت في `dataImage` ← وسّع العلامات وحوّل webp/svg إلى png
- [ ] **910** م2 · P3 · bug · src/convert/fromHtml.ts `dataImage` · الصور في الخلايا تأخذ عرضًا حتى 600px فتفيض عن العمود ← اربط العرض بعرض الخلية
- [ ] **911** م2 · P3 · bug · src/convert/fromHtml.ts `para` · محاذاة المصدر (`text-align:center`) مُهملة، وكل فقرة RTL تُحاذى يمينًا بالقوة ← اقرأ text-align
- [ ] **912** م2 · P3 · i18n · src/convert/fromHtml.ts `htmlDocument` · `<html>` بلا lang ولا dir، فالتقطيع والخط الافتراضي في WebView لا يعرفان العربية ← lang/dir من الاتجاه الغالب
- [ ] **913** م2 · P3 · bug · src/convert/fromHtml.ts `FONTS` · القائمة تعتمد خطوطًا غير موجودة على أندرويد (Traditional Arabic) ولا خط مضمّن (verify الناتج على أندرويد) ← ضمّن خطًا عربيًا كـdata: font
- [ ] **914** م3 · P3 · feature · src/convert/fromHtml.ts `htmlToMarkdown` · الصور تُحذف تمامًا بـ`td.remove(["img"])` ← اكتب `![alt]()` بالنص البديل على الأقل
- [ ] **915** م1 · P2 · test · tests/convert/fromHtml.test.ts `htmlToDocx` · لا اختبار لقائمتين مرقمتين (إعادة الترقيم) ولا لـpre ولا لـcolspan ولا لجدول متداخل ← أضفها

### E6 · PDF to text, DOCX and images (fromPdf.ts, run.ts)

- [ ] **916** م1 · P2 · bug · src/convert/fromPdf.ts `linesOf` · كل سطر من أرقام فقط (سنة، مجموع جدول، رقم هاتف) يُحذف على أنه رقم صفحة ← احذف أول/آخر سطر في الصفحة فقط إن كان رقمًا قصيرًا
- [ ] **917** م2 · P3 · bug · src/convert/fromPdf.ts `linesOf` · الأرقام الفارسية ۰-۹ لا تُعد أرقام صفحات ← أضف مداها
- [ ] **918** م2 · P2 · ux · src/convert/run.ts `runJob` · PDF ممسوح بلا طبقة نص يعطي TXT/DOCX فارغًا بحالة "تم" ← اكشف غياب النص وأضف رمز خطأ "no-text" برسالة واضحة
- [ ] **919** م2 · P3 · bug · src/convert/fromPdf.ts `pdfToMarkdown` · تهريب بداية القائمة المرقمة يكتب "\1." (الشرطة المائلة قبل رقم لا تهرّب شيئًا في CommonMark) ← اكتب "1\."
- [ ] **920** م3 · P3 · feature · src/convert/fromPdf.ts `paragraphsToHtml` · كل العناوين بمستوى واحد (# أو h2) ← درجات حسب حجم الخط
- [ ] **921** م3 · P3 · feature · src/convert/fromPdf.ts `paragraphsOf` · أسطر القوائم (LIST_MARK) لا تصير قوائم في Markdown وDOCX ← أخرجها قوائم
- [ ] **922** م2 · P3 · bug · src/convert/fromPdf.ts `paragraphsOf` · الكلمات اللاتينية المقسومة بشرطة في آخر السطر تبقى "exam- ple" ← أزل الشرطة عند الدمج
- [ ] **923** م3 · P3 · feature · src/convert/fromPdf.ts `pdfToText` · لا فاصل بين الصفحات ← خيار \f بين الصفحات
- [ ] **924** م2 · P2 · feature · src/convert/fromPdf.ts `pdfToDocx` · DOCX من PDF نص فقط: بلا صور ولا جداول ولا فواصل صفحات (REVIEW-TODO 285) ← فاصل صفحة لكل صفحة، وجداول من الأسطر ذات `cells`
- [ ] **925** م2 · P3 · bug · src/convert/fromPdf.ts `pdfToDocx` · عنوان DOCX فارغ "" ← اسم الملف أو Title من getMetadata
- [ ] **926** م2 · P2 · feature · src/convert/run.ts `RunOpts` · لا نطاق صفحات عند التحويل إلى صور أو نص (REVIEW-TODO 178) ← حقل pages يُحلَّل بـparseRanges
- [ ] **927** م2 · P2 · ux · src/convert/useConvert.ts `useConvert` · الدقة ثابتة 150 DPI لأن dpi لا يُمرَّر أبدًا (REVIEW-TODO 179) ← خيار 72/150/300
- [ ] **928** م2 · P2 · ux · src/convert/run.ts `runJob` · PDF→صور يكتب ملفًا لكل صفحة بجانب الأصل، فكتاب من 300 صفحة = 300 ملف (REVIEW-TODO 177) ← مجلد فرعي "name (pages)" أو ملف ZIP واحد
- [ ] **929** م2 · P3 · bug · src/convert/run.ts `runJob` · أسماء "(page 1)…(page 10)" بلا أصفار بادئة فيختل الترتيب في المستكشف ← أصفار بعدد خانات numPages
- [ ] **930** م3 · P3 · feature · src/convert/fromPdf.ts `renderPageImage` · جودة JPEG ثابتة 0.9، وPNG دائمًا بخلفية بيضاء ← خيار الجودة وخلفية شفافة لـPNG
- [ ] **931** م3 · P3 · test · tests/convert/fromPdf.test.ts `linesOf` · لا حالة لسطر أرقام داخل جدول يجب أن يبقى ← أضفها

### E7 · Images to PDF, EXIF and WEBP (imagesToPdf.ts, exif.ts, native.ts)

- [ ] **932** م1 · P2 · bug · src/convert/run.ts `runJob` · نوع الصورة يُعرف من الامتداد `/\.jpe?g$/`، فملف ‎.png هو JPEG يُفشل embedPng ويُفشل PDF المجمّع كله ← استعمل sniffFmt على البايتات
- [ ] **933** م1 · P2 · bug · src/convert/run.ts `runJob` · صورة واحدة تالفة تُفشل دمج 50 صورة ← تخطَّها، احفظ الباقي، واذكر أسماء المتخطاة
- [ ] **934** م1 · P2 · perf · src/convert/run.ts `runJob` · كل الصور تُقرأ إلى مصفوفة قبل التضمين، فـ200 صورة هاتف قد تتجاوز 2GB على أندرويد ← اقرأ وضمّن صورة بعد صورة، وحد أقصى مع "too-large"
- [ ] **935** م2 · P2 · feature · src/convert/imagesToPdf.ts `imagesToPdf` · لا خيار لتصغير الصور، فصور 12MP تعطي PDF ضخمًا ← خيار جودة (أصلية/متوسطة/صغيرة) عبر canvas
- [ ] **936** م1 · P2 · perf · src/convert/imagesToPdf.ts `imagesToPdf` · `embedPng` يفك PNG بـJS على الخيط الرئيسي فتتجمد الواجهة مع الصور الكبيرة ← نفّذه في Worker أو حوّل PNG بلا شفافية إلى JPEG
- [ ] **937** م2 · P2 · feature · src/convert/ConvertScreen.tsx `ConvertScreen` · خيار `fit: "image"` موجود في RunOpts وimagesToPdf بلا واجهة، وكذلك الهامش والاتجاه ← حوار "صور إلى PDF": مقاس الصفحة أو مقاس الصورة، الهامش، الاتجاه
- [ ] **938** م3 · P3 · feature · src/convert/imagesToPdf.ts `imagesToPdf` · الاتجاه واحد لكل الصفحات، فالصورة الأفقية تصغر في صفحة عمودية ← خيار "اتجاه تلقائي حسب الصورة"
- [ ] **939** م1 · P2 · bug · src/convert/native.ts `webpToPng` · WEBP ضخم يتجاوز حد canvas (نحو 16MP على أندرويد) فيرجع toBlob بـnull ويظهر "تالف" ← صغّره إلى الحد قبل الرسم
- [ ] **940** م1 · P2 · perf · src/convert/native.ts `webpToPng` · WEBP فوتوغرافي يتحول إلى PNG بلا فقد فيتضخم الحجم 5 إلى 10 أضعاف ← JPEG بجودة 0.92 حين لا شفافية
- [ ] **941** م2 · P3 · bug · src/convert/imagesToPdf.ts `imagesToPdf` · اتجاه EXIF في PNG (eXIf) وWEBP لا يُطبَّق ← اقرأ eXIf، واستعمل imageOrientation "from-image" لـwebp
- [ ] **942** م2 · P3 · bug · src/convert/exif.ts `jpegOrientation` · لا يتخطى بايتات الحشو 0xFF المتكررة ولا العلامات المستقلة (RST/TEM) فيتوقف مبكرًا ← تخطَّها
- [ ] **943** م2 · P3 · bug · src/convert/exif.ts `jpegOrientation` · قيمة len أقل من 2 في ملف تالف تُبقي الحلقة تدور حول الموضع نفسه ← اخرج عند len < 2
- [ ] **944** م3 · P3 · test · tests/convert/exif.test.ts `jpegOrientation` · لا حالات لـJPEG تالف (len<2، حشو 0xFF) ← أضفها
- [ ] **945** م3 · P3 · test · tests/convert/run.test.ts `images become one pdf` · لا حالة لامتداد خاطئ ولا لصورة تالفة ضمن الدمج ← أضفهما

### E8 · Queue, running and cancelling (queue.ts, useConvert.ts, native.ts, openAsPdf.ts)

- [ ] **946** م1 · P2 · bug · src/convert/run.ts `runJob` · إلغاء بعد بدء deps.save يترك الملف محفوظًا والصف يقول "أُلغي" (نتيجة done تُتجاهل) ← بعد الحفظ أبلغ "تم" أو احذف الملف
- [ ] **947** م1 · P2 · bug · src/convert/run.ts `runJob` · الإلغاء أو الفشل في منتصف PDF→صور يترك صورًا جزئية على القرص بلا إشارة ← أبلغ "حُفظت N من M" أو نظّف
- [ ] **948** م1 · P2 · bug · src/convert/useConvert.ts `add` · `Promise.all(resolveName)` يرفض كله إن فشل اسم واحد، و`addFiles` في ConvertScreen لا يلتقط الخطأ ← allSettled مع اسم احتياطي
- [ ] **949** م2 · P3 · bug · src/convert/useConvert.ts `add` · `startWhenQueued` يبقى true إذا تُخطّيت كل الملفات، فيبدأ التحويل وحده عند الإضافة التالية ← أعده إلى false إن لم يُضف شيء
- [ ] **950** م2 · P2 · ux · src/convert/useConvert.ts `useConvert` · "بجانب الأصل" في مجلد للقراءة فقط (قرص، Program Files، مجلد zip مؤقت) يفشل "تعذّر الحفظ" بلا بديل ← ارجع إلى مجلد المستندات أو اسأل عن مجلد
- [ ] **951** م2 · P2 · ux · src/convert/useConvert.ts `useConvert` · إغلاق النافذة أو الرجوع على أندرويد أثناء التحويل يضيّع الطابور بلا تحذير (IMPROVE-100 #80) ← تأكيد في onCloseRequested وعند الرجوع
- [ ] **952** م2 · P2 · feature · src/convert/useConvert.ts `useConvert` · لا إشعار حين تنتهي الدفعة والمستخدم في شاشة أخرى أو التطبيق في الخلفية (REVIEW-TODO 136) ← toast وشارة على تبويب التحويل وإشعار نظام
- [ ] **953** م1 · P2 · bug · src/convert/native.ts `printPdf` · الإلغاء لا يوقف html_to_pdf (signal يُفحص قبل البدء فقط) فيبقى الانتظار حتى 90 ثانية (REVIEW-TODO 233) ← أمر إلغاء أصلي، أو تخلَّ عن النتيجة فور abort
- [ ] **954** م2 · P3 · bug · src/convert/native.ts `officeConvert` · إن كانت الإشارة ملغاة قبل الاستدعاء لا يُرسل officeCancel أبدًا ← افحص signal.aborted أولًا
- [ ] **955** م2 · P3 · bug · src/convert/native.ts `officeCancel` · يلغي كل تحويلات LibreOffice، بما فيها "افتحه كـPDF" في القارئ (verify) ← رمز إلغاء لكل طلب
- [ ] **956** م1 · P2 · perf · src/convert/native.ts `saveOutput` · على أندرويد لا يُحذف الملف المؤقت في ذاكرة التطبيق المؤقتة بعد نسخه إلى Downloads (verify) ← احذفه بعد النجاح
- [ ] **957** م1 · P2 · bug · src/convert/openAsPdf.ts `openAsPdf` · ملف temp_dir يبقى حتى التشغيل التالي (REVIEW-TODO 241) ← نظّفه عند إغلاق المستند
- [ ] **958** م2 · P3 · bug · src/convert/openAsPdf.ts `openAsPdf` · يتجاهل الورق المحفوظ (loadPaper) فيفتح بـA4 دائمًا ← مرّر paperPage(loadPaper())
- [ ] **959** م3 · P3 · ux · src/convert/openAsPdf.ts `openAsPdf` · فتح صورة للقراءة يضعها في صفحة A4 بهوامش بيضاء ← fit "image"
- [ ] **960** م3 · P3 · ux · src/convert/run.ts `runJob` · تحويلات LibreOffice (حتى 180 ثانية) بلا أي تقدم ← استعمل creep
- [ ] **961** م2 · P3 · perf · src/convert/useConvert.ts `useConvert` · مهمة واحدة في كل مرة حتى للملفات الصغيرة ← مهمتان معًا للمحركات المدمجة على الكمبيوتر
- [ ] **962** م3 · P3 · quality · src/convert/useConvert.ts `add` · منطق "المتخطّاة" يكرر منطق reduce "add" ← دالة نقية واحدة يستعملها الاثنان
- [ ] **963** م3 · P3 · quality · src/convert/useConvert.ts `useConvert` · مشغّل الطابور داخل useEffect مع started ref (REVIEW-TODO 292) ← صنف مشغّل خارج React
- [ ] **964** م2 · P3 · bug · src/convert/queue.ts `reduce` · في "add" إضافة الملف نفسه مرتين تعطي مهمتين بالمخرج نفسه ← تجاهل التكرار بالمرجع نفسه أو نبّه
- [ ] **965** م3 · P3 · feature · src/convert/queue.ts `reduce` · لا يمكن تحويل مهمة منتهية مرة أخرى إلى صيغة أخرى ← إجراء "حوّل مرة أخرى" ينسخها إلى الطابور
- [ ] **966** م2 · P2 · ux · src/convert/queue.ts `reduce` · "combineImages" نهائي: لا ترتيب للصور ولا فك للدمج (REVIEW-TODO 180) ← قائمة ترتيب قبل الدمج وإجراء "uncombine"
- [ ] **967** م2 · P3 · bug · src/convert/useConvert.ts `chooseBuiltIn` · بعد رفض LibreOffice تبدأ مهام doc/odt/rtf→docx وتفشل كلها "يحتاج LibreOffice" ← نبّه أو استثنها قبل البدء
- [ ] **968** م3 · P3 · test · tests/convert/useConvert.test.ts `useConvert` · لا اختبار لـskippedText ولا لـstartWhenQueued ولا لسؤال LibreOffice ← اختبار جديد بمحاكاة native
- [ ] **969** م3 · P3 · test · tests/convert/run.test.ts `runJob` · لا اختبار للإلغاء في منتصف PDF→صور ولا لبقاء too-large ← أضفهما
- [ ] **970** م3 · P3 · test · tests/convert/queue.test.ts `reduce` · لا اختبار لـsetTarget بهدف منصة أخرى ولا للإضافة المكررة ← أضفهما

### E9 · Convert screen UI (ConvertScreen.tsx, convert.css)

- [ ] **971** م1 · P2 · bug · src/convert/ConvertScreen.tsx `ConvertScreen` · بعد اختيار مجلد، اختيار "المجلد" مرة أخرى في القائمة لا يطلق onChange، فلا يمكن تغيير المجلد إلا بالعودة إلى "بجانب الأصل" ← خيار ثالث "اختر مجلدًا آخر…"
- [ ] **972** م3 · P3 · ux · src/convert/ConvertScreen.tsx `ConvertScreen` · المسار الكامل نصًّا للخيار يفيض أو يُقطع على الهاتف ← اسم المجلد الأخير، والمسار الكامل في title
- [ ] **973** م2 · P2 · ux · src/convert/ConvertScreen.tsx `ConvertScreen` · لا مؤشر للسحب والإفلات حين تكون القائمة غير فارغة (dragOver يُستعمل في الحالة الفارغة فقط) ← طبقة "أفلت للإضافة" فوق القائمة
- [ ] **974** م2 · P2 · ux · src/convert/ConvertScreen.tsx `ConvertScreen` · لا تقدم إجمالي للدفعة مثل "3 من 10" ← سطر ملخص مع شريط إجمالي
- [ ] **975** م2 · P2 · ux · src/convert/ConvertScreen.tsx `ConvertScreen` · الورق وحده قابل للاختيار؛ الاتجاه والهامش موجودان في PageOpts بلا واجهة ← أضف الاتجاه والهوامش
- [ ] **976** م2 · P2 · ux · src/convert/ConvertScreen.tsx `JobRow` · `<select>` الأصلي يفتح قائمة نظام غريبة على أندرويد (IMPROVE-100 #81) ← قائمة منبثقة من التطبيق تعمل بلوحة المفاتيح وقارئ الشاشة
- [ ] **977** م2 · P2 · ux · src/convert/ConvertScreen.tsx `JobRow` · لا حجم للملف ولا صورة مصغرة في الطابور (REVIEW-TODO 114) ← الحجم وصورة مصغرة لـPDF والصور
- [ ] **978** م3 · P3 · ux · src/convert/ConvertScreen.tsx `JobRow` · زر X لمهمة منتظرة عنوانه "إلغاء" لكنه يحذف الصف ← سمِّه "إزالة"
- [ ] **979** م3 · P3 · ux · src/convert/ConvertScreen.tsx `JobRow` · زر "فتح" بعد PDF→صور يفتح الصورة الأولى وحدها ← افتح المجلد
- [ ] **980** م2 · P2 · ux · src/convert/ConvertScreen.tsx `JobRow` · على أندرويد لا زر "فتح المجلد" لـDownload/Waraq (REVIEW-TODO 134) ← زر يفتح مجلد التنزيلات
- [ ] **981** م3 · P3 · ux · src/convert/ConvertScreen.tsx `JobRow` · رسالة الخطأ بلا إجراء مقترح ← زر حسب الرمز ("ثبّت LibreOffice" لـoffice-missing، "أدخل كلمة المرور" لـprotected)
- [ ] **982** م2 · P2 · ux · src/convert/ConvertScreen.tsx `ConvertScreen` · لا تنبيه أن DOCX على الهاتف أو بلا LibreOffice يفقد التخطيط (REVIEW-TODO 184) ← ملاحظة بجانب المحرك المدمج
- [ ] **983** م2 · P3 · a11y · src/convert/ConvertScreen.tsx `JobRow` · `role="alert"` على كل صف فاشل يقاطع قارئ الشاشة مرة بعد مرة ← منطقة حية واحدة بملخص الدفعة
- [ ] **984** م2 · P3 · a11y · src/convert/ConvertScreen.tsx `JobRow` · شريط التقدم بلا aria-label يذكر الملف ← aria-label={job.name}
- [ ] **985** م2 · P3 · a11y · src/convert/ConvertScreen.tsx `ConvertScreen` · تبدّل "ابدأ" إلى "إيقاف" وانتهاء الدفعة لا يُعلنان ← aria-live للحالة
- [ ] **986** م2 · P3 · bug · src/convert/ConvertScreen.tsx `JobRow` · setTimeout في `removeRow` لا يُلغى عند unmount ← نظّفه في useEffect
- [ ] **987** م3 · P3 · ux · src/convert/ConvertScreen.tsx `ConvertScreen` · قائمة الصيغ في الحالة الفارغة لا تقول إلى ماذا يتحول كل نوع ولا ما يحتاج LibreOffice ← "إلى: PDF، DOCX…" وشارة "على الكمبيوتر"
- [ ] **988** م3 · P3 · ux · src/convert/ConvertScreen.tsx `ConvertScreen` · لا اختصارات (Delete لحذف صف، Ctrl+Enter للبدء، Ctrl+O للإضافة) ← أضفها
- [ ] **989** م3 · P3 · quality · src/convert/ConvertScreen.tsx `LABEL` · LABEL وALL_TARGETS وIMAGE مكررة مع formats.ts وqueue.ts ← صدّرها من formats.ts
- [ ] **990** م3 · P3 · quality · src/convert/convert.css `select` · قاعدة `select {}` عامة في ملف شاشة يُحمَّل كسولًا، فيتغير شكل كل select في التطبيق بعد زيارة التحويل ← انقلها إلى components.css
- [ ] **991** م3 · P3 · quality · src/convert/convert.css `.job-icon` · قيم px خام (36px، 40px، 280px، gap 3px) بدل رموز tokens ← رموز --sp-*/--size-*
- [ ] **992** م2 · P3 · i18n · src/convert/formats.ts `outputName` · لاحقتا "(converted)" و"(page N)" إنجليزيتان حتى في الواجهة العربية (REVIEW-TODO 159، verify رغبة المستخدم) ← لاحقة مترجمة أو إعداد
- [ ] **993** م1 · P2 · test · tests/convert/ConvertScreen.test.tsx `ConvertScreen` · الشاشة بلا أي اختبار (REVIEW-TODO 331) ← happy-dom: إضافة، تغيير الهدف، تغيير المجلد، إعادة المحاولة، مسح المنتهي مع تراجع

### E10 · Page tools: organize, merge, split (pages.ts, organize.ts, ToolsScreen.tsx)

- [ ] **994** م1 · P2 · bug · src/tools/pages.ts `assemble` · `copyPages` يُستدعى لكل صفحة وحدها فينشئ ناسخًا جديدًا كل مرة، فتُنسخ الموارد المشتركة (خطوط، صور) مع كل صفحة ويتضخم ملف الدمج أو التنظيم (verify بالحجم) ← نداء copyPages واحد لكل مصدر بكل فهارسه، ثم الترتيب
- [ ] **995** م2 · P3 · bug · src/tools/pages.ts `assemble` · PDFDocument.create يضع Producer/Creator "pdf-lib" ويضيع عنوان المصدر ← Producer "Waraq" وانسخ Title من المصدر الأول
- [ ] **996** م2 · P2 · ux · src/tools/pages.ts `assemble` · النماذج والفهرس تُسقط بصمت (IMPROVE-100 #79) ← سطر تنبيه في النتيجة إن كان في المصدر AcroForm أو Outlines
- [ ] **997** م1 · P2 · bug · src/tools/pages.ts `loadPdf` · PDF عليه قيود مالك فقط (بلا كلمة مرور للفتح) يُرفض "محمي" مع أن القارئ يفتحه ← رسالة تميّز هذه الحالة، وادرس فك التشفير (verify مكتبة)
- [ ] **998** م3 · P3 · feature · src/tools/pages.ts `parseRanges` · لا "فردي/زوجي (odd/even)" ولا "-3" (من البداية) ولا نطاق تنازلي "5-1" ← أضفها
- [ ] **999** م3 · P3 · ux · src/tools/pages.ts `splitGroups` · الخطأ لا يحدد الجزء الخاطئ ولا عدد الصفحات المسموح ← أرجع موضع الخطأ واعرضه
- [ ] **1000** م2 · P2 · ux · src/tools/ToolsScreen.tsx `Split` · لا معاينة للأجزاء قبل التنفيذ (REVIEW-TODO 175) ← قائمة "الجزء 1: ص 1–3" مع صورة أول صفحة
- [ ] **1001** م2 · P2 · ux · src/tools/ToolsScreen.tsx `Split` · المثال في placeholder يختفي عند الكتابة ولا يشرح أن "؛" تفصل الملفات و"،" داخل الملف و"5-" حتى النهاية، وbadRanges يضرب مثالًا بالفاصلة ← نص مساعدة ثابت تحت الحقل
- [ ] **1002** م2 · P2 · ux · src/tools/ToolsScreen.tsx `Split` · "كل صفحة ملف" لكتاب من 500 صفحة يكتب 500 ملف بجانب الأصل بلا تقدم ولا إلغاء ← تأكيد للأعداد الكبيرة، مجلد فرعي، وتقدم "k من N"
- [ ] **1003** م2 · P3 · bug · src/tools/ToolsScreen.tsx `Split` · `Number(v)||1` في حقل العدد يعيد 1 فور مسح الحقل فيصعب كتابة رقم جديد ← حالة نصية والتحقق عند blur
- [ ] **1004** م2 · P3 · a11y · src/tools/ToolsScreen.tsx `Split` · `role="radiogroup"` بلا اسم ← aria-labelledby
- [ ] **1005** م3 · P3 · ux · src/tools/ToolsScreen.tsx `Split` · أسماء "part 1…part 12" بلا أصفار بادئة ← "part 01"
- [ ] **1006** م2 · P2 · ux · src/tools/ToolsScreen.tsx `Merge` · الترتيب بالأسهم فقط، بلا سحب وإفلات (IMPROVE-100 #76) ← سحب بالمؤشر للمس والفأرة مع إبقاء الأزرار
- [ ] **1007** م2 · P2 · ux · src/tools/ToolsScreen.tsx `Merge` · لا عدد صفحات ولا صورة مصغرة لكل ملف، والملف المحمي أو التالف يفشل عند الدمج برسالة لا تسمّيه ← افحصه عند الإضافة واذكر اسمه في الخطأ
- [ ] **1008** م3 · P3 · feature · src/tools/ToolsScreen.tsx `Merge` · لا نطاق صفحات لكل ملف (REVIEW-TODO 170) ← حقل نطاق اختياري في كل صف
- [ ] **1009** م2 · P3 · bug · src/tools/ToolsScreen.tsx `Merge` · `add` يستدعي `setList([...list, …])` بعد await فيستعمل قائمة قديمة، فتضيع إحدى إضافتين سريعتين ← setList(l => [...l, …])
- [ ] **1010** م3 · P3 · feature · src/tools/ToolsScreen.tsx `Merge` · لا فرز بالاسم، ولا علامة مرجعية لكل ملف، ولا صفحة فارغة بين الملفات للطباعة على الوجهين ← خيارات
- [ ] **1011** م2 · P2 · ux · src/tools/ToolsScreen.tsx `Organize` · السحب HTML5 على الكمبيوتر وحده (`draggable={!isAndroid()}`)، وعلى الهاتف خطوة واحدة بالأسهم ← سحب بالمؤشر مع تمرير تلقائي
- [ ] **1012** م2 · P2 · ux · src/tools/ToolsScreen.tsx `Organize` · لا اختصارات (Ctrl+Z، Delete، Ctrl+A، الأسهم) ولا تحديد نطاق بـShift ← أضفها
- [ ] **1013** م1 · P2 · bug · src/tools/ToolsScreen.tsx `Organize` · زر الرجوع يغلق الأداة ويضيّع التعديلات غير المحفوظة بلا تأكيد ← اسأل حين يكون past غير فارغ ولم يُحفظ
- [ ] **1014** م3 · P3 · ux · src/tools/ToolsScreen.tsx `Organize` · لا إعادة (redo)، ولا تكرار صفحة، ولا عكس الترتيب، ولا تكبير للمصغرات (120px ثابتة) ← أضفها
- [ ] **1015** م3 · P3 · ux · src/tools/ToolsScreen.tsx `Organize` · `saved` يبقى ظاهرًا بعد تعديلات جديدة فيوحي بأن الحفظ يشملها ← امسحه عند edit
- [ ] **1016** م2 · P3 · bug · src/tools/ToolsScreen.tsx `Organize` · `blankSize` يقرأ getViewport الذي يشمل دوران الصفحة فتنقلب أبعاد الصفحة الفارغة ← أبعاد بلا دوران
- [ ] **1017** م2 · P3 · a11y · src/tools/ToolsScreen.tsx `Organize` · بلاطة الصفحة تسميتها رقم فقط، والتحديد يظهر بالحد واللون وحدهما، وaria-label زر "تحديد الكل" لا يتبدل مع title ← aria-label "صفحة 3، مدوّرة 90°" وعلامة صح مرئية ووحّد التسمية
- [ ] **1018** م1 · P2 · test · tests/tools/pages.test.ts `assemble` · لا اختبار للحجم: دمج ملف بخط مشترك لا يجب أن يتضاعف ← تحقق من حجم الناتج
- [ ] **1019** م1 · P2 · test · tests/tools/ToolsScreen.test.tsx `ToolsScreen` · بلا اختبار واجهة (REVIEW-TODO 334) ← Split بالنطاقات، ترتيب Merge، تراجع Organize

### E11 · Compress, page numbers, metadata (compress.ts, stamp.ts)

- [ ] **1020** م2 · P2 · feature · src/tools/compress.ts `compressPdf` · تُعالج صور DCT وحدها، والصور الممسوحة الكبيرة بـFlateDecode لا تُمس ← أعد ترميز صور Flate الكبيرة (8-bit RGB/Gray) إلى JPEG
- [ ] **1021** م1 · P2 · perf · src/tools/compress.ts `compressPdf` · pdf-lib لا يحذف الكائنات اليتيمة (من تحديثات سابقة) فتبقى في الناتج ← احذف ما لا يُوصل إليه من trailer
- [ ] **1022** م2 · P2 · ux · src/tools/ToolsScreen.tsx `Compress` · `onImage` موجود والواجهة بلا تقدم ولا إلغاء، فملف بمئات الصور يبدو متجمدًا ← "صورة 12 من 80" وزر إلغاء
- [ ] **1023** م2 · P2 · ux · src/tools/ToolsScreen.tsx `Compress` · لا حجم أصلي قبل البدء ولا تقدير لكل مستوى ← اعرض الحجم الحالي وقدّر من عينة صور
- [ ] **1024** م2 · P3 · bug · src/tools/ToolsScreen.tsx `Compress` · `result` يبقى بعد تغيير المستوى فيعرض أرقامًا لا تطابق الاختيار ← امسحه في setPreset
- [ ] **1025** م3 · P3 · feature · src/tools/compress.ts `compressPdf` · maxDim بالبكسل مطلق لا يراعي حجم الصورة المعروض ← احسبه من الدقة الفعلية (150 dpi للحجم المعروض)
- [ ] **1026** م3 · P3 · feature · src/tools/ToolsScreen.tsx `Compress` · لا خيار "تدرّج رمادي" ولا "حذف البيانات الوصفية" مع الضغط ← خانات اختيار
- [ ] **1027** م2 · P3 · i18n · src/tools/ToolsScreen.tsx `mb` · "MB/KB" وأرقام بلا Intl، والسهم "→" لا ينعكس في RTL ← fmtNum ووحدات مترجمة وسهم حسب الاتجاه
- [ ] **1028** م3 · P3 · quality · src/tools/ToolsScreen.tsx `reencodeJpeg` · PRESETS وreencodeJpeg منطق تقني داخل ملف الواجهة ← انقلهما إلى compress.ts وnative.ts
- [ ] **1029** م1 · P2 · bug · src/tools/stamp.ts `numberPages` · لا يراعي `/Rotate`، فيظهر الرقم على الحافة الجانبية مقلوبًا في الصفحات المدوّرة ← حوّل الإحداثيات والزاوية حسب الدوران
- [ ] **1030** م2 · P2 · ux · src/tools/ToolsScreen.tsx `Numbers` · `start` موجود في NumberOpts بلا حقل ← حقل "ابدأ من"
- [ ] **1031** م2 · P2 · feature · src/tools/stamp.ts `numberPages` · أرقام لاتينية بخط Helvetica فقط: لا أرقام عربية (٣) ولا "صفحة 3 من 12" ← خط مضمّن عبر fontkit (كما في المحرر) وخيار للأرقام
- [ ] **1032** م3 · P3 · feature · src/tools/stamp.ts `numberPages` · الموضع أسفل الصفحة فقط ولا حجم للخط ← أعلى/أسفل وحجم الخط
- [ ] **1033** م2 · P3 · bug · src/tools/stamp.ts `numberPages` · "الحافة الخارجية" تفترض تجليدًا من اليسار، والكتب العربية تُجلَّد من اليمين فتنعكس ← خيار جهة التجليد
- [ ] **1034** م3 · P3 · ux · src/tools/ToolsScreen.tsx `Numbers` · لا معاينة لموضع الرقم ← صورة مصغرة للصفحة الأولى مع الرقم
- [ ] **1035** م1 · P2 · security · src/tools/stamp.ts `stripMetadata` · يُبقي XMP في الصفحات والصور، و/T (اسم الكاتب) في التعليقات، والملفات المضمّنة، و/PieceInfo، و/ID، مع أن cleanHint يعد بحذف "التفاصيل المخفية" ← احذفها أو صحّح النص
- [ ] **1036** م2 · P2 · feature · src/tools/ToolsScreen.tsx `Clean` · لا عرض للبيانات الحالية قبل الحذف ولا تحرير لها ← شاشة "بيانات المستند" تعرض وتعدّل (العنوان، المؤلف) وتحذف
- [ ] **1037** م3 · P3 · quality · src/tools/stamp.ts `numberPages` · `doc.save()` هنا وفي stripMetadata بلا useObjectStreams بخلاف assemble ← وحّد خيارات الحفظ
- [ ] **1038** م3 · P3 · test · tests/tools/stamp.test.ts `numberPages` · لا صفحة مدوّرة، ولا XMP في الصفحات أو التعليقات لاختبار stripMetadata ← أضفها
- [ ] **1039** م3 · P3 · test · tests/tools/compress.test.ts `compressPdf` · لا حالة لصور CMYK أو Decode أو ICC بـN=4 تبقى كما هي ← أضفها

### E12 · ToolsScreen structure and new tools (ToolsScreen.tsx, pickPdfs.ts, tools.css)

- [ ] **1040** م1 · P2 · quality · src/tools/ToolsScreen.tsx `ToolsScreen` · 718 سطرًا تجمع ست أدوات (REVIEW-TODO 335) ← قسّمها إلى Organize.tsx وMerge.tsx وSplit.tsx وCompress.tsx وNumbers.tsx وClean.tsx وshared.tsx (Pick, Results, useBusy)
- [ ] **1041** م3 · P3 · quality · src/tools/ToolsScreen.tsx `Compress` · Compress وNumbers وClean تكرر النمط نفسه (Pick ثم tool-file ثم actions ثم Results) ← مكوّن SingleFileTool
- [ ] **1042** م1 · P2 · bug · src/tools/ToolsScreen.tsx `Results` · `err = () => {}` يبتلع فشل الفتح والمشاركة بصمت ← toast actionFailed
- [ ] **1043** م3 · P3 · ux · src/tools/ToolsScreen.tsx `Results` · مع عدة أجزاء يفتح "فتح" الجزء الأول وحده ← "فتح المجلد" عند تعدد الملفات
- [ ] **1044** م3 · P3 · quality · src/tools/ToolsScreen.tsx `Organize` · `onToast` في أنواع Organize وMerge غير مستعمل ← احذفه أو استعمله لتأكيد الحفظ
- [ ] **1045** م2 · P2 · ux · src/tools/ToolsScreen.tsx `useBusy` · لا إلغاء، والرجوع أثناء العمل يكمل الكتابة بصمت ويضبط حالة مكوّن مفكوك ← AbortSignal وتأكيد عند الرجوع
- [ ] **1046** م2 · P3 · bug · src/tools/ToolsScreen.tsx `Compress` · في Compress وNumbers وClean لا يُفحص الملف عند اختياره، فالمحمي أو التالف يظهر عند الضغط فقط ← loadSource عند الاختيار كما في Split
- [ ] **1047** م2 · P2 · ux · src/tools/ToolsScreen.tsx `Pick` · يبدو منطقة إفلات (صنف dropzone) لكن الإفلات في شاشة الأدوات يرسل الملف إلى القارئ عبر handleFiles في App (REVIEW-TODO 199، verify) ← وجّه الإفلات إلى الأداة المفتوحة
- [ ] **1048** م3 · P3 · ux · src/tools/ToolsScreen.tsx `ToolsScreen` · "صور إلى PDF" و"PDF إلى صور" غير ظاهرتين بين الأدوات ← اختصاران يفتحان المحوّل بالهدف المناسب
- [ ] **1049** م3 · P3 · ux · src/tools/ToolsScreen.tsx `ToolsScreen` · بطاقة كبيرة مع قوائم مجمّعة؛ نمطان بصريان (IMPROVE-100 #75) ← نمط بلاطات واحد
- [ ] **1050** م3 · P3 · ux · src/tools/pickPdfs.ts `pickPdfs` · Organize يفتح بملف واحد فقط في البداية ← multiple ثم إلحاق الملفات
- [ ] **1051** م2 · P2 · feature · src/tools/stamp.ts `watermark` · لا علامة مائية ← أداة جديدة: نص أو صورة، شفافية، زاوية، صفحات محددة، نص عربي مشكّل عبر fontkit وbidi.ts
- [ ] **1052** م2 · P2 · feature · src/tools/pages.ts `protect` · لا حماية بكلمة مرور ولا إزالتها، وpdf-lib لا يشفّر ← مكتبة محلية (مثل qpdf-wasm، verify الحجم والترخيص) لأداة حماية وفك
- [ ] **1053** م2 · P2 · feature · src/tools/pages.ts `crop` · لا قص للهوامش ← أداة تضبط CropBox لكل الصفحات أو المحددة
- [ ] **1054** م3 · P3 · feature · src/tools/pages.ts `nUp` · لا صفحتين في ورقة ولا كتيّب ← embedPages من pdf-lib
- [ ] **1055** م3 · P3 · feature · src/tools/compress.ts `extractImages` · لا استخراج للصور المضمّنة ← صدّر DCT كما هي والباقي PNG
- [ ] **1056** م3 · P3 · feature · src/tools/stamp.ts `flatten` · لا تحويل إلى تدرّج رمادي ولا تسطيح للنماذج والتعليقات (write.ts يسطّح) ← أداتان
- [ ] **1057** م3 · P3 · feature · src/tools/pages.ts `repair` · لا إصلاح لـPDF تالف حين يفشل loadPdf ويفتحه pdf.js ← أعد البناء من pdf.js
- [ ] **1058** م3 · P3 · feature · src/tools/ToolsScreen.tsx `Organize` · لا إدراج صور أو مستندات غير PDF صفحاتٍ في التنظيم والدمج ← حوّلها عبر openAsPdf واقبلها في المنتقي

## F · الاختبارات وصحة الكود والتوثيق والبنود المتبقية من المراجعات السابقة


### F1 · Tests · pure logic with no or thin tests

- [ ] **1059** م1 · P2 · test · src/convert/openAsPdf.ts `openAsPdf` · لا اختبار إطلاقًا، و`appDeps` و`invoke("temp_dir")` مستدعاة داخليًا فلا يمكن حقنها ← مرّر `RunDeps` و`tempDir` كمعاملات واختبر: صيغة غير مدعومة ترمي unsupported، والإلغاء يرمي cancelled، واسم الناتج ينتهي بـ.pdf
- [ ] **1060** م1 · P2 · test · src/convert/useConvert.ts `skippedText` · دالة نقية بلا اختبار، وتعتمد على `skipped[0]` حتى مع مصفوفة فارغة ← اختبر حالة الملف الواحد والعدة والمصفوفة الفارغة (وأعد سلسلة فارغة لها)
- [ ] **1061** م1 · P2 · test · src/convert/useConvert.ts `useConvert` · منطق سؤال LibreOffice (`needsOffice`، `start`، `chooseBuiltIn`، `startWhenQueued`) بلا اختبار ← استخرج المنطق إلى دالة نقية في queue.ts أو اختبر الـhook بـhappy-dom و`appDeps` وهمية
- [ ] **1062** م1 · P2 · test · src/App.tsx `errorText` · مُصدَّرة وغير مختبرة؛ إضافة رمز جديد إلى `PdfErrorCode` بلا رسالة لا يكشفه إلا tsc ← اختبار يمرّ على كل الرموز في اللغتين ويتحقق أن النص غير فارغ، وانقلها إلى src/pdf/errors.ts
- [ ] **1063** م1 · P2 · test · src/convert/errors.ts `asConvertError` · لا اختبار؛ و`PdfError("file-missing")` يتحوّل إلى الـfallback بدل رسالة «الملف غير موجود» ← اختبار لكل مدخل (ConvertError، PdfError بكل رموزه، Error، سلسلة) مع إضافة ربط file-missing
- [ ] **1064** م1 · P2 · test · src/pdf/openPdf.ts `toPdfError` · كل خطأ غير كلمة المرور يصير «not-a-pdf» (حتى فشل الـworker أو نفاد الذاكرة) ولا اختبار يثبت ذلك ← فرّق InvalidPDFException عن غيره (read-failed) واختبر الحالتين
- [ ] **1065** م1 · P2 · test · src/files/docRef.ts `displayName` / `docName` · لا اختبار لأسماء URI مرمّزة (`primary%3ADownload%2F...`) ولا للاسم الاحتياطي «Document.pdf» ← اختبارات جدولية لمسارات ويندوز وماك وURI أندرويد وأسماء عربية بمسافات
- [ ] **1066** م1 · P2 · test · src/files/docRef.ts `resolveName` · ذاكرة الأسماء (`NAMES_MAX`، حذف الوعد المرفوض) بلا اختبار ← اختبار أن الاستدعاء الثاني لا يكرر invoke، وأن الرفض لا يُخزَّن، وأن الحد 64 يطرد الأقدم
- [ ] **1067** م1 · P2 · test · src/files/docRef.ts `suffixName` / `folderOf` · لا اختبار مباشر (اسم بلا امتداد، `name.tar.gz`، مسار `dev:`، جذر `C:\`) ← اختبارات جدولية في tests/files/docRef.test.ts
- [ ] **1068** م1 · P2 · test · src/convert/formats.ts `outputName` · الحلقة `for (let i = 2; ; i++)` بلا حدّ، ولا اختبار لاسم بلا امتداد أو بنقاط متعددة ← حدّ أقصى (مثل 999) ثم لاحقة زمنية، مع اختبار
- [ ] **1069** م1 · P2 · test · src/convert/formats.ts `sniffFmt` · لا اختبار لـdocx يقع اسم `word/document.xml` فيه بعد أول 64KB ولا قبل آخر 64KB، ولا لملف أصغر من النافذة ← اختبار بأرشيف مصنوع بـJSZip فيه ملفات كبيرة قبل الجزء
- [ ] **1070** م1 · P2 · test · src/files/kv.ts `appKV` · فرع المتصفح (localStorage، JSON تالف، امتلاء التخزين) بلا اختبار ← اختبار بـlocalStorage وهمي كما في prefs.test.ts
- [ ] **1071** م3 · P3 · test · src/ui/useSheetDrag.ts `useSheetDrag` · منطق العتبة `CLOSE_AT` والنقر السريع `FLICK` والمطّ للأعلى بلا اختبار ← استخرج `shouldClose(dy, ms)` و`offset(dy)` كدوال نقية واختبرها
- [ ] **1072** م3 · P3 · test · src/ui/haptic.ts `haptic` · لا اختبار أنه صامت خارج أندرويد ومع reduced-motion ← اختبار happy-dom مع `navigator.vibrate` وهمي
- [ ] **1073** م3 · P3 · test · src/update/native.ts `apkUrl` / `checkForUpdate` · مسار الرجوع إلى المتصفح عند فشل التنزيل ورسالة «permission» بلا اختبار ← اختبار مع invoke وopener وهميين
- [ ] **1074** م3 · P3 · test · src/reader/fullscreen.ts `setFullscreen` · لا اختبار أن `data-fullscreen` يُضبط حتى لو فشل الأمر الأصلي ← اختبار happy-dom بسيط
- [ ] **1075** م1 · P2 · test · src/i18n.ts `dict` · اختبار «no empty strings» يتخطى الدوال لأن JSON.stringify يتجاهلها، فدالة تعيد "" أو «undefined» تمرّ ← اختبار يستدعي كل دالة في اللغتين بمعاملات نموذجية ويرفض الفارغ وundefined وNaN
- [ ] **1076** م1 · P2 · test · src/i18n.ts `arCount` · لا اختبار لصيغ الجمع العربية (0، 1، 2، 3–10، 11–99، 100) ← اختبار جدولي لكل فئة
- [ ] **1077** م3 · P3 · test · src/shell/thumb.ts `firstPageThumb` · لا اختبار للحجم والجودة ولا لملف صفحته الأولى أفقية ← اختبار في Node بـcanvas وهمي أو happy-dom يتحقق من الأبعاد القصوى

### F2 · Tests · UI and flows (happy-dom)

- [ ] **1078** م1 · P1 · test · src/App.tsx `handleFiles` · مسار «ملف PDF بلا امتداد» (اسم من أندرويد بلا `.pdf`) يذهب إلى حوار «ليس PDF» لأن الفحص بالاسم فقط، ولم يُختبر قط ← استعمل `sniffFmt` قبل القرار، واختبر handleFiles بملف `report` بايتاته PDF
- [ ] **1079** م1 · P2 · test · src/App.tsx `openDocument` · حماية السباق `openSeq` (ملف بطيء ثم سريع) بلا اختبار ← استخرج منطق الفتح إلى hook قابل للاختبار مع `readDocument` و`openPdf` وهميين واختبر أن الأحدث يفوز ويُدمَّر الأقدم
- [ ] **1080** م1 · P2 · test · src/convert/ConvertScreen.tsx `ConvertScreen` · بلا أي اختبار واجهة ← اختبار happy-dom: الحالة الفارغة، إضافة مهمة، «تحويل الكل إلى»، إعادة المحاولة، الإلغاء، بـ`ConvertApi` وهمي
- [ ] **1081** م1 · P2 · test · src/tools/ToolsScreen.tsx `ToolsScreen` · بلا اختبار واجهة (الدمج، التقسيم، الترتيب، الضغط) ← اختبار يفتح كل أداة بـ`initialTool` ويتحقق من الحالة الفارغة وزر التنفيذ المعطّل
- [ ] **1082** م1 · P2 · test · src/shell/RecentList.tsx `RecentList` · الاختبار الحالي يغطي `matchesName` فقط ← اختبار عرض: البحث، الحذف مع التراجع، شارة القفل، الصورة المصغّرة
- [ ] **1083** م1 · P2 · test · src/reader/PasswordPrompt.tsx `PasswordPrompt` · لا اختبار لرسالة «كلمة مرور خاطئة» ولا لزر الإظهار ولا لـEnter ← اختبار happy-dom
- [ ] **1084** م1 · P2 · test · src/convert/NotPdfPrompt.tsx `NotPdfPrompt` · لا اختبار أن «فتحه كـPDF» يختفي عند `canOpen=false` وأن الإلغاء يعمل أثناء `busy` ← اختبار happy-dom
- [ ] **1085** م1 · P2 · test · src/shell/ErrorBoundary.tsx `ErrorBoundary` · لا اختبار أن تغيير `resetKey` يمسح الخطأ ← اختبار بمكوّن يرمي ثم تغيير المفتاح
- [ ] **1086** م1 · P2 · test · src/shell/Layout.tsx `Prefs` · ورقة الإعدادات (اللغة، المظهر، التحديث التلقائي، LibreOffice) بلا اختبار ← اختبار عرض يغيّر اللغة ويتحقق من `saveLang`
- [ ] **1087** م1 · P2 · test · src/shell/ToastSlip.tsx `Toast` · المؤقت الذي يتوقف عند المرور بالمؤشر وزر التراجع بلا اختبار ← اختبار بمؤقتات vitest الوهمية
- [ ] **1088** م1 · P2 · test · src/editor/SignaturePad.tsx `SignaturePad` · حدّ التواقيع المحفوظة والقص `cropped` بلا اختبار ← اختبار happy-dom مع canvas وهمي و`memKV`
- [ ] **1089** م1 · P2 · test · src/reader/SearchPanel.tsx `SearchPanel` · التنقل بين النتائج والتمرير إلى الحالية بلا اختبار ← اختبار عرض بنتائج ثابتة
- [ ] **1090** م2 · P3 · a11y · tests/ (new) · لا فحص إتاحة آلي لأي شاشة ← أضف axe-core (devDependency، بموافقة) واختبار يعرض Home وConvert وTools في الوضعين ويرفض المخالفات الحرجة
- [ ] **1091** م3 · P3 · test · tests/ (new) · لا اختبار أن كل شاشة تُعرض بالعربية والإنجليزية بلا رمي ← اختبار دخان يعرض كل route في اللغتين

### F3 · Tests · structure, speed and brittleness

- [ ] **1092** م1 · P2 · test · tests/editor/drafts.test.ts `drafts that would grow too big` · يستغرق 10.6 ثانية لأنه يرمّز ثلاث صور 10MB إلى base64 ← اجعل `BUDGET` معاملًا في `DraftStore` واستعمل صورًا بحجم كيلوبايتات
- [ ] **1093** م1 · P2 · test · tests/editor/forms.test.ts `filled values read back` · 7.2 ثانية ← حمّل form.pdf وfontkit مرة واحدة في `beforeAll` بدل كل اختبار
- [ ] **1094** م1 · P2 · test · tests/editor/write.test.ts · ثلاثة اختبارات بين 4 و5 ثوانٍ تعيد تحميل الخطوط ← خزّن نتيجة `editorFonts()` في `beforeAll`
- [ ] **1095** م1 · P2 · perf · vitest.config.ts `test` · كل ملف ينشئ worker جديدًا بزمن بدء ~6.9 ثانية (60٪ من الوقت استيراد) ← جرّب `pool: "threads"` أو `isolate: false` للاختبارات النقية، وقِس قبل وبعد
- [ ] **1096** م1 · P2 · test · tests/ (layout) · CLAUDE.md يقول إن tests تعكس src، لكن 17 ملفًا في الجذر (arabic، search، searchTip، recent، docRef، docRefRecentCopy، incoming، layout، highlight، outline، openPdf، pageCanvas، pageMemory، scanned-images، time، updates) ← انقلها إلى tests/text، tests/files، tests/reader، tests/pdf، tests/shell، tests/update
- [ ] **1097** م3 · P3 · test · tests/outline.test.ts · يكرر موضوع tests/reader/outline.test.ts (كلاهما يفتح arabic-book.pdf) ← ادمجهما في ملف واحد
- [ ] **1098** م3 · P3 · test · tests/searchTip.test.ts · اختبار واحد عن `findMatches` في ملف منفصل ← انقله إلى ملف اختبار البحث
- [ ] **1099** م3 · P3 · test · tests/smoke.test.ts · `1 + 1 = 2` لا يختبر شيئًا ويكلّف بدء worker ← احذفه
- [ ] **1100** م1 · P2 · test · tests/updates.test.ts `waits a day between automatic checks` · الاسم يقول «يوم» و`AUTO_CHECK_EVERY` ساعة ← صحّح الاسم إلى «an hour»
- [ ] **1101** م1 · P2 · test · tests/shell/credits.test.ts · يفحص `dependencies` فقط، و`pdf-lib` في devDependencies رغم أنه يُشحن، فحذف سطره من CREDITS لا يُكشف ← انقل pdf-lib إلى dependencies (انظر المجموعة 6) أو افحص كل ما يستورده src
- [ ] **1102** م3 · P3 · test · tests/ui/motion.test.ts · يفحص نص CSS بالتعابير النمطية (تفاصيل تنفيذ) ويكسر مع أي إعادة صياغة ← أبقه لكن حلّل CSS بـpostcss (موجود عبر stylelint) بدل regex
- [ ] **1103** م3 · P3 · test · tests/convert/native.test.ts · `toError` يُختبر لكن قائمة `CODES` تتكرر يدويًا عن `ConvertErrorCode` ← اجعل `CODES` مصدرًا واحدًا `as const` واشتق النوع منه، واختبر أن كل رمز له رسالة في `convertErrors`
- [ ] **1104** م3 · P3 · test · tests/prefs.test.ts · يضبط `globalThis.localStorage` بـ`as any` ويحذفه يدويًا ← استعمل `vi.stubGlobal` و`vi.unstubAllGlobals`
- [ ] **1105** م3 · P3 · quality · package.json `scripts` · لا سكربت للتغطية ولا `@vitest/coverage-v8` ← أضفه (بموافقة) مع `npm run coverage` وعتبة دنيا للملفات النقية

### F4 · Fixtures

- [ ] **1106** م1 · P2 · test · fixtures/form.pdf · لا سكربت يولّده (README يقول pdf-lib لكن make-fixtures.mjs لا يصنعه) ← أضف إنشاءه إلى scripts/make-fixtures.mjs
- [ ] **1107** م1 · P2 · test · scripts/make-fixtures.mjs · لا صفحات مدوّرة (`/Rotate` 90 و180 و270) ولا أحجام مختلطة، مع أن القارئ والمحرّر وorganize يتعاملون مع الدوران ← أضف rotated.pdf بثلاث صفحات مدوّرة وصفحة أفقية
- [ ] **1108** م1 · P2 · test · scripts/make-fixtures.mjs · form.pdf بلا حقل توقيع ولا listbox متعدد ولا زر ضغط ولا حقل comb ولا combo قابل للكتابة، ولا حقل بقيمة عربية مسبقة ← وسّع النموذج بكل أنواع الحقول
- [ ] **1109** م1 · P2 · test · scripts/make-fixtures.mjs · لا PDF فيه تعليقات من أداة أخرى (Highlight وInk وFreeText وStamp) لاختبار قراءتها في المحرّر وعدم إتلافها ← أضف annotated.pdf
- [ ] **1110** م1 · P2 · test · scripts/make-fixtures.mjs · لا PDF مشفّر بكلمة مالك فقط (يفتح بلا كلمة مستخدم) ولا بكلمة مرور عربية ← أضف owner-only.pdf وpassword-arabic.pdf
- [ ] **1111** م1 · P2 · test · scripts/make-fixtures.mjs · لا PDF بروابط داخلية وخارجية ومرفقات وطبقات OCG وإجراءات JavaScript ← أضف links.pdf واختبر أن links.ts يرفض javascript:
- [ ] **1112** م3 · P3 · test · scripts/make-fixtures.mjs · لا PDF بخطوط غير مضمّنة ولا بـType3 ← أضف واحدًا لاختبار البحث والاستخراج
- [ ] **1113** م1 · P2 · test · fixtures/office/ · لا docx فيه صور وحواشٍ وجداول متداخلة ← أضف sample-rich.docx في make-office-fixtures.mjs واختبر ما يُحفظ وما يُفقد
- [ ] **1114** م1 · P2 · test · fixtures/office/ · لا ملف ‎.doc‎ بترميز cp1256 قديم ولا ‎.doc‎ من Word حقيقي (العيّنة من LibreOffice فقط) ← أضف عيّنة cp1256 مولّدة
- [ ] **1115** م3 · P3 · test · fixtures/office/ · لا EPUB بصور ولا بفصول كثيرة ← أضف sample-images.epub
- [ ] **1116** م1 · P2 · test · fixtures/ · لا نسخ تالفة من docx وodt وepub (zip مقطوع، mimetype خاطئ) ← ولّدها في make-office-fixtures.mjs واختبر أن كلها bad-input لا انهيار
- [ ] **1117** م1 · P2 · test · fixtures/ · لا ملفات بأسماء عربية طويلة ومسافات ورموز (`تقرير: الربع ١؟.pdf`) ← أضفها واختبر `outputName` و`suffixName` وحفظ ويندوز
- [ ] **1118** م3 · P3 · test · fixtures/ · لا ملف بلا امتداد ولا بامتداد خاطئ (docx باسم ‎.doc‎) ← أضف `no-extension` و`renamed.doc` لاختبار `lookUpName`
- [ ] **1119** م3 · P3 · test · scripts/make-big-pdf.mjs · غير مذكور في package.json ولا fixtures/README، ولا اختبار يستعمله ← أضف `npm run big-pdf` ووثّقه، واختبار أداء اختياري يفتح 500 صفحة
- [ ] **1120** م1 · P2 · docs · fixtures/README.md · لا يذكر scanned-jpx.pdf (make-jpx-fixture.mjs) ولا ملفات office كلها (make-office-fixtures.mjs) ← أضف جدولًا بكل ملف ومصدره
- [ ] **1121** م3 · P3 · docs · fixtures/README.md · يقول خطوط Amiri «لمستقبل»، بينما arabic-book.html يعرّف @font-face لها ويطبع بـArial ← احذف التعريف غير المستعمل أو استعمل Amiri ووثّق
- [ ] **1122** م3 · P3 · test · scripts/make-fixtures.mjs · يعتمد على Chrome/Edge محلي ونتيجته تختلف من جهاز لآخر ← وثّق النسخة المستعملة وأضف فحص hash للملفات الناتجة في README
- [ ] **1123** م3 · P3 · test · scripts/make-office-fixtures.mjs · يحتاج ffmpeg للصور ← ولّد الصور بـcanvas أو بايتات ثابتة لتقليل الاعتماديات

### F5 · Code health · types and strictness

- [ ] **1124** م1 · P2 · quality · tsconfig.json `compilerOptions` · لا `noUncheckedIndexedAccess`، والكود مليء بـ`arr[i]` و`named[0]` و`skipped[0]` ← فعّله على مراحل (ابدأ بـsrc/convert وsrc/files) وأصلح النتائج
- [ ] **1125** م3 · P3 · quality · tsconfig.json `compilerOptions` · لا `noImplicitReturns` ولا `noImplicitOverride` ولا `exactOptionalPropertyTypes` ← فعّل الأولين (كلفتهما صغيرة)
- [ ] **1126** م1 · P2 · quality · src/reader/pageImages.ts `imageQuads` · يقرأ حقل pdf.js الخاص `_internalRenderTask.operatorList` عبر `as unknown as` ← استعمل `page.getOperatorList()` العامة، أو أبقِ الاختبار الحارس ووثّق الخطر
- [ ] **1127** م1 · P2 · quality · src/convert/zipGuard.ts `checkZip` · يقرأ `_data.uncompressedSize` الخاص بـJSZip؛ إن تغيّر يصبح المجموع 0 ويسقط الحارس بصمت ← اقرأ الحجم من الدليل المركزي بنفسك أو ارفض إن غاب الحقل
- [ ] **1128** م3 · P3 · quality · src/editor/write.ts `fontkit.create(... as never)` · أربع تحويلات `as never` (السطور 206 و207 و303 و321) ← أنواع صريحة لمدخلات fontkit وقاموس pdf-lib
- [ ] **1129** م3 · P3 · quality · src/convert/toHtml.ts `mammoth.convertToHtml` · `{ arrayBuffer, buffer } as never` ← نوع محلي `MammothInput` بدل never
- [ ] **1130** م3 · P3 · quality · src/reader/PageView.tsx `GlyphItem` · `as unknown as GlyphItem[]` ثم `items as never` (السطران 137 و141)، والنمط نفسه في src/text/search.ts:261 ← دالة مشتركة `textItems(content): GlyphItem[]` بحارس نوع
- [ ] **1131** م3 · P3 · quality · src/convert/native.ts `save_output` · `bytes as unknown as Record<string, unknown>` لتمرير بايتات خام ← غلاف `invokeRaw(cmd, bytes, headers)` موثّق
- [ ] **1132** م3 · P3 · quality · src/App.tsx `__waraqQueue` · يُسند إلى `window` أثناء كل render عبر `as unknown as` ← انقله إلى useEffect مع `declare global` لنوع النافذة
- [ ] **1133** م3 · P3 · quality · src/editor/SignaturePad.tsx · 14 تأكيد `!` (`canvas.current!`، `getContext("2d")!`) ← دالة `ctx2d(canvas)` ترمي خطأً واضحًا مرة واحدة
- [ ] **1134** م3 · P3 · quality · src/reader/Reader.tsx `scroller.current!` · خمسة تأكيدات `!` داخل مستمعات قد تعمل بعد إلغاء التركيب ← تحقّق صريح `if (!el) return`
- [ ] **1135** م3 · P3 · quality · src/App.tsx `onShare` · `(open.ref as { uri: string }).uri` رغم أن الشرط يضيّق النوع ← اربط `const ref = open.ref` قبل الشرط ليضيّقه TS بلا تحويل
- [ ] **1136** م3 · P3 · quality · src/prefs.ts `loadDocView` · القيمة من localStorage تُعاد بلا تحقّق (zoom قد يكون نصًا أو سالبًا) ← حارس يقبل القيم المعروفة فقط كما في `loadNightPrefs`
- [ ] **1137** م3 · P3 · quality · src/files/recent.ts `read` · بيانات المخزن تُقرأ كـ`RecentItem[]` بلا تحقّق ولا رقم نسخة ← حقل `v` وترحيل صريح، وتجاهل العناصر التالفة

### F6 · Code health · dead code, duplicates, consistency

- [ ] **1138** م1 · P2 · quality · package.json `devDependencies` · `pdf-lib` في devDependencies مع أنه يُستورد في 9 ملفات من src ويُشحن ← انقله إلى dependencies (و`@cantoo/pdf-lib` يبقى للتطوير)
- [ ] **1139** م3 · P3 · quality · src/files/docRef.ts `pickPdf` · غير مستعملة في أي مكان، وتكرر `pickPdfs` في src/tools/pickPdfs.ts ← احذفها
- [ ] **1140** م3 · P3 · quality · src/platform.ts `isDesktop` · غير مستعملة ← احذفها
- [ ] **1141** م3 · P3 · quality · src/files/docRef.ts · تعليق يتيم «Every extension the app can open…» في السطر 68 بلا شيء تحته ← احذفه
- [ ] **1142** م3 · P3 · quality · src/files/recent.ts `RECENT_MAX` · تعليقان JSDoc متتاليان، والأول («Recently opened documents») معلّق على الثابت لا على الصنف ← انقله فوق `RecentStore`
- [ ] **1143** م3 · P3 · quality · src/main.tsx · تعليق «Development only: WARAQ_SELFTEST…» فوق كود عجلة الفأرة لا فوق سطر الـselftest ← انقله
- [ ] **1144** م1 · P2 · quality · src/App.tsx, src/files/kv.ts, src/update/native.ts, src/reader/*, src/shell/* `inTauri` · الفحص `"__TAURI_INTERNALS__" in window` مكرر في 8 مواضع ← `inTauri()` واحدة في src/platform.ts
- [ ] **1145** م1 · P2 · quality · src/files/recent.ts `KV` · واجهة KV معرّفة في recent.ts ويستوردها kv.ts وdrafts.ts وtests ← انقلها إلى src/files/kv.ts
- [ ] **1146** م3 · P3 · quality · src/convert/run.ts `MIME` · `export const MIME = TARGET_MIME` اسم ثانٍ لنفس الجدول، وConvertScreen يستورد `TARGET_MIME as MIME` ← استعمل `TARGET_MIME` في كل مكان واحذف الاسم المستعار
- [ ] **1147** م1 · P2 · quality · src/reader/docInfo.ts `formatBytes` vs src/tools/ToolsScreen.tsx `mb` · منسّقا حجم: الأول بأساس 1024 والثاني 1000، فالملف نفسه يظهر بحجمين ← دالة واحدة `formatBytes` في كل مكان
- [ ] **1148** م3 · P3 · quality · src/convert/fromHtml.ts:147, src/editor/SignaturePad.tsx `toBytes`, src/editor/drafts.ts `fromB64`/`toB64` · ثلاث دوال base64/data-URL متكررة ← وحدة src/files/bytes.ts مشتركة مع اختبار
- [ ] **1149** م3 · P3 · quality · src/editor/*, src/reader/*, src/tools/stamp.ts `Math.max(a, Math.min(b, x))` · النمط مكرر أكثر من 10 مرات ← `clamp()` مشتركة
- [ ] **1150** م3 · P3 · quality · src/reader/Reader.tsx `GAP` / src/editor/EditorScreen.tsx `GAP` · الثابت 16 معرّف مرتين ← ثابت مشترك في src/reader/layout.ts
- [ ] **1151** م3 · P3 · quality · src/shell/Layout.tsx `waraq.sidebarFolded` · يقرأ ويكتب localStorage مباشرة متجاوزًا src/prefs.ts ← `loadSidebarFolded`/`saveSidebarFolded` في prefs.ts
- [ ] **1152** م3 · P3 · design · src/styles/tokens.css `--focus-ring` · الرمز معرّف ولا يستعمله أي ملف؛ حلقات التركيز مكتوبة يدويًا في 10 قواعد ← استعمله في `:focus-visible` في base.css وmotion.css أو احذفه
- [ ] **1153** م3 · P3 · quality · src/tools/ToolsScreen.tsx `Organize` · يعلن `onToast` في نوع الخصائص ولا يستقبله ← احذفه من النوع
- [ ] **1154** م3 · P3 · quality · update URLs in src/update/native.ts `RELEASES_URL`/`apkUrl`, src/shell/report.ts `ISSUES_URL` · عنوان المستودع مكرر نصيًا ← ثابت `REPO_URL` واحد
- [ ] **1155** م3 · P3 · quality · repo · لا Prettier ولا ‎.editorconfig‎؛ App.tsx فيه JSX غير مزاح داخل ErrorBoundary/Suspense وnative.ts فيه أسطر فارغة مزدوجة ← أضف Prettier (بموافقة) مع `endOfLine: "auto"` لاحترام LF/CRLF، ونفّذه مرة واحدة في commit منفصل

### F7 · Code health · error handling, lint and big components

- [ ] **1156** م1 · P2 · bug · src/App.tsx `onShare` · `.catch((e) => showToast(String(e)))` يعرض نص خطأ تقنيًا خامًا للمستخدم (رجوع عن إصلاح REVIEW-TODO) ← رسالة مترجمة `t.shareFailed`
- [ ] **1157** م1 · P2 · quality · src/pdf/openPdf.ts `PdfError` / src/convert/errors.ts `ConvertError` / src/update/native.ts `Error("permission")` · ثلاثة أنظمة أخطاء متوازية، و`readDocument` يرمي PdfError حتى في مسار التحويل والمحرّر ← نوع `AppError` واحد برموز موحّدة أو جدول تحويل واحد مختبر
- [ ] **1158** م1 · P2 · quality · src/ (41 موضعًا) `.catch(() => {})` · أخطاء تُبلع بصمت بلا أي أثر (حفظ الصفحة الأخيرة، المسودات، الصور المصغّرة) فلا يمكن تشخيص البلاغات ← دالة `ignore(where)` تسجّل في سجل تشخيص داخلي في وضع التطوير وفي «أبلغ عن مشكلة»
- [ ] **1159** م1 · P2 · quality · src/files/docRef.ts `readDocument` · يحوّل كل خطأ إلى file-missing أو too-large أو read-failed بمطابقة نص `String(e)`، فيضيع السبب (صلاحية، ملف سحابي، مهلة) ← رموز أخطاء من Rust ومطابقة دقيقة كما في `toError`
- [ ] **1160** م1 · P2 · quality · src/reader/ReaderScreen.tsx:112,124 · تحذيرا react-hooks/exhaustive-deps: `search` ref تُقرأ داخل useEffect/useMemo و`search.current` في المصفوفة ← حوّل حالة البحث إلى useState/useReducer أو اقرأ المرجع داخل callback صريح
- [ ] **1161** م1 · P2 · quality · src/reader/SearchPanel.tsx:49 · `state.current` في مصفوفة الاعتماد لا يعيد التشغيل ← اعتمد على قيمة الحالة لا على المرجع
- [ ] **1162** م3 · P3 · quality · package.json `lint` · `eslint .` ينجح مع تحذيرات، فتتراكم ← `--max-warnings 0` بعد إصلاح التحذيرات الثلاثة
- [ ] **1163** م1 · P2 · quality · src/editor/EditorScreen.tsx `EditorScreen` · دالة واحدة من 931 سطرًا ← استخرج hooks: `useEditorZoom`، `useDrafts`، `useEditorKeys`، ومكوّن شريط الأدوات
- [ ] **1164** م1 · P2 · quality · src/editor/EditorPage.tsx `EditorPage` · دالة من 684 سطرًا تجمع الرسم والسحب والتحديد والنص ← قسّمها حسب الأداة (ink، text، select) إلى hooks
- [ ] **1165** م1 · P2 · quality · src/reader/Reader.tsx `Reader` · 624 سطرًا ← استخرج `useZoomScroller` (مشترك مع المحرّر) و`useReaderKeys`
- [ ] **1166** م1 · P2 · quality · src/App.tsx `App` · 570 سطرًا و15 useState مستقلة (open، opening، notPdf، locked، edit، toast…) ← reducer مكتوب للحالة الحوارية/المسار مع اختبار في tests/app.test.ts
- [ ] **1167** م3 · P3 · quality · src/App.tsx `ErrorBoundary onHome` · يستدعي `setRoute("home")` مباشرة متجاوزًا `go`، فيبقى `edit` غير فارغ بعد انهيار المحرّر ← استعمل `go("home")` مع `setEdit(null)`
- [ ] **1168** م3 · P3 · quality · src/shell/ErrorBoundary.tsx `componentDidCatch` · الخطأ يذهب إلى console فقط ولا يصل إلى رابط «أبلغ عن مشكلة» ← احفظ رسالة الخطأ (بلا محتوى ملفات) وأرفقها بالبلاغ
- [ ] **1169** م3 · P3 · quality · src/App.tsx `editDocument` · `from: route === "editor" ? "tools" : route` يقرأ `route` من إغلاق قديم ← اقرأه من `routeRef.current`

### F8 · Docs and CLAUDE.md drift

- [ ] **1170** م1 · P1 · docs · README.md · لا يوجد README في مستودع عام، وCLAUDE.md وIMPROVE-100 ‎#93‎ يشيران إليه ← README بالعربية والإنجليزية: ما هو التطبيق، التنزيل، التثبيت على أندرويد (مصادر غير معروفة) وماك (زر يمين ← فتح)، الخصوصية
- [ ] **1171** م1 · P2 · docs · LICENSE · package.json يقول MIT ولا ملف ترخيص في المستودع ← أضف LICENSE (بموافقة المستخدم على النص)
- [ ] **1172** م1 · P2 · docs · README.md (new) · لا جدول للصيغ المدعومة على الهاتف مقابل الكمبيوتر ← ولّده من `targetsFor` في formats.ts (سكربت صغير) كي لا يتقادم
- [ ] **1173** م1 · P2 · docs · CLAUDE.md «Tests» · يقول «tests/ mirrors src/» والواقع 17 ملفًا في الجذر ← انقل الملفات (المجموعة 3) أو صحّح الجملة
- [ ] **1174** م1 · P2 · docs · CLAUDE.md «Commands» · `npm run fixtures` «regenerate fixtures/» بينما office وjpx وform.pdf تحتاج سكربتات أخرى أو لا سكربت لها ← اذكر make-office-fixtures.mjs وmake-jpx-fixture.mjs وmake-big-pdf.mjs
- [ ] **1175** م3 · P3 · docs · src/prefs.ts · التعليق «automatic daily check» يناقض `AUTO_CHECK_EVERY` (ساعة) وCLAUDE.md ← صحّحه
- [ ] **1176** م1 · P2 · docs · docs/IMPROVE-100.md · البنود 55–73 (الحركة والإتاحة) منفّذة في IMPROVE-200-UI ولا تزال غير معلّمة ← علّمها مع رقم commit، واترك فقط ما بقي (انظر مجموعات Leftovers)
- [ ] **1177** م1 · P2 · docs · docs/REVIEW-TODO.md · 366 بندًا غير معلّم، كثير منها أُنجز (ESLint، تقسيم theme.css، sepia، سطوع الليلي، نسخ مؤقتة) ← علّم المنجز واحذف المنقول إلى هذه القائمة
- [ ] **1178** م3 · P3 · docs · docs/IMPROVE-100-ar.md · نسخة عربية متقادمة من IMPROVE-100 لا تُحدَّث ← احذفها أو اجعلها ملخصًا يحيل إلى الأصل
- [ ] **1179** م3 · P3 · docs · docs/superpowers/ · خطط نوفمبر (plan-1…5، ولا plan-4) تصف بنية قديمة (theme.css الواحد) ← انقلها إلى docs/archive/ مع سطر «تاريخي»
- [ ] **1180** م3 · P3 · docs · CHANGELOG.md · لا سجل تغييرات وملاحظات الإصدار تلقائية ← CHANGELOG يملؤه scripts/release.mjs من عناوين الـcommits
- [ ] **1181** م3 · P3 · docs · CLAUDE.md «Android plugin» · يقول «JS polls android_incoming»، والكود يستمع لحدث `waraq-incoming` و`visibilitychange` ويستطلع مرة عند البدء ← حدّث الوصف
- [ ] **1182** م3 · P3 · docs · .github/workflows/build-macos.yml · ملف سير عمل ماك القديم ما زال بجانب release.yml الذي يبني ماك ← احذفه إن لم يُستعمل أو وثّق سبب بقائه (verify)

### F9 · Leftovers · CI, release and native safety

- [ ] **1183** م1 · P2 · quality · .github/workflows/release.yml `check` · لا `cargo test` ولا `cargo clippy`، مع أن تعريف «منتهٍ» يشترطه ← خطوة Rust في الـcheck (ubuntu مع اعتماديات webkit) أو job منفصل يحجب الإصدار
- [ ] **1184** م1 · P2 · quality · .github/workflows/release.yml `check` · لا `npm audit` ولا `cargo audit` (IMPROVE-100 ‎#92‎) ← أضفهما غير حاجبين أولًا
- [ ] **1185** م2 · P3 · perf · .github/workflows/release.yml `check` · لا ميزانية لحجم الحزمة ← سكربت يقارن حجم الـchunk الرئيسي بخط أساس ويفشل عند +10٪
- [ ] **1186** م1 · P2 · quality · .github/workflows/release.yml `android` · لا `apksigner verify --print-certs` بعد البناء للتأكد من المفتاح الصحيح ← أضف الخطوة وقارن بصمة الشهادة بسرّ
- [ ] **1187** م1 · P2 · quality · .github/workflows/release.yml · لا فحص أن latest.json يحوي كل المنصّات قبل النشر ← خطوة تتحقق من مفاتيح windows-x86_64 وdarwin-* وvalidity التواقيع
- [ ] **1188** م1 · P2 · quality · scripts/release.mjs · يدفع إلى main دون تشغيل tsc وlint وtest محليًا ← شغّلها قبل رفع النسخة (مع خيار `--skip-checks`)
- [ ] **1189** م1 · P2 · bug · src-tauri/src/lib.rs `single_instance` · معامل `_cwd` مهمل، فمسار نسبي من تشغيل ثانٍ يُحلّ خطأ (IMPROVE-100 ‎#95‎) ← اربطه بـcwd مع اختبار cargo
- [ ] **1190** م1 · P2 · bug · src-tauri/src/print.rs `html_to_pdf` · يحذف `out_path` عند المهلة فقط؛ `Ok(Err(e))` من PrintToPdf يترك ملفًا جزئيًا (‎#96‎) ← احذف الملف عند أي Err
- [ ] **1191** م1 · P2 · bug · src-tauri/src/update.rs `android_download_update` · لا تحقّق SHA-256 ولا حدّ للحجم قبل `rename` (‎#97‎) ← انشر hash في latest.json وتحقّق منه، وحدّ 200MB
- [ ] **1192** م1 · P2 · bug · src-tauri/capabilities/default.json `opener:allow-open-url` · `https://*` و`http://*` تجعل الإدخالات المحددة بلا معنى (‎#99‎) ← مرّر روابط PDF عبر أمر Rust يتحقق من المخطط ثم ضيّق القائمة
- [ ] **1193** م1 · P2 · bug · src-tauri/src/files.rs `read_file`/`save_output` · تقرأ وتكتب أي مسار متجاوزة نطاق fs (‎#18‎ المؤجل) ← قائمة سماح من المنتقي والسحب وargv ومجلد الحفظ مع حفظ النطاق، في إصدار مستقل
- [ ] **1194** م3 · P3 · quality · src/update/native.ts `install` (desktop) · `relaunch()` فور التثبيت حتى والمحرّر مفتوح بتعديلات غير محفوظة ← اسأل `leaveGuard` قبل إعادة التشغيل أو أجّلها
- [ ] **1195** م3 · P3 · quality · src/files/kv.ts `autoSave: 300` · إغلاق مفاجئ خلال 300ms يفقد آخر تغيير (الصفحة الأخيرة، المسودة) ← `store.save()` صريح عند `visibilitychange: hidden` و`onCloseRequested`
- [ ] **1196** م3 · P3 · docs · CLAUDE.md «Releases and signing» · لا توثيق لنسخة احتياطية من مفتاح التحديث ومخزن مفاتيح أندرويد؛ فقدانهما يوقف التحديثات ← فقرة «النسخ الاحتياطي» (مكان آمن خارج المستودع) بلا أي سرّ

### F10 · Leftovers · Home, Recent and file handling

- [ ] **1197** م2 · P2 · ux · src/App.tsx `onQuick` · «تعديل وتوقيع» يفتح المنتقي مباشرة بينما «دمج» و«ضغط» يفتحان شاشة الأدوات أولًا (‎#74‎) ← سلوك واحد لكل الاختصارات
- [ ] **1198** م2 · P2 · ux · src/shell/Home.tsx `Home` · لا بطاقة «تابع القراءة» لآخر مستند بصورته ونسبة التقدّم (‎#74‎) ← بطاقة أعلى الرئيسية من `recent[0]`
- [ ] **1199** م3 · P3 · ux · src/shell/RecentList.tsx `RecentList` · لا قائمة سياق (زر يمين/ضغط مطوّل): فتح، تعديل، تحويل، إظهار في المجلد، حذف (‎#83‎) ← قائمة منبثقة تعيد استعمال الأفعال الموجودة
- [ ] **1200** م2 · P2 · ux · src/App.tsx `openDocument` · ملف محذوف من القرص يُزال من «الأخيرة» بصمت بلا تراجع ولا «ابحث عنه» ← رسالة مع زر «حدّد مكانه» يفتح المنتقي ويحدّث المدخل
- [ ] **1201** م1 · P2 · bug · src/App.tsx `EditorScreen key` / src/editor/EditorScreen.tsx `draftKey` · المفتاح = المسار + الطول، فتعديل خارجي بنفس الحجم يستعيد مسودة قديمة على صفحات مختلفة (‎#98‎) ← أضف بصمة رخيصة (أول وآخر 64KB أو fingerprint من pdf.js)
- [ ] **1202** م1 · P2 · perf · src/editor/SignaturePad.tsx `useRef(appKV())` · `appKV()` يُستدعى في كل render (useRef يقيّم معامله دائمًا)، وفي Tauri ينشئ `load()` جديدًا للمخزن كل مرة (‎#88‎) ← مثيل `appKV()` مشترك واحد على مستوى الوحدة
- [ ] **1203** م1 · P2 · quality · src/files/kv.ts `appKV` · كل استدعاء يحمّل `waraq.json` من جديد؛ App وEditorScreen وSignaturePad يحملون ثلاث نسخ ← ذاكرة مثيل لكل اسم ملف
- [ ] **1204** م2 · P2 · ux · src/prefs.ts · اللغة والمظهر والتفضيلات في localStorage والباقي في plugin-store؛ مسح بيانات WebView يعيدها للافتراضي ← انقل التفضيلات إلى `appKV` مع نسخة متزامنة لأول رسم (boot.js)
- [ ] **1205** م1 · P2 · bug · src/files/docRef.ts `displayName` · الاسم الاحتياطي «Document.pdf» إنجليزي ثابت في الواجهة العربية ← مرّر نصًا مترجمًا `t.untitledPdf`
- [ ] **1206** م2 · P2 · ux · src/App.tsx `handleFiles` · اختيار عدة ملفات فيها PDF يرسلها كلها للتحويل؛ لا خيار «اقرأ» أو «ادمجها» ← إذا كانت كلها PDF اعرض «ادمج / حوّل / افتح الأول»
- [ ] **1207** م2 · P2 · ux · src/App.tsx `takeIncoming` · مشاركة عدة PDF إلى التطبيق تذهب للتحويل بلا خيار دمج ← نفس الورقة السابقة لمسار المشاركة
- [ ] **1208** م3 · P3 · ux · src/files/recent.ts `doTouch` · على أندرويد يُطابَق الملف بالاسم فقط، فملفان مختلفان بنفس الاسم من مجلدين يندمجان ← طابق الاسم مع الحجم أو fingerprint
- [ ] **1209** م1 · P2 · bug · src/files/docRef.ts `keepAccess` · فشل `android_persist` يُبلع بصمت، فملف مشارَك يظهر في «الأخيرة» ولا يُفتح بعد إعادة التشغيل (verify مع `android_recent_copy`) ← علّم المدخل «مؤقت» واعرض تنبيهًا عند الفشل
- [ ] **1210** م2 · P3 · perf · src/files/docRef.ts `lookUpName` · لملف URI بلا نوع يقرأ الملف كاملًا لفحص أول بايتات ← أمر Kotlin يقرأ أول/آخر 64KB فقط
- [ ] **1211** م1 · P1 · perf · src/files/docRef.ts `readDocument` (uri) · `readFile` من plugin-fs يقرأ ملف أندرويد كاملًا في الذاكرة بلا حدّ، بينما مسار `read_file` على الكمبيوتر له حدّ 1GB ← أمر Kotlin مع فحص الحجم ورمز too-large
- [ ] **1212** م3 · P3 · ux · src/shell/ToastSlip.tsx / src/App.tsx `showToast` · لا مكان لمراجعة الإشعارات السابقة (أخطاء التحويل خاصة) ← سجل آخر 20 إشعارًا في الإعدادات

### F11 · Leftovers · Reader, Editor and Tools

- [ ] **1213** م1 · P2 · bug · src/reader/Reader.tsx `PAD` · يُحسب مرة عند تحميل الوحدة من `window.innerWidth`، فلا يتغيّر بعد التدوير أو تكبير النافذة ← احسبه من عرض الحاوية في كل layout
- [ ] **1214** م1 · P2 · quality · src/editor/EditorScreen.tsx · لا تكبير بإصبعين على اللمس في المحرّر، والقارئ ينفذه وحده (‎#86‎) ← hook مشترك `useZoomScroller` يستعمله الاثنان
- [ ] **1215** م2 · P2 · ux · src/reader/Reader.tsx · لا شريط تمرير بأرقام الصفحات للكتب الطويلة (‎#77‎) ← مقبض على الحافة مع فقاعة رقم الصفحة أثناء السحب
- [ ] **1216** م2 · P2 · feature · src/reader/ · لا علامات مرجعية يضعها المستخدم ← حفظ قائمة صفحات لكل `docKey` في `appKV` مع لوحة في الشريط الجانبي
- [ ] **1217** م2 · P2 · feature · src/reader/ReaderScreen.tsx · لا طباعة من القارئ ← سطح المكتب: نافذة طباعة WebView؛ أندرويد: `PrintManager` عبر WaraqPlugin
- [ ] **1218** م3 · P3 · ux · src/reader/ReaderScreen.tsx `onShare` · زر المشاركة يظهر لملفات أندرويد فقط ← على الكمبيوتر «إظهار في المجلد» في الموضع نفسه
- [ ] **1219** م2 · P2 · ux · src/reader/SearchPanel.tsx · على الهاتف تغطي لوحة البحث الصفحة أثناء البحث ← شريط بحث مضغوط أعلى الصفحة مع سهمي التالي/السابق
- [ ] **1220** م3 · P3 · ux · src/reader/Reader.tsx · لا انتقال للصفحة التالية بالنقر على حافة الشاشة في وضع الصفحة الواحدة ← مناطق نقر 15٪ على الجانبين تحترم اتجاه القراءة
- [ ] **1221** م3 · P3 · ux · src/reader/ · لا «تذكّر كلمة المرور لهذا الملف» ← اختياري، محفوظ في مخزن آمن للنظام فقط (لا plugin-store)
- [ ] **1222** م2 · P2 · ux · src/tools/ToolsScreen.tsx `Organize` · الترتيب بزرّي أبكر/أبعد فقط، بلا سحب وإفلات (‎#76‎) ← سحب بالمؤشر مع تمرير تلقائي، وإبقاء الأزرار للوحة المفاتيح
- [ ] **1223** م2 · P2 · ux · src/tools/ToolsScreen.tsx (merge/split/organize) · النماذج والفهرس تُسقط عمدًا دون إخبار المستخدم (‎#79‎) ← سطر تنبيه في النتيجة إذا كان للمصدر حقول أو فهرس
- [ ] **1224** م3 · P3 · ux · src/tools/ToolsScreen.tsx (merge) · لا اختيار نطاق صفحات من كل ملف قبل الدمج ← حقل نطاق اختياري لكل ملف يعيد استعمال `parseRanges`
- [ ] **1225** م2 · P2 · ux · src/tools/ToolsScreen.tsx (split) / src/convert/run.ts (pdf→png) · كل جزء أو صفحة ملف منفصل في Download/Waraq؛ كتاب 300 صفحة = 300 ملف ← مجلد فرعي باسم المصدر أو ملف ZIP واحد
- [ ] **1226** م3 · P3 · ux · src/convert/fromPdf.ts `renderPageImage` · دقة الصور ثابتة ولا اختيار نطاق صفحات عند PDF→صور/نص ← خيارا DPI (‏96/150/300) ونطاق صفحات في صف المهمة
- [ ] **1227** م3 · P3 · ux · src/editor/EditorScreen.tsx · ألوان القلم خمسة ثابتة بلا منتقي لون ← `<input type="color">` بعد الألوان الخمسة مع تذكّر آخر لون
- [ ] **1228** م3 · P3 · ux · src/editor/SignaturePad.tsx · لا كتابة الاسم كتوقيع ولا استيراد صورة توقيع ← تبويبان «اكتب» (خط يدوي مضمّن) و«صورة»
- [ ] **1229** م3 · P3 · ux · src/editor/EditorScreen.tsx (forms) · لا انتقال للحقل التالي ولا تكبير تلقائي عند لمس حقل على الهاتف ← زر «التالي» في لوحة النماذج يمرّر ويركّز
- [ ] **1230** م2 · P2 · ux · src/editor/ (highlight/underline) · التظليل يحتاج سحبًا دقيقًا على النص بالإصبع ← لمسة مطوّلة تحدد كلمة ثم مقبضان للتمديد
- [ ] **1231** م3 · P3 · ux · src/shell/Layout.tsx / src/App.tsx · لا اختصارات عامة: Ctrl+O فتح، Ctrl+, الإعدادات، ? قائمة الاختصارات من أي شاشة (‎#84‎) ← مستمع واحد في App وإضافتها إلى ShortcutsDialog
- [ ] **1232** م3 · P3 · ux · src/convert/formats.ts `outputName` / src/files/docRef.ts `suffixName` · لواحق «(converted)» و«(edited)» إنجليزية في الواجهة العربية (‎#85‎، تحتاج موافقة) ← اعرض قبل/بعد واطلب قرار المستخدم

### F12 · Leftovers · Convert, Android, a11y and i18n

- [ ] **1233** م2 · P2 · ux · src/convert/ConvertScreen.tsx `<select>` · أربع قوائم select أصلية تفتح قائمة نظام غريبة على أندرويد (‎#81‎) ← listbox داخلي منبثق/ورقة مع دعم لوحة المفاتيح وقارئ الشاشة
- [ ] **1234** م2 · P2 · ux · src/convert/useConvert.ts · إغلاق النافذة أو الرجوع أثناء التحويل يضيّع الطابور بلا تحذير (‎#80‎) ← `onCloseRequested` على الكمبيوتر وتأكيد زر الرجوع على أندرويد
- [ ] **1235** م3 · P3 · ux · src/convert/queue.ts · الطابور لا يُحفظ بين الجلسات ← حفظ المهام المنتظرة (المراجع فقط) في `appKV` واستعادتها بسؤال
- [ ] **1236** م2 · P2 · ux · src/convert/ConvertScreen.tsx `JobRow` · لا صور مصغّرة لملفات الطابور؛ الاسم وحده لا يكفي ← أيقونة الصيغة الفعلية أو صورة الصفحة الأولى لـPDF والصور
- [ ] **1237** م2 · P2 · ux · src/convert/ConvertScreen.tsx · تحويل DOCX على الهاتف يمرّ عبر HTML فيفقد التخطيط بلا تنبيه ← سطر «قد يختلف الشكل عن الأصل» عند engine=html لصيغ Office
- [ ] **1238** م3 · P3 · ux · src/convert/useConvert.ts · لا إشعار نظام عند انتهاء تحويل طويل والتطبيق في الخلفية ← plugin-notification (بموافقة) عند `done` و`document.hidden`
- [ ] **1239** م2 · P2 · ux · src/convert/ConvertScreen.tsx (android) · بعد الحفظ في Download/Waraq لا زر «فتح المجلد» ولا خيار لتغيير مكان الحفظ ← نية `DocumentsContract` لفتح المجلد ومنتقي `ACTION_OPEN_DOCUMENT_TREE` لاختياره
- [ ] **1240** م2 · P3 · perf · src/convert/toHtml.ts · mammoth وturndown والمحوّلات تعمل على الخيط الرئيسي فتتجمّد الواجهة مع الملفات الكبيرة ← Web Worker للتحويل إلى HTML
- [ ] **1241** م3 · P3 · quality · src/convert/useConvert.ts `started` · مرجع لمنع التشغيل المزدوج في StrictMode؛ المشغّل يستحق أن يكون خارج React ← صنف `QueueRunner` نقي يُختبر في Node
- [ ] **1242** م2 · P3 · bug · src/convert/openAsPdf.ts · الـPDF المؤقت في temp_dir لا يُحذف بعد إغلاق القارئ (verify أن تنظيف البدء يشمله) ← احذفه في `onClose` إذا كان `temp`
- [ ] **1243** م1 · P2 · a11y · src/styles/tokens.css `--stroke-strong` · حدود الحقول ‎#c8c5bd‎ على ‎#fdfdfb‎ نحو 1.6:1، أقل من 3:1 للعناصر غير النصية (‎#68‎، verify بالقياس) ← رمز حدود أغمق للحقول فقط
- [ ] **1244** م1 · P2 · a11y · src/styles/home.css `.icon-btn:disabled` · `opacity: 0.45` يجعل الأيقونة باهتة دون 3:1 (‎#72‎) ← لون `--text-disabled` بدل الشفافية
- [ ] **1245** م2 · P3 · i18n · src/i18n.ts `badRanges` · آخر علامتي U+200E يدويتين في النصوص (‎#71‎) ← عرض المثال داخل `<bdi>` واحذف العلامتين
- [ ] **1246** م1 · P2 · i18n · src/ (no `fmtNum`) · الأرقام بلا `Intl.NumberFormat`: لا فواصل آلاف، و«٪» عربية مع أرقام لاتينية (‎#82‎) ← `fmtNum(n, lang)` و`fmtPercent` واستعمالهما في كل النصوص
- [ ] **1247** م2 · P3 · a11y · src/styles/ · لم يُختبر تكبير خط النظام 130٪ على أندرويد (‎#73‎) ← معاينة بـ`html{font-size:130%}` على 375px وإصلاح ما يفيض
- [ ] **1248** م2 · P3 · i18n · src/i18n.ts · مصطلحات غير موحّدة: «ملف PDF» و«PDF» و«مستند»، و«Convert files/Convert/Convert it/Add files» ← قائمة مصطلحات قصيرة في رأس i18n.ts وتوحيد النصوص
