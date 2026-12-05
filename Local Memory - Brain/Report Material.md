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
