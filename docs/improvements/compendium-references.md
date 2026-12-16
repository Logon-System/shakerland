# Compendium references

Test summaries and Compendium references (`summary`, `accc`) in `data/tests.json`, shown on `/summary` and in the Test detail view.

## Questions to settle

### Module A

- `A2` (SKEWDISP ON R0 RUPTURE): reference `19.2` (Skew-DISPTMG functions). Would `19.2.5` (disintegration of the border on CRTC 0) fit the R0 rupture case better?
- `A3` (CRTC RVMB): reference `17.4.3` (CRTC 2 Meow bug, R1=0 on the last line) is guessed from the acronym; "RVMB" appears nowhere in the Compendium, and SHAKER 2.6 says "CRTC 2 RVMB" while 2.7 runs it on every CRTC. What does RVMB stand for, and is `17.4.3` (or `13.4.1` R.V.L.L. on CRTC 2) the right section? The summary depends on the answer.
- `AE` (GATE ARRAY MODERISATION) and `AR` (MODE UPD > HSYNC DELAY): `AE` → `9.3`, `AR` → `9.3.1`. Is the split right, or does `AR` belong in `9.3.4.2` (HSYNC under the microscope)?
- `AU` (R4 & R9 CHECKINGS): `10.3` (R9 counting rules) covers C9 only; the R4 side is chapter `12`. Which is primary?

### Module B

- `B0` (sub-pixel scroll): `16.6` (Limitless VSYNC) is about the beam zig-zag at VSYNC rather than the 1/64 scroll the Test shows. Is it right?
- `B4` (FIND C0 MIN): `13.4` (CRTC 2) chosen for its R0=3 paragraph; the meaning of "C0 min" is inferred from the screens. Is `13.4` intended?
- `B9` (INTERLACE IVM DELAYS): no reference. Frame length when R8=3 is switched on at different lines; `19.6`, `19.8`, `16.5` each cover part, the cross-reference suggests `19.3.2.2`. Which is primary?
- `BCAPS` (RVNI LTD): `13.3.1` (R.V.I.) but the Test is a non-invisible rupture with CRTC 0 R5 adjustment; would `13.2.5` (R0=1) fit better?
- `BF0` (BOUNGA!): no reference. Screen shows "R4=R9=0, R4 SEARCH / R4 FOUND" and the overscan bits; candidates `12.2.1` / `12.4.2` (R.L.A.L.) or `20.5` (overscan bits), cross-reference says chapter 24. What does it check?
- `BP` (ANALYZER R0=0): `13.2.6` covers CRTC 0 only while the Test runs on all CRTCs; kept because the menu says "forced stab CRTC 0". OK?
- `BR` (INTERRUPT DELAY FROM R2): `27.7.2` (reliability of interruptions). Is it rather about R2 moving the end of HSYNC (chapter 15)?

### Module C

- `C2` (CRTC 1 : IVM ON ODD C9): `19.5.3` (C9 parity when R8 changes) or `19.8.2` (IVM counting on CRTC 1)?
- `C5` (CRTC 0/2 : PARITY CHECK SELECT): parent `19.5` because the Test covers CRTC 0 (`19.5.2`) and CRTC 2 (`19.5.4`). Is the parent acceptable?
- `C9` (CRTC 2 : ADD LINE REQUEST & TRIGGER): `11.9` (request and cancellation of the extra line) or `19.6.3` (CRTC 2 extra-line bugs, also C8's section)?
- `CO` (INTERLACE VSYNC NIGHTMARE): `16.5` (half-line and full-line VSYNC delays) instead of the cross-reference's `19.7` (Mid-VSYNC). Is `16.5` right?
- `CR` (CRTC 0 : LAST LINE LIMITS): `10.3.1.2` or `12.2` (R4 chapter, CRTC 0)?
- `CT` (CRTC 2 : VMA' ON R1=0): shares `17.4.3` with `A3`, which tests the same Meow bug. Intended duplicate?

### Module D

- `D1` (CSYNC4 VS 2 X CSYNC2): no reference. No section compares one 4 µs C-HSYNC with two 2 µs pulses; `14.4` and `15.1` are close. If "CSYNC" means C-VSYNC instead, `16.2.5`. Which, if any?
- `D3` (2XCSYNC RELATIVE): no reference. Two C-HSYNC pulses per line at varying distance; `14.4` or `15.1` acceptable?
- `D4` (CSYNC MULTIPLES): no reference. `15.1` lists "multiple HSYNC of length > 2 µsec on the same line" as a distortion cause (the cross-reference's `16.2.4` is about VSYNC length). Should it be `15.1`?
- `D7` (R2 OSCILLATION STORY): `14.4` describes the oscillation; `15.7` (monitor following a moved HSYNC) is an alternative. Keep `14.4`?
- `D9` (CRTC 1 : RFD ROUND 2): `13.7.1.2` reads "round 2" as RFD by widening R0; if it is more R5 RFD cases, `11.6`. Which?
- `DH` (HSYNC GATE ARRAY): `14.3` or `16.2.3` (C-SYNC algorithm) if the Subtests focus on the composite signal?
- `DI` (SHAKER KILLER 2): `27.7.2` rests only on the "not reliable on CRTC 1" warning; would `27.6` (CRTC & interrupts) fit better?

### Module E

- Every Test of module E has a provisional summary taken from its SHAKER menu title, and no Compendium reference. What does each Test check? Sources: its screenshots (cpcse 0.17.0, amspirit 1.19), the code of `SHAKE27E.BIN` (readable on `shaker27.dsk`, not compressed), or a trace while it runs.

## Bugs

- `CR` in `data/tests.json`: its two Subtests are both named `A`, and the first has an empty `crtcs` list. Data error?
- `C1` (RFD & PARITY STORY) is in the SHAKER menu but has no entry in `data/tests.json`.
