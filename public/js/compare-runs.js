// Run choices for /compare. Any run can be compared with any other, across
// emulators too: PictureBank shots share their file names. Loaded by the page
// before compare.js, and by the Node tests.

// Run A: every run, as long as there is another one to compare it with.
function runAOptions(runs) {
  return runs.length > 1 ? runs.slice() : [];
}

// A run's emulator is its first path segment ("amspirit/lite" -> "amspirit").
function runArch(run) {
  return run.split('/')[0];
}

// Run B: every run but Run A, grouped by emulator ([{ arch, runs }]), Run A's
// emulator first (comparing two versions of one emulator is the usual case),
// then the others in run order. Empty groups are left out.
function runBGroups(runs, runA) {
  const groups = new Map([[runArch(runA), []]]);
  for (const r of runs) {
    if (r === runA) continue;
    const arch = runArch(r);
    if (!groups.has(arch)) groups.set(arch, []);
    groups.get(arch).push(r);
  }
  return [...groups].filter(([, rs]) => rs.length).map(([arch, rs]) => ({ arch, runs: rs }));
}

if (typeof module !== 'undefined') module.exports = { runAOptions, runBGroups };
