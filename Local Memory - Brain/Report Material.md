# Report Material — "what we found, and how we solved it"

Harshit, 4 Dec 2026, about the security-review write-up: *"this are great, that's what I wanted from you these things will punch great in that report that we solved this this things and how … save this too properly word by word in local memory so that we can use these things to prepare the report."*

**Rule for this file:** every time we find and fix something worth telling, add an entry here in the same style:

- what was wrong, in plain words;
- why it mattered;
- what we changed;
- how we proved the fix works.

Entries are kept word for word as they were told to Harshit, and never rewritten afterwards. The final submission document is built from this file.

---

## Entry 1 — Independent security review (4 Dec 2026, ~18:10 IST)

**Context:** a separate AI agent reviewed the whole codebase read-only against a written threat model:

- spending the demo key;
- cross-site scripting (XSS);
- data exfiltration;
- denial of service;
- headers;
- secrets;
- rate limits.

Results:

- It found no critical or high-risk problems.
- It confirmed one medium and three low issues.
- All four were fixed and tested: 54/54 tests, clean production build, commit 7e57b43.

**Verbatim, as reported to Harshit:**

> **What it found and what I changed:**
>
> - **Medium: someone could drain your $2 in about a minute.** The browser sends the conversation history back to our server with each question. A script outside a browser could fake that history, padding it out or steering Claude off-topic, and use our server as a free general-purpose Claude.
>   - **Fix:** the server now signs every reply it sends and rejects any history it didn't sign, so faked history is refused. Tool results are only accepted as answers to tool calls the server signed.
>   - **Tighter limits:** questions are capped at 1,200 characters and each request at 60,000 characters in total. Each answer's length cap is halved.
>   - **Smaller allowances:** 12 calls a minute and 60 a day per visitor (a typical question uses 2–3 calls), and 500 a day per server instance.
>   - Tests confirm that an edited reply and an invented reply are both refused, while a normal multi-question conversation still works end to end.
> - **Low: the per-visitor limit could be dodged by switching IPv6 addresses.** One person on IPv6 can control billions of addresses. All addresses on one connection now count as one visitor.
> - **Low: oversized requests could be read fully into memory before being rejected.** The body is now counted byte by byte as it arrives, and reading stops at 120 KB.
> - **Low: my code comment overclaimed what the security headers protect against.** The protection against injected scripts actually comes from never rendering data, uploads or model replies as HTML. The comments and README now say that plainly.
>
> Even with these fixes, someone determined could rotate IP addresses and use up the $2. That's why the spend cap you set in Anthropic is the final backstop: once it runs out, the app asks visitors for their own key instead.

**Technical detail for the report appendix:**

| Finding | Fix | Proof |
|---|---|---|
| Forged history / padding / free-proxy use of the demo key | HMAC-SHA256 signature on every assistant turn, verified on every call; tool results bound to signed tool calls; per-request character caps; output cap 4,096 → 2,048 tokens; limits 12/min, 60/day per visitor, 500/day per instance | Tests: an edited turn and an invented turn are refused; a real multi-question conversation passes through the real route |
| Rotating IPv6 addresses resets limits | Visitors keyed by IPv6 /64 network | Test: addresses inside one /64 share a key |
| Chunked body without Content-Length buffered whole; size counted in characters, not bytes | Byte-counted stream read, cancelled past 120 KB | Test: a 400 KB chunked body gets HTTP 413 |
| Comment overclaimed CSP protection | Comments and README corrected; HSTS `preload` removed | — |

Files: `Code/src/lib/copilot/proof.ts`, `schema.ts`, `rate-limit.ts`, `Code/src/app/api/copilot/route.ts`, tests in `Code/src/lib/copilot/__tests__/copilot.test.ts`.

---

## Earlier wins today, for the report (summarised from the Build Log; full detail there)

These were found and fixed before this file existed. Each also has a row in `Logs/Build Log.md` and `DECISIONS.md`.

