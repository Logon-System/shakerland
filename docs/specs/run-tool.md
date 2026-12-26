---
label: implemented
---

# /run: SHAKER Tests on demand, compared to a Reference

## Problem Statement

To check a change in the emulation core, the maintainer has to run whole SHAKER modules: `capture-run.sh` boots amspirit lite headless, plays one module's CSL for one CRTC type, and drops every capture into a folder under lite's own names (`AMSPIRIT_<crtc>_<hex>.png`). A module takes minutes, even when the change concerns a single Test. The captures then have to be renamed by hand (`rename_shaker.sh`) before Shakerland can show them, and comparing them goes through `/compare`, which computes the whole comparison in one blocking request, with no progress, after the fact. Nothing ties a capture to its Test while it is produced, and nothing says whether a Test run on its own gives the same screens as the same Test inside the full module.

## Solution

A local page, `/run`, served only by a Shakerland started with local tools and an amspirit lite configured. The maintainer picks Tests and CRTC types, names the Run (an Arch version of `amspirit`), picks a Reference, and starts it. Shakerland launches lite (headless or windowed) or attaches to a lite already running, then runs each Test alone: it restores the module's Menu snapshot for that CRTC type and plays only the Test slice. Each screenshot lite reports is stored at once under its Shakerland name in `PictureBank/amspirit/<version>/`, compared to the same screenshot of the Reference, and shown on the page as it arrives. The Run's report is written in the Run's own folder and grows with each screenshot. `/compare` is merged into `/run`; once `/run` has been checked against real lite, `/compare`, `capture-run.sh`, `annotate-csl.js` and the derived capture CSL are removed.

## User Stories

