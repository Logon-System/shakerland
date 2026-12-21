// The Arch versions of the arch list (data/archs.json) as the results page
// names them. Loaded by the page as a classic script, and by Node for the
// tests.

// The key of an Arch version, in the URL and in the selection.
function archKey(a) {
  return a.id + '_' + a.version;
}

// The Arch versions checked when the URL names none: those the arch list
// marks defaultChecked.
function defaultArchKeys(archs) {
  return archs.filter(a => a.defaultChecked).map(archKey);
}

if (typeof module !== 'undefined') module.exports = { archKey, defaultArchKeys };
