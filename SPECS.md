# WATcourses (was UW Course Path) — v1 spec

Dec 7, 2026 · @D · status updated Dec 23, 2026

> **What changed since this was written.** The app was renamed WATcourses. The three views became one
> full-screen board (the tree graph), and the side panel was cut down to what the boxes can't show.
> Drag and drop, "Choose 1" picks and term loads were added. The sections below are the original
> spec; where they differ, the README describes the app as built. The checklist under "What done
> looks like" is current.

## What we're building

UW Course Path is a local web app that shows a University of Waterloo Computer Science student which courses they must take to graduate, and in what order. The student picks their program, specialization and current term. The app then shows only the courses that apply to them, as a term-by-term path and as a prerequisite graph. Clicking any course traces everything needed before it and everything it unlocks.

The [interactive mockup](https://claude.ai/artifact/5P5kYrPUmv5RrdHSjDpj1d) shows the intended layout and interaction. Its course data is partly hand-written and must not be reused.

## Why we're building it

Planning a CS degree means stitching together three sources by hand: the plan checklist, each course's prerequisites in the Undergraduate Calendar, and a specialization's extra rules. The Calendar says what a course needs, but not what it leads to, so a missed prerequisite shows up terms later.

Existing tools each cover part of this:

| Tool | What it does well | Gap |
| --- | --- | --- |
| UW Flow | Prerequisites and "leads to" per course, reviews | Lists only, no graph, not tied to your plan |
| WatsMyMajor | Recursive requisite tree, planner | Old student project; may be offline or out of date |
| UWaterloo Dependency Tree | One SVG of every UW course | Every course at once, no filtering by plan |
| CS checklists and prerequisite chart | Official requirements | Static PDFs and tables, updated by hand |

UW Course Path joins these: one plan, only the courses that plan allows, laid out in order and traceable in both directions.

## What it is not

v1 is a read-only planning view for CS students, run locally. It is not:

- **An official degree audit.** The Undergraduate Calendar and CS advisors decide graduation; the app links to its sources and says so.
- **A schedule or enrolment tool.** No class times, sections, conflicts or Quest integration.
- **A progress tracker.** No accounts, no saved transcripts. Courses before the chosen current term count as done; nothing persists after a reload.
- **A course review site.** No ratings or comments; that is UW Flow's job.
- **An elective recommender.** It lists what is allowed and what each option needs; it does not pick for you.
- **For every program.** v1 covers BCS and BMath (CS) with their specializations only.
- **A hosted site.** It runs with `npm run dev`; deployment comes later.
- **A term-offering planner.** v1 does not check whether a course runs in a given Fall, Winter or Spring term, or fit courses around co-op work terms.

## Users and v1 scope

The user is a Waterloo CS student in the Faculty of Mathematics, from incoming 1A to 4B, planning ahead or checking what a course unlocks.

| Dimension | v1 covers |
| --- | --- |
| Faculty | Mathematics only |
| Programs | Bachelor of Computer Science (BCS), Bachelor of Mathematics (Computer Science) |
| Specializations | None, plus every CS specialization in the 2026–27 Undergraduate Calendar that is valid for that program |
| Calendar year | 2026–27 requirements |
| Current term | 1A through 4B, chosen from a menu |
| Primary test profile | BCS + Digital Hardware, current term 1A |

Claude Code builds the specialization list from the Calendar and the CS school's [specializations page](https://uwaterloo.ca/computer-science/current-undergraduate-students/majors/computer-science-specializations), not from memory, and drops any program–specialization pair the Calendar marks invalid.

## Core features

Seven features make up v1. Each one is described by what the student sees and does.

1. **Profile bar.** Program, specialization and current term, with Faculty shown as Mathematics. Any change re-filters every view at once. State lives in memory and in the URL query string, so a link reproduces the view; nothing is saved.
2. **Eligibility filter.** A course appears only if (a) the chosen plan requires it or lists it as an allowed option, and (b) its requisite rules do not exclude the student's faculty or program ("Not open to…", "Restricted to … students"). Engineering courses therefore appear only when the plan names them, as Digital Hardware does with ECE 124, 222, 224, 327 and 423. A one-line note says what was hidden and why.
3. **Degree path view.** Required courses in rows by suggested term, 1A to 4B. Large choose-from requirements (for example "CS 3xx/4xx") show as dashed slots that list their options.
4. **Tree graph view.** The same required courses as a left-to-right graph: one column per term, a line from each prerequisite to the course it unlocks. Corequisites draw as dashed lines. The layout keeps lines from crossing where it can.
5. **"One of" choices.** Wherever a prerequisite or plan requirement accepts one of several courses (CS 136 or CS 146; GENE 123 or MTE 120), the app shows one node with a dropdown:
   - Default: the lowest catalog number, so CS 136 over CS 146 and MATH 137 over MATH 147. On a tie, alphabetical by subject.
   - After the student picks, only the chosen course's node shows, and the dropdown stays on it so they can switch back.
   - Switching replaces that node's own prerequisites and edges in the path, the graph and any active trace.
6. **Trace.** Clicking a course in any view selects it everywhere:
   - Everything needed before it turns orange; everything it unlocks turns blue; the rest fades.
   - A side panel shows the full chain in term order, direct unlocks, corequisites, antirequisites, grade minimums, the raw Calendar requisite text, and how many courses remain before it can be taken.
   - The selection survives switching between views.
7. **Electives view.** Elective requirements live here, not on the main path, grouped as the plan groups them (upper-year CS, specialization lists, communication, breadth). Each group states its rule ("2 of these 4"), and each course shows its prerequisites and can be traced.

Status follows the current term: courses in earlier terms count as done, courses in the current term as in progress, and a course whose prerequisites are all done or in progress is marked "open next term".

## Data

Course data comes from the UW Open Data API; plan requirements are written by hand as JSON, because the API does not publish them. Both are built into static files before the app runs, so the app never calls the API and the key never reaches the browser.

**Courses and prerequisites: UW Open Data API v3**

- Base URL `https://openapi.data.uwaterloo.ca/v3`; every request sends the key in an `X-API-KEY` header. Register a key through the API's `/v3/Account/Register` endpoint ([getting started](https://uwaterloo.atlassian.net/wiki/spaces/UWAPI/pages/34025641600/Getting+Started+-+OpenAPI), [Swagger docs](https://openapi.data.uwaterloo.ca/api-docs/index.html)).
- `GET /v3/Courses/{termCode}` returns all courses for a term. Pull the last three terms and merge, so courses not offered this term still appear.
- Each course's `requirementsDescription` is free text. A parser turns it into a tree: `all`, `oneOf`, `course` (with an optional minimum grade), `coreq`, `antireq`, `restriction` (open to / not open to a faculty or program) and `level` (for example "Level at least 3A").
- Anything the parser can't read stays on the course as raw text, appears in the side panel, and is listed in a parse report.

**Plan requirements: hand-written JSON, one file per plan**

- `data/plans/<program>--<specialization>.json`, transcribed from the 2026–27 Calendar and the CS school's checklists. Each file records its source URLs and calendar year.
- Requirement kinds: `course`, `oneOf` (for example ECE 224 or MTE 325), and `pool` (choose N from a list or a range, for example 3 from CS 340–398 and 440–489).
- Each requirement may carry a `suggestedTerm` taken from the CS school's suggested course sequences. Where no source gives a term, the build places the course in the earliest term after its prerequisites and marks it "computed".
- When the Calendar and a checklist disagree, the Calendar wins.

**Build checks** (`npm run data:build` fails on any of these):

- A plan names a course that is not in the catalog.
- The prerequisite graph has a cycle.
- A suggested term comes before a prerequisite's term.

## Tech stack and architecture

A static React app reads JSON produced by a separate build step, with no backend. The choices below are defaults; Claude Code may swap one if it explains why in the README.

| Layer | Choice | Why |
| --- | --- | --- |
| App | React + TypeScript + Vite | Fast local dev, typed data model, no server needed |
| Graph | React Flow (`@xyflow/react`) with term columns fixed, elkjs to order nodes within a column | Pan, zoom and clickable nodes out of the box |
| State | React state + URL query string | View-only; a link reproduces a view |
| Data scripts | Node + TypeScript (`tsx`) | Same types as the app |
| Tests | Vitest | Parser, filter and graph logic as pure functions |

&#91;embedded content: build-time data pipeline and run-time app\]

The API key is read only by `data:fetch` from `.env`, which is gitignored. The snapshot is committed, so anyone can run the app without a key.

## What done looks like

Checked on Dec 23, 2026. Items marked **Changed** were replaced by a later design decision, and
describe what the app does now.

**Runs**

- [x] `npm install && npm run dev` starts the app from the committed data snapshot, with no API key.
- [x] With `UW_API_KEY` in `.env`, `npm run data:fetch && npm run data:build` regenerates the snapshot and passes the build checks.
- [x] No console errors; layout works at 1280 px and at 390 px wide (the graph scrolls sideways on a phone).

**Data**

- [x] Every 2026–27 BCS and BMath (CS) plan with each valid specialization has a plan file that cites its sources (18 plans).
- [x] At least 95% of requisite strings for courses named in CS plans parse fully (99.5%); the rest show raw text in the side panel and appear in the parse report.
- [x] Unit tests cover the parser with real API strings, the eligibility filter, the "one of" default rule, and ancestor and descendant tracing.

**Behaviour, checked on BCS + Digital Hardware in 1A**

- [x] The board shows ECE 222 where plain BCS shows CS 251, plus ECE 124, 224, 327, 423 and the CS 450 / ECE 320 choice.
- [x] Setting specialization to None removes every ECE, MTE and GENE course from the board.
- [x] **Changed:** courses restricted to other students are not hidden when the plan names or lists them; they get a warning (ECE 423, MTE 120).
- [x] CS 136 is the default where CS 136 or CS 146 is accepted; picking CS 146 shows only CS 146, keeps the dropdown, and updates the graph and trace.
- [x] **Changed:** clicking CS 350 highlights its full prerequisite chain on the board, in term columns. The side panel no longer repeats the chain or counts the remaining courses.
- [x] **Changed:** electives with a term are "Choose 1" slots on the board. Breadth, which has no set term, is listed with its rules under "Also required" in the footer.
- [x] Changing the current term to 2A marks 1A and 1B courses as done (grey boxes).
- [x] The app links to its sources and says it is an unofficial planner (footer).

**Matches the mockup**

- [x] **Changed:** one board instead of three views. The profile bar, the side panel and the colours follow the [mockup](https://claude.ai/artifact/5P5kYrPUmv5RrdHSjDpj1d): orange for "take first", blue for "unlocked".

## Notes for Claude Code

- **Real data only.** Do not copy course data from the mockup: its ECE prerequisites, term placement and elective prerequisites were guessed. Test fixtures must be real API strings.
- **Ask before inventing.** If the Calendar is unclear about a requirement, put it in `data/OPEN_QUESTIONS.md` and keep building; don't guess.
- **Build order.** Data pipeline and parser first, with tests; then the graph and filter logic as pure functions; then the UI.
- **Term codes.** Confirm the API's `termCode` format before hard-coding terms; it appears to be 1 + two-digit year + start month (1269 = Fall 2026), but check this against the API.

Open questions for Sam:

- [x] Should a 4xx pool slot default to a specific course, or stay an unfilled slot until the student picks? **Decided:** it stays unfilled.
- [x] Should enriched variants (CS 145/146, MATH 145/146/147) ever be the default, for example for students who started in them? **Decided:** never; every dropdown offers them.
- [x] Should the eligibility filter also hide courses a student can't take until a level they won't reach in their plan? **Decided:** no. Courses are never hidden for their level, only flagged with a warning.

## Sources

- [2026-present BCS + Digital Hardware checklist](https://uwaterloo.ca/computer-science/sites/default/files/uploads/documents/2026-present-bcs-dhw.pdf)
- [CS prerequisite chart](https://uwaterloo.ca/computer-science/current-undergraduate-students/majors/prerequisite-chain-computer-science-major-courses/cs-prerequisite-chart)
- [CS checklists](https://cs.uwaterloo.ca/checklists)
- [Open Data API: getting started](https://uwaterloo.atlassian.net/wiki/spaces/UWAPI/pages/34025641600/Getting+Started+-+OpenAPI)
- [WatsMyMajor](https://www.github.com/theRoughCode/WatsMyMajor), [UWaterloo Dependency Tree](https://devpost.com/software/uwaterloo-dependency-tree)
