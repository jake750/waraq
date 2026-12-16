// Runs before the first paint (classic, blocking script in index.html), so the app never opens in the
// wrong theme or direction and then flips. Mirrors loadTheme/resolveTheme and loadLang in src/prefs.ts.
(function () {
  var el = document.documentElement;
  var get = function (k) {
    try {
      return localStorage.getItem(k);
    } catch (e) {
      return null;
    }
  };
  var pref = get("waraq.theme");
  if (pref !== "light" && pref !== "system") pref = "dark";
  var dark = pref === "dark" || (pref === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  el.setAttribute("data-theme", dark ? "dark" : "light");
  var lang = get("waraq.lang");
  if (lang !== "ar" && lang !== "en") lang = /^ar([-_]|$)/i.test(navigator.language || "") ? "ar" : "en";
  el.lang = lang;
  el.dir = lang === "ar" ? "rtl" : "ltr";
  // Text size and reduced motion from Settings (mirrors loadTextScale/loadMotion), so nothing jumps after load.
  var scale = Number(get("waraq.textScale"));
  if ([0.9, 1.15, 1.3].indexOf(scale) >= 0) el.style.fontSize = scale * 100 + "%";
  if (get("waraq.motion") === "reduce") el.setAttribute("data-motion", "reduce");
})();
