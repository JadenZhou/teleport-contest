#!/usr/bin/env node
// extension-tour.mjs -- play an extension module's levels, without C.
//   node tools/phase2/extension-tour.mjs [--module quendor] [--seed N] [--walk N] [--write DIR]
// In wizard mode it visits every level of the module's branch through the ^V
// menu, compares each new map with what its builder drew, and walks about
// with random moves and commands.  Afterwards it plays the same keys again
// (the screens and dice must be the same) and an ordinary game before and
// after (which must not notice).  --write saves the keys as a session file
// for undo-check.mjs.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createSession } from '../../phase2-adapter.mjs';

const args = process.argv.slice(2);
const opt = (name, value) => {
    const i = args.indexOf(name);
    return i < 0 ? value : args.splice(i, 2)[1];
};
const id = opt('--module', 'quendor'), seed = +opt('--seed', 1), walk = +opt('--walk', 250);
const outDir = opt('--write', '');
const root = new URL(`../../phase2/extensions/${id}/`, import.meta.url);

function tree(dir = '') {
    return readdirSync(new URL(dir, root), { withFileTypes: true }).flatMap(e =>
        e.isDirectory() ? tree(`${dir}${e.name}/`)
                        : [[dir + e.name, readFileSync(new URL(dir + e.name, root), 'utf8')]]);
}

// The module behind a small entry file that notes every des.map() call and,
// on arrival, compares the real map with the notes.
const WATCHER = `
export * from './index.mjs';
import * as real from './index.mjs';
const drawn = {};
const watched = level => ({ ...level, build: api => {
    drawn[level.id] = [];
    const map = (spec, ...more) => { drawn[level.id].push(spec); return api.des.map(spec, ...more); };
    return level.build({ ...api, des: { ...api.des, map } });
} });
export const definition = { ...real.definition, levels: real.definition.levels.map(watched) };
export function install(api) {
    api.on('level_travel', ({ new_level }) => {
        const level = api.hero().level;
        if (!new_level || !drawn[level]) return;
        const wanted = {}; /* a later map may cover an earlier one */
        for (const { x: x0 = 0, y: y0 = 0, map } of drawn[level])
            map.split('\\n').forEach((row, dy) => [...row].forEach((want, dx) => {
                const x = x0 + dx, y = y0 + dy;
                if (want !== 'x' && x >= 1 && x <= 79 && y >= 0 && y <= 20)
                    wanted[x + ',' + y] = want;
            }));
        let same = 0;
        const other = {};
        for (const at in wanted) {
            const got = api.map.getmap(...at.split(',').map(Number)).mapchr;
            if (got === wanted[at]) same++;
            else (other[wanted[at] + got] ??= []).push(at);
        }
        for (const pair in other)
            if (other[pair].length > 4) other[pair] = other[pair].length;
        (globalThis.tour_maps ??= []).push({ level, same, other });
    });
    return real.install(api);
}`;
const files = Object.fromEntries(tree());
const manifest = JSON.parse(files['module.json']);
files['module.json'] = JSON.stringify({ ...manifest, entry: 'watcher.mjs' });
files['watcher.mjs'] = WATCHER;

const rc = mods => 'OPTIONS=name:Tourer,role:Valkyrie,race:human,gender:female,align:neutral\n'
    + 'OPTIONS=playmode:debug,!tutorial,!autopickup,pettype:none\nOPTIONS=suppress_alert:3.4.3\n'
    + `OPTIONS=${mods}\n`;
const plain = { seed, datetime: '20260115120000', tzOffset: 0, nethackrc: rc('!mail') };
const config = { ...plain, nethackrc: rc(`mods:${id}`),
                 jsModules: [{ id, entry: 'watcher.mjs', files }] };

let state = seed;
const rand = n => (state = (state * 1103515245 + 12345) & 0x7fffffff) % n;
const pick = list => list[rand(list.length)];
const lines = o => o.screen.cells.map(row => row.map(c => c.ch).join('').trimEnd());
const picture = o => JSON.stringify([o.phase, o.turn, o.screen, o.rng, o.animationFrames]);

