// ext_events.js -- what the NetHack code asks of the extension host
// (phase2/extensions/API.md): the hooks it fires at its call sites and what
// the enabled modules declared about their types, levels and squares.
//
// How an event flows: a module's install() registers listeners with api.on()
// (ext_api.js), kept in game.extension_host.listeners.  At the place API.md
// names, NetHack's own function calls one of the helpers below with a payload:
//   ext_allows()  may this go on?       the first false says no
//   ext_handled_by_listener() will a module do it?  the first true (or 'used_up') says yes
//   ext_notify()  this has happened     everyone hears, answers are ignored
//   ext_command(), ext_object_used(), ext_attack(), door_says()
//                 the same three, with an event's own rules around them
// and then acts on the answer itself, so each hook's effect is to be read at
// its call site: hack.js domove_core() for hero_step and hero_bump, cmd.js
// can_do_extcmd() for cmd_before, allmain.js after_command() for end_turn, ...
//
// Per-game extension state is plain data in game.ext, where undo, saves and
// Livesnap find it.  The loaded modules themselves (callbacks, builders and
// declarations) never change during a game; they sit in the non-enumerable
// game.extension_host, out of the checkpoints' way.  With no module enabled
// every function here answers as plain NetHack would.

import { saved_level_objects } from './restore.js';
import { obj_extract_self, add_to_migration } from './mkobj.js';
import { obj_stop_timers } from './timeout.js';
import { game } from './gstate.js';
import { objects, OBJ_NAME, Is_container } from './objects.js';
import { def_oc_syms } from './drawing.js';
import { materialnm } from './nhlobj.js';
import { artilist } from './artifact.js';
import { NEUTRAL, MALE, ONAME, MGIVENNAME, MIGR_RANDOM } from './const.js';

export function extensions_enabled() { return !!game.ext?.modules.length; }

// The text a module sees as a type's name, and its id if a module's own
const type_id = (type, name) => type.mod_id ?? name;

// --- Views: plain copies of objects and monsters (API.md section 1) ---

export function object_view(obj) {
    const type = objects[obj.otyp], name = OBJ_NAME(type);
    return {
        oid: obj.o_id, id: name, type: type_id(type, name), quantity: obj.quan,
        class: def_oc_syms[type.oc_class], material: materialnm[type.oc_material],
        called: ONAME(obj) || null, eroded: obj.oeroded || 0,
        artifact: (obj.oartifact && artilist()[obj.oartifact].mod_id) || null,
        locked: !!obj.olocked, broken: !!obj.obroken,
    };
}

export function monster_view(mon) {
    /* the male form where a species has several; a module's has just one */
    const name = mon.data.pmnames[MALE] ?? mon.data.pmnames[NEUTRAL];
    return {
        mid: mon.m_id, name, type: type_id(mon.data, name),
        called: MGIVENNAME(mon) || null, x: mon.mx, y: mon.my,
        peaceful: !!mon.mpeaceful, tame: !!mon.mtame,
    };
}

// An object's type, or the native type a module's is like
export const type_like = obj => objects[obj.otyp].mod_like ?? obj.otyp;

// Is anything of a module's own type here, in anyone's pack or any box?
export function level_has_module_types() {
    const mine = obj => !!objects[obj.otyp].mod_id
        || !!(obj.oartifact && artilist()[obj.oartifact].mod_id)
        || (obj.cobj ?? []).some(mine);
    if (!extensions_enabled())
        return false;
    for (let obj = game.invent; obj; obj = obj.nobj)
        if (mine(obj))
            return true;
    for (let mon = game.fmon; mon; mon = mon.nmon)
        if (mon.data.mod_id || (mon.minvent ?? []).some(mine))
            return true;
    return [...game.level.objects, ...(game.level.buriedobjlist ?? [])].some(mine);
}

// --- Hooks: listeners run in module order, then registration order ---

export function has_listeners(event) {
    return !!game.extension_host?.listeners[event]?.length;
}

