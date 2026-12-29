---
label: implemented
---

# Module E in the Test data, as Unpublished Tests

## Problem Statement

SHAKER 2.7 has a module E (13 Tests), and its module CSLs are already in Shakerland, but the Test data stops at module D. The user wants module E's screenshots for regression checks of lite, and wants to look at them in the local copy of Shakerland next to other Arch versions (cpcse 0.17.0 has them). There are no screenshots of a real CPC for module E yet, so its Tests must not show on the public site, which is another deployment of the same code with its own PictureBank.

## Solution

Module E's Tests join the Test data, each marked as an **Unpublished Test**. The local copy (local tools on) lists and shows them like any other Test; the public site (local tools off) does not list them anywhere. Their screenshots stay reachable by direct URL: publishing is controlled by which images the user puts online. `/run` can run module E, one Test at a time, like modules A to C. Tests E5, E8, E9, E0, EU, EV and EJ, which emit no SHAKER code, are in the Test data with their Subtests, but have no code and are not run by `/run` yet; neither are Subtest B of E4 and Subtests C–E of E7, which have no code either.

## User Stories

1. As the user, I want module E's Tests in the Test data, so that Shakerland knows their Subtests, CRTC types and SHAKER codes.
2. As the user, I want each module E Test named after its SHAKER menu title, so that it reads like the other modules' Tests.
3. As the user, I want E1 (R5 STORIES 2ND ROUND) to have Subtests A–D on CRTC 0–4, codes 03FA–03FD, so that its four screens are named.
4. As the user, I want E2 (CRTC 1 VMA TRT C4=R4=0 ON ADJ LINE C4=1 ON NO-EXTENT FRAME) to have Subtests A–C on CRTC 1, codes 0400–0402.
5. As the user, I want E3 (CRTC 0 C4/C9 COUNTER LOGIC BUG) to have Subtests A–C on CRTC 0, codes 0403–0405.
6. As the user, I want E4 (CRTC 3/4 : C4 OVERFLOW) to have Subtest A on CRTC 3 and 4, code 0406, and Subtest B on the same CRTC types, without a SHAKER code.
7. As the user, I want E6 (CRTC 0 : C9 COMPARATOR R9/R5 SWITCH MECH.) to have Subtests A–D on CRTC 0, codes 0407–040A.
8. As the user, I want E7 (CRTC 2 : LAST LINE/HSYNC MECH.) to have Subtests A–B on CRTC 2, codes 040B–040C, and Subtests C–E on CRTC 2, without a SHAKER code.
9. As the user, I want E5 (SPLIT RAST COLOR POS) in the Test data with Subtests A–D on CRTC 0–4 and E–F on CRTC 3–4, without a SHAKER code, so that its screens have names before any capture method exists.
10. As the user, I want the module E screenshot names to match cpcse 0.17.0's (`E1_CRTC0_A`…), so that the two Arch versions compare at once.
11. As the user, I want each module E Test to have a provisional Test summary taken from its menu title and no Compendium reference, so that the Test data checks pass until the research on what each Test checks is done.
12. As the user, I want a Test to be markable as an Unpublished Test in the Test data, so that I decide per Test what the public site lists.
13. As the user, I want all module E Tests marked as Unpublished Tests, so that none shows on the public site.
14. As the user, I want to remove the mark from one Test when its real-CPC screenshots arrive, so that it shows on the public site without other changes.
15. As a visitor of the public site, I want the Test list, the Test view and the Test index to show no Unpublished Test, so that I only see Tests with a real-CPC reference.
16. As the user, I want the local copy (local tools on) to list and show Unpublished Tests like the others, so that I can look at module E's screenshots.
17. As the user, I want Unpublished Tests' screenshots to stay reachable by their direct URL, so that nothing about image serving changes.
18. As the user, I want `/run` to offer module E's Tests and run them one at a time from module E's Menu snapshot, so that I can check lite against cpcse or a previous lite on module E.
19. As the user, I want a Run of module E to store each screenshot under its Shakerland name (`<Test>_CRTC<X>_<Subtest>`), so that it compares to the Reference.
20. As the user, I want `/run` to skip E5 with its reason (no Test slice in the module CSL) instead of failing, so that a Run of the whole module E plays the other Tests.
21. As the user, I want the check that compares module CSLs with the Test data to cover module E, so that a code or Test missing on one side is reported.
22. As the user, I want E5's absence from the module E CSLs listed as a known CSL mismatch, so that adding it later makes the check fail until the entry is removed.
23. As the user, I want SHAKER codes to stay unique across the Test data, a Subtest without a code being allowed, so that a capture without a code does not break the checks.
24. As the user, I want the Dataset scripts to count module E's screenshots like any other, so that an Arch version without them shows them as Missing files.

