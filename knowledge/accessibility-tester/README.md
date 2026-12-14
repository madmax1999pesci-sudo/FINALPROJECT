# Knowledge: accessibility-tester (Ari)

Read in this order:
1. `docs/wcag-contrast-and-color.md`: 1.4.3 and 1.4.1 (before any colour review).
2. `docs/apple-accessibility.md`: Apple's hit targets, contrast table, text size.
3. `examples/contrast.mjs`: run it; it computes ratios, including text over glass.
Also: `knowledge/qa-engineer/docs/playwright.md` (axe scans).

Known findings (2026-12-14): bright system green `#34c759` on white is 2.22:1 (FAIL for text); use `#1a7f37` (5.08:1). White text on 55% dark glass over a white image is 3.53:1 (FAIL): add a dim layer or use a thicker material.