// Call the listeners until `is_final(answer)`; each gets its own payload copy.
async function call_listeners(event, payload, stops_the_chain) {
    for (const listener of game.extension_host?.listeners[event] ?? []) {
        const answer = await listener(structuredClone(payload));
        if (stops_the_chain(answer))
            return answer;
    }
    return undefined;
}

// Admission hooks: may NetHack go on?  The first false forbids it.
export async function ext_allows(event, payload) {
    return await call_listeners(event, payload, a => a === false) !== false;
}
// cmd_before: false vetoes the command, 'handled' replaces it.
export function ext_command(name) {
    return call_listeners('cmd_before', name, a => a === false || a === 'handled');
}
// Offers: the first true (or 'used_up') takes the event over.
export function ext_handled_by_listener(event, payload) {
    return call_listeners(event, payload, a => a === true || a === 'used_up');
}
// Announcements: everyone hears, no one answers.
export async function ext_notify(event, payload) {
    await call_listeners(event, payload, () => false);
}

// The module's use of an object: true, 'used_up' or undefined.
export async function ext_object_used(obj, how) {
    const payload = has_listeners('object_used') && { ...object_view(obj), how };
    if (!payload)
        return undefined;
    return how === 'loot' || how === 'broken' ? ext_notify('object_used', payload)
                                              : ext_handled_by_listener('object_used', payload);
}

// May the hero (or whatever `kind` tells) affect this monster?  Module
// monsters are asked first about attacks by anyone, then all about hers.
export async function ext_attack(mon, kind, by_hero = true) {
    if (mon.data.mod_id && has_listeners('attack_monster')
        && !await ext_allows('attack_monster', { ...monster_view(mon), kind }))
        return false;
    return !by_hero || !has_listeners('hero_attack_monster')
        || ext_allows('hero_attack_monster', { ...monster_view(mon), kind });
}

// Tell what happened to the door at (x, y) with say(...args), whose first
// line of text a module may reword on its way through pline().
export async function door_says(x, y, action, command, say, ...args) {
    if (!has_listeners('door_message'))
        return say(...args);
    const host = game.extension_host;
    host.door = { x, y, level: ext_level_id(), action, command };
    await say(...args);
    host.door = null; /* nothing was printed */
}
export async function door_words(message) {
    const host = game.extension_host, door = host.door;
    host.door = null; /* the listeners' own lines are not about it */
    return await call_listeners('door_message', { ...door, message },
                     a => typeof a === 'string' && a !== '') ?? message;
}

// A hero's step, bump or kick from her square to (x, y)
export function step_payload(x, y) {
    return { from: { x: game.u.ux, y: game.u.uy }, to: { x, y }, level: ext_level_id() };
}

// --- The replaced branch and its levels ---

const branch = () => game.extension_host?.branch ?? null;

// The definition of an extension level, or null on NetHack's own.
export function ext_level(lev = game.u?.uz) {
    const b = branch();
    if (!b || !lev || lev.dnum !== game.dungeon_topology?.d_sokoban_dnum)
        return null;
    /* the first level is the deepest */
    return b.definition.levels[b.definition.levels.length - lev.dlevel] ?? null;
}
export function ext_level_id(lev = game.u?.uz) { return ext_level(lev)?.id ?? null; }

// Which level an id or an api.hero().place names, or null
export function ext_find_level(name) {
    const at = branch()?.definition.levels.findIndex(l => l.id === name) ?? -1;
    if (at >= 0)
        return { dnum: game.dungeon_topology.d_sokoban_dnum,
                 dlevel: branch().definition.levels.length - at };
    const [, dnum, dlevel] = /^dungeon:(\d+):(\d+)$/.exec(name) ?? [];
    return dnum < game.n_dgns && dlevel >= 1 && dlevel <= game.dungeons[dnum].num_dunlevs
        ? { dnum: +dnum, dlevel: +dlevel } : null;
}

