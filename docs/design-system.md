# Design system (Sable)

Files: `public/css/tokens.css` (variables only), `public/css/app.css` (components), `public/icons/icon.svg`, `public/icons/icon-maskable.svg`. Load `tokens.css` first, then `app.css`.

Sources: glass rules from `knowledge/ui-designer-apple-liquid-glass/docs/hig-materials-liquid-glass.md` (Apple HIG Materials); type sizes from `hig-typography-color.md` (the knowledge file says re-check the Large Title to Caption rows before pixel work); contrast pairs from `knowledge/ui-designer-apple-liquid-glass/examples/tokens.css` and `knowledge/accessibility-tester/README.md`.

## Rules
1. Glass (`.glass`, `.tabbar`, `.topbar`, `.btn--floating`) is for navigation and controls only. Cards, rows, news, chat bubbles, dialogs and sheets are solid `--surface`.
2. Up/down is never colour alone: sign in the number text (+1.6% / -1.6%), an `.arrow` glyph (`aria-hidden="true"`), and words in the accessible name ("up 1.6 percent").
3. Verdicts always carry the word in HTML; CSS adds a glyph per band (`▲▲ ▲ ■ ▼ ▼▼`) with empty alt text.
4. No inline `style` attributes or `<style>` blocks (CSP has no `'unsafe-inline'`).

## CSP and the dial
The dial needs one number. Set it from JS with the CSSOM: `dial.style.setProperty('--score', String(score))` and `dial.dataset.band = 'good'`. Setting a property through `element.style.setProperty` is allowed under a CSP without `'unsafe-inline'`; only inline markup (`style="..."` attributes or `<style>` elements) is blocked. Do not use `setAttribute('style', ...)` or `style.cssText` (those are treated as inline markup in some engines). CSS cannot read a numeric data attribute (`attr()` as a number is not widely supported), so JS sets `--score` and `data-band`. `@property --score` lets it animate.

## Tokens (tokens.css)
- Type (rem, scales with Dynamic Type): `--fs-large-title` 34/41, `--fs-title-2` 22/28, `--fs-headline` 17/22 semibold, `--fs-body` 17/22, `--fs-footnote` 13/18, `--fs-caption` 12/16. Font: `--font` system stack; `--font-mono` for diffs.
- Space: `--s-1..--s-7` (4, 8, 12, 16, 24, 32, 48 px), `--margin` 16px. Radius: `--radius-sm` 10, `--radius` 20, `--radius-pill`. `--tap` 44px. `--content-max` 40rem.
- Colour (light / dark): `--bg`, `--surface`, `--surface-2`, `--label`, `--secondary-label`, `--separator`, `--track`, `--up` #1a7b35 / #30d158, `--down` #c4271d / #ff6961, `--flat`, `--warn` #a15c00 / #ffb340, `--accent` #0a5fd0 / #64a8ff, `--on-accent`, `--on-down`, tinted backgrounds `--up-bg --down-bg --warn-bg --info-bg`, `--focus`, `--scrim`.
- Glass: `--glass-bg`, `--glass-border`, `--glass-filter`, `--glass-shadow`. Replaced by the solid surface under `@supports not (backdrop-filter)`, `prefers-reduced-transparency: reduce` and `prefers-contrast: more` (which also uses a `--label` border).
- Motion: `--dur` 250ms, `--dur-fast` 150ms, `--ease`; both durations become 0.01ms under `prefers-reduced-motion: reduce`, and skeleton/sheet animations are switched off.

## Contrast table (WCAG ratios)
Every pair below was computed with `knowledge/accessibility-tester/examples/contrast.mjs` (`ratio`, `over`) by accessibility-tester on 2026-12-14 and axe (wcag2a/aa, 2.1, 2.2 AA, best-practice) reports zero violations on a rendered test page in light, dark, reduced-motion and `prefers-contrast: more`. Glass is composited over worst-case white and black. Minimum 4.5 for text, 3 for UI parts and glyphs.

