// Menu-state dependencies between Tests. A Test may declare, in the Test
// data, the Tests of its module that must run before it (`after`), when
// its screens depend on the SHAKER menu state those Tests leave.

// The problems of the `after` fields of the Test data, as messages; empty
// when every entry names another Test of the same module and no cycle forms.
function afterErrors(testData) {
  const byId = new Map(testData.map((t) => [t.id, t]));
  const errors = [];
  for (const t of testData) {
    if (t.after === undefined) continue;
    if (!Array.isArray(t.after) || !t.after.every((id) => typeof id === 'string')) {
      errors.push(`${t.id}: after must be a list of Test ids`);
      continue;
    }
    for (const id of t.after) {
      const dep = byId.get(id);
      if (!dep) errors.push(`${t.id}: after names unknown Test ${id}`);
      else if (dep.module !== t.module) errors.push(`${t.id}: after names ${id}, a Test of module ${dep.module}`);
    }
  }

  // Cycles: depth-first walk, reporting each cycle once by its first Test met.
  const state = new Map(); // id -> 'visiting' | 'done'
  const visit = (id, trail) => {
    if (state.get(id) === 'done') return;
    if (state.get(id) === 'visiting') {
      errors.push(`after forms a cycle: ${[...trail.slice(trail.indexOf(id)), id].join(' -> ')}`);
      return;
    }
    state.set(id, 'visiting');
    const deps = Array.isArray(byId.get(id).after) ? byId.get(id).after : [];
    for (const dep of deps) if (byId.has(dep)) visit(dep, [...trail, id]);
    state.set(id, 'done');
  };
  for (const t of testData) visit(t.id, []);
  return errors;
}

// The Tests to play before `id`, dependencies of dependencies first, each
// once. Throws on Test data that fails afterErrors.
function dependenciesOf(testData, id) {
  const errors = afterErrors(testData);
  if (errors.length) throw new Error(`invalid Test data: ${errors.join('; ')}`);
  const byId = new Map(testData.map((t) => [t.id, t]));
  const order = [];
  const add = (depId) => {
    if (order.includes(depId)) return;
    for (const d of byId.get(depId).after || []) add(d);
    order.push(depId);
  };
  for (const d of byId.get(id).after || []) add(d);
  return order;
}

module.exports = { afterErrors, dependenciesOf };
