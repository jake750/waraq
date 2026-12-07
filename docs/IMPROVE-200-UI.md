# Waraq: 200 design, UI/UX and motion improvements

Working file for Claude sessions and the user's checklist (asked 2026-12-07). Items are short; the
motion rules come from the «ورق وحبر» identity in `docs/IMPROVE-100.md` (short, soft, transform and
opacity only, spring only for small presses, everything collapses under reduced motion). It supersedes
batch 6 of IMPROVE-100 (items 55-65) and parts of batches 7-8.

How to work: take the next unchecked batch, find code by symbol, tick `[x]` here, run tsc + lint +
tests, look at 375px and dark mode, commit, push, release. `[~]` = dropped or already fine (say why).

Shared pieces: motion tokens in `src/styles/tokens.css`, keyframes and shared motion rules in
`src/styles/motion.css`, exit animations through `src/ui/Presence.tsx` (`<Presence show>` keeps its
children mounted with `data-closing` until their exit animation ends).

## 1 · أساس الحركة (Motion foundation)

- [x] **1** tokens · مدد جديدة: `--t-exit` (الخروج أسرع من الدخول) و`--t-xslow`
- [x] **2** tokens · منحنيات `--ease-in-out` و`--ease-emph` (تباطؤ مؤكَّد للعناصر الكبيرة)
- [x] **3** tokens · `--dir-x` (1 أو -1) لتنزلق الحركات الاتجاهية صحيحًا في العربية
- [x] **4** motion.css · ملف واحد لكل الـ keyframes المشتركة (fade/rise/pop/sink/slide/shake/shimmer/check)
- [x] **5** Presence · مكوّن يُبقي العنصر حتى تنتهي حركة خروجه (animationend + مهلة احتياطية)
- [x] **6** Presence · اختبار happy-dom للدخول والخروج والإلغاء أثناء الخروج
- [x] **7** reduced motion · قاعدة عامة تُطفئ كل الحركات والانتقالات عند طلب حركة أقل
- [x] **8** stagger · تأخير متدرّج عبر `--i` (30ms، بحد أقصى 8 عناصر)
- [x] **9** cleanup · تعريف واحد لانتقال `.btn` بدل تعريفين متعارضين
- [x] **10** cleanup · نقل `fade`/`rise`/`pop` من ملفاتها إلى motion.css
- [x] **11** scroll · `overscroll-behavior: contain` للأوراق واللوحات والقوائم (لا سحب للصفحة خلفها)
- [x] **12** touch · `touch-action: manipulation` للأزرار (لا تأخير نقر)
- [x] **13** touch · منع تحديد النص بالضغط الطويل على الأزرار والتبويبات
- [x] **14** focus · رمز `--focus-ring` وحلقة تركيز تظهر بحركة ناعمة
- [x] **15** focus · حلقة تركيز لحقول الإدخال الملفوفة (`:focus-within`)
- [x] **16** a11y · `prefers-reduced-transparency` يلغي الضبابية خلف العناصر
- [x] **17** perf · `will-change` أثناء الحركة فقط، لا دائمًا
- [x] **18** scroll · `scrollbar-gutter: stable` لمنع قفز المحتوى عند ظهور شريط التمرير
- [x] **19** scroll · تمرير ناعم داخل اللوحات (ليس الصفحات) عند السماح بالحركة
- [x] **20** hover · تأثيرات المرور تعمل فقط مع الفأرة (`hover: hover`) فلا "تعلق" على اللمس

## 2 · النوافذ والأوراق والإشعارات (Overlays)

