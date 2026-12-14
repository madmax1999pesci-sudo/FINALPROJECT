// Agent Console page (docs/ux-flows.md section 4; docs/04; api-contracts.md).
// - Access: getSession() first; signed out shows a Sign In button (no automatic redirect).
// - Every /api/agents* call sends the Bearer token; the server (requireSuperAdmin) is the security.
// - Agent replies, summaries, paths and diffs are untrusted: only textContent, never HTML parsing.
// - Approve sends exactly { proposalId } and nothing else (decision D16).
import { getSession, getClient, signOut } from "./auth.mjs";
import "./nav.mjs"; // shared chrome (Pip): tab state, header links, service worker

const $ = (id) => document.getElementById(id);
const LOGIN = "login.html?next=agents.html"; // login.mjs allow-lists next exactly
const MAX_CHARS = 8000;
const COUNTER_AT = 7500;
const REPO_COMMITS = "https://github.com/madmax1999pesci-sudo/FINALPROJECT/commits/main";

/** Creates an element; text is always set with textContent. */
function el(tag, { cls, text, attrs } = {}, children = []) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  for (const [k, v] of Object.entries(attrs ?? {})) n.setAttribute(k, v);
  for (const c of children) n.append(c);
  return n;
}
const announce = (msg) => { $("status").textContent = ""; setTimeout(() => { $("status").textContent = msg; }, 50); };
const plural = (n, one, many) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

