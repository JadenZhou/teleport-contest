// livesnap_import.js -- rebuilds a running game from a Livesnap record.
//
// The engine starts as for a new game (options, role, tables), but the
// dungeon, the levels and the hero come from the record.  A level the hero
// has left is built as the current one, then saved to its level file with
// savelev(), so later visits load it as they load any other.

import { restore_bindings } from './cmd.js';
import { get_lua_version } from './mdlib.js';
import { game } from './gstate.js';
import { GameMap } from './game.js';
import { mons, NUMMONS } from './monsters.js';
import { objects, NUM_OBJECTS, LEASH, SADDLE } from './objects.js';
import { WRITING, FREEING, REST_LEVELS, NHCORE_ENTER_TUTORIAL, NHCORE_LEAVE_TUTORIAL } from './const.js';
import { place_monster } from './makemon.js';
import { place_wsegs } from './worm.js';
import { create_region, INSIDE_GAS_CLOUD, EXPIRE_GAS_CLOUD } from './region.js';
import { create_levelfile, getlock } from './files.js';
import { savelev } from './save.js';
import { init_objects, init_oclass_probs } from './o_init.js';
import { init_dungeons } from './dungeon.js';
import { init_artifacts } from './artifact.js';
import { role_init } from './role.js';
import { u_init_misc } from './u_init.js';
import { l_nhcore_init, nhl_init, nhl_loadlua, nhl_callback } from './nhlua.js';
import { set_uasmon } from './polyself.js';
import { adj_erinys } from './attrib.js';
import { max_rank_sz } from './botl.js';
import { phase_of_the_moon, friday_13th } from './calendar.js';
import { vision_reset, vision_recalc } from './vision.js';
import { docrt, bot, flush_screen, show_glyph, show_glyph_cell, glyph_at } from './display.js';
import { extcmdlist } from './func_tab.js';
import { resume_message_window } from './wintty.js';
import { MODULES } from './livesnap_schema.js';
import { DESCRIPTIONS, modules } from './livesnap_export.js';
import { restore_extensions, rebuild_reflections } from './ext_host.js';
import { level_key } from './ext_events.js';
import * as F from './livesnap_fields.js';
import { state_from_wire } from './livesnap_objects.js';
import { cell_from_wire, remembered_terrain } from './livesnap_map.js';
import { glyph_from_wire, glyph_to_wire, wall_set } from './livesnap_glyphs.js';
import { WORN_MASKS, CALLBACKS } from './livesnap_export.js';

const idNumber = F.idNumber;
const targetOf = ref => (ref ? ref.$ref.slice(ref.$ref.lastIndexOf('/') + 1) : null);

function link(list, next = 'nobj') {
    list.forEach((o, i) => { o[next] = list[i + 1] ?? null; });
    return list[0] ?? null;
}

// Every monster and object of the record, by id, as engine structures.
class Things {
    constructor(parts) {
        this.wire = new Map();
        this.made = new Map();
        for (const part of parts)
            for (const kind of ['objects', 'monsters'])
                for (const [id, w] of Object.entries(part.entities[kind] ?? {})) {
                    if (w.id !== id || this.wire.has(id)) throw new Error(`importLivesnap: ${id} is defined twice or under another name`);
                    this.wire.set(id, w);
                }
    }
    get(id) {
        if (!id) return null;
        if (!this.made.has(id)) {
            const w = this.wire.get(id);
            if (!w) throw new Error(`importLivesnap: ${id} is not in the record`);
            if (id.startsWith('object')) this.object(w); else this.monster(w);
        }
        return this.made.get(id);
    }
    ref(ref) { return this.get(targetOf(ref)); }
    all(ids) { return (ids ?? []).map(id => this.get(id)); }

    object(w) {
        const otyp = F.objectType.get(w.type), o = { o_id: idNumber(w.id), otyp, oclass: objects[otyp].oc_class, corpsenm: -1,
            nobj: null, where: WHERE[w.placement.kind] };
        this.made.set(w.id, o);
        F.fromWire(F.OBJECT, w, o);
        state_from_wire(w, o);
        [o.ox, o.oy] = w.position ?? [0, 0];
        if (w.timersAttached) o.timed = w.timersAttached;
        const x = w.extra;
        if (x.givenName || x.attachedMonster || x.associatedIdentity || x.billingWeight) {
            o.oextra = {};
            if (x.givenName) o.oextra.oname = x.givenName;
            if (x.attachedMonster) o.oextra.omonst = this.monsterFields(x.attachedMonster, true);
            const omid = x.billingWeight ?? F.history('monster').get(x.associatedIdentity);
            if (omid) o.oextra.omid = omid;
        }
        if (otyp === LEASH) o.leashmon = w.leashedMonster ? idNumber(targetOf(w.leashedMonster)) : 0;
        const carrier = w.extensions?.['org.nethack.saddle-carrier-history']?.formerCarrier;
        if (otyp === SADDLE && carrier) o.corpsenm = idNumber(carrier);
        if (w.placement.kind === 'migrating') {
            const { destination, migrationOrigin: from, arrival, ...how } = w.placement;
            const to = destination ? F.levelAt(destination.ledger) : { dnum: 0, dlevel: 0 };
            [o.ox, o.oy] = [to.dnum, to.dlevel];
            const origin = F.levelAt(from.ledger);
            [o.omigr_from_dnum, o.omigr_from_dlevel] = [origin.dnum, origin.dlevel];
            o.owornmask = F.arrival.get(arrival) | (how.doNotBreak ? 1024 : 0) | (how.doNotScatter ? 2048 : 0)
                | (how.toSpecies ? 4096 : 0) | (how.leftovers ? 8192 : 0);
            if (how.toSpecies) o.corpsenm = F.migrationTraits.get(how.migrationTraits);
        }
        const contents = this.all(w.contents);
        for (const c of contents) c.ocontainer = o;
        if (contents.length) link(o.cobj = contents);
        return o;
    }

