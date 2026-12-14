// Watchlist page (docs/ux-flows.md section 1).
import { announce, noteDataTime, setForcedOffline, updateBanner, watchOffline } from "./nav.mjs";
import { $, h, money, isNum, trend, ARROW, signed, words, timeOf, marketLine, bandFor } from "./util.mjs";
import { getJson, dataTime } from "./api.mjs";
import { loadWatchlist, saveWatchlist, storageWorks } from "./store.mjs";
import { initInstall } from "./install.mjs";

const list = $("#watchlist");
const input = $("#search-input");
let items = loadWatchlist();
let market = null;
let undo = null; // { item, index, timer }

if (!storageWorks()) $("#storage-note").hidden = false;
watchOffline();

// ---------------- watchlist rows ----------------
function rowFor(item) {
  const remove = h("button", { class: "btn btn--secondary stock-row__remove remove-button", type: "button", "aria-label": `Remove ${item.symbol}`, text: "Remove" });
  remove.addEventListener("click", () => removeItem(item.symbol));
  const link = h("a", { class: "stock-row grow", href: `stock.html?symbol=${encodeURIComponent(item.symbol)}` });
  const li = h("li", { class: "row", "data-symbol": item.symbol }, link, h("div", { class: "row row-actions" }, remove));
  fillLoading(link, item);
  return li;
}
const rowEl = (symbol) => [...list.children].find((li) => li.dataset.symbol === symbol);

function fillLoading(link, item) {
  link.replaceChildren(
    h("div", {}, h("div", { class: "stock-row__symbol", text: item.symbol }), h("span", { class: "skeleton skeleton--line", "aria-hidden": "true" })),
  );
  link.removeAttribute("aria-label");
}

function fillRow(li, item, res) {
  const link = li.querySelector("a.stock-row");
  const actions = li.querySelector(".row-actions");
  actions.querySelector(".retry-row")?.remove();
  const d = res.data;
  if (!res.ok || !d?.quote) {
    link.replaceChildren(
      h("div", {}, h("div", { class: "stock-row__symbol", text: item.symbol }), h("div", { class: "stock-row__name", text: `Can't load ${item.symbol} right now.` })),
    );
    link.removeAttribute("aria-label");
    const retry = h("button", { class: "btn btn--secondary retry-row", type: "button", text: "Try Again" });
    retry.addEventListener("click", () => { announce("Loading."); loadOne(item, true); });
    actions.prepend(retry);
    return;
  }
  const name = d.name || item.name;
  if (name !== item.name) { item.name = name; saveWatchlist(items); }
  const q = d.quote;
  const dp = isNum(q.dp) ? q.dp : 0;
  const t = trend(dp);
  const mood = d.mood;
  const when = market?.closed ? "As of last close" : dataTime(res) ? `As of ${timeOf(dataTime(res))}` : "";
  const left = h("div", {},
    h("div", { class: "stock-row__symbol", text: item.symbol }),
    h("div", { class: "stock-row__name", text: name }),
    mood ? h("div", { class: "stock-row__name", text: `Mood ${mood.score} · ${mood.verdict}` }) : null,
    when ? h("div", { class: "t-caption", text: when }) : null,
  );
  const end = h("div", { class: "stock-row__end" },
    h("span", { class: "stock-row__price", text: money(q.c, d.currency || "USD") }),
    h("span", { class: `chip change change--${t}` }, h("span", { class: "arrow", "aria-hidden": "true", text: ARROW[t] }), `${signed(dp, 1)}%`),
  );
  link.replaceChildren(left, end);
  link.setAttribute("aria-label", `${name}, ${item.symbol}${mood ? `, mood ${mood.score}, ${mood.verdict}` : ""}, ${words(dp)}`);
  if (mood) link.dataset.band = bandFor(mood.score);
}

let notices = { rate: false, cachedAt: null, anyOk: false };
async function loadOne(item, announceDone = false) {
  const li = rowEl(item.symbol);
  if (!li) return null;
  const res = await getJson(`/api/stock/${encodeURIComponent(item.symbol)}`);
  const li2 = rowEl(item.symbol);
  if (li2) fillRow(li2, item, res);
  if (res.ok) {
    notices.anyOk = true;
    noteDataTime(dataTime(res));
    if (res.fromCache) notices.cachedAt = Math.max(notices.cachedAt ?? 0, dataTime(res) ?? 0);
  }
  if (res.status === 503 && res.error === "rate_limited") notices.rate = true;
  if (res.network && navigator.onLine) setForcedOffline(true);
  if (announceDone) announce(res.ok ? `${item.symbol} updated.` : `Can't load ${item.symbol} right now.`);
  return res;
}

async function loadAll(announceDone = false) {
  notices = { rate: false, cachedAt: null, anyOk: false };
  list.setAttribute("aria-busy", "true");
  const marketP = getJson("/api/market").then((r) => { market = r.ok ? marketLine(r.data) : market; });
  await marketP;
  const queue = [...items];
  const worker = async () => { for (let it; (it = queue.shift()); ) await loadOne(it); };
  await Promise.all([worker(), worker(), worker()]);
  list.removeAttribute("aria-busy");
  const notice = $("#list-notice");
  if (notices.rate) {
    $("#list-notice-text").textContent = notices.cachedAt
      ? `Prices are busy right now. Showing data from ${timeOf(notices.cachedAt)}; try again in a minute.`
      : "Prices are busy right now. Try again in a minute.";
    notice.hidden = false;
  } else {
    notice.hidden = true;
  }
  if (navigator.onLine && notices.anyOk && !notices.rate) setForcedOffline(false);
  updateBanner();
  if (announceDone) announce("Back online. Prices updated.");
}
$("#list-retry").addEventListener("click", () => { announce("Loading your watchlist."); loadAll(); });

