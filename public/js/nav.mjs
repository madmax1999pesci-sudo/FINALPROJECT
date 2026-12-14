// Shared page chrome (Pip). Import this from every page script.
// - marks the current tab with aria-current="page"
// - shows the header links on wide screens (they are in the footer on phones, docs/ux-flows.md 0.1)
// - registers the service worker
// - exports announce() for the #status live region and the offline banner helpers
import { $, timeOf } from "./util.mjs";

const TABS = {
  "": "watchlist", index: "watchlist", stock: "watchlist",
  market: "market", agents: "agents", "how-it-works": "about", resources: "about",
};

function currentTab() {
  const base = (location.pathname.split("/").pop() || "").replace(/\.html$/, "");
  if (base === "login") {
    const next = (new URLSearchParams(location.search).get("next") || "").replace(/^\//, "");
    return next === "agents.html" ? "agents" : null;
  }
  return TABS[base] ?? null;
}

function markTab() {
  const cur = currentTab();
  for (const a of document.querySelectorAll("#tabbar a.tab")) {
    if (a.id === `tab-${cur}`) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
}

function headerLinks() {
  const links = $("#app-header .topbar__links");
  if (!links) return;
  const mq = window.matchMedia("(min-width: 768px)");
  const apply = () => { links.hidden = !mq.matches; };
  apply();
  mq.addEventListener("change", apply);
}

/** Polite live region (#status). Clearing first makes repeated messages announce again. */
export function announce(text) {
  const s = $("#status");
  if (!s) return;
  s.textContent = "";
  setTimeout(() => { s.textContent = text; }, 60);
}

// ---------- offline banner (docs/ux-flows.md 0.6) ----------
let lastDataTime = null;
let forced = false;
export function noteDataTime(ms) {
  if (ms && (!lastDataTime || ms > lastDataTime)) lastDataTime = ms;
}
/** Pages set this when the network failed even though navigator.onLine says online. */
export function setForcedOffline(on) {
  forced = on;
  updateBanner();
}
export function updateBanner() {
  const b = $("#offline-banner");
  if (!b) return;
  if (navigator.onLine && !forced) {
    b.hidden = true;
    b.textContent = "";
    return;
  }
  b.textContent = lastDataTime
    ? `Offline. Showing data from ${timeOf(lastDataTime)}.`
    : "Offline. Connect to the internet to see this page.";
  b.hidden = false;
}
/** Data pages call this once; static pages do not show the banner. */
export function watchOffline() {
  updateBanner();
  window.addEventListener("offline", updateBanner);
  window.addEventListener("online", () => { forced = false; updateBanner(); });
}

markTab();
headerLinks();
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => { /* offline support is optional */ });
  });
}
// After navigation, focus is on the page h1 (docs/ux-flows.md 0.8). Page scripts may move it again.
if (!location.hash) $("main h1")?.focus({ preventScroll: true });
