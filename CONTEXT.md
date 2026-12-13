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

**Subtest**:
One variant of a Test, run on one or more CRTC types; each Subtest × CRTC combination produces one screenshot.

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
