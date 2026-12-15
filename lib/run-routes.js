// HTTP interface of /run (local tool): the page's API over the Run engine.
// Mounted only with local tools on and at least one lite configured.

const express = require('express');
const path = require('path');
const { diffImage } = require('./pixel-diff');
const { staysInside, listRuns } = require('./run-paths');
const { readRunReport } = require('./run-report');
const { findReference } = require('./reference');
const { errorMessage } = require('./error-message');
const { liteVersion } = require('./open-lite');

// The lite targets the configuration names, in the order the page lists them.
// `lite`: { headlessBin, windowedBin, attachedUrl }, any subset. A launched
// target is a lite binary Shakerland starts for each Run and quits after it;
// an attached target is a lite already running, never quit.
function liteTargets(lite) {
  const targets = [];
  if (lite && lite.headlessBin) targets.push({ id: 'headless', kind: 'launched', bin: lite.headlessBin });
  if (lite && lite.windowedBin) targets.push({ id: 'windowed', kind: 'launched', bin: lite.windowedBin });
  if (lite && lite.attachedUrl) targets.push({ id: 'attached', kind: 'attached', url: lite.attachedUrl });
  return targets;
}

// The name of a Run started without one: amspirit/<version>-<local date>_<hour>h<minute>,
// lite's version and the time the Run starts (e.g. amspirit/1.19.0-2026-12-15_22h50).
function autoRunName(version, at = new Date()) {
  const two = (n) => String(n).padStart(2, '0');
  return `amspirit/${version}-${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}_${two(at.getHours())}h${two(at.getMinutes())}`;
}

// targets: liteTargets(); engine: the Run engine; picturesDir, archs (the
// arch list) and referenceLookup: what the diff image reads.
function runRoutes({ targets, engine, picturesDir, archs, referenceLookup }) {
  const router = express.Router();

  router.get('/api/run/targets', (req, res) => res.json(targets));

  // A Run without a name (absent or empty) gets autoRunName, lite's version
  // asked first; a lite that does not answer refuses the Run (502).
  router.post('/api/run', express.json(), async (req, res) => {
    const target = targets.find((t) => t.id === (req.body && req.body.target));
    if (!target) return res.status(400).json({ error: 'unknown lite target' });
    let name = req.body.name;
    if (name === undefined || name === '') {
      try {
        name = autoRunName(await liteVersion(target));
      } catch (e) {
        return res.status(502).json({ error: `the Run cannot be named: ${errorMessage(e)}` });
      }
    }
    let started;
    try {
      started = engine.start({ ...req.body, name, target });
    } catch (e) {
      if (e.status === 400 || e.status === 409) return res.status(e.status).json({ error: e.message });
      throw e;
    }
    res.status(202).json(started);
  });

  // Cancels the Run running: 202, then the Run ends `cancelled`; 409 if none runs.
  router.delete('/api/run', (req, res) => {
    try {
      res.status(202).json(engine.cancel());
    } catch (e) {
      if (e.status === 409) return res.status(409).json({ error: e.message });
      throw e;
    }
  });

  // Progress of the Runs, as server-sent events. A client that connects
  // first gets the events of the current (or last) Run; each event names its Run.
  router.get('/api/run/events', (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.write(': connected\n\n');
    const send = (event) => res.write(`data: ${JSON.stringify(event)}\n\n`);
    const unsubscribe = engine.subscribe(send);
    req.on('close', unsubscribe);
  });

  // Past Runs: the Runs of the PictureBank that hold a report, with what
  // tells them apart (status, Reference, times).
  router.get('/api/run/reports', (req, res) => {
    const reports = [];
    for (const run of listRuns(picturesDir)) {
      const report = readRunReport(path.resolve(picturesDir, run));
      if (!report) continue;
      const { status, message, reference, startedAt, endedAt } = report;
      reports.push({ run, status, message, reference, startedAt, endedAt });
    }
    res.json(reports);
  });

  // One past Run's report. The Run name comes from the query: only a single
  // value naming a listed Run that stays inside the PictureBank reaches the
  // disk.
  router.get('/api/run/report', (req, res) => {
    const { run } = req.query;
    if (typeof run !== 'string') return res.status(400).json({ error: 'the run query param is required, once' });
    if (!listRuns(picturesDir).includes(run) || !staysInside(picturesDir, run)) {
      return res.status(400).json({ error: 'unknown Run' });
    }
    const report = readRunReport(path.resolve(picturesDir, run));
    if (!report) return res.status(404).json({ error: 'the Run has no report' });
    res.json(report);
  });

  // The Run screenshot named by the query and its Run's Reference (named in
  // its report). Run name and path come from the query: only single values,
  // listed Runs with a report that stay inside the PictureBank, and paths
  // that stay inside their Run (symlinks resolved) reach the disk. Answers
  // 400 itself and returns null on a bad query.
  function shotOfQuery(req, res) {
    const { run, path: rel } = req.query;
    if (typeof run !== 'string' || typeof rel !== 'string') {
      res.status(400).json({ error: 'run and path query params are required, once each' });
      return null;
    }
    if (!listRuns(picturesDir).includes(run) || !staysInside(picturesDir, run)) {
      res.status(400).json({ error: 'unknown Run' });
      return null;
    }
    const runDir = path.resolve(picturesDir, run);
    const report = readRunReport(runDir);
    const reference = report && findReference(archs, report.reference);
    if (!reference) { res.status(400).json({ error: 'the Run has no report naming its Reference' }); return null; }
    if (!staysInside(runDir, rel)) { res.status(400).json({ error: 'path outside its Run' }); return null; }
    return { shot: path.join(runDir, rel), rel, reference };
  }

  // The Reference screenshot matching the queried Run screenshot (see
  // referenceLookup.find). Answers 502 (public site failing) or 404 itself
  // and returns null when there is none.
  async function referenceOfShot(q, res) {
    let found;
    try {
      found = await referenceLookup.find(q.reference, q.rel);
    } catch (e) {
      res.status(502).json({ error: errorMessage(e) });
      return null;
    }
    if (!found) res.status(404).json({ error: 'the Reference has no such screenshot' });
    return found;
  }

  // The Reference screenshot matching one Run screenshot, local or fetched
  // from the public site.
  router.get('/api/run/reference-image', async (req, res) => {
    const q = shotOfQuery(req, res);
    if (!q) return;
    const found = await referenceOfShot(q, res);
    if (found) res.sendFile(found.file);
  });

  // The diff image of one Run screenshot against the Run's Reference. A
  // real-CPC Reference is compared by eye: no diff image.
  router.get('/api/run/diff-image', async (req, res) => {
    const q = shotOfQuery(req, res);
    if (!q) return;
    if (!q.reference.isEmulator) {
      return res.status(422).json({ error: 'a real CPC Reference is compared by eye, no diff image' });
    }
    const found = await referenceOfShot(q, res);
    if (!found) return;
    let png;
    try {
      png = diffImage(q.shot, found.file);
    } catch (e) {
      return res.status(404).json({ error: errorMessage(e) });
    }
    if (!png) return res.status(422).json({ error: 'images differ in size, cannot diff' });
    res.set('Content-Type', 'image/png');
    res.send(png);
  });

  return router;
}

module.exports = { liteTargets, runRoutes };
