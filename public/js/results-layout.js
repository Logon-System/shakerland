// The logic of the results page that needs no DOM: the Subtest groups, the
// grid as a plan (full-width separators and lines of cells), and the reading
// position found again after a change. Loaded by the page as a classic script,
// and by Node for the tests.

// Name of the Subtest group of a Subtest: "R9E7/A" for { subfolder: "R9E7", subTest: "A1" }.
function subtestGroup(sub) {
  const name = sub.subTest.replace(/[0-9]+$/, '') || sub.subTest;
  return sub.subfolder ? `${sub.subfolder}/${name}` : name;
}

// The Subtests in display order: A2 before A10.
function sortSubtests(subs) {
  return [...subs].sort((a, b) =>
    (a.subfolder || '').localeCompare(b.subfolder || '')
    || a.subTest.localeCompare(b.subTest, undefined, { numeric: true }));
}

// The grid as a plan of { separator: group name } and { cells }.
// layout:    'row' | 'col2' | 'col1' (the Results layout)
// archCount: number of checked Arch versions
// subs:      the Subtests in display order (see sortSubtests)
// A cell is { sub, arch } (indices), or null for an empty slot of a line.
function planGrid({ layout, archCount, subs }) {
  const plan = [];
  // 2 columns with a single Arch version: Subtests share a line, one group at a time.
  const sideBySide = layout === 'col2' && archCount === 1;
  let pending = [];
  let group = null;

  const flush = () => {
    if (pending.length) plan.push({ cells: [pending[0], pending[1] || null] });
    pending = [];
  };

  subs.forEach((s, i) => {
    if (subtestGroup(s) !== group) {
      flush();
      group = subtestGroup(s);
      plan.push({ separator: group });
    }
    const cells = [];
    for (let a = 0; a < archCount; a++) cells.push({ sub: i, arch: a });

    if (sideBySide) {
      pending.push(cells[0]);
      if (pending.length === 2) flush();
    } else if (layout === 'col1') {
      cells.forEach(c => plan.push({ cells: [c] }));
    } else if (layout === 'col2') {
      for (let k = 0; k < cells.length; k += 2) {
        plan.push({ cells: [cells[k], cells[k + 1] || null] });
      }
    } else if (cells.length) {
      plan.push({ cells });
    }
  });
  flush();
  return plan;
}

// Where to land among subs for a position: { group, sub } (sub: the Subtest
// read, absent for a link to a group), or null for the top of the Test.
// Returns { group, sub: index } for the same Subtest, else { group } for the
// band of the same group, else null.
function findPosition(position, subs) {
  if (!position) return null;
  const { group, sub } = position;
  const i = sub ? subs.findIndex(s =>
    s.subTest === sub.subTest && (s.subfolder || '') === (sub.subfolder || '')) : -1;
  if (i >= 0) return { group, sub: i };
  return subs.some(s => subtestGroup(s) === group) ? { group } : null;
}

if (typeof module !== 'undefined') module.exports = { subtestGroup, sortSubtests, planGrid, findPosition };
