---
label: ready-for-agent
---

# Test summaries and Compendium references

## Problem Statement

Shakerland shows each SHAKER Test only by its id and its menu title (`A5 R13 UPDATE IN 4 USEC SCREENS`, `BCAPS RVNI LTD`…). Those titles are shorthand for specialists: a visitor comparing an emulator's screenshots with a real CPC cannot tell what hardware behaviour a Test checks, nor where to read about it. The Amstrad CPC CRTC Compendium, which the site already serves as a PDF, documents every one of these behaviours, but nothing links a Test to the right section, and its 296 pages are hard to navigate without one.

A mapping from SHAKER menus to Compendium sections exists outside the repo, but it targets SHAKER 2.6 and Compendium 1.10, was produced by a language model without verification, and its section numbers are wrong for 1.11 in places (chapter 14 was renumbered).

## Solution

Every Test gets a Test summary (one or two plain-language sentences giving the general idea of what is checked) and, when one fits, a Compendium reference (the 1.11 section that documents the behaviour). Both appear on the Test's detail view in the results page, and on a new Test index page that lists every Test by module with its summary and a link that opens the Compendium PDF at the referenced section. The Test index is also where the summaries and references are proofread.

## User Stories

1. As a visitor, I want a short plain-language explanation of each Test, so that I understand what a screenshot is meant to show before comparing Archs.
2. As a visitor, I want the explanation to give the general idea rather than the exact rules, so that I am not lost in counter names and microsecond deadlines.
3. As a visitor, I want a link from a Test to the Compendium section that documents it, so that I can dig into the details when I want to.
4. As a visitor, I want that link to open the Compendium at the right page, so that I do not have to search a 296-page PDF.
5. As a visitor, I want the section number and title shown next to the link, so that I know what I am about to read.
6. As a visitor, I want the section numbers to match the Compendium version the site serves (1.11), so that a reference never points to an unrelated section.
7. As a visitor, I want a Test index page listing every Test with its explanation, so that I can see at a glance what SHAKER covers.
8. As a visitor, I want the Test index grouped by module (A to E), so that it follows the SHAKER menus.
9. As a visitor, I want each Test id on the Test index to link to its detail view in the results page, so that I can go from the explanation to the screenshots.
10. As a visitor, I want the Test index reachable from the welcome page, next to the Compendium, so that I find it without knowing its address.
11. As a visitor, I want the Test summary and Compendium reference on a Test's detail view, so that I read the explanation next to the screenshots.
12. As a visitor, I want nothing shown where a Test has no summary or no reference, so that the page is not cluttered with placeholders.
13. As a visitor, I want the Test index to name the Compendium v1.11 as the source of the references, with a link to it, so that I know where the section numbers come from.
14. As a visitor, I want the Test index to stay a plain table I can search with my browser, so that it loads fast and needs no extra controls.
15. As the maintainer, I want summaries written in our own words rather than copied from the Compendium, so that they are easier to read than the Compendium's very technical text.
16. As the maintainer, I want each reference checked against the content of the section, not just its number, so that a Test never links to a section about something else.
17. As the maintainer, I want no reference rather than a guessed one when no section fits, so that the site never sends readers to the wrong place.
18. As the maintainer, I want Tests whose reference is doubtful or missing listed as open questions, so that I can settle them later.
19. As the maintainer, I want to proofread all summaries and references on the Test index page, so that I review them in their final form rather than in a JSON diff.
20. As the maintainer, I want section titles and pages stored once in a single table, so that a title is never copied with a typo into one Test and correctly into another.
21. As the maintainer, I want that table rebuilt from the PDF when a new Compendium version comes out, and an automatic check that tells me which references no longer exist, so that a version bump does not silently break links.
22. As the maintainer, I want an automatic check that every Test summary is present and short, so that an edit to the Test data cannot leave an empty or overlong explanation.
23. As the maintainer, I want the old free-form `desc` field gone and its two values moved to the right place, so that there is one way to describe a Test.
24. As the maintainer, I want the checks to run with `npm test` and no new dependency, so that they are cheap to run and to keep.

## Implementation Decisions

