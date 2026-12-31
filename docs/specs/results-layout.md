---
label: implemented
---

# Results page: hideable Test list and Results layouts

## Problem Statement

On the results page (`/tests`), the Test list takes a fifth of the width at all times, and the screenshots of a Test are always shown as a table with one row per Subtest and one column per Arch version. With several Arch versions checked, or on a narrow screen or a screen used in portrait, the screenshots stay small or run off the page. The user wants more room for the screenshots, and a way to stack them.

## Solution

Two controls on the results page:

- A button that hides and shows the Test list. Hidden, the screenshots take the full width.
- A Results layout selector with three choices: **Row** (the current display, one column per Arch version), **2 columns** and **1 column**.

On a narrow screen (small width or portrait orientation), the page switches to a single-column design: the Test list takes the full width in place of the screenshots, under the toolbar, when it is shown, and the default Results layout is 1 column.

## User Stories

1. As the user, I want a button that hides the Test list, so that the screenshots use the full width.
2. As the user, I want the same button to show the Test list again, so that I can pick another Test.
3. As the user, I want the button in the sticky toolbar, so that it stays reachable when the Test list is hidden and while I scroll.
4. As the user, I want the search field to go away with the Test list when it is hidden, so that the page has no control left that does nothing.
5. As the user, I want the Test list to be shown by default on a wide screen, so that the page looks as it does today until I choose otherwise.
6. As the user, I want my choice of hiding or showing the Test list remembered by the browser, so that I do not redo it at every visit.
7. As the user, I want the Test list state kept out of the page URL, so that a shared link shows the Test, the CRTC, the Arch versions and the Subtest group, not my screen preferences.
8. As the user, I want a Results layout selector next to the Size control, so that all display settings are in one place.
9. As the user, I want a **Row** choice that keeps the current display, so that nothing changes for the case I already use.
10. As the user, I want a **1 column** choice that stacks every screenshot one under another, so that I can compare them by scrolling, or read them on a narrow screen.
11. As the user, I want a **2 columns** choice, so that I see more screenshots at once on a wide screen.
12. As the user, I want Row to be the default Results layout on a wide screen, so that the page looks as it does today until I choose otherwise.
13. As the user, I want my Results layout choice remembered by the browser, so that I do not redo it at every visit.
14. As the user, I want the Results layout kept out of the page URL, for the same reason as the Test list state.
15. As the user, I want, in 1 and 2 columns, the screenshots ordered one Subtest after the other, and within a Subtest in the order the Arch versions were checked, so that the order matches Row.
16. As the user, I want, with several Arch versions checked, each Subtest to start on a new line of the grid in 1 and 2 columns, so that a Subtest is never next to a screenshot of the following one.
17. As the user, I want the last cell of a Subtest left empty when its screenshots do not fill the line, so that the grid stays aligned.
18. As the user, I want, with a single Arch version checked, 2 columns to put two Subtests side by side, one group at a time, so that the second column is not wasted.
19. As the user, I want Row with a single Arch version to stay one column, as it is today.
20. As the user, I want each group separator (for example `R9E7/A`) to span the full width in every layout, so that the groups stay readable.
21. As the user, I want each screenshot to keep its caption (`ARCH CRTC n`), its tooltip and its link to the full-size image, in every layout.
22. As the user, I want a missing screenshot to show the same placeholder as today in every layout.
23. As the user, I want the messages "No results for CRTC n" and "Select at least one architecture" shown as today in every layout.
24. As the user, I want, in Auto size and in 1 or 2 columns, each screenshot to fill the width of its column, keeping its ratio, so that the room freed by hiding the Test list is used.
25. As the user, I want, in Auto size and in Row, the current fixed height, so that Row does not change.
26. As the user, I want the manual Size slider to keep its meaning (height in pixels) in all three layouts.
27. As the user, I want a narrow screen (width up to 768 px, or portrait orientation) to be recognised by the page itself, with no setting, so that a phone or a tablet works at once.
28. As the user, I want, on a narrow screen, the Test list to take the full width and replace the screenshots when it is shown, with the toolbar and its button staying on top, so that I can always go back to the results.
29. As the user, I want, on a narrow screen, the Test list hidden by default, so that I land on the results.
30. As the user, I want, on a narrow screen, picking a Test to hide the Test list and bring me to its results.
31. As the user, I want that automatic hiding not remembered, so that picking a Test on my phone does not hide the list on my desktop, and kept when the window is resized or rotated while a choice is stored.
32. As the user, I want, on a narrow screen and while nothing is remembered, 1 column as the default Results layout, so that screenshots are readable without any setup.
33. As the user, I want my remembered choice to win over these defaults on any screen, so that my setting is respected.
34. As the user, I want the page to follow a window that is resized or a screen that is rotated, so that I do not reload.
35. As the user, I want the sticky toolbar to wrap onto several lines on a narrow screen, as it does today.
36. As the user, I want Row with several Arch versions to scroll horizontally on a narrow screen, as it does today.

