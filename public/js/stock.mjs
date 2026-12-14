// Stock page (docs/ux-flows.md section 2). Every upstream string goes through textContent.
import { announce, noteDataTime, setForcedOffline, updateBanner, watchOffline } from "./nav.mjs";
import { $, h, safeUrl, money, plain, isNum, trend, ARROW, signed, words, timeOf, closeOf, lastClose, shortDate, ago, marketLine, bandFor } from "./util.mjs";
import { getJson, dataTime } from "./api.mjs";
import { loadWatchlist, saveWatchlist, isValidSymbol } from "./store.mjs";

const raw = (new URLSearchParams(location.search).get("symbol") || "").trim().toUpperCase();
const symbol = isValidSymbol(raw) ? raw : "";
const err = $("#stock-error");
const errText = $("#stock-error-text");
const retryBtn = $("#retry-button");
const searchLink = $("#search-link");
const BANDS = { strong: "Strong day", good: "Good day", flat: "Flat", weak: "Weak day", rough: "Rough day" };
let current = null; // last good API body
let lastScore = null;
let timer = null;

watchOffline();

function showError(text, { retry = false, search = false, cls = "banner--error", role = "alert" } = {}) {
  err.className = `banner ${cls}`;
  err.setAttribute("role", role);
  errText.textContent = text;
  retryBtn.hidden = !retry;
  searchLink.hidden = !search;
  err.hidden = false;
}
const hideError = () => { err.hidden = true; };

function setBusy(on) { $("#score-card").setAttribute("aria-busy", String(on)); }

