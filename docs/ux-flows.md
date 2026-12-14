# UX flows and copy (Wren)

Owner: ux-designer-apple-hig (Wren). Builders: Pip (pages), Otto (`agents.html`), Sable (CSS). Testers: Quinn, Ari.
Sources: knowledge/ux-designer-apple-hig (HIG Tab bars, Layout, Writing; screen-states.md; approve-flow.md), docs/01 (score, verdicts), docs/03 and docs/04 (status codes, login flows), knowledge/software-architect/examples/api-contracts.md (JSON bodies). If a status code here differs from docs/04, docs/04 wins.

Copy rules used everywhere (HIG Writing): say what happened, then what to do; no blame; no "oops" or "uh-oh"; no "we"; buttons and links start with a verb; the app is called "Market Mood" in sentences; no jargon without a short explanation. Copy below is **verbatim**; text in `<angle brackets>` is filled in by script and must be set with `textContent`.

---

## 0. Shared pieces (every page)

### 0.1 Page frame, top to bottom
1. Skip link (first focusable element): `Skip to main content` -> `#main`.
2. Header (glass nav bar, Sable): page title as the single `<h1>` lives in `<main>`, the header holds only the app name `Market Mood` (a link to `index.html`) and, on pages that need it, one action button. Header links `How it works` and `Resources` are in the **footer** on phones (header would crowd the 44 pt targets); on wide screens (>= 768 px) they are also shown in the header. Both places exist on every page.
3. `<main id="main" tabindex="-1">`: page content.
4. Footer (solid, above the tab bar): links `How it works` and `Resources`, then `For information only. Not financial advice.` is **not** repeated here (it belongs directly under each score, see 0.4).
5. Tab bar (glass, fixed bottom, safe-area inset): **Watchlist · Market · Agents · About**. Four tabs, single words, always visible, no "More" tab, never hidden or disabled (HIG Tab bars). No badges.

### 0.2 Tab bar map
| Tab | Opens | Also active for |
|---|---|---|
| Watchlist | `index.html` | `stock.html` (a stock is reached from the watchlist) |
| Market | `market.html` | |
| Agents | `agents.html` | `login.html` when reached with `?next=agents.html` |
| About | `how-it-works.html` | `resources.html` |

About has a small segmented control at the top of both About pages: `How it works` | `Resources` (two links styled as segments, `aria-current="page"` on the current one). This is the second-level navigation, so About is not an overflow tab.

Tab bar markup: `<nav aria-label="Main">` with four links; current page has `aria-current="page"`; each link has a visible text label (icon `aria-hidden="true"`). The `Agents` tab is shown to everyone; the page explains access (section 4).

### 0.3 Header/footer ID table (all pages)
| ID | Element |
|---|---|
| `#skip-link` | skip link |
| `#app-header` | header |
| `#main` | main landmark |
| `#app-footer` | footer |
| `#footer-how` | footer link How it works |
| `#footer-resources` | footer link Resources |
| `#tabbar` | tab bar `<nav>` |
| `#tab-watchlist`, `#tab-market`, `#tab-agents`, `#tab-about` | tab links |
| `#offline-banner` | offline banner (hidden when online) |
| `#status` | page-level polite live region (`role="status"`), empty by default |

### 0.4 Disclaimer (verbatim, directly under every score)
`For information only. Not financial advice.`
Element `#disclaimer`, plain text, 13 pt footnote size minimum, contrast 4.5:1, never collapsed or behind a toggle. Appears on the Stock page score card and on each watchlist row's score (row shows it once at the top of the list as well, see 1.2) and on the Offline page when cached scores are shown.

### 0.5 Market-closed wording
Source of truth: `GET /api/market` (`isOpen`, `session`, `holiday`) in api-contracts.md and docs/01 market-status.

| Situation | Copy (verbatim) |
|---|---|
| Regular session open | `Market open.` |
| Pre-market | `Pre-market. Regular trading starts at 9:30 AM ET.` |
| Post-market | `After hours. Regular trading ended at 4:00 PM ET.` |
| Closed (evening, weekend) | `Market closed. Score as of the last close (<Fri 4:00 PM ET>).` |
| Holiday | `Market closed for <holiday name>. Score as of the last close (<Thu 4:00 PM ET>).` |
| Time stamp line (always) | `As of <10:42 AM>` (open) or `As of last close` (closed) |
| Score card, closed | Time line reads `Market closed. As of last close (<Fri 4:00 PM ET>).` |

Times are shown in the visitor's local time zone with the zone abbreviation, using `Intl.DateTimeFormat`. "ET" is only written inside the fixed sentences above, where the exchange hours are being described. The word "stale" never appears in the UI.

### 0.6 Offline banner (all pages)
`#offline-banner`, `role="status"`: `Offline. Showing data from <10:42 AM>.` If no cached data exists for that page: `Offline. Connect to the internet to see this page.` Banner disappears on the `online` event and the page refreshes its data once; the live region announces `Back online. Prices updated.`

### 0.7 Generic error component
`<div class="error" role="alert">` containing: message (what happened, what to do) and, when retry makes sense, button `Try Again`. Placed next to the thing that failed, not as a modal. After the user presses `Try Again`, focus stays on the button and the live region says `Loading.`; on success focus moves to the first new heading or result.

