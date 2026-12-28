#!/usr/bin/env node
// undo-check.mjs -- undo/redo and session-isolation checks, without C.
//   node tools/phase2/undo-check.mjs [--keys N] [--every N] [--hash 1] <session.json ...>
// For each session, all in one process:
//   1. play it plainly, twice (a second game in the process must be the same);
//   2. play it with detours: undo n moves and redo them, or undo n moves and
//      type them again; every later observation must equal the plain one.
import { readFileSync } from 'node:fs';
import { createSession } from '../../phase2-adapter.mjs';
import { InMemoryStorage } from '../../js/storage.js';
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : Number(args.splice(i, 2)[1]); };
const maxKeys = opt('--keys', 150), every = opt('--every', 12);
// --hash 1: the sessions never cancel a # prompt, so they may contain one
const hash = opt('--hash', 0);
const pic = o => JSON.stringify([o.phase, o.turn, o.screen, o.rng, o.animationFrames]);
const still = o => JSON.stringify([o.phase, o.turn, o.screen, [], []]);
// The first thing that differs between two observations, for the report.
function why(a, b) {
    const text = o => o.screen.cells.map(r => r.map(c => c.ch).join('').trimEnd());
    if (a.phase !== b.phase || a.turn !== b.turn) return `${a.phase}/${a.turn} should be ${b.phase}/${b.turn}`;
    const r = b.rng.findIndex((x, i) => x !== a.rng[i]);
    if (r >= 0 || a.rng.length !== b.rng.length) return `rng ${r}: ${a.rng[r]} should be ${b.rng[r]}`;
    const y = text(a).findIndex((l, i) => l !== text(b)[i]);
    return y < 0 ? 'colors, cursor or frames' : `row ${y}\n    got  ${text(a)[y]}\n    want ${text(b)[y]}`;
}
let failures = 0, undos = 0; const times = [];

async function play(config, keys) {
    const { session, observation } = await createSession(config, { storage: new InMemoryStorage() });
    const seen = [observation];
    for (const k of keys) seen.push(await session.step(k));
    const stop = session.stopError; await session.close();
    return { seen, stop };
}
for (const file of args) {
    const seg = JSON.parse(readFileSync(file)).segments[0];
    const { steps, moves, ...config } = seg;
    const keys = [...moves].slice(0, maxKeys), name = file.split('/').pop().slice(0, 40);
    const fail = m => { failures++; console.log(`FAIL ${name}: ${m}`); };
    const { seen, stop } = await play(config, keys);
    const again = await play(config, keys);
    const leak = seen.findIndex((o, i) => pic(o) !== pic(again.seen[i]));
    if (leak >= 0) fail(`second game in this process differs at key ${leak}`);

    // boundaries: indexes into `seen` where a move ends; cancelled # prompts
    // join the move before, so skip sessions' keys that contain one
    const at = seen.flatMap((o, i) => o.phase === 'command' ? [i] : []);
    const { session } = await createSession(config, { storage: new InMemoryStorage() });
    let seed = config.seed, bad = false;
    const rand = n => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
    const feed = async (s) => { let o; for (const k of s) o = await session.step(k); return o; };
    for (let i = 0, b = -1; i <= keys.length && !bad; i++) {
        if (i) {
            const o = await session.step(keys[i - 1]);
            // the final disclosure rightly reports the undo conduct
            if (undos && o.screen.cells.some(r => /You (have )?used undo/.test(r.map(c => c.ch).join('')))) break;
            if (pic(o) !== pic(seen[i])) { fail(`key ${i} ${JSON.stringify(keys[i - 1])} differs after ${undos} undos: ${why(o, seen[i])}`); bad = true; break; }
        }
        if (at[b + 1] !== i) continue;
        b++;
        if (stop || rand(every) || b < 1 || (!hash && keys.slice(at[0], i).join('').includes('#'))) continue;
        const n = 1 + rand(Math.min(b, 100)), t = performance.now(); undos++;
        const pad = /number_pad:[1-4]/.test(config.nethackrc) ? 'n' : '';
        let o = await feed(rand(2) ? `${pad}${n}\x1a` : `#undo ${n}\n`);
        times.push(performance.now() - t);
        if (still(o) !== still(seen[at[b - n]]) || o.rng.length) { fail(`undo ${n} at key ${i}: ${why(o, seen[at[b - n]])}`); bad = true; break; }
        if (rand(2)) {
            o = await feed(`#redo ${n}\n`);
            if (still(o) !== still(seen[i]) || o.rng.length) { fail(`redo ${n} at key ${i}: ${why(o, seen[i])}`); bad = true; }
        } else for (let j = at[b - n] + 1; j <= i && !bad; j++) {
            o = await session.step(keys[j - 1]);
            if (pic(o) !== pic(seen[j])) { fail(`retyping key ${j} after undo ${n}: ${why(o, seen[j])}`); bad = true; }
        }
    }
    await session.close();
}
times.sort((a, b) => a - b);
console.log(`${args.length} sessions, ${undos} undos, ${failures} failures; undo ms median ${times[times.length >> 1]?.toFixed(1)} p95 ${times[times.length * .95 | 0]?.toFixed(1)}`);
process.exitCode = failures ? 1 : 0;
