# UW Course Path

A local planning tool for University of Waterloo CS students. Choose a program (BCS or BMath (CS)),
a specialization and your current term to see:

- **Degree path**: required courses by term, with dashed slots for choose-from requirements and
  dropdowns where the plan accepts one of several courses.
- **Tree graph**: one fixed column per term. Lines run from a prerequisite to what it unlocks, and
  dashed lines are corequisites.
- **Electives**: each choose-from list with its rule and the options open to you.
- **Trace**: click a course to highlight everything you must take first (orange) and what it
  unlocks (blue). The side panel lists the chain in term order, unlocks, corequisites,
  antirequisites, grade minimums, the Calendar's raw text and how many courses are left.

- **Picking a course for a slot**: choose a course from a dashed "Choose 1" slot, using the card's
  dropdown or the side panel. The course replaces the slot on the path and in the graph, with its
  prerequisites and its term, and is traced like any other course. A course picked for one slot
  is not offered in the others. "Clear pick" reopens the slot.

Every setting (program, specialization, term, view, selected course, "one of" and slot picks) is stored in
the URL, so you can share a view as a link.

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

- **Eligibility.** A course is hidden if its Calendar rules shut out your program, e.g. "Enrolled
  in H-Software Engineering" or "Not enrolled in BCS". A required course that is closed to you is
  still shown, with a warning.
- **"One of" defaults.** The lowest catalog number wins, with ties broken alphabetically by
  subject. A plan overrides this only where the Calendar or the checklist says so (CS 135, MATH
  137/138); every override shows its reason.
- **Prerequisites the plan doesn't name** are added to the path automatically. Where a
  prerequisite accepts several courses, the one already on your path is used.
- **Computed terms.** A course with no suggested term goes in the earliest term after all its
  prerequisites. It never goes earlier than its own "Level at least" rule allows, and without
  such a rule a 2xx course starts at 2A, a 3xx at 3A, and so on. The app marks these terms as
  "computed".
- **Status.** Earlier terms are *done* and the current term is *taking now*. A course is *open
  next term* when all its prerequisites are done or being taken now.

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
src/components/ path, graph, electives, side panel
scripts/        fetch, build, plan composition
data/           plans, snapshot, build output, open questions
tests/          Vitest, with real fixtures
```