// A value the branch's module keeps in its saved state
export function branch_state(key) {
    return key && branch() ? game.ext.state[branch().id][key] : undefined;
}

// The containers that count as the hero's own when the game ends
// (level.stashState holds the object id of each), on whichever level of the
// branch they stand.  Those of a level file are copies read from it, so the
// caller keeps them rather than asking twice.
export function end_of_game_stashes() {
    return (branch()?.definition.levels ?? []).flatMap(level => {
        const oid = branch_state(level.stashState);
        if (!Number.isSafeInteger(oid) || oid < 1)
            return [];
        const at = ext_find_level(level.id);
        const here = game.u.uz.dnum === at.dnum && game.u.uz.dlevel === at.dlevel;
        const found = here
            ? [...(game.level.objects || []), ...(game.level.buriedobjlist || [])]
            : saved_level_objects(at);
        for (let obj = game.migrating_objs; obj; obj = obj.nobj)
            found.push(obj); /* kept by take_stashes() */
        return found.filter(o => o.o_id === oid && Is_container(o)).slice(0, 1);
    });
}

// The hero enters the endgame and every other level is thrown away: take the
// stashes out first.  The function returned puts them among the migrating
// objects, bound for their own level, where they wait for the game to end.
export function take_stashes() {
    const stashes = end_of_game_stashes().map(box => {
        const level = branch().definition.levels.find(l => branch_state(l.stashState) === box.o_id);
        return { box, at: ext_find_level(level.id) };
    });
    const stop_timers = obj => {
        if (obj.timed)
            obj_stop_timers(obj);
        obj.timed = 0;
        (obj.cobj ?? []).forEach(stop_timers);
    };
    for (const { box } of stashes) {
        stop_timers(box);
        obj_extract_self(box);
    }
    return () => stashes.forEach(({ box, at }) => {
        add_to_migration(box);
        [box.ox, box.oy] = [box.omigr_from_dnum, box.omigr_from_dlevel] = [at.dnum, at.dlevel];
        box.owornmask = MIGR_RANDOM;
    });
}

// The branch as shown to the player; `native` when nothing replaces it.
// Before a noun a leading "The " is dropped.
export function sokoban_name(native = 'Sokoban') {
    return branch()?.definition.displayName ?? native;
}
export function sokoban_adjective() { return sokoban_name().replace(/^The /, ''); }
export function sokoban_rules_name() { return branch()?.definition.rulesName ?? null; }
// What dungeons[dnum].dname reads as in game text
export function dungeon_display_name(dnum) {
    return branch() && dnum === game.dungeon_topology.d_sokoban_dnum
        ? branch().definition.displayName : game.dungeons[dnum].dname;
}

// "You have been ..." for each module conduct the hero still keeps
export function kept_module_conducts() {
    return (branch()?.definition.conducts ?? [])
        .filter(c => branch_state(c.state) !== true).map(c => c.text);
}

// Is something afloat at (x, y) that keeps the hero dry?
export function water_support_at(x, y) {
    const at = branch_state(ext_level()?.floatState);
    return Array.isArray(at) && at.length === 2 && at[0] === x && at[1] === y;
}

// The level's own name for the deep water at (x, y), or null
export function ext_water_name(x, y) {
    return ext_level()?.waterNames?.find(({ area: a }) =>
        !a || (x >= a[0] && y >= a[1] && x <= a[2] && y <= a[3]))?.name ?? null;
}

// The builder that stands in for a special level's .lua file, or null
export function ext_level_builder(file) {
    const name = file.replace(/\.lua$/, '');
    return game.extension_host?.builders.get(name) ?? null;
}

// --- Map descriptions (kept per level in game.ext.descriptions) ---

export const level_key = ({ dnum, dlevel } = game.u.uz) => `${dnum}:${dlevel}`;
export function ext_description(x, y) {
    if (!game.ext?.enabled.length)
        return null;                // asked of every square drawn
    return game.ext.descriptions[level_key()]?.find(d => d.x === x && d.y === y) ?? null;
}