- [x] **21** dialog · حركة خروج للنوافذ (تصغير خفيف + تلاشٍ)
- [x] **22** scrim · الخلفية المعتمة تتلاشى عند الإغلاق
- [x] **23** settings · ورقة الإعدادات تنزل عند الإغلاق على الهاتف وتتلاشى على الحاسوب
- [x] **24** toast · الإشعار يغوص ويتلاشى بدل الاختفاء المفاجئ
- [x] **25** toast · إشعار جديد مكان القديم يعيد حركة الدخول
- [x] **26** toast · السحب أفقيًا يغلق الإشعار
- [x] **27** toast · المؤقت يتوقف أثناء المرور بالفأرة أو التركيز
- [x] **28** update prompt · حركة خروج لنافذة التحديث
- [x] **29** dialog · أيقونة النافذة تدخل بتكبير ناعم متأخر قليلًا
- [x] **30** dialog · محتوى النافذة يدخل بتدرّج (أيقونة، عنوان، نص، أزرار)
- [x] **31** scrim · ضبابية خفيفة خلف النوافذ حيث يدعمها المتصفح
- [x] **32** sheet · سحب مقبض الورقة لأسفل يغلقها (مع ارتداد إن لم يتجاوز الحد)
- [x] **33** tone menu · حركة خروج لقائمة ألوان القراءة
- [x] **34** stamp menu · حركة خروج لقائمة الأختام
- [x] **35** reader panel · لوحة القارئ على الهاتف تنزل عند الإغلاق
- [x] **36** dialog · إعادة التركيز إلى الزر الذي فتح النافذة بعد إغلاقها
- [x] **37** dialog · حصر التنقل بـ Tab داخل النافذة المفتوحة
- [x] **38** opening · طبقة "جارٍ الفتح" تتلاشى بدل أن تختفي
- [x] **39** dialog · ظل أعمق وحافة شعرية للنوافذ في الوضع الداكن
- [x] **40** sheet · ورقة الهاتف تدخل بمنحنى مؤكَّد وزوايا أكثر استدارة

## 3 · التنقل والشاشات (Navigation)

- [x] **41** route · انتقال ناعم (تلاشٍ + صعود بسيط) عند تغيير الشاشة
- [x] **42** route · الانتقال إلى القارئ والمحرر يكبر من الوسط بدل الصعود
- [x] **43** sidebar · مؤشر العنصر النشط ينزلق بين عناصر القائمة
- [x] **44** tabbar · الكبسولة النشطة تنزلق بين التبويبات
- [x] **45** tabbar · أيقونة التبويب المختار تقفز قفزة صغيرة
- [x] **46** sidebar · طيّ الشريط الجانبي يتحرك بنعومة والتسميات تتلاشى
- [x] **47** sidebar · أيقونة الطيّ تنقلب مع الحالة
- [x] **48** sidebar · أيقونة العنصر تتحرك قليلًا عند المرور
- [x] **49** tabbar · لا اهتزاز في عرض التسمية حين تصبح عريضة
- [x] **50** tabbar · خلفية زجاجية شفافة على الهاتف
- [x] **51** tabbar · احترام منطقة الأمان السفلية والجانبية
- [x] **52** header · عنوان الشاشة يظهر بحركة دخول
- [x] **53** header · سهم الرجوع يتحرك نحو اتجاه الرجوع عند المرور
- [x] **54** suspense · هيكل تحميل (skeleton) بدل كلمة "جارٍ التحميل"
- [x] **55** crash · شاشة الخطأ تدخل بحركة لطيفة
- [x] **56** nav · تبويب القارئ يظهر بتكبير عند فتح مستند
- [x] **57** brand · الشعار يميل قليلًا عند المرور (طيّة الورقة)
- [x] **58** opening · مؤشر "جارٍ الفتح" بأسلوب الحبر
- [x] **59** nav · لون الضغط على عناصر القائمة
- [x] **60** shell · `theme-color` يتبع المظهر (لون شريط الحالة في أندرويد)

## 4 · الرئيسية (Home)

