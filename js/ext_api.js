// ext_api.js -- the `api` object an extension module's install() and level
// builders get (phase2/extensions/API.md sections 1, 4 and 5).  Each operation
// finds the real object or monster by its id, does the work with NetHack's own
// functions, and answers with plain copies.  Map operations are in ext_map.js.
//
// How an operation flows: ext_host.js calls make_api(id) once for each enabled
// module and hands the result to install(api).  Later the engine reaches a hook
// (ext_events.js) or a level builder (sp_lev.js load_special()), the module's
// code calls, say, api.consume(oid), and the function here acts on the live
// game at once.  An id that names nothing answers false or null; only a
// malformed argument throws.  The two exceptions to "at once" are
// api.transfer(), which do.js deferred_goto() carries out when the command is
// over (land_transfer() is its last step), and reflections, repainted by
// display.js.
//
// No state lives in this file: a module's own is in game.ext.state[id], a
// pending transfer in game.ext.transfer.

import { game } from './gstate.js';
import {
    ACCESSIBLE, isok, LR_UPTELE, NO_MINVENT, MM_NOMSG, MM_ANGRY, GP_AVOID_MONPOS,
    TELEDS_NO_FLAGS, UTOTYPE_NONE, MIGR_RANDOM, MIGR_NOBREAK, MIGR_EXACT_XY,
    ONAME_LEVEL_DEF, ONAME_KNOW_ARTI, NHW_MENU, A_DEX, A_CHA, IS_DOOR,
    In_sokoban, In_endgame, Is_sanctum, ACH_SOKO, W_WEP, W_QUIVER, W_SWAPWEP,
} from './const.js';
import { mons } from './monsters.js';
import {
    objects, BOULDER, BAG_OF_TRICKS,
    Is_box, Is_container, obj_descr, POTION_CLASS,
    SCROLL_CLASS, RING_CLASS, WAND_CLASS, SPBOOK_CLASS,
} from './objects.js';
import { rn2, rn2_on_display_rng } from './rng.js';
import { Blind, Hallucination } from './youprop.js';
import { ACURR } from './attrib.js';
import { dist2 } from './hacklib.js';
import { canspotmon, impossible_async, newsym, pline } from './display.js';
import { ledger_no, In_W_tower, on_level } from './dungeon.js';
import { des_object, des_monster, des_at_runtime, l_register_des,
         cvt_to_abscoord } from './sp_lev.js';
import { l_selection_register } from './selvar.js';
import { tty_create_nhwindow, tty_putstr, tty_display_nhwindow, tty_destroy_nhwindow,
         tty_yn_function } from './wintty.js';
import { mksobj, obj_extract_self, place_object, weight, bless, curse, uncurse,
         add_to_container, add_to_migration, splitobj } from './mkobj.js';
import { useup, useupf, obfree, freeinv } from './invent.js';
import { hold_another_object } from './wizcmds.js';
import { aobjnam, The } from './objnam.js';
import { oname, christen_monst } from './do_name.js';
import { artilist, discover_artifact } from './artifact.js';
import { makemon, m_at, place_monster, goodpos, set_malign } from './makemon.js';
import { mongone_async } from './mon.js';
import { monflee } from './monmove.js';
import { relobj, mpickobj } from './steal.js';
import { tamedog, migrate_to_level } from './dog.js';
import { rloc_to, teleds, enexto } from './teleport.js';
import { place_lregion, u_on_newpos } from './mklev.js';
import { hurtle } from './dothrow.js';
import { schedule_goto } from './do.js';
import { vision_recalc } from './vision.js';
import * as MAP from './ext_map.js';
import { object_view, monster_view, ext_level_id, ext_level, ext_find_level,
         water_support_at } from './ext_events.js';

// --- Finding things by id ---

