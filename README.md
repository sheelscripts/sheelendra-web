# sheelendra-web

The personal site of Sheelendra, a robotics and physical AI engineer in New Delhi. It lives at [sheelscripts.dev](https://sheelscripts.dev).

![Home page in the dark theme, with the warehouse robot driving to the conveyor](docs/screenshots/home-dark.jpg)

The site is plain HTML, CSS and JavaScript. There is no framework, no bundler and no build step: the files in `public/` are exactly what the browser gets.

## Pages

| Page | Path |
| --- | --- |
| Home, with an interactive warehouse robot | `/` |
| Experience, and one page per role | `/experience/`, `/experience/addverb/`, `/experience/inmas-drdo/` |
| Projects, filterable by category | `/projects/` |
| Project write-ups | `/projects/rovexa/`, `/projects/stm32/`, `/projects/cureva/`, `/projects/aeronyx/`, `/projects/acm/` |
| About | `/about/` |
| Not found | `/404.html` |

<p>
  <img src="docs/screenshots/projects.jpg" alt="Projects page with the category filter" width="49%">
  <img src="docs/screenshots/project-detail.jpg" alt="Rovexa project page in the light theme" width="49%">
</p>

## Running it locally

You need Node 20.11 or later. Nothing to install.

```bash
node server.mjs
```

Then open http://localhost:3000. The server in `server.mjs` serves `public/` with clean URLs, sends `404.html` for missing pages and refuses paths outside the folder.

## How the code is organised

```
public/
  index.html, about/, experience/, projects/   one folder per page
  assets/css/style.css                          the whole stylesheet
  assets/js/theme-init.js                       applies a saved theme before first paint
  assets/js/site.js                             page behaviour
  assets/js/warehouse.js                        the home page robot simulation
  assets/images/                                photos and renders
server.mjs                                      local dev server
vercel.json                                     deploy settings
docs/screenshots/                               images for these docs
plans/                                          animation plans not built yet
```

`style.css` is one file split into cascade layers: tokens, reset, base, layout, components, pages and utilities. Later layers win without fighting over specificity.

`site.js` is an ES module. Elements opt into behaviour with a `data-component` attribute, and a small registry at the bottom of the file mounts the matching class. Every class extends `Component`, which owns an `AbortController`, so listeners are removed in one call when a component is destroyed.

| `data-component` | Class | What it does |
| --- | --- | --- |
| `theme-toggle` | `ThemeToggle` | Switches between the dark and light themes with a circular wipe |
| `copy-email` | `CopyEmailButton` | Copies the email address and confirms with a short sound |
| `back-link` | `BackLink` | Uses browser history when the previous page is the target, so scroll position is kept |
| `filter-tabs` | `FilterTabs` | Filters the project list and slides the rows into place |
| `scramble` | `ScrambleText` | Decodes small labels on the home page |
| `warehouse-floor` | `WarehouseFloor` | Loads `warehouse.js` on demand and runs the robot |

`ScrollReveal`, `SoundEngine` and `MenuExit` run on every page without an attribute.

## The warehouse robot

The home page shows a top-down warehouse: shelves, an inbound conveyor, an outbound conveyor and a two-link arm behind a safety fence. A mobile robot picks parcels off the inbound belt and brings them to the arm. Click the floor, or use the arrow keys and Enter, to send it somewhere else.

Its navigation follows the ROS 2 Nav2 stack:

- a 0.25 m costmap with a static layer, an inflation layer using Nav2's cost formula (0.42 m robot radius, 1.0 m inflation radius) and a keepout zone behind the inbound belt;
- an A* global planner that charges more for cells near obstacles, so plans keep to the middle of aisles, followed by a smoothing pass;
- a Regulated Pure Pursuit controller on differential drive kinematics, which turns in place when it faces away from the path and slows for tight turns, nearby obstacles and the goal.

The canvas draws the inflation halo, the global plan and the controller's lookahead point the way RViz would.

## Deploying

Vercel serves `public/` as is (`vercel.json` sets the output directory and turns off the build). Pushing to `main` deploys the site, and every pull request gets a preview link.

## Design

Colours, type, motion and accessibility rules are written up in [DESIGN.md](DESIGN.md).
