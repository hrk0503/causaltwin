# CausalTwin design v2: "Signal Lab"

Decided 4 Dec 2026, ~21:00 IST, after Harshit's feedback on the v1 look. In his words: the design was good and working, but had "very less animation", the colours were "dull", and he wants a design at the level of his own product's dashboard: "attractive colours, typography, great fonts, scroll animations and GSAP… it should not look we added animation forcefully".

References he gave are mood only and must not be copied:
- his own product's dashboard: saturated colour blocks, heavy rounded display type, black pill buttons, a glowing illustration with signal lines;
- monday.com: a clean white page, product mockups with floating chips, playful but precise.

Our design must be our own.

## Idea

A bright signal lab, where every colour is evidence.

- **The hero visual is the product itself.** The live causal graph appears in a polished frame, with chips floating around it that tell the story: root cause, decoy refuted, fix, replay.
- **Signature motion: signal pulses travelling along causal arrows.** Dashes flow along the path that leads to the failure. This is the one perpetual motion. Everything else animates once, on entry or on change.
- **Decoys get a caution-tape motif.** Yellow and ink stripes say "looks guilty, proven harmless". This is unique to us.

## Colour (tokens in `Code/src/app/globals.css`)

Each hue keeps one meaning across the whole product.

| Hue | Meaning | Text-safe | Vivid fill | Soft tint |
|---|---|---|---|---|
| ember | cause, failure, the causal path | `ember` #c73a06 | `ember-fill` #ff5a1f | `ember-soft` |
| teal (green) | fix, healthy, verified | `teal` #007a52 | `teal-fill` #12c27e | `teal-soft` |
| caution (yellow) | decoy: correlated but no effect | `caution` #7a5300 | `caution-fill` #ffc21a | `caution-soft` |
| signal (blue) | evidence: experiments, data | `signal` #1458e8 | `signal-fill` #2f6bff | `signal-soft` |
| violet | AI copilot and brand | `violet` #5b36f2 | `violet-fill` #6c47ff | `violet-soft` |
| stone | neutral, unknown | `stone` | — | `stone-soft` |

The Tailwind classes follow the token names: `text-ember`, `bg-ember-fill`, `bg-caution-soft`, `text-violet-ink`, and so on.

- **Surfaces:**
  - `paper` #f4f5f9 (page);
  - `card` white;
  - `ink` #0b1020 (navy-black).
  - Dark sections use `bg-ink` with the `.dot-grid` class and the style `--dot: rgb(255 255 255 / .08)`.
- **Brand gradient:** `.bg-brand` and `.text-gradient`, violet #6c47ff → blue #2f6bff. Reserved for the logo, the AI copilot and at most one hero accent. Never on body text.
- **Text contrast rule:** text uses only the text-safe tokens, which are all ≥ 4.5:1 on paper and card, or `ink` on a vivid fill. White text is allowed on violet, ink, signal and the brand gradient. It is NOT allowed on ember-fill, teal-fill or caution-fill, which measure about 3:1. Use ink text on those.

## Type

- **Display:** Bricolage Grotesque, via the `font-display` class (weight 750, tracking −0.035em). For headlines, big numbers and the wordmark.
- **Text and UI:** Figtree (the default `font-sans`).
- **Numbers and data:** JetBrains Mono, via the `.num` class (tabular).
- **Scale:**
  - hero h1 is 56–92 px;
  - section h2 is 40–60 px;
  - card titles are 18–22 px;
  - body is 16–18 px;
  - UI is 13–15 px.
- **No serif, no italic `<em>`** (Bricolage has no italic). Emphasise with colour or weight instead.

## Shape and depth

- Radii: `--r-sm` 10, `--r-md` 14, `--r-lg` 22, `--r-xl` 32. Big colour blocks use `--r-xl`.
- Shadows are cool and navy-tinted: `shadow-card`, `shadow-float`, `shadow-glow` (violet).
- Buttons are pills (`Button` in `components/ui/primitives.tsx`):
  - primary = ink;
  - brand = gradient, for the copilot only;
  - secondary = white with an outline;
  - quiet.
- Badge tones: ember, teal, caution, signal, violet, stone, ink.

## Icons

