# SHAKER CSL scripts

The module CSL scripts (`public/Shaker_CSL/`) against the Test data (`data/tests.json`), as the Test slice cutter (`lib/test-slices.js`) reads them. Each difference in SHAKER codes is listed in `CSL_MISMATCHES` (`test/data.test.js`), which does not see a Subtest without a code in a Test that has a slice (`E4` B, `E7` C–E); fixing one makes the check fail until its entry is removed.

## Questions to settle

- Module D: no CSL contains `wait_ssm`; every screen is waited for by a fixed `wait`, slower than needed and sometimes with a random margin. Played as is in lite headless (`--ssm --debug-script`), each CSL emits exactly the codes the Test data declares for its CRTC type, no more, none twice; the comments are off from `DT` on (one key can bring two screens, e.g. 02F1 and 02F2). Some codes arrive during a `key_output`, not during a `wait`: a `wait_ssm` placed after that key would miss them (likely why the waits were kept). Rewrite D with `wait_ssm`, placed from the order of the codes lite emits, not from the comments; or a CSL optimiser that records the codes and their timing, then shortens each wait.
- Module E screens without a SHAKER code, needed for regression checks of lite. Without a code, `/run` cannot tell which Test and Subtest a screenshot belongs to: it neither expects nor stores it. Preferred fix: SHAKER emits a code for each of these screens (to ask its author), then the code goes in the Test data (`hex`) and a `wait_ssm` in the CSLs. No module E CSL plays them, except `E7` C–E; 43 screenshots are captured by no CSL (`tools/capture.sh` of the SHAKER disassembly folder takes them by hand):

  | Subtests | CRTC types | On the published `shaker27.dsk` |
  |---|---|---|
  | `E4` B | 3, 4 | no |
  | `E5` A–D | 0–4 | yes |
  | `E5` E–F | 3, 4 | yes |
  | `E8` A | 0–4 | no |
  | `E9` A, `E0` A, `EJ` A | 0, 2 | no |
  | `EU` A | 1, 3, 4 | no |
  | `EV` A | 0, 3, 4 | no |

  The "no" rows, and `E7` C–E, are only on the work-in-progress disk `shaker27_wip.dsk`; replace `shaker27.dsk` when its author publishes the new one. The up arrow key opens one more screen on that disk, absent from the menu and from the Test data.
- `E7` C–E (LAST LINE STATE FOR VMA' LOAD, PG 1–3, CRTC 2 only): `SHAKER-E-2.CSL` captures them by fixed `wait`, `screenshot_name` and `screenshot`, after the end of the Test slice, so `/run` does not play them. With the published disk, E7 ends after B and the three captures show the menu. Replace these lines with `wait_ssm` once the screens have a code.
- If no code comes: `/run` could store such a screen under the name the CSL gives it (`screenshot_name 'E7_CRTC2_C'`). The Test slice would run to its last `screenshot`, and the engine would take the image with `GET /api/screenshot` at that point (same pixels as the CSL's own capture). No change in lite. A capture identical to the menu should be refused.
- `B1`, every CRTC type: the CSL waits only for the second screen of each pair (codes …2 and K2); 44 codes are never waited for on CRTC 0 and 2, 22 on CRTC 1, 3, 4. lite still saves those screens.
- `A2` on CRTC 3 and 4: the CSL waits for 0007 and 0008 (declared for CRTC 0 only) instead of 03A7. cpcse/0.17.0 has `A2_CRTC3_B1`, the CPC photos `A2_CRTC3_B`.
- Codes waited for on CRTC types the Test data does not declare: `A3` on CRTC 2 (000E, 0018, 001A, 0031–0036), `AR` on CRTC 3, 4 (00B4), `BCOPY` on CRTC 0 (01D7), `C7` on CRTC 0, 1, 3, 4 (02BF), `CE` on CRTC 0, 1, 2 (02CA), `CO` on CRTC 0, 1, 3, 4 (02D9, declared on no CRTC type). cpcse has screenshots for several: are the `crtcs` lists incomplete?
- `AP` on CRTC 1: the CSL waits for 039C–039F and 03A4 ("spec crt 1"), absent from the Test data.

## Bugs

- `CR` in `data/tests.json` lists hex 03AD twice, once with an empty `crtcs` list (see also `compendium-references.md`).
