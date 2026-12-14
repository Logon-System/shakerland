// Writes a file aside then renames it: a reader never sees it half-written,
// and a write that fails midway leaves no truncated file behind. The aside
// name is unique, so two writers of one file never share it.

const crypto = require('crypto');
const fs = require('fs');

function writeFileAtomic(file, data) {
  const tmp = `${file}.${process.pid}.${crypto.randomUUID()}.tmp`;
  try {
    fs.writeFileSync(tmp, data);
    fs.renameSync(tmp, file);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
}

module.exports = { writeFileAtomic };
