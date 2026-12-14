---
name: accessibility-checklist
description: WCAG 2.2 AA checklist for Market Mood - contrast (also on glass), non-colour signals for up/down, keyboard, focus, live regions, axe scans.
---
# Accessibility checklist

- Contrast ≥ 4.5:1 body text, ≥ 3:1 large text and UI parts, measured on the **worst-case** background behind glass.
- Up/down never colour-only: sign (+/−), arrow glyph with `aria-hidden`, and words ("up 2.1 percent") in accessible names.
- Score: `role="meter"` or text equivalent with `aria-valuenow`, plus verdict text.
- Every control keyboard reachable, visible `:focus-visible` ring, logical order, skip link.
- `aria-live="polite"` on the score region and the chat transcript; errors announced.
- Forms have labels; errors linked with `aria-describedby`.
- Respect `prefers-reduced-motion`, `prefers-contrast`, `prefers-reduced-transparency`.
- Run `@axe-core/playwright` on every page; zero serious or critical violations is the release bar.