// ---------- API ----------
/** Calls an /api/agents* route with the current access token. Never throws. */
async function api(path, body) {
  let session;
  try {
    session = await getSession();
  } catch {
    return { status: 0, data: null, network: true };
  }
  if (!session?.access_token) return { status: 401, data: { error: "unauthorized" }, noSession: true };
  try {
    const res = await fetch(path, {
      method: body ? "POST" : "GET",
      headers: { Authorization: `Bearer ${session.access_token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      credentials: "same-origin",
      signal: AbortSignal.timeout(35_000),
    });
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    return { status: res.status, data, retryAfter: res.headers.get("retry-after") };
  } catch {
    return { status: 0, data: null, network: true };
  }
}

async function clearLocalSession() {
  try { (await getClient()).auth.signOut({ scope: "local" }); } catch { /* best effort */ }
}

// ---------- Views ----------
const state = { agents: [], agent: null, history: [], proposal: null, card: null, busy: false };

function show(view) {
  $("checking").hidden = view !== "checking";
  $("access-state").hidden = view !== "access";
  $("list-view").hidden = view !== "list";
  $("chat-view").hidden = view !== "chat";
  $("sign-out").hidden = !(view === "list" || view === "chat");
}

const ACCESS = {
  signedOut: { h: "Sign in to use agents.", b: "Agents can change this app, so they're only for the owner.", link: ["Sign In", LOGIN] },
  forbidden: { h: "This page is for the site owner.", b: "This account can't use agents. Ask the app owner for access.", link: ["Back to Watchlist", "index.html"], signOut: true },
  expired: { h: "Your session has ended.", b: "Sign in again to keep using agents.", link: ["Sign In", LOGIN] },
  disabled: { h: "Agents are paused.", b: "The owner has turned agents off. Try again later, or turn them back on in Netlify.", retry: true },
  authDown: { h: "Sign-in is busy right now. Try again in a minute.", b: "", retry: true },
  notSetUp: { h: "Agents aren't set up yet. The owner needs to check the sign-in settings in Netlify.", b: "" },
  network: { h: "Can't reach Market Mood. Check your connection and try again.", b: "", retry: true },
  offline: { h: "Agents need an internet connection.", b: "" },
  busy: { h: "Agents are busy right now. Try again in a minute.", b: "", retry: true },
};

function showAccess(key) {
  const s = ACCESS[key];
  $("access-heading").textContent = s.h;
  $("access-body").textContent = s.b;
  $("access-body").hidden = !s.b;
  const link = $("access-action");
  link.hidden = !s.link;
  if (s.link) { link.textContent = s.link[0]; link.setAttribute("href", s.link[1]); }
  $("access-retry").hidden = !s.retry;
  $("access-signout").hidden = !s.signOut;
  show("access");
  $("access-heading").focus();
}

/** Maps a failed response to an access state. Returns true when handled. */
async function handleAccessError(r) {
  if (r.network) { showAccess(navigator.onLine === false ? "offline" : "network"); return true; }
  if (r.status === 401) {
    if (!r.noSession) await clearLocalSession();
    showAccess(r.noSession ? "signedOut" : "expired");
    return true;
  }
  if (r.status === 403) { showAccess("forbidden"); return true; }
  if (r.status === 503 && r.data?.error === "agents_disabled") { showAccess("disabled"); return true; }
  if (r.status === 503 && r.data?.error === "auth_unavailable") { showAccess("authDown"); return true; }
  if (r.status === 500) { showAccess("notSetUp"); return true; }
  return false;
}

// ---------- Access check + list ----------
async function start() {
  if (navigator.onLine === false) { showAccess("offline"); return; }
  show("checking");
  announce("Checking your access.");
  let session;
  try {
    session = await getSession();
  } catch (e) {
    showAccess(e instanceof TypeError ? "network" : "notSetUp");
    return;
  }
  if (!session?.access_token) { showAccess("signedOut"); return; }
  const r = await api("/api/agents");
  if (r.status !== 200 || !Array.isArray(r.data?.agents)) {
    if (!(await handleAccessError(r))) showAccess("busy");
    return;
  }
  state.agents = r.data.agents;
  renderList();
  show("list");
  $("page-title").focus();
}

function renderList() {
  const list = $("agent-list");
  list.replaceChildren();
  $("agent-list-empty").hidden = state.agents.length > 0;
  for (const a of state.agents) {
    const persona = String(a.persona || a.name);
    // No aria-label: the accessible name is the visible text (WCAG 2.5.3 Label in Name, axe label-content-name-mismatch).
    const btn = el("button", { cls: "card agent-card", attrs: { type: "button", "data-agent": String(a.name) } }, [
      el("span", { cls: "visually-hidden", text: "Chat with " }),
      el("span", { cls: "t-headline", text: persona }),
      el("span", { cls: "t-body", text: String(a.description ?? "") }),
      el("span", { cls: "t-footnote", text: `Model: ${a.model}` }),
      el("span", { cls: "t-footnote", text: String(a.knowledge ?? "") }),
    ]);
    btn.addEventListener("click", () => openChat(a));
    list.append(el("li", {}, [btn]));
  }
}

// ---------- Chat ----------
function openChat(agent) {
  state.agent = agent;
  state.history = [];
  state.proposal = null;
  const persona = agent.persona || agent.name;
  $("chat-title").textContent = persona;
  $("chat-role").textContent = agent.description ?? "";
  $("composer-label").textContent = `Message ${persona}`;
  $("chat-empty").textContent = `Ask ${persona} for a change, like "Make the Watchlist heading bigger."`;
  $("chat-empty").hidden = false;
  $("transcript").replaceChildren();
  $("chat-error").hidden = true;
  $("composer-input").value = "";
  updateCounter();
  show("chat");
  $("chat-title").focus();
}

function backToList() {
  const name = state.agent?.name;
  show("list");
  const card = [...document.querySelectorAll(".agent-card")].find((c) => c.dataset.agent === name);
  (card ?? $("page-title")).focus();
}

function bubble(role, text) {
  const persona = state.agent?.persona || state.agent?.name || "Agent";
  const who = role === "user"
    ? el("span", { cls: "bubble__who visually-hidden", text: "You:" })
    : el("span", { cls: "bubble__who", text: `${persona}:` });
  return el("div", { cls: `bubble bubble--${role === "user" ? "user" : "agent"}` }, [who, el("span", { text })]);
}

function updateCounter() {
  const left = MAX_CHARS - $("composer-input").value.length;
  const c = $("char-count");
  c.hidden = $("composer-input").value.length < COUNTER_AT;
  c.textContent = `${left.toLocaleString("en-US")} characters left.`;
}

function chatError(msg) {
  const e = $("chat-error");
  e.textContent = msg;
  e.hidden = false;
}

function retryMinutes(h) {
  const s = Number(h);
  return Number.isFinite(s) && s > 0 ? `Try again in ${plural(Math.ceil(s / 60), "minute", "minutes")}.` : "Try again later.";
}

async function send() {
  if (state.busy) return;
  const input = $("composer-input");
  const text = input.value;
  if (!text.trim()) return;
  if (text.length > MAX_CHARS) { chatError("That message couldn't be sent. Shorten it to 8,000 characters or fewer and try again."); return; }
  const persona = state.agent.persona || state.agent.name;
  $("chat-error").hidden = true;
  $("chat-empty").hidden = true;

  // Keep at most 40 alternating messages, starting with a user message (server rule).
  const messages = [...state.history, { role: "user", content: text }];
  while (messages.length > 39 || messages[0].role !== "user") messages.shift();

  const userBubble = bubble("user", text);
  const working = el("div", { cls: "bubble bubble--agent", attrs: { "aria-busy": "true", role: "status" } }, [
    el("span", { text: `${persona} is working...` }),
  ]);
  const slow = setTimeout(() => working.append(el("span", { cls: "t-footnote", text: " Still working. Replies can take up to 25 seconds." })), 15_000);
  $("transcript").append(userBubble, working);
  input.value = "";
  updateCounter();
  state.busy = true;
  $("send-button").disabled = true;

  const r = await api("/api/agents/chat", { agent: state.agent.name, messages });

  clearTimeout(slow);
  working.remove();
  state.busy = false;
  $("send-button").disabled = false;

  if (r.status === 200 && r.data && typeof r.data === "object") {
    const reply = typeof r.data.reply === "string" ? r.data.reply : "";
    const p = r.data.proposal && typeof r.data.proposal === "object" ? r.data.proposal : null;
    state.history = [...messages, { role: "assistant", content: reply.trim() || (p ? `(Proposed a change: ${String(p.summary ?? "")})` : "(No reply.)") }];
    if (reply) $("transcript").append(bubble("assistant", reply));
    if (p && typeof p.id === "string") appendProposal(p);
    return;
  }

  // Failed: remove the echo and give the draft back so nothing is lost.
  userBubble.remove();
  input.value = text;
  updateCounter();
  const err = r.data?.error;
  if (r.status === 401 || r.status === 403) { await handleAccessError(r); return; }
  if (r.status === 400) chatError("That message couldn't be sent. Shorten it to 8,000 characters or fewer and try again.");
  else if (r.status === 429) chatError(`You've reached the chat limit of 30 messages an hour. ${retryMinutes(r.retryAfter)}`);
  else if (r.status === 503 && err === "agents_disabled") chatError("Agents are paused. The owner has turned them off.");
  else if (r.status === 503 && err === "auth_unavailable") chatError("Sign-in is busy right now. Try again in a minute.");
  else if (r.status === 500) chatError("Agents aren't set up yet. The owner needs to check the settings in Netlify.");
  else if (r.status === 503) chatError("Agents are busy right now. Try again in a minute.");
  else chatError("The reply didn't arrive. Check your connection and press Send to try again.");
  input.focus();
}

// ---------- Proposal card ----------
function appendProposal(p) {
  const old = document.getElementById("proposal-card");
  if (old) { old.removeAttribute("id"); old.querySelector("#review-button")?.removeAttribute("id"); }
  const files = Array.isArray(p.files) ? p.files : [];
  const heading = el("h3", { cls: "t-headline", text: "Proposed change", attrs: { tabindex: "-1" } });
  const review = el("button", { cls: "btn btn--primary", text: "Review Changes", attrs: { type: "button", id: "review-button" } });
  const actions = el("div", { cls: "proposal__actions" }, [review]);
  const status = el("p", { cls: "t-body", text: "Nothing is changed yet." });
  const card = el("div", { cls: "proposal", attrs: { id: "proposal-card", role: "group", "aria-label": "Proposed change" } }, [
    heading,
    el("p", { cls: "t-body", text: String(p.summary ?? "") }),
    el("p", { cls: "t-body", text: `Changes ${plural(files.length, "file", "files")}:` }),
    el("ul", {}, files.map((f) => el("li", { cls: "t-footnote", text: `${String(f.path)}, ${plural(Number(f.bytes) || 0, "byte", "bytes")}` }))),
    status,
    actions,
  ]);
  const entry = { p, card, heading, review, actions, status, receivedAt: Date.now() };
  review.addEventListener("click", () => openReview(entry));
  $("transcript").append(card);
}

function expired(entry) {
  const exp = Number(entry.p.expiresAt);
  return Date.now() > (Number.isFinite(exp) ? exp : entry.receivedAt + 24 * 3600_000);
}

function finishCard(entry, text) {
  entry.status.textContent = text;
  entry.actions.remove();
}

// ---------- Review sheet ----------
/** Splits a unified diff into Map(path -> body lines). File headers: "diff --git" and/or a "--- " + "+++ b/<path>" pair. */
function splitDiff(diff) {
  const files = new Map();
  const lines = String(diff ?? "").split("\n");
  let cur = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const git = /^diff --git a\/(\S+) b\//.exec(line);
    if (git) { cur = files.get(git[1]) ?? []; files.set(git[1], cur); continue; }
    if (line.startsWith("--- ") && (lines[i + 1] ?? "").startsWith("+++ ")) {
      const m = /^\+\+\+ b\/(\S+)/.exec(lines[i + 1]);
      if (m) { cur = files.get(m[1]) ?? []; files.set(m[1], cur); }
      i++;
      continue;
    }
    if (cur && line !== "") cur.push(line);
  }
  return files;
}

/** One line per span. The +/- sign is real text (visually hidden; CSS draws the visible sign), so it is never colour-only. */
function diffView(path, lines) {
  const pre = el("pre", { cls: "diff", attrs: { tabindex: "0", "aria-label": `Changes to ${path}` } });
  if (lines.length === 0) pre.append(el("span", { cls: "diff__line diff__line--ctx", text: "No line changes to show." }));
  for (const line of lines) {
    let kind = "ctx", sign = "", text = line.startsWith(" ") ? line.slice(1) : line;
    if (line.startsWith("+")) { kind = "add"; sign = "+"; text = line.slice(1); }
    else if (line.startsWith("-")) { kind = "del"; sign = "-"; text = line.slice(1); }
    const row = el("span", { cls: `diff__line diff__line--${kind}` });
    if (sign) row.append(el("span", { cls: "visually-hidden", text: sign }));
    row.append(document.createTextNode(text));
    pre.append(row);
  }
  return pre;
}

function openReview(entry) {
  if (expired(entry)) {
    const persona = state.agent?.persona || "the agent";
    finishCard(entry, `This proposal has expired. Ask ${persona} to propose it again.`);
    entry.heading.focus();
    return;
  }
  state.proposal = entry;
  const p = entry.p;
  const files = Array.isArray(p.files) ? p.files : [];
  const persona = state.agent?.persona || state.agent?.name;
  $("review-summary").textContent = `${persona} proposes changes to ${plural(files.length, "file", "files")}.`;
  const byPath = splitDiff(p.diff);
  $("review-files").replaceChildren(...files.map((f) => el("section", { cls: "stack" }, [
    el("h3", { cls: "diff__file", text: String(f.path) }),
    el("p", { cls: "t-footnote", text: `${plural(Number(f.additions) || 0, "line", "lines")} added, ${plural(Number(f.deletions) || 0, "line", "lines")} removed` }),
    diffView(String(f.path), byPath.get(String(f.path)) ?? []),
  ])));
  $("review-sheet").showModal();
  $("review-title").setAttribute("tabindex", "-1");
  $("review-title").focus();
}

function closeReview({ focusTo } = {}) {
  if ($("review-sheet").open) $("review-sheet").close();
  (focusTo ?? state.proposal?.review)?.focus();
}

// ---------- Confirm + approve ----------
function resetConfirm() {
  const n = state.proposal?.p.files?.length ?? 0;
  $("confirm-title").textContent = `Commit ${plural(n, "file", "files")} to main?`;
  $("confirm-content").hidden = false;
  $("result")?.remove();
  $("approve-error").hidden = true;
  $("approve-error-paths").replaceChildren();
  $("approve-error-link").hidden = true;
  for (const id of ["confirm-retry", "confirm-signin"]) $(id).hidden = true;
  $("confirm-commit").hidden = false;
  $("confirm-commit").disabled = false;
  $("confirm-cancel").disabled = false;
  $("confirm-cancel").textContent = "Cancel";
  $("confirm-commit").textContent = "Commit";
}

function openConfirm() {
  resetConfirm();
  $("confirm-dialog").showModal();
  $("confirm-cancel").focus();
}

function approveError(text, { retry = false, signIn = false, paths = null, link = false } = {}) {
  $("approve-error-text").textContent = text;
  $("approve-error-paths").replaceChildren(...(paths ?? []).map((p) => el("li", { text: String(p) })));
  $("approve-error-link").hidden = !link;
  if (link) $("approve-error-link").href = REPO_COMMITS;
  $("approve-error").hidden = false;
  $("confirm-commit").hidden = true;
  $("confirm-retry").hidden = !retry;
  $("confirm-signin").hidden = !signIn;
  $("confirm-cancel").disabled = false;
  $("confirm-cancel").textContent = "Close";
  (retry ? $("confirm-retry") : signIn ? $("confirm-signin") : $("confirm-cancel")).focus();
}

let committing = false;
async function commit() {
  const entry = state.proposal;
  if (!entry || committing) return;
  committing = true;
  $("confirm-commit").disabled = true;
  $("confirm-cancel").disabled = true;
  $("confirm-commit").textContent = "Committing...";
  $("approve-error").hidden = true;
  announce("Committing.");
  // Exactly { proposalId }: no paths or contents ever go to Approve.
  const r = await api("/api/agents/approve", { proposalId: entry.p.id });
  committing = false;
  $("confirm-commit").textContent = "Commit";

  const persona = state.agent?.persona || "the agent";
  const err = r.data?.error;
  if (r.status === 200 && typeof r.data?.commitSha === "string") {
    const short = r.data.commitSha.slice(0, 7);
    $("confirm-content").hidden = true;
    const url = String(r.data.url ?? "");
    const done = el("button", { cls: "btn btn--primary", text: "Done", attrs: { type: "button", id: "result-done" } });
    done.addEventListener("click", resultDone);
    const actions = el("div", { cls: "dialog__actions" });
    if (/^https:\/\/github\.com\//.test(url)) actions.append(el("a", { cls: "btn btn--secondary", text: "View on GitHub", attrs: { id: "github-link", href: url, rel: "noopener" } }));
    actions.append(done);
    $("confirm-dialog").append(el("div", { attrs: { id: "result", role: "status" } }, [
      el("h2", { cls: "t-title", text: `Committed ${short}.`, attrs: { id: "result-heading", tabindex: "-1" } }),
      el("p", { cls: "t-body", text: "Deploy starting. The live app updates in about a minute." }),
      actions,
    ]));
    $("result-heading").focus();
    finishCard(entry, "Committed.");
    const record = el("div", { cls: "bubble bubble--agent", attrs: { role: "status" } }, [
      el("span", { text: `Committed ${short}. Deploy starting. The live app updates in about a minute.` }),
    ]);
    $("transcript").append(record);
    return;
  }
  if (r.status === 403) { $("confirm-dialog").close(); await handleAccessError(r); return; }
  if (r.status === 401) {
    if (!r.noSession) await clearLocalSession();
    approveError(`Your session has ended. Nothing was changed. Sign in again and ask ${persona} to propose it again.`, { signIn: true });
    return;
  }
  if (r.status === 404) { finishCard(entry, `This proposal is no longer available. Ask ${persona} to propose it again.`); return approveError(`This proposal is no longer available. Ask ${persona} to propose it again.`); }
  if (r.status === 409) return approveError(`The main branch changed after this proposal was made. Nothing was changed. Try again, or ask ${persona} to propose it again.`, { retry: true });
  if (r.status === 422 && err === "invalid_paths") return approveError(`This proposal changes files agents may not edit. Ask ${persona} for a different change.`, { paths: Array.isArray(r.data?.paths) ? r.data.paths : [] });
  if (r.status === 422) return approveError(`This proposal didn't pass the safety check. Ask ${persona} to propose it again.`);
  if (r.status === 429) return approveError("You've reached the limit of 10 approvals a day. Try again tomorrow.");
  if (r.status === 502) return approveError("GitHub didn't accept the commit. Nothing was changed. Try again in a minute.", { retry: true });
  if (r.status === 503 && err === "agents_disabled") return approveError("Agents are paused. Nothing was changed.");
  if (r.status === 503 && err === "auth_unavailable") return approveError("Sign-in is busy right now. Nothing was changed. Try again in a minute.", { retry: true });
  if (r.status === 503) return approveError("Agents are busy right now. Nothing was changed. Try again in a minute.", { retry: true });
  if (r.status === 500) return approveError("Agents aren't set up yet. Nothing was changed. The owner needs to check the settings in Netlify.");
  if (r.status === 400) return approveError(`This proposal can't be approved. Ask ${persona} to propose it again.`);
  // Network failure, timeout, 504 github_timeout: the commit may or may not exist.
  return approveError("The request didn't finish, so the change may or may not have been committed. Check GitHub before trying again.", { link: true });
}

function closeConfirm() {
  if (committing) return;
  $("confirm-dialog").close();
  const entry = state.proposal;
  if ($("result") || !entry?.card.contains(entry.review)) {
    (entry?.heading ?? $("composer-input")).focus();
  } else {
    $("approve-button").focus();
  }
}

// ---------- Wiring ----------
function wire() {
  $("back-to-agents").addEventListener("click", backToList);
  $("composer-form").addEventListener("submit", (e) => { e.preventDefault(); send(); });
  $("composer-input").addEventListener("input", updateCounter);
  $("composer-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(); }
  });
  $("sign-out").addEventListener("click", doSignOut);
  $("access-signout").addEventListener("click", doSignOut);

  $("close-review").addEventListener("click", () => closeReview());
  $("review-sheet").addEventListener("close", () => { if (!$("confirm-dialog").open) state.proposal?.review?.focus(); });
  $("discard-button").addEventListener("click", () => {
    const entry = state.proposal;
    closeReview({ focusTo: entry?.heading });
    if (entry) { finishCard(entry, "Discarded. Nothing was changed."); entry.heading.focus(); }
  });
  $("approve-button").addEventListener("click", openConfirm);

  $("confirm-cancel").addEventListener("click", closeConfirm);
  $("confirm-commit").addEventListener("click", commit);
  $("confirm-retry").addEventListener("click", () => { resetConfirm(); commit(); });
  $("confirm-signin").addEventListener("click", () => location.assign(LOGIN));
  $("access-retry").addEventListener("click", () => start());
  // Escape = Cancel; never while a commit is in flight.
  $("confirm-dialog").addEventListener("cancel", (e) => { e.preventDefault(); closeConfirm(); });

  addEventListener("online", () => { if (!$("access-state").hidden) start(); });
}

function resultDone() {
  $("confirm-dialog").close();
  closeReview({ focusTo: state.proposal?.heading });
  state.proposal?.heading?.focus();
}

async function doSignOut() {
  try { await signOut(); } catch { await clearLocalSession(); }
  state.agents = [];
  showAccess("signedOut");
}

wire();
start();
