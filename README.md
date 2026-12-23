# WATcourses

A local planning tool for University of Waterloo CS students. Choose a program (BCS or BMath (CS)),
a specialization and your current term. The whole screen is a tree graph of your degree: one column
per term. The board itself has no lines; click a course to focus on its tree.

- **Focus view**: click a course to see its prerequisites (orange), corequisites (dotted yellow) and what courses it leads to (blue).
  
- **Min. grade**: in the Focus view, a course whose prerequisite needs a grade carries a
  `Min. 60%` tag in its bottom-right corner.

- **Fits two categories (×2)**: a course that fills one requirement and also fits another.

- **"One of" choices**: a course marked ▾ accepts alternatives (CS 136 or CS 146). Switch it in dropdown picker.

- **"Choose 1" slots**: choose one from the side panel and that course will be linked with its requirements.

- **Drag and drop**: drag a course to another term column it onto a course in another term to swap the two. A move is refused, with a short pop-up saying
  why (hover it for the full reason), if it would:
  - put a course before the term of a prerequisite
  - leave a later course without its prerequisite
  - put a "Choose 1" slot, such as an AI elective, before the soonest term any of its options
    could be taken, following prerequisite chains through the Calendar.

  The term load is counted in **units** from the Calendar: most courses are 0.5.
 
Every setting (program, specialization, term, selected course, picks and moves) is stored in the
URL, so you can share a view as a link.

> This is a planning view, not a degree audit. The Undergraduate Calendar and CS advisors decide
> what counts.

## Run it

```bash
npm install
npm run dev          # http://localhost:5173, using the committed data snapshot
npm test             # Vitest: parsers, eligibility, one-of defaults, tracing
npm run build        # type-check and production build
```

No API key is needed to run the app.

## Data pipeline

```
data/plan-parts.ts ── npm run data:plans ──▶ data/plans/*.json   (one per program × specialization)
                                                   │
Calendar / Open Data API ── npm run data:fetch ──▶ data/snapshot/*.json
                                                   │
                         npm run data:build ──▶ data/build/catalog.json + parse-report.md
```

- `data:fetch` collects every course the plans name, plus all their prerequisites, recursively.
  - **If `UW_API_KEY` is set in `.env`:** it uses the Open Data API (`/v3/Terms`, then
    `/v3/Courses/{termCode}` for the last three terms; term codes are 1 + YY + start month, e.g.
    1269 = Fall 2026). `.env` is gitignored, and only this script reads it.
  - **Otherwise:** it reads the public 2026–27 Undergraduate Calendar API. No key is needed. Use
    `--source=calendar|openapi` to choose a source, for both `data:fetch` and `data:build`.
    `data:build` uses the Open Data snapshot when it exists.
- `data:build` parses every requisite into a tree. It **fails** if:
  - a plan names a course that is missing from the snapshot
  - the prerequisite graph has a cycle
  - a suggested term comes before a prerequisite's term
  - fewer than 95% of plan-course requisites parse fully

  It warns about same-term prerequisites and required courses the Calendar restricts. Results are
  in `data/build/parse-report.md`; the current rate is 99.5%.
- Plans are written by hand in `data/plan-parts.ts` from the 2026–27 Calendar program pages, the
  CS school's 2026–present checklists and the suggested course sequences. Each plan file lists
  its sources.

Calendar questions that are still open, and the choices the app makes for now, are in
[`data/OPEN_QUESTIONS.md`](data/OPEN_QUESTIONS.md).

## How the app decides things

- **Eligibility.** No course the plan names or lists is hidden. One whose Calendar rules shut out
  your program, e.g. "Level at least 3A Computer Engineering" or "Not enrolled in BCS", stays on
  the board with an amber **!** and a warning in the side panel. In pickers, restricted options come
  last, marked "⚠ restricted", and don't affect how early a slot can go. Only prerequisite
  alternatives open to other programs (CS 247 for CS 246) are left out.
- **"One of" defaults.** The course the degree names (checklist or sequence) wins, e.g. CS 135,
  MATH 137/138; otherwise the lowest catalog number, with ties broken alphabetically by subject.
  An enriched course (CS 145/146, MATH 145–148, "E" courses such as CS 240E) is never the
  default, but every dropdown offers it.
- **Prerequisites the plan doesn't name** are added to the path automatically. Where a
  prerequisite accepts several courses, the one already on your path is used.
- **Computed terms.** A course with no suggested term goes in the earliest term after all its
  prerequisites. It never goes earlier than its own "Level at least" rule allows, and without
  such a rule a 2xx course starts at 2A, a 3xx at 3A, and so on. The app marks these terms as
  "computed".
- **Status.** Earlier terms are *done* and the current term is *taking now*. A course is *open
  next term* when all its prerequisites are done or being taken now.
- **Moves.** A dragged course keeps the term you chose. Courses the app placed itself (added
  prerequisites, picked electives) follow their prerequisites, so moving STAT 230 earlier can
  move them earlier too. The checks live in `checkMoves` in `src/lib/graph.ts`.

**Change from the spec's UI:** the spec asked for three views (Degree path, Tree graph and
Electives) next to a side panel. At the user's request the app now shows only the tree graph, full
screen, with the trace in a drawer. Choices and slot picks moved into that drawer, and drag and
drop plus a load count per term (red when over 2.5 units) were added.

## Stack

| Layer | Choice |
| --- | --- |
| App | React 18 + TypeScript + Vite |
| Graph | React Flow (`@xyflow/react`) with term columns fixed. ELK (`elkjs`, layered and partitioned by term) sets the order within each column. |
| State | React state + URL query string |
| Data scripts | Node + TypeScript via `tsx`, `node-html-parser` for Calendar HTML |
| Tests | Vitest |

**Change from the spec's data source:** the spec names the Open Data API as the only source. The
committed snapshot does come from it (terms 1261, 1265 and 1269). I added a second source, the
public Kuali Calendar API, which is the source behind the official Undergraduate Calendar and
needs no key. It serves as a keyless fallback and as a cross-check: `data/OPEN_QUESTIONS.md` lists
where the two disagree. Calendar requisites come as structured HTML, so they have their own parser
(`src/lib/parseCalendar.ts`). Open Data text goes through `src/lib/parseText.ts`. Plan-course
requisites parse fully at 99.5% from the Open Data API and at 99.5% from the Calendar.

## Layout

```
src/lib/        pure logic: types, requisite parsers, eligibility, plan graph and tracing
src/components/ tree graph (React Flow) and trace drawer
scripts/        fetch, build, plan composition
data/           plans, snapshot, build output, open questions
tests/          Vitest, with real fixtures
```