// An object among `objs`, or at any depth inside them
function find_in(objs, oid) {
    for (const o of objs ?? []) {
        const found = o.o_id === oid ? o : find_in(o.cobj, oid);
        if (found)
            return found;
    }
    return null;
}
// The hero's inventory is a chain, unlike the arrays everything else is in
function carried() {
    const objs = [];
    for (let obj = game.invent; obj; obj = obj.nobj)
        objs.push(obj);
    return objs;
}
const on_hero = oid => find_in(carried(), oid);
const on_floor = oid => find_in(game.level.objects, oid);

const live = mon => mon && mon.mhp > 0 && mon.mx > 0;
function find_monster(mid) {
    for (let mon = game.fmon; mon; mon = mon.nmon)
        if (mon.m_id === mid && live(mon))
            return mon;
    return null;
}

// --- Saved state (section 1) ---

// A deep JSON clone that a save can hold, or an error
function clone_state(value) {
    const text = JSON.stringify(value ?? null);
    if (text === undefined)
        throw new SyntaxError('a function or symbol has no JSON form');
    const clone = JSON.parse(text);
    const check = (v, depth) => {
        if (typeof v === 'string' && v.length > 1048576 && [...v].length > 1048576)
            throw new TypeError('the string is too long for a save');
        if (v === null || typeof v !== 'object')
            return;
        if (depth > 256)
            throw new TypeError('the value is nested too deeply for a save');
        if (Object.hasOwn(v, 'constructor') && Object.hasOwn(Object(v.constructor), 'prototype'))
            throw new TypeError("a save cannot hold that 'constructor'");
        for (const [key, member] of Object.entries(v)) {
            if (key === '__proto__')
                throw new TypeError("a save cannot hold a member named '__proto__'");
            check(member, depth + 1);
        }
    };
    check(clone, 5);
    return clone;
}

function state_api(id) {
    return {
        get: key => {
            const { [id]: state } = game.ext.state;
            return Object.hasOwn(state, key) ? structuredClone(state[key]) : undefined;
        },
        set: (key, value) => {
            if (key === '__proto__')
                throw new TypeError("a save cannot hold a key named '__proto__'");
            game.ext.state[id][key] = clone_state(value);
        },
    };
}

// --- Level construction (section 4) ---

const DES = ['door', 'engraving', 'exclusion', 'feature', 'ladder', 'level_flags',
    'level_init', 'levregion', 'map', 'non_diggable', 'non_passwall', 'region', 'stair',
    'teleport_region', 'terrain', 'trap'];

function des_api() {
    const L = { globals: {} };
    l_register_des(L);
    // Inside build(api) the level coder exists; otherwise set one up.
    const run = call => game.coder ? call() : des_at_runtime(call);
    const des = Object.fromEntries(DES.map(name => [name, async (...args) => {
        await run(() => L.globals.des[name](...args));
    }]));
    const build_trap = des.trap;
    des.trap = async (...args) => {
        await build_trap(...args);
        const at = args[0]?.coord ?? [args[0]?.x ?? args[1], args[0]?.y ?? args[2]];
        if (!game.in_mklev && isok(...at))
            newsym(...at);
    };
    des.object = spec => run(() => des_object(spec, object_view));
    des.monster = spec => run(() => des_monster(spec, monster_view));
    des.map_description = async spec => run(() => {
        const at = { x: spec.x, y: spec.y };
        cvt_to_abscoord(at);
        MAP.add_description({ ...spec, ...at });
    });
    return des;
}

// --- The hero (section 5) ---

function hero(oid) {
    const { u } = game, { dnum, dlevel } = u.uz, level = ext_level_id();
    const zone = In_endgame(u.uz) ? 'endgame' : Is_sanctum(u.uz) ? 'sanctum'
        : In_W_tower(u.ux, u.uy, u.uz) ? 'wizard_tower'
        : In_sokoban(u.uz) && !level ? 'sokoban' : null;
    return {
        ...(oid != null && { carries: !!on_hero(oid) }),
        x: u.ux, y: u.uy, blind: !!Blind(), hallucinating: !!Hallucination(),
        dex: ACURR(A_DEX), cha: ACURR(A_CHA), female: !!game.flags.female,
        role: game.urole.name.m,
        inventory: carried().map(o => ({ ...object_view(o), lit: !!o.lamplit })),
        amulet: !!u.uhave?.amulet, dungeon: game.dungeons[dnum].dname, level,
        place: `dungeon:${dnum}:${dlevel}`, zone,
    };
}

