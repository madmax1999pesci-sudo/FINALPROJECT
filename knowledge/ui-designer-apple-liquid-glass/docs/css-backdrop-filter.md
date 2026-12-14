Source: https://developer.mozilla.org/en-US/docs/Web/CSS/backdrop-filter (github.com/mdn/content)
Retrieved: 2026-12-14

# Glass on the web

- `backdrop-filter: blur(20px) saturate(180%)` applies to the area **behind** the element; the element needs a translucent background to see it.
- Feature-detect: `@supports not (backdrop-filter: blur(1px)) { .glass { background: var(--surface-solid); } }`.
- Respect `@media (prefers-reduced-transparency: reduce)` and `(prefers-contrast: more)` → solid surfaces.