1. As a maintainer, I want a `/run` page in my local Shakerland, so that I can run SHAKER Tests without writing shell commands.
2. As a maintainer, I want `/run` and its API to exist only when local tools are on and a lite is configured, so that the public site never exposes them.
3. As a maintainer, I want to configure the path of a headless lite binary, so that Shakerland can launch it for a Run.
4. As a maintainer, I want to configure the path of a windowed lite binary, so that I can watch the Tests run on screen.
5. As a maintainer, I want to configure the URL of a lite I launched myself, so that Shakerland drives it instead of launching one.
6. As a maintainer, I want to pick which configured lite a Run uses, so that I can switch between headless, windowed and attached without restarting Shakerland.
7. As a maintainer, I want to see every Test of the Test index grouped by module, with its name, so that I can pick the Tests to run.
8. As a maintainer, I want to select a whole module at once, so that I can rerun a module without ticking each Test.
9. As a maintainer, I want to select the CRTC types to run, so that I only spend time on the ones my change touches.
10. As a maintainer, I want a Test/CRTC combination that the Test does not declare to be skipped, so that I never wait for screens that SHAKER does not produce.
11. As a maintainer, I want to name the Run as an `amspirit` Arch version, so that its screenshots form a Dataset like any other.
12. As a maintainer, I want a Run started without a name to be named after lite's version and the time it starts (`amspirit/<version>-<date>_<hour>h<minute>`), so that I only type a name to add to an existing Run.
13. As a maintainer, I want to reuse an existing Run name, so that rerunning a Test replaces its screenshots in the same Dataset.
14. As a maintainer, I want Run names to be checked (no path separators beyond `amspirit/<version>`, no `..`), so that a Run cannot write outside the PictureBank.
15. As a maintainer, I want to pick the Reference among the Arch versions of the arch list, so that I compare my build to a known one.
16. As a maintainer, I want the Reference screenshots to be read from my local PictureBank when present, so that comparisons work offline.
17. As a maintainer, I want a Reference screenshot missing locally to be fetched from the public Shakerland site, at the same `/images/<arch>/<version>/<file>` URL, so that I do not need a full local PictureBank.
18. As a maintainer, I want a Reference that is a real CPC (WebP photos) to be shown side by side with my screenshot, without a pixel diff, so that I compare by eye where pixels cannot match.
19. As a maintainer, I want an emulator Reference to be compared pixel by pixel, so that any change in a screen is reported.
20. As a maintainer, I want each Test to run alone from its module's Menu snapshot, so that a single Test takes seconds, not a whole module.
21. As a maintainer, I want the Menu snapshot of a module × CRTC type to be taken once and kept, so that later Runs skip the boot and the disk load.
22. As a maintainer, I want a Menu snapshot to be retaken when the lite build or the SHAKER disk changes, so that a stale snapshot never feeds a Run.
23. As a maintainer, I want the first Run on a new build to take the missing Menu snapshots itself, so that I never prepare them by hand.
24. As a maintainer, I want each screenshot to be stored under its Shakerland name (`<Test>_CRTC<X>_<Subtest>.png`) as soon as lite reports it, so that no renaming step is left.
25. As a maintainer, I want a screenshot whose SHAKER code is not in the Test data to be kept under lite's name and reported, so that it shows up as an Extra file instead of being lost.
26. As a maintainer, I want the page to show each screenshot as it arrives, with its comparison result, so that I see a regression before the Run ends.
27. As a maintainer, I want to see which Test and CRTC type is running, and how many remain, so that I know how long to wait.
28. As a maintainer, I want an expected screenshot that never came to be reported as missing for its Test, so that a Test that stalls or skips a screen is visible.
29. As a maintainer, I want a Test that exceeds its time budget to be stopped and reported, and the Run to go on with the next Test, so that one hang does not lose the whole Run.
30. As a maintainer, I want to cancel a running Run, so that I can stop after spotting the problem.
31. As a maintainer, I want a second Run to be refused while one is running, so that two Runs never drive the same lite.
32. As a maintainer, I want a lite launched by Shakerland to be quit at the end of the Run (or on cancel or failure), so that no emulator process is left behind.
33. As a maintainer, I want an attached lite to be left running after the Run, so that Shakerland never kills my own session.
34. As a maintainer, I want lite failing to start, dying, or not answering to end the Run with a clear message and lite's last output, so that I can tell an emulator crash from a Test failure.
35. As a maintainer, I want the Run's report (one entry per screenshot: status, diff count, Reference used) written in the Run's folder and updated after each screenshot, so that a cancelled or crashed Run keeps what was compared.
36. As a maintainer, I want to reopen a past Run on `/run` and see its report and screenshots side by side with the Reference, so that `/compare` is no longer needed.
37. As a maintainer, I want to open the diff image of one screenshot against its Reference, so that I see which pixels changed.
38. As a maintainer, I want a size mismatch to be reported as such, without a pixel diff, so that two Arch versions with different screen sizes are not reported as fully different.
39. As a maintainer, I want to check that a Test run alone gives the same screenshots as the same Test inside its full module, so that I can trust the Test slices.
40. As a maintainer, I want a Test whose SHAKER menu state depends on earlier Tests of its module to run after those Tests, so that its screens are the ones it gives in the chain.
41. As a maintainer, I want the Test slices to be derived from the module CSL files, not kept as separate copies, so that a CSL update reaches `/run` without extra work.
42. As a maintainer, I want `npm test` to fail when a module CSL no longer splits into exactly one Test slice per Test, waiting for exactly that Test's SHAKER codes, so that a CSL edit cannot silently break `/run`.
43. As a maintainer, I want the screenshots of a Run to show on the results page once I declare the Run's Arch version in the arch list, so that publishing a Run stays a deliberate step.
44. As a maintainer, I want `/compare`, `capture-run.sh`, `annotate-csl.js` and the derived capture CSL removed once `/run` has been checked against real lite, so that only one tool runs SHAKER Tests.

## Implementation Decisions

### Availability and configuration

- `/run`, its static files and its API are served only when local tools are on (`SHAKERLAND_LOCAL_TOOLS=1`) **and** at least one lite is configured. Otherwise they answer 404, like `/compare` today.
- lite targets come from the environment: a headless binary path, a windowed binary path, an attached lite's URL; any subset. The page lists only the configured ones. `createApp` receives them as options (the environment is read only in the entry point), as it already does for `localTools` and `runsDir`.
- The attached lite URL must point to the local machine: Shakerland reads the screenshot files lite writes.

### Driving lite

- Shakerland talks to lite only through its web API: `GET /api/ping` (readiness: wait for `emu.frames > 0`; version and core build), `POST /api/script` (CSL), `GET /api/script` (running / error), `POST /api/media` (DSK and SNA), `GET /api/snapshot`, `POST /api/run` (pause), `GET /api/events` (SSE), `POST /api/quit`.
- A launched lite runs in SSM mode, on a free port, in a working folder created for the Run, and is quit at the end of the Run, on cancel and on failure. An attached lite is never quit.
- **Dependency on lite (ticket in amspirit-lite):** lite emits an SSE event `ssm` for each SSM screenshot it saves, carrying the SHAKER code, the CRTC type and the saved file. lite keeps its own file names (`AMSPIRIT_<crtc>_<hex>`); renaming is Shakerland's job. For an attached lite, SSM mode must be switchable through the API (open point in lite's `docs/improvements/web.md`). The exact payload is fixed by the lite ticket; this spec only needs those three facts.

### Menu snapshot