async function passage(text) {
    if (typeof text !== 'string' || text.length > 65536 || !/^[\n -~]*$/.test(text))
        throw new TypeError('a passage is at most 65536 printable ASCII characters');
    const win = tty_create_nhwindow(NHW_MENU);
    for (let line of text.replace(/\n$/, '').split('\n')) {
        while (line.length > 76) {
            const space = line.lastIndexOf(' ', 76);
            await tty_putstr(win, 0, line.slice(0, space > 0 ? space : 76));
            line = line.slice(space > 0 ? space + 1 : 76);
        }
        await tty_putstr(win, 0, line);
    }
    await tty_display_nhwindow(win, false);
    await tty_destroy_nhwindow(win);
}

// Can the hero be put down on (x, y) of this level?
function can_land(x, y) {
    return (ACCESSIBLE(game.level.at(x, y).typ) || water_support_at(x, y)) && !m_at(x, y);
}

async function teleport(x, y) {
    if (x === undefined && y === undefined) {
        const dest = game.updest;
        let landed = false;
        await place_lregion(dest.lx, dest.ly, dest.hx, dest.hy, dest.nlx, dest.nly,
                            dest.nhx, dest.nhy, LR_UPTELE, null, async (tx, ty) => {
            landed = true;
            await teleds(tx, ty, TELEDS_NO_FLAGS);
        });
        if (!landed)
            await impossible_async(`Couldn't place lregion type ${LR_UPTELE}!`);
        return landed;
    }
    MAP.need_square(x, y);
    if (!can_land(x, y))
        return false;
    await teleds(x, y, TELEDS_NO_FLAGS);
    return true;
}

async function transfer(name, message, at) {
    if (typeof message !== 'string')
        throw new TypeError('transfer: the message must be a string');
    if (at !== undefined) {
        if (!Array.isArray(at) || at.length !== 2)
            throw new TypeError('transfer: `at` must be [x, y]');
        MAP.need_square(...at);
    }
    const lev = ext_find_level(name);
    if (!lev || on_level(lev, game.u.uz))
        throw new TypeError(`transfer: cannot go to '${name}'`);
    if (game.ext.transfer)
        return false;
    game.ext.transfer = { ...lev, at: at ?? null };
    schedule_goto(lev, UTOTYPE_NONE, null, message || null);
    return true;
}

// deferred_goto() has arrived: put the hero where api.transfer asked.
export async function land_transfer() {
    const { u } = game, pending = game.ext?.transfer;
    if (pending)
        game.ext.transfer = null;
    if (!pending?.at || !on_level(u.uz, pending))
        return;
    const cc = { x: pending.at[0], y: pending.at[1] };
    const old = { x: u.ux, y: u.uy };
    if ((cc.x !== old.x || cc.y !== old.y) && !can_land(cc.x, cc.y)
        && !enexto(cc, cc.x, cc.y, null))
        await impossible_async('extension hero transfer could not use its requested landing');
    await u_on_newpos(cc.x, cc.y);
    newsym(old.x, old.y);
    newsym(u.ux, u.uy);
    game.vision_full_recalc = 1;
    vision_recalc(0);
}

// --- Objects ---

// Objects are named by type name, module id or, as the game prints it, with
// the class first ("potion of sickness")
const CLASS_OF = { potion: POTION_CLASS, scroll: SCROLL_CLASS, ring: RING_CLASS,
                   wand: WAND_CLASS, spellbook: SPBOOK_CLASS };
