# SHAKER CSL scripts

The module CSL scripts (`public/Shaker_CSL/`) against the Test data (`data/tests.json`), as the Test slice cutter (`lib/test-slices.js`) reads them. Each difference in SHAKER codes is listed in `CSL_MISMATCHES` (`test/data.test.js`), which does not see a Subtest without a code in a Test that has a slice (`E4` B); fixing one makes the check fail until its entry is removed.

## Questions to settle

- Module D: no CSL contains `wait_ssm`; every screen is waited for by a fixed `wait`, slower than needed and sometimes with a random margin. Played as is in lite headless (`--ssm --debug-script`), each CSL emits exactly the codes the Test data declares for its CRTC type, no more, none twice; the comments are off from `DT` on (one key can bring two screens, e.g. 02F1 and 02F2). Some codes arrive during a `key_output`, not during a `wait`: a `wait_ssm` placed after that key would miss them (likely why the waits were kept). Rewrite D with `wait_ssm`, placed from the order of the codes lite emits, not from the comments; or a CSL optimiser that records the codes and their timing, then shortens each wait.
- `E5` (SPLIT RAST COLOR POS): no module E CSL runs it, and it emits no SHAKER code: 4 screens on CRTC 0–2, 6 on CRTC 3–4, each showing its expected result, then back to the menu. Capture: `screenshot_name` then `screenshot` just before each space. `/run` cannot receive those captures: lite emits no `ssm` event for a CSL `screenshot`. A lite event for it, or the engine calling lite's `/api/screenshot`?
- `E8`, `E9`, `E0`, `EU`, `EV`, `EJ` and the second screen of `E4` (Subtest B): same case as `E5`, one screen each, no SHAKER code, run by no module E CSL. `tools/capture.sh` of the SHAKER disassembly folder captures them.
- `B1`, every CRTC type: the CSL waits only for the second screen of each pair (codes …2 and K2); 44 codes are never waited for on CRTC 0 and 2, 22 on CRTC 1, 3, 4. lite still saves those screens.
- `A2` on CRTC 3 and 4: the CSL waits for 0007 and 0008 (declared for CRTC 0 only) instead of 03A7. cpcse/0.17.0 has `A2_CRTC3_B1`, the CPC photos `A2_CRTC3_B`.
- Codes waited for on CRTC types the Test data does not declare: `A3` on CRTC 2 (000E, 0018, 001A, 0031–0036), `AR` on CRTC 3, 4 (00B4), `BCOPY` on CRTC 0 (01D7), `C7` on CRTC 0, 1, 3, 4 (02BF), `CE` on CRTC 0, 1, 2 (02CA), `CO` on CRTC 0, 1, 3, 4 (02D9, declared on no CRTC type). cpcse has screenshots for several: are the `crtcs` lists incomplete?
- `AP` on CRTC 1: the CSL waits for 039C–039F and 03A4 ("spec crt 1"), absent from the Test data.

## Bugs

- `CR` in `data/tests.json` lists hex 03AD twice, once with an empty `crtcs` list (see also `compendium-references.md`).