- [x] **61** home · الأقسام تدخل بتدرّج عند أول ظهور
- [x] **62** dropzone · حدود متقطعة متحركة أثناء سحب ملف فوقها
- [x] **63** dropzone · الطيّة ترتفع عند المرور والسحب
- [x] **64** dropzone · الأيقونة تطفو للأعلى أثناء السحب
- [x] **65** dropzone · العنوان يتبدّل بتلاشٍ بين "أفلت هنا" والعنوان
- [x] **66** quick · بطاقات الإجراءات ترتفع قليلًا عند المرور
- [x] **67** quick · أيقونة الإجراء تميل وتشتد عند المرور
- [x] **68** quick · البطاقات تدخل بتدرّج
- [x] **69** recent · صفوف الملفات الأخيرة تدخل بتدرّج (أول 8)
- [x] **70** recent · حذف ملف من القائمة ينطوي الصف قبل أن يختفي
- [x] **71** recent · الصف المستعاد (تراجع) يومض بلون الحبر
- [x] **72** recent · صورة الصفحة الأولى تتلاشى عند تحميلها
- [x] **73** recent · الصورة المصغرة ترتفع قليلًا عند المرور
- [x] **74** recent · زر مسح في حقل التصفية حين يكون فيه نص
- [x] **75** recent · حقل التصفية: حلقة تركيز وأيقونة تتلون
- [x] **76** recent · حالة "لا نتائج" تظهر بتلاشٍ
- [x] **77** empty · رسمة الحالة الفارغة تطفو ببطء
- [x] **78** recent · زر الحذف يظهر بانزلاق خفيف عند المرور
- [x] **79** home · شعار الرئيسية على الهاتف يدخل بحركة
- [x] **80** button · الزر الرئيسي يرتفع ويلمع لمعة خفيفة عند المرور

## 5 · الأزرار والحقول (Controls)

- [x] **81** press · ضغطة موحدة لكل ما يُضغط (القائمة، التبويبات، المقاطع، العناصر المصغرة)
- [x] **82** button · ظل للزر الرئيسي عند المرور وضغطة أعمق
- [x] **83** button · خلفية خفيفة للزر الشفاف عند المرور
- [x] **84** icon-btn · دائرة خلفية تكبر عند المرور
- [x] **85** disabled · لون `--text-disabled` بدل الشفافية
- [x] **86** busy · `button[aria-busy]` يعرض مؤشر دوران دون تغيير عرض الزر
- [x] **87** segmented · مقبض ينزلق بين الخيارات
- [x] **88** checkbox · مربع اختيار مخصص بعلامة تُرسم
- [x] **89** input · توهج التركيز ينتقل بنعومة
- [x] **90** input · اهتزاز قصير عند الخطأ (كلمة مرور خاطئة)
- [x] **91** password · أيقونة الإظهار/الإخفاء تتبدل بدوران
- [x] **92** range · منزلقات بلون الهوية
- [x] **93** select · قوائم الاختيار بسهم مخصص وحلقة تركيز
- [x] **94** number · حقول الأرقام بحلقة تركيز وأرقام جدولية
- [x] **95** details · سهم "مكتبات مفتوحة المصدر" يدور عند الفتح
- [x] **96** details · المحتوى يتلاشى عند الفتح
- [x] **97** kbd · مفاتيح الاختصارات بشكل مفتاح حقيقي
- [x] **98** touch · كل الأهداف ≥44px على اللمس (المقاطع، الأزرار الصغيرة، زر الإشعار)
- [x] **99** selection · لون التحديد مناسب للوضع الداكن
- [x] **100** caret · لون المؤشر الكتابي بالحبر في كل الحقول

## 6 · القارئ (Reader)

- [x] **101** reader · الشاشة تدخل بتلاشٍ والصفحات بعدها
- [x] **102** page · الصفحة تظهر بتلاشٍ حين تُرسم بدل الظهور المفاجئ
- [x] **103** skeleton · وميض انزلاقي أنعم لهيكل الصفحة
- [x] **104** zoom · قيمة التكبير بأرقام جدولية لا تهتز
- [x] **105** reader bar · ظل يظهر تحت الشريط عند التمرير
- [x] **106** progress · شريط التقدم بـ transform بدل العرض
- [x] **107** thumbs · حلقة الصفحة الحالية تنتقل بنعومة
- [x] **108** thumbs · الصور المصغرة تتلاشى عند الرسم
- [x] **109** panel tabs · مؤشر ينزلق بين تبويبات اللوحة
- [x] **110** panel · محتوى اللوحة يتلاشى عند الفتح
- [x] **111** search · نتائج البحث تدخل بتدرّج
- [x] **112** search · النتيجة الحالية تنبض مرة واحدة
- [~] **113** outline · فهرس بخط إرشادي للمستويات وتمرير ناعم — the outline is one flat list; hover and current states animate, no level guides needed
- [x] **114** tone · علامة الاختيار في قائمة الألوان تُرسم
- [x] **115** tone · القائمة تخرج من زرها (transform-origin)
- [~] **116** fullscreen · الأشرطة تنزلق خارجًا بدل الاختفاء — full screen swaps the bars with display:none; sliding them needs a layout rework, left for later
- [x] **117** fullscreen · زر الخروج من ملء الشاشة يتلاشى
- [x] **118** page input · حلقة تركيز لحقل رقم الصفحة
- [x] **119** back chip · زر "رجوع إلى" يصعد ويتلاشى
- [x] **120** links · الروابط تتلون بنعومة عند المرور
- [x] **121** reader name · اسم الملف الطويل يتلاشى عند حافته بدل القطع
- [x] **122** view switch · مقبض ينزلق في مبدّل العرض
- [x] **123** shortcuts · نافذة الاختصارات بمفاتيح حقيقية الشكل
- [x] **124** info · صفوف معلومات المستند بفواصل شعرية
- [x] **125** search · زر مسح في حقل البحث
- [x] **126** search · مؤشر دوران أثناء البحث
- [x] **127** loading · مؤشر تحميل القارئ بأسلوب الحبر
- [x] **128** page · حافة ناعمة للصفحة في الوضع الداكن
- [x] **129** thumbs · الصورة المصغرة ترتفع عند المرور
- [x] **130** reader · أزرار الشريط بضغطة موحدة