## Implementation Decisions

- **Test data schema**: a Test may carry `"unpublished": true`; absent means published. Any other value is invalid. A Subtest's `hex` becomes optional: a Subtest without it has no SHAKER code (E5).
- **Module E entries**: 13 Tests, module `E`, ids `E1`–`E9`, `E0`, `EU`, `EV`, `EJ`, `name` = the SHAKER 2.7 menu title (read in `SHAKE27E.BIN` on `shaker27.dsk`; for E8, E9, E0, EU, EV and EJ, on `shaker27_wip.dsk`), Subtests and codes as in the user stories, measured in lite 1.19 headless by playing each module E CSL as is (every `wait_ssm` got its code, no other code), E7 C–E on `shaker27_wip.dsk` (the only disk that has them), and E5 by hand (no capture code; 4 screens on CRTC 0–2, 6 on CRTC 3–4). `summary` provisional from the menu title; no `accc`. All `unpublished: true`.
- **Publication filter**: `/api/tests` serves the Test data without Unpublished Tests when local tools are off, and in full when they are on. The pages (`/tests`, `/summary`, `/run`) all read `/api/tests`, so none changes. The `/run` engine keeps reading the full Test data (it only exists with local tools on).
- **Run engine**: a Subtest without a code is never expected from lite: it takes no part in the code → Subtest maps. A Test whose Subtests all lack a code on a CRTC type and has no Test slice is skipped with the existing reason.
- **CSL ↔ Test data check**: module E joins the modules checked; E5's absence from the module E CSLs is a listed mismatch per CRTC type.
- **Glossary**: Unpublished Test is defined in `GLOSSARY.md`.
- **Docs**: README's Test data section describes `unpublished` and the optional `hex`; the Local tools section no longer implies the Test data stops at module D.

## Testing Decisions

- Tests check behaviour at existing seams only, never internals: HTTP responses, the Test data as read from disk, a Run's stored files and report.
- **`/api/tests` through `createApp`** (prior art: `test/run.test.js`, `test/server-local-tools.test.js`): with local tools on, Unpublished Tests are served; off, they are absent and every other Test is served unchanged.
- **Test data check** (`test/data.test.js`): `unpublished` is `true` when present; module E is in the CSL ↔ Test data check; Subtests without a code are allowed and do not break code uniqueness; E5 appears as a known mismatch.
- **Run engine through `playRun` and the fake lite** (prior art: `test/run-subfolder.test.js`, `test/run-cpc-model.test.js`): a Run of module E stores `E1_CRTC0_A`… under their Shakerland names; E5 is skipped with its reason and the Run does not fail.
- Expected values come from the measured codes and cpcse's file names, written as literals, never recomputed from the Test data.

## Out of Scope

- Capturing the Subtests without a code in `/run` (E4 B and E7 C–E included). For E5: adding its slice to the module E CSLs (`screenshot_name` then `screenshot` just before each space) and making `/run` receive those captures (lite emits no `ssm` event for a CSL `screenshot`; options: a lite event, or the engine calling lite's `/api/screenshot`). Noted in `docs/improvements/csl.md`.
- An automatic rule that publishes a Test once real-CPC screenshots exist.
- Research on what module E's Tests check (summaries, Compendium references).
- Rewriting module D's CSLs with `wait_ssm`, and the CSL optimiser.
- Any change to image serving or to the Dataset scripts.

## Further Notes

- Module E screenshots from lite 1.19 are in `PictureBank/amspirit/1.19/moduleE/`, already under their Shakerland names; a Run of module E after this spec replaces that folder's use.
- The measuring scripts were throwaway (session scratchpad); the method is described in the vault journal of the framing step (2026-12-16).
