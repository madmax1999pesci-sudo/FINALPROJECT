// Shared helpers for Market Mood pages (Pip). Upstream and user text is only ever written with
// textContent / createElement / append(string), never as markup (docs/04 rule 8).

export const DISCLAIMER = "For information only. Not financial advice."; // copied from src/shared/score.mjs (src/ is not served)

export const $ = (sel, root = document) => root.querySelector(sel);

/** Build an element. attrs: class, text, or any attribute. Children may be strings (text nodes) or nodes. */
export function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "text") e.textContent = v;
    else if (k === "class") e.className = v;
    else e.setAttribute(k, v === true ? "" : String(v));
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) e.append(kid);
  return e;
}

/** Only http(s) links from upstream data are ever put in href. */
export function safeUrl(u) {
  try {
    const url = new URL(u);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

// ---------- number and time formatting ----------
export function money(n, currency = "USD") {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(n);
  } catch {
    return new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" }).format(n);
  }
}
export const plain = (n) => new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
export const isNum = (x) => typeof x === "number" && Number.isFinite(x);
export const trend = (x) => (!isNum(x) || x === 0 ? "flat" : x > 0 ? "up" : "down");
export const ARROW = { up: "▲", down: "▼", flat: "■" };
export const signed = (x, digits) => `${x > 0 ? "+" : ""}${x.toFixed(digits)}`;
export const words = (x) => (trend(x) === "flat" ? "unchanged" : `${trend(x)} ${Math.abs(x).toFixed(1)} percent`);

const timeFmt = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const closeFmt = new Intl.DateTimeFormat(undefined, { weekday: "short", hour: "numeric", minute: "2-digit", timeZoneName: "short" });
const dayFmt = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
export const timeOf = (ms) => timeFmt.format(ms);
export const closeOf = (ms) => closeFmt.format(ms);

/** "2026-12-01" -> "Dec 1" without a time-zone shift. */
export function shortDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ""));
  return m ? dayFmt.format(new Date(+m[1], +m[2] - 1, +m[3])) : null;
}

const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
export function ago(sec, now = Date.now()) {
  const mins = Math.round((sec * 1000 - now) / 60000);
  if (Math.abs(mins) < 1) return rtf.format(0, "minute");
  if (Math.abs(mins) < 60) return rtf.format(mins, "minute");
  const hrs = Math.round(mins / 60);
  if (Math.abs(hrs) < 48) return rtf.format(hrs, "hour");
  return rtf.format(Math.round(hrs / 24), "day");
}

// ---------- verdicts (docs/01) ----------
export function bandFor(score) {
  return score >= 80 ? "strong" : score >= 60 ? "good" : score >= 40 ? "flat" : score >= 20 ? "weak" : "rough";
}

// ---------- market status wording (docs/ux-flows.md 0.5) ----------
function etParts(ms) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York", year: "numeric", month: "numeric", day: "numeric",
    weekday: "short", hour: "numeric", hourCycle: "h23",
  }).formatToParts(ms);
  const get = (t) => parts.find((p) => p.type === t)?.value;
  return { y: +get("year"), m: +get("month"), d: +get("day"), wd: get("weekday"), hour: +get("hour") };
}

/** Most recent 4:00 PM New York weekday close at or before `now` (only today's holiday is known, so earlier holidays are not skipped). */
export function lastClose(now = Date.now(), holidayToday = false) {
  for (let i = 0; i < 8; i++) {
    const p = etParts(now - i * 86400000);
    if (p.wd === "Sat" || p.wd === "Sun") continue;
    if (i === 0 && (holidayToday || p.hour < 16)) continue;
    for (const off of [4, 5]) {
      const c = Date.UTC(p.y, p.m - 1, p.d, 16 + off);
      if (etParts(c).hour === 16) return c;
    }
  }
  return now;
}

/** { kind: open|pre|post|closed|holiday, text } from GET /api/market. */
export function marketLine(m, now = Date.now()) {
  if (!m) return null;
  if (m.holiday) {
    return { kind: "holiday", closed: true, text: `Market closed for ${m.holiday}. Score as of the last close (${closeOf(lastClose(now, true))}).` };
  }
  if (m.session === "pre-market") return { kind: "pre", closed: false, text: "Pre-market. Regular trading starts at 9:30 AM ET." };
  if (m.session === "post-market") return { kind: "post", closed: false, text: "After hours. Regular trading ended at 4:00 PM ET." };
  if (m.isOpen || m.session === "regular") return { kind: "open", closed: false, text: "Market open." };
  return { kind: "closed", closed: true, text: `Market closed. Score as of the last close (${closeOf(lastClose(now))}).` };
}
