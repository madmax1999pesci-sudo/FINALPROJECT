---
name: mood-score
description: The Market Mood 0-100 score - formula, verdict bands, reasons text and the not-financial-advice rule. Use when computing, displaying, or testing the score.
---
# The mood score

Implemented once in `src/shared/score.mjs` as a pure function `scoreMood({ quote, metric, recommendation, marketOpen })` → `{ score, verdict, reasons[] }`. Start at 50, then:

| Term | Formula | Range |
|---|---|---|
| Today's move | `dp * 6` | -30..+30 |
| Day-range position | `((c - l)/(h - l) - 0.5) * 20`, skip if `h == l` | -10..+10 |
| Opening gap | `((o - pc)/pc * 100) * 2` | -5..+5 |
| 52-week position | `((c - lo52)/(hi52 - lo52) - 0.5) * 10`, skip if missing | -5..+5 |
| Analyst trend | `((2sb + b - s - 2ss)/total) * 10` on the newest period, skip if total 0 | -10..+10 |

Clamp each term, sum, clamp 0..100, round. Bands: 80+ **Strong day**, 60-79 **Good day**, 40-59 **Flat**, 20-39 **Weak day**, 0-19 **Rough day**.

Reasons: one short sentence per term that moved the score by at least 1 point, sorted by absolute impact, max 4. Examples: "Up 2.1% today", "Trading near today's low", "Most analysts rate it Buy".

Always show: the number, the verdict word, the reasons, "As of <time>" (and "Market closed: as of last close" when closed), and **"For information only. Not financial advice."**
