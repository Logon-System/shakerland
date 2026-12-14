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
//   status: 'running' | 'done' | 'failed',  message (when failed),
//   screenshots: [ one entry per expected screenshot, in Run order:
//     { test, subtest, crtc, file, status, ...comparison } ]
// }
//
// A screenshot entry's status is 'pending' until it is compared, then the
// comparison's (see lib/reference.js compareToReference).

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
    end(status, message) {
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
