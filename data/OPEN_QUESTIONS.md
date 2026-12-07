# Open questions

The Calendar was unclear or contradicted another source in the places below. Each one gives the
choice the app makes for now, so the app could still be built. Calendar year: 2026–27.

## From the spec (for Sam)

1. **Should a 4xx pool slot default to a course?** The app leaves pool slots unfilled: a dashed
   "Choose 1" card. Clicking it lists the options, and clicking an option traces it.
2. **Should enriched variants ever be the default?** The app never defaults to CS 145/146 or
   MATH 145/146/147/148, but every dropdown lets you switch to them.
3. **Should the filter hide courses gated by level?** The app does not hide by level. A level rule
   only sets the earliest term in which a course can be placed.

## Default choices that override "lowest catalog number"

4. **CS 135 over CS 115.** The BMath List A note in the Calendar says CS majors take CS 135 (or
   CS 145), and CS 115 is the non-major route, so the CS plans default to CS 135.
5. **MATH 137/138 over MATH 127/128.** The CS checklists and suggested sequences name MATH 137/138.
   The Calendar does not restrict MATH 127, so this override is the app's choice. MATH 127 stays
   available in the dropdown.
6. **AMATH 242 for the BMath "one of" numerical-computation option** follows the lowest-number rule
   unchanged; confirm this is intended.

## Calendar data issues

7. **CS 448 has an empty prerequisite list.** "Must have completed the following:" is followed by
   no items. Its text is shown raw, and it is the one course in the parse report that does not
   parse fully.
8. **GENE 123 / MTE 120 (Digital Hardware, "one of").** The Calendar restricts GENE 123 to
   Management Engineering and MTE 120 to Mechatronics. Every option is closed to CS students, so
   the app keeps both, flags them "Restricted in Calendar", and defaults to MTE 120 by the
   catalog-number rule.
9. **ECE 423** is required by the Digital Hardware checklist, but the Calendar restricts it to
   Software Engineering and BASc students. It stays on the path with a warning. This conflicts with
   the acceptance check "no course restricted to another faculty's students appears anywhere": a
   course the plan *names* is shown and flagged, not hidden. Only courses the plan does not name
   are hidden.
10. **CS 350 and ECE 222 both fall in 3A** in the Digital Hardware sequence, but ECE 222 is a
    prerequisite of CS 350. The build reports this as a warning, not an error, because it is not
    a strictly earlier term. A student would need to take ECE 222 first or get consent.
11. **ENGL 119.** The 2026–present checklist says ENGL 119 moves to Communication List 1, but the
    2026–27 Calendar still lists it in List 2. The app follows the Calendar.
12. **CS 450 / ECE 320.** The checklist suggests this choice can also count toward a CS 4xx slot.
    The Calendar lists it as a separate requirement. The app follows the Calendar and does not
    double-count.
13. **The suggested sequences are the 2022–23 versions**, the latest the CS school publishes. The
    Digital Hardware notes there mention ECE 429, but the 2026–27 Calendar says ECE 320. The app
    uses the Calendar's course and the sequence's term.
14. **BMath List A also allows CS 116 and MATH 106.** Only CS 136/146 are offered on the CS paths,
    because CS 116 is the non-major follow-on to CS 115.
15. **Double counting.** The app does not check whether one course fills two requirements, for
    example a CS 4xx course that is also a specialization option. Pool options leave out courses
    the plan already requires.
16. **Requisite text naming engineering courses.** With specialization None, no ECE/MTE/GENE
    course appears as a card, node or elective. The prerequisite summary of an elective can still
    quote one, as in CS 459's "with one of CS 454, CS 456, ECE 358".

## Data source

17. **Open Data API key.** No key was available during the build, so the committed snapshot comes
    from the public Kuali Calendar API for the 2026–27 catalog. `npm run data:fetch` uses the Open
    Data API instead whenever `UW_API_KEY` is set. The parser tests still use real Open Data API
    strings (Fall 2025, term 1259).