- **Set:** Phosphor (`@phosphor-icons/react`; `@phosphor-icons/react/ssr` in server components). Use `weight="duotone"` for feature icons and `"bold"` for small UI icons.
- **Why not Font Awesome:** Harshit said "you can use Font Awesome", so it was optional. Mixing two icon sets looks inconsistent, and Font Awesome's duotone style is Pro-only. Phosphor duotone gives the richer, coloured look of his references, and it is already in the bundle.

## Motion (GSAP 3.15 + ScrollTrigger + SplitText; `@gsap/react`)

- **Landing page:** `components/motion/ScrollMotion.tsx`, which is declarative. Mount it once at the end of the page and mark elements with:
  - `data-reveal`, or `="left"`, `"right"` or `"scale"`;
  - `data-reveal-delay`;
  - `data-stagger` on a parent;
  - `data-split` on a heading;
  - `data-count-to` with `data-count-decimals` and `data-count-suffix`;
  - `data-parallax`;
  - `data-draw` on an SVG path or line.
- **App (`/twin`):** animate inside components (`useGSAP` from `@gsap/react`, or the CSS classes `.rise-in` / `.pop-in` with a `--i` style for stagger, or the keyframes in `globals.css`). Never put `data-reveal` on content that mounts late or conditionally. CSS hides it until ScrollMotion scans the page.
- **Easing:**
  - `expo.out` or `var(--ease-out)` for entries;
  - `var(--ease-spring)` for pops;
  - entries take 0.4–0.9 s;
  - hovers and state changes take 150–300 ms.
- **Reduced motion:** everything is instant and visible. CSS animations are handled by the `@media` block in `globals.css`; GSAP must be wrapped in `gsap.matchMedia()` with `'(prefers-reduced-motion: no-preference)'`.
- **Where motion is allowed:**
  - entering the page or a section;
  - a state change (a new run, a tab change, a slider);
  - drawing data (lines, bars, counters);
  - the signal pulse on the causal path.
- **Not allowed:** decorative loops anywhere else. Gentle floats on the chips around the hero graph are the only exception.

## Logo (`components/ui/Mark.tsx`)

- **`Mark`:** a violet→blue rounded tile holding a white open loop that reads as a "C". It starts at a white node and closes on an ember dot in the centre: the root cause, found.
- **`Logo`:** the mark plus a Bricolage wordmark, "Causal" in ink and "Twin" in the brand gradient.

## Guardrails (unchanged from v1)

- **Accessibility:** WCAG 2.2 AA; axe-core must report 0 violations. Keep every `role`, `aria-*` attribute and id that the a11y fixes depend on, including the tabs' `idBase="details"` and the panel ids.
- **Mobile:** works at 375 px wide with no sideways page scroll.
- **Rendering:** never render data, uploads or model output as HTML. React text only.
- **SEO:** the landing page stays a server component (static HTML); only small islands are client components.
- **Performance:** no scroll event handlers (ScrollTrigger only). GSAP is loaded only by components that use it.
- **Originality:** everything is drawn or written by us. No stock images, no copied layouts.

---

## Addendum, 5 Dec 2026: dashboard typography and enterprise pass

Harshit's review of the local build: the landing page is right and stays as it is, but the /twin dashboard "looks AI-generated". He asked for the fonts his reference products use.

- Both references (his own product's dashboard and monday.com) pair **Poppins** for headings with **Figtree** for text, so the dashboard now does the same.
- **Scope:** the `.dash` class on the workspace root switches `font-display` to Poppins 600 with normal tracking, and `.num` to Figtree with tabular figures, so numbers line up without a "code" look. The landing page sits outside the scope and keeps Bricolage Grotesque.
- **Focus:** a text field shows one quiet focus state (violet border plus a soft halo) instead of an outline around its border. Composite fields mark their wrapper with `data-field`.
- **Dashboard direction:**
  - an enterprise layout: a top app bar, a page header with a breadcrumb and a status chip, a KPI row, and consistent card headers;
  - skeleton loading instead of a full-screen loader;
  - Phosphor icons in place of keyboard glyphs;
  - dialogs (own key, report formats) as centred modals over a blurred backdrop.
