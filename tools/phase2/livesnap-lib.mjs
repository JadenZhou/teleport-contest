// livesnap-lib.mjs -- checks a Livesnap record against the schema and
// compares two records by FIELDS.md's rules.
import { readFileSync } from 'node:fs';
const schema = JSON.parse(readFileSync(new URL('../../phase2/state/livesnap.schema.json', import.meta.url)));
const typeOf = v => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Checks v against schema node s.  Returns [errors, v with defaults filled in].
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
        const fits = arms.filter(a => Object.entries(deref(a).properties ?? {}).every(([k, p]) => p.const === undefined || !v || !(k in v) || equal(p.const, v[k])));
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
    if (s.const !== undefined && !equal(s.const, v)) bad(`const ${JSON.stringify(s.const)}, not ${JSON.stringify(v)}`);
    if (s.enum && !s.enum.some(e => equal(e, v))) bad(`${JSON.stringify(v)} is not in the enum`);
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
            const [e, y] = visit(s.properties?.[k] ?? s.additionalProperties, v[k], `${path}/${k}`);
            if (!s.properties?.[k] && s.additionalProperties === false) bad(`has unknown ${k}`);
            if (s.propertyNames) errs.push(...visit(s.propertyNames, k, `${path}/${k}(name)`)[0]);
            errs.push(...e); out[k] = y;
        }
        for (const [k, p] of Object.entries(s.properties ?? {})) {
            const d = p.default ?? (p['x-livesnap-default'] ? null : undefined);
            if (!(k in out) && d !== undefined) out[k] = d;
        }
        v = out;
    }
    return [errs, v];
}
export const validate = bundle => visit({ $ref: '#/$defs/bundle' }, bundle, '')[0];

const IGNORED = new Set(['generation', 'gameId', 'producer', 'integrity', 'meta', 'inputSequence', 'turnSequence']);
const trimRows = s => s.split('\n').map(r => r.trimEnd()).join('\n');
// The comparable form of a record's game.  withPresentation: for comparing
// two of our own exports.
export function semantic(record, withPresentation = false) {
    const g = structuredClone(visit({ $ref: '#/$defs/bundle' }, record.game, '')[1]);
    const strip = o => { for (const k of IGNORED) delete o[k]; };
    strip(g); strip(g.manifest); strip(g.manifest.checkpoint);
    const G = g.parts.global;
    strip(G.identity); strip(G.time);
    delete g.manifest.presentation;
    if (!withPresentation) delete g.parts.presentation;
    g.manifest.levels.sort((a, b) => (a.levelId < b.levelId ? -1 : 1));
    const cc = G.commandContext;
    cc.heroMovesThisCycle = true;
    if (cc.monsterAlignmentCacheMove !== G.time.moves) { cc.monsterAlignmentCacheMove = '0'; cc.monsterAlignmentCacheSpecialLevel = null; }
    const eggs = G.knowledge.eggKnowledge;
    for (const k in eggs) if (!eggs[k]) delete eggs[k];
    for (const m of [...G.history.messages, G.history.pendingMessage]) if (m) m.text = trimRows(m.text);
    for (const id in g.parts) {
        const map = g.parts[id].map;
        if (!map) continue;
        for (const cols of [map.columns, map.memory])
            for (const k in cols) {
                if (k === 'lastSeenTerrain') cols[k] = cols[k].map(t => t ?? 'stone');
                const plain = v => v === null || v === false || v === 0 || v === 'stone' || v === 'unexplored' || v?.kind === 'unexplored';
                if (cols[k].every(plain)) delete cols[k];
            }
    }
    return { config: { tzOffset: 0, ...record.config }, settings: record.settings, game: g };
}
export function differences(a, b, path = '', out = []) {
    if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) {
        for (const k of new Set([...Object.keys(a), ...Object.keys(b)]))
            differences(a[k], b[k], `${path}/${k}`, out);
    } else if (a !== b) out.push(`${path}: ${JSON.stringify(a)?.slice(0, 90)} | ${JSON.stringify(b)?.slice(0, 90)}`);
    return out;
}
export function memoryStorage() {
    const m = new Map();
    return { getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); },
             key: i => [...m.keys()][i] ?? null, get length() { return m.size; } };
}
