// livesnap_schema.js -- is a Livesnap record well formed, and does it fit the
// configuration it is to be run with?
//
// importLivesnap() calls, in this order, before any game is started:
//   validate_record()  format, the three top-level members, size, the published
//                     JSON Schema, the levels the manifest names, the
//                     extensions it requires, the modules and their state
//   check_config_against_record()
//                     seed, datetime, tzOffset, nethackrc and the like equal
//                     to the record's, and every module it was played with
//                     present, in the same order and with the same bytes
// What needs the engine's tables is refused later, while livesnap_import.js
// rebuilds the game: an entity that is missing or defined twice, a name the
// ruleset lacks, a module that installs other types than the record lists.
//
// The export uses the same schema walk to leave defaults out of a record.
import { format } from './livesnap_format.js';

const { schema } = format;
const SIZE_LIMIT = 32 * 1024 * 1024;

const typeOf = v => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// The extension of the global part that names the enabled modules, holds what
// each has stored, and lists the types they add.
export const MODULES = 'ai.mazesofmenace.phase2.modules.v1';

// The schema lists only the ruleset's own types.  A module's type ("mod:...")
// fits wherever the native type it is `like` does, and an added artifact
// wherever any artifact does: a Map from each added key to such a native one.
function native_stand_ins(bundle) {
    const added = bundle?.parts?.global?.extensions?.[MODULES] ?? {};
    const anyArtifact = schema.$defs.enum_artifact.enum[0];
    const list = k => (Array.isArray(added[k]) ? added[k] : []);
    return new Map([
        ...[...list('objectTypes'), ...list('monsterTypes')].map(t => [t?.key, t?.like]),
        ...list('artifactTypes').map(t => [t?.key, anyArtifact]),
    ]);
}

// The schema node a "#/..." reference names
const resolve = ref => ref.split('/').slice(1)
    .reduce((node, k) => node[k.replace(/~1/g, '/').replace(/~0/g, '~')], schema);

// Checks a record's game.  Returns [errors, game]: the game with every default
// written out, or left out if `omitDefaults`, as a writer should.
export function check_against_schema(bundle, omitDefaults = false) {
    const natives = native_stand_ins(bundle), native = k => natives.get(k) ?? k;

    // Checks value v against schema node s, and returns [errors, v] likewise.
    // It knows the keywords that the published schema uses.
    function visit(s, v, path) {
        if (s === true || !s)
            return [[], v];
        if (s.$ref)
            return visit(resolve(s.$ref), v, path);
        if (s.oneOf || s.anyOf) {
            const best = best_alternative(s.oneOf ?? s.anyOf, v, path);
            if (!s.properties || best[0].length)
                return best;
            v = best[1];
        }
        const errors = [], bad = m => errors.push(`${path}: ${m}`);
        const type = typeOf(v), wanted = s.type && [].concat(s.type);
        if (s.const !== undefined && !equal(s.const, native(v)))
            bad(`const ${JSON.stringify(s.const)}, not ${JSON.stringify(v)}`);
        if (s.enum && !s.enum.some(e => equal(e, native(v))))
            bad(`${JSON.stringify(v)} is not in the enum`);
        if (wanted && !wanted.includes(type) && !(wanted.includes('number') && type === 'integer')) {
            bad(`${type}, not ${wanted}`);
            return [errors, v];
        }
        if (v < s.minimum)
            bad(`${v} < ${s.minimum}`);
        if (v > s.maximum)
            bad(`${v} > ${s.maximum}`);
        if (s.pattern && type === 'string' && !new RegExp(s.pattern, 'u').test(v))
            bad(`${JSON.stringify(v)} !~ ${s.pattern}`);
        // a member's errors are ours; its value is the completed one
        const member = (node, value, where) => {
            const [more, completed] = visit(node, value, where);
            errors.push(...more);
            return completed;
        };
        if (type === 'array') {
            if (s.minItems > v.length || s.maxItems < v.length)
                bad(`${v.length} items`);
            v = v.map((x, i) => member(s.prefixItems?.[i] ?? s.items, x, `${path}[${i}]`));
            if (s.uniqueItems && new Set(v.map(x => JSON.stringify(x))).size !== v.length)
                bad('repeated items');
        }
        if (type === 'object')
            v = visit_object(s, v, path, bad, member);
        return [errors, v];
    }

    function visit_object(s, v, path, bad, member) {
        const out = {};
        for (const k of s.required ?? [])
            if (!(k in v))
                bad(`lacks ${k}`);
        for (const k in v) {
            const known = s.properties?.[native(k)];
            if (!known && s.additionalProperties === false)
                bad(`has unknown ${k}`);
            if (s.propertyNames)
                member(s.propertyNames, native(k), `${path}/${k}(name)`);
            out[k] = member(known ?? s.additionalProperties, v[k], `${path}/${k}`);
        }
        for (const [k, p] of Object.entries(s.properties ?? {})) {
            const byDefault = p.default ?? (p['x-livesnap-default'] ? null : undefined);
            if (byDefault === undefined)
                continue;
            if (!omitDefaults && !(k in out))
                out[k] = structuredClone(byDefault);
            else if (omitDefaults && equal(out[k], byDefault))
                delete out[k];
        }
        return out;
    }

    // The result for the alternative with the fewest errors.  Only those whose
    // fixed fields (format, kind) agree with v are tried, if any do.
    function best_alternative(alternatives, v, path) {
        const agrees = alternative => Object.entries((alternative.$ref ? resolve(alternative.$ref) : alternative).properties ?? {})
            .every(([k, p]) => p.const === undefined || !v || !(k in v) || equal(p.const, native(v[k])));
        const likely = alternatives.filter(agrees);
        let best = null;
        for (const alternative of likely.length ? likely : alternatives) {
            const result = visit(alternative, v, path);
            if (!best || result[0].length < best[0].length)
                best = result;
            if (!best[0].length)
                break;
        }
        return best;
    }

    return visit({ $ref: '#/$defs/bundle' }, bundle, '');
}