export function find_otyp(id, upto = objects.length) {
    const [, word, rest] = /^(\w+) of (.+)$/.exec(id) ?? [];
    const oclass = CLASS_OF[word];
    /* obj_descr[]: a module's `like` is looked up before init_objects() */
    return objects.findIndex((o, i) => i > 0 && i < upto
        && (!oclass || o.oc_class === oclass)
        && (o.mod_id ?? obj_descr[i]?.oc_name) === (oclass ? rest : id));
}
function find_type(id) {
    const otyp = find_otyp(id);
    if (otyp < 0)
        throw new TypeError(`unknown object type '${id}'`);
    return otyp;
}

// mksobj() with nothing random, then the spec's own quantity and state
function make_object({ id, quantity, spe, buc }) {
    const obj = mksobj(find_type(id), false, false);
    if (quantity !== undefined) obj.quan = quantity;
    if (spe !== undefined) obj.spe = spe;
    if (buc === 'blessed') bless(obj);
    else if (buc === 'cursed') curse(obj);
    else if (buc === 'uncursed') { uncurse(obj); obj.blessed = 0; }
    obj.owt = weight(obj);
    return obj;
}

async function create_object(spec, x, y) {
    let obj = make_object(spec);
    if (spec.artifact !== undefined) {
        const m = artilist().findIndex(a => a.mod_id === spec.artifact);
        if (m < 1)
            throw new TypeError(`unknown artifact '${spec.artifact}'`);
        const record = game.artiexist[m];
        if (is_kept_artifact(record))
            record.exists = 0;          // its module may make it again
        if (record.exists) {
            obfree(obj, null);
            return null;
        }
        obj = oname(obj, artilist()[m].name, ONAME_LEVEL_DEF | ONAME_KNOW_ARTI);
        obj.dknown = obj.known = obj.rknown = 1;
        discover_artifact(m);
    }
    if (x !== undefined) {
        MAP.need_square(x, y);
        place_object(obj, x, y);
        newsym(x, y);
        return object_view(obj);
    }
    const held = await hold_another_object(obj, 'Oops!  %s out of your grasp!',
                                           The(aobjnam(obj, 'slip')), null);
    return held?.where === 'OBJ_INVENT' ? object_view(held) : null;
}

// An artifact its module used up still exists, but has no origin.
const ORIGINS = ['wish', 'gift', 'viadip', 'named', 'lvldef', 'bones', 'rndm'];
const is_kept_artifact = a => !!a.exists && !ORIGINS.some(from => a[from]);

// Use up one of an object.  A module artifact so used is "kept": it still
// exists for wishes, and create_object() may make it again (an egg that
// unfolds into a bird and later folds up).
async function consume(oid) {
    const carried = on_hero(oid), obj = carried ?? on_floor(oid);
    if (!obj || (obj.where === 'OBJ_INVENT' && worn_by_hero(obj)))
        return false;
    if (obj.oartifact && artilist()[obj.oartifact].mod_id) {
        const m = obj.oartifact, record = game.artiexist[m];
        const kept = { ...record, exists: 1 };
        for (const from of ORIGINS)
            kept[from] = 0;
        obj.oartifact = 0;              // so freeing it doesn't end the artifact
        game.artiexist[m] = kept;
    }
    if (obj.where === 'OBJ_INVENT') {
        useup(obj);
    } else if (obj.where === 'OBJ_CONTAINED') {
        const one = obj.quan > 1 ? splitobj(obj, 1) : obj;
        obj_extract_self(one);
        obfree(one, null);
        for (let c = obj.ocontainer; c; c = c.where === 'OBJ_CONTAINED' ? c.ocontainer : null)
            c.owt = weight(c);
    } else {
        await useupf(obj, 1);
    }
    return true;
}
const worn_by_hero = obj => ((obj.owornmask || 0) & ~HANDS) !== 0;
const HANDS = W_WEP | W_QUIVER | W_SWAPWEP;

