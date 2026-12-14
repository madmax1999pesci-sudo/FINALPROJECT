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
- Colour (light / dark): `--bg`, `--surface`, `--surface-2`, `--label`, `--secondary-label`, `--separator`, `--track`, `--up` #1a7f37 / #30d158, `--down` #c4271d / #ff6961, `--flat`, `--warn` #a15c00 / #ffb340, `--accent` #0a5fd0 / #64a8ff, `--on-accent`, `--on-down`, tinted backgrounds `--up-bg --down-bg --warn-bg --info-bg`, `--focus`, `--scrim`.
- Glass: `--glass-bg`, `--glass-border`, `--glass-filter`, `--glass-shadow`. Replaced by the solid surface under `@supports not (backdrop-filter)`, `prefers-reduced-transparency: reduce` and `prefers-contrast: more` (which also uses a `--label` border).
- Motion: `--dur` 250ms, `--dur-fast` 150ms, `--ease`; both durations become 0.01ms under `prefers-reduced-motion: reduce`, and skeleton/sheet animations are switched off.

## Contrast table (WCAG ratios)
"Verified" = from the knowledge files; "computed" = my hand calculation with the WCAG formula, to be re-run by accessibility-tester with `contrast.mjs`.

| Pair | Ratio | Status |
|---|---|---|
| `--up` #1a7f37 on white | 5.08 | verified |
| `--up` #1a7f37 on `--bg` #f2f2f7 | about 4.5 | computed, borderline: put up/down text on `--surface` or `--up-bg`, not bare `--bg` |
| `--up` #30d158 dark | 9.61 | verified |
| `--down` #ff6961 dark | 6.89 | verified |
| `--down` #c4271d on white | about 5.7 | computed |
| `--warn` #a15c00 on white | about 5.2 | computed |
| `--accent` #0a5fd0 on white; white on accent (primary button) | about 5.9 | computed |
| `--accent` #64a8ff dark on #1c1c1e; `--on-accent` on it | above 6 | computed |
| `--on-down` #fff on `--down` (destructive button) | about 5.7 | computed |
| `--label` on light glass over worst case (black behind, glass 72% white) | about 8.6 | computed |
| `--label` on dark glass over worst case (white behind, glass 72% dark) | about 6.1 | computed |
| `--secondary-label` dark on dark glass over white | about 3.9 | FAIL, so tab labels use `--label` only; never put secondary text on glass |
| `--accent` dark on dark glass over white | about 2.7 | FAIL, so the selected tab is shown by pill, bold and underline, not accent text |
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
