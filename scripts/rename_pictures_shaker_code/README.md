# rename_shaker.sh

Bulk-renames `<PREFIX>_X_YYYY.<ext>` files (any emulator prefix: `AMSPIRIT_`, `CPCSE_`, ...) into `<Test>_CRTC<X>_<Subset>.{SNA,png,webp}`,
based on a CSV lookup table (`RefHexa;Test;Subset`).

- Renamed copies are written to `<source_dir>/shakerland` — the source directory is never modified.
- `.SNA` files are copied as-is, never overwriting an existing target.
- Images (`.png`, `.bmp`, `.jpg`, `.gif`, `.tga`, `.tif`) are output in PNG by default (emulator captures): a `.png` source (any case) is copied without re-encoding, other formats are converted to `.png` with metadata stripped.
- With `--webp`, every image, PNG included, is converted to `.webp` (photos of a real CPC screen).
- PNG outputs are not optimized. When the run produced PNG files, the script ends by printing an `optipng -o2` command for the output directory: it makes them about 20 % smaller with identical pixels, and is run separately.
- Conversions use ImageMagick's `magick`, or `convert` as a fallback. Image outputs overwrite existing targets.
- `X` is the second-to-last `_` segment, `YYYY` (4 hex digits) the last one; the prefix is ignored.
- The hex code (`YYYY`) is matched against the CSV's `RefHexa` column, case-insensitively.
- Files with an unexpected name, an unknown hex code, or an empty `Test` column are skipped and reported.

## Usage

```bash
./rename_shaker.sh [--webp] <source_directory> <csv_file>
```

Use the Image format declared for the target Arch version in `data/archs.json` (`imageFormat`, PNG by default).

Example:

```bash
./rename_shaker.sh ../../../Shaker_CSL/MODULE_A/ ./shakerland_code_to_test_id.csv
./rename_shaker.sh --webp ~/photos_cpc/MODULE_A/ ./shakerland_code_to_test_id.csv
```

## Requirements

- `bash`
- ImageMagick (`magick` or `convert`)
- Optional: `optipng`, to optimize the PNG outputs afterwards