    monster(w) {
        const m = this.monsterFields(w, false);
        this.made.set(w.id, m);
        const pack = this.all(w.inventory).reverse(); // minvent[] is oldest first
        for (const o of pack) { o.ocarry = m; }
        link(m.minvent = pack);
        m.mw = this.ref(w.wielded);
        return m;
    }
    monsterFields(w, remnant) {
        const mnum = F.species.get(w.species), m = { m_id: idNumber(w.id), mnum, data: mons[mnum], minvent: null, mw: null, nmon: null };
        F.fromWire(F.MONSTER, w, m);
        F.fromWire(F.MONSTER_STATUS, w.statuses, m);
        [m.mx, m.my] = w.position ?? [0, 0];
        m.misc_worn_check = Number(w.wornMask) | (w.gearRecheckPending ? 0x20000000 : 0);
        m.migflags = w.speciesLeftovers ? 8192 : 0;
        const t = w.transitState;
        m.mstate = { floor: 0, migrating: 4, limbo: 12, deleted: 2, detached: 1, following: 0 }[w.placement]
            | (t.bubbleMoving ? 0x10 : 0) | (t.endgameFree ? 0x20 : 0) | (t.endgameMigrating ? 0x40 : 0)
            | (t.obliterate ? 0x80 : 0) | (t.stillArriving ? 0x100 : 0);
        if (remnant) m.mstate = 0;
        if (w.destinationLevel) {
            const to = F.level.get(w.destinationLevel), from = F.levelAt(w.originLevel.ledger);
            [m.mux, m.muy] = [to.dnum, to.dlevel];
            m.mtrack = [{ x: F.arrival.get(w.arrivalMode), y: (w.arrivingFromDeeperLevel ? 1 : 0) | (w.originWasWizardTower ? 2 : 0) },
                { x: w.preferredPosition[0], y: w.preferredPosition[1] }, { x: from.dnum, y: from.dlevel }, { x: 0, y: 0 }];
        }
        m.wormno = w.wormState.kind === 'level worm' ? idNumber(w.wormState.wormId) : w.wormState.segmentCount ?? 0;
        appearance_from_wire(w.appearance, m);
        const x = w.extra;
        const part = (key, rows, holder) => { if (x[key]) return holder(F.fromWire(rows, x[key], { parentmid: m.m_id })); };
        part('pet', F.PET, e => { m.edog = e; });
        part('priest', F.PRIEST, e => { m.epri = e; });
        part('minion', F.MINION, e => { m.emin = e; });
        part('vaultGuard', F.GUARD, e => {
            m.egd = e;
            e.fakecorr = x.vaultGuard.fakeCorridor.map(c => {
                const { typ, flags } = remembered_terrain.get(c.state);
                return { fx: c.position[0], fy: c.position[1], ftyp: typ, flags: { doormask: flags, wall_info: flags } };
            });
            while (e.fakecorr.length < 80 + 21) // FCSIZ, the unused ones blank
                e.fakecorr.push({ fx: 0, fy: 0, ftyp: 0, flags: 0 });
        });
        const extra = {};
        if (x.givenName) m.mgivenname = x.givenName;
        part('shopkeeper', F.SHOPKEEPER, e => {
            extra.eshk = e;
            e.billct = e.bill.length;
            e.bill_p = x.shopkeeper.occupancyRecheckPending ? -1000 : e.bill;
        });
        part('bones', F.BONES, e => { extra.ebones = e; });
        if (m.mcorpsenm !== undefined) { extra.mcorpsenm = m.mcorpsenm; delete m.mcorpsenm; }
        if (Object.keys(extra).length) m.mextra = extra;
        Object.assign(m, w.unmodeledState);
        return m;
    }
}
const WHERE = { free: 'OBJ_FREE', 'hero-inventory': 'OBJ_INVENT', deleted: 'OBJ_DELETED', floor: 'OBJ_FLOOR', buried: 'OBJ_BURIED',
    contained: 'OBJ_CONTAINED', 'monster-inventory': 'OBJ_MINVENT', 'shop-bill': 'OBJ_ONBILL', migrating: 'OBJ_MIGRATING' };

function appearance_from_wire(w, m) {
    const kinds = ['self', 'map feature', 'object', 'monster'];
    m.m_ap_type = kinds.indexOf(w.kind) | (w.descriptionKnown ? 8 : 0);
    m.mappearance = [() => 0, k => F.mapSymbol.get(k), k => F.objectType.get(k), k => F.species.get(k)][kinds.indexOf(w.kind)](w.value);
    if (w.altarAlignment) m.mcorpsenm = F.alignToMask(F.align.get(w.altarAlignment));
    if (w.objectSpecies) m.mcorpsenm = F.species.get(w.objectSpecies);
    if (w.fruit) m.mcorpsenm = idNumber(w.fruit);
}

// ---- a level ----