### 0.8 Focus and motion rules (all pages)
- After any navigation, focus is on the page `<h1>` (`tabindex="-1"`) .
- After an action that changes content on the same page, focus goes to the thing the user needs next (named per page below). Never leave focus on a removed element.
- Dialogs and sheets: focus moves in, is trapped, `Escape` closes (except where stated), focus returns to the opener.
- All animation 200 to 300 ms ease-out, off under `prefers-reduced-motion`.
- Touch targets 44 x 44 pt minimum, 16 pt side margins, safe-area insets on header and tab bar.
- Up/down is never colour-only: sign, arrow glyph (`aria-hidden`), and words in the accessible name (`Up 2.1 percent`).

---

## 1. Watchlist (`index.html`)

**Purpose:** see every saved stock's mood at a glance and add or remove stocks.

### 1.1 Layout, top to bottom
1. `<h1>` `Watchlist`
2. Search form (`role="search"`): label `Search stocks` (visible), input placeholder `Name or symbol, like Apple or AAPL`, button `Search`. Search runs as you type (debounced 300 ms) and on the button.
3. Search results list (only while there is a query), `#search-results`. Each result: company name, symbol, button `Add <symbol>` (accessible name `Add <name> to watchlist`). If already added, the button is replaced by the text `On your watchlist` (not a button).
4. Install area (only when available, 1.5).
5. Watchlist list `#watchlist`: one row per stock: logo-less name + symbol, price, change (`+1.6%` with arrow), mood number and verdict word. Row is a link to `stock.html?symbol=<SYMBOL>`. Separate button `Remove <symbol>` (swipe-to-remove is an extra, never the only way).
6. `#disclaimer`: `For information only. Not financial advice.` once under the list heading area when the list has rows.
7. Footer, tab bar.

Row accessible name: `<Apple Inc>, <AAPL>, mood <80>, <Strong day>, up <1.6> percent`.

### 1.2 States and copy
| State | Copy / behaviour |
|---|---|
| Empty (no saved stocks) | Heading `Add your first stock.` Body `Search by name or symbol, like Apple or AAPL.` Button `Search` (moves focus to `#search-input`). |
| Loading | Skeleton rows, no text, `aria-busy="true"` on `#watchlist`; live region `Loading your watchlist.` |
| Loaded | Rows sorted in the order added (newest last). |
| Row loading failed (one stock) | Row shows `Can't load <AAPL> right now.` and button `Try Again`. Other rows are unaffected. |
| Rate limited (503 `rate_limited`) | `Prices are busy right now. Showing data from <10:42 AM>; try again in a minute.` button `Try Again` (if no cached data: `Prices are busy right now. Try again in a minute.`) |
| Offline | Banner 0.6; rows show cached price and score with their time. |
| Search no results | `No stocks match "<appl3>". Check the spelling or try the company name.` |
| Search failed | `Search isn't working right now. Check your connection and try again.` button `Try Again` |
| Search too short | No error; results stay empty until 2 characters. |
| Added | Live region `<Apple Inc> added to your watchlist.`; search box cleared; focus returns to `#search-input`. |
| Already added | `<Apple Inc> is already on your watchlist.` (live region, no duplicate row) |
| Removed | Live region `<Apple Inc> removed.` plus inline `Undo` button for 6 seconds; focus moves to the next row's link, or to `#search-input` if the list is now empty. Removal is reversible, so no confirm dialog. |
| Storage unavailable (private mode) | `Your watchlist can't be saved in this browser. It will be cleared when you close it.` |
| Market closed | Each row's time line follows 0.5 (`As of last close`). |

### 1.3 Install (Android / desktop Chrome)
Only after `beforeinstallprompt` fires, show `#install-card`: heading `Install Market Mood`, text `Open it from your home screen, like any app.`, button `Install` (`#install-button`), button `Not Now` (hides the card for 30 days, stored in `localStorage` key `mm.installDismissed`). After install (`appinstalled`) or when running `display-mode: standalone`, the card never shows. The Install button is never shown when the event has not fired.

### 1.4 iOS Safari hint (not standalone)
Shown once, as an inline card `#ios-hint` (not a modal): heading `Add Market Mood to your Home Screen`, text `Tap the Share button, then choose Add to Home Screen.` with a small Share icon (`aria-hidden`), button `Got It` (stores `localStorage` key `mm.iosHintSeen`, then never again). Shown only when `navigator.standalone` is false, the browser is iOS Safari, and the key is unset.

### 1.5 Accessibility
- Headings: `h1` Watchlist; empty-state heading is `h2`; install and hint headings are `h2`.
- `#search-results` is a `<ul>`; announce `<N> results.` / `No results.` in the live region `#status` (polite) after each search settles.
- `#watchlist` rows are `<li>`; Remove is a real `<button>`; Undo is a real `<button>` and is the first thing after the live message.
- The list never reorders under the user's finger when data refreshes.