| What was wrong | Why it mattered | What we changed | Proof |
|---|---|---|---|
| The Checkout API root cause was right in only 14 of 20 runs | Hand-picked demo runs had hidden it; the passive graph lost the real cause → failure path | The experiment evidence now overrides the passive data: it repairs missing paths, flips arrows an experiment contradicts, and tests what changed first | 19/20 runs correct, graded over 20 consecutive seeds on the landing page |
| Fix predictions were off by up to 36 points in 3 runs | A reversed arrow made "add more pods" look like a cure | Arrow refutation using common random numbers: a true effect cannot stay exactly unchanged when its cause moves | 19/20 predictions within 5 points of the replay |
| One fragile extra link on the showcase run | It appeared in only 37% of bootstrap re-runs, so it was noise | Stability selection: keep only links found in at least 50% of re-runs | Factory precision 97.7% → 98.2% |
| The marketing campaign was shown as a "decoy" | It is a real upstream cause, and calling it harmless was wrong | A decoy now needs an experiment proving it has no effect | Correct labels in both systems |
| The app crashed with "Engine stopped." on load | React's development double-mount killed the worker mid-request | A ticket guard ignores superseded requests | Verified in the browser |
| All graph nodes were drawn in one corner | A CSS animation overrode the SVG positions | Position on an outer group, animate an inner group | Verified in the browser |
| The page overflowed on phones and the chart text was unreadable | Grid items need `min-width: 0`; the chart was scaled, not drawn at real size | Fixed both; the chart is drawn at its measured pixel width | Checked at 375 px |
| The copilot silently lost its "steps taken" list | `onStep?.(steps.push(...))` skips its arguments when there is no callback | The step is recorded first, then the callback runs | A unit test caught it before any user did |
| 3 accessibility errors (WCAG 2.2 AA) | Screen-reader users could not navigate the tabs or the graph | Fixed the tab ↔ panel links, the graph role and the heading order | axe-core: 0 violations on every page and tab |

---

## 5 Dec 2026: three problems found by testing the redesign, fixed and proven

**In plain words (for the report):**

> When Harshit tried the local build, the free demo copilot "did not work". We checked before touching any code: the server had no key, because the private settings file (`.env.local`) did not exist yet, so the app was correctly saying the demo was switched off. We created that file with a fresh signing secret and an empty key line for Harshit to fill in himself, so the key never passes through chat.
>
> Testing the new guided tour in a real browser found two layout bugs that the code review missed. On step 2 the explanation card was drawn 274 pixels above the top of the screen, because the graph is taller than the window and the card tried to sit "above" it. On a phone, step 1's highlight was a thin column, because it measured the panel while its entrance animation was still running. The card now always stays inside the screen, and the highlight re-measures itself once the animation ends.
>
> An independent security agent then reviewed the new code. It found no serious issues, but one subtle one: a shared link like `/twin?ask=…` opened the chat with that text already typed in. Someone could hide extra instructions on lines below an innocent first line, and the visitor would send them with a single Enter. Now the link only works for the three questions we wrote ourselves; anything else is ignored and removed from the address bar.

**Technical detail for the report appendix:**

| Finding | Fix | Proof |
|---|---|---|
| "Demo copilot not working" | Diagnosed first: no `.env.local`, so no key, and the 503 "not switched on" answer was correct. Created the file (mode 600, git-ignored) with a generated HMAC secret and an empty `ANTHROPIC_API_KEY=` | The server reads the secret; the chat explains the demo is off and offers own-key mode |
| Tour card off-screen (top −274 px) when the target is taller than the window | Card placed in viewport coordinates: below → above → pinned to the bottom; re-placed on scroll | All 6 steps measured in the browser: every card fully on screen |
| Tour spotlight measured mid-animation on phones; the sticky toolbar covered the target | `ResizeObserver` plus a late re-measure; `scroll-margin-top` on `[data-tour]` | Spotlight matched the panel to the pixel (box = panel ± 10 px padding) at 375 px |
| The open chat added duplicate banner/contentinfo landmarks (axe, moderate) | Its `<header>`/`<footer>` became `<div>`s | axe-core: 0 violations in 42 scans |
| `?ask=` could pre-fill attacker text into a focused chat (low) | Exact-match allow-list of our starter questions (`starterFromParam`); the parameter is always stripped | 4 unit tests, including the hidden-lines injection; browser check of both links |

Files: `Code/src/components/tour/GuidedTour.tsx`, `Code/src/lib/copilot/starters.ts` (+ tests), `Code/src/components/twin/TwinApp.tsx`, `Code/src/components/copilot/CopilotLauncher.tsx`, `Code/src/app/globals.css`, `Code/next.config.ts`.


---

