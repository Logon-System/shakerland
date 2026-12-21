// The grid of the results page as a plan, with no DOM: full-width separators
// and lines of cells. Loaded by the page as a classic script, and by Node for
// the tests.
//
// layout:    'row' | 'col2' | 'col1' (the Results layout)
// archCount: number of checked Arch versions
// subs:      the Subtests in display order, { label, startsGroup }
// A cell is { sub, arch } (indices), or null for an empty slot of a line.

function planGrid({ layout, archCount, subs }) {
  const plan = [];
  // 2 columns with a single Arch version: Subtests share a line, one group at a time.
  const sideBySide = layout === 'col2' && archCount === 1;
  let pending = [];

  const flush = () => {
    if (pending.length) plan.push({ cells: [pending[0], pending[1] || null] });
    pending = [];
  };

  subs.forEach((s, i) => {
    if (s.startsGroup) {
      flush();
      plan.push({ separator: s.label });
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

// Arch versions checked when the URL names none: Real Hardware, the lite
// build of Amspirit (whatever its version) and CPC-SE.
function defaultArchKeys(archs) {
  return archs
    .filter(a => a.id === 'cpc' || a.id === 'cpcse'
      || (a.id === 'amspirit' && a.version.startsWith('lite-')))
    .map(a => a.id + '_' + a.version);
}

if (typeof module !== 'undefined') module.exports = { planGrid, defaultArchKeys };
