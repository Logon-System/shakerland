// Test slice cutter: splits one module CSL (one CRTC type) into its head
// (everything up to the SHAKER menu) and one Test slice per Test. Boundaries
// come from the SHAKER codes the CSL waits for (`wait_ssm`), mapped to Tests
// through the Test data, never from comments.

const RUN_LINE = /^\s*key_output\s+'RUN"SHAKE27/i;
const WAIT_LINE = /^\s*wait\b/i;
const WAIT_SSM = /^\s*wait_ssm\s+0x([0-9a-f]+)/i;
const KEY_LINE = /^\s*key_output\b/i;
const CSL_LOAD = /^\s*c[sl][sl]_load\b/i; // the corpus has one `cls_load`

function codeOf(line) {
  const m = WAIT_SSM.exec(line);
  return m ? m[1].toUpperCase().padStart(4, '0') : null;
}

// `testOfCode`: Map from a SHAKER code (4 upper-case hex digits) to a Test id.
// Returns { head, slices: [{ test, lines, codes }], unknownCodes }.
// A code missing from `testOfCode` stays in the slice it appears in and is
// listed in `unknownCodes`. A Test whose codes appear in several places gets
// one slice: its parts, each starting and ending at the menu, in CSL order.
function cutTestSlices(text, testOfCode) {
  const lines = text.split(/\r?\n/);
  const runAt = lines.findIndex((l) => RUN_LINE.test(l));
  if (runAt === -1) throw new Error('no RUN"SHAKE27…" line: cannot find the head');
  const headEnd = WAIT_LINE.test(lines[runAt + 1] || '') && !codeOf(lines[runAt + 1]) ? runAt + 2 : runAt + 1;
  const head = lines.slice(0, headEnd);

  let bodyEnd = lines.length;
  for (let i = lines.length - 1; i >= headEnd; i--) {
    if (CSL_LOAD.test(lines[i])) { bodyEnd = i; break; }
  }

  // Parts: maximal runs of lines whose known codes all belong to one Test.
  const parts = [];
  const unknownCodes = [];
  let current = null;
  let start = headEnd;
  for (let i = headEnd; i < bodyEnd; i++) {
    const code = codeOf(lines[i]);
    if (!code) continue;
    const test = testOfCode.get(code);
    if (test === undefined) {
      unknownCodes.push(code);
      if (current) { current.codes.push(code); current.last = i; }
      continue;
    }
    if (!current || current.test !== test) {
      if (current) start = closePart(lines, current, bodyEnd);
      current = { test, codes: [], first: start, last: i };
      parts.push(current);
    }
    current.codes.push(code);
    current.last = i;
  }
  if (current) closePart(lines, current, bodyEnd);

  const slices = [];
  const byTest = new Map();
  for (const p of parts) {
    const partLines = lines.slice(p.first, p.end);
    if (byTest.has(p.test)) {
      const s = byTest.get(p.test);
      s.lines.push(...partLines);
      s.codes.push(...p.codes);
    } else {
      const s = { test: p.test, lines: partLines, codes: [...p.codes] };
      byTest.set(p.test, s);
      slices.push(s);
    }
  }
  return { head, slices, unknownCodes };
}

// A part ends after its last code plus the key_output lines that follow it
// (the keys back to the menu). Returns where the next part starts.
function closePart(lines, part, bodyEnd) {
  let end = part.last + 1;
  while (end < bodyEnd && KEY_LINE.test(lines[end])) end++;
  part.end = end;
  return end;
}

const HEAD_KEPT = /^\s*(csl_version|key_delay)\b/i;

// The Test slice as a CSL to play from the Menu snapshot: the head's
// `csl_version` and `key_delay` lines, then the slice's lines.
function renderTestSlice(head, slice) {
  return [...head.filter((l) => HEAD_KEPT.test(l)), ...slice.lines, ''].join('\n');
}

module.exports = { cutTestSlices, renderTestSlice };
