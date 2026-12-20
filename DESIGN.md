# Design

The site borrows its look from a printed circuit board. The dark theme, Soldermask, is the deep green lacquer of a board with champagne-gold pads as the only accent. The light theme, Silkscreen, is the ivory legend ink, with the gold darkened to bronze so it still reads as text. Dark is the default; a visitor's choice is saved in `localStorage` and applied before the first paint.

![Home page in the light theme](docs/screenshots/home-light.jpg)

All tokens live at the top of `public/assets/css/style.css`, in the `tokens` layer.

## Colour

| Token | Silkscreen (light) | Soldermask (dark) | Used for |
| --- | --- | --- | --- |
| `--bg` | `#F3EFE4` | `#0A110D` | Page background |
| `--surface` | `#EAE4D5` | `#17251E` | Cards, the filter track, image frames |
| `--text` | `#0F1D17` | `#EAE8DF` | Headings and body copy |
| `--text-soft` | `#38473E` | `#C4CDC5` | Longer paragraphs |
| `--muted` | `#5B675D` | `#9DACA2` | Dates, labels, captions |
| `--border` | `#CEC6B2` | `#304538` | Rules between rows |
| `--accent` | `#7A5A1C` | `#D6B87A` | Links, the active nav item, the selected filter |

Gold is the one accent, and it marks what can be clicked or what is selected.

A still film grain sits over every page at 4 to 5% opacity, so the flat colour reads as a material. Under `prefers-contrast: more`, secondary text darkens and rules become clearly visible in both themes.

## Type

The site uses IBM Plex in three cuts, weights 400 and 500 only.

| Face | Role | Example |
| --- | --- | --- |
| IBM Plex Serif | The editorial voice: the hero line, page titles, and the names of companies and projects | "Rovexa", "I solder the board..." |
| IBM Plex Sans | Body copy, navigation, buttons | Project summaries |
| IBM Plex Mono | Instrument labels: dates, categories, readouts | "NOV 2026", "ROBOTICS & PHYSICAL AI" |

| Element | Size | Notes |
| --- | --- | --- |
| Wordmark | 0.9375rem | Serif capitals tracked out to 0.12em, with a gold full stop |
| Hero headline | `clamp(1.7rem, 3vw, 2.2rem)` | Line height 1.18, tracking -0.02em, balanced wrapping |
| Page title | `clamp(2.125rem, 3.6vw, 3rem)` | Line height 1.08, tracking -0.025em |
| Project or role title | `clamp(2.2rem, 4.2vw, 3.25rem)` | Detail pages |
| List entry title | `clamp(1.45rem, 2.2vw, 1.85rem)` | Experience and Projects lists |
| Home list title | 1.25rem | The short lists under the hero |
| Body | 0.9375rem | Left aligned |
| Labels | 0.75 to 0.8125rem | Mono, uppercase, tracked |

Large serif type gets negative tracking and tight leading. Small mono labels get positive tracking. Body copy stays left aligned and is never justified.

## Layout

The content column is 1024px wide, with a 24px gutter on phones and 40px from 768px up. The layout changes at 640, 768 and 1024px. Corners are 6, 8 or 12px. The header is 64px tall and sticky, with a translucent background that turns solid under `prefers-reduced-transparency` or `prefers-contrast: more`.

<p>
  <img src="docs/screenshots/mobile-home.jpg" alt="Home page on a phone in the dark theme" width="32%">
  <img src="docs/screenshots/mobile-projects.jpg" alt="Projects page on a phone in the light theme" width="32%">
</p>

On phones the navigation moves into a native popover menu. Short links get a 44px touch target, taps fire without the double-tap delay, and hover styles only apply to devices with a real pointer (`(hover: hover) and (pointer: fine)`), so nothing sticks after a tap.

## Motion

Page entrances share one curve, `--reveal`: a critically damped spring (Apple's damping 1.0, response 0.35s) sampled into CSS `linear()`. It moves fast at the start, never overshoots and settles at 446ms. Order comes from delays, not from different curves.

| Animation | Where | How it moves |
| --- | --- | --- |
| `mask-rise` | Page titles, the hero headline, detail titles | The title rises out of a mask whose edge stays 0.1em under its final position |
| `rise-in` | Supporting text and list rows | Fades in while moving up 4 to 10px; decoration fades in place |
| `draw-line` | Rules between rows | Draws in from the left with its row |
| Scroll reveal | Anything below the first screen | Held until it scrolls into view, then plays with a 50ms stagger |
| Filter morph | Projects page | A view transition slides the remaining rows into place; the gold pad slides to the chosen tab |
| Theme switch | Header toggle | A circular wipe from the button; the keyboard shortcut and reduced motion get a 200ms cross-fade |
| Page change | Every link | A 220ms cross-fade between pages |

Rows stagger by shrinking gaps (70, 110, 135, 150ms) so a list reads as one wave. Pressed controls scale to 0.97 for 100ms. Hover colour changes take 180ms on `--ease-out` (`cubic-bezier(0.16, 1, 0.3, 1)`).

Going Back replays the entrances on a page restored from the browser's back-forward cache, and the scroll position stays where the visitor left it. Pages are prefetched on hover, not prerendered, so an entrance never finishes on a hidden page.

With `prefers-reduced-motion: reduce`, every entrance becomes a plain fade, delays drop to zero, and slides, presses and the sliding filter stop. Colour and opacity changes stay, because they still explain what changed.

## Sound

Three moments make a sound, all synthesised in the browser with Web Audio and kept very quiet.

| Sound | When | Character |
| --- | --- | --- |
| `toggle` | Theme switch | A 26ms damped tap, pitched up going light and down going dark |
| `tick` | Choosing a project filter | A 14ms detent, like a picker wheel |
| `confirm` | Copying the email address | Two soft rising notes over 160ms |

Each plays on the same frame as its visual change. Links and page changes are silent, since they happen too often for a sound to stay pleasant. On phones with a vibration motor, the same moments give a short haptic pulse.

## The about page

The About page uses the same image and text rows as the Experience and Projects lists.

![About page in the dark theme](docs/screenshots/about.jpg)

## Accessibility checklist

- Every text colour passes WCAG AA (4.5:1) on both the page and card backgrounds in both themes. The lowest pair is muted grey on a light card, at 4.7:1. `prefers-contrast: more` raises it further.
- Every animation has a reduced-motion version.
- Hover effects are limited to fine pointers.
- The mobile menu is a native popover, so Esc and outside clicks close it.
- The warehouse canvas has a text description and can be driven from the keyboard.
- Controls are not text selectable on a long press; content stays selectable.
