// livesnap_format.js -- the published tables of the Livesnap format, which
// phase2-adapter.mjs reads from phase2/state/ and puts here before any module
// that uses them is loaded: `registry` names the ruleset's objects, monsters,
// traps, ... by key and `schema` is the record's JSON Schema.
export const format = { registry: null, schema: null };