// Builds the level of `part` as the current one.
function build_level(part, things) {
    const g = game, L = g.level = new GameMap();
    const at = Number(part.lastActiveMove), columns = part.map.columns, memory = part.map.memory;
    const reader = i => k => columns[k]?.[i];
    for (let i = 0; i < 80 * 21; i++) {
        const loc = L.at(i % 80, Math.floor(i / 80));
        cell_from_wire(reader(i), loc);
        const seen = memory.rememberedGlyph?.[i];
        const glyph = seen && glyph_from_wire(seen);
        if (glyph) loc.remembered_glyph = glyph;
        else delete loc.remembered_glyph;
    }
    L.lastseentyp = Array.from({ length: 80 }, (_, x) => Array.from({ length: 21 },
        (_, y) => F.terrain.get(memory.lastSeenTerrain?.[y * 80 + x] ?? 'stone')));
    L.flags = F.fromWire(F.LEVEL_FLAGS, part.flags, {});
    g.updest = F.arrivalRegion.get(part.arrival.upDestination);
    g.dndest = F.arrivalRegion.get(part.arrival.downDestination);
    L.doors = (part.doors ?? []).map(F.point.get);
    L.doorindex = L.doors.length;
    build_rooms(L, part);
    const said = part.extensions[DESCRIPTIONS]?.descriptions;
    if (said) g.ext.descriptions[level_key()] = said.map(({ position: [x, y], ...what }) => ({ x, y, ...what }));

    const E = part.entities, order = part.ordering;
    const items = (kind, ids) => (ids ?? []).map(id => E[kind][id]);
    g.stairs = null;
    for (const s of items('stairs', order.stairs).reverse()) {
        g.stairs = { ...F.fromWire(F.STAIRWAY, s, {}), next: g.stairs };
        const { sx: x, sy: y, up, tolev } = g.stairs;
        if (tolev.dnum === g.u.uz.dnum) L[up ? 'upstair' : 'dnstair'] = { x, y };
    }
    const floor = things.all(order.floorObjects);
    // The port reads each pile from the floor chain, so a pile whose order
    // differs from the chain's takes over its objects' places there.
    for (const pile of order.piles ?? []) {
        const wanted = things.all(pile.objects), places = floor.flatMap((o, i) => (wanted.includes(o) ? [i] : []));
        const inChain = places.map(i => floor[i]), boulders = o => (o.otyp === BOULDER ? 0 : 1);
        inChain.sort((a, b) => boulders(a) - boulders(b));
        if (inChain.some((o, i) => o !== wanted[i])) places.forEach((p, i) => { floor[p] = wanted[i]; });
    }
    L.objects = floor;
    L.buriedobjlist = things.all(order.buriedObjects);
    link(L.objects);
    link(L.buriedobjlist);
    L.traps = items('traps', order.traps).map(t => trap_from_wire(t));
    L.head_engr = link(items('engravings', order.engravings).map(e => {
        const ep = F.fromWire(F.ENGRAVING, e, {});
        ep.actual_off = (e.recoverableText ?? e.actualText).length - e.actualText.length;
        ep.remembered_off = (e.recoverableRememberedText ?? e.rememberedText).length - e.rememberedText.length;
        return ep;
    }), 'nxt_engr');
    if (!L.head_engr) delete L.head_engr;
    const graves = link((E.cemetery ?? []).map(c => F.fromWire(F.CEMETERY, c, {})), 'next');
    if (graves) L.bonesinfo = graves;
    L.damagelist = link((E.shopDamage ?? []).map(d => {
        const { typ, flags } = remembered_terrain.get(d.originalTerrain);
        return { when: Number(d.createdMove), cost: Number(d.repairCost), place: F.point.get(d.position), typ, flags };
    }), 'next');
    if (!L.damagelist) delete L.damagelist;

    const monsters = things.all(order.monsters);
    g.fmon = link(monsters, 'nmon');
    build_worms(items('worms', order.worms), things);
    for (const m of monsters) {
        if (m.mstate & 0xf || targetOf(g.livesnap_steed) === `monster:${m.m_id}`) continue;
        const { mstate } = m;
        place_monster(m, m.mx, m.my);
        m.mstate = mstate;
        if (m.wormno) place_wsegs(m, null);
    }
    for (const r of Object.values(part.rooms ?? {}))
        if (r.resident) room_at(L, idNumber(r.id)).resident = things.ref(r.resident);
    L.regions = items('regions', order.regions).map(r => region_from_wire(r, at));
    L.max_regions = part.regionAllocationCapacity ?? L.regions.length;
    build_water(part.waterLevel);
    g.exclusion_zones = link((part.exclusions ?? []).map(z => ({ zonetype: F.EXCLUSION.get(z.type), ...F.rect.get(z.rectangle) })), 'next');
    const track = part.heroTrack;
    g._track = { utcnt: track.count, utpnt: track.nextIndex, utrack: track.slots.map(F.point.get) };
    return at;
}
const BOULDER = F.objectType.get('boulder');
const room_at = (L, n) => (n > 40 ? L.subrooms[n - 41] : L.rooms[n]);

function build_rooms(L, part) {
    const rooms = Object.values(part.rooms ?? {}), inner = [];
    const main = [];
    for (const w of rooms) {
        const n = idNumber(w.id), r = F.fromWire(F.ROOM, w, { nsubrooms: w.subrooms?.length ?? 0, sbrooms: [], resident: null });
        r.roomnoidx = n;
        r.needfill = w.needsFilling ? (w.fillingMode ? 2 : 1) : 0;
        (n > 40 ? inner : main)[n > 40 ? n - 41 : n] = r;
    }
    for (const w of rooms)
        (idNumber(w.id) > 40 ? inner : main)[idNumber(w.id) % 41].sbrooms = (w.subrooms ?? []).map(id => inner[idNumber(id) - 41]);
    L.nroom = main.length;
    L.nsubroom = inner.length;
    L.subrooms = inner;
    L.rooms = main;
    L.rooms[L.nroom] = { hx: -1 };
    inner.forEach((r, i) => { L.rooms[41 + i] = r; });
}

function trap_from_wire(w) {
    const t = F.fromWire(F.TRAP, w, { launch: { x: -1, y: -1 } });
    const spot = w.destinationPosition ?? w.launchPosition;
    if (spot) t.launch = F.point.get(spot);
    if (w.secondaryLaunchPosition) t.launch2 = F.point.get(w.secondaryLaunchPosition);
    if (w.adjacentPitMask !== undefined) t.conjoined = w.adjacentPitMask;
    if (w.noteIndex !== undefined) t.tnote = w.noteIndex;
    return t;
}

function build_worms(worms, things) {
    game.wheads = game.wtails = game.wgrowtime = null;
    for (const w of worms) {
        const n = idNumber(w.id), segments = w.segments.map(([wx, wy]) => ({ wx, wy }));
        game.wheads ??= new Array(32).fill(null);
        game.wtails ??= new Array(32).fill(null);
        game.wgrowtime ??= new Array(32).fill(0);
        things.ref(w.monster).wormno = n;
        game.wtails[n] = link(segments, 'nseg');
        game.wheads[n] = segments.at(-1);
        game.wgrowtime[n] = Number(w.nextGrowthMove);
    }
}

