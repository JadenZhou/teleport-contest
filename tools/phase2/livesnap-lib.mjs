// livesnap-lib.mjs -- checks a Livesnap record against the schema and
// compares two records by FIELDS.md's rules.
import { readFileSync, readdirSync } from 'node:fs';
import '../../phase2-adapter.mjs'; // reads the schema
const { check_against_schema } = await import( '../../js/livesnap_schema.js');
export const validate = bundle => check_against_schema(bundle)[0];

const IGNORED = new Set(['generation', 'gameId', 'producer', 'integrity', 'meta', 'inputSequence', 'turnSequence']);
const trimRows = s => s.split('\n').map(r => r.trimEnd()).join('\n');
// The comparable form of a record's game.  withPresentation: for comparing
// two of our own exports.
export function semantic(record, withPresentation = false) {
    const g = structuredClone(check_against_schema(record.game)[1]);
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

function moduleFiles(dir, prefix = '') {
    return Object.fromEntries(readdirSync(new URL(dir), { withFileTypes: true }).flatMap(e => {
        const name = prefix + e.name, url = new URL(e.name, dir);
        if (e.isDirectory()) return Object.entries(moduleFiles(new URL(`${url}/`), `${name}/`));
        return e.name.endsWith('.mjs') || name === 'module.json' ? [[name, readFileSync(url, 'utf8')]] : [];
    }));
}
// A configured module whose files may be given as a directory of phase2/.
export const withFiles = ({ id, entry, files, source = `extensions/${id}/` }) =>
    ({ id, entry, files: files ?? moduleFiles(new URL(`../../phase2/${source}`, import.meta.url)) });
