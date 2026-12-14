// The Reference of a Run: an Arch version of the arch list (data/archs.json),
// named `<arch>/<version>`, whose screenshots each Run screenshot is compared
// to. A Reference screenshot is looked up by the Run screenshot's name, in
// the Reference's Image format.

const fs = require('fs');
const path = require('path');
const { staysInside } = require('./run-paths');
const { compareImages } = require('./pixel-diff');

// The Reference named `id` in the arch list, or null if there is none:
// { id, arch, version, isEmulator, imageFormat }.
function findReference(archs, id) {
  if (typeof id !== 'string') return null;
  const a = archs.find((x) => `${x.id}/${x.version}` === id);
  if (!a) return null;
  return { id, arch: a.id, version: a.version, isEmulator: a.isEmulator !== false, imageFormat: a.imageFormat || 'png' };
}

// The name of the Reference screenshot matching a Run screenshot: same name,
// the Reference's Image format.
function referenceFileName(reference, shotName) {
  return `${path.basename(shotName, path.extname(shotName))}.${reference.imageFormat}`;
}

// Finds Reference screenshots. find(reference, shotName) resolves to
// { source, file, name } (file: a local path to read) or null when the
// Reference has no such screenshot. Sources are tried in order; the local
// PictureBank comes first.
function createReferenceLookup({ picturesDir }) {
  return {
    async find(reference, shotName) {
      const name = referenceFileName(reference, shotName);
      const dir = path.join(picturesDir, reference.arch, reference.version);
      if (!staysInside(dir, name)) return null;
      const file = path.join(dir, name);
      if (fs.existsSync(file)) return { source: 'local', file, name };
      return null;
    },
  };
}

// The comparison of one Run screenshot (`file`, a local path, named
// `shotName`) to its Reference screenshot, with the pixel engine:
//   { status: 'match' | 'diff', diffPixels, totalPixels, diffPercent, reference }
//   { status: 'size-mismatch', reference }   no pixel diff between two sizes
//   { status: 'error', error, reference }    a screenshot cannot be read
//   { status: 'missing-reference' }          the Reference has no such screenshot
// `reference` in the result: { source, name } of the Reference screenshot used.
async function compareToReference(lookup, reference, file, shotName) {
  const found = await lookup.find(reference, shotName);
  if (!found) return { status: 'missing-reference' };
  const used = { source: found.source, name: found.name };
  const r = compareImages(file, found.file);
  if (r.status === 'match' || r.status === 'diff') {
    return { status: r.status, diffPixels: r.diffPixels, totalPixels: r.totalPixels, diffPercent: r.diffPercent, reference: used };
  }
  if (r.status === 'error') return { status: 'error', error: r.error, reference: used };
  return { status: r.status, reference: used };
}

module.exports = { findReference, referenceFileName, createReferenceLookup, compareToReference };
