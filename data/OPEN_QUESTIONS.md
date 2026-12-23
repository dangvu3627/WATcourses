# Open questions

The Calendar was unclear or contradicted another source in the places below. Each one gives the
choice the app makes for now, so the app could still be built. Calendar year: 2026–27.

## From the spec (for Sam)

1. **Should a 4xx pool slot default to a course?** The app leaves pool slots unfilled: a dashed
   "Choose 1" card. Clicking it lists the options, and clicking an option traces it.
   **Decided:** keep this design.
2. **Should enriched variants ever be the default?** The app never defaults to CS 145/146 or
   MATH 145/146/147/148, but every dropdown lets you switch to them.
   **Decided:** an enriched course (CS 145/146, MATH 145–148, any "E" course such as CS 240E) is
   never a default, for plan choices or prerequisite dropdowns. A test checks every plan.
3. **Should the filter hide courses gated by level?** The app does not hide by level. A level rule
   only sets the earliest term in which a course can be placed.
   **Decided:** never hide, only flag a warning. This also covers level rules tied to another
   program (ECE 380, "Level at least 3A Computer Engineering").

## Default choices that override "lowest catalog number"

4. **CS 135 over CS 115.** The BMath List A note in the Calendar says CS majors take CS 135 (or
   CS 145), and CS 115 is the non-major route, so the CS plans default to CS 135.
5. **MATH 137/138 over MATH 127/128.** The CS checklists and suggested sequences name MATH 137/138.
   The Calendar does not restrict MATH 127, so this override is the app's choice. MATH 127 stays
   available in the dropdown.
   **Decided:** default to the course the degree names (the checklist or sequence), over the
   lowest catalog number.
6. **AMATH 242 for the BMath "one of" numerical-computation option** follows the lowest-number rule
   unchanged; confirm this is intended.

## Calendar data issues

7. **CS 448 has an empty prerequisite list in the Calendar.** "Must have completed the
   following:" is followed by no items. The Open Data text ("CS 350 or SE 350") is complete, and
   the committed snapshot now uses it.
8. **GENE 123 / MTE 120 (Digital Hardware, "one of").** The Calendar restricts GENE 123 to
   Management Engineering and MTE 120 to Mechatronics. Every option is closed to CS students, so
   the app keeps both, flags them "Restricted in Calendar", and defaults to MTE 120 by the
   catalog-number rule.
   **Decided:** flag a warning but let the student choose. Every option of a plan's "one of" stays
   in its dropdown, restricted ones marked "⚠ restricted"; a restricted course gets an amber "!" on
   its box and a warning in the side panel. Restricted pool electives are
   offered the same way (see 3).
9. **ECE 423** is required by the Digital Hardware checklist, but the Calendar restricts it to
   Software Engineering and BASc students. It stays on the path with a warning. This conflicts with
   the acceptance check "no course restricted to another faculty's students appears anywhere": a
   course the plan *names* is shown and flagged, not hidden. Only courses the plan does not name
   are hidden.
   **Decided:** keep it on the path with a warning (amber "!" on the box, warning in the side panel).
10. **CS 350 and ECE 222 both fall in 3A** in the Digital Hardware sequence, but ECE 222 is a
    prerequisite of CS 350. The build reports this as a warning, not an error, because it is not
    a strictly earlier term. A student would need to take ECE 222 first or get consent.
    **Decided:** a course may sit in the same term as its prerequisite (the plan's own or after a
    move). Both boxes get an amber "!", the side panel and the move message say so. A course before
    its prerequisite is still refused. Corequisites in the same term are fine.
11. **ENGL 119.** The 2026–present checklist says ENGL 119 moves to Communication List 1, but the
    2026–27 Calendar still lists it in List 2. The app follows the Calendar.
12. **CS 450 / ECE 320.** The checklist suggests this choice can also count toward a CS 4xx slot.
    The Calendar lists it as a separate requirement. The app follows the Calendar and does not
    double-count. **Decided:** show a note, still no double counting (see 15).
13. **The suggested sequences are the 2022–23 versions**, the latest the CS school publishes. The
    Digital Hardware notes there mention ECE 429, but the 2026–27 Calendar says ECE 320. The app
    uses the Calendar's course and the sequence's term.
14. **BMath List A also allows CS 116 and MATH 106.** Only CS 136/146 are offered on the CS paths,
    because CS 116 is the non-major follow-on to CS 115.
15. **Double counting.** The app still counts each course once, and pool options leave out
    courses the plan already requires. **Decided:** show a note, still no double counting. A course
    that fills a specialization requirement and also fits another category (CS 450 in Digital
    Hardware is also a CS 440–489 course; a CS 452 upper-year pick also fits the Systems pool) gets
    a ×2 badge, an "Also counts toward" section in the drawer, and "also counts for …" in pickers.
    Not flagged: the three upper-year CS pools against each other, and core courses (CS 341) against
    elective pools, which the Calendar says are additional.