async function move_object(oid, x, y) {
    MAP.need_square(x, y);
    const obj = game.level.objects.find(o => o.o_id === oid);
    if (!obj || obj.otyp === BOULDER || obj === game.uball || obj === game.uchain
        || !ACCESSIBLE(game.level.at(x, y).typ))
        return false;
    const { ox, oy } = obj;
    obj_extract_self(obj);
    place_object(obj, x, y);
    newsym(ox, oy);
    newsym(x, y);
    return true;
}

// As if through a trap door: it waits on game.migrating_objs, where ox, oy and
// owornmask say to which level and how, until the hero arrives there.
async function send_object(oid, name) {
    const lev = ext_find_level(name);
    if (!lev || !ext_level(lev))
        throw new TypeError(`sendObject: unknown level '${name}'`);
    const obj = on_floor(oid);
    if (!obj || on_level(lev, game.u.uz))
        return false;
    const { ox, oy, where } = obj;
    obj_extract_self(obj);
    add_to_migration(obj);
    obj.ox = lev.dnum;
    obj.oy = lev.dlevel;
    obj.owornmask = MIGR_RANDOM | MIGR_NOBREAK;
    if (where === 'OBJ_FLOOR')
        newsym(ox, oy);
    return true;
}

const LOCKS = { locked: [1, 0], unlocked: [0, 0], broken: [0, 1] };

function set_lock(owner, oid, lock, known) {
    if (!Object.hasOwn(LOCKS, lock) || (known != null && typeof known !== 'boolean'))
        throw new TypeError('setLock: bad lock or known');
    let obj = on_hero(oid) ?? on_floor(oid) ?? find_in(game.level.buriedobjlist, oid);
    for (let mon = game.fmon; mon && !obj; mon = mon.nmon)
        obj = find_in(mon.minvent, oid);
    if (!obj || objects[obj.otyp].mod_owner !== owner || !Is_box(obj))
        return false;
    [obj.olocked, obj.obroken] = LOCKS[lock];
    if (known != null)
        obj.lknown = known ? 1 : 0;
    if (obj.where === 'OBJ_FLOOR')
        newsym(obj.ox, obj.oy);
    return true;
}

// Taking the marked object into the pack is then Sokoban's prize achievement
// (invent.js addinv_core1()).  One prize a game.
function mark_prize(owner, oid) {
    let obj = on_hero(oid) ?? on_floor(oid) ?? find_in(game.level.buriedobjlist, oid);
    for (let mon = game.fmon; mon && !obj; mon = mon.nmon)
        obj = find_in(mon.minvent, oid);
    const prizes = game.context.achieveo ??= { mines_prize_oid: 0, mines_prize_otyp: 0,
                                               soko_prize_oid: 0, soko_prize_otyp: 0 };
    if (!obj || game.extension_host.branch?.id !== owner || prizes.soko_prize_oid
        || prizes.soko_prize_otyp || (game.u.uachieved ?? []).includes(ACH_SOKO))
        return false;
    prizes.soko_prize_oid = obj.o_id;
    prizes.soko_prize_otyp = obj.otyp;
    obj.nomerge = 1;
    return true;
}

// --- Monsters ---

// Can step() and shove() move this monster?
const is_movable = mon => mon && !mon.wormno && !mon.mtrapped
    && mon !== game.u.usteed && mon !== game.u.ustuck;

// One step nearer to (x, y), or none.  Of equally good squares the first in
// this scanning order wins, as modules rely on.
async function step(mid, x, y) {
    const mon = find_monster(mid);
    if (!is_movable(mon))
        return false;
    const { mx, my } = mon, is_door = (dx, dy) => IS_DOOR(game.level.at(dx, dy).typ);
    let best = dist2(mx, my, x, y), to = null;
    for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
            const nx = mx + dx, ny = my + dy;
            if (!isok(nx, ny) || !goodpos(nx, ny, mon, 0)
                || (dx && dy && (is_door(mx, my) || is_door(nx, ny)))
                || dist2(nx, ny, x, y) >= best)
                continue;
            best = dist2(nx, ny, x, y);
            to = [nx, ny];
        }
    if (!to)
        return false;
    place_monster(mon, ...to);
    newsym(mx, my);
    newsym(...to);
    return true;
}

