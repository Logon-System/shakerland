# Shakerland

CRTC test results viewer for Amstrad CPC emulators vs real hardware.

## Quick Start

### Local Development

```bash
npm install
npm run dev          # Watch mode with auto-reload
# or
npm start            # Single run
npm test             # Data checks (Node's built-in test runner)
```

Server runs on `http://localhost:3000`

### Docker

```bash
docker build -t shakerland .
docker run -p 3000:3000 \
  -e PICTURES_DIR=/images \
  -v /path/to/PictureBank:/images:ro \
  shakerland
```

## Project Structure

- **`public/`** — Frontend HTML, CSS, JS, including the Test index page (`summary.html`, served at `/summary`) and the Compendium PDF it links to
- **`data/`** — JSON data files (archs, tests, evals), and `compendium-sections.json`, the Compendium 1.11 section table (number, title, PDF page) behind Compendium references
- **`cache/`** — local caches of `/run` (untracked): Menu snapshots and Reference screenshots fetched from the public site (see Local tools)
- **`scripts/`** — Data import and validation tools; `extract-compendium-sections.js` rebuilds `data/compendium-sections.json` from the Compendium PDF (requires pdftotext)
- **`lib/`** — Server-side modules:
  - `pixel-diff.js` — the pixel-diff engine of `/run`
  - `test-slices.js` — the Test slice cutter: a module CSL split into its head and one Test slice per Test
  - `test-order.js` — the `after` check of the Test data, and the Tests a Test runs after
  - `run-engine.js` — the `/run` Run engine: plans a Run, plays it through a lite, publishes its progress
  - `run-routes.js` — the `/run` HTTP API over the Run engine
  - `open-lite.js` — the lite a Run drives: a launched binary or an attached lite, ready, with its lite identity
  - `lite-client.js` — the client of amspirit lite's web API
  - `ssm-event.js` — the shape of lite's `ssm` event, in one place
  - `menu-snapshots.js` — the Menu snapshot cache
  - `reference.js` — the Reference of a Run: lookup (PictureBank, then public site) and comparison
  - `run-report.js` — a Run's report, `run-report.json`
  - `run-paths.js` — the PictureBank's Runs, Run names and paths confined to it
  - `atomic-write.js`, `error-message.js` — a file written aside then renamed; the message of an error
- **`test/`** — Checks run by `npm test`: data checks (Test summaries, Compendium references, section table, module CSLs cut into one Test slice per Test, with known corpus mismatches listed in `test/data.test.js`) and server tests
- **`server.js`** — Express server with API routes
- **`PictureBank/`** — Screenshot images (external directory)

### Local tools

`/run` is served only when the server starts with `SHAKERLAND_LOCAL_TOOLS=1` (e.g. `SHAKERLAND_LOCAL_TOOLS=1 npm start`); the public site leaves it unset. With local tools on, the Test list, the Test view and the Test index also show the Unpublished Tests (module E); with them off, `/api/tests` leaves them out.

