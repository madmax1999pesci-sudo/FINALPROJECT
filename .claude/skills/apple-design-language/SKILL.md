---
name: apple-design-language
description: Market Mood's Apple-inspired look and feel - Liquid Glass materials, HIG layout, typography, touch targets, motion and colour. Use for any visual or interaction work.
---
# Apple design language (inspired, not copied)

- **Type:** system font stack `-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif`; large title 34/41, title 22/28, body 17/22, footnote 13/18. Support Dynamic Type via `rem`.
- **Glass (Liquid Glass, per Apple HIG Materials):** "Liquid Glass forms a distinct functional layer for controls and navigation elements" and "Don't use Liquid Glass in the content layer." So glass is used **only** on the tab bar, navigation bar and floating buttons. Content (score card, news, chat) uses solid `--surface`. Glass = `rgba(255,255,255,.72)` light / `rgba(28,28,30,.72)` dark + `backdrop-filter: blur(20px) saturate(180%)`, 1 px hairline border. Use it sparingly; over bright content add a 35% dark dimming layer; always a solid fallback for no `backdrop-filter`, `prefers-reduced-transparency` or `prefers-contrast: more`.
- **Colour:** semantic tokens in `public/css/tokens.css` (`--up`, `--down`, `--flat`, `--label`, `--secondary-label`, `--bg`). Up/down colours must pass 4.5:1 for text: light `--up: #1a7f37` (5.08:1), not system green `#34c759` (2.22:1 on white).
- **Layout:** safe-area insets (`env(safe-area-inset-*)`), bottom tab bar on phones with single-word labels (Watchlist, Market, Agents, About); no overflow "More" tab and never hide a tab (HIG Tab bars), 16 pt margins, 44 × 44 pt minimum touch targets.
- **Motion:** short (200-300 ms) ease-out; disable for `prefers-reduced-motion`.
- No Apple logos, SF Symbols files, or trademarked assets.
