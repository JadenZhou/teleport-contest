// extension-play.mjs -- a scripted player for an extension module's levels,
// for walkthroughs that try every puzzle on purpose (extension-tour.mjs only
// walks about at random).  A walkthrough imports Play, drives it, and saves
// its keys as a session file for undo-check.mjs and livesnap-check.mjs.
//   const p = await new Play({ seed: 7 }).start();
//   await p.visit('colossal-cave'); await p.go(12, 9); await p.k('l'); ...
//   p.map(); p.save('mirror'); await p.end();
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createSession } from '../../phase2-adapter.mjs';
import { game } from '../../js/gstate.js';
import * as O from '../../js/objects.js';

const SAVES = process.env.WALKS ?? '/Users/JadenZ/code/teleport-research/quendor-walks';

export function module_files(id) {
    const root = new URL(`../../phase2/extensions/${id}/`, import.meta.url);
    const tree = (dir = '') => readdirSync(new URL(dir, root), { withFileTypes: true })
        .flatMap(e => e.isDirectory() ? tree(`${dir}${e.name}/`)
            : [[dir + e.name, readFileSync(new URL(dir + e.name, root), 'utf8')]]);
    return Object.fromEntries(tree());
}

export class Play {
    keys = [];
    constructor({ seed = 1, module = 'quendor', role = 'Valkyrie', options = '',
                  debug = true, datetime = '20260115120000', quiet = false } = {}) {
        this.module = module;
        this.quiet = quiet;
        this.config = {
            seed, datetime, tzOffset: 0,
            nethackrc: `OPTIONS=name:Walker,role:${role},race:human,gender:female,align:neutral\n`
                + `OPTIONS=${debug ? 'playmode:debug,' : ''}!tutorial,!autopickup,pettype:none\n`
                + `OPTIONS=suppress_alert:3.4.3\nOPTIONS=mods:${module}\n${options}`,
            jsModules: [{ id: module, entry: 'index.mjs', files: module_files(module) }],
        };
    }
    async start() {
        const { session, observation } = await createSession(this.config);
        this.session = session;
        this.now = observation;
        await this.settle();
        return this;
    }
    lines() { return this.now.screen.cells.map(row => row.map(c => c.ch).join('').trimEnd()); }
    get top() { return this.lines()[0]; }
    get state() { return game.ext.state[this.module]; }
    get at() { return [game.u.ux, game.u.uy]; }
    get game() { return game; }
    log(...what) { if (!this.quiet) console.log(...what); }