### 1.6 ID table
| ID | Element |
|---|---|
| `#search-form`, `#search-input`, `#search-button` | search |
| `#search-results` | results list |
| `#watchlist` | list of rows (`<ul>`) |
| `#empty-state` | first-run empty state |
| `#install-card`, `#install-button`, `#install-dismiss` | install |
| `#ios-hint`, `#ios-hint-dismiss` | iOS hint |
| `#undo-remove` | undo button |
| `[data-symbol="AAPL"]` | each row (attribute) |
| `.remove-button`, `.add-button` | per-row buttons (class) |

---

## 2. Stock (`stock.html?symbol=<SYMBOL>`)

**Purpose:** one stock, one score, the reasons why.

### 2.1 Layout, top to bottom
1. Back link `Watchlist` (goes to `index.html`).
2. `<h1>` company name (`<Apple Inc>`), under it `<AAPL> · <NASDAQ>` as plain text.
3. **Score card** (solid surface, `#score-card`, `aria-live="polite"`, `aria-busy` while loading):
   - `#score`: the number (`80`) with `role="meter"`, `aria-valuemin="0"`, `aria-valuemax="100"`, `aria-valuenow`, accessible name `Mood score`, `aria-valuetext` `<80> out of 100, <Strong day>`.
   - `#verdict`: `Strong day` / `Good day` / `Flat` / `Weak day` / `Rough day` (docs/01).
   - `#asof`: `As of <10:42 AM>` or the closed wording from 0.5.
   - `#reasons`: heading `Why` (`h2`), then a list of up to 4 reasons (docs/01 examples: `Up 2.1% today`, `Trading near today's low`, `Opened 1.2% above yesterday's close`, `Within 5% of its 52-week high`, `Most analysts rate it Buy`, `No trading range yet today`).
   - `#disclaimer`: `For information only. Not financial advice.`
4. Price block `#price`: `$196.20`, change `+3.10 (+1.6%)` with arrow; accessible name `Price 196 dollars 20 cents, up 1.6 percent today`.
5. `Today` section (`h2`): day range `Low <192.40> · High <196.90>`; open `Opened at <193.50>`; previous close `Yesterday closed at <193.10>`.
6. `52 weeks` section (`h2`): `Low <150> · High <210>`, only if present.
7. `Analysts` section (`h2`): text `<12> Strong Buy · <20> Buy · <8> Hold · <1> Sell · <0> Strong Sell` and one plain sentence `Most analysts rate it Buy.` / `Analysts are split.` / `Most analysts rate it Sell.` Short note under it: `Analysts are professionals who study a company and publish an opinion.` Period shown as `Updated <Dec 1>`.
8. `News` section (`h2`, `#news`): up to 5 items; each is a link (opens in same tab, `rel="noopener"`) with headline, then `<source> · <2 hours ago>`. All text via `textContent`.
9. Button row: `Add to Watchlist` / `Remove from Watchlist` (`#watch-toggle`, toggles, label always the verb for the next action).
10. Footer, tab bar.

### 2.2 States and copy
| State | Copy / behaviour |
|---|---|
| Loading | Score card skeleton, `aria-busy="true"`, live region `Loading <AAPL>.` |
| Loaded | As above. |
| Missing or empty `symbol` | `Choose a stock to see its mood.` button `Search` (to `index.html` with search focused) |
| Unknown symbol (404 `not_found` / 400 `bad_symbol`) | `Market Mood can't find "<XYZQ>". Search for the company instead.` button `Search` |
| Rate limited (503 `rate_limited`, `Retry-After`) | `Prices are busy right now. Showing data from <10:42 AM>; try again in a minute.` button `Try Again`. With no cached data: `Prices are busy right now. Try again in a minute.` |
| Data older than normal (`stale: true`) | Same as above but without the error styling; time line shows the real time. |
| Network failure | `Can't reach Market Mood. Check your connection and try again.` button `Try Again` |
| Offline with cache | Banner 0.6, score card shows the cached score and `As of <time>` |
| Offline without cache | `This stock isn't saved for offline use. Connect to the internet to see it.` |
| Market closed | 0.5 wording in `#asof`. |
| No range today (`h == l`) | reason `No trading range yet today` |
| Some data missing (52 weeks, analysts, news) | Section is simply omitted; news empty: `No recent news for <AAPL>.` |
| Added/removed | Live region `<Apple Inc> added to your watchlist.` / `<Apple Inc> removed from your watchlist.`; focus stays on `#watch-toggle`. |

### 2.3 Accessibility
- Heading order: h1 company, h2 `Why`, `Today`, `52 weeks`, `Analysts`, `News`.
- `#score-card` polite live region: when a refresh changes the score, announce `Mood score <80>, <Strong day>.` once; never announce every price tick.
- Verdict word and number always shown (colour is never the only signal).
- The document title is `<Apple Inc> mood · Market Mood`.
- Auto refresh every 60 s only while visible and online; no focus movement on refresh.

### 2.4 ID table
`#back-link`, `#stock-name`, `#stock-symbol`, `#score-card`, `#score`, `#verdict`, `#asof`, `#reasons`, `#disclaimer`, `#price`, `#change`, `#today`, `#range52`, `#analysts`, `#news`, `#watch-toggle`, `#stock-error`, `#retry-button`.