| Pair (light / dark) | Ratio | Status |
|---|---|---|
| `--label` on `--surface` | 17.01 / 15.63 | pass |
| `--secondary-label` on `--surface` | 10.94 / 10.10 | pass |
| `--label` / `--secondary-label` on `--bg` | 15.25, 9.80 / 17.85, 11.54 | pass |
| `--up` on `--surface` | 5.35 / 8.42 | pass (light was #1a7f37: 5.08 on white, 4.55 on `--bg`, 4.47 on `--up-bg` FAIL; darkened to #1a7b35) |
| `--up` on `--bg` | 4.79 / 9.61 | pass |
| `--up` on `--up-bg` (chip, diff `+`) | 4.71 / 7.09 | pass (was 4.47 FAIL) |
| `--down` on `--surface` / `--bg` | 5.75, 5.15 / 6.03, 6.89 | pass |
| `--down` on `--down-bg` (chip, error banner glyph, diff sign) | 5.02 / 5.55 | pass |
| `--warn` on `--surface` / `--bg` | 5.19, 4.65 / 9.54, 10.90 | pass |
| `--warn` on `--warn-bg` (stale glyph) | 4.76 / 7.77 | pass |
| `--accent` on `--surface` / `--bg` (links, secondary button) | 5.90, 5.29 / 6.96, 7.95 | pass |
| `--on-accent` on `--accent` (primary button, user bubble, `.bubble__who` at 0.9 opacity) | 5.90 (5.09) / 7.95 (6.99) | pass |
| `--on-down` on `--down` (destructive button) | 5.75 / 6.03 | pass |
| `--flat` on `--surface` / `--surface-2` (chip) | 10.94, 9.80 / 10.10, 8.28 | pass |
| `--label` on `--info-bg`, `--warn-bg`, `--down-bg`, `--up-bg` (banners, diff lines) | 14.85, 15.61, 14.88, 14.98 / 13.99, 12.73, 14.38, 13.17 | pass |
| `--label` on `--track` (selected tab pill) | 13.55 / 10.42 | pass |
| Dial colours (`--up --warn --down --flat`) against `--surface` (3:1) | 5.08 to 10.94 / 6.03 to 10.10 | pass |
| Dial colours against `--track` (3:1) | 4.05 to 8.71 / 4.02 to 6.74 (light up measured with the old #1a7f37; now 4.26) | pass |
| `--track` against `--surface` | 1.26 / 1.50 | decorative: the score is also in text; fill-vs-track passes |
| `--secondary-label` field border on `--surface` (3:1) | 10.94 / 10.10 | pass |
| `--focus` on `--bg` / `--surface` (3:1) | 5.29, 5.90 / 7.95, 6.96 | pass |
| `--label` on light glass (72% white) over white / over black (#b8b8b8) | 17.01 / 8.58 | pass |
| `--label` on dark glass (72% dark) over white (#5c5c5d) / over black | 6.13 / 16.90 | pass |
| `--secondary-label` on dark glass over white | 3.97 | FAIL: never put secondary text on glass |
| `--secondary-label` on light glass over black | 5.52 | pass, but keep the rule above |
| `--accent`, `--up`, `--down` on glass over worst case | 2.37 to 3.30 (dark over white), 2.56 to 2.97 (light over black) | FAIL: only `--label` may sit on glass (tabs, topbar, floating button) |
| System green #34c759 on white | 2.22 | FAIL, never use for text |

## Classes
**Layout:** `.page` (centred column, bottom padding clears tab bar), `.page__title`, `.topbar` + `.topbar__title` (glass, sticky, safe-area top), `.tabbar` > `.tab` (glass, fixed, `aria-current="page"` marks the selected tab; four tabs: Watchlist, Market, Agents, About, never hidden), `.stack`, `.stack-lg`, `.row`, `.row--between`, `.grow`.
**Type:** `.t-large-title`, `.t-title`, `.t-headline`, `.t-body`, `.t-footnote`, `.t-caption`, `.num` (tabular figures), `.section-title`.
**Surfaces:** `.card` (solid), `.card--flush`, `.glass` (generic, controls only).
**Change:** `.change` with `--up/--down/--flat`; `.chip` (pill; combine `class="chip change change--up"`); `.arrow`.
**Watchlist:** `ul.stock-list > li > a.stock-row` containing `.stock-row__symbol`, `.stock-row__name`, `.stock-row__end` (`.stock-row__price` and a `.chip`); `.stock-row__remove` for a 44px remove button.
**Search:** `.search`, `.search__input` (needs a real `<label>`, use `.visually-hidden` if the design hides it), `.search__results`.
**Score:** `.score-dial[data-band]` > `.score-dial__inner` > `.score-dial__value` + `.score-dial__scale` ("out of 100"). Put `role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow aria-label` on `.score-dial`. Verdict: `.verdict.verdict--strong|good|flat|weak|rough`. Bands: 80+ strong, 60-79 good, 40-59 flat, 20-39 weak, 0-19 rough (`.claude/skills/mood-score`). `.reasons > li` with `.reasons__sign` (`+` or `−`, `--up`/`--down`) then text. `.skeleton--dial`, `.skeleton--line` while loading.
**Content:** `.news-list > li > a.news-item` with `.news-item__headline` and `.news-item__meta` (use `textContent`); `.disclaimer` ("For information only. Not financial advice.").
**Banners:** `.banner.banner--offline|stale|error` (glyph from CSS, text from HTML; use `role="status"` or `role="alert"` for errors).
**Buttons:** `.btn` + `--primary|--secondary|--destructive|--google|--floating|--block`.
**Forms:** `.field` > `label.field__label` + `.field__input` + `.field__hint` + `.field__error` (link with `aria-describedby`, set `aria-invalid="true"`); `.field--invalid`.
**Chat:** `.transcript` (give it `aria-live="polite"`), `.bubble.bubble--user|agent` with `.bubble__who`, `.composer`, `.proposal` (+ `.proposal__actions`), `.diff` with `.diff__file` and `.diff__line.diff__line--add|del|ctx` (background tint plus a `+` or `−` sign from CSS; put the real line text inside, and keep the sign out of the HTML to avoid doubling).
**Overlays:** `<dialog class="dialog">` + `.dialog__actions` (open with `showModal()`, focus returns to the opener); `.sheet` (install hint, solid, bottom).
**Accessibility helpers:** `.visually-hidden`, `.skip-link` (first child of `<body>`, targets `<main id="main">`), global `:focus-visible` ring (3px `--focus`).

**Added in step 12 (wave 2):**
- `.app-footer`: centred wrapping row of links, each 44px tall; bottom padding `96px + env(safe-area-inset-bottom)` so the tab bar never covers it. A `.page` directly before it drops its own bottom padding (`.page:has(+ .app-footer)`) to avoid double space. Footer sits on the solid page background, so `--accent` links are allowed.
- `.btn--link`: button or anchor drawn as an underlined `--accent` text link, `min-height` 44px. Solid backgrounds only, never on glass.
- `.topbar__title`: `--label`, no underline, 44px tall. Rule: only `--label` text on glass (accent is 2.37 to 3.30:1 on worst-case glass, see the contrast table).
- `.topbar__links`: flex row of `a` (`--label`, 44px; `[aria-current="page"]` gets the track pill, bold and underline). `nav.mjs` hides it below 768px with `hidden`.
- `.segmented` > `.segmented__link`: About control (How it works / Resources) on a solid page. Selected is `[aria-current]` (any value): raised surface pill, bold and underline, plus a 2px `--label` outline under `prefers-contrast: more`; not colour alone. `--label` on `--surface` 17.01 / 15.63 and on `--track` 13.55 / 10.42.
- `.verdict-table`: full-width table, header row in footnote `--secondary-label`, first-column `th scope="row"` in `--label`, hairline rows.
- `.bullets`: disc list with 1.25rem left padding (the reset removes bullets everywhere else), 8px between items.
- `.news-item__headline`, `.news-item__meta`: now `display: block` (they are spans).
- `h1[tabindex="-1"]:focus, main:focus`: no outline. Programmatic focus only; all real controls keep the 3px `:focus-visible` ring.
- `.row-actions`: `flex: none` so remove/action buttons never shrink.
- `.row--wrap`: `.row` that wraps, with 8px row and 12px column gap.
- `.stock-row__symbol` and `.stock-row__name` are now `display: block` (symbol above name, no run-on text); name has `min-width: 0` so it ellipsises.
- Search under 400px (`max-width: 24.99rem`): inside `.search .row` the input takes its own line and the Search button is full width, so the placeholder "Name or symbol, like Apple or AAPL" is not truncated. Above 400px it stays one row.
- `.agent-card` (added for `agents.html`): a `<button class="card agent-card">`, full width, left aligned, 64px minimum, hairline border; its child spans stack.
- Light `--up` stays `#1a7b35` (Ari's fix).

## Composing a page
```
<body>
  <a class="skip-link" href="#main">Skip to content</a>
  <header class="topbar"><h1 class="topbar__title">Market Mood</h1></header>
  <main id="main" class="page"> ...cards... <p class="disclaimer">For information only. Not financial advice.</p></main>
  <nav class="tabbar" aria-label="Main"><a class="tab" href="/" aria-current="page">Watchlist</a> ...</nav>
</body>
```
Banners go first in `.page`. Add `<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">` so safe-area insets work.

## Icons
Original mark: a rising line with an end dot on a blue gradient. `icon.svg` is a rounded square; `icon-maskable.svg` is full-bleed with all marks inside the 80% safe-zone circle (radius 410 of 1024). Pip must rasterise PNGs (192, 512, apple-touch 180) from these; I did not generate PNGs.
