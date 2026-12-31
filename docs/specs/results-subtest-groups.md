---
label: implemented
---

# Results page: Subtest group bands, links to a group, reading position kept

## Problem Statement

On the results page (`/tests`), the letters that separate the Subtest groups of a Test (A, B, C…) are plain small text: while scrolling, it is hard to see where a group starts and which one is on screen. There is no way to send someone a link to a group: a link opens the top of the Test, which can hold up to 48 groups (B1 on CRTC 0).

Changing the display (Results layout, size, checked Arch versions) rebuilds the page with other line heights. The screenshots shift and the user no longer knows where they are in the Test.

In addition, the groups are wrong when a group has more than nine Subtests. They are sorted as text (`A1, A10, A11, A2`) and `A11` opens a false group named `A1`. This affects D3 on every CRTC, and DU on CRTC 3 and 4, where group G (34 Subtests) is split into `G`, `G1`, `G2` and `G3`.

## Solution

- Each Subtest group opens with a full-width coloured band showing the Test and the group in large type (`D3 · A`). The band of the group being read stays at the top of the screenshots while scrolling.
- The band is a link to its group. Clicking it brings the band to the top. The page address always names the group being read, so copying it, or the band's link, gives a link that opens at that group.
- When the display changes and the Test stays the same, the page stays on the Subtest being read.
- Subtests are sorted by number, and each group has exactly one band.

## User Stories

1. As the user, I want each Subtest group to open with a full-width coloured band, so that I see at once where a group starts.
2. As the user, I want the group's letter in large type on the band, so that I can read it at a glance.
3. As the user, I want the band to name the Test as well (`D3 · A`), so that I know which Test I am in once its title has scrolled away.
4. As the user, I want the band of a group with a Subfolder to show it (`B1 · R9E57-P-EVEN/A`), so that two groups with the same letter are not confused.
5. As the user, I want the band of the group being read to stay at the top of the screenshots while I scroll, so that I know where I am in a long group.
6. As the user, I want the band to be replaced by the next group's band when I reach it, so that only one stays at the top.
7. As the user, I want the band in all three Results layouts, so that the marking does not depend on my display.
8. As the user, I want the band's text to stay visible when Row scrolls horizontally, so that I can read it with many Arch versions checked.
9. As the user, I want a link icon on the band on hover and on keyboard focus, so that I understand that it can be clicked.
10. As the user, I want a click on a band to bring it to the top, so that I see the group from its start.
11. As the user, I want the band to be a real link, so that I can copy its address from the browser's menu, or open it in a new tab.
12. As the user, I want to follow a band with the keyboard, so that the mouse is not required.
13. As the user, I want a link to a group to open the page on that group, so that I can show someone a precise result.
14. As the user, I want the link to carry the Test, the CRTC and the checked Arch versions, so that the reader sees the same screenshots.
15. As the user, I want the link not to carry the Results layout, the size or the Test list state, so that the reader keeps their own display.
16. As the user, I want the page address to follow the group I am reading as I scroll, so that I can copy it at any time.
17. As the user, I want no group in the address while I am above the first band, so that the address of a Test I have just opened stays simple and reloading shows its summary.
18. As the user, I want reloading the page to bring me back to the group I was reading, so that I do not search for it again.
19. As the user, I want the browser's Back button to ignore group changes, so that Back still leaves the page.
20. As the user, I want to land on the last groups of a Test too, so that their links work like the others.
21. As the user, I want a link with an unknown group to open the Test at the top, with no error, so that an old link remains usable.
22. As the user, I want a link to a group opened on a narrow screen to show the results even if I left the Test list open, so that I land on the group.
23. As the user, I want that hiding of the Test list not remembered, so that my own choice stays.
24. As the user, I want the page to stay on the Subtest I am reading when I change the Results layout, so that I do not lose my place.
25. As the user, I want the same when I change the size, including while I drag the slider, so that I can adjust it on the screenshot I am looking at.
26. As the user, I want the same when I check or uncheck an Arch version, so that I can add a comparison to the Subtest I am reading.
27. As the user, I want the same when I hide or show the Test list, resize the window or rotate the screen, so that no display change moves me.
28. As the user, I want the same when I change the CRTC, so that I can compare a Subtest across CRTC types.
29. As the user, I want to land on the band of the same group when the Subtest does not exist on the new CRTC, and at the top when the group does not exist either, so that I land as close as possible.
30. As the user, I want to stay at the top when I was at the top, so that the title and the summary stay visible.
31. As the user, I want picking another Test to show its top, with no group in the address, so that I start with its summary.
32. As the user, I want the page to stay in place while the screenshots load, so that the group does not slide away after I land on it.
33. As the user, I want the page to stop holding its place as soon as I scroll myself, so that it never fights me.
34. As the user, I want Subtests sorted by number (`G1, G2… G10`), so that a sequence reads in order.
35. As the user, I want one band per group whatever its number of Subtests, so that D3 shows A to D and DU shows A to G.

