# 003 — Open a project or experience out of its row, close it back into the row

- **Status**: TODO
- **Commit**: 2993f72, plus the uncommitted work on branch `scroll-reveal` (commit that branch first, then start from it)
- **Severity**: MEDIUM (missed opportunity: spatial consistency between list and detail)
- **Category**: Missed opportunities / Physicality & origin
- **Estimated scope**: 1 new file (~80 lines), `style.css` (~35 lines), `site.js` (~10 lines), a one-line `<script>` tag in 10 HTML files

## Problem

Opening a project (for example Rovexa from `/projects/`) or an experience
(for example Addverb from `/experience/`) is a plain 220ms page cross-fade,
then the detail page plays its own entrance. Nothing connects the row you
clicked to the page that opens, and going back cross-fades again with no
sense of where the page went. Apple's spatial-consistency rule: *if something
disappears one way, we expect it to emerge from where it came*. The row's
image and title should become the detail page's hero image and title, and
return there on close.

Current page-transition rules:

```css
/* public/assets/css/style.css:297 — current */
::view-transition-old(root),
::view-transition-new(root) {
  animation-duration: 220ms;
}
```

Every page opts in with `<style>@view-transition { navigation: auto; }</style>`
in its `<head>` (e.g. `public/projects/index.html:32`).

The pieces that should travel:

| Page | Image | Title |
| --- | --- | --- |
| `/projects/`, `/experience/` list row | `a.entry-media[href="/projects/rovexa/"]` | `.entry-title` in the same `.entry-row` |
| Home (`/`) card | (none) | `.snapshot-title` inside `a.snapshot-link[href="/projects/rovexa/"]` |
| Detail page (`/projects/<slug>/`, `/experience/<slug>/`) | `.detail-hero` | `.detail-title` |

The detail page's own entrances that would fight the morph:

```css
/* style.css:1567 — current */
.detail-title { animation: mask-rise var(--reveal) backwards; }

/* style.css:1591-1598 — current */
.detail-hero { ...; animation: settle-in var(--reveal) 90ms both; }
```

Going back already returns to the exact list position: `BackLink`
(`public/assets/js/site.js:207`) calls `history.back()` when the previous
history entry is the list, so the browser restores the scroll.

## Target: how it should behave