- One Menu snapshot per module × CRTC type, taken by playing the head of that module's CSL (CRTC selection, reset, disk insertion, key delay, `RUN"SHAKE27<module>"`, wait for the menu), then pausing and reading `GET /api/snapshot`.
- Snapshots live in a local, unversioned cache beside the compare cache, keyed by module, CRTC type, lite identity and SHAKER disk hash. The lite identity is the hash of the binary and the ROM language it runs with (`-l EN`) for a launched lite, and the `frontend` + `version` + `core` reported by `/api/ping` for an attached one.
- Missing snapshots are taken at the start of the Run that needs them, and shown as a step in its progress.

### Test slices

- A **Test slice cutter**, a pure module, splits one module CSL (one CRTC type) into: the **head** (everything up to the menu), and one Test slice per Test.
- Boundaries come from the SHAKER codes, not from comments: the `; test N` markers exist only in module A. Every `wait_ssm` code belongs to exactly one Test (through the `hex` of its Subtests in the Test data). A Test slice runs from the first line after the previous slice to its own last `wait_ssm`, plus the `key_output` lines right after it that return to the menu (up to the next comment line or other command). Option keys typed at the menu between two Tests (e.g. module B's `Y`/`X` parity and R9 base toggles) therefore belong to the slice that follows them.
- The trailing `csl_load` (chain to the next CRTC type) belongs to no slice.
- A slice is played as a standalone CSL: the head's `csl_version` and `key_delay` lines, then the slice's lines.
- **Menu-state dependency:** a Test may declare, in the Test data, the Tests of its module that must run before it (`after: ["B1"]`). A Run then plays those slices first, from the same Menu snapshot, and keeps their screenshots too. The list starts empty and is filled from the chain-equivalence check (story 39).
- The cutter replaces `annotate-csl.js`. No derived CSL is written to disk.

### Run

- A **Run engine** owns one Run at a time: inputs are the Tests, the CRTC types, the lite target, the Run name and the Reference. For each module × CRTC type it ensures the Menu snapshot, then for each selected Test (dependencies first) inserts the DSK, restores the snapshot (`crtc=sna`), posts the Test slice, and waits for `ssm` events until the slice ends (`running: false`) or its time budget runs out.
- The time budget of a slice is proportional to its number of `wait_ssm`, with a fixed floor; a Test may set a longer one (`budgetSeconds` in the Test data). A timeout stops the script and records the Test's missing screenshots; the Run goes on.
- On each `ssm` event, the engine maps the code to Test, Subtest and CRTC through the Test data, copies lite's file to `PictureBank/amspirit/<version>/<Test>_CRTC<X>_<Subtest>.png` (overwriting), compares it to the Reference, appends the result to the report and publishes a progress event. An unknown code is copied under lite's name and reported.
- The Run folder is flat, like every PictureBank Dataset (no `A_CRTC0/` subfolders).
- Run names are `amspirit/<version>`; `<version>` is a single path segment, checked like the existing run checks (no separator, no `..`, stays inside the PictureBank once resolved).
- A Run never edits the arch list. Declaring the Run as a published Arch version stays manual.

### Reference and comparison

- The Reference is an Arch version of the arch list. A screenshot is looked up locally first (PictureBank, in the Reference's Image format), then on the public site at `/images/<arch>/<version>/<file>`. A missing Reference screenshot is a status of its own, not an error.
- Emulator Reference: pixel comparison with the existing engine (same threshold, same `size-mismatch` rule). Real-CPC Reference (`isEmulator: false`): no diff, status `by-eye`, shown side by side.
- Comparisons run one screenshot at a time as screenshots arrive, never as one large request; the synchronous `/api/compare` disappears with `/compare`.

### Report

- The report is a JSON file in the Run's folder, rewritten after each screenshot: Run name, lite identity, Reference, start and end times, Run status (`running`, `done`, `cancelled`, `failed` with message), and one entry per expected screenshot (Test, Subtest, CRTC type, status among `match`, `diff`, `size-mismatch`, `by-eye`, `missing`, `missing-reference`, `unknown-code` (code unknown to the module, stored as `AMSPIRIT_<crtc>_<code>.png`), `unexpected-code` (code of another Test of the module, stored under that Test's name), `error`, diff count and percent when compared).
- The report file is not an image, so it never counts as an Extra file in the Dataset checks.

### HTTP interface (local only)

