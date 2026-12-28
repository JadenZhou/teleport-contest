#!/usr/bin/env node
// livesnap-check.mjs -- round trips at sampled command boundaries of
// recorded sessions: export, open the record in a fresh session, export
// again (must be the same), then both games play on for a while and must
// show the same screens and roll the same numbers.
//   node tools/phase2/livesnap-check.mjs [--every N] [--ahead K] [--export-only] [--jobs J] files...
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { createSession, importLivesnap } from '../../phase2-adapter.mjs';
import { validate, semantic, differences, memoryStorage } from './livesnap-lib.mjs';

const args = process.argv.slice(2), files = [], opt = { every: 60, ahead: 25, jobs: Math.min(4, availableParallelism()), max: 3 };
for (let i = 0; i < args.length; i++) {
    const name = args[i].replace(/^--/, '');
    if (name === 'export-only') opt.exportOnly = true;
    else if (args[i].startsWith('--')) opt[name] = Number(args[++i]);
    else files.push(args[i]);
}

async function play(keys, config, record) {
    const storage = memoryStorage();
    return record ? importLivesnap(record, config, { storage }) : createSession(config, { storage });
}
const view = o => JSON.stringify([o.phase, o.turn, o.screen, o.rng]);

// Two games never run at once: the engine has one game per process.  So the
// recording is played through first, noting what follows each boundary.
async function check(file) {
    const doc = JSON.parse(readFileSync(file)), seg = doc.segments[0];
    const config = Object.fromEntries(['seed', 'datetime', 'tzOffset', 'nethackrc', 'unix_username', 'configfile_path', 'jsModules']
        .flatMap(k => { const v = (seg.config ?? seg)[k] ?? doc[k]; return v === undefined ? [] : [[k, v]]; }));
    const keys = [...(seg.moves ?? seg.keys)];
    const { session } = await play(keys, config);
    const seen = [], marks = [], problems = [];
    let since = opt.every;
    for (const [i, key] of keys.entries()) {
        const obs = await session.step(key);
        seen.push(view(obs));
        if (session.stopError || obs.phase === 'terminal') break;
        if (++since < opt.every || obs.phase !== 'command') continue;
        since = 0;
        try {
            const record = await session.exportLivesnap();
            const errors = validate(record.game);
            if (errors.length) problems.push(`key ${i + 1}: schema: ${errors.slice(0, opt.max).join('; ')}`);
            marks.push({ at: i + 1, record: JSON.stringify(record), screen: JSON.stringify(obs.screen) });
        } catch (e) { problems.push(`key ${i + 1}: export: ${e.stack.split('\n').slice(0, 6).join(' ')}`); }
    }
    await session.close();
    let good = 0;
    for (const { at, record, screen } of opt.exportOnly ? [] : marks) {
        if (opt.only && at > opt.only) break;
        if (opt.from && at < opt.from) continue;
        const say = m => problems.push(`key ${at}: ${m}`);
        try {
            const first = JSON.parse(record);
            const { observation, session: again } = await play(keys, first.config, first);
            const n = problems.length;
            if (JSON.stringify(observation.screen) !== screen) say('import screen differs');
            const back = differences(semantic(first, true), semantic(await again.exportLivesnap(), true));
            if (back.length) say(`re-export: ${back.length} differences: ${back.slice(0, opt.max).join('; ')}`);
            for (let i = at; i < Math.min(at + opt.ahead, seen.length); i++) {
                const now = view(await again.step(keys[i]));
                if (now === seen[i]) continue;
                const [a, b] = [JSON.parse(now), JSON.parse(seen[i])];
                const what = JSON.stringify(a[3]) !== JSON.stringify(b[3]) ? `rng ${differences(a[3], b[3])[0]}`
                    : `screen ${differences(a[2], b[2]).slice(0, 2).join('; ')}`;
                say(`${i - at + 1} keys later (${JSON.stringify(keys[i])}): ${what}${again.stopError ? `; stopped: ${again.stopError.message}` : ''}`);
                break;
            }
            if (problems.length === n) good++;
            await again.close();
        } catch (e) { say(`import: ${e.stack.split('\n').slice(0, 4).join(' ')}`); }
    }
    console.log(`${file.split('/').pop()}: ${good}/${marks.length} moments`);
    for (const p of problems) console.log(`   ${p.slice(0, 600)}`);
}

if (files.length === 1) {
    await check(files[0]);
} else {
    const queue = [...files];
    const worker = async () => {
        for (let f; (f = queue.shift());) {
            const child = spawn(process.execPath, [new URL(import.meta.url).pathname, ...args.filter(a => !files.includes(a)), f]);
            let out = '';
            child.stdout.on('data', d => { out += d; });
            child.stderr.on('data', d => { out += d; });
            await new Promise(done => child.on('close', done));
            process.stdout.write(out);
        }
    };
    await Promise.all(Array.from({ length: opt.jobs }, worker));
}
