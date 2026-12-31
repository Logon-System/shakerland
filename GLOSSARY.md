# Shakerland

Frontend + scripts for managing and comparing CPC test-program screenshots ("Amspirit"/CRTC test suite) across emulator/hardware architectures.

## Language

**Arch**:
A system that produces SHAKER screenshots: real hardware, or one emulator. Identified by its id (e.g. `amspirit`). An Arch can have several Arch versions.
_Avoid_: emulator (too narrow: real hardware is an Arch too)

**Arch version**:
One version of an Arch whose results are published (e.g. `amspirit` 0.953 and `amspirit` lite-1.15). Each Arch version has its own Dataset. Several versions of the same Arch can coexist to compare their results.

**Image format**:
The file format of an Arch version's screenshots: PNG for captures produced by an emulator, WebP for photos of a real CPC screen. Each Arch version has exactly one.

**Test**:
One SHAKER menu entry, identified by its module letter and menu key (e.g. `A1`, `BCOPY`). A Test groups one or more Subtests about the same hardware behaviour.

**Unpublished Test**:
A Test kept out of the public site and shown only in the local copy, until its screenshots of a real CPC exist. Its screenshots stay reachable by their direct URL.
_Avoid_: hidden test, private test

**Subtest**:
One variant of a Test, run on one or more CRTC types; each Subtest × CRTC combination produces one screenshot.

**Subfolder**:
A group of a Test's Subtests run under the same settings (B1: R9 value and frame parity, e.g. `R9E57-P-EVEN`). Subtest letters repeat from one Subfolder to the next, so a Subtest with a Subfolder is named by both: its screenshot is `<Test>_CRTC<X>_<Subfolder>_<Subtest>`.

**Subtest group**:
The Subtests of a Test, within one Subfolder if any, whose names differ only by their final number (`A1`, `A2`… `A11` form group `A`). A Subtest without a final number is a group of its own. Named by its Subfolder, if any, and its Subtests' name without that number (`R9E57-P-EVEN/A`).
_Avoid_: subtest (one member of the group), section

**Test summary**:
A short plain-language explanation of what a Test checks: the general idea, not the exact rules.
_Avoid_: description

**Compendium reference**:
The section of the Amstrad CPC CRTC Compendium (version 1.11, the one Shakerland serves) that documents the behaviour a Test checks. Section numbers follow version 1.11, which differ from 1.10 in places.

**Test index**:
The page listing every Test by module, with its Test summary and Compendium reference. Served at `/summary`.

**Dataset** (per arch/version):
The set of image files expected in `PictureBank/{archId}/{version}/`, one per subtest × CRTC combination declared in `data/tests.json`, all in the Arch version's Image format. A file in another format counts as an Extra file, and its expected counterpart as a Missing file.

**Missing file**:
An expected file (per `data/tests.json`) that is absent from a dataset's directory. Determines whether a dataset is complete.
_Avoid_: mismatch, error (too broad — see Extra file)

**Extra file**:
A file present in a dataset's directory that does not match any expected name from `data/tests.json`. Does not affect completeness; may indicate a mis-renamed capture.
_Avoid_: mismatch, orphan

**Complete dataset**:
A dataset with zero missing files. Extra files do not affect this status.

**Test slice**:
The part of a module's CSL, for one CRTC type, that starts one Test from the SHAKER menu and waits for each of its Subtests. A Test is the smallest unit that can be run on its own: SHAKER chains its Subtests.
_Avoid_: test script, sequence (too vague)

**Menu snapshot**:
The machine state with a SHAKER module's menu on screen, for one CRTC type, after boot and CRTC detection. Every Test slice starts from it, so a Test runs without reloading the disk. Only valid for the emulator build, ROM language and SHAKER disk it was taken with.

**Run**:
One execution of selected Tests, on selected CRTC types, by an emulator build. Its screenshots form the Dataset of an Arch version, usually incomplete: one named by hand (to add to an existing Run), or by default after the build's version and the time the Run starts. A Run can then serve as a Reference.
_Avoid_: capture, session

**Reference**:
The Arch version a Run is compared to, screenshot by screenshot: pixel by pixel for an emulator, by eye for photos of a real CPC.
_Avoid_: golden, baseline