`/run` (page, `/api/run*`) runs SHAKER Tests on demand through an amspirit lite. It is served only with local tools on and at least one lite configured, any subset of: `SHAKERLAND_LITE_HEADLESS` and `SHAKERLAND_LITE_WINDOWED`, paths of a headless and a windowed lite binary, and `SHAKERLAND_LITE_URL`, the URL of a lite already running on this machine (e.g. `http://127.0.0.1:6128`), started in SSM mode. `/run` inserts the SHAKER disk `public/Shaker_CSL/shaker27.dsk`, or the one `SHAKER_DSK` names, a relative path being read from the repository root (e.g. a work-in-progress disk such as `public/Shaker_CSL/shaker27_wip.dsk`, which git and Docker builds ignore and which must not be published); with local tools on, the server does not start if that disk does not exist. A binary is launched for each Run (`--ssm --web-port <free port> -C <config> -l EN`, the English ROM the module CSLs assume, plus `-R <folder>` when `SHAKERLAND_LITE_ROMS` names lite's ROM folder, in a working folder created for the Run) and quit when the Run ends, even on failure; if it fails to start or dies, the Run ends `failed` with lite's last output. An attached lite is driven and left running; start it with the English ROM (`-l EN`). Pick the lite, Tests (one by one or a whole module) and CRTC types, name the Run `amspirit/<version>` (an existing Run gets the new screenshots, replacing those of the same name), or leave the name empty: the Run is then named `amspirit/<lite version>-<date>_<hour>h<minute>` (e.g. `amspirit/1.19.0-2026-12-15_22h50`), from the version lite gives (`--version` for a launched lite, `/api/ping` for an attached one) and the local time the Run starts; a lite that cannot give it, or gives a version that cannot name a Run (empty, with a space, a path separator or `..`), refuses the Run (`502`); while a Run runs, the request is refused (`409`) before lite is asked. Pick the Reference among the Arch versions of `archs.json`, and start it. For each module × CRTC type Shakerland uses the Menu snapshot, then plays each Test slice alone from it. A Menu snapshot is taken by the first Run that needs it, by playing the head of the module CSL with the CPC model selected before its `crtc_select` (lite refuses a CRTC type the model cannot carry; the CSLs only select the CRTC type): `cpc_model 4` (6128+) for CRTC 3, the Plus ASIC, `cpc_model 2` (6128) for the others. It is taken as a step of the Run's progress and kept in `cache/menu-snapshots/` (untracked; delete it to retake them), keyed by module, CRTC type, lite identity (the binary's hash and ROM language for a launched lite; `frontend`, `version` and `core` reported by an attached lite) the SHAKER disk's hash and the head played: a new lite build or disk, or a changed module CSL head, makes the next Run take it again; each screenshot lite reports is copied at once to `PICTURES_DIR/amspirit/<version>/<Test>_CRTC<X>[_<subfolder>]_<Subtest>.png`, overwriting a previous one, then compared to the Reference's screenshot of the same name (in the Reference's Image format), looked up in the local PictureBank first, then on the public Shakerland site at `<SHAKERLAND_PUBLIC_URL>/images/<arch>/<version>/<file>` (default `https://shaker.logonsystem.eu`; a fetched screenshot is kept in `cache/reference-cache/`, untracked; delete it to fetch again). An emulator Reference is compared with the pixel-diff engine (`lib/pixel-diff.js`) (same threshold; two sizes give `size-mismatch`); a real-CPC Reference (`isEmulator: false`) gets no pixel diff, status `by-eye`; no Reference screenshot gives `missing-reference`. The page shows each screenshot with its result as it arrives, beside the Reference screenshot used (`GET /api/run/reference-image?run=…&path=…`); the diff image of one opens from it (`GET /api/run/diff-image?run=…&path=…`, none for a real-CPC Reference). Past Runs that hold a report are listed on the page (`GET /api/run/reports`) and reopen with their entries, thumbnails, Reference and diff image (`GET /api/run/report?run=…`, only for a listed Run), whatever way they ended. A Test × CRTC type the Test does not declare is skipped, and so is one with no Test slice in the module CSL of that CRTC type (module D: its CSLs wait for no SHAKER code; the module E Tests whose Subtests have none, such as E5), or whose Tests it runs after have none: the progress names each skip and its reason. A Run with nothing left to play is refused (`400`). The progress shows which Test and CRTC type is playing, out of how many. A Run never edits the arch list. The Run's report, `run-report.json` in the Run's folder, is rewritten after each screenshot: Run name, lite (its identity, and the `frontend`, `version` and `core` it reports), Reference, start and end times, Run status, and one entry per expected screenshot (`pending` until compared, then its status, diff count and percent, and the Reference screenshot used). It is not an image, so the Dataset checks never count it as an Extra file. An expected screenshot that never came is `missing`. Each script has a time budget (15 s per `wait_ssm`, at least 60 s, and at least the Test's `budgetSeconds`); a Test slice gets the sum of its parts' budgets: past it, the script is stopped, the Test's screenshots not received are `missing`, and the Run goes on with the next Test. A Menu snapshot head past its budget ends the Run `failed`, and so does a lite that does not get ready, or apply a command, within its start timeout (30 s), or that closes its event stream. A screenshot whose SHAKER code belongs to another Test of the module than the one playing is stored under that Test's screenshot name and reported `unexpected-code`; one whose code the module's Tests do not know is stored as `AMSPIRIT_<crtc>_<code>.png` and reported `unknown-code` (the name is built from the code, never taken from lite). One Run runs at a time (`POST /api/run` answers `409` meanwhile); `DELETE /api/run` (the page's Cancel button) cancels it: the script is stopped, a launched lite quit, and the report ends `cancelled` with what was compared. Each progress event names its Run; a page that connects late first gets the events of the current (or last) Run.

## API Endpoints

- `GET /api/archs` — List architectures/emulators
- `GET /api/tests` — List tests (without Unpublished Tests when local tools are off)
- `GET /api/compendium-sections` — Compendium section table
- `GET /api/evals` — Evaluation results
- `GET /api/run/targets`, `POST /api/run`, `DELETE /api/run`, `GET /api/run/events` (SSE), `GET /api/run/reports`, `GET /api/run/report`, `GET /api/run/reference-image`, `GET /api/run/diff-image` — `/run`, local tool only (see Local tools)

## Data Format

### archs.json
```json
{
  "o": 0,
  "id": "cpc",
  "label": "Real Hardware",
  "version": "CPC",
  "desc": "Real Hardware",
  "isEmulator": false,
  "imageFormat": "webp"
}
```

`imageFormat` is the Arch version's Image format: `"png"` (the default when absent, used for emulator captures) or `"webp"` (photos of a real CPC screen). Screenshots are requested and checked in that format only.

### tests.json
```json
{
  "module": "A",
  "id": "A1",
  "name": "UPDATE VRAM VS CRTC/GA",
  "summary": "Checks when a byte written to video memory by the Z80 appears on screen, ...",
  "accc": ["8"],
  "subtests": [
    { "subTest": "A", "hex": "0001", "crtcs": [0, 1, 2, 3, 4] }
  ]
}
```

`subtests` lists the Test's screens: `subTest` names the Subtest (its screenshot is `<Test>_CRTC<X>_<Subtest>`, or `<Test>_CRTC<X>_<subfolder>_<Subtest>` when it has a `subfolder`: B1's variants of R9 and frame parity, whose Subtest letters repeat from one subfolder to the next), `hex` is the SHAKER code the module CSL waits for (`wait_ssm`), absent when the Subtest emits none (E5, E8…, and some Subtests of E4 and E7: `/run` never expects it), `crtcs` the CRTC types it runs on. `summary` is the Test summary (at most 250 characters). `accc` lists Compendium references: section numbers of the Compendium 1.11, each present in `compendium-sections.json`; it is absent when no section fits.

