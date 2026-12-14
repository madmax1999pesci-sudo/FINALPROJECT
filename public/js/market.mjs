// Market page (docs/ux-flows.md section 3).
import { announce, noteDataTime, setForcedOffline, watchOffline } from "./nav.mjs";
import { $, h, safeUrl, isNum, timeOf, ago, marketLine } from "./util.mjs";
import { getJson, dataTime } from "./api.mjs";

watchOffline();
const err = $("#market-error");
const notice = $("#market-notice");

function news(items) {
  const ul = $("#market-news");
  ul.replaceChildren();
  const shown = (Array.isArray(items) ? items : []).filter((n) => n && n.headline && safeUrl(n.url)).slice(0, 10);
  for (const n of shown) {
    const meta = [n.source, isNum(n.datetime) ? ago(n.datetime) : null].filter(Boolean).join(" · ");
    ul.append(h("li", {}, h("a", { class: "news-item", href: safeUrl(n.url), target: "_blank", rel: "noopener noreferrer" },
      h("span", { class: "news-item__headline" }, n.headline, h("span", { class: "visually-hidden", text: " (opens in a new tab)" })),
      h("span", { class: "news-item__meta", text: meta }),
    )));
  }
  $("#market-no-news").hidden = shown.length > 0;
  $("#market-news-card").hidden = false;
}

async function load() {
  announce("Loading market status.");
  $("#market-status").setAttribute("aria-busy", "true");
  const res = await getJson("/api/market");
  $("#market-status").setAttribute("aria-busy", "false");
  err.hidden = true;
  notice.hidden = true;
  if (res.ok && res.data) {
    const time = dataTime(res);
    noteDataTime(time);
    setForcedOffline(res.fromCache && navigator.onLine);
    const line = marketLine(res.data);
    $("#market-skeleton").hidden = true;
    $("#market-session").textContent = line.text;
    $("#market-session").hidden = false;
    $("#market-zone").hidden = false;
    news(res.data.news);
    if (res.fromCache && navigator.onLine) {
      $("#market-notice-text").textContent = `Prices are busy right now. Showing data from ${time ? timeOf(time) : "earlier"}; try again in a minute.`;
      notice.hidden = false;
    }
    return;
  }
  $("#market-skeleton").hidden = true;
  if (res.status === 503 && res.error === "rate_limited") {
    $("#market-notice-text").textContent = "Prices are busy right now. Try again in a minute.";
    notice.hidden = false;
  } else if (res.network && !navigator.onLine) {
    $("#market-error-text").textContent = "Market status isn't available right now. Try again in a minute.";
    err.hidden = false;
  } else {
    $("#market-error-text").textContent = "Market status isn't available right now. Try again in a minute.";
    err.hidden = false;
  }
}
$("#retry-button").addEventListener("click", () => { $("#market-skeleton").hidden = false; load(); });
$("#notice-retry").addEventListener("click", load);
window.addEventListener("online", () => load().then(() => announce("Back online. Prices updated.")));
load();
