// Install card (Android / desktop Chrome) and the one-time iOS Safari hint (docs/ux-flows.md 1.3, 1.4).
import { $ } from "./util.mjs";
import { getFlag, setFlag } from "./store.mjs";

const DAY = 86400000;
const standalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

function isIosSafari() {
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return ios && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua);
}

export function initInstall({ onDismiss } = {}) {
  if (standalone()) return;

  // Android / desktop Chrome: the button exists only after the browser says the app is installable.
  const card = $("#install-card");
  let deferred = null;
  const dismissedAt = Number(getFlag("mm.installDismissed")) || 0;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e;
    if (Date.now() - dismissedAt > 30 * DAY) card.hidden = false;
  });
  window.addEventListener("appinstalled", () => { card.hidden = true; deferred = null; });
  $("#install-button").addEventListener("click", async () => {
    if (!deferred) return;
    const ev = deferred;
    deferred = null;
    card.hidden = true;
    await ev.prompt();
    await ev.userChoice.catch(() => null);
  });
  $("#install-dismiss").addEventListener("click", () => {
    setFlag("mm.installDismissed", Date.now());
    card.hidden = true;
    onDismiss?.();
  });

  // iPhone: no install event exists. Show our own hint once.
  const hint = $("#ios-hint");
  if (isIosSafari() && !getFlag("mm.iosHintSeen")) hint.hidden = false;
  $("#ios-hint-dismiss").addEventListener("click", () => {
    setFlag("mm.iosHintSeen", "1");
    hint.hidden = true;
    onDismiss?.();
  });
}