## Implementation Decisions

- The Test list is the left panel with the search field and the list of Tests. Hiding it hides both. The button lives in the sticky toolbar of the results area.
- The Test list visibility and the Results layout are two independent preferences stored in the browser's local storage, under their own keys. Neither is in the page URL, which carries the Test, the CRTC, the Arch versions and the Subtest group being read (see `results-subtest-groups.md`).
- Defaults while nothing is stored: wide screen = Test list shown, Row; narrow screen = Test list hidden, 1 column. A stored value wins over the default on any screen.
- Narrow screen = the media query `(max-width: 768px), (orientation: portrait)`. It is handled by CSS only, which also reacts to a resize or a rotation. Script code that needs to know the current default reads the same media query, and the first render must use it.
- On a narrow screen the page is a single column: the Test list, when shown, takes the full width below the toolbar and the screenshots are not displayed; picking a Test hides the Test list, without storing that state. When the screen mode changes (resize, rotation), defaults are evaluated again for what is not stored; a stored choice, and an automatic hiding on top of it, stay.
- The grid is built by a pure function in its own browser module, loadable by Node. Input: the Results layout, the number of checked Arch versions, and the Subtests of the chosen CRTC in display order; the plan derives the group (separator) boundaries from their names. Output: a plan made of full-width separators and lines of cells; a cell designates a screenshot (Subtest × Arch version, in checked order) or is empty.
- Rules of the plan (no empty line is emitted: with no Arch version checked, only the separators remain; the page shows a message instead):
  - Row: one line per Subtest, one cell per checked Arch version.
  - 1 column: one cell per line; Subtests in order, Arch versions in checked order within a Subtest.
  - 2 columns, several Arch versions: each Subtest starts a new line; its cells fill lines of two; the last line is completed with an empty cell if needed.
  - 2 columns, a single Arch version: cells of consecutive Subtests fill lines of two without gaps; a group boundary ends the current line (the last line of a group may hold one cell).
  - A separator is emitted at each group boundary, in every layout, and spans the full width.
- The existing page code keeps building each screenshot cell (link, tooltip, caption, missing-file placeholder) and renders the plan; the plan does not carry markup.
- Auto size: in Row, unchanged (fixed height). In 1 and 2 columns, the screenshot fills the width of its column, keeping the ratio of the capture. The manual Size slider sets a height in pixels in all layouts; in 1 and 2 columns the frame is never wider than its column.
- The Results layout selector sits next to the Size control, in the toolbar.
- No glossary term and no ADR: these are interface choices, easy to reverse.

## Testing Decisions

- A good test checks external behaviour: for given inputs (layout, number of Arch versions, Subtests with their groups), the plan returned. It does not inspect markup, CSS or the module's internals.
- One test seam: the pure function of the grid module, run under Node with the project's existing test runner.
- Cases: Row with one and several Arch versions; 1 column with one and several; 2 columns with an even and an odd number of cells per Subtest (several Arch versions, empty cell); 2 columns with a single Arch version across and at a group boundary; the separator in every layout; no Subtest and no Arch version.
- Prior art: none for browser scripts (`public/js/` has no test). Tests of data and of the server in `test/` give the runner and the file conventions.
- Checked by hand in the browser, and left for the final validation ticket: the Test list button and its stored state; the stored Results layout and the defaults; the narrow-screen behaviour (resize, rotation, a phone); Auto size in each layout; the sticky toolbar on a narrow screen.

## Out of Scope

- Redesigning the toolbar for narrow screens.
- A Results layout or Test list state in the page URL.
- Changing the Test list content, search, the Size slider's range, or the Test summary and Compendium references.
- Changing how screenshots are named, loaded or compared.
- Other pages (`/run`, `/summary`, `/ssmcsl`, `/welcome`).

## Further Notes

- Subtests have no title of their own: the only separator is the band of their Subtest group, so 2 columns with a single Arch version can show several Subtests of a group with no label between them.
