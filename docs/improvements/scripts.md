# Scripts

## Improvements

- `scripts/import-from-screenshots.js` and `scripts/import-from-screenshots.py` always produce `.webp` (via `cwebp`). Make them follow the target Arch version's Image format (PNG for emulators), like `rename_shaker.sh`. First check what these scripts are still used for.

## Notes

- `scripts/rename_pictures_shaker_code/rename_shaker.sh` copies SNA files with `cp -n`, which recent coreutils flags with "behavior of -n is non-portable" on every SNA. `--update=none` would silence it but is missing from older coreutils.