- **Granularity.** One Test summary and at most one Compendium reference per Test (menu entry such as `A5`), never per Subtest. The reference field is a list so that secondary sections can be added later, but this work fills in only the primary section.
- **Test data schema.** Each Test in the Test data gains `summary` (English string, one or two sentences, at most 250 characters) and `accc` (list of Compendium 1.11 section numbers as strings, e.g. `["13.8.1"]`). The `desc` field is removed: `A1`'s `§ 8` becomes its `accc` value (after checking it is the right section), and `B2`'s `Odd Parity` is folded into its summary. A Test with no fitting section has no `accc` field (or an empty list); every Test has a summary.
- **Compendium section table.** A new data file maps each Compendium 1.11 section number to its title and to its page in the English 1.11 PDF file (the page index in the file, which may differ from the printed page number). It is extracted once from the English 1.11 PDF (table of contents for levels it lists, document body for deeper levels it omits). It is the only source of section titles and pages; the Test data holds section numbers only. It is served to the browser alongside the Test data.
- **Section numbering.** Numbers follow Compendium 1.11. The Markdown conversion available for reading is 1.10; chapter 14 differs (1.11 inserts 14.4 "HSYNC and frame position" and shifts 14.4–14.8 to 14.5–14.9). Every 1.10 number is translated to 1.11 by matching the section title, never copied as is. Page numbers from the external cross-reference are ignored.
- **Mapping work.** The external SHAKER 2.6 ↔ Compendium 1.10 cross-reference is a starting point only. Each mapping is checked against the content of the section. Tests absent from it (SHAKER 2.7 entries) or wrongly mapped in it are mapped from the Compendium directly. When no section fits, the Test gets no reference. Doubtful or missing references are recorded in a new improvements theme on Compendium references, listed in the improvements index, as questions to settle.
- **Writing the summaries.** Summaries are rewritten in plain English from the Compendium's content. Similar wording is acceptable (the Compendium's author is the site's maintainer), but the goal is the general idea. Register and counter names may appear if explained in passing.
- **Reference rendering.** A reference displays as "§<number> <title>" and links to the English 1.11 PDF with a `#page=<n>` fragment (the PDF has no bookmarks or named destinations). All reference links (and the Test index source link) open in one named tab, reused by every click, so that each click shows the section instead of opening a new tab or window. The French PDF is not linked from references.
- **Test index page.** A new page served at `/summary`, linked from the CRTC Compendium section of the welcome page (not from the main menu, whose entries are images in a font that is not available for a new one). One table per module, in module order, with columns: id (link to the Test's detail view in the results page, e.g. `/tests?test=A5`), name, summary, reference. A line names *The Amstrad CPC CRTC Compendium* v1.11 by Longshot as the source of the references, linking to the English PDF; no licence notice. No search or filter.
- **Results page.** The Test detail view shows the summary under its title, followed in the same paragraph by the reference in parentheses, with no "Compendium" label. Missing summary or reference: nothing rendered in its place. The Test list is unchanged.
- **Server.** A route serves the Test index page and one serves the Compendium section table, following the existing pattern for the Test data and the Arch data.

## Testing Decisions

- A good test here checks the published data as the pages consume it: what the Test data and the Compendium section table say, not how the pages render it.
- One test seam: a data test run by Node's built-in test runner through a new `npm test` script, with no new dependency. It checks that:
  - every section number in every Test's `accc` exists in the Compendium section table;
  - every Test has a non-empty `summary` of at most 250 characters;
  - no Test has a `desc` field;
  - every entry of the Compendium section table has a non-empty title and a positive integer page.
- Page rendering (Test index and detail view) is checked by hand in the browser: the template is simple, and the risk is in the data.
- Prior art: none, the repo has no automated tests yet. The previous spec relied on manual checks only.

## Out of Scope

- French summaries, and links to the French PDF.
- Secondary Compendium sections.
- Summaries or references per Subtest.
- Search, filters or tooltips on the Test index or the Test list.
- A main menu entry for the Test index.
- Automated tests of the page rendering.
- Updating the external cross-reference document.

## Further Notes

- The Compendium is CC BY-NC-ND 4.0; its author is the site's maintainer and agreed to reformulated summaries.
- Sources used for mapping: the SHAKER menu transcriptions and the cross-reference in the sibling `amspirit-test` folder, the Markdown conversion of the Compendium 1.10 in the shared CPC resources folder, and the English 1.11 PDF the site serves.
- Sections of the fourth level and below (e.g. `14.4.4.1` in 1.10) are not in the 1.11 table of contents and must be located in the document body when extracting their page.