function region_from_wire(w, at) {
    const reg = create_region(w.rectangles.map(F.rect.get), w.rectangles.length);
    const inside = w.monstersInside.map(idNumber);
    return Object.assign(reg, {
        inside_f: INSIDE_GAS_CLOUD, expire_f: EXPIRE_GAS_CLOUD, arg: { a_int: w.damage },
        glyph: F.mapSymbol.get(w.displaySymbol),
        attach_2_u: w.attachment.kind === 'hero', attach_2_m: w.attachment.kind === 'monster' ? idNumber(targetOf(w.attachment.monster)) : 0,
        enter_msg: w.enterMessage ?? null, leave_msg: w.leaveMessage ?? null,
        ttl: w.expirationMove === null || w.expirationMove === undefined ? -1 : Number(w.expirationMove) - at,
        player_flags: (w.heroInside ? 1 : 0) | (w.blamedOnHero ? 0 : 2), monsters: inside, n_monst: inside.length,
        max_monst: w.monsterRosterCapacity ?? inside.length, visible: !!w.visible,
    });
}

function build_water(w) {
    const g = game;
    g.bbubbles = g.ebubbles = g.hero_bubble = null;
    if (!w) return;
    const { lowX, highX, lowY, highY } = w.bounds;
    Object.assign(g, { wl_xmin: lowX - 1, wl_xmax: highX + 1, wl_ymin: lowY - 1, wl_ymax: highY + 1 });
    let prev = null;
    for (const id of w.order) {
        const b = w.bubbles[id];
        const made = { x: b.origin[0], y: b.origin[1], dx: b.velocity.dx, dy: b.velocity.dy, bm: [b.width, b.height, ...b.rows], cons: null, next: null, prev };
        if (prev) prev.next = made; else g.bbubbles = made;
        if (id === w.heroSteeringBubble) g.hero_bubble = made;
        prev = made;
    }
    g.ebubbles = prev;
}

// The timers and lights whose object, monster or square is on `partId`
// ('global' for the rest), as the engine's chains.
function build_timers(G, things, home) {
    const batches = new Map();
    for (const id of G.scheduler.timerQueue) {
        const w = G.entities.timers[id], onLevel = w.kind === 'level';
        const part = onLevel ? w.target.level : home(targetOf(w.target));
        const arg = onLevel ? { a_long: (w.target.position[0] << 16) | w.target.position[1] } : { a_obj: things.ref(w.target) };
        const t = { timeout: Number(w.deadline), tid: idNumber(w.id), kind: onLevel ? 1 : 3, func_index: F.timerAction.get(w.action), arg, needs_fixup: 0 };
        batches.set(part, [...(batches.get(part) ?? []), t]);
    }
    return batches;
}
function build_lights(record, things) {
    const { global: G } = record.game.parts, batches = new Map();
    for (const { $ref } of G.ordering.lightSources) {
        const part = $ref.split('#')[0] || 'global', w = record.game.parts[part].entities.lightSources[$ref.slice($ref.lastIndexOf('/') + 1)];
        const thing = w.heroAttached ? game.youmonst : things.ref(w.target), isObject = !w.heroAttached && targetOf(w.target).startsWith('object');
        const ls = { x: 0, y: 0, range: w.radius, type: isObject ? 0 : 1, id: isObject ? { a_obj: thing } : { a_monst: thing }, flags: 0 };
        batches.set(part, [...(batches.get(part) ?? []), ls]);
    }
    return batches;
}

// ---- the game ----

const hexes = list => list.map(h => BigInt(`0x${h}`));
const isaac64 = w => ({ a: BigInt(`0x${w.accumulator}`), b: BigInt(`0x${w.lastResult}`), c: BigInt(`0x${w.counter}`), n: w.remaining,
    r: hexes(w.results), m: hexes(w.memory) });

function hero_from_wire(w, u, things) {
    F.fromWire(F.HERO, w, u);
    for (const part in F.HERO_PARTS) F.fromWire(F.HERO_PARTS[part], w[part], u);
    [u.tx, u.ty] = w.travelTarget ?? [u.tx || 0, u.ty || 0];
    const how = w.destinationType;
    u.utolev = w.destinationLevel ? F.level.get(w.destinationLevel) : { dnum: 0, dlevel: 0 };
    u.utotype = { ordinary: 0, stairs: 1, falling: 2, portal: 4 }[how.mechanism] | (how.removePortal ? 0x10 : 0) | (how.deferred ? 0x20 : 0);
    F.ATTRIBUTES.forEach((k, i) => {
        const a = w.attributes[k];
        [u.acurr.a[i], u.amax.a[i], u.abon.a[i], u.aexe.a[i], u.atemp.a[i], u.atime.a[i]]
            = [a.current, a.maximum, a.bonus, a.exercise, a.temporary, a.temporaryTimeout];
    });
    for (const e of F.ENUMS.property) F.fromWire(F.PROPERTY, w.properties[e.key], u.uprops[e.cIndex]);
    u.utrap = w.trap.remainingTurns;
    u.utraptype = F.trappedIn.get(w.trap.kind);
    u.uswallow = w.swallowing.active ? 1 : 0;
    u.uswldtim = w.swallowing.swallowedTurns;
    u.ustuck = things.ref(w.swallowing.stuckTo);
    u.usteed = things.ref(w.riding.steed);
    u.ugallop = w.riding.gallopTurns;
    u.urideturns = Number(w.riding.totalRidingTurns);
    u.bc_felt = w.punishment.feltMask;
    u.bc_order = { '': 0, 'ball,chain': 1, 'chain,ball': 2 }[(w.punishment.displayOrder ?? []).join()];
    const under = g => (g.kind === 'monster' && g.species === 'giant ant' ? 0 : glyph_from_wire(g) ?? null);
    u.bglyph = under(w.punishment.ballUnderlyingGlyph);
    u.cglyph = under(w.punishment.chainUnderlyingGlyph);
    u.weapon_slots = w.skills.slots;
    u.skills_advanced = w.skills.advances;
    u.skill_record = (w.skills.advancementHistory ?? []).map(F.skill.get);
    u.twoweap = w.skills.twoWeaponing ? 1 : 0;
    u.weapon_skills = [];
    for (const e of F.ENUMS.skill) {
        const s = w.skills.skills[e.key];
        if (s) u.weapon_skills[e.cIndex] = { skill: s.current, max_skill: s.maximum, advance: s.advance };
    }
    u.uachieved = (w.achievements ?? []).map(a => F.achievement.get(a.achievement) * (a.gender === 'female' ? -1 : 1));
}
const spells_from_wire = (list, size) => Array.from({ length: size }, (_, i) => (list?.[i]
    ? { sp_id: F.objectType.get(list[i].spell), sp_lev: list[i].level, sp_know: list[i].knowledge } : { sp_id: 0, sp_lev: 0, sp_know: 0 }));