function reasonSign(text) {
  if (/^(Up|Opened .* above|Trading near today's high|Close to its 52-week high|Within .* of its 52-week high|Most analysts rate it Buy)/i.test(text)) return "+";
  if (/^(Down|Opened .* below|Trading near today's low|Close to its 52-week low|Within .* of its 52-week low|Most analysts rate it Sell)/i.test(text)) return "−";
  return "•";
}

function analystSentence(a) {
  const total = a.strongBuy + a.buy + a.hold + a.sell + a.strongSell;
  if (!total) return null;
  if ((a.strongBuy + a.buy) / total > 0.5) return "Most analysts rate it Buy.";
  if ((a.sell + a.strongSell) / total > 0.5) return "Most analysts rate it Sell.";
  return "Analysts are split.";
}

function newsList(root, items, limit, emptyText) {
  root.replaceChildren();
  const shown = (Array.isArray(items) ? items : []).filter((n) => n && n.headline && safeUrl(n.url)).slice(0, limit);
  if (!shown.length && emptyText) { root.append(h("li", { class: "t-footnote", text: emptyText })); return; }
  for (const n of shown) {
    const meta = [n.source, isNum(n.datetime) ? ago(n.datetime) : null].filter(Boolean).join(" · ");
    root.append(h("li", {}, h("a", { class: "news-item", href: safeUrl(n.url), target: "_blank", rel: "noopener noreferrer" },
      h("span", { class: "news-item__headline" }, n.headline, h("span", { class: "visually-hidden", text: " (opens in a new tab)" })),
      h("span", { class: "news-item__meta", text: meta }),
    )));
  }
}

function asofText(res, market) {
  const d = res.data;
  const when = dataTime(res) ?? (isNum(d.asOf) ? d.asOf * 1000 : null);
  if (market?.closed) return `Market closed. As of last close (${closeOf(lastClose(Date.now(), market.kind === "holiday"))}).`;
  const base = when ? `As of ${timeOf(when)}` : "";
  if (market?.kind === "pre" || market?.kind === "post") return `${market.text} ${base}`.trim();
  return base;
}

function render(res, market) {
  const d = res.data;
  const q = d.quote ?? {};
  current = d;
  const name = d.name || symbol;
  document.title = `${name} mood · Market Mood`;
  $("#stock-name").textContent = name;
  $("#stock-symbol").textContent = [d.symbol || symbol, d.exchange].filter(Boolean).join(" · ");

  // score
  const mood = d.mood;
  if (mood && isNum(mood.score)) {
    const score = Math.round(mood.score);
    const dial = $("#score");
    dial.style.setProperty("--score", String(score));
    dial.dataset.band = bandFor(score);
    dial.setAttribute("aria-valuenow", String(score));
    dial.setAttribute("aria-valuetext", `${score} out of 100, ${mood.verdict}`);
    $("#score-value").textContent = String(score);
    const verdict = $("#verdict");
    verdict.textContent = mood.verdict || BANDS[bandFor(score)];
    verdict.className = `verdict verdict--${bandFor(score)}`;
    $("#asof").textContent = asofText(res, market);
    const reasons = Array.isArray(mood.reasons) ? mood.reasons.filter((r) => typeof r === "string").slice(0, 4) : [];
    if (isNum(q.h) && q.h === q.l && !reasons.includes("No trading range yet today")) reasons.splice(3, 1, "No trading range yet today");
    const ul = $("#reasons");
    ul.replaceChildren(...reasons.map((r) => {
      const s = reasonSign(r);
      return h("li", {}, h("span", { class: `reasons__sign${s === "+" ? " reasons__sign--up" : s === "−" ? " reasons__sign--down" : ""}`, "aria-hidden": "true", text: s }), h("span", { text: r }));
    }));
    $("#reasons-block").hidden = reasons.length === 0;
    $("#score-content").hidden = false;
    $("#score-skeleton").hidden = true;
    if (lastScore !== null && lastScore !== score) announce(`Mood score ${score}, ${mood.verdict}.`);
    lastScore = score;
  } else {
    $("#score-content").hidden = true;
    $("#score-skeleton").hidden = true;
    showError(`No mood score for ${symbol} yet.`, { retry: true, cls: "banner--stale", role: "status" });
  }

  // price
  const cur = d.currency || "USD";
  if (isNum(q.c) && q.c > 0) {
    const t = trend(q.dp);
    const priceWords = cur === "USD"
      ? `${Math.floor(Math.round(q.c * 100) / 100)} dollars ${Math.round(q.c * 100) % 100} cents`
      : `${plain(q.c)} ${cur}`;
    const price = $("#price");
    price.replaceChildren(
      h("span", { class: "visually-hidden", text: `Price ${priceWords}${isNum(q.dp) ? `, ${words(q.dp)} today` : ""}` }),
      h("div", { "aria-hidden": "true" },
        h("span", { class: "t-title num", text: money(q.c, cur) }),
        isNum(q.d) && isNum(q.dp)
          ? h("p", { class: `change change--${t}`, id: "change" }, h("span", { class: "arrow", text: ARROW[t] }), `${signed(q.d, 2)} (${signed(q.dp, 1)}%)`)
          : null),
    );
    $("#price-card").hidden = false;
  }

  // today
  const today = $("#today-list");
  today.replaceChildren();
  if (isNum(q.h) && isNum(q.l)) {
    today.append(h("li", { text: q.h === q.l ? "No trading range yet today" : `Low ${plain(q.l)} · High ${plain(q.h)}` }));
  }
  if (isNum(q.o) && q.o > 0) today.append(h("li", { text: `Opened at ${plain(q.o)}` }));
  if (isNum(q.pc) && q.pc > 0) today.append(h("li", { text: `Yesterday closed at ${plain(q.pc)}` }));
  $("#today").hidden = today.children.length === 0;

  // 52 weeks
  const r52 = d.range52;
  if (r52 && isNum(r52.low) && isNum(r52.high)) {
    $("#range52-text").textContent = `Low ${plain(r52.low)} · High ${plain(r52.high)}`;
    $("#range52").hidden = false;
  } else $("#range52").hidden = true;

  // analysts
  const a = d.analysts;
  const parts = a && ["strongBuy", "buy", "hold", "sell", "strongSell"].every((k) => isNum(a[k]));
  const sentence = parts ? analystSentence(a) : null;
  if (sentence) {
    $("#analysts-counts").textContent = `${a.strongBuy} Strong Buy · ${a.buy} Buy · ${a.hold} Hold · ${a.sell} Sell · ${a.strongSell} Strong Sell`;
    $("#analysts-summary").textContent = sentence;
    const when = shortDate(a.period);
    $("#analysts-period").textContent = when ? `Updated ${when}` : "";
    $("#analysts-period").hidden = !when;
    $("#analysts").hidden = false;
  } else $("#analysts").hidden = true;

  // news
  newsList($("#news"), d.news, 5, `No recent news for ${d.symbol || symbol}.`);
  $("#news-card").hidden = false;

  syncToggle();
  $("#watch-toggle").hidden = false;
}

function syncToggle() {
  const on = loadWatchlist().some((i) => i.symbol === symbol);
  $("#watch-toggle").textContent = on ? "Remove from Watchlist" : "Add to Watchlist";
}
$("#watch-toggle").addEventListener("click", () => {
  const list = loadWatchlist();
  const name = current?.name || symbol;
  const at = list.findIndex((i) => i.symbol === symbol);
  if (at >= 0) { list.splice(at, 1); announce(`${name} removed from your watchlist.`); }
  else { list.push({ symbol, name }); announce(`${name} added to your watchlist.`); }
  saveWatchlist(list);
  syncToggle();
});

async function load({ quiet = false } = {}) {
  if (!symbol) {
    document.title = "Stock · Market Mood";
    $("#stock-name").textContent = "Stock";
    $("#score-card").hidden = true;
    showError(raw ? `Market Mood can't find "${raw.slice(0, 20)}". Search for the company instead.` : "Choose a stock to see its mood.", { search: true });
    return;
  }
  $("#stock-name").textContent = symbol;
  if (!quiet) {
    announce(`Loading ${symbol}.`);
    setBusy(true);
  }
  const [res, mres] = await Promise.all([getJson(`/api/stock/${encodeURIComponent(symbol)}`), getJson("/api/market")]);
  setBusy(false);
  const market = mres.ok ? marketLine(mres.data) : null;

  if (res.ok && res.data?.quote) {
    const time = dataTime(res);
    noteDataTime(time);
    const offlineHit = res.fromCache && !navigator.onLine;
    setForcedOffline(res.fromCache && navigator.onLine);
    hideError();
    render(res, market);
    if (res.fromCache && navigator.onLine) {
      showError(`Prices are busy right now. Showing data from ${time ? timeOf(time) : "earlier"}; try again in a minute.`, { retry: true, cls: "banner--stale", role: "status" });
    } else if (res.data.stale) {
      showError(`Prices are busy right now. Showing data from ${time ? timeOf(time) : "earlier"}; try again in a minute.`, { retry: true, cls: "banner--stale", role: "status" });
    }
    if (offlineHit) updateBanner();
    return;
  }
  if (quiet && current) return; // a failed background refresh leaves the last good data in place

  $("#score-skeleton").hidden = true;
  $("#score-card").hidden = !current;
  if (res.status === 404 || res.status === 400) {
    $("#stock-symbol").textContent = "";
    showError(`Market Mood can't find "${symbol}". Search for the company instead.`, { search: true });
  } else if (res.status === 503 && res.error === "rate_limited") {
    showError("Prices are busy right now. Try again in a minute.", { retry: true, cls: "banner--stale", role: "status" });
  } else if (res.network && !navigator.onLine) {
    updateBanner();
    showError("This stock isn't saved for offline use. Connect to the internet to see it.");
  } else {
    showError("Can't reach Market Mood. Check your connection and try again.", { retry: true });
  }
}

retryBtn.addEventListener("click", () => { announce("Loading."); load(); });
window.addEventListener("online", () => { load({ quiet: true }).then(() => announce("Back online. Prices updated.")); });
timer = setInterval(() => { if (!document.hidden && navigator.onLine && symbol) load({ quiet: true }); }, 60000);
load();
