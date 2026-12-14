// localStorage wrappers. Everything is try/catch: private mode and quota errors must not break the page.
const KEY = "mm.watchlist";
const SYMBOL = /^[A-Z0-9.\-^]{1,15}$/;
let memory = [];
let ok = true;

export function loadWatchlist() {
  try {
    const raw = localStorage.getItem(KEY);
    ok = true;
    const list = raw ? JSON.parse(raw) : [];
    const out = [];
    for (const it of Array.isArray(list) ? list : []) {
      const symbol = typeof it === "string" ? it : it?.symbol;
      if (typeof symbol !== "string" || !SYMBOL.test(symbol) || out.some((o) => o.symbol === symbol)) continue;
      out.push({ symbol, name: typeof it?.name === "string" ? it.name.slice(0, 120) : symbol });
    }
    memory = out;
    return out;
  } catch {
    ok = false;
    return memory;
  }
}
export function saveWatchlist(list) {
  memory = list;
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
    ok = true;
  } catch {
    ok = false;
  }
  return ok;
}
export const storageWorks = () => {
  try {
    localStorage.setItem("mm.probe", "1");
    localStorage.removeItem("mm.probe");
    return true;
  } catch {
    return false;
  }
};
export const isValidSymbol = (s) => typeof s === "string" && SYMBOL.test(s);

export function getFlag(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
export function setFlag(key, value) {
  try { localStorage.setItem(key, String(value)); } catch { /* ignore */ }
}