const SANDBOX = { flags: 0, memlimit: 1 << 24, steps: 0, perpcall: 1 << 20 };
function dungeon_from_wire(D) {
    const g = game, topo = g.dungeon_topology, dnums = new Map();
    // a record holds the ruleset's dungeons by name, in no order
    g.dungeons.slice(0, g.n_dgns).forEach((d, i) => dnums.set(d.dname, i));
    if (dnums.size !== Object.keys(D.dungeons).length || Object.keys(D.dungeons).some(k => !dnums.has(k)))
        throw new Error('importLivesnap: the record has other dungeons than this ruleset');
    for (const [name, w] of Object.entries(D.dungeons)) F.fromWire(F.DUNGEON, w, g.dungeons[dnums.get(name)]);
    for (const [k, field] of Object.entries(F.DUNGEON_ROLES)) topo[field] = dnums.get(D[k]);
    for (const [k, field] of Object.entries(F.LEVEL_ANCHORS))
        topo[field] = D.levelAnchors[k] ? F.level.get(D.levelAnchors[k]) : { dnum: 0, dlevel: 0 };
    const end = e => (e.kind === 'unplaced' ? { dnum: g.n_dgns, dlevel: 0 } : F.level.get(e.level));
    g.branches = link(D.branchOrder.map(id => D.branches[id]).map(b => ({ id: idNumber(b.id), type: F.BRANCH_TYPE.get(b.type),
        end1: end(b.endpointA), end2: end(b.endpointB), end1_up: b.endOrientation === 'endpoint A upward' ? 1 : 0 })), 'next');
    g.sp_levchn = link(D.specialLevelOrder.map(id => F.fromWire(F.SPECIAL_LEVEL, D.specialLevels[id], {})), 'next');
    g.level_info = [];
    for (const l of Object.values(D.generatedLevels))
        g.level_info[idNumber(l.level)] = { flags: (l.visited ? 1 : 0) | (l.partExists ? 4 : 0) };
    g.bubbles_up = D.planeBubbleTraversal === 'forward';
    if (D.invocationPosition) g.inv_pos = F.point.get(D.invocationPosition);
    // a themed-rooms script keeps the order in which it shuffled the alignments
    g.luathemes = [];
    for (const [name, w] of Object.entries(D.dungeons)) {
        if (!w.themedRoomsAlignmentOrder) continue;
        const themes = nhl_init(SANDBOX);
        nhl_loadlua(themes, w.themedRooms);
        themes.globals.align = w.themedRoomsAlignmentOrder.map(k => ({ lawful: 'law', neutral: 'neutral', chaotic: 'chaos' }[k]));
        g.luathemes[dnums.get(name)] = themes;
    }
}

function knowledge_from_wire(K, overlays) {
    const slots = new Map(F.all_types('object').map(e => [e.cIndex, overlays.objectDefinitions[e.key]]));
    for (const e of F.ENUMS.objectAppearance) slots.set(e.cIndex, overlays.appearanceDefinitions[e.key]);
    for (const [i, w] of slots) {
        Object.assign(objects[i], { oc_color: F.color.get(w.color), oc_material: F.material.get(w.material), oc_tough: w.tough ? 1 : 0,
            oc_descr_idx: w.descriptionSource ? F.objectRow.get(w.descriptionSource) : i });
        if (w.generationProbability !== undefined) objects[i].oc_prob = w.generationProbability;
        const aim = F.AIMS.indexOf(w.directionBehavior); // the wand of nothing's is random
        if (aim > 0) objects[i].oc_dir = aim;
    }
    for (const e of F.all_types('object')) {
        const o = objects[e.cIndex], w = K.objectTypeKnowledge[e.key];
        o.oc_name_known = w.nameKnown ? 1 : 0;
        o.oc_encountered = w.encountered ? 1 : 0;
        o.oc_uname = w.userName ?? null;
        for (const [field, key] of [['oc_sell_minseen', 'sellPriceMinimumSeen'], ['oc_sell_maxseen', 'sellPriceMaximumSeen'],
            ['oc_buy_minseen', 'buyPriceMinimumSeen'], ['oc_buy_maxseen', 'buyPriceMaximumSeen']])
            if (w[key] !== null && w[key] !== undefined) o[field] = Number(w[key]);
    }
    game.disco = discoveries_from_wire(K.objectDiscoveries);
    const branches = new Map();
    for (let b = game.branches; b; b = b.next) branches.set(`branch:${b.id}`, b);
    const seen = Object.values(K.levelOverview ?? {}).map(w => {
        const rooms = Array.from({ length: 82 }, () => ({ seen: 0, untended: 0 }));
        for (const r of w.rooms ?? []) rooms[idNumber(r.room)] = { seen: r.seen ? 1 : 0, untended: r.untended ? 1 : 0 };
        return { br: w.knownBranch ? branches.get(w.knownBranch) : null, lev: F.level.get(w.level),
            feat: F.fromWire(F.OVERVIEW_FEATURES, w.features, {}), flags: F.fromWire(F.OVERVIEW_FLAGS, w.flags, { spare1: 0 }),
            custom: w.customName ?? null, custom_lth: w.customName?.length ?? 0, msrooms: rooms,
            final_resting_place: link((w.finalRestingPlaces ?? []).map(c => F.fromWire(F.CEMETERY, c, {})), 'next') };
    });
    seen.sort((a, b) => a.lev.dnum - b.lev.dnum || a.lev.dlevel - b.lev.dlevel);
    game.mapseenchn = link(seen, 'next');
}
// disco[] keeps each class's discoveries from the class's first slot on.
function discoveries_from_wire(keys) {
    const disco = new Array(NUM_OBJECTS).fill(0), next = {};
    for (const otyp of (keys ?? []).map(F.objectType.get)) {
        const cls = objects[otyp].oc_class;
        next[cls] ??= game.bases[cls];
        disco[next[cls]++] = otyp;
    }
    return disco;
}
function vitality_from_wire(vitality, eggs) {
    const G_NOCORPSE = 0x10, KNOWS_EGG = 8, all = [];
    for (const e of F.all_types('monster')) {
        const v = all[e.cIndex] = F.vitality.get(vitality[e.key]);
        v.mvflags |= (mons[e.cIndex].geno & G_NOCORPSE) | (eggs?.[e.key] ? KNOWS_EGG : 0);
    }
    return all;
}