`unpublished` (optional, only `true`) marks an Unpublished Test: the public site does not list it (`/api/tests` leaves it out when local tools are off), its screenshots stay reachable by their URL. Remove it once the Test has screenshots of a real CPC.

`budgetSeconds` (optional) is the time budget of a Test whose screens take longer than the default one (`BO`, `BP`, `C9`): a Run stops the Test only past it.

`after` (optional) lists the Tests of the same module that must run before this Test, when its screens depend on the SHAKER menu state they leave (e.g. module B's `Y`/`X` toggles): `"after": ["B1"]`. A Run on `/run` plays their Test slices first, from the same Menu snapshot, and stores their screenshots too. `npm test` fails when an entry names an unknown Test or a Test of another module, or when the entries form a cycle.

### compendium-sections.json
```json
{ "section": "14.5.4.1", "title": "R3.JIT ON CRTC 0", "page": 140 }
```

One entry per section of the English Compendium 1.11, `page` being the page index in the PDF file (used as `#page=` in links). Built by `scripts/extract-compendium-sections.js`.

### evals.json
```json
{
  "id": "A1",
  "idTest": "A1",
  "subTest": "A",
  "index": 0,
  "crtcs": [0, 1, 2, 3, 4]
}
```

## Scripts

### import-from-screenshots.js
Maps screenshot images to test results and generates WebP conversion commands.

```bash
node scripts/import-from-screenshots.js \
  --picturedir /path/to/PictureBank \
  --screenshotsdir /path/to/SCREENSHOTS
```

Outputs:
- `screenshots-report.txt` — Import findings per architecture
- `import-screenshots.sh` — Ready-to-run cwebp commands

### find-image-mismatches.js
Compares expected image filenames (in each Arch version's Image format) against actual `.png`/`.webp` files, suggests renames using Levenshtein distance. A file in the wrong format is reported as an Extra file (listed as "unrecognized"), and its expected counterpart as a Missing file.

```bash
node scripts/find-image-mismatches.js --picturedir /path/to/PictureBank
```

### extract-compendium-sections.js
Rebuilds `data/compendium-sections.json` from the English Compendium PDF (needs `pdftotext`): levels 1–3 from the table of contents, deeper sections (fourth level and below) from the document body. Run `npm test` afterwards to find references that no longer exist.

```bash
node scripts/extract-compendium-sections.js [--pdf public/ACCC1.11-EN.pdf]
```

### import-from-screenshots.py
Python alternative for screenshot import (same functionality as `.js` version).

## Environment Variables

- `PORT` — Server port (default: 3000)
- `PICTURES_DIR` — Path to image directory (default: `../PictureBank`)
- `SHAKERLAND_LOCAL_TOOLS`, `SHAKERLAND_LITE_*`, `SHAKERLAND_PUBLIC_URL`, `SHAKER_DSK` — `/run` (see above)

## Requirements

- Node.js 22+
- npm or Docker