---

## 3. Market (`market.html`)

**Purpose:** is the US market open, and what is in the general news.

### 3.1 Layout
1. `<h1>` `Market`
2. Status card `#market-status`: sentence from 0.5 (for example `Market open.`), second line `US stocks, New York time zone.`
3. `General news` (`h2`, `#market-news`): up to 10 items, same format as stock news.
4. Footer, tab bar.

### 3.2 States and copy
| State | Copy |
|---|---|
| Loading | skeleton, `Loading market status.` live message |
| Error | `Market status isn't available right now. Try again in a minute.` button `Try Again` |
| Rate limited | `Prices are busy right now. Showing data from <10:42 AM>; try again in a minute.` |
| Offline | Banner 0.6 with cached status and news |
| No news | `No market news right now.` |
| Holiday | 0.5 holiday line |

Accessibility: `#market-status` is `role="status"` (polite); headings h1, then h2 `General news`. No score is shown here, so no disclaimer is required; the footer still links How it works.

IDs: `#market-status`, `#market-session`, `#market-news`, `#market-error`, `#retry-button`.

---

## 4. Agents (`agents.html`)

**Purpose:** let the site owner chat with an agent, review the change it proposes, and approve it. The tab is always visible; everyone else sees an explanation.

### 4.1 Screen sequence
`Access check` -> `Agent list` -> `Chat` -> `Proposal card` (in the transcript) -> `Review sheet` (diff) -> `Confirm dialog` -> `Result`.

The page checks access by calling `GET /api/agents` with the Bearer token. The security check is the server (docs/04 rule 1); the page only explains.

### 4.2 Access states (full-page, instead of the list)
| State | Trigger | Copy (verbatim) | Action |
|---|---|---|---|
| Checking | request in flight | skeleton, live region `Checking your access.` | none |
| Signed out | no session in supabase-js | Heading `Sign in to use agents.` Body `Agents can change this app, so they're only for the owner.` | button `Sign In` -> `login.html?next=agents.html` |
| Not owner | `403 forbidden` | Heading `This page is for the site owner.` Body `This account can't use agents. Ask the app owner for access.` | button `Back to Watchlist`; link `Sign Out` |
| Session expired | `401 unauthorized` | Heading `Your session has ended.` Body `Sign in again to keep using agents.` | button `Sign In` -> `login.html?next=agents.html` (the stale session is cleared locally first) |
| Agents disabled | `503 agents_disabled` | Heading `Agents are paused.` Body `The owner has turned agents off. Try again later, or turn them back on in Netlify.` | button `Try Again` |
| Sign-in service down | `503 auth_unavailable` | `Sign-in is busy right now. Try again in a minute.` The user is **not** signed out. | button `Try Again` |
| Not set up | `500 misconfigured` | `Agents aren't set up yet. The owner needs to check the sign-in settings in Netlify.` (no technical detail, no values) | none |
| Network failure | fetch throws | `Can't reach Market Mood. Check your connection and try again.` | button `Try Again` |
| Offline | `navigator.onLine` false | `Agents need an internet connection.` | none |

Agent calls are never cached or served from the service worker.

### 4.3 Agent list (owner only)
`<h1>` `Agents`. Intro: `Pick an agent to chat with. Nothing changes until you approve it.`
Each agent is a `<button>` card (`.agent-card`, `data-agent="<name>"`): persona `<Penny>`, role `<description>`, `Model: <sonnet>`, one-line `<knowledge folder>`. Accessible name `Chat with <Penny>, <role>`. Text via `textContent`. Empty list: `No agents found.`
Header action: `Sign Out` (`#sign-out`).

### 4.4 Chat
- Top: back button `All Agents` and `<h2>` `<Penny>` with role line.
- Transcript `#transcript` (`role="log"`, `aria-live="polite"`, `aria-relevant="additions"`): user messages labelled for screen readers `You:`, agent messages `<Penny>:`. Agent text is untrusted and rendered with `textContent` only.
- Composer: `<label>` `Message <Penny>` (visible), multi-line `#composer-input` (max 8,000 characters; counter appears at 7,500: `<N> characters left.`), button `Send` (`#send-button`). Enter inserts a newline; `Send` sends (Cmd/Ctrl+Enter also sends).
- While waiting (up to about 25 s): the agent bubble shows `<Penny> is working...` (status text, `aria-busy`), Send is disabled, input stays editable. After 15 s add `Still working. Replies can take up to 25 seconds.`
- First-time empty transcript: `Ask <Penny> for a change, like "Make the Watchlist heading bigger."`
- Focus: after Send, focus stays in the composer (text cleared); when the reply arrives it is announced by the live region; focus does not jump.

Chat errors (shown inline in the transcript as an agent-side system line, `role="alert"`, with the message kept in the composer so nothing is lost):
| Status | Copy |
|---|---|
| `400 bad_request` | `That message couldn't be sent. Shorten it to 8,000 characters or fewer and try again.` |
| `401` | access state "Session expired" (4.2); the draft message is kept in memory |
| `403` | access state "Not owner" |
| `429 rate_limited` | `You've reached the chat limit of 30 messages an hour. Try again in <N> minutes.` (`N` from `Retry-After`, rounded up; if absent: `Try again later.`) |
| `503 agents_disabled` | `Agents are paused. The owner has turned them off.` |
| `503 auth_unavailable` | `Sign-in is busy right now. Try again in a minute.` |
| network / timeout | `The reply didn't arrive. Check your connection and press Send to try again.` |