function progress_from_wire(P) {
    const g = game, killer = k => F.fromWire(F.KILLER, k, {});
    g.quest_status = F.fromWire(F.QUEST, P.quest, g.quest_status ?? {});
    for (const e of F.all_types('artifact'))
        if (P.artifacts[e.key]) F.fromWire(F.ARTIFACT, P.artifacts[e.key], g.artiexist[e.cIndex]);
    (P.artifactDiscoveryOrder ?? []).forEach((k, i) => { g.artidisco[i] = F.artifact.get(k); });
    if (P.remainingOracles?.length)
        Object.assign(g, { oracle_loc: P.remainingOracles.map(Number), oracle_cnt: P.remainingOracles.length, oracle_flg: 1 });
    g.tune = P.castleTune;
    g.killer = { id: 0, format: 0, name: '', ...(P.immediateKiller && killer(P.immediateKiller)),
        next: link((P.delayedKillers ?? []).map(k => ({ id: F.ENUMS.property.find(e => e.key === k.property).cIndex, ...killer(k) })), 'next') };
}

function context_from_wire(C, things) {
    const g = game, c = g.context;
    F.fromWire(F.CONTEXT, C, c);
    F.fromWire(F.STATICS, C, g);
    const held = (ref, key) => { const o = things.ref(ref); return { [key]: o, o_id: o?.o_id ?? 0 }; };
    const bit = v => (v ? 1 : 0);
    const d = C.digging, v = C.meal, e = C.engraving, x = C.lockAttempt;
    c.digging = { effort: d.effort, level: d.level ? F.level.get(d.level) : { dnum: 0, dlevel: 0 }, pos: F.point.get(d.position),
        lastdigtime: Number(d.lastDigMove), down: !!d.down, chew: !!d.chewing, warned: !!d.warned, quiet: !!d.quiet };
    c.victual = { ...held(v.object, 'piece'), usedtime: v.usedTurns, reqtime: v.requiredTurns, nmod: v.nutritionPerTurnCode,
        canchoke: bit(v.couldChoke), fullwarn: bit(v.fullWarningGiven), eating: bit(v.eating), doreset: bit(v.resetAtTurnEnd) };
    c.tin = { ...held(C.tin.object, 'tin'), usedtime: C.tin.usedTurns, reqtime: C.tin.requiredTurns };
    c.spbook = { ...held(C.spellbook.object, 'book'), delay: C.spellbook.remainingDelay };
    c.engraving = { text: e.text, nextc: e.nextCharacterIndex, stylus: things.ref(e.stylus), type: F.engravingType.get(e.type),
        pos: F.point.get(e.position), actionct: e.actionCount };
    const pole = things.ref(C.polearm.lastTarget), warn = C.warningTarget, speciesidx = F.speciesOrNull.get(warn.species);
    c.polearm = { hitmon: pole, m_id: pole?.m_id ?? 0 };
    c.warntype = { obj: F.migrationTraits.get(warn.objectTraits), polyd: F.migrationTraits.get(warn.polymorphedTraits), speciesidx,
        species: speciesidx >= 0 ? mons[speciesidx] : null };
    if (x) {
        const m = x.method, spot = x.target?.kind === 'door' ? x.target.position : x.door;
        g.xlock = { door: spot ? g.level.at(...spot) : null, box: things.ref(x.box), chance: x.successChance, usedtime: x.usedTurns,
            magic_key: !!x.magicKey, picktyp: m.kind === 'picking' ? F.objectType.get(m.tool) : bit(m.force === 'blade') };
    }
    const entry = { key: q => ({ typ: 'key', key: q.character }), command: q => ({ typ: 'ec', fn: extcmdlist.find(k => k.ef_txt === q.command)?.ef_funct }),
        direction: ({ direction: { dx, dy, dz } }) => ({ typ: 'dir', dirx: dx, diry: dy, dirz: dz }),
        'user input': () => ({ typ: 'userinput' }), integer: q => ({ typ: 'int', intval: q.value }) };
    g.cmdq_repeat = (C.repeatCommand ?? []).map(q => entry[q.kind](q));
    if (C.rememberedTravelTarget) g.iflags.travelcc = F.point.get(C.rememberedTravelTarget);
    g.align_shift_oldmoves = Number(C.monsterAlignmentCacheMove ?? 0);
    g.align_shift_lev = null;
    for (let s = g.sp_levchn; s && C.monsterAlignmentCacheSpecialLevel; s = s.next)
        if (F.level.put(s.dlevel) === C.monsterAlignmentCacheSpecialLevel) g.align_shift_lev = s;
}

