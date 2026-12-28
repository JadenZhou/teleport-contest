#!/usr/bin/env node
// livesnap-diff.mjs -- plays the worked example to each moment it marks,
// exports the game, and lists the differences from the reference record.
//   node tools/phase2/livesnap-diff.mjs [--max N] [--segment N]
import { readFileSync } from 'node:fs';
import { createSession, importLivesnap } from '../../phase2-adapter.mjs';
import { validate, semantic, differences, memoryStorage, withFiles } from './livesnap-lib.mjs';
const arg = (name, d) => { const i = process.argv.indexOf(name); return i < 0 ? d : Number(process.argv[i + 1]); };
const max = arg('--max', 40), only = arg('--segment', 0);
const dir = new URL('../../phase2/example/', import.meta.url);
const load = f => JSON.parse(readFileSync(new URL(f, dir)));
const ex = load('session.json');
let boundary = 0;
for (const [i, seg] of ex.segments.entries()) {
    const marks = ex.checkpoints ?? [];
    const rec = seg.load && load(seg.load.record);
    if (only && only !== i + 1) { boundary += seg.keys.length + (i ? 1 : 0); continue; }
    const { session } = rec ? await importLivesnap(rec, rec.config, { storage: memoryStorage() })
        : await createSession({ ...seg.config, ...(seg.config.jsModules && { jsModules: seg.config.jsModules.map(withFiles) }) }, { storage: memoryStorage() });
    if (i) boundary++; // its first screen
    for (const k of ['', ...seg.keys]) {
        if (k) { await session.step(k); boundary++; }
        const mark = marks.find(m => m.boundary === boundary);
        if (!mark) continue;
        const name = mark.record ?? mark.export ?? Object.values(mark).find(v => /json$/.test(v)) ?? 'base.livesnap.json';
        const ours = await session.exportLivesnap(), errors = validate(ours.game);
        const list = differences(semantic(ours), semantic(load(name)));
        console.log(`boundary ${boundary}, ${name}: ${errors.length} schema errors, ${list.length} differences (ours | reference)`);
        for (const l of [...errors.slice(0, max), ...list.slice(0, max)]) console.log('  ' + l);
    }
    if (session.stopError) console.log(`stopped: ${session.stopError.message}`);
    await session.close();
}
