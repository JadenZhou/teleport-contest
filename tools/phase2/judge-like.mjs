#!/usr/bin/env node
// judge-like.mjs -- play recordings the way the Phase II judge does: through
// phase2-adapter.mjs, one session after another in this one process, cells,
// cursor and animation frames compared strictly.
//   node --max-old-space-size=768 tools/phase2/judge-like.mjs [--tree DIR] <recorded.json ...>
import { readFileSync } from 'node:fs';
import { decodeScreen, renderCell } from '../../frozen/screen-decode.mjs';
import { InMemoryStorage } from '../../js/storage.js';
const args = process.argv.slice(2);
const tree = args[0] === '--tree' ? args.splice(0, 2)[1] : new URL('../..', import.meta.url).pathname;
const { createSession } = await import(`${tree}/phase2-adapter.mjs`);
const cellsOf = s => decodeScreen(s).map(row => row.map(c => `${renderCell(c)}|${c.color === 8 ? 'default' : c.color}|${c.attr}`));
// the recordings write dark gray (8) and no color alike
const ours = o => o.cells.map(row => row.map(c => `${c.ch}|${c.color === 8 ? 'default' : c.color}|${c.attr}`));
const same = (o, want, cursor) => {
    const a = ours(o), b = cellsOf(want);
    for (let y = 0; y < 24; y++)
        for (let x = 0; x < 80; x++)
            if (a[y][x] !== b[y][x]) return `(${x},${y}) ${JSON.stringify(a[y][x])} for ${JSON.stringify(b[y][x])}`;
    return cursor && (o.cursor.col !== cursor[0] || o.cursor.row !== cursor[1])
        ? `cursor ${o.cursor.col},${o.cursor.row} for ${cursor[0]},${cursor[1]}` : '';
};
let pass = 0, screens = 0, good = 0, peak = 0, slow = 0;
for (const f of args) {
    const doc = JSON.parse(readFileSync(f)), storage = new InMemoryStorage();
    let first = '', t = performance.now();
    for (const [n, { steps, moves, ...config }] of doc.segments.entries()) {
        let session, o;
        try { ({ session, observation: o } = await createSession(config, { storage })); }
        catch (e) { first ||= `seg ${n}: ${e.message}`; continue; }
        const keys = [...moves];
        for (let i = 0; i < steps.length; i++) {
            if (i) o = await session.step(keys[i - 1]);
            screens++;
            const bad = same(o.screen, steps[i].screen, steps[i].cursor);
            const frames = steps[i].animation_frames ?? steps[i].animFrames;
            if (bad) first ||= `seg ${n} step ${i}/${steps.length} after ${JSON.stringify(keys.slice(Math.max(0, i - 6), i).join(''))}: ${bad}${session.stopError ? ` STOP ${session.stopError.message}` : ''}`;
            else if (frames && frames.length !== o.animationFrames.length) first ||= `seg ${n} step ${i}: ${o.animationFrames.length} frames for ${frames.length}`;
            else good++;
        }
        await session.close();
    }
    t = performance.now() - t; slow = Math.max(slow, t);
    const mb = process.memoryUsage().rss / 2 ** 20; peak = Math.max(peak, mb);
    if (!first) pass++;
    console.log(`${first ? 'MISS' : 'ok  '} ${f.split('/').pop()} ${(t / 1000).toFixed(1)}s ${mb.toFixed(0)}MB ${first}`.slice(0, 260));
}
console.log(`== ${pass}/${args.length} sessions, ${good}/${screens} screens, peak ${peak.toFixed(0)} MB, slowest ${(slow / 1000).toFixed(1)}s`);
