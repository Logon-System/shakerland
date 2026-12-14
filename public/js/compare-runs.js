// Run choices for /compare: any two runs can be compared, whatever their Arch
// (PictureBank shots share their file names). Loaded by the page before
// compare.js, and by the Node tests.

// Run A: every run, as long as there is another one to compare it with.
function runAOptions(runs) {
  return runs.length > 1 ? runs : [];
}

// A run's Arch is its first path segment ("amspirit/lite" -> "amspirit"). A
// flat ad-hoc run ("adhoc", see lib/pixel-diff.js listRuns) has no Arch
// folder: it is grouped under its own name.
function runArch(run) {
  return run.split('/')[0];
}

// Run B: every run but Run A, grouped by Arch ([{ arch, runs }]), Run A's
// Arch first (comparing two versions of one Arch is the usual case), then the
// others in run order. Empty groups are left out.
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