function history_from_wire(H) {
    const g = game, win = g.tty_wins[g.WIN_MESSAGE], move = m => (m?.move ? Number(m.move) : null);
    F.fromWire(F.HISTORY_STATICS, H, g);
    const rows = win.rows, list = H.messages ?? [], n = list.length;
    win.data = new Array(rows).fill(undefined);
    win.moves = new Array(rows).fill(null);
    // with oldestAtNextWrite, slot 0 holds the oldest entry and is written next
    list.forEach((m, i) => {
        const at = H.oldestAtNextWrite && i ? rows - n + i : i;
        win.data[at] = m.text;
        win.moves[at] = move(m);
    });
    win.maxrow = H.oldestAtNextWrite ? 0 : n % rows;
    win.maxcol = (win.maxrow - (H.messageRecallOffset ?? 0) + rows) % rows;
    g.toplines = H.pendingMessage?.text ?? '';
    g.toplines_move = move(H.pendingMessage);
    g.gamelog = link((H.gameLog ?? []).map(l => ({ turn: Number(l.move), flags: F.logAttributes.get(l.attributes), text: l.text })), 'next');
    if (H.versionInformationInitialized) get_lua_version();
    if (H.wishHistory?.length) g.wish_history = [...H.wishHistory];
}

function tutorial_from_wire(T, things) {
    const g = game, S = T?.suspension;
    if (T?.hungerWarningCompleted) g.luacore.globals.tutorial_events[0] = undefined;
    if (!S) return;
    const u = structuredClone({ ...g.u, ustuck: null, usteed: null, bglyph: null, cglyph: null });
    hero_from_wire(S.hero, u, things);
    Object.assign(g, { gmst_stored: true, gmst_moves: Number(S.moves), gmst_ubak: u, gmst_invent: link(things.all(S.hero.inventory)),
        gmst_disco: discoveries_from_wire(S.objectDiscoveries), gmst_mvitals: vitality_from_wire(S.monsterVitality, S.eggKnowledge),
        gmst_spl_book: spells_from_wire(S.hero.spells, g.spl_book.length) });
}

function player_from_wire(P) {
    game.plname = P.name;
    Object.assign(game.flags, { initrole: F.role.get(P.role), initrace: F.race.get(P.race), initgend: F.gender.get(P.initialGender),
        initalign: F.ENUMS.alignment.find(e => e.key === P.alignment).cIndex, female: F.gender.get(P.gender) });
}

// game.ext as recorded; modules the record leaves out stay disabled
const ext_from_wire = ({ modules = [], moduleState = {} } = {}) =>
    ({ ...game.ext, enabled: modules.map(m => m.id), modules, state: structuredClone(moduleState) });

// Fills in a game that jsmain.js has started as far as its options and
// windows (NethackGame._start).
export async function restore_from_record(record) {
    const g = game, { parts, manifest } = record.game, G = parts.global, H = G.hero;
    getlock();
    await restore_extensions(ext_from_wire(G.extensions[MODULES]));
    const facts = ({ moduleState, ...rest } = {}) => JSON.stringify(Object.entries(rest).sort().map(([k, list]) => [k, list.map(t => [t.id ?? t.key, t.version ?? t.like, t.namespace])]));
    if (facts(modules()[MODULES]) !== facts(G.extensions[MODULES]))
        throw new Error("importLivesnap: the record's modules or their types are not those configured");
    g.program_state.restoring = REST_LEVELS;
    // what newgame() sets up before it makes the first level
    g.mvitals = vitality_from_wire(G.progress.monsterVitality, G.knowledge.eggKnowledge);
    init_objects();
    player_from_wire(G.player);
    g.flags.pantheon = F.pantheon.get(G.gameplayFlags.selectedPantheon); // a priest's gods
    await role_init();
    init_dungeons();
    init_artifacts();
    await u_init_misc();
    l_nhcore_init();
    player_from_wire(G.player);

    dungeon_from_wire(G.dungeon);
    knowledge_from_wire(G.knowledge, G.staticOverlays);
    F.fromWire(F.GAMEPLAY_FLAGS, G.gameplayFlags, g);
    restore_bindings(G.gameplayFlags.commandBindings ?? []);
    const { data: script } = G.scriptState;
    for (const [k, hook, fn] of CALLBACKS)
        if (script.callbacks[k]?.length) nhl_callback(hook, fn);
    for (const hook of [NHCORE_ENTER_TUTORIAL, NHCORE_LEAVE_TUTORIAL])
        g.nhcore_call_available[hook] = script.tutorialTransitionAvailable ?? true;
    if (script.questTextLoaded) {
        g.questlua = nhl_init(SANDBOX);
        nhl_loadlua(g.questlua, 'quest.lua');
    }

    const things = new Things(Object.values(parts).filter(p => p.entities));
    const homes = new Map();
    for (const part of Object.values(parts))
        for (const kind of ['objects', 'monsters'])
            for (const id in part.entities?.[kind] ?? {}) homes.set(id, part.partId);
    const timers = build_timers(G, things, id => homes.get(id)), lights = build_lights(record, things);
    const make_current = ({ part: { partId } }) => {
        const part = parts[partId];
        g.u.uz = F.level.get(part.levelId);
        g.moves = build_level(part, things);
        g.billobjs = link(things.all((G.ordering.billObjects ?? []).filter(id => homes.get(targetOf(things.wire.get(id).placement.shopkeeper)) === partId)));
        g.timer_base = link(timers.get(partId) ?? [], 'next');
        g.light_base = link(lights.get(partId) ?? [], 'next');
    };
    g.livesnap_steed = H.riding.steed;
    const current = manifest.levels.find(l => l.levelId === manifest.currentLevel);
    for (const level of manifest.levels) {
        if (level === current) continue;
        make_current(level);
        g.omoves = g.moves;
        const n = idNumber(level.levelId), nhfp = create_levelfile(n, { v: '' });
        nhfp.mode = WRITING | FREEING;
        savelev(nhfp, n);
        nhfp.onclose(nhfp);
    }
    make_current(current);
    delete g.livesnap_steed;
    // this level's timers precede or mix with the global ones as recorded
    const here = current.part.partId, isHere = part => part === here || part === 'global';
    g.timer_base = link(in_recorded_order(G.scheduler.timerQueue.map(id => {
        const w = G.entities.timers[id];
        return w.kind === 'level' ? w.target.level : homes.get(targetOf(w.target));
    }), timers, isHere), 'next');
    g.light_base = link(in_recorded_order(G.ordering.lightSources.map(({ $ref }) => $ref.split('#')[0] || 'global'), lights, isHere), 'next');
    g.program_state.restoring = 0;

    const I = G.identity, now = Number(G.time.moves);
    Object.assign(g, { moves: now, omoves: now, hero_seq: Number(I.heroSequence), timer_id: Number(I.nextTimer),
        add_branch_id: Number(I.nextDungeonBranch), urealtime: { realtime: 0, start_timing: 0, finish_time: 0 } });

    hero_from_wire(H, g.u, things);
    g.invent = link(things.all(H.inventory));
    for (const [k, slot] of Object.entries(F.EQUIPMENT)) g[slot] = things.ref(H.equipment[k]);
    g.uball = things.ref(H.punishment.ball);
    g.uchain = things.ref(H.punishment.chain);
    g.unweapon = !!H.equipment.showBashingReminder;
    appearance_from_wire(H.polymorph.appearance, g.youmonst);
    g.spl_book = spells_from_wire(H.spells, g.spl_book?.length ?? 43);
    g.migrating_objs = link(things.all(G.ordering.migratingObjects));
    g.migrating_mons = link(things.all(G.ordering.migratingMonsters), 'nmon');
    g.mydogs = link(things.all(G.ordering.followersInTransit), 'nmon');
    progress_from_wire(G.progress);
    const P = G.player;
    Object.assign(g, { pl_character: P.characterCode, dogname: P.dogName, catname: P.catName, horsename: P.horseName, pl_fruit: P.fruitName });
    if (P.preferredPet) g.preferred_pet = { kitten: 'c', 'little dog': 'd', pony: 'h' }[P.preferredPet];
    g.ffruit = link(G.staticOverlays.fruits.map(f => ({ fname: f.name, fid: idNumber(f.id) })), 'nextf');
    context_from_wire(G.commandContext, things);
    g.context.ident = Number(I.nextEntity);
    history_from_wire(G.history);
    tutorial_from_wire(G.tutorial, things);

    // derived state, as dorecover() rebuilds it
    g.flags.moonphase = phase_of_the_moon(); // without moveloop_preamble()'s remarks
    g.flags.friday13 = friday_13th();
    rebuild_form();
    adj_erinys(g.u.ualign.abuse || 0);
    init_oclass_probs();
    max_rank_sz();
    vision_reset();
    g.vision_full_recalc = 1;
    g.program_state.something_worth_saving = g.program_state.in_moveloop = 1;
    g.program_state.beyond_savefile_load = 1;
    rebuild_reflections();
    await redraw(parts.presentation);
    // nothing above may leave a mark on the generators
    g.coreCtx = isaac64(G.rng.core);
    g.dispCtx = isaac64(G.rng.display);
}

