// Confinement of Run names and paths inside the PictureBank (or the runs
// directory): a name or path from a request reaches the disk only if it stays
// inside its root once symlinks are resolved.

const fs = require('fs');
const path = require('path');

// The real path of `p`: symlinks resolved on its longest existing prefix, the
// rest (not created yet) appended as is.
function realResolve(p) {
  let head = path.resolve(p);
  const rest = [];
  for (;;) {
    try {
      return path.join(fs.realpathSync(head), ...rest);
    } catch (e) {
      const parent = path.dirname(head);
      if (parent === head) return path.resolve(p);
      rest.unshift(path.basename(head));
      head = parent;
    }
  }
}

// Whether `rel`, resolved from `dir`, names something strictly inside `dir`.
function staysInside(dir, rel) {
  const root = realResolve(dir);
  return realResolve(path.resolve(dir, rel)).startsWith(root + path.sep);
}

const RUN_NAME = /^amspirit\/([^/\\]+)$/;

// Why `name` cannot name a Run written by /run, or null if it can: a Run is
// `amspirit/<version>`, `<version>` a single path segment without `..`, and
// the Run folder stays inside the PictureBank.
function runNameError(picturesDir, name) {
  if (typeof name !== 'string') return 'the Run name is required';
  const m = RUN_NAME.exec(name);
  if (!m) return 'a Run name is amspirit/<version>, <version> without a path separator';
  if (m[1] === '.' || m[1].includes('..') || m[1].includes('\0')) return 'a Run version cannot hold ".."';
  if (!staysInside(picturesDir, name)) return 'the Run folder would leave the PictureBank';
  return null;
}

module.exports = { staysInside, runNameError };
