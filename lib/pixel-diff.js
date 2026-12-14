// Pixel-diff engine of /run: compares a Run screenshot to its Reference
// screenshot (PNG or WebP), pixel by pixel, and draws their diff image.

const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');
const pixelmatch = require('pixelmatch');
const webp = require('@cwasm/webp');
const { errorMessage } = require('./error-message');

// pixelmatch's per-pixel colour threshold, unless a caller gives another.
const DEFAULT_THRESHOLD = 0.1;

// Decode a PNG or WebP file into pngjs' { width, height, data (RGBA) } shape,
// whichever format the extension says it is.
function readImage(file) {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.webp') {
    const { width, height, data } = webp.decode(fs.readFileSync(file));
    return { width, height, data };
  }
  return PNG.sync.read(fs.readFileSync(file));
}

// Compare one screenshot to another, pixel by pixel. Returns
// { status: 'match' | 'diff', diffPixels, totalPixels, diffPercent, width, height },
// { status: 'size-mismatch', widthA, heightA, widthB, heightB } when the two
// differ in size (no pixel diff then), or { status: 'error', error } when
// one cannot be read.
function compareImages(fileA, fileB, opts = {}) {
  const threshold = opts.threshold ?? DEFAULT_THRESHOLD;
  let imgA, imgB;
  try {
    imgA = readImage(fileA);
    imgB = readImage(fileB);
  } catch (e) {
    return { status: 'error', error: errorMessage(e) };
  }

  if (imgA.width !== imgB.width || imgA.height !== imgB.height) {
    return {
      status: 'size-mismatch',
      widthA: imgA.width, heightA: imgA.height,
      widthB: imgB.width, heightB: imgB.height,
    };
  }

  const { width, height } = imgA;
  const diffPixels = pixelmatch(imgA.data, imgB.data, null, width, height, { threshold });
  const totalPixels = width * height;
  return {
    status: diffPixels === 0 ? 'match' : 'diff',
    diffPixels,
    totalPixels,
    diffPercent: totalPixels ? (diffPixels / totalPixels) * 100 : 0,
    width, height,
  };
}

// The PNG diff overlay of two screenshots, or null when they differ in size.
function diffImage(fileA, fileB, opts = {}) {
  const threshold = opts.threshold ?? DEFAULT_THRESHOLD;
  const imgA = readImage(fileA);
  const imgB = readImage(fileB);
  if (imgA.width !== imgB.width || imgA.height !== imgB.height) return null;

  const { width, height } = imgA;
  const diff = new PNG({ width, height });
  pixelmatch(imgA.data, imgB.data, diff.data, width, height, { threshold });
  return PNG.sync.write(diff);
}

module.exports = { compareImages, diffImage };
