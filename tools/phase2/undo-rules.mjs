#!/usr/bin/env node
// undo-rules.mjs -- one check per rule of phase2/UNDO.md.
import { createSession } from '../../phase2-adapter.mjs';
import { game } from '../../js/gstate.js';
const rc = (extra = '') => `OPTIONS=name:Explorer,role:Valkyrie,race:human,gender:female,align:neutral
OPTIONS=playmode:debug,!tutorial,!autopickup\nOPTIONS=suppress_alert:3.4.3\nOPTIONS=symset:DECgraphics\n${extra}`;
let bad = 0;
const top = o => o.screen.cells[0].map(c => c.ch).join('').trimEnd();
const view = o => JSON.stringify([o.phase, o.turn, o.screen]);
const conduct = () => game.u.uconduct.undos_used;
async function start(extra, more = {}) {
    const { session, observation } = await createSession({ seed: 2026, datetime: '20260115120000', tzOffset: 0, nethackrc: rc(extra), ...more });
    let last = observation;
    const type = async keys => { for (const k of keys) last = await session.step(k); return last; };
    await type(' ');
    return { type, session, now: () => last };
}
async function rule(name, extra, more, body) {
    const g = await start(extra, more);
    const is = (what, got, want) => { if (got !== want) { bad++; console.log(`FAIL ${name}: ${what}: got ${String(got).slice(0, 90)} want ${String(want).slice(0, 90)}`); } };
    try { await body(g, is); } catch (e) { bad++; console.log(`FAIL ${name}: ${e.stack.split('\n').slice(0, 3).join(' ')}`); }
    await g.session.close();
}
const Z = '\x1a', ESC = '\x1b';
await rule('A..F undo 5, B C G == A B C G', '', {}, async (g, is) => {
    const a = view(await g.type('.')); await g.type('sls.h'); is('undo 5', view(await g.type(`5${Z}`)), a);
    const end = view(await g.type('sli')); await g.session.close();
    const h = await start(); is('same game', end, view(await h.type('.sli')));
});
await rule('rng and frames empty', '', {}, async (g, is) => {
    await g.type('...'); const o = await g.type(Z); is('rng', o.rng.length + o.animationFrames.length, 0);
});
await rule('leading zeros, too many, bare', '', {}, async (g, is) => {
    const s = view(g.now()); await g.type('...'); is('003', view(await g.type(`003${Z}`)), s);
    is('nothing left', view(await g.type(Z)), s); await g.type('#redo 99\n'); is('all redone', g.now().turn, 4);
    is('99', view(await g.type(`99${Z}`)), s);
});
await rule('0^Z and edited count go to the game', '', {}, async (g, is) => {
    await g.type('..'); is('0', top(await g.type(`0${Z}`)), 'Suspend command not available.');
    await g.type('.'); is('BS', top(await g.type(`5\x7f${Z}`)), 'Suspend command not available.');
});
await rule('number_pad count', 'OPTIONS=number_pad:1\n', {}, async (g, is) => {
    const s = view(g.now()); await g.type('...'); is('n3', view(await g.type(`n3${Z}`)), s);
    await g.type('.'); is('bare n', view(await g.type(`n${Z}`)), s);
    is('n phase', (await g.type('n')).phase, 'prompt'); await g.type(ESC);
    await g.type('.'); is('n0', top(await g.type(`n0${Z}`)), 'Suspend command not available.');
});
await rule('number_pad:-1 undoes with ^Y', 'OPTIONS=number_pad:-1\n', {}, async (g, is) => {
    const s = view(g.now()); await g.type('..'); is('2^Y', view(await g.type('2\x19')), s);
});
await rule('^Z after F is a key', '', {}, async (g, is) => {
    is('phase', (await g.type('F')).phase, 'prompt');
    is('msg', top(await g.type(Z)), "The 'F' prefix should be followed by a movement command.");
});
await rule('#undo forms', '', {}, async (g, is) => {
    const s = view(g.now()); await g.type('...');
    is('#undo 3', view(await g.type('#undo 3\n')), s); is('redo', (await g.type('#redo\n')).turn, 2);
    is('2 spaces', (await g.type('#redo   2\n')).turn, 4); is('prefix', (await g.type('3#undo\n')).turn, 3);
    is('#undo 0', top(await g.type('#undo 0\n')), '#undo 0: unknown extended command.');
    is('was a move', (await g.type('#redo\n')).turn, 3);
    is('#undo x', top(await g.type('#undo x\n')), '#undo x: unknown extended command.');
});
await rule('nothing to undo restores the screen before #', '', {}, async (g, is) => {
    const s = view(g.now()); is('undo', view(await g.type('#undo\n')), s); is('redo', view(await g.type('#redo\n')), s);
});
await rule('conduct', '', {}, async (g, is) => {
    await g.type(`...2${Z}`); is('not yet', conduct(), 0); await g.type('i'); is('one', conduct(), 1); await g.type(ESC);
    await g.type(`.${Z}.`); is('two', conduct(), 2); await g.type(Z); is('back', conduct(), 1); await g.type('#redo\n'); is('redo', conduct(), 2);
    is('no tail', conduct(), 2); const o = await g.type('#conduct\n');
    is('line', o.screen.cells.some(r => r.map(c => c.ch).join('').includes('You have used undo twice.')), true);
});
await rule('branch clears redo', '', {}, async (g, is) => {
    await g.type(`..${Z}`); const v = view(await g.type('i' + ESC)); is('redo dead', view(await g.type('#redo\n')), v);
});
await rule('cancel with waiting moves', '', {}, async (g, is) => {
    await g.type('..'); const v = view(await g.type(Z));
    for (const c of [`#${ESC}`, '#\n', `#un${ESC}${ESC}`]) is(JSON.stringify(c), view(await g.type(c)), v);
    is('conduct', conduct(), 0); is('tail kept', (await g.type('#redo\n')).turn, 3);
});
await rule('cancel at the tip joins the move', '', {}, async (g, is) => {
    await g.type('.'); await g.type('x'); const v = view(await g.type(`#${ESC}`)); await g.type(Z);
    is('redo', view(await g.type('#redo\n')), v);
});
await rule('cancel at the start is the new start', '', {}, async (g, is) => {
    const v = view(await g.type(`#${ESC}`)); await g.type('..'); is('undo', view(await g.type(`9${Z}`)), v);
});
await rule('historyLimit', '', { historyLimit: 3 }, async (g, is) => {
    await g.type('......'); is('3', (await g.type(`50${Z}`)).turn, 4); await g.type('.'); is('replay', g.now().turn, 5);
});
await rule('undo off', 'OPTIONS=!undo\n', {}, async (g, is) => {
    const v = view(await g.type('.')); is('#undo', view(await g.type('#undo\n')), v);
    is('counted', top(await g.type('#undo 2\n')), '#undo 2: unknown extended command.');
    is('^Z', top(await g.type(Z)), 'Suspend command not available.'); is('again', top(await g.type(Z)), '');
});
await rule('unknown, ^R, ^P are moves', '', {}, async (g, is) => {
    const s = view(g.now()); await g.type('\x12\x10#foo\n'); is('3 back', view(await g.type(`3${Z}`)), s);
});
console.log(bad ? `${bad} failures` : 'all undo rules hold'); process.exitCode = bad ? 1 : 0;
