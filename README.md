# WATcourses

A local planning tool for University of Waterloo CS students. Choose a program (BCS or BMath (CS)),
a specialization and your current term. The whole screen is a tree graph of your degree: one column
per term. The board itself has no lines; click a course to focus on its tree.

- **Help (?)**: the round **?** in the bottom-left corner (in the top bar on a phone) opens a short
  colour key. There is no legend strip on the board. Esc, clicking outside or the **?**
  again closes it.

- **Focus view**: click a course and the board focuses on it in place: the course (dark), everything
  you must take first (orange lines), what it leads to (blue lines) and its corequisites (yellow
  boxes, dotted yellow line) stay lit, and every other course fades but stays where it is and can
  still be dragged onto. Each line runs in its own lane between the boxes, with rounded corners: it
  leaves the right side of the earlier course and enters the left side of the later one at its own
  port, turns in the gap between two columns, and a line that skips a term crosses along a row gap.
  No line runs through a box or on top of another line. The board stays fully usable: drag a course
  to another term or onto a course to swap, click another course to follow it, and press Esc, click
  empty space or close the side panel to leave.

  No box moves when you focus; only the lines are routed.
- **Side panel**: kept to what the boxes can't show: the course code and title, a warning when
  the course is restricted or shares a term with its prerequisite (the amber **!**), the picker
  for a "one of" choice or a "Choose 1" slot, and "Also counts toward". Prerequisites and
  corequisites are in the Focus view; units are tags on the boxes, grade minimums are tags in the
  Focus view. On a computer it sits bottom-right, below the board's rows; if it would still cover
  part of the focused tree (a tall plan or a short window), the board shrinks just enough to clear
  it, and grows back when the panel closes. On a phone it is a bottom sheet.
- **Footer**: under the board. It says this is an unofficial planner;
  "Also required" lists the breadth courses (8 courses, 4.0 units), which have no set term and so no
  box on the board and no place in the term loads; "Sources" links the Calendar pages and checklists
  behind the plan.
- **Requirements, as published**: the side panel shows a course's original requisite text when the
  app couldn't read all of it (ACTSC 231).
- **Min. grade**: in the Focus view, a course whose prerequisite needs a grade carries a
  `Min. 60%` tag in its bottom-right corner (not shown on the Board) (CS 136: 60% in CS 135). It follows the branch your plan takes, so CS 136
  after CS 145 has no tag. Hover the box to see which prerequisite it applies to.
- **Fits two categories (×2)**: a course that fills one requirement and also fits another (CS 450
  for Digital Hardware is also an upper-year CS elective) gets a ×2 badge, an "Also counts toward"
  note in the drawer, and "also counts for …" in the pickers. It is still counted once.
- **"One of" choices**: a course marked ▾ accepts alternatives (CS 136 or CS 146). Switch it in
  the drawer.
- **"Choose 1" slots**: dashed nodes are choose-from requirements. Click one and pick a course;
  it replaces the slot with its prerequisites and its term, and can be traced like any course.
  Specialization electives (e.g. AI electives) are violet with a solid border instead, and a course
  picked into one keeps a violet edge.
- **Drag and drop**: drag a course to another term column, e.g. STAT 230 from 2A to 1B, or drop
  it onto a course in another term to swap the two. A move is refused, with a short pop-up saying
  why (hover it for the full reason), if it would:
  - put a course before the term of a prerequisite
  - leave a later course without its prerequisite
  - break the course's Calendar "Level at least" rule
  - put a "Choose 1" slot, such as an AI elective, before the soonest term any of its options
    could be taken, following prerequisite chains through the Calendar. While you drag, the
    columns it can't go to are striped.

  Only Calendar rules block a move. A course's suggested term (where the plan puts it, or its
  year, e.g. a 200-level course in 2A) is a suggestion: you can move it earlier, e.g. COMMST 223
  from 1B to 1A. An allowed move shows no pop-up: the box gets a "moved" tag.

  The term load is counted in **units** from the Calendar: most courses are 0.5, labs such as
  CS 136L are 0.25, MTE 120 is 0.75. The usual load is 2.5 units. A term may go over: the move goes
  through and the header turns red (hover it for the load). Courses that aren't 0.5 units carry a small tag (`0.25`) in the corner, and hovering a header lists that term's odd-unit courses. A "Choose 1"
  slot counts the units its options share, else 0.5.

  A course may share a term with its prerequisite (e.g. CS 245 moved into 1B with CS 136, or
  Digital Hardware's own ECE 222 and CS 350 in 3A): both boxes get an amber **!**, and the drawer
  says you'd need consent to take them together. Corequisites in the same term
  are not flagged.

  Each column header shows the term and its count (e.g. `1B` over `2.25 units · 5 courses`) and stays pinned
  at the top.

  **The view stays put.** Zoom is fixed at the size that fits the eight terms across (at most 100%,
  at least 55%), and the board can only be panned within itself, so nothing can be pushed off
  screen. On a wide screen it doesn't move at all; on a phone it pans sideways (and down, if the
  board is taller than the screen). The Focus view uses the same view. A move only touches the columns involved: the course lands at the
  row you dropped it on, and every other course keeps its place. "Reset N changes" in the top bar clears every course pick and moves every course back to its suggested term.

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