## 7 · المحرر (Editor)

- [x] **131** editor · الشاشة تدخل بتلاشٍ
- [x] **132** tools · الأداة النشطة بخلفية تنتقل بنعومة
- [~] **133** mark · العلامة الجديدة تظهر بتكبير خفيف — marks are redrawn on every drag frame; a mount animation would replay, dropped
- [x] **134** selection · مقابض التحديد تكبر عند الظهور
- [x] **135** marquee · مستطيل التحديد يتلاشى
- [~] **136** selbar · شريط التحديد يخرج بحركة أيضًا — the bar is repositioned on every selection change; an exit would lag behind the mark
- [x] **137** swatch · حلقة اللون المختار تكبر
- [x] **138** stroke · أزرار السماكة بضغطة
- [x] **139** hint · التلميح يحترم الحركة المخففة
- [x] **140** saved · علامة "حُفظ" تُرسم
- [x] **141** draft · شريط "استُعيدت المسودة" ينزلق
- [~] **142** signature · مسح لوحة التوقيع بتلاشٍ — the pad clears instantly by design (signature ink is redrawn on the same canvas)
- [x] **143** signature · التوقيعات المحفوظة تدخل بتدرّج
- [x] **144** stamp · قائمة الأختام تنبثق من زرها
- [x] **145** marks panel · صفوف العلامات تدخل بتدرّج
- [~] **146** forms · الحقل المختار ينبض على الصفحة — no flash target yet: the forms panel focuses the field itself
- [x] **147** guides · خطوط المحاذاة تتلاشى
- [x] **148** loading · هيكل تحميل للمحرر
- [x] **149** save · مؤشر دوران في زر الحفظ أثناء العمل
- [x] **150** leave · أيقونة التحذير تهتز مرة
- [x] **151** undo · زرا التراجع والإعادة يدوران قليلًا عند الضغط
- [~] **152** delete · حذف العلامة بتصغير وتلاشٍ — deleting is undoable and the toast says so; a fade would hide the undo moment, dropped
- [x] **153** text · لون المؤشر الكتابي في مربعات النص
- [x] **154** touch · أهداف 44px على اللمس في شريط التحديد والألوان
- [x] **155** marks · صف العلامة يتلون عند المرور بنعومة

## 8 · التحويل والأدوات (Convert & Tools)