async function shove(mid, x, y) {
    const mon = find_monster(mid);
    if (!is_movable(mon) || !isok(x, y) || (x === game.u.ux && y === game.u.uy)
        || (x === mon.mx && y === mon.my) || !goodpos(x, y, mon, 0))
        return false;
    await rloc_to(mon, x, y);
    return true;
}

// The operations on monsters of the module's own types
function monster_api(owner) {
    const own = mid => {
        const mon = find_monster(mid);
        return mon?.data.mod_owner === owner ? mon : null;
    };
    const with_own = (mid, act) => {
        const mon = own(mid);
        return mon ? act(mon) : false;
    };
    return {
        current: mid => {
            const mon = own(mid);
            return mon && { ...monster_view(mon), hp: mon.mhp, max_hp: mon.mhpmax };
        },
        name: async (mid, text) => with_own(mid, mon => {
            if (!text)
                return false;
            christen_monst(mon, text);
            newsym(mon.mx, mon.my);
            return true;
        }),
        create: async ({ id, peaceful, tame, inventory = [] }, x, y) => {
            const type = mons.find(pm => pm.mod_id === id && pm.mod_owner === owner);
            if (!type)
                throw new TypeError(`monster.create: '${id}' is not this module's type`);
            MAP.need_square(x, y);
            inventory.forEach(item => find_type(item.id));
            if (!goodpos(x, y, { data: type, mx: 0, my: 0 }, GP_AVOID_MONPOS))
                return null;
            const mon = makemon(type, x, y, NO_MINVENT | MM_NOMSG
                                            | (peaceful === false ? MM_ANGRY : 0));
            if (!mon)
                return null;
            if (tame) {
                if (!await tamedog(mon, null, false)) {
                    await mongone_async(mon);
                    return null;
                }
            } else if (peaceful) {
                mon.mpeaceful = 1;
                set_malign(mon);
            }
            for (const item of inventory)
                mpickobj(mon, make_object(item));
            return monster_view(mon);
        },
        remove: async (mid, drop) => with_own(mid, async mon => {
            if (drop === true)
                await relobj(mon, 1, false);
            await mongone_async(mon);
            return true;
        }),
        inventory: mid => (own(mid)?.minvent ?? []).map(object_view).reverse() /* newest first */,
        stow: async (mid, oid, containerOid) => with_own(mid, mon => {
            const [obj, box] = [oid, containerOid].map(id =>
                (mon.minvent ?? []).find(o => o.o_id === id));
            if (!obj || !box || obj === box || !Is_container(box) || box.otyp === BAG_OF_TRICKS
                || objects[box.otyp].mod_holds === false || obj.owornmask)
                return false;
            obj_extract_self(obj);
            add_to_container(box, obj);
            box.owt = weight(box);
            newsym(mon.mx, mon.my);
            return true;
        }),
        take: async (mid, oid) => with_own(mid, mon => {
            const obj = on_hero(oid) ?? on_floor(oid);
            if (!obj || obj.owornmask)
                return false;
            const { ox, oy, where } = obj;
            if (where === 'OBJ_INVENT')
                freeinv(obj);
            else
                obj_extract_self(obj);
            if (where === 'OBJ_FLOOR')
                newsym(ox, oy);
            mpickobj(mon, obj);
            return true;
        }),
        anger: async mid => with_own(mid, mon => {
            if (!mon.mpeaceful || mon.mtame)
                return false;
            mon.mpeaceful = 0;
            set_malign(mon);
            return true;
        }),
        flee: async (mid, turns) => with_own(mid, async mon => {
            if (!Number.isInteger(turns) || turns < 1 || turns > 127)
                throw new TypeError('monster.flee: turns must be 1 to 127');
            await monflee(mon, turns, true, false);
            return true;
        }),
        transfer: async (mid, name, x, y) => {
            const lev = ext_find_level(name);
            if (!lev)
                throw new TypeError(`monster.transfer: unknown level '${name}'`);
            if (!Number.isInteger(x) || !Number.isInteger(y) || !isok(x, y))
                return false;
            const mon = own(mid);
            if (mon) {
                const { mx, my } = mon;
                await migrate_to_level(mon, ledger_no(lev), MIGR_EXACT_XY, { x, y });
                newsym(mx, my);
                return true;
            }
            for (let m = game.migrating_mons; m; m = m.nmon)
                if (m.m_id === mid && m.data.mod_owner === owner) {
                    /* see migrate_to_level(): where it is going, and how */
                    [m.mux, m.muy] = [lev.dnum, lev.dlevel];
                    m.mtrack[1] = { x, y };
                    m.mtrack[0] = { x: MIGR_EXACT_XY, y: m.mtrack[0].y };
                    return true;
                }
            return false;
        },
    };
}