class Player {
    keys = [];
    async start(config) {
        const { session, observation } = await createSession(config);
        Object.assign(this, { session, now: observation, seen: [observation] });
        return this;
    }
    async type(keys) {
        for (const key of keys) {
            this.now = await this.session.step(key);
            this.keys.push(key);
            this.seen.push(this.now);
            if (this.session.stopError)
                throw this.session.stopError;
        }
    }
    // Answer whatever is asked until the game wants a command again
    async settle() {
        for (let i = 0; this.now.phase !== 'command'; i++) {
            if (this.now.phase === 'terminal')
                return;
            if (i > 60)
                throw new Error(`stuck at: ${lines(this.now)[0]}`);
            const top = lines(this.now)[0];
            await this.type(/Die\?|Really|\[yn/.test(top) ? ['n'] : i % 3 === 1 ? ['\n'] : i % 3 ? [' '] : ['\x1b']);
        }
    }
    // Choose a level by the name the ^V menu gives it
    async visit(name) {
        await this.type(['\x16', '?', '\n']);
        for (let page = 0; page < 9; page++) {
            const line = lines(this.now).map(l => l.match(/^\s*(\S) [-*] .(.*): -?\d+$/))
                .find(m => m?.[2].trim() === name);
            if (line) {
                await this.type([line[1]]);
                if (this.now.phase !== 'command' && /\(end\)|\(\d+ of/.test(lines(this.now).join()))
                    await this.type(['\n']);
                return this.settle();
            }
            await this.type(['>']);
        }
        throw new Error(`${name} is not in the level menu`);
    }
}

const COMMANDS = ['s', ':', '<', '>', ';.', '\x18', '#look\n', '#chat\n',
    '#open\n', '#close\n', '#kick\n', '#force\n', '#loot\n', '#overview\n', '#terrain\n',
    'i', ',', 'a', 'r', '#dip\n', '#invoke\n', '#tip\n', 'z', '5s', 't', 'w', '\x06', 'd'];
async function wander(player) {
    for (let i = 0; i < walk; i++) {
        const what = rand(10);
        await player.type(what < 6 ? pick([...'hjklyubn'])
            : what < 8 ? pick([...'HJKLYUBN']) : pick(COMMANDS));
        for (let j = 0; j < 4 && player.now.phase !== 'command'; j++)
            await player.type([pick([...'hjklyubn.', 'y', 'a', 'b', 'c', '\n', ' '])]);
        await player.settle();
    }
}

async function ordinary() {
    const player = await new Player().start(plain);
    await player.settle();
    state = seed;
    await wander(player);
    await player.session.close();
    return player.seen.map(picture).join();
}

const before = await ordinary();
const tourer = await new Player().start(config);
let failure = null;
try {
    await tourer.settle();
    const { definition } = await import(new URL('index.mjs', root));
    for (const level of definition.levels) {
        await tourer.visit(level.displayName ?? level.id);
        console.log(lines(tourer.now).slice(0, 23).join('\n'));
        await wander(tourer);
    }
} catch (error) {
    failure = error;
}
for (const { level, same, other } of globalThis.tour_maps ?? [])
    console.log(`${level}: ${same} squares as drawn; others (drawn, found): ${JSON.stringify(other)}`);
console.log(`${tourer.keys.length} keys;`, failure ? `STOPPED at ${JSON.stringify(tourer.keys.slice(-6))}: ${failure.stack}` : 'no errors');
await tourer.session.close();
if (outDir)
    writeFileSync(`${outDir}/tour-${id}-${seed}.json`,
                  JSON.stringify({ segments: [{ ...config, moves: tourer.keys.join('') }] }));

const again = await new Player().start(config);
let differs = -1;
for (let i = 0; i < tourer.keys.length && differs < 0; i++)
    if (picture(await again.session.step(tourer.keys[i])) !== picture(tourer.seen[i + 1]))
        differs = i;
await again.session.close();
console.log(differs < 0 ? 'the same again when replayed' : `REPLAY DIFFERS at key ${differs}`);
const unchanged = await ordinary() === before;
console.log(unchanged ? 'an ordinary game is unchanged afterwards' : 'ORDINARY GAME CHANGED');
process.exit(failure || differs >= 0 || !unchanged ? 1 : 0);
