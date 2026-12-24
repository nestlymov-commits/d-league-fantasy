---
name: ui-ux-pro-max
description: "UI/UX design intelligence for web, mobile, and desktop. Use when designing, building, reviewing, or fixing visual interfaces, components, accessibility, interaction, responsive layout, typography, color, or charts. Skip for pure backend, API, or non-visual scripts."
---

# UI/UX Pro Max - Design Intelligence

Searchable local UI/UX guidance (styles, palettes, fonts, 141 UX guidelines, icons, 25 chart types, 23 stacks).

## Rule Categories by Priority
*Focus 1→10; query details on demand. Full rules live in `references/quick-reference.md` and `references/pro-rules.md` — read only when needed.*

| Priority | Category | Impact | Domain | Key Checks (Must Have) | Anti-Patterns (Avoid) |
|---|---|---|---|---|---|
| 1 | Accessibility | CRITICAL | `ux` | Contrast 4.5:1, Alt text, Keyboard nav, Aria-labels | Removing focus rings, Unlabeled icon buttons |
| 2 | Touch & Interaction | CRITICAL | `ux` | Min size 44×44px, 8px+ gap, Loading feedback | Hover-only actions, 0ms abrupt state jumps |
| 3 | Performance | HIGH | `ux` | WebP/AVIF, Lazy loading, CLS < 0.1 | Layout thrashing, Layout shift |
| 4 | Style Selection | HIGH | `style`, `product` | Consistent theme, SVG icons (no emoji) | Random style mixing, Emoji as UI icons |
| 5 | Layout & Responsive | HIGH | `ux` | Mobile-first breakpoints, No horizontal overflow | Horizontal scroll, Fixed px containers |
| 6 | Typography & Color | MEDIUM | `typography`, `color` | Base 16px, Line-height 1.5, Semantic tokens | Body < 12px, Gray-on-gray, Raw hex everywhere |
| 7 | Animation | MEDIUM | `ux`, `gsap` | 150–300ms transitions, `prefers-reduced-motion` | Animating width/height, Ignoring reduced-motion |
| 8 | Forms & Feedback | MEDIUM | `ux` | Visible labels, Inline errors, Helper text | Placeholder-only labels |
| 9 | Navigation Patterns | HIGH | `ux` | Predictable back, ≤5 primary tabs, Deep links | Overloaded nav |
| 10 | Charts & Data | LOW | `chart` | Legends, Tooltips, Accessible colors + shape/table | Color-only meaning |

## Search Tool (Run from Project Root via Absolute/Skill Path)
```bash
# 1. System-wide direction (new page/dashboard)
python3 .agents/skills/ui-ux-pro-max/scripts/search.py "<product_type> <keywords>" --design-system -p "<Name>"

# 2. Targeted UX / Chart / Icon / Style query
python3 .agents/skills/ui-ux-pro-max/scripts/search.py "<2-5 terms>" --domain <ux|chart|icons|style|color|typography>

# 3. Stack-specific query (detect stack first; e.g. html-tailwind)
python3 .agents/skills/ui-ux-pro-max/scripts/search.py "<2-5 terms>" --stack <stack>
```

- Advanced flags (`--persist`, `--tokens`, `--variance`/`--motion`/`--density`, `--rtl`, full domain/stack list): read `references/cli-reference.md`.
- Pre-delivery app/UI checklist & dark-mode contrast details: read `references/pro-rules.md` or `references/quick-reference.md` on demand.
- If a search returns 0 results, retry once with narrower terms or explicit `--domain`; never fabricate matches.