// The extensions a record's parts carry, for its manifest to require.
export const extensions_used_by = parts =>
    [...new Set(Object.values(parts).flatMap(p => Object.keys(p.extensions ?? {})))].sort();

// The `config` of a record: the launch settings without the history limit.
export function record_config(c) {
    const config = { seed: c.seed, datetime: c.datetime, tzOffset: c.tzOffset ?? 0, nethackrc: c.nethackrc };
    for (const k of ['unix_username', 'configfile_path'])
        if (c[k] !== undefined)
            config[k] = c[k];
    if (c.jsModules?.length)
        config.jsModules = c.jsModules;
    return config;
}

function refuse_record(why) {
    throw new Error(`importLivesnap: ${why}`);
}

// The record with its game's defaults written out; throws if it is malformed.
export function validate_record(record) {
    if (record?.format !== 'mazes-phase2-session-3')
        refuse_record('not a mazes-phase2-session-3 record');
    if (!record.config || !record.game || typeof record.settings?.historyEnabled !== 'boolean')
        refuse_record('the record lacks config, settings or game');
    if (JSON.stringify(record).length > SIZE_LIMIT)
        refuse_record('the record is over 32 MiB');
    const [problems, game] = check_against_schema(record.game);
    if (problems.length)
        refuse_record(`malformed game: ${problems.slice(0, 3).join('; ')}`);

    const { parts, manifest: { levels, currentLevel, requirements: required } } = game;
    if (levels.some(l => parts[l.part.partId]?.levelId !== l.levelId) || !levels.some(l => l.levelId === currentLevel))
        refuse_record('the manifest names a level the record lacks');
    if (String(required) !== String(extensions_used_by(parts)))
        refuse_record("the manifest's requirements are not the extensions the record carries");

    // The extension is there exactly when a module is enabled, and has a state
    // for each enabled one.  (Lists of ids are compared as strings.)
    const extension = parts.global.extensions[MODULES];
    const { modules = [], moduleState = {} } = extension ?? {};
    const ids = list => list.map(m => m.id), enabled = ids(modules);
    if ((extension && !enabled.length) || String(enabled) !== String(ids(record.config.jsModules ?? [])))
        refuse_record("the record's own config and its game name different modules");
    if (String(Object.keys(moduleState).sort()) !== String(enabled.sort())
        || Object.values(moduleState).some(s => s.__host_enabled !== true))
        refuse_record("its modules' state is not of those modules");
    return { ...record, game };
}

// The configuration to run a record with: the one given, which may add only a
// history limit and modules that stay disabled, or else the record's own.
export function check_config_against_record(record, config) {
    if (!config)
        return record.config;
    const ours = record_config(config), theirs = record_config(record.config);
    for (const k of new Set([...Object.keys(ours), ...Object.keys(theirs)]))
        if (k !== 'jsModules' && ours[k] !== theirs[k])
            refuse_record(`config.${k} differs from the record's`);
    let from = 0;       // each module must stand after the one before it
    for (const { id, entry, files } of theirs.jsModules ?? []) {
        const at = (config.jsModules ?? []).findIndex((m, i) => i >= from && m.id === id);
        const mine = config.jsModules?.[at];
        if (at < 0 || mine.entry !== entry || !same_files(mine.files, files))
            refuse_record(`module '${id}' is missing, out of order or different in config.jsModules`);
        from = at + 1;
    }
    return config;
}

function same_files(a, b) {
    const names = Object.keys(a);
    return names.length === Object.keys(b).length && names.every(k => a[k] === b[k]);
}