- [x] **156** convert · صفوف الملفات تدخل بتدرّج عند الإضافة
- [x] **157** progress · شريط التقدم بـ transform مع حالة غير محددة متحركة
- [x] **158** done · علامة صح تُرسم وغسلة خضراء خفيفة للصف المكتمل
- [x] **159** error · الصف الفاشل يهتز مرة بغسلة حمراء
- [x] **160** convert · منطقة الإفلات بحالة سحب واضحة
- [x] **161** select · سهم مخصص لقائمة الصيغة
- [x] **162** remove · حذف ملف من القائمة ينطوي
- [x] **163** tools · صفوف الأدوات تدخل بتدرّج
- [x] **164** tools · البطاقة المميزة ترتفع عند المرور
- [x] **165** tools · فتح أداة ينزلق من جهة القراءة
- [x] **166** grid · مربعات الصفحات تدخل بتدرّج وحلقة الاختيار تنتقل
- [~] **167** organize · تدوير الصفحة يتحرك فعلًا — rotation re-renders the thumbnail at the new angle; no in-between frames to animate
- [~] **168** merge · إعادة ترتيب الملفات تتحرك (FLIP) — merge rows reorder by buttons; FLIP left for later
- [x] **169** compress · خيار الضغط المختار بحلقة وارتفاع
- [~] **170** compress · نتيجة الضغط تعدّ الأرقام صعودًا — the result is one sentence, counting digits would only delay it
- [x] **171** results · بطاقة النتيجة تصعد مع علامة صح
- [x] **172** pthumb · الصور المصغرة للأدوات تتلاشى عند الرسم
- [x] **173** split · صفوف الخيارات بحالة اختيار واضحة
- [x] **174** number · حقل رقم خاطئ يهتز
- [x] **175** chevron · سهم الأداة يتقدم عند المرور (بحسب الاتجاه)

## 9 · الصقل البصري والمظهر (Visual polish)

- [x] **176** dark · الارتفاع في الوضع الداكن بسطح أفتح وحافة علوية مضيئة
- [x] **177** card · لمعة ورقية علوية خفيفة على البطاقات في الوضع الفاتح
- [x] **178** type · أرقام جدولية في كل العدادات والنسب
- [x] **179** type · `text-wrap: pretty` للفقرات
- [x] **180** type · عناوين الشاشات بتباعد أحرف مضبوط للإنجليزية فقط
- [x] **181** dark · خلفية معتمة أعمق مع ضبابية في الوضع الداكن
- [x] **182** focus · حلقة التركيز واضحة في الوضع الداكن
- [x] **183** contrast · وضع التباين العالي: حدود ظاهرة بدل الاعتماد على الظلال
- [x] **184** scrollbar · مقبض التمرير يتلون بنعومة عند المرور
- [x] **185** color-scheme · عناصر النماذج الأصلية تتبع المظهر
- [~] **186** illustration · رسومات الحالات الفارغة بلون الحبر في الوضعين — illustrations already take the theme's paper and ink colours
- [~] **187** separators · فواصل شعرية موحدة — separators are already one hairline token (--stroke)
- [~] **188** radius · نصف قطر متداخل صحيح (الداخل أصغر من الخارج) — nested radii already step down (lg sheet → md card → sm control)
- [x] **189** badge · نقطة التحديث تظهر بتكبير
- [x] **190** sheet · مقبض الورقة يتلون عند المرور والسحب

## 10 · الاستجابة الدقيقة والأداء (Feedback & performance)

- [x] **191** haptics · اهتزاز خفيف جدًا على أندرويد عند تبديل المظهر والحذف
- [x] **192** toast · أيقونة النجاح تُرسم
- [x] **193** toast · إشعار الخطأ يهتز اهتزازًا خفيفًا
- [x] **194** opening · اسم الملف يظهر في طبقة الفتح إذا طال الانتظار
- [x] **195** empty · كل الحالات الفارغة بنفس حركة الظهور
- [x] **196** perf · لوحة القارئ تتحرك بـ transform لا بالعرض حيث أمكن
- [x] **197** perf · لا انتقالات على `all` ولا على خصائص تسبب إعادة التخطيط
- [x] **198** perf · `contain` للصفوف والبطاقات المتحركة
- [x] **199** test · اختبار أن الحركة المخففة تلغي الحركات
- [x] **200** docs · توثيق نظام الحركة في CLAUDE.md

## Progress log

- 2026-12-08 · batch A: motion system, Presence exits, sheet drag, toast swipe/pause, screen entrances, staggered lists, controls, reader/convert/home motion · 165 items. Fixed in passing: the sheet handle was squeezed to 0px in long sheets.
- 2026-12-08 · batch B: sliding ink pills in the sidebar and tab bar, 44px touch targets, ink radios, invalid-input shake, Android haptics (VIBRATE permission), file name while opening, theme-color, tool slide-in, editor skeleton · 22 done, 13 dropped with reasons.
