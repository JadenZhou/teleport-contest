#!/usr/bin/env node
// undo-bench.mjs -- time undo the way phase2/UNDO.md's performance points do.
//   node tools/phase2/undo-bench.mjs [--warm N] [--moves N] [--rounds N] <session.json ...>
// Each session's keys give the starting position.  Then: N warmup ^R moves;
// each round plays `moves` ^R moves (capture), takes them all back with one
// counted ^Z (restore) and redoes them with "#redo N", checking the screens.
import { readFileSync } from 'node:fs';
import { createSession } from '../../phase2-adapter.mjs';
import { InMemoryStorage } from '../../js/storage.js';
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : Number(args.splice(i, 2)[1]); };
const warm = opt('--warm', 30), moves = opt('--moves', 40), rounds = opt('--rounds', 10), keep = opt('--keys', 150);
const REDRAW = '\x12', UNDO = '\x1a';
const at = (v, p) => [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * p))].toFixed(2);
const MB = () => process.memoryUsage().rss / 2 ** 20;
for (const file of args) {
    const { steps, moves: typed, ...config } = JSON.parse(readFileSync(file)).segments[0];
    const { session } = await createSession(config, { storage: new InMemoryStorage() });
    let last;
    const feed = async s => { for (const k of s) last = await session.step(k); };
    const seen = () => JSON.stringify([last.screen, last.turn]);
    const timed = async (list, s) => { const t = performance.now(); await feed(s); list.push(performance.now() - t); };
    for (const k of [...typed].slice(0, keep)) await feed(k);
    while (last.phase !== 'command' && last.phase !== 'terminal') await feed('\x1b');
    const before = MB(), capture = [], restore = [], redo = [];
    await feed(REDRAW.repeat(warm));
    let wrong = 0;
    for (let r = 0; r < rounds; r++) {
        // begin each round at another distance from the last checkpoint
        await feed(REDRAW.repeat(1 + r * 7 % 25));
        const start = seen();
        for (let i = 0; i < moves; i++) await timed(capture, REDRAW);
        const end = seen();
        await timed(restore, moves + UNDO);
        if (seen() !== start) wrong++;
        await timed(redo, `#redo ${moves}\n`);
        if (seen() !== end) wrong++;
    }
    console.log(`${file.split('/').pop().slice(0, 34).padEnd(34)} capture p50 ${at(capture, .5)} p95 ${at(capture, .95)} | restore p50 ${at(restore, .5)} p95 ${at(restore, .95)} | redo p95 ${at(redo, .95)} ms | +${(MB() - before).toFixed(0)} MB, ${wrong} wrong`);
    await session.close();
}
