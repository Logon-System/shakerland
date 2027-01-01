// The Reference of the /run server tests, "<arch>/<version>": the first emulator
// of data/archs.json with PNG screenshots, so that a new version of an Arch in
// the list does not break them.

const archs = require('../data/archs.json');

const arch = archs.find((a) => a.isEmulator && (a.imageFormat || 'png') === 'png');

module.exports = { REFERENCE: `${arch.id}/${arch.version}` };