    // Type keys, telling what each one put on the screen
    async k(keys, tell = true) {
        for (const key of keys) {
            const was = this.lines().slice(0, 2).join(' / ');
            this.now = await this.session.step(key);
            this.keys.push(key);
            if (this.session.stopError)
                throw this.session.stopError;
            const [a, b] = this.lines(), is = `${a} / ${b}`;
            const { turn, phase, animationFrames: { length: frames } } = this.now;
            if (tell && (is !== was || frames) && !/^#/.test(a))
                this.log(`${JSON.stringify(key)} T${turn} (${this.at}) ${phase === 'prompt' ? '?' : phase === 'terminal' ? '#' : ' '}`
                    + `${frames ? `{${frames} frames}` : ''} ${a}${/--More--|\[y|\?/.test(b) && !a.includes('--More--') ? ` / ${b}` : ''}`);
        }
        return this;
    }
    // Answer --More-- and leave menus until a command is wanted
    async settle(tell = true) {
        for (let i = 0; this.now.phase === 'prompt'; i++) {
            if (i > 60)
                throw new Error(`stuck at: ${this.top}`);
            const text = this.lines().slice(0, 23).join('\n');
            await this.k(/--More--/.test(text) ? ' ' : i % 2 ? '\n' : '\x1b', tell);
        }
        return this;
    }
    async do(keys) { await this.k(keys); return this.settle(); }

    // In a getpos() prompt: bring the cursor to a square and choose it
    async point(x, y) {
        while (/--More--|\(end\)/.test(this.lines().join()))
            await this.k(" ", false);
        for (let i = 0; i < 60; i++) {
            const { row, col } = this.now.screen.cursor;
            const dx = x - 1 - col, dy = y - (row - 1);
            if (!dx && !dy)
                return this.k('.', false);
            const far = Math.max(Math.abs(dx), Math.abs(dy)) >= 8
                && (!dx || Math.abs(dx) >= 8) && (!dy || Math.abs(dy) >= 8);
            const wide = far || Math.abs(dx) >= 8 && 'x' || Math.abs(dy) >= 8 && 'y';
            const [sx, sy] = wide === 'x' ? [Math.sign(dx), 0] : wide === 'y' ? [0, Math.sign(dy)]
                : [Math.sign(dx), Math.sign(dy)];
            const key = { '-1,0': 'h', '1,0': 'l', '0,-1': 'k', '0,1': 'j', '-1,-1': 'y',
                          '1,-1': 'u', '-1,1': 'b', '1,1': 'n' }[[sx, sy]];
            await this.k(wide ? key.toUpperCase() : key, false);
        }
        throw new Error(`cannot point at ${x},${y}: ${this.lines().slice(0, 23).join("\n")}`);
    }
    // Farlook at a square
    async look(x, y) {
        await this.k(';', false);
        await this.point(x, y);
        this.log(`look ${x},${y}: ${this.top}`);
        return this.settle(false);
    }
    // Travel there, on foot
    async go(x, y) {
        for (let i = 0; i < 12 && (this.at[0] !== x || this.at[1] !== y); i++) {
            const was = this.at.join();
            await this.k('_', false);
            await this.point(x, y);
            if (this.now.phase === 'prompt') { this.log('  ', this.top); await this.settle(); }
            if (was === this.at.join() && i > 1) break;
        }
        if (this.at.join() !== `${x},${y}`)
            this.log(`   go(${x},${y}) ended at ${this.at}: ${this.top}`);
        return this;
    }
    // ^T, with teleport control
    async tele(x, y, tries = 4) {
        await this.k('\x14', false);
        for (let i = 0; i < 4 && !/position|teleport\?.*\.|instructions/.test(this.top); i++)
            await this.k(/\[y/.test(this.top) ? 'y' : ' ', false);
        await this.point(x, y);
        await this.settle();
        if (this.at.join() !== `${x},${y}` && tries > 1)
            return this.tele(x, y, tries - 1);
        if (this.at.join() !== `${x},${y}`)
            this.log(`   tele(${x},${y}) ended at ${this.at}: ${this.top}`);
        return this;
    }
    // Fight the monsters beside the hero that are not the module's own
    async cull(turns = 30) {
        const DIRS = { '-1,0': 'h', '1,0': 'l', '0,-1': 'k', '0,1': 'j', '-1,-1': 'y', '1,-1': 'u', '-1,1': 'b', '1,1': 'n' };
        for (let i = 0; i < turns; i++) {
            let dir = null;
            for (let m = game.fmon; m && !dir; m = m.nmon)
                if (m.mhp > 0 && !m.data.mod_id && !m.mpeaceful)
                    dir = DIRS[[m.mx - this.at[0], m.my - this.at[1]]];
            if (!dir) break;
            await this.k(`F${dir}`, false);
            await this.settle(false);
        }
        return this;
    }
    async wish(what) { await this.k(`\x17${what}\n`, false); this.log(`wish: ${this.top}`); return this.settle(); }
    async genesis(what) { await this.k(`\x07${what}\n`, false); this.log(`create ${what}: ${this.top}`); return this.settle(); }
    // Choose a level by the name the ^V menu gives it
    async visit(name) {
        await this.k('\x16?\n', false);
        for (let page = 0; page < 9; page++) {
            const line = this.lines().map(l => l.match(/^\s*(\S) [-*] .(.*): -?\d+$/))
                .find(m => m?.[2].trim() === name);
            if (line) {
                await this.k(line[1], false);
                if (this.now.phase === 'prompt' && /\(end\)|\(\d+ of/.test(this.lines().join()))
                    await this.k('\n');
                this.log(`visit ${name}: (${this.at}) ${this.top}`);
                return this.settle();
            }
            await this.k('>', false);
        }
        throw new Error(`${name} is not in the level menu`);
    }
    // The inventory letter of the first carried object of this type name
    letter(name) {
        for (let o = game.invent; o; o = o.nobj)
            if ((o.oextra?.oname ?? '').includes(name) || this.name(o).includes(name))
                return o.invlet;
        throw new Error(`no ${name} in the pack`);
    }
    name(o) { return O.objects[o.otyp].mod_id ?? O.OBJ_NAME(O.objects[o.otyp]); }
    monsters() {
        const all = [];
        for (let m = game.fmon; m; m = m.nmon)
            if (m.mhp > 0) all.push(`${m.data.pmnames[2] ?? m.data.pmnames[0]}@${m.mx},${m.my}${m.mpeaceful ? 'p' : ''}${m.mtame ? 't' : ''}`);
        return all.join(' ');
    }
    map(y1 = 0, y2 = 23, x1 = 0, x2 = 79) {
        this.log(this.lines().slice(y1, y2 + 1).map(l => l.slice(x1, x2 + 1)).join('\n'));
    }
    save(name) {
        writeFileSync(`${SAVES}/${name}.json`,
            JSON.stringify({ segments: [{ ...this.config, moves: this.keys.join('') }] }));
    }
    async end() { await this.session.close(); }
}