## Implementation Decisions

- **Vocabulary**: a Subtest group is defined in the glossary. Its name is the Subtest's name without its final number, preceded by its Subfolder and `/` when it has one. A Subtest whose name has no final number is a group of its own (`SETTINGS`, `ZA`, `TYPE-1A`).
- **Grouping and order** are pure logic, in the existing grid module. Subtests are sorted by Subfolder, then by name with numbers compared as numbers. A band is emitted when the group name changes, instead of relying on the last character of the Subtest's name.
- **The grid plan** keeps its shape: separators carrying the group name, and lines of cells. The rules for the three Results layouts do not change. The page renders a separator as the band.
- **Band**: a link inside a full-width row, sticky at the top of the scrolling area of the screenshots. Its address is the page's address with this group. A plain click is handled in the page, with no reload; a click with a modifier or the middle button keeps the browser's behaviour.
- **Address**: a `group` parameter next to `test`, `crtc` and the Arch versions, holding the group name, URL-encoded. It names the group whose band is at the top of the visible area, and is absent above the first band.
- **Address updates** replace the current history entry. While scrolling, they wait for a pause of about 200 ms, since browsers limit their rate; a click on a band updates it at once. Picking another Test removes the group.
- **Reading position**: the Subtest at the top of the visible area below the sticky band, with its offset. When a line holds two Subtests, the first one counts. Above the first band, the position is the top.
- **When it is kept**: it is taken before every display change that keeps the Test, and restored afterwards: Results layout, size, Arch versions, Test list, resize, rotation, CRTC. A series of changes (slider drag) must not drift.
- **When the screenshots are not displayed** (Test list shown on a narrow screen, no Arch version checked), the last reading position and the group in the address are kept, and restored when the screenshots return.
- **Fallback**, a pure function of the grid module: given the position sought and the Subtests available, it returns the same Subtest (same Subfolder and name), otherwise the band of the same group, otherwise the top. A link's group goes through the same function.
- **Opening a link with a group**: on a narrow screen, the Test list is hidden without storing it, as when a Test is picked.
- **Screenshots still loading**: each one reserves an approximate height. Exact heights cannot be known in advance: ratios range from 1.22 to 1.42 between Arch versions, and each photo of a real CPC has its own. The page therefore realigns on the target (link, clicked band or kept position) as screenshots load, until the user scrolls (wheel, touch, keyboard, scroll bar). The page's own scrolling must not count as the user's.
- **End of the page**: blank space below the last screenshots, just enough for the last band to reach the top. It follows size and layout changes.
- No ADR: these are interface choices, easy to reverse.

## Testing Decisions

- A good test checks external behaviour: for given Subtests, the order, the groups, the plan or the position returned. It does not inspect markup, CSS or the module's internals.
- One seam, already in place: the pure functions of the grid module, run under Node with the project's test runner. No browser test dependency is added.
- Cases: numeric order beyond nine; one group beyond nine Subtests; Subtests without a final number; several-letter names; same letter in two Subfolders; the plan with these groups in each layout; fallback to the same Subtest, to the group, and to the top; a link's group, known and unknown.
- On the real Test data: on every CRTC, each group of a Test appears once; D3 gives A to D, and DU on CRTC 3 gives A to G.
- Prior art: the existing tests of the grid module, and the tests of the Test data.
- Checked by hand in the browser, and left for the final validation ticket: the look of the band and its stickiness in each layout; click, new tab and keyboard; the address while scrolling, on reload and after changing Test; the position after each kind of display change; landing on a group while screenshots load, on the last group, and on a narrow screen.

## Out of Scope

- A link to a single Subtest.
- Copying the link to the clipboard on click.
- Quick access to the groups (row of letters, menu): noted in the results page improvements.
- Folding a group.
- The Results layout, the size or the Test list state in the address.
- Other pages (`/run`, `/summary`, `/ssmcsl`, `/welcome`), and the names of the screenshots.