## 5 Dec 2026 (afternoon): Harshit's review of the redesign, fixed and proven

**In plain words (for the report):**

> Harshit reviewed the new dashboard on his own laptop and found three things. First, the logo on the dashboard had lost its violet tile. The page held two copies of the logo, a phone one hidden on desktop and a desktop one, and both used the same name for their colour gradient. The browser took the gradient from the hidden copy and drew the visible tile empty. Each copy now has its own gradient.
>
> Second, he asked for a menu button. It now sits next to the logo: on a laptop it hides and shows the left section panel, keeps the reader's place on the page, and remembers the choice; on a phone, where there was no panel at all, it opens the same list as a slide-in drawer.
>
> Third, the side panel lit the wrong section near the end of the page ("Ask the twin" stayed lit after clicking "Limits"). The rule picked "the first section touching the top half of the screen", which the tall card above the short last card always won. It now lights the section being read, lets the last section win at the bottom of the page, keeps the entry you clicked lit until you scroll yourself, and a shared `#limits` link now really scrolls there.

**Technical detail for the report appendix:**

| Finding | Fix | Proof |
|---|---|---|
| Dashboard logo tile blank (only the ember dot showed) | `Mark` uses `useId()` for a per-copy gradient id; a shared id resolved to the `display:none` phone copy | Browser zoom at 1440 px and 375 px: full violet tile in both |
| No way to hide the section panel; no section list on phones | Menu button (`List` icon, `aria-expanded`/`aria-controls`); panel state in `localStorage` via `useSyncExternalStore`; a native modal `<dialog>` drawer below 1280 px (focus trap, Escape and inert page for free) | Real-mouse toggle kept the graph card at the same screen position; phone drawer pick landed on the chosen section |
| Scroll-spy lit "Ask the twin" while "Limits" was on screen; `#limits` links did not scroll | The last section past a 30 % reading line wins, the bottom of the page counts, ties in one row go to the left card, and a click pins until user scroll; the hash target is re-scrolled until the layout settles | Browser checks: `#limits` deep link, manual scroll, click on "Details", phone drawer |
| A smooth scroll from the drawer stopped one section early (focus returned on close interrupted it) | Close the dialog, then `scrollIntoView` on the next frame and `pushState` the hash | Phone drawer → "Timeline" lands on Timeline, and it is lit when reopened |

Checks after the change: tsc, eslint and prettier clean; vitest 94/94; production build passes; axe-core 0 violations in 42 scans (15 dashboard states + 6 landing/chat/tour states, × 1280/375 px).


---

## 5 Dec 2026 (afternoon, part 2): menu rail, "Details" fix, security review, run history

**In plain words (for the report):**

> Harshit tested again and found that clicking "Details" in the side panel lit "Causal graph" instead. The graph and the details sit side by side, so both links scroll to the same place, and the panel is meant to keep the clicked entry lit until the reader scrolls. A laptop trackpad keeps sending small scroll events for about a second after a click, and the panel read those as the reader scrolling, so it gave up the clicked entry. The panel now ignores those events for 1.2 seconds after a click, and the card you jumped to flashes a soft blue ring so you can see which one you asked for. Harshit's point was fair: one tester had missed this, so we added a second, independent tester agent that uses real mouse and trackpad input.
>
> The menu button now animates. On a laptop, closing the panel folds it into a narrow rail of icons (each icon shows its name on hover), and the logo folds to its symbol at the same time. Opening it slides the labels and the word "CausalTwin" back in. The page keeps your place while it moves. The "N" badge in the bottom corner was Next.js's development tool, which only shows on the developer's machine. It is now switched off. The browser tab now reads "CausalTwin | Diagnose a failing system".
>
> A fresh security review of the AI copilot found four things worth fixing before the public link goes out:
>
> 1. **Signed answers could be reused.** Each AI answer carries a signature so the browser cannot fake past answers. But the signature covered only the answer itself, so a signed answer could be pasted into a different conversation. It now also covers everything said before it.
> 2. **No order check.** A conversation could be padded with several user messages in a row. Turns must now alternate.
> 3. **No spending ceiling.** Rate limits counted requests, not money. The server now adds up the real cost of each answer from the token counts the API reports. It stops the free demo for the day once a set budget is reached ($1.50 by default, set with `COPILOT_DEMO_BUDGET_USD`).
> 4. **Junk requests used up real visitors' allowance.** Malformed requests were counted against the limits before they were checked. Now only valid requests count.
>
> The review also found that a CSV column named `constructor` or `toString` clashed with built-in JavaScript names. Those names are now treated like any other column.
>
> Last, Harshit asked about history and activity logs for company use. We added them without a login or a server database, so nothing about a company's data leaves the browser. Every analysis is saved as a short summary in the browser: root cause, failure rate, the fix, and when it ran. The data itself is never saved. A simulated run can be reopened exactly. Any two runs can be compared side by side, with the changed rows highlighted. An activity log records analyses, uploads, report exports, copied links and reopened runs. Both lists download as CSV, and stored entries are checked when read back, so a tampered entry is dropped. Team workspaces, sign-in and a server-side audit log are the next step on the roadmap, not something we rushed in on the last day.

