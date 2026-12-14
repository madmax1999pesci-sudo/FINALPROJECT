# Expert roster

Decision recorded: **Market Mood is a PWA on Netlify**: a static front end, Netlify Functions for the Finnhub, Claude and GitHub calls, and no other servers.

## The team

| # | Agent | Required? | One-line job |
|---|---|---|---|
| 1 | `orchestrator` | required | The lead you talk to: plans work in waves, launches every expert whose inputs are ready in parallel, passes results between them, runs peer reviews and reports back. |
| 2 | `agent-builder` | required (meta) | Builds, fixes and improves the agents, skills and knowledge folders themselves. |
| 3 | `software-architect` | required | Owns the system shape, folder layout, interfaces between front end and functions, and the decision records. |
| 4 | `finnhub-integrator` | required (API expert) | Owns every Finnhub call: endpoints, fields, caching, rate limits, error handling, and the mood-score inputs. |
| 5 | `pwa-mobile-engineer` | required | Manifest, service worker, offline mode, install on iPhone and Android, phone layout. |
| 6 | `security-engineer` | required | Secrets, auth checks, the commit allow-list, headers, rate limits, threat model; can block any release. |
| 7 | `agent-console-engineer` | required | The Agents page back end: Claude Messages API calls, the `propose_change` tool, diffs, and atomic GitHub commits on Approve. |
| 8 | `ui-designer-apple-liquid-glass` (**Sable**) | required | Visual design: Apple-style Liquid Glass look, colour, type, the score dial, dark mode, design tokens. |
| 9 | `ux-designer-apple-hig` (**Wren**) | required | Flows and interaction per Apple's Human Interface Guidelines: navigation, empty/error/offline states, copy. |
| 10 | `qa-engineer` | required | Test plans, unit and function tests, Playwright end-to-end tests on phone viewports, the release gate. |
| 11 | `netlify-engineer` | required | `netlify.toml`, Functions runtime, Blobs, environment variables, headers, redirects, deploys and limits. |
| 12 | `accessibility-tester` | added | An app that shows money moving in red and green must not rely on colour; checks WCAG 2.2 AA, screen readers, contrast on glass. |
| 13 | `link-checker` | added (small job) | Checks every link in docs, Resources page and knowledge notes still works and points at official sources. |
| 14 | `supabase-auth-engineer` (**Sol**) | added (step 11) | Login with Supabase Auth: email and password, Continue with Google, the `profiles` table with roles and RLS, and the server-side token and role check on every `/api/agents/*` function. |

Not hired (and why): a backend/database engineer (no database except Supabase Auth and `profiles`, owned by `supabase-auth-engineer`), a data scientist (the score is a small documented formula), a financial-compliance expert (we show a "not financial advice" note; revisit if the app ever gives recommendations).

## Skills and who shares them

| Skill (`.claude/skills/<name>/`) | What it teaches | Shared by |
|---|---|---|
| `team-workflow` | How the team works: waves, hand-offs through the orchestrator, peer review, definition of done | all agents |
| `knowledge-first` | Read your `knowledge/<agent>/` folder before answering; cite sources; never invent API fields | all agents |
| `git-conventions` | Commit message format, small commits, push to main, never commit secrets | orchestrator, agent-builder, all engineers, agent-console-engineer |
| `secure-by-design` | Secrets only in Netlify env, server-side auth, allow-lists, input validation, headers | security-engineer, agent-console-engineer, netlify-engineer, finnhub-integrator, software-architect, qa-engineer, supabase-auth-engineer |
| `finnhub-api` | How we call Finnhub: endpoints, fields, header auth, caching TTLs, 429 handling | finnhub-integrator, software-architect, qa-engineer, netlify-engineer |
| `mood-score` | The 0 to 100 formula, bands, reasons, disclaimer | finnhub-integrator, ux-designer-apple-hig, ui-designer-apple-liquid-glass, qa-engineer |
| `pwa-offline` | Manifest, service-worker cache strategies, iOS install hint | pwa-mobile-engineer, netlify-engineer, qa-engineer, ux-designer-apple-hig |
| `netlify-platform` | Function signature, `config.path`, env vars, Blobs, time limits, `netlify.toml`, `_headers` | netlify-engineer, finnhub-integrator, agent-console-engineer, software-architect, supabase-auth-engineer |
| `agent-console-protocol` | Chat request shape, model mapping, `propose_change` tool, path allow-list, atomic commit | agent-console-engineer, security-engineer, qa-engineer, agent-builder |
| `apple-design-language` | Liquid Glass materials, HIG layout, type, touch targets, motion | ui-designer-apple-liquid-glass, ux-designer-apple-hig, accessibility-tester, pwa-mobile-engineer |
| `accessibility-checklist` | WCAG 2.2 AA checks, axe scans, non-colour signals | accessibility-tester, ux-designer-apple-hig, ui-designer-apple-liquid-glass, qa-engineer |
| `testing-playbook` | `node --test` unit/function tests with mocked fetch, Playwright e2e, fixtures, release gate | qa-engineer, accessibility-tester, every engineer |
| `agent-authoring` | How to write an agent file, a skill, a knowledge folder | agent-builder, orchestrator |
| `supabase-auth` | Publishable vs secret keys, supabase-js auth calls, Bearer token to functions, server-side `getUser`/`getClaims` plus role from `public.profiles`, redirect URLs, promoting the super admin | supabase-auth-engineer, security-engineer, agent-console-engineer, qa-engineer |