16. **Requisite text naming engineering courses.** With specialization None, no ECE/MTE/GENE
    course appears as a card, node or elective. The prerequisite summary of an elective can still
    quote one, as in CS 459's "with one of CS 454, CS 456, ECE 358".

## Open Data API vs. the Calendar

The committed snapshot now comes from the Open Data API (terms 1261, 1265 and 1269). Of the 92
courses the plans name, 69 parse to the same course logic from both sources. Most of the other 23
differ only in how level, program or milestone text is grouped. The cases below differ in which
courses count.

17. **CS 383.** The Calendar says "Must have completed the following: CS 240, CS 240E", which means
    both, even though each is an antirequisite of the other. The Open Data text says
    "CS 240/CS 240E". The app uses the Open Data reading: either one.
18. **AMATH 242 and CS 371.** Open Data: one of CS 116/136/138/146 **and** one of CS 114 (60%)/115/
    135/145. Calendar: one of CS 116/136/138/146, **or** one of CS 115/135/145 together with 60% in
    CS 114. A student on a CS path meets both, so their path doesn't change. Which one is correct?
19. **CS 459's corequisite.** The Open Data text "Coreq: CS 454, CS 456 or ECE 358" is ambiguous,
    and the parser reads it as CS 454 **and** (CS 456 or ECE 358). The Calendar says "one of" all
    three. The app shows the text as parsed, and the raw text sits next to it in the side panel.
20. **Typos in the Open Data text that the parser repairs:**
    - "ECE2 52" → ECE 252 (ECE 423)
    - "241CS/241E" → CS 241/241E (CS 449)
    - codes with no space, such as "AE392" and "ENGL109" (MSE 422, COMMST 228)

    The Calendar has the correct codes, so these repairs could be dropped once the API text is
    fixed.
21. **Programs listed as alternatives to courses**, e.g. SE 463's "…, SYDE 322, Computing Option,
    Software Engineering Option" and BIOL 465's "… or BCS Bioinformatics Specialization". The app
    reads each program as a restriction branch of the "one of", so a Bioinformatics student meets
    BIOL 465 without CHEM 233/237. Is that the intended reading?
22. **ACTSC 231** is the one plan course whose text still does not parse fully: "(STAT 220 with a
    grade of at least 70% or a corequisite of STAT 230 or 240)". A "corequisite" option inside a
    prerequisite has no clean tree form, so it is kept as raw text.

## Term load

24. **Decided: the load is counted in Calendar units.** Each course's units come from the
    Calendar (`credits` on its Kuali page, stored as `units` in `data/snapshot/calendar-courses.json`
    and carried into the catalog for either source). The usual load is 2.5 units; a term over that
    turns red but nothing is refused. Courses that aren't 0.5 units: the labs BIOL 130L, BIOL 240L,
    CHEM 120L, CHEM 123L, CHEM 262L, CS 136L, KIN 104L, KIN 121L, KIN 221L, SYDE 192L (0.25) and
    MTE 120 (0.75). Eleven courses aren't in the Calendar (the Laurier "W" courses, the EMLS/ENGL
    "R" variants, SYDE 182 and 192); they count as 0.5, or 0.25 if the code ends in L. A "Choose 1"
    slot counts the units its options share, else 0.5. No PD or COOP course is on any plan.
25. **Plans that start above the load.** Some plans put more than 2.5 units in a term by default
    (Bioinformatics 1A with two labs is 3.5; Business 1A is 4.5). Over 2.5 is only flagged in red,
    never refused, for a plan's own sequence or for a move.
26. **How early can a course be moved?** Only Calendar rules block a move: prerequisites on the
    path, a "Level at least" rule, and for a slot the soonest any option could be taken. That
    term follows prerequisite chains through the catalog, taking the path's branch of a "one of"
    when the path has one, and counting a program-tied level ("Level at least 2B Systems Design
    Engineering") as that level. A course's year (a 200-level course suggested for 2A) and the
    plan's own term are suggestions only, so COMMST 223 or BIOL 239 can move to 1A. Gaps:
    - Courses taught at Laurier (CS 460W, 468W, 469W) publish no requisites here; they are
      unknown, so they don't lower a slot's floor.
    - CS 499T (Honours Thesis) lists only a program restriction, so the "CS 440–498, CS 499T,
      CO 487 or STAT 440" slot has no floor and can move to any term. In practice a thesis
      needs a supervisor's consent late in the degree. **Decided:** resolved, no floor.
    - AI electives start at 2B: CO 367 needs CO 250, which needs first-year math.

## Data source

23. **Sources.** The snapshot uses the Open Data API key (`UW_API_KEY` in `.env`, gitignored and
    never written to the snapshot). The Calendar snapshot (`data/snapshot/calendar-courses.json`)
    is kept as a fallback: `npm run data:build -- --source=calendar` uses it, and `data:build`
    switches to it on its own if the Open Data snapshot is missing.
