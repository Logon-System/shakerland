// The report of a Run: a JSON file in the Run's folder (REPORT_FILE), written
// when the Run starts and rewritten after each change, so a Run that stops
// early keeps what was compared. Not an image: never an Extra file of the
// Run's Dataset.
//
// {
//   run: 'amspirit/<version>',
//   lite: { frontend, version, core } | null,     null until lite answers
//   reference: '<arch>/<version>',
//   startedAt, endedAt: ISO times (endedAt null while running),
//   status: 'running' | 'done' | 'cancelled' | 'failed',  message (when failed),
//   screenshots: [ one entry per expected screenshot, in Run order:
//     { test, subtest, crtc, file, status, ...comparison } ]
// }
//
// A screenshot entry's status is 'pending' until it is compared, then the
// comparison's (see lib/reference.js compareToReference); 'missing' when it
// never came. A screenshot whose SHAKER code the Test data does not know is
// added after them, under lite's name: { test, subtest: null, crtc, code,
// file, status: 'unknown-code' }.

const fs = require('fs');
const path = require('path');

const REPORT_FILE = 'run-report.json';

// expected: [{ test, subtest, crtc, file }].
function createRunReport({ runDir, run, reference, expected }) {
  const report = {
    run,
    lite: null,
    reference,
    startedAt: new Date().toISOString(),
    endedAt: null,
    status: 'running',
    screenshots: expected.map((e) => ({ ...e, status: 'pending' })),
  };
  const file = path.join(runDir, REPORT_FILE);

  // Written aside then renamed: a reader never sees a half-written report.
  const write = () => {
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(report, null, 2));
    fs.renameSync(tmp, file);
  };
  write();

  return {
    setLite({ frontend, version, core }) {
      report.lite = { frontend, version, core };
      write();
    },
    // The comparison of the screenshot stored as `file`.
    record(file, comparison) {
      const entry = report.screenshots.find((s) => s.file === file);
      if (!entry) return;
      for (const k of Object.keys(entry)) if (!['test', 'subtest', 'crtc', 'file'].includes(k)) delete entry[k];
      Object.assign(entry, comparison);
      write();
    },
    // A screenshot the Run did not expect: { test, subtest, crtc, code, file,
    // status }. Replaces an entry of the same file.
    add(entry) {
      const at = report.screenshots.findIndex((s) => s.file === entry.file);
      if (at === -1) report.screenshots.push(entry);
      else report.screenshots[at] = entry;
      write();
    },
    // Marks those of `files` still pending as missing; returns them.
    markMissing(files) {
      const marked = report.screenshots.filter((s) => s.status === 'pending' && files.includes(s.file));
      for (const s of marked) s.status = 'missing';
      if (marked.length) write();
      return marked.map((s) => s.file);
    },
    // Ends the report; an entry still pending never came: missing.
    end(status, message) {
      for (const s of report.screenshots) if (s.status === 'pending') s.status = 'missing';
      report.status = status;
      if (message) report.message = message;
      report.endedAt = new Date().toISOString();
      write();
    },
  };
}

// The report kept in `runDir`, or null if there is none or it cannot be read.
function readRunReport(runDir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(runDir, REPORT_FILE), 'utf8'));
  } catch (e) {
    return null;
  }
}

module.exports = { createRunReport, readRunReport, REPORT_FILE };
