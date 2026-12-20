# Animation plans

| # | Plan | Status |
| --- | --- | --- |
| 003 | [Open a project or experience out of its row, close it back into the row](003-project-open-close-morph.md) | TODO |

Plans 001 (filter slide) and 002 (motion cleanup) are done and live in the code.

Note for 003: the site now prefetches pages instead of prerendering them, and
`ScrollReveal.replay` restarts entrances when Back restores a page. Re-read
`public/assets/js/site.js` before running the plan; its line numbers are stale.
