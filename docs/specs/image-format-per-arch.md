---
label: implemented
---

# Image format per Arch version (PNG for emulators, WebP for real CPC)

## Problem Statement

All SHAKER screenshots are stored and served as WebP. WebP is a good fit for photos of a real CPC screen, but emulator captures are pixel-exact images with few colours, and their WebP conversion ends up larger than the PNG the emulator produced. The renaming/conversion script always produces WebP, and Shakerland always asks for `.webp`, so there is no way to keep emulator captures in PNG.

## Solution

Each Arch version declares its Image format. Emulators use PNG, and the real CPC uses WebP. Shakerland requests each image in the Image format of its Arch version, and the completeness check expects that format. The renaming script produces PNG by default: a PNG source is only renamed, and any other image is converted to PNG. A `--webp` option keeps the current WebP conversion for real-CPC photos.

## User Stories

1. As a maintainer, I want to declare an Image format on each Arch version in the arch list, so that emulator datasets can be PNG while the real CPC dataset stays WebP.
2. As a maintainer, I want an Arch version without a declared Image format to default to PNG, so that adding a new emulator needs no extra field.
3. As a maintainer, I want the real CPC Arch version to declare WebP, so that its photo-based dataset keeps its current, efficient format.
4. As a maintainer, I want two versions of the same Arch to be able to declare different Image formats, so that the format is a property of the Arch version, not of the Arch.
5. As a visitor of the results page, I want each screenshot to load in its Arch version's Image format, so that emulator columns show PNG files and the real CPC column shows WebP files.
6. As a visitor, I want a screenshot that is absent in the expected Image format to be shown as "not found", so that the page never silently falls back to another format.
7. As a visitor, I want the link around each screenshot to open the file in the correct Image format, so that opening an image in a new tab works for PNG and WebP columns alike.
8. As a maintainer, I want the completeness check to expect files in the Arch version's Image format, so that a PNG dataset is reported complete when all its PNG files are there.
9. As a maintainer, I want a file in the wrong format (e.g. a leftover `.webp` in a PNG dataset) to be reported as an Extra file, so that I can spot unmigrated files.
10. As a maintainer, I want the expected counterpart of a wrong-format file to be reported as a Missing file, so that a half-migrated dataset is never reported complete.
11. As a maintainer checking a directory that matches no Arch version, I want the check to assume PNG, so that the default is the same everywhere.
12. As a maintainer running the renaming script without options, I want image outputs in PNG, so that emulator captures stay at their smallest size.
13. As a maintainer, I want a source that is already PNG (whatever the case of its extension) to be copied under its new name with a lowercase `.png` extension, without re-encoding, so that the capture stays byte-identical.
14. As a maintainer, I want non-PNG sources (BMP, JPG, GIF, TGA, TIFF) to be converted to PNG with their metadata stripped, so that outputs are small and uniform.
15. As a maintainer photographing a real CPC, I want a `--webp` option that converts every image source to WebP exactly as today, so that real-CPC photos keep their current conversion.
16. As a maintainer, I want `--webp` to also convert PNG sources to WebP, so that the option means "WebP output" regardless of input.
17. As a maintainer, I want image outputs to overwrite existing targets, as today, so that rerunning the script regenerates the images.
18. As a maintainer, I want SNA files to keep being copied without overwriting, as today, so that the option only affects images.
19. As a maintainer, I want the script's usage message and README to describe the default PNG output and the `--webp` option, so that I remember how to use it.
20. As a maintainer, I want the script to reject an unknown option with its usage message, so that a typo does not silently produce the wrong format.

## Implementation Decisions

- **Arch list schema**: each Arch version entry gains an optional `imageFormat` field, `"png"` or `"webp"`. It defaults to `"png"` when absent. Only the real CPC entry declares `"webp"`. This field is independent of `isEmulator`.
- **Results page**: the image path stays built without an extension. The extension is appended from the column's Arch version Image format (looked up in the loaded arch list by its `id_version` key, defaulting to PNG). Both the image source and its link use it. The "not found" fallback image is unchanged and there is no retry in the other format.
- **Completeness check script**: the expected file set is built with the target's Image format. Actual files are all `.png` and `.webp` files in the directory, so that a wrong-format file shows up as an Extra file. A `--dir` target that matches no Arch version uses PNG. The near-match suggestions for Extra files keep working on these names.
- **Renaming script**: takes an optional `--webp` flag before the two positional arguments (`[--webp] <source_dir> <csv_file>`); an unknown option prints usage and exits with an error.
  - Default (PNG): a source with a PNG extension (any case) is copied to `<new_base>.png`. Other image sources are converted to `<new_base>.png` by ImageMagick with metadata stripped.
  - `--webp`: every image source, PNG included, is converted to `<new_base>.webp` exactly as today.
  - Image outputs overwrite existing targets, and SNA files keep their no-overwrite copy.
  - ImageMagick is still required (non-PNG sources need it, and so does `--webp`).
- **Docs**: the renaming script's header comment and its README describe the new default and option. The main README's description of the completeness check is updated if it mentions WebP only.
- **Domain**: the `GLOSSARY.md` glossary gains the Image format term, and its Dataset entry states the Extra file / Missing file consequences of a wrong-format file.

## Testing Decisions

- No automated tests: the user tests by hand locally. The repo has no test runner, and none is added.
- Manual checks to run:
  - **Renaming script**: a source directory with a `.png`, a `.PNG`, a `.bmp` and a `.SNA`. Without options, the outputs are `.png` files: the PNG sources are byte-identical copies, and the BMP is a real PNG (check with `file`). With `--webp`, all images are real WebP files. An unknown option prints the usage message.
  - **Completeness check**: on a PNG dataset still holding `.webp` files, it reports the `.webp` files as Extra files and the `.png` files as Missing files. On a fully migrated dataset, it reports the dataset complete. On the real CPC dataset, nothing changes.
  - **Results page** on the local server: the real CPC column loads `.webp` files, the emulator columns load `.png` files, a missing image shows "not found", and clicking an image opens the right file.

## Out of Scope

- Migrating the existing emulator datasets from WebP to PNG on the server (done by the user).
- The screenshot import scripts (`import-from-screenshots`, JS and Python), which keep producing WebP. Making them follow the Image format is tracked in `docs/improvements/scripts.md`.
- Site images under `public/img` (logos, illustrations).
- The pixel-diff comparison tool, which already handles PNG and WebP.

## Further Notes

- Deploying the results page before the server datasets are migrated will show emulator columns as "not found". That is expected, given that there is no fallback.