function in_recorded_order(partOf, batches, wanted) {
    const left = new Map([...batches].map(([part, list]) => [part, [...list]]));
    return partOf.flatMap(part => { const next = left.get(part).shift(); return wanted(part) ? [next] : []; });
}

// set_uasmon() for the hero's present form, keeping what the record says of
// the properties it would grant.
function rebuild_form() {
    const { u, youmonst, context } = game, props = u.uprops.map(p => ({ ...p })), { warntype } = context, { umovement } = u;
    set_uasmon();
    u.umovement = umovement;
    u.uprops.forEach((p, i) => Object.assign(p, props[i]));
    context.warntype = warntype;
    youmonst.cham = u.mcham;
}

async function redraw(P) {
    const g = game, walls = wall_set(g.u.uz), { toplines, toplines_move, moves } = g;
    if (P?.mapWindow) F.fromWire(F.MAP_WINDOW, P.mapWindow, g.iflags);
    if (P?.displayOptions) F.fromWire(F.DISPLAY_OPTIONS, { useColor: true, useInverse: true, ...P.displayOptions }, g.iflags);
    // a hallucinating hero's redraw would remember new pictures
    const spots = Array.from({ length: 80 * 21 }, (_, i) => g.level.at(i % 80, Math.floor(i / 80)));
    const memory = spots.map(loc => loc.remembered_glyph);
    const { bc_felt } = g.u;
    await docrt();
    if (g.u.uswallow) vision_recalc(2); // docrt() leaves the last view of a swallowed hero
    g.u.bc_felt = bc_felt;
    spots.forEach((loc, i) => { if (memory[i]) loc.remembered_glyph = memory[i]; else delete loc.remembered_glyph; });
    if (P?.drawnGlyphs) {
        const drawn = new Map(P.drawnGlyphs.map(d => [d.y * 80 + d.x, d.glyph]));
        for (let y = 0; y < 21; y++)
            for (let x = 1; x < 80; x++) {
                const want = drawn.get(y * 80 + x) ?? glyph_to_wire(g.level.at(x, y).remembered_glyph, walls);
                if (same_glyph(want, glyph_to_wire(glyph_at(x, y), walls))) continue;
                const glyph = glyph_from_wire(want);
                if (glyph) show_glyph(x, y, glyph);
                else show_glyph_cell(x, y, ' ', 8, false, 0, 'cmap', false, { unexplored: true });
            }
    }
    if (P?.statusTimeShown) {
        g.moves = Number(P.statusTimeShown);
        bot();
        g.moves = moves;
    }
    Object.assign(g, { toplines, toplines_move });
    resume_message_window(P?.messageWindow?.currentMessages?.join('\n') ?? '', !!P?.messageWindow?.requiresAcknowledgement);
    await flush_screen(1);
}
const same_glyph = (a, b) => (a && typeof a === 'object' && b
    ? [...new Set([...Object.keys(a), ...Object.keys(b)])].every(k => same_glyph(a[k], b[k])) : (a || null) === (b || null));
