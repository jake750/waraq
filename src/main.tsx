import React from "react";
import ReactDOM from "react-dom/client";
// Font bundled with the app (no network). Covers Arabic and Latin.
import "@fontsource/ibm-plex-sans-arabic/400.css";
import "@fontsource/ibm-plex-sans-arabic/600.css";
import "@fontsource/ibm-plex-sans-arabic/700.css";
// Order matters: later files refine earlier ones (same cascade as the single theme.css had).
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/shell.css";
import "./styles/home.css";
import "./styles/components.css";
import "./pdf/pdfjs";
import App from "./App";
// After App, so it comes after every screen sheet App pulls in: its refinements win ties.
import "./styles/motion.css";

// Development only: WARAQ_SELFTEST=<folder> runs every conversion route on the real engines.
// The webview's own zoom is on so a touchpad pinch reaches the page (as Ctrl + wheel); the reader
// and editor zoom their pages themselves, so the whole interface never scales.
window.addEventListener("wheel", (e) => e.ctrlKey && e.preventDefault(), { passive: false });
window.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && ["+", "=", "-", "0"].includes(e.key)) e.preventDefault();
});

if (import.meta.env.DEV) import("./devSelftest").then((m) => m.maybeRunSelftest());

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