- `GET /run`: the page.
- `GET /api/run/targets`: configured lite targets.
- `POST /api/run`: start a Run (Tests, CRTC types, target, name, Reference); `409` if a Run is running, `400` on an invalid name, Test, CRTC type or Reference.
- `DELETE /api/run`: cancel the running Run.
- `GET /api/run/events`: SSE progress (step, Test started, screenshot compared, Test ended, Run ended).
- `GET /api/run/reports`: past Runs with a report; `GET /api/run/report?run=…`: one report.
- `GET /api/run/diff-image?run=…&path=…`: the diff image against the Run's Reference, with the same confinement rules as today's diff image.
- Run screenshots are served under `/images/` like any Dataset (Runs are written to the PictureBank); the Reference screenshot used, local or fetched, through `GET /api/run/reference-image?run=…&path=…`.

### Removal (last step)

- Remove `/compare` (page, scripts, routes), the compare cache, `capture-run.sh`, `annotate-csl.js`, the derived capture CSL folder and their `.gitignore` entries, and update the README.

## Testing Decisions

- A good test drives Shakerland from the outside and checks what the maintainer sees: HTTP answers, SSE events, files in the PictureBank, the report. It never inspects the engine's internals or the order of lite calls beyond what the outcome needs.
- **Seam 1 — the Express app with a fake lite.** `createApp` in local mode, listening on a free port, as in the existing local-tools test. The fake lite is a small HTTP server implementing the endpoints above: it records posted media, parses posted CSL for `wait_ssm` codes, writes a tiny PNG per code into its folder and emits the `ssm` event for each, then reports `running: false`. The same fake is also packaged as an executable script, so the "launched binary" path (start, readiness, quit) is covered without real lite. Behaviours covered: availability (404 without local tools or without a lite), Run name and input validation, Menu snapshot taken once then reused, cache invalidated when the lite identity changes, screenshots stored under Shakerland names, unknown codes kept and reported, missing screenshots after a timeout, cancel, `409` on a second Run, lite dying mid-Run, attached lite left running, report written and growing, Reference read locally then from a fake public site, `by-eye` for a real-CPC Reference, `size-mismatch`, diff image confinement, `after` dependencies played first.
- **Seam 2 — data check on the real CSL corpus**, in the existing `npm test` data tests: for every module CSL of modules A–C and every CRTC type (module D yields no slice), the cutter finds one Test slice per Test declared for that CRTC type, each slice waits for exactly the `hex` codes of that Test's Subtests on that CRTC type, no code is left over, and every `after` entry names a Test of the same module.
- Prior art: the local-tools server test (app on a free port, temporary PictureBank), the data tests (checks over `tests.json` and the Compendium table), and the shared run-picking module tested from Node.
- Real lite is checked by hand only: one Test run alone gives the same screenshots as the full module chain (story 39), headless and windowed launch, attach to a running lite.

## Out of Scope

- Module D: its CSL scripts wait for screens by time, never with `wait_ssm`, so no Test slice can be cut. `/run` skips its Tests with their reason (a Run left with nothing to play is refused); rewriting D is a later cycle (`docs/improvements/csl.md`).
- Module E: the Test data stops at module D. Adding it (one CSL per Test recorded from the Menu snapshot) is a later cycle.
- Making Test slices the source files of the CSL (each module CSL becoming their concatenation).
- Comparing captures with a vertical offset, or with a CPC-palette colour tolerance (`docs/improvements/compare.md`).
- Emulators other than amspirit lite.
- Publishing a Run: adding it to the arch list, converting or optimising its images, uploading it to the server.
- Running Tests on the public site.
- The lite-side work (`ssm` SSE event, SSM mode through the API): a ticket in amspirit-lite.

## Further Notes

- Decisions inherited from the framing of 2026-12-14 (vault journal « cadrage tests shaker à la demande »): local-only page driving lite through its API, Menu snapshot per module × CRTC type cached by binary and disk hash, `ssm` SSE event in lite with renaming in Shakerland, Run as an Arch version in `PictureBank/amspirit/<version>/`, Reference local then public, per-image comparison with the report in the Run's folder, `/compare` merged into `/run`.
- Decided while writing this spec, to confirm in review: slice boundaries from SHAKER codes rather than `; test N` comments (only module A has them); option keys belong to the following slice; the `after` field for menu-state dependencies; the lite identity of an attached lite taken from `/api/ping`.
- Module B toggles the parity and R9 base from its menu (`Y`, `X`) inside B1 and before B9: B9 alone, from the Menu snapshot, may not start in the state the chain leaves. This is the first case for `after` and for the chain-equivalence check.
- `GLOSSARY.md` already defines Test slice, Menu snapshot, Run and Reference; the report and the lite targets need no new term unless review finds an ambiguity.
- Once `/compare` is gone, the points of `docs/improvements/compare.md` about the synchronous computation and the cache file names become void and must be removed; the offset and colour-tolerance points stay.