function renderList() {
  list.replaceChildren(...items.map(rowFor));
  syncVisibility();
}
function syncVisibility() {
  const empty = items.length === 0;
  list.hidden = empty;
  $("#disclaimer").hidden = empty;
  $("#empty-state").hidden = !empty;
}

// ---------------- add / remove / undo ----------------
function addItem(result) {
  const symbol = result.symbol;
  const name = result.description || symbol;
  if (items.some((i) => i.symbol === symbol)) {
    announce(`${name} is already on your watchlist.`);
    return;
  }
  const item = { symbol, name };
  items.push(item);
  saveWatchlist(items);
  list.append(rowFor(item));
  syncVisibility();
  clearSearch();
  input.value = "";
  announce(`${name} added to your watchlist.`);
  input.focus();
  loadOne(item);
}

function removeItem(symbol) {
  const index = items.findIndex((i) => i.symbol === symbol);
  if (index < 0) return;
  const [item] = items.splice(index, 1);
  saveWatchlist(items);
  const li = rowEl(symbol);
  const next = li?.nextElementSibling?.querySelector("a") ?? null;
  li?.remove();
  syncVisibility();
  if (undo) clearTimeout(undo.timer);
  undo = { item, index, timer: setTimeout(hideUndo, 6000) };
  $("#undo-text").textContent = `${item.name} removed.`;
  $("#undo-area").hidden = false;
  announce(`${item.name} removed.`);
  (next ?? (items.length ? list.querySelector("a") : null) ?? input).focus();
}
function hideUndo() {
  if (undo) clearTimeout(undo.timer);
  undo = null;
  $("#undo-area").hidden = true;
}
$("#undo-remove").addEventListener("click", () => {
  if (!undo) return;
  const { item, index } = undo;
  hideUndo();
  items.splice(Math.min(index, items.length), 0, item);
  saveWatchlist(items);
  const li = rowFor(item);
  list.insertBefore(li, list.children[index] ?? null);
  syncVisibility();
  announce(`${item.name} restored to your watchlist.`);
  li.querySelector("a").focus();
  loadOne(item);
});

// ---------------- search ----------------
const results = $("#search-results");
const message = $("#search-message");
const errorBox = $("#search-error");
let timer = null;
let ctrl = null;

function clearSearch() {
  ctrl?.abort();
  clearTimeout(timer);
  results.replaceChildren();
  results.hidden = true;
  message.hidden = true;
  errorBox.hidden = true;
}

function resultRow(r) {
  const name = r.description || r.symbol;
  const has = items.some((i) => i.symbol === r.symbol);
  const left = h("div", {}, h("div", { class: "stock-row__symbol", text: r.symbol }), h("div", { class: "stock-row__name", text: name }));
  let right;
  if (has) {
    right = h("span", { class: "t-footnote", text: "On your watchlist" });
  } else {
    right = h("button", { class: "btn btn--secondary add-button", type: "button", "aria-label": `Add ${name} to watchlist`, text: `Add ${r.symbol}` });
    right.addEventListener("click", () => addItem(r));
  }
  return h("li", { "data-symbol": r.symbol }, h("div", { class: "stock-row" }, left, right));
}

async function runSearch() {
  const q = input.value.trim();
  clearSearch();
  if (q.length < 2) return;
  ctrl = new AbortController();
  let res;
  try {
    res = await getJson(`/api/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
  } catch {
    return; // superseded by a newer search
  }
  if (!res.ok || !Array.isArray(res.data?.results)) {
    errorBox.replaceChildren(
      h("span", { class: "grow", text: "Search isn't working right now. Check your connection and try again." }),
    );
    const retry = h("button", { class: "btn btn--secondary", type: "button", text: "Try Again" });
    retry.addEventListener("click", () => { announce("Loading."); runSearch(); });
    errorBox.append(retry);
    errorBox.hidden = false;
    return;
  }
  const found = res.data.results.filter((r) => typeof r?.symbol === "string" && r.symbol).slice(0, 8);
  if (!found.length) {
    message.textContent = `No stocks match "${q}". Check the spelling or try the company name.`;
    message.hidden = false;
    announce("No results.");
    return;
  }
  results.replaceChildren(...found.map(resultRow));
  results.hidden = false;
  announce(`${found.length} ${found.length === 1 ? "result" : "results"}.`);
}

input.addEventListener("input", () => {
  clearTimeout(timer);
  if (input.value.trim().length < 2) { clearSearch(); return; }
  timer = setTimeout(runSearch, 300);
});
$("#search-form").addEventListener("submit", (e) => { e.preventDefault(); runSearch(); });
$("#empty-search").addEventListener("click", () => input.focus());

// ---------------- start ----------------
renderList();
initInstall({ onDismiss: () => input.focus() });
if (items.length) {
  announce("Loading your watchlist.");
  loadAll();
}
window.addEventListener("online", () => { if (items.length) loadAll(true); });
document.addEventListener("visibilitychange", () => { if (!document.hidden && navigator.onLine && items.length) loadAll(); });
if (location.hash === "#search-input" || location.hash === "#search") input.focus(); // stock.html links to #search-input
