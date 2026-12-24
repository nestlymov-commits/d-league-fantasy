# UI/UX Pro Max CLI Reference (On-Demand)

> Extracted from `SKILL.md` to reduce per-turn token usage. Read only when running `--design-system`, `--persist`, `--tokens`, `--rtl`, or `--stack` queries.

## Query Contract
1. **New project/page or system-wide direction** → `--design-system`
2. **Targeted concern or component bug** → explicit `--domain <domain>`
3. **Implementation question in a known stack** → `--stack <stack>` (run `--domain` first for UX/a11y bugs)

Build each query around **one dominant intent** (2–5 meaningful terms). For accessibility, query observable outcomes (`"focus not obscured" --domain ux`, `"decorative icon aria hidden" --domain icons`). Never fabricate output on 0 results: retry once with narrower terms or explicit domain/stack, and label built-in fallbacks explicitly.

## Persisting & Exporting Design Systems
- **Save Master + Page overrides**:
  `python3 scripts/search.py "<query>" --design-system --persist -p "Project Name" --output-dir "<project-root>"`
  Writes `design-system/<project-slug>/MASTER.md` and `pages/<page>.md` (with `--page`). Existing `MASTER.md` is skipped unless `--force` is explicitly authorized.
- **Static preview**: add `--preview` (writes `preview.html`).
- **Export tokens**: `--tokens dtcg` (W3C JSON) or `--tokens css` (`:root` variables); with `--persist`, writes `tokens.json` / `tokens.css`.
- **Output formats**: `-f ascii` (default), `-f markdown`, `--json`.

## Design Dials (Optional 1–10 Sliders)
`python3 scripts/search.py "<query>" --design-system --variance <1-10> --motion <1-10> --density <1-10>`
- `--variance`: 1–3 minimal, 4–7 balanced, 8–10 bold/bento
- `--motion`: 1–3 micro-interactions, 4–7 scroll/stagger, 8–10 complex GSAP
- `--density`: 1–3 spacious (24–96px), 4–7 standard (16–64px), 8–10 dense dashboard (8–32px; `>=7` forces app-shell & avoids heavy blur)

## RTL Support
Add `--rtl` (all levels) or `--rtl=full` (strict mirrorable only) to `style` / `product` searches. Respect `rtl_level`: `full`, `partial`, `caveats`.

## Available Domains & Stacks
- **Domains**: `product`, `style`, `color`, `typography`, `google-fonts`, `chart`, `ux`, `landing`, `icons`, `gsap`, `react`, `web`
- **Stacks**: `react`, `nextjs`, `vue`, `svelte`, `astro`, `nuxtjs`, `nuxt-ui`, `angular`, `laravel`, `swiftui`, `react-native`, `flutter`, `jetpack-compose`, `html-tailwind`, `shadcn`, `threejs`, `javafx`, `wpf`, `winui`, `avalonia`, `uno`, `uwp`