### 4.5 Proposal card (inside the transcript)
Shown when `proposal` is not null. Solid card, `role="group"`, `aria-label="Proposed change"`.
- Heading (`h3`) `Proposed change`
- `<summary>` (untrusted, `textContent`)
- `Changes <3> files:` then list of paths (`public/js/stock.mjs`, with `<1,234> bytes`)
- Text `Nothing is changed yet.`
- Button `Review Changes` (primary) opens the review sheet. Focus returns to this button when the sheet closes.
- When `proposal` is null and the reply says why, no card is shown; the reply text is enough. If the server rejected it (path outside the allow-list, too many files, too large) the reply is shown as usual and nothing else is added.
- If the proposal is older than 24 h in this session, the card is replaced by `This proposal has expired. Ask <Penny> to propose it again.` (and the button is removed).

### 4.6 Review sheet (diff)
A bottom sheet on phones, centred panel on wide screens; `role="dialog"`, `aria-modal="true"`, `aria-labelledby="review-title"`.
1. `<h2 id="review-title">` `Review changes`
2. Summary line: `<Penny> proposes changes to <3> files.`
3. One section per file (`h3` = path). Unified diff in `<pre>` (`tabindex="0"`, horizontally scrollable, `aria-label="Changes to <path>"`). Added lines have a leading `+`, removed lines `-`, plus colour and a background tint; `+`/`-` are real characters so colour is never the only signal. Everything via `textContent`.
4. Sticky action bar: `Approve and Deploy` (primary), `Discard` (secondary), close icon button `Close` (accessible name `Close review`).
5. `Discard` closes the sheet and marks the card `Discarded. Nothing was changed.` (the stored proposal simply expires; no request is needed). Focus returns to the proposal card heading.
6. Escape and `Close` close the sheet without discarding; the card stays.

### 4.7 Confirm dialog (committing action)
Opens when `Approve and Deploy` is pressed. `role="alertdialog"`, `aria-modal="true"`, labelled by its title, described by its body. Initial focus on `Cancel` (the safe choice).
- Title `Commit <2> files to main?`
- Body `Netlify will redeploy the live app in about a minute. This changes the app everyone uses.`
- Buttons: `Commit` (destructive style, `#confirm-commit`), `Cancel` (`#confirm-cancel`).
- Escape = Cancel; backdrop tap does nothing.
- On `Commit`: both buttons disabled, `Commit` text becomes `Committing...`, live region `Committing.` Request sends only `{ "proposalId": "<id>" }` (docs/03, api-contracts.md).

### 4.8 Result
Replaces the confirm dialog content and is also appended to the transcript so it stays in history. `role="status"`; focus moves to the result heading.
- Success: heading `Committed <a1b2c3d>.` (first 7 characters of `commitSha`), body `Deploy starting. The live app updates in about a minute.` link `View on GitHub` (`url` from the response; opens in same tab with `rel="noopener"`), button `Done`. The proposal card shows `Committed.` and its buttons are removed (the proposal is single use).

