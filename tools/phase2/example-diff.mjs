#!/usr/bin/env node
// example-diff.mjs -- the worked example, reported in full instead of
// stopping at the first failure like phase2/run-example.mjs.
//   node tools/phase2/example-diff.mjs [--show N]   (N screens side by side)
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
const P2 = new URL('../../phase2/', import.meta.url).pathname;
const { createSession, importLivesnap } = await import('../../phase2-adapter.mjs');
const show = Number(process.argv[process.argv.indexOf('--show') + 1]) || 0;
const ex = JSON.parse(readFileSync(join(P2, 'example/session.json')));

function moduleFiles(dir, prefix = '') {
    const files = {};
    for (const e of readdirSync(dir, { withFileTypes: true })) {
        if (e.isDirectory()) Object.assign(files, moduleFiles(join(dir, e.name), `${prefix}${e.name}/`));
        else if (e.name.endsWith('.mjs') || prefix + e.name === 'module.json')
            files[prefix + e.name] = readFileSync(join(dir, e.name), 'utf8');
    }
    return files;
}
export function memoryStorage() {
    const m = new Map();
    return { getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); },
             removeItem: k => { m.delete(k); }, key: i => [...m.keys()][i] ?? null,
             get length() { return m.size; } };
}
const text = s => s.cells.map(r => r.map(c => c.ch).join('').trimEnd());
const same = (a, b) => JSON.stringify(a.cursor) === JSON.stringify(b.cursor)
    && a.cells.every((r, y) => {
        const v = r.map(c => c.ch).join('').search(/Version \d/);
        const n = v < 0 ? 80 : v;
        return r.every((c, x) => x >= n || ['ch', 'color', 'attr'].every(k => c[k] === b.cells[y][x][k]));
    });

let at = 0, rngAt = 0, shown = 0;
for (const [i, seg] of ex.segments.entries()) {
    const rec = seg.load && JSON.parse(readFileSync(join(P2, 'example', seg.load.record)));
    let config = seg.config ?? rec.config;
    if (Array.isArray(config?.jsModules))
        config = { ...config, jsModules: config.jsModules.map(m => m.files ? m
            : { id: m.id, entry: m.entry, files: moduleFiles(join(P2, m.source)) }) };
    let opened;
    try {
        opened = rec ? await importLivesnap(rec, config, { storage: memoryStorage() })
                     : await createSession(config, { storage: memoryStorage() });
    } catch (e) { console.log(`segment ${i + 1}: did not open: ${e.message}`); break; }
    let ok = 0, n = 0, rngOk = 0, rngN = 0, first = null;
    const check = (obs, key) => {
        for (const c of obs.rng) { rngN++; if (c === ex.reference.rng[rngAt++]) rngOk++; }
        for (const s of [...obs.animationFrames, obs.screen]) {
            const want = ex.reference.screens[at++]; n++;
            if (want && same(s, want)) { ok++; continue; }
            first ??= `screen ${at - 1} key ${JSON.stringify(key)}`;
            if (want && shown++ < show) {
                const a = text(s), b = text(want);
                console.log(`--- screen ${at - 1} key ${JSON.stringify(key)} cursor ${JSON.stringify(s.cursor)} want ${JSON.stringify(want.cursor)}`);
                a.forEach((l, y) => {
                    if (l !== b[y]) console.log(`${y} js ${l}\n${y} c  ${b[y]}`);
                    else for (let x = 0; x < 80; x++) {
                        const p = s.cells[y][x], q = want.cells[y][x];
                        if (p.color !== q.color || p.attr !== q.attr) { console.log(`${y},${x} '${p.ch}' js ${p.color}/${p.attr} c ${q.color}/${q.attr}`); break; }
                    }
                });
            }
        }
    };
    check(opened.observation, null);
    for (const k of seg.keys) check(await opened.session.step(k), k);
    const stop = opened.session.stopError;
    await opened.session.close();
    console.log(`segment ${i + 1}: screens ${ok}/${n}, rng ${rngOk}/${rngN}, first mismatch: ${first}${stop ? `; stopped: ${stop.message}` : ''}`);
}
console.log(`reference: ${ex.reference.screens.length} screens, ${ex.reference.rng.length} rng`);