**Opening** (click Rovexa's image, title or "Read details" on `/projects/`):

1. Press: the image already dips to `scale(0.98)` on `:active` (instant feedback, unchanged).
2. The old page fades out over 220ms. At the same time, Rovexa's image travels
   and resizes from its place in the list into the detail page's hero frame,
   and the title "Rovexa" grows from the row title into the page title. Both
   use the site's spring: 446ms, critically damped, no overshoot.
3. The detail page opens scrolled to the top. The image travels from wherever
   the row was on screen, so a row near the bottom flies further. That's
   correct: it comes from where you tapped.
4. The hero and title arrive settled (their own entrances are skipped). The
   rest of the page (meta line, subtitle, buttons, content) plays its normal
   entrance around them, so the page unfolds around the arriving image.

**Closing** (the "Back to Projects" link, or the browser's Back button):

1. The browser restores the list at the exact scroll position you left.
2. The hero image travels back down into Rovexa's row and the title shrinks
   back into the row title: the same path in reverse, same 446ms spring.
3. Nothing else on the list replays its entrance. It's a return, not a new arrival.

**From the home page**: only the title travels (the home cards have no
image); the rest cross-fades as today. Closing back to home reverses it.

**Falls back to today's cross-fade** when: reduced motion is on, the browser
has no cross-document view transitions (Firefox/Zen today), the matching row
isn't rendered (for example filtered out), or the visit is a swipe-back gesture
the browser already animated (the browser then reports no `viewTransition`).

### Values (from the repo's tokens; don't invent new ones)

- Morph: duration `446ms`, easing = the `linear(...)` spring in `--reveal`
  (`style.css:53`). This is Apple's default for moving an object: critically
  damped (damping 1.0), response about 0.4s.
- Root cross-fade: keep `220ms`.

```css
/* target: tokens, replacing the single --reveal line at style.css:53 */
--reveal-duration: 446ms;
--reveal-ease: linear(0, 0.041 4%, 0.135 8%, 0.25 12%, 0.394 17%, 0.525 22%, 0.655 28%, 0.769 35%, 0.858 43%, 0.919 52%, 0.958 62%, 0.981 74%, 0.992 87%, 1);
--reveal: var(--reveal-duration) var(--reveal-ease);
```

```css
/* target: after the ::view-transition-old(root) rule at style.css:297 */

/* A project opens out of its row and closes back into it
   (page-transition.js names the travelling image and title). */
::view-transition-group(project-media),
::view-transition-group(project-title) {
  animation-duration: var(--reveal-duration);
  animation-timing-function: var(--reveal-ease);
}

/* The row image (16:10) and the hero (16:9) differ in shape: crop to the
   moving frame instead of stretching. */
::view-transition-group(project-media) {
  overflow: clip;
  border-radius: var(--radius-lg);
}

::view-transition-old(project-media),
::view-transition-new(project-media) {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
```

## Repo conventions to follow

- Scripts that must run before first paint are small classic files in
  `public/assets/js/` loaded in `<head>`. Exemplar: `theme-init.js`, loaded as
  `<script src="/assets/js/theme-init.js"></script>` (e.g.
  `public/projects/index.html:26`). `pagereveal` must be handled before first
  render, so it belongs in a file like this, not in the `site.js` module.
- Reduced motion is checked with `matchMedia('(prefers-reduced-motion: reduce)').matches`.
- Entrance animation names in use: `rise-in`, `settle-in`, `mask-rise`, `draw-line`
  (see `ScrollReveal` at site.js:366).

## Steps

1. **Tokens.** In `style.css:53`, replace the `--reveal` line with the three
   token lines from **Values**. Every existing `var(--reveal)` keeps working.
2. **FilterTabs reads the tokens directly.** In site.js, in `FilterTabs.#select`,
   replace the `--reveal` regex parsing with:
   ```js
   const root = getComputedStyle(document.documentElement);
   const duration = parseFloat(root.getPropertyValue('--reveal-duration'));
   const easing = root.getPropertyValue('--reveal-ease').trim();
   ```
   and pass `duration` (a number) and `easing` to `this.root.animate`.
3. **Morph CSS.** Add the CSS block from **Values** after the
   `::view-transition-old(root), ::view-transition-new(root)` rule (style.css:297).
4. **New file** `public/assets/js/page-transition.js`:
   ```js
   // Runs in <head> so pagereveal is handled before first render.
   // A project or experience opens out of its list row and closes back into
   // it: the row's image and title become the detail page's hero and title.
   (() => {
     const KEY = 'sheelendra-vt-detail';
     const DETAIL = /^\/(projects|experience)\/[^/]+\/$/;
     const ENTRANCES = new Set(['rise-in', 'settle-in', 'mask-rise', 'draw-line']);
     let clicked = '';

     const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
     const rendered = (el) => Boolean(el) && el.getClientRects().length > 0;

     // On a list or the home page: the row or card that links to `path`.
     const listParts = (path) => {
       const link = document.querySelector(
         `a.entry-media[href="${path}"], a.snapshot-link[href="${path}"]`,
       );
       const row = link?.closest('.entry-row');
       if (row) {
         return [[link, 'project-media'], [row.querySelector('.entry-title'), 'project-title']];
       }
       return [[link?.querySelector('.snapshot-title'), 'project-title']];
     };

     const detailParts = () => [
       [document.querySelector('.detail-hero'), 'project-media'],
       [document.querySelector('.detail-title'), 'project-title'],
     ];

     // Names the parts for this transition only. Titles shrink to their text
     // width so the morph scales the words, not a full-width box.
     const name = (parts, transition) => {
       const live = parts.filter(([el]) => rendered(el));
       for (const [el, viewName] of live) {
         el.style.viewTransitionName = viewName;
         if (viewName === 'project-title') el.style.width = 'fit-content';
       }
       transition.finished.finally(() => {
         for (const [el] of live) {
           el.style.viewTransitionName = '';
           el.style.width = '';
         }
       });
       return live.length > 0;
     };

     const finish = (animations) => {
       for (const animation of animations) {
         if (ENTRANCES.has(animation.animationName)) animation.finish();
       }
     };

     addEventListener('click', (event) => {
       const link = event.target.closest?.('a[href]');
       clicked = link ? new URL(link.href, location.href).pathname : '';
     }, true);

     addEventListener('pageswap', (event) => {
       const transition = event.viewTransition;
       if (!transition || reduced()) return;

       const here = location.pathname;
       if (DETAIL.test(here)) {
         // Leaving a detail page (Back link, browser back, or any link).
         if (name(detailParts(), transition)) sessionStorage.setItem(KEY, here);
         return;
       }

       const url = event.activation?.entry?.url;
       const to = url ? new URL(url).pathname : clicked;
       if (DETAIL.test(to) && name(listParts(to), transition)) {
         sessionStorage.setItem(KEY, to);
       }
     });

     addEventListener('pagereveal', (event) => {
       const path = sessionStorage.getItem(KEY);
       sessionStorage.removeItem(KEY);
       const transition = event.viewTransition;
       if (!transition || !path || reduced()) return;

       const opening = location.pathname === path;
       const parts = opening ? detailParts() : listParts(path);
       if (!name(parts, transition)) return;

       if (opening) {
         // The hero and title arrive settled; the rest of the page unfolds.
         finish(parts.flatMap(([el]) => (el ? el.getAnimations() : [])));
       } else {
         // A return, not a new arrival: nothing replays.
         document.documentElement.dataset.returning = '';
         finish(document.getAnimations());
       }
     });
   })();
   ```
5. **Load it** in `<head>` of these 10 files, on the line directly after the
   existing `theme-init.js` tag:
   `<script src="/assets/js/page-transition.js"></script>`
   - `public/index.html`
   - `public/projects/index.html`
   - `public/experience/index.html`
   - `public/projects/{rovexa,cureva,aeronyx,stm32,acm}/index.html`
   - `public/experience/{addverb,inmas-drdo}/index.html`
6. **No scramble on return.** In site.js, at the top of the `ScrambleText`
   constructor (after `super(root);`), add:
   ```js
   // Returning from a detail page is not a new arrival (page-transition.js).
   if (document.documentElement.hasAttribute('data-returning')) {
     return;
   }
   ```

## Boundaries

- Do NOT change `BackLink`, the filter, or any markup other than the one
  `<script>` line per page.
- Do NOT add dependencies or a router; this is the browser's own
  cross-document view transitions.
- Do NOT give list rows permanent `view-transition-name`s (only the one
  clicked row is named, for one navigation).
- `/about/` is out of scope.
- If a selector or line in this plan doesn't match the code, STOP and report.

## Verification

- **Mechanical**: `node --check public/assets/js/page-transition.js` and
  `node --check public/assets/js/site.js` exit 0;
  `grep -L page-transition.js public/index.html public/projects/index.html public/experience/index.html public/projects/*/index.html public/experience/*/index.html`
  prints nothing. No console errors on any of those pages.
- **Feel check** (Chrome and Safari; desktop, then a phone-sized window):
  - On `/projects/`, scroll so Rovexa sits mid-screen, click its image: the
    image travels up into the hero frame and the title grows into the page
    title in one continuous move. No flash, no second fade on the hero or title.
  - Click "Back to Projects": the list is at the same scroll position and the
    image lands back in Rovexa's row. Nothing else on the list re-animates.
  - Repeat with the browser's Back button, then with Cureva (a photo, not a
    schematic) to check the crop looks clean between 16:10 and 16:9.
  - Repeat from `/experience/` with Addverb.
  - From the home page, open Rovexa from its card: only the title travels.
    Back: it returns to the card and the home labels don't scramble again.
  - In DevTools' Animations panel at 10%: the image follows one straight path
    and never stretches; the title scales, never squashes.
  - Filter the list to "Hardware", open STM32, go back: it still lands in its row.
  - Turn on reduced motion (Rendering panel): every navigation is the plain
    220ms cross-fade.
  - Firefox/Zen: navigation is exactly as before (no errors).
- **Done when**: every check above passes in Chrome and Safari, and Firefox
  shows no change.
