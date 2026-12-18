# Waraq · ورق

A document converter, PDF reader and PDF editor for Windows, macOS, Linux and Android. Arabic first, with a full English interface.

**[Download the latest release](https://github.com/jake750/waraq/releases/latest)**: a Windows installer, a macOS app (universal), Linux packages (AppImage, deb and rpm) and an Android APK.

## What it does

- **Read** PDFs with tabs, search (with Arabic letter forms and diacritics ignored), a table of contents, thumbnails, bookmarks, night and sepia pages, reading aloud, full screen, and a text view that reflows to the screen.
- **Edit**: highlight and mark up text, draw, add shapes, text boxes, notes, stamps, signatures and form fields, redact, find and replace, then save a copy.
- **Tools**: merge, split, organize, compress, crop, page numbers, headers and footers, watermarks, OCR, compare, protect, sign, repair, accessibility check and more.
- **Convert** Word, OpenDocument, RTF, EPUB, HTML, Markdown, text and images to and from PDF, PDF tables to Excel or CSV, and (on the PC, through LibreOffice) Excel and PowerPoint files to PDF.
- **Scan** paper with the camera into a clean PDF, and, on the side, write **notes** (with tasks, reminders and hidden notes) and **documents** that save as PDF, Word and more.

On a computer, press **?** in the reader or the editor (or open Settings) for the keyboard shortcuts.

## Privacy

Your files never leave your device. The app goes online for two things only: the optional LibreOffice download on desktop (its checksum is pinned), and checking this repository's releases for updates (at most once an hour, and it can be turned off in Settings). Every operation writes a new file; an opened file is never overwritten.

## Build it

```bash
npm install
npm run dev           # browser preview on :1420 (no file access)
npx tauri dev         # the desktop app
npm test              # tests
npx tauri android build --apk --target aarch64
```

Desktop builds need Rust and the Tauri prerequisites; Android builds need the Android SDK and NDK.

---

## ورق

محوّل مستندات وقارئ ومحرّر PDF لويندوز وماك ولينكس وأندرويد، بواجهة عربية أولًا وترجمة إنجليزية كاملة.

**[نزّل آخر إصدار](https://github.com/jake750/waraq/releases/latest)**: مثبّت ويندوز، وتطبيق ماك، وحزم لينكس (AppImage وdeb وrpm)، وملف APK لأندرويد.

- **القراءة**: تبويبات، وبحث يتجاهل الهمزات والتشكيل، وفهرس ومصغّرات وعلامات، وصفحات ليلية وبنّية، وقراءة بصوت عالٍ، ونص يُعاد ترتيبه على الشاشة.
- **التعديل**: تظليل وتعليقات ورسم وأشكال ونصوص وأختام وتوقيعات وحقول نماذج وتنقيح، ثم حفظ نسخة جديدة.
- **الأدوات**: دمج وتقسيم وترتيب وضغط وقص وترقيم وعلامات مائية وتعرّف ضوئي على النص ومقارنة وحماية وتوقيع وإصلاح وغيرها.
- **التحويل** بين PDF وملفات وورد وأوبن دوكيومنت والكتب الإلكترونية والصور، وجداول PDF إلى إكسل، وملفات إكسل وباوربوينت إلى PDF على الكمبيوتر.
- **المسح**: صوّر الورق بالكاميرا ليصير PDF نظيفًا. وإلى جانب ذلك **ملاحظات** (بمهام وتذكيرات وملاحظات مخفية) و**مستندات** تُحفظ PDF وWord وغيرهما.

على الكمبيوتر، اضغط **?** في القارئ أو المحرّر (أو افتح الإعدادات) لترى اختصارات لوحة المفاتيح.

**الخصوصية:** ملفاتك لا تغادر جهازك. لا يتصل التطبيق بالإنترنت إلا لتنزيل ليبر أوفيس الاختياري، وللتحقق من التحديثات (يمكن إيقافه من الإعدادات). كل عملية تكتب ملفًا جديدًا، ولا يُكتب فوق الملف المفتوح أبدًا.

MIT License.