**Technical detail for the report appendix:**

| Finding | Fix | Proof |
|---|---|---|
| Click on "Details" fell back to "Causal graph" on a trackpad (momentum `wheel` events released the pin) | `PIN_GRACE_MS = 1200` after a pin; `[data-flash]` ring on the target card (static under reduced motion) | Browser: Details click + simulated momentum stays lit; ring visible |
| Menu had no animation; collapsed state hid everything | Grid column animates 208 px ↔ 40 px (`transition-[grid-template-columns]`), labels fold with `.ct-rail-label`, `title` tooltips when folded; logo wordmark folds with the rail; scroll anchor held during the 300 ms transition | Browser at 1440 px: icon centres and logo aligned at y = 33 px; place on page kept |
| Next.js dev "N" badge on screen | `devIndicators: false` | Gone in dev; never in production builds |
| Tab title "Diagnose a failing system · CausalTwin" | Title template `CausalTwin \| %s` | Tab reads "CausalTwin \| Diagnose a failing system" |
| Copilot proof not bound to its conversation (replay) | `signTurn(prefix, content)` HMACs `canonicalJson({ prefix, content })` | Unit test: a signed answer moved into another conversation → 400 |
| Turns did not have to alternate | `checkConversation` rejects two turns in a row from one role | Unit test: padded conversation → 400 |
| No daily spend cap | `costOf(usage)` at Opus 5.5 prices; `budgetLeft()` checked before any model call; `recordSpend()` after; daily reset; env `COPILOT_DEMO_BUDGET_USD` (default 1.5) | Unit tests: cut-off returns 503 with no model call; resets next day |
| Invalid requests consumed rate-limit tokens | Origin → type → size → schema → signature → budget → *then* `takeToken` | Unit test: 30 junk requests, then a valid one still succeeds |
| CSV header `constructor`/`toString` collided with `Object.prototype` | Reserved-name set seeded from `Object.getOwnPropertyNames(Object.prototype)`; `Object.hasOwn` in FixPanel | Unit test with those column names |
| (Harshit's request) History and activity log for company use | `lib/history/store.ts`: Zod-validated localStorage (`ct-history-v1`), 50 runs / 300 lines, dedupe by run key, the same analysis within 5 s logged once, CSV with formula-injection guard; `HistoryDialog` with Runs / Activity tabs, Compare, Open, two-step Clear | 8 unit tests; browser: compare, reopen, both CSVs, clear, 375 px bottom sheet |
| Phone header wrapped to two rows after the History button was added (needed 258 px, had 247 px at 375 px) | "Report" is icon-only below 400 px (label kept for screen readers) | Browser at 375 px: one row |
| The axe script's "open chat" selector would have hit the new menu button (it also has `aria-controls`) | Selector excludes `aria-controls^=section`; two History states added | Script logs "history open: true" before the scan |

Checks after the change: tsc, eslint and prettier clean; vitest 111/111; `npm audit --omit=dev` 0 vulnerabilities; production build passes; security headers present; cross-origin POST to `/api/copilot` → 403; axe-core 0 violations in 46 scans (15 dashboard states + 8 landing/chat/tour/history states, × 1280/375 px).


---

## 5 Dec 2026 (13:00–13:30): the independent QA tester's findings, fixed and proven

**In plain words (for the report):**

> A second, independent tester agent used the production build the way a person would: real mouse clicks, scroll wheel, keyboard, touch, four screen sizes, uploads and every report format. It found three serious problems and several small ones, and we fixed all of them the same day.
>
> The most important was in the causal graph itself. A link that skipped a row of the drawing was drawn as one straight curve, so it passed under the boxes in between. "Coolant flow → bearing temperature" ran under three other boxes and looked like "coolant flow → spindle speed". In a tool whose whole point is to show what causes what, that is a real error, not a cosmetic one. Long links now get an invisible stop in every row they cross, placed in a gap between boxes, so every line runs between boxes and never under one. A new automated test checks this on 20 real graphs in both drawing directions.
>
> The side panel never lit "Ask the twin" while scrolling: near the end of the page the short last cards can never reach the reading line, so the highlight jumped straight to "Limits". The reading line now slides down to the bottom of the screen over the last stretch of the page, so every card gets its turn. The guided tour now also tells the panel which card it is showing. On tablets, jumping to a card hid its top under the toolbar, because the toolbar wraps onto two rows there; the page now measures the toolbar's real height.
>
> Smaller fixes: the landing page's "use your own CSV" buttons now open the upload window. The PDF report no longer lists a cause worth 0.2 points as a second root cause, so it names what the dashboard names. A number column with a few text cells like "error" is no longer thrown away, which could have hidden the real root cause; those cells are treated as gaps and the user is told how many. Units are split off uploaded column names ("fan speed" with unit "%"). Numbers read the same everywhere ("7,587 rpm", "52.7%"). A risk is never shown as a falsely certain "0.0%". The chat's greeting bubble only appears where it covers nothing readable. The footer and the logo's focus ring were tidied.

**Technical detail for the report appendix:**

| Finding (QA rank) | Fix | Proof |
|---|---|---|
| 1. Edges spanning several layers drawn under intermediate nodes | Sugiyama waypoints: one virtual node per skipped layer (12-unit slot), ordered with the barycentre sweep (6 sweeps); `edgeGeom` routes through them (S-curve between layers, straight through each layer's gap) | `layout.test.ts`: 10 seeds × 2 systems × 2 graphs × 2 orientations, every waypoint clears every box by > 8 units; browser path sampling: 0 node crossings on CNC, CNC truth view, Checkout and the landing graph |
| 2. Scroll-spy skipped "Ask the twin"; tour lit the previous card | Reading line slides from 30 % to the bottom over the last `innerHeight − line` px of scroll; tour dispatches `ct:section-focus` to pin | Stepped scroll at 1440×900 and 1920×1080: Overview → Causal graph → Timeline → Ask the twin → Limits |
| 3. 768 px: card tops under the two-row toolbar | `--ct-header-h` from a `ResizeObserver` on the header; `scroll-margin-top: calc(var(--ct-header-h) + 16px)` on all anchors | Drawer picks at 768×1024: every card top at 127 px under a 111 px bar |
| 4. Landing "own CSV" buttons opened a plain `/twin` | `/twin?upload=1` opens the upload dialog (one-shot, removed from the URL) | Browser click: dialog open, URL clean |
| 5. Report listed Spindle speed (0.2 pts) as a root cause | Second root causes need ≥ 10 % of the top cause's contribution | Test fails without the fix, passes with it |
| 6. One text cell dropped a whole numeric column; nested-bracket message | Column kept when ≥ 50 % of filled cells are numbers; text cells become gaps and are counted for the user; reasons without brackets | 3 unit tests |
| 7. Greeting bubble covered the hero's tour link / footer | Shown only when nothing readable is under its box (sampled grid), retried up to 6 times, hidden on scroll | Landing hero: held back; workspace: shown |
| 8. Units in sentences, cut labels | `splitUnit` ("Fan speed (%)" → "Fan speed", "%"); labels cut at a word boundary, with a hover title | Unit tests |
| 9. "7587" vs "7,587"; "52.7 %" | One number style in engine sentences and `formatValue` | Browser: "from 7,587 to 9,021 rpm" |
| 10. "0.0% (90% range 0.0%–0.0%)", logo focus ring, ragged footer | `formatRisk` shows "<0.1%"; logo links padded; footer = app link + even 2 × 2 grid | Unit test; screenshots |

Not changed: the console's CSS preload warning comes from Next.js's own chunk preloading, not our code.

Checks after the fixes: tsc, eslint and Prettier clean; vitest 122/122; production build passes; axe-core 0 violations in 46 scans.
