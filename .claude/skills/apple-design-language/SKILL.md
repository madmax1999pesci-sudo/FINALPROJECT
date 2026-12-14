---
name: apple-design-language
description: Market Mood's Apple-inspired look and feel - Liquid Glass materials, HIG layout, typography, touch targets, motion and colour. Use for any visual or interaction work.
---
# Apple design language (inspired, not copied)

- **Type:** system font stack `-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif`; large title 34/41, title 22/28, body 17/22, footnote 13/18. Support Dynamic Type via `rem`.
- **Glass:** cards use translucent fill (`rgba(255,255,255,.55)` light / `rgba(28,28,30,.55)` dark) with `backdrop-filter: blur(20px) saturate(180%)`, 1 px hairline border, 20 px radius. Always provide a solid fallback when `backdrop-filter` is unsupported or `prefers-reduced-transparency`.
- **Colour:** semantic tokens in `public/css/tokens.css` (`--up`, `--down`, `--flat`, `--label`, `--secondary-label`, `--bg`). Up/down colours must pass 4.5:1 for text.
- **Layout:** safe-area insets (`env(safe-area-inset-*)`), bottom tab bar on phones (Watchlist, Market, Agents, More), 16 pt margins, 44 × 44 pt minimum touch targets.
- **Motion:** short (200-300 ms) ease-out; disable for `prefers-reduced-motion`.
- No Apple logos, SF Symbols files, or trademarked assets.