// The interface one module gets.  `id` tells whose state, types and listeners
// the operations are about; the ones that need no owner are shared as they are.
export function make_api(id) {
    const L = { globals: {} };
    l_selection_register(L);
    return Object.freeze({
        on: (event, listener) => {
            if (!EVENTS.includes(event) || typeof listener !== 'function')
                throw new TypeError(`cannot listen for '${event}'`);
            (game.extension_host.listeners[event] ??= []).push(listener);
        },
        state: Object.freeze(state_api(id)),
        des: Object.freeze(des_api()),
        selection: Object.freeze({
            area: (x1, y1, x2, y2) => L.globals.selection.area(x1, y1, x2, y2),
        }),
        monster: Object.freeze(monster_api(id)),
        map: Object.freeze({
            getmap: MAP.getmap, canSee: MAP.can_see, isLit: MAP.is_lit, reveal: MAP.reveal,
            setDescription: MAP.set_description, setStructure: MAP.set_structure,
            setTerrain: MAP.set_terrain, reflect: MAP.reflect, unreflect: MAP.unreflect,
            permuteRectangles: MAP.permute_rectangles,
        }),
        hero, passage, teleport, transfer, consume, step, shove,
        createObject: create_object, moveObject: move_object, sendObject: send_object,
        setLock: async (oid, lock, known) => set_lock(id, oid, lock, known),
        markPrize: oid => mark_prize(id, oid),
        moves: () => game.moves,
        monsters: () => {
            const seen = [];
            for (let mon = game.fmon; mon; mon = mon.nmon)
                if (live(mon) && canspotmon(mon))
                    seen.push(monster_view(mon));
            return seen;
        },
        rn2: n => rn2(n),
        displayRn2: n => rn2_on_display_rng(n),
        /* oldest first; game.level.objects is newest first */
        objects_at: (x, y) => game.level.objects.filter(o => o.ox === x && o.oy === y)
            .reverse().map(object_view),
        monsterAt: (x, y) => {
            const mon = isok(x, y) && m_at(x, y);
            return live(mon) ? monster_view(mon) : null;
        },
        pline: text => pline(text),
        yn: question => tty_yn_function(question, 'yn', 'n', false),
        hurtle: (dx, dy, distance) => hurtle(dx, dy, distance, false),
    });
}

const EVENTS = ['cmd_before', 'hero_step', 'monster_lifesave', 'hero_bump', 'hero_kick',
    'hero_climb', 'door_message', 'attack_monster', 'hero_attack_monster', 'object_used',
    'pick_lock', 'pickup', 'monster_action', 'monster_attack_hero', 'monster_killed', 'chat',
    'level_leave', 'level_travel', 'end_turn'];
