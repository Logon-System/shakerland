const express = require('express');
const path    = require('path');
const fs      = require('fs');

const { listRuns, compareRuns, buildDiffImage } = require('./lib/pixel-diff');
const { staysInside } = require('./lib/run-paths');
const { liteTargets, runRoutes } = require('./lib/run-routes');
const { createRunEngine } = require('./lib/run-engine');
const { createReferenceLookup } = require('./lib/reference');
const { errorMessage } = require('./lib/error-message');

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
// Where /run fetches a Reference screenshot missing from the PictureBank,
// unless SHAKERLAND_PUBLIC_URL says otherwise.
const PUBLIC_SITE_URL = 'https://shaker.logonsystem.eu';

// localTools: the pixel-diff compare (page, API, Run screenshots) is a local
// tool only. The public site leaves it off (default): a comparison is costly
// and computed on demand. Set SHAKERLAND_LOCAL_TOOLS=1 to turn it on.
// lite: the amspirit lite targets /run may drive ({ headlessBin, windowedBin,
// attachedUrl }, any subset, plus startTimeoutMs: how long lite may take to
// get ready, and to apply a command, and romPath: the ROM folder given to a
// launched lite); /run
// is served only with local tools on and at least one target.
// menuSnapshotDir: the Menu snapshot cache of /run (default: beside the
// compare cache). dskPath: the SHAKER disk /run inserts. publicSiteUrl: the
// public Shakerland site, where /run fetches a Reference screenshot missing
// from the PictureBank (none: local only); referenceCacheDir keeps the
// fetched ones (default: beside the compare cache). runTiming: the time
// budget of a script ({ perWaitSsmMs, floorMs }) and how long to
// wait for late screenshots ({ settleMs }), any subset (see
// lib/run-engine.js for the defaults).
function createApp({
  picturesDir, runsDir, compareCacheDir, localTools = false, lite = null,
  menuSnapshotDir = path.join(path.dirname(compareCacheDir), 'menu-snapshots'),
  publicSiteUrl = null,
  referenceCacheDir = path.join(path.dirname(compareCacheDir), 'reference-cache'),
  dskPath = path.join(__dirname, 'public', 'Shaker_CSL', 'shaker27.dsk'),
  runTiming = {},
}) {
  const app = express();

  const targets = localTools ? liteTargets(lite) : [];
  for (const t of targets) {
    // Shakerland reads the screenshot files lite writes: lite runs here.
    if (t.url && !LOCAL_HOSTS.includes(new URL(t.url).hostname)) {
      throw new Error(`the attached lite must run on this machine: ${t.url}`);
    }
  }
  const runTool = targets.length > 0;

  if (!localTools) {
    // Hide the compare page from the static files too.
    app.get('/compare.html', (req, res) => res.status(404).end());
  }
  if (!runTool) app.get(['/run', '/run.html', '/js/run.js'], (req, res) => res.status(404).end());

  // Fichiers statiques de l'app (CSS, JS, images UI)
  app.use(express.static(path.join(__dirname, 'public')));

  // Banque d'images émulateurs
  app.use('/images', express.static(picturesDir));

  // API JSON
  app.get('/api/archs', (req, res) => {
    res.sendFile(path.join(__dirname, 'data', 'archs.json'));
  });

  app.get('/api/tests', (req, res) => {
    res.sendFile(path.join(__dirname, 'data', 'tests.json'));
  });

  app.get('/api/compendium-sections', (req, res) => {
    res.sendFile(path.join(__dirname, 'data', 'compendium-sections.json'));
  });

  // --- Pixel-diff compare (local tool) -----------------------------------------

  if (localTools) {
    // Run screenshots, for the compare page's thumbnails
    app.use('/runs', express.static(runsDir));

    app.get('/api/runs', (req, res) => {
      res.json(listRuns(runsDir));
    });

    // Run names and image paths come from the query: only single values, listed
    // Runs, and paths that stay inside their Run (symlinks resolved) reach the disk.
    const queryRuns = (req, res) => {
      const { runA, runB } = req.query;
      if (typeof runA !== 'string' || typeof runB !== 'string') {
        res.status(400).json({ error: 'runA and runB query params are required, once each' });
        return null;
      }
      const runs = listRuns(runsDir);
      if (!runs.includes(runA) || !runs.includes(runB)) {
        res.status(400).json({ error: 'unknown run' });
        return null;
      }
      return { runA, runB };
    };
    const staysInRun = (run, rel) => staysInside(path.resolve(runsDir, run), rel);

    app.get('/api/compare', (req, res) => {
      const runs = queryRuns(req, res);
      if (!runs) return;
      const { runA, runB } = runs;

      const sanitize = (s) => s.replace(/\//g, '_');
      const cachePath = path.join(compareCacheDir, `${sanitize(runA)}__vs__${sanitize(runB)}.json`);
      if (req.query.refresh !== '1' && fs.existsSync(cachePath)) {
        return res.sendFile(cachePath);
      }

      let report;
      try {
        report = compareRuns(runsDir, runA, runB);
      } catch (e) {
        return res.status(500).json({ error: errorMessage(e) });
      }

      const body = { runA, runB, generatedAt: new Date().toISOString(), ...report };
      fs.mkdirSync(compareCacheDir, { recursive: true });
      fs.writeFileSync(cachePath, JSON.stringify(body));
      res.json(body);
    });

    app.get('/api/compare/diff-image', (req, res) => {
      const runs = queryRuns(req, res);
      if (!runs) return;
      const { runA, runB } = runs;
      const { path: relPath, pathB: relPathB } = req.query;
      if (typeof relPath !== 'string' || (relPathB !== undefined && typeof relPathB !== 'string')) {
        return res.status(400).json({ error: 'path query param is required, path and pathB once each' });
      }
      if (!staysInRun(runA, relPath) || !staysInRun(runB, relPathB ?? relPath)) {
        return res.status(400).json({ error: 'path outside its run' });
      }
      let png;
      try {
        png = buildDiffImage(runsDir, runA, runB, relPath, relPathB);
      } catch (e) {
        return res.status(404).json({ error: errorMessage(e) });
      }
      if (!png) return res.status(422).json({ error: 'images differ in size, cannot diff' });
      res.set('Content-Type', 'image/png');
      res.send(png);
    });
  }

  // --- /run: SHAKER Tests on demand through a lite (local tool) ----------------

  if (runTool) {
    const archs = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'archs.json'), 'utf8'));
    const referenceLookup = createReferenceLookup({ picturesDir, publicSiteUrl, cacheDir: referenceCacheDir });
    const engine = createRunEngine({
      picturesDir,
      testData: JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'tests.json'), 'utf8')),
      archs,
      referenceLookup,
      cslDir: path.join(__dirname, 'public', 'Shaker_CSL'),
      dskPath,
      menuSnapshotDir,
      liteOptions: {
        ...(lite.startTimeoutMs ? { startTimeoutMs: lite.startTimeoutMs } : {}),
        ...(lite.romPath ? { romPath: lite.romPath } : {}),
      },
      ...runTiming,
    });
    app.use(runRoutes({ targets, engine, picturesDir, archs, referenceLookup }));
  }

  // Routes
  const page = (f) => (req, res) => res.sendFile(path.join(__dirname, 'public', f));
  app.get(['/', '/welcome'],        page('welcome.html'));
  app.get(['/tests', '/results'],   page('results.html'));
  app.get('/ssmcsl',                page('ssmcsl.html'));
  app.get('/summary',               page('summary.html'));
  if (localTools) app.get('/compare', page('compare.html')); // not in the nav
  if (runTool) app.get('/run', page('run.html'));             // not in the nav
  // An unknown API route or run capture is a 404, not the welcome page.
  app.use(['/api', '/runs'], (req, res) => res.status(404).json({ error: 'not found' }));
  app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'welcome.html')));

  return app;
}

if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  // Images (non versionnées, hors repo git)
  const picturesDir = process.env.PICTURES_DIR || path.join(__dirname, '../PictureBank');
  // A run is normally PictureBank/<archId>/<version>/ (see lib/pixel-diff.js's listRuns).
  const runsDir = process.env.RUNS_DIR || picturesDir;
  const app = createApp({
    picturesDir,
    runsDir,
    compareCacheDir: path.join(__dirname, 'data', 'compare-cache'),
    localTools: process.env.SHAKERLAND_LOCAL_TOOLS === '1',
    publicSiteUrl: process.env.SHAKERLAND_PUBLIC_URL || PUBLIC_SITE_URL,
    lite: {
      headlessBin: process.env.SHAKERLAND_LITE_HEADLESS || null,
      windowedBin: process.env.SHAKERLAND_LITE_WINDOWED || null,
      attachedUrl: process.env.SHAKERLAND_LITE_URL || null,
      romPath: process.env.SHAKERLAND_LITE_ROMS || null,
    },
  });
  app.listen(PORT, () => {
    console.log(`Shakerland running on http://localhost:${PORT}`);
    console.log(`Images served from: ${picturesDir}`);
  });
}

module.exports = { createApp };
