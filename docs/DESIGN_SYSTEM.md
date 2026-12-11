# Harsha Vedic CRM: design system

A light, soft, 3D interface. Light colours carry the surfaces. Deep plum and violet carry the text and the actions.

Live preview: `public/design-system/index.html`, served at `/design-system/` when the app runs.

## Files
- `public/design-system/tokens.css`: colours, type, spacing, radius, depth, motion.
- `public/design-system/components.css`: cards, stat tiles, buttons, badges, inputs, navigation, bar chart.
- `public/design-system/index.html`: a sample dashboard built from the two files, with 3D tilt.

## Principles
1. **Light first.** Lavender background, white cards, pastel tints for sections. Calm for long clinic days.
2. **Contrast for meaning.** Plum for text, violet for primary actions, coral for errors and expenses, green for income.
3. **Depth shows what you can touch.** Raised surfaces and buttons. Inputs look pressed in.
4. **Motion explains, never decorates.** Every movement answers an action. Reduced-motion users get none.

## Colour
| Role | Token | Hex | Use |
|---|---|---|---|
| Background | `--lt-bg` | #F4F0FF | Page |
| Surface | `--lt-surface` | #FFFFFF | Cards |
| Lilac | `--lt-lilac` | #E4DAFF | Hero, highlights |
| Blush | `--lt-pink` | #FFD9E8 | Patients, care |
| Mint | `--lt-mint` | #D5F5E7 | Success, income tint |
| Peach | `--lt-peach` | #FFE3D3 | Attention |
| Sky | `--lt-sky` | #D8EBFF | Information |
| Butter | `--lt-butter` | #FFF3C4 | Money, reminders |
| Ink | `--ct-ink` | #2E1A47 | Headings, body text |
| Muted | `--ct-muted` | #6B5E7E | Secondary text |
| Violet | `--ct-violet` | #5B3BE0 | Primary buttons, links |
| Coral | `--ct-coral` | #B3263E | Errors, expenses |
| Green | `--ct-green` | #1E7A4C | Income, positive change |

**Contrast (WCAG AA; body text needs 4.5:1):** ink on white 15.5:1, muted on white 5.9:1, white on violet 6.7:1, coral on white 6.4:1, ink on each pastel tint 12:1 to 13.8:1. Check any muted text placed on a coloured tint before using it.

## Typography
- Font: Nunito, falling back to Segoe UI or system UI. Rounded and readable.
- Scale: 12, 14, 16, 20, 28, 36 px. Stat numbers use weight 800 with tight tracking.
- Labels are 14 px. Never go below 12 px.

## Space, shape, depth
- Spacing on a 4 px base: 4, 8, 12, 16, 24, 32, 48.
- Radius: 12 (small controls), 20 (cards), 28 (large panels), 999 (pills).
- Depth has three levels plus a pressed state (`--depth-1` to `--depth-3`, `--depth-pressed`). Cards use level 1, and hover lifts them to level 2. Level 3 is for modals only.

## Components
- **Card (`.ds-card`):** raised surface. Add a tint class (`.ds-card--tint-*`) for a section colour. Add `data-tilt` for the 3D lean toward the pointer.
- **Stat tile (`.ds-stat`):** an icon badge floats above the card, with a big value and a one-line change.
- **Button (`.ds-btn`):** pill with a solid bottom edge. Hover lifts 2 px. Press sinks 4 px. Variants: `--soft` (secondary), `--danger`, `--sm`.
- **Badge (`.ds-badge`):** pill label. Variants: `--pink`, `--peach`, `--danger`.
- **Input (`.ds-input`, `.ds-field`):** inset field. Focus turns the border violet and adds a lilac ring.
- **Navigation (`.ds-nav`):** the active item becomes a raised white pill. Hover nudges it right.
- **Chart (`.ds-bars`):** bars grow on load. Colour each bar from the tints.

## Interaction and motion
| Token | Value | Use |
|---|---|---|
| `--dur-fast` | 150 ms | Hover and focus |
| `--dur-base` | 250 ms | Card lift, tilt |
| `--dur-slow` | 450 ms | Chart growth, page entrance |
| `--ease-spring` | cubic-bezier(.34,1.56,.64,1) | Button press-back, nav nudge |
| `--ease-out` | cubic-bezier(.2,.8,.2,1) | Most transitions |

- Tilt is limited to about ±6° (X) and ±8° (Y). It is turned off on touch screens and when reduced motion is on.
- Every interactive element needs a visible focus ring (`:focus-visible`, a lilac outline).
- Decorative floating animation (`.ds-float`) is limited to one hero element per screen.

## Accessibility
- Pair colour with text or icons. Never use colour alone for income versus expense: show the sign as well.
- Keep tap targets at least 40 px.
- Respect `prefers-reduced-motion`: all animation and tilt stop.
- Charts need a text alternative (an `aria-label`, or a table).

## Using it in the app
The live app still uses `src/app/globals.css`, and nothing has been switched over yet. To adopt the system:
1. Import `tokens.css` and `components.css` into `globals.css`, or move their rules there.
2. Replace the existing class names (`card`, `badge`, `button`) with the `ds-` classes one screen at a time, starting with the dashboard.
3. Check each changed screen in a browser at desktop and phone widths.

Rules for new screens: use tokens, not hard-coded hex values; use pastel tints for section backgrounds and violet only for actions; check any new text pair against the contrast table.
