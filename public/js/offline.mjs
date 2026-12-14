// Offline page (docs/ux-flows.md section 8). Shows saved symbols as plain text; no scores.
import { announce } from "./nav.mjs";
import { $ } from "./util.mjs";
import { loadWatchlist } from "./store.mjs";

const saved = loadWatchlist().map((i) => i.symbol);
if (saved.length) {
  $("#saved-stocks").textContent = `Saved stocks: ${saved.join(", ")}`;
  $("#saved-stocks").hidden = false;
}

$("#retry-button").addEventListener("click", async () => {
  let online = false;
  if (navigator.onLine) {
    try {
      const res = await fetch("/api/market", { cache: "no-store" });
      online = res.ok && res.headers.get("x-mm-from-cache") !== "1";
    } catch {
      online = false;
    }
  }
  if (online) location.reload();
  else announce("Still offline. Try again when you're connected.");
});
