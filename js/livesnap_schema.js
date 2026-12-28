// livesnap_schema.js -- checks a Livesnap record's game against the published
// schema and fills in the defaults its writer left out.
import { format } from './livesnap_format.js';

const { schema } = format;
const typeOf = v => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// The types a game's modules add ("mod:...") fit wherever the native type each
// is `like` does, and an added artifact wherever any artifact does.
export const MODULES = 'ai.mazesofmenace.phase2.modules.v1';
function stand_ins(bundle) {
    const added = bundle?.parts?.global?.extensions?.[MODULES] ?? {}, artifact = schema.$defs.enum_artifact.enum[0];
    const list = k => (Array.isArray(added[k]) ? added[k] : []);
    return new Map([...['objectTypes', 'monsterTypes'].flatMap(k => list(k).map(t => [t?.key, t?.like])),
        ...list('artifactTypes').map(t => [t?.key, artifact])]);
}

// [what is wrong with a record's game, the game with every default written
// out, or with `elide` left out as a writer should]
export function check_bundle(bundle, elide = false) {
    const natives = stand_ins(bundle), native = k => natives.get(k) ?? k;

    // Checks v against schema node s.  Returns [errors, v with defaults filled in or dropped].
    function visit(s, v, path) {
        if (s === true || !s) return [[], v];
        if (s.$ref) {
            const to = s.$ref.split('/').slice(1).reduce((n, k) => n[k.replace(/~1/g, '/').replace(/~0/g, '~')], schema);
            return visit(to, v, path);
        }
        const arms = s.oneOf ?? s.anyOf;
        if (arms) {
            // try only the arms whose fixed fields (format, kind) agree with v
            const deref = a => (a.$ref ? schema.$defs[a.$ref.split('/').pop()] : a);
            const fits = arms.filter(a => Object.entries(deref(a).properties ?? {}).every(([k, p]) => p.const === undefined || !v || !(k in v) || equal(p.const, native(v[k]))));
            let best = null;
            for (const arm of fits.length ? fits : arms) {
                const r = visit(arm, v, path);
                if (!best || r[0].length < best[0].length) best = r;
                if (!r[0].length) break;
            }
            if (!s.properties) return best;
            if (best[0].length) return best;
            v = best[1];
        }
        const errs = [], bad = m => errs.push(`${path}: ${m}`);
        if (s.const !== undefined && !equal(s.const, native(v))) bad(`const ${JSON.stringify(s.const)}, not ${JSON.stringify(v)}`);
        if (s.enum && !s.enum.some(e => equal(e, native(v)))) bad(`${JSON.stringify(v)} is not in the enum`);
        const t = typeOf(v), want = s.type && [].concat(s.type);
        if (want && !want.includes(t) && !(want.includes('number') && t === 'integer')) return [[...errs, `${path}: ${t}, not ${want}`], v];
        if (s.minimum !== undefined && v < s.minimum) bad(`${v} < ${s.minimum}`);
        if (s.maximum !== undefined && v > s.maximum) bad(`${v} > ${s.maximum}`);
        if (s.pattern && t === 'string' && !new RegExp(s.pattern, 'u').test(v)) bad(`${JSON.stringify(v)} !~ ${s.pattern}`);
        if (t === 'array') {
            if (s.minItems > v.length || s.maxItems < v.length) bad(`${v.length} items`);
            if (s.items || s.prefixItems) v = v.map((x, i) => { const [e, y] = visit(s.prefixItems?.[i] ?? s.items, x, `${path}[${i}]`); errs.push(...e); return y; });
            if (s.uniqueItems && new Set(v.map(x => JSON.stringify(x))).size !== v.length) bad('repeated items');
        }
        if (t === 'object') {
            for (const k of s.required ?? []) if (!(k in v)) bad(`lacks ${k}`);
            const out = {};
            for (const k in v) {
                const [e, y] = visit(s.properties?.[native(k)] ?? s.additionalProperties, v[k], `${path}/${k}`);
                if (!s.properties?.[native(k)] && s.additionalProperties === false) bad(`has unknown ${k}`);
                if (s.propertyNames) errs.push(...visit(s.propertyNames, native(k), `${path}/${k}(name)`)[0]);
                errs.push(...e); out[k] = y;
            }
            for (const [k, p] of Object.entries(s.properties ?? {})) {
                const d = p.default ?? (p['x-livesnap-default'] ? null : undefined);
                if (d === undefined) continue;
                if (!elide && !(k in out)) out[k] = structuredClone(d);
                else if (elide && equal(out[k], d)) delete out[k];
            }
            v = out;
        }
        return [errs, v];
    }
    return visit({ $ref: '#/$defs/bundle' }, bundle, '');
}

// The extensions a record's parts carry, for its manifest to require.
export const requirements = parts => [...new Set(Object.values(parts).flatMap(p => Object.keys(p.extensions ?? {})))].sort();