Approve errors (each keeps the dialog open, `role="alert"`, with what to do):
| Status / body | Copy | Buttons |
|---|---|---|
| `404 proposal_not_found` (missing, expired, used, or another user's) | `This proposal is no longer available. Ask <Penny> to propose it again.` | `Close` |
| `409 main_moved` | `The main branch changed after this proposal was made. Nothing was changed. Try again, or ask <persona> to propose it again.` (proposal is kept server-side, so also offer) | `Try Again`, `Close` |
| `422 invalid_proposal` | `This proposal didn't pass the safety check. Ask <Penny> to propose it again.` | `Close` |
| `422 invalid_paths` | `This proposal changes files agents may not edit. Ask <Penny> for a different change.` then the list of `paths` returned, one per line (text only) | `Close` |
| `429 rate_limited` | `You've reached the limit of 10 approvals a day. Try again tomorrow.` | `Close` |
| `502 github_failed` | `GitHub didn't accept the commit. Nothing was changed. Try again in a minute.` | `Try Again`, `Close` |
| `503 agents_disabled` | `Agents are paused. Nothing was changed.` | `Close` |
| `503 auth_unavailable` | `Sign-in is busy right now. Nothing was changed. Try again in a minute.` | `Try Again`, `Close` |
| `401` | `Your session has ended. Nothing was changed. Sign in again and ask <Penny> to propose it again.` | `Sign In` |
| `403` | access state "Not owner" | none |
| `400 bad_request` | `This proposal can't be approved. Ask <Penny> to propose it again.` | `Close` |
| network / timeout | `The request didn't finish, so the change may or may not have been committed. Check GitHub before trying again.` link `View on GitHub` (repository commits page `https://github.com/madmax1999pesci-sudo/FINALPROJECT/commits/main`) | `Close` |

Every approve error that says "Nothing was changed" is only used where the server guarantees no commit (all the above except the network/timeout line).

### 4.9 Accessibility
- Heading order: h1 `Agents`; chat `h2` is the agent persona; proposal card `h3`; review sheet `h2` with per-file `h3`.
- `#transcript` is a polite log; new agent replies are announced, user echo is not.
- Dialogs trap focus and restore it to the opener; the confirm dialog opens on the safe button.
- Diff regions are keyboard-scrollable (`tabindex="0"`) with an accessible name.
- Never colour-only: `+`/`-` characters, plus the words `added` / `removed` in a visually hidden prefix per file (`<n> lines added, <m> lines removed` under each path).
- Signed-out and error pages move focus to their heading.

### 4.10 ID table
| ID / hook | Element |
|---|---|
| `#access-state`, `#access-heading`, `#access-action` | the full-page state and its button |
| `#agent-list`, `.agent-card[data-agent]` | list and cards |
| `#chat-view`, `#back-to-agents`, `#transcript` | chat |
| `#composer-form`, `#composer-input`, `#send-button`, `#char-count` | composer |
| `#chat-error` | inline error line |
| `#proposal-card`, `#review-button` | proposal card |
| `#review-sheet`, `#review-title`, `#approve-button`, `#discard-button`, `#close-review` | review sheet |
| `#confirm-dialog`, `#confirm-commit`, `#confirm-cancel` | confirm |
| `#result`, `#result-heading`, `#github-link`, `#result-done`, `#approve-error` | result and errors |
| `#sign-out` | sign out |

---

## 5. Login (`login.html`)

**Purpose:** sign in or create an account. Stock pages never need one; only Agents does (docs/04). Every `redirectTo` is `login.html` itself (docs/03).

One page, one visible "panel" at a time, switched with a `?view=` hash-free state kept in JS. Panels: Sign in (default), Sign up, Check your email, Forgot password, Set new password, Signed in. Panel heading is the page `<h1>`; focus moves to it on every panel change.

### 5.1 `next` redirect
`login.html?next=<page>`. After a successful sign-in (password or Google return), go to `next`. **Only these values are accepted** (allow-list, compared exactly): `agents.html`, `index.html`, `market.html`. Anything else, or none, goes to `index.html`. Never follow a full URL, a path with `/` or `.`/`..`, or `//`. Pip stores a valid `next` in `sessionStorage` key `mm.next` before the Google redirect, because the Google round trip drops the query string.

### 5.2 Panels

**Sign in** (default)
- `<h1>` `Sign in`
- Intro `You only need an account to use Agents. Stocks, Market and About work without one.`
- Button `Continue with Google` (`#google-button`)
- Divider text `or`
- Field `Email` (`type="email"`, `autocomplete="email"`), field `Password` (`autocomplete="current-password"`) with button `Show Password` / `Hide Password` (`aria-pressed`)
- Button `Sign In` (primary, `#signin-button`)
- Links (buttons styled as links): `Forgot password?` -> Forgot panel; `Create an account` -> Sign up panel
- Submitting: `Sign In` becomes `Signing in...`, disabled.

**Sign up**
- `<h1>` `Create account`
- Fields `Email`, `Password` (`autocomplete="new-password"`) with hint `Use at least 8 characters.` (linked with `aria-describedby`; the real minimum is whatever the owner sets in Supabase, docs/build-plan item 3, and the server message is shown if it differs)
- Note `A new account can read stock data. Only the owner can use Agents.`
- Button `Create Account`, link `I already have an account` -> Sign in
- No role or extra data is sent (docs/04 checklist item 8).

**Check your email** (after sign up, and after forgot password)
- Sign-up variant: `<h1>` `Check your email`, body `Open the link in the message sent to <name@example.com> to confirm your account. It can take a minute to arrive. Check your spam folder if you can't find it.` buttons `Back to Sign In`.
- Forgot variant: `<h1>` `Check your email`, body `If <name@example.com> has an account, a link to set a new password is on its way. It can take a minute to arrive.` button `Back to Sign In`. (Same text whether or not the email exists: docs/04 T11.)
- Email is inserted with `textContent`.

**Forgot password**
- `<h1>` `Reset password`, intro `Enter the email for your account. A link to set a new password will be sent there.`
- Field `Email`, button `Send Reset Link`, link `Back to Sign In`.

**Set new password** (shown after the recovery link returns with `PASSWORD_RECOVERY`)
- `<h1>` `Set a new password`
- Field `New password` (`autocomplete="new-password"`, hint `Use at least 8 characters.`), field `Confirm new password`
- Button `Save Password`
- Success: panel `Password saved.` body `You're signed in.` button `Continue` (goes to `next` or `index.html`). Focus on the heading.

**Signed in** (visiting `login.html` while a session exists, with no `next`)
- `<h1>` `You're signed in`
- Body `Signed in as <name@example.com>.`
- Buttons `Go to Agents`, `Go to Watchlist`, `Sign Out`.
- With a valid `next`, the page redirects immediately instead.

**Signed out** (after `Sign Out`)
- Panel `<h1>` `You're signed out`, body `Your session on every device has ended.` (docs/04: global scope) , button `Sign In`, link `Go to Watchlist`. If the global call fails (offline), local sign-out is used and the body reads `You're signed out on this device. Sign out again when you're online to end other sessions.`
- Sign Out needs no confirm dialog: it is reversible.

### 5.3 Errors (inline, next to the field or button, `role="alert"`, linked via `aria-describedby`; no "oops", no blame)
| Case | Copy |
|---|---|
| Empty email | `Enter your email address.` |
| Email not valid | `Enter an email address like name@example.com.` |
| Empty password | `Enter your password.` |
| Password too short (sign up / reset) | `Choose a password with at least 8 characters.` |
| Passwords don't match | `The two passwords don't match. Enter the same password in both fields.` |
| Wrong password or unknown email (same message, docs/04) | `That email and password don't match. Check them and try again, or reset your password.` with link `Reset password` |
| Email not confirmed | `Confirm your email first. Open the link in the message sent to <email>.` with button `Send Again` |
| Email already registered on sign up | Same Check-your-email panel as a new sign up (no enumeration, docs/04 T11) |
| Sign-ups turned off (D13) | `New accounts aren't being accepted right now. If you're the owner, change this in Supabase.` |
| Too many attempts (Supabase 429) | `Too many tries. Wait a minute and try again.` |
| Recovery link expired or already used | Heading `This link has expired.` body `Request a new link to set your password.` button `Send New Link` -> Forgot panel |
| Google error / cancelled (return has `error` / `error_description` in the URL) | `Google sign-in didn't finish. Try again, or sign in with your email and password.` (the raw `error_description` is never shown; the URL is cleaned with `history.replaceState`). A cancelled sign-in uses the same text. |
| Google not allowed (app in Testing, D12; account not a test user) | Same Google text as above, followed by `Google sign-in is limited to the owner for now.` when Supabase returns an access-denied style error |
| Auth not set up (`/api/config` 500 `misconfigured`) | `Sign-in isn't set up yet. The owner needs to check the settings in Netlify.` and all sign-in controls disabled |
| Config or network failure | `Can't reach Market Mood. Check your connection and try again.` button `Try Again` |
| Offline | Banner 0.6 and `Signing in needs an internet connection.` |
| Server error | `Sign-in isn't working right now. Try again in a minute.` |

Validation runs on submit (not on every keystroke). On an invalid submit focus moves to the first invalid field. Password manager friendly: real `<form>`, `autocomplete` values above, `name="email"` / `name="password"`.

### 5.4 Accessibility
- One `<h1>` per panel (the panel title); the page `<title>` follows it: `Sign in · Market Mood`.
- Every input has a visible `<label>`; hints and errors tied with `aria-describedby`; invalid fields have `aria-invalid="true"`.
- Panel changes announce through `#status`: `Sign up form.` / `Sign in form.` etc., and move focus to the h1.
- After success, focus goes to the h1 of the next panel; after redirect the destination page handles focus (0.8).
- Google button is a real `<button>` with the text `Continue with Google` (no logo is required; if a Google logo is used it must follow Google's branding rules, Pip to confirm).

### 5.5 ID table
| ID | Element |
|---|---|
| `#login-panel-signin`, `#login-panel-signup`, `#login-panel-check-email`, `#login-panel-forgot`, `#login-panel-reset`, `#login-panel-signedin`, `#login-panel-signedout` | panels (`hidden` when inactive) |
| `#login-heading` | the visible `<h1>` of the active panel |
| `#email`, `#password`, `#new-password`, `#confirm-password` | fields (ids may repeat across panels only if one panel is rendered at a time; otherwise use prefixes `signin-`, `signup-`) |
| `#toggle-password` | show/hide password |
| `#signin-button`, `#signup-button`, `#google-button`, `#reset-link-button`, `#save-password-button`, `#signout-button` | buttons |
| `#link-forgot`, `#link-signup`, `#link-signin` | panel links |
| `#form-error` | inline error region |
| `#check-email-address` | span with the email (`textContent`) |

---

## 6. How it works (`how-it-works.html`) (About tab)

**Purpose:** explain the score in plain English, so nobody has to trust a number they do not understand.

Layout:
1. `<h1>` `How it works`
2. Segmented links `How it works` | `Resources`
3. `<h2>` `The mood score` : `Market Mood gives each stock a number from 0 to 100 for today. It starts at 50, which means neutral, then moves up or down for five things.`
4. List of the five signals, each one sentence (docs/01 table in plain words):
   - `How far the price moved today. This matters most.`
   - `Where the price is inside today's low and high.`
   - `Whether it opened higher or lower than yesterday's close.`
   - `Where the price sits in its 52-week range (the lowest and highest price in the past year).`
   - `What analysts think. Analysts are professionals who study a company and publish an opinion.`
5. `<h2>` `What the words mean`: table with five rows (80 to 100 `Strong day`, 60 to 79 `Good day`, 40 to 59 `Flat`, 20 to 39 `Weak day`, 0 to 19 `Rough day`), each with number range and verdict word (a real `<table>` with headers `Score` and `Word`).
6. `<h2>` `When the market is closed`: `When the US market is closed, the score uses the last close, and the app says so.`
7. `<h2>` `Where the data comes from`: `Prices, news and analyst opinions come from Finnhub. Data can be delayed.` link `Finnhub` -> Resources.
8. `<h2>` `Using it offline`: `Market Mood remembers the last data it loaded. When you are offline, it shows that data with its time.`
9. `<h2>` `Install on your phone`: Android `Open the menu and choose Install app, or use the Install button on the Watchlist.` iPhone `Tap the Share button, then choose Add to Home Screen.`
10. `<h2>` `Agents`: `The Agents tab is for the app owner. It lets the owner ask helpers to propose changes to this app. Nothing changes until the owner approves it.`
11. `#disclaimer` block: `For information only. Not financial advice.` plus `Market Mood describes how a stock is doing today. It does not tell you what to buy or sell.`
12. Footer and tab bar.

States: static page, cached for offline, no loading or error state. IDs: `#about-nav`, `#score-explainer`, `#verdict-table`, `#disclaimer`.

---

## 7. Resources (`resources.html`) (About tab)

**Purpose:** every link the project relies on, so a reader can check the source.

Layout: `<h1>` `Resources`, segmented links, intro `Where Market Mood gets its data, and the sources behind how it is built.`, then grouped lists (`h2` per group). Each link opens in the same tab with `rel="noopener noreferrer"`; link text is the name, a short plain description follows. External links add a visually hidden `(opens another site)`.

| Group (`h2`) | Link text | URL | One-line description |
|---|---|---|---|
| The data | Finnhub API documentation | https://finnhub.io/docs/api | Where prices, news and analyst data come from. |
| Hosting | Netlify documentation | https://docs.netlify.com/ | Where the app and its functions run. |
| Installing | MDN: Progressive web apps | https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps | How a website becomes an installable app. |
| Agents | Claude API documentation | https://platform.claude.com/docs | How agents write replies and proposals. |
| Agents | GitHub REST API documentation | https://docs.github.com/en/rest | How approved changes are committed. |
| Sign-in | Supabase Auth documentation | https://supabase.com/docs/guides/auth | How accounts and sign-in work. |
| Design | Apple Human Interface Guidelines | https://developer.apple.com/design/human-interface-guidelines/ | The design guidance behind the layout and wording. |
| Testing | Playwright documentation | https://playwright.dev/docs/intro | How the app is tested in a real browser. |
| This project | Market Mood on GitHub | https://github.com/madmax1999pesci-sudo/FINALPROJECT | The source code. |
| This project | MCP API site | https://mcp-api.netlify.app/ | The course site this project follows. |
| This project | Step-by-step guide | https://mcp-api.netlify.app/guide/ | The guide used to build Market Mood. |

Note for Lin (link-checker): the Claude API, GitHub REST and Playwright URLs above are the standard documentation roots from memory of the published docs; verify each returns 200 before release (docs/sources.md lists what was read). Pip: if any link fails, change the URL, never delete the row.

States: static, cached for offline. Offline: the links are visible but external pages need internet; under the list show (only when offline) `You're offline. These links open when you're back online.` IDs: `#resources-list`, `#resources-nav`, one `<a>` per row with `data-resource="<finnhub|netlify|mdn-pwa|claude|github-rest|supabase|apple-hig|playwright|repo|mcp-api|guide>"`.

---

## 8. Offline page (`offline.html`)

**Purpose:** shown by the service worker when a page is not cached and the network is down (pwa-offline skill).

Layout: `<h1>` `You're offline`; body `Market Mood can't load this page without an internet connection.`; button `Try Again` (`#retry-button`, reloads); link `Go to Watchlist` (cached `index.html` if available); the tab bar is shown (links work for cached pages). If the Watchlist is cached, the list of saved symbols from `localStorage` (`mm.watchlist`) is shown as plain text `Saved stocks: AAPL, MSFT, TSLA`, with `For information only. Not financial advice.` only if a cached score is displayed (it is not in v1; keep the page free of scores).

States: static. If `Try Again` fails: live region `Still offline. Try again when you're connected.` Focus: stays on the button.
IDs: `#offline-heading`, `#retry-button`, `#saved-stocks`.

---

## 9. Cross-page flow summary

```
Watchlist --tap row--> Stock --Back--> Watchlist
Watchlist --Search--> results --Add--> row appears
About tab -> How it works <-> Resources
Agents tab:
  signed out  -> [Sign In] -> login.html?next=agents.html -> agents.html (list)
  not owner   -> explanation (403)
  owner       -> list -> chat -> proposal card -> [Review Changes] -> review sheet
                 -> [Approve and Deploy] -> confirm [Commit] -> result
                 -> [Discard] -> card marked discarded
401 anywhere in Agents -> "Your session has ended." -> Sign In
```

## 10. Notes for builders and testers
- Tests should select by the IDs above; if an ID has to change, update this file in the same commit.
- All strings that include data (`<...>`) are set with `textContent`; no `innerHTML` for anything from an API, URL or agent.
- The service worker never caches `/api/agents*`, `/api/config` or Supabase requests (docs/04 rule 10).
- Strings are plain; US spelling; no emoji in the UI.
