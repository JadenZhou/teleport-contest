// checkpoint.js -- remember a whole game at a command boundary and put it
// back later.  Undo uses it to go back (undo.js), and Livesnap's export to
// look at other levels and return (livesnap_export.js).
//
// A checkpoint is a list of every object the game state can reach, each with
// a copy of its own fields.  Restoring writes the copies back into the same
// objects rather than building new ones, so every reference between them, and
// every table entry they are compared with, stays valid.  Objects created
// after the checkpoint simply become unreachable.
//
// The PRNG needs no special care: its two contexts are objects in `game`.
// Two things are not in a checkpoint: the storage that holds the game's files,
// which the session copies apart, and the JavaScript call stack, which is why
// only a command boundary can be resumed.

import { game } from './gstate.js';
import { mons } from './monsters.js';
import { objects, obj_descr } from './objects.js';
import { vision_tables } from './vision.js';

// Tables outside `game` that change during play (discoveries, quest foes,
// lines of sight).
const LIVE_TABLES = [mons, objects, obj_descr, vision_tables];

// Fields of a monster type whose value is replaced whole or never changes, so
// that the reference is enough: its attacks and its names.
const FIXED_FIELDS = new Set(['mattk', 'pmnames']);

// Functions are not copied: they hold no state of the game's.
const isObject = v => v !== null && typeof v === 'object';

// A copy of one object's own contents, in the form putBack() expects.
function contentsOf(o) {
    if (Array.isArray(o) || ArrayBuffer.isView(o))
        return o.slice();
    if (o instanceof Map)
        return new Map(o);
    if (o instanceof Set)
        return new Set(o);
    return { ...o };
}

// Make o's contents what they were, keeping o itself.
function putBack(o, saved) {
    if (Array.isArray(o)) {
        o.length = saved.length;
        for (let i = 0; i < saved.length; i++)
            o[i] = saved[i];
    } else if (ArrayBuffer.isView(o)) {
        o.set(saved);
    } else if (o instanceof Map) {
        o.clear();
        for (const [k, v] of saved)
            o.set(k, v);
    } else if (o instanceof Set) {
        o.clear();
        for (const v of saved)
            o.add(v);
    } else {
        for (const k in o)
            if (!(k in saved))
                delete o[k];
        Object.assign(o, saved);
    }
}

// The Lua "u" table is a Proxy that computes its fields from the hero; it
// holds no state of its own.
function isComputed(o) {
    try {
        return o.constructor === undefined && Object.getPrototypeOf(o) !== null;
    } catch {
        return true;
    }
}

// The checkpoint is a flat list: object, its contents, object, its contents...
export function takeCheckpoint() {
    const found = new Set([game, ...LIVE_TABLES]);
    const saved = [];
    const visit = v => { if (isObject(v)) found.add(v); };
    for (const o of found) {        // the set grows while it is walked
        // The caller's storage is not ours to copy; undo keeps its files apart.
        if (o === game.mockStorage || isComputed(o))
            continue;
        const contents = contentsOf(o);
        saved.push(o, contents);
        // Levels the hero has left are encoded copies that are replaced
        // whole, never edited, so the map of them is enough.
        if (o === game.levelfiles || ArrayBuffer.isView(o))
            continue;
        if (o instanceof Map)
            for (const [k, v] of contents) { visit(k); visit(v); }
        else if (Array.isArray(o) || o instanceof Set)
            for (const v of contents) visit(v);
        else
            for (const k in contents)
                if (!FIXED_FIELDS.has(k)) visit(contents[k]);
    }
    return saved;
}

// A checkpoint can be put back any number of times.
export function restoreCheckpoint(saved) {
    for (let i = 0; i < saved.length; i += 2)
        putBack(saved[i], saved[i + 1]);
}
