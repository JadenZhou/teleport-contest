// livesnap_import.js -- rebuilds a running game from a Livesnap record.
//
// By the time restore_from_record(), at the end of this file, is called, the
// record has been checked (livesnap_schema.js) and the engine started as for
// any game: options, key bindings, windows, generators seeded.  Then:
//   1. the record's modules are installed, and with them their types;
//   2. role, object tables, dungeon and quest are set up as for a new game, and
//      what the record says of them is written over that;
//   3. each level the hero has left is built as the current one and saved to
//      its level file with savelev(), so that later visits load it as they
//      load any other.  The current level is built last and stays;
//   4. the hero, inventory, knowledge, turn state and messages are filled in;
//   5. what is not in a record is worked out from the rest, and the screen is
//      drawn;
//   6. the generators get the recorded state, last, so that nothing before
//      this can have advanced them.
//
// The tables of livesnap_fields.js are read with fromWire() here and with
// toWire() in livesnap_export.js, whose functions these mirror.

import { notice_mon_off, notice_mon_on } from './hack.js';
import * as F from './livesnap_fields.js';
import { restore_bindings } from './cmd.js';
import { get_lua_version } from './mdlib.js';
import { NO_COLOR } from './terminal.js';
import { Is_rogue_level, PRIMARYSET, ROGUESET, WRITING, FREEING, REST_LEVELS, NHCORE_ENTER_TUTORIAL,
    NHCORE_LEAVE_TUTORIAL, COLNO, ROWNO, MAXNROFROOMS, MAX_NUM_WORMS, FCSIZ, I_SPECIAL, MV_KNOWS_EGG, TIMER_LEVEL,
    TIMER_OBJECT, LS_OBJECT, LS_MONSTER, VISITED, LFILE_EXISTS, M_AP_F_DKNOWN, MON_OFF_MAP_BITS, REG_HERO_INSIDE,
    REG_NOT_HEROS } from './const.js';
import { game } from './gstate.js';
import { GameMap } from './game.js';
import { mons, G_NOCORPSE } from './monsters.js';
import { objects, NUM_OBJECTS, LEASH, SADDLE } from './objects.js';
import { place_monster } from './makemon.js';
import { place_wsegs } from './worm.js';
import { create_region, INSIDE_GAS_CLOUD, EXPIRE_GAS_CLOUD } from './region.js';
import { create_levelfile, getlock, set_savefile_name } from './files.js';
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
import { resume_message_window } from './wintty.js';
import { MODULES } from './livesnap_schema.js';
import { CALLBACKS, modules } from './livesnap_export.js';
import { restore_extensions, rebuild_reflections } from './ext_host.js';
import { level_key } from './ext_events.js';
import { link, fromWire, idNumber } from './livesnap_fields.js';
import { type_fields_from_wire } from './livesnap_objects.js';
import { map_square_from_wire, shopDamage, FAKE_CORRIDOR } from './livesnap_map.js';
import { glyph_from_wire, glyph_to_wire, wall_set } from './livesnap_glyphs.js';

// The id a reference { $ref: "<part>#/entities/<kind>/<id>" } names
const entityIdOf = ref => (ref ? ref.$ref.slice(ref.$ref.lastIndexOf('/') + 1) : null);
const bit = v => (v ? 1 : 0);

// Every monster and object of the record.  Each is made as an engine structure
// when it is first asked for, along with all it carries or contains, and kept
// by its id, so that every reference to it gives the same structure.
class LiveEntities {
    constructor(parts) {
        this.wire = new Map();      // id -> its record
        this.partOf = new Map();      // id -> the part it is in
        this.built = new Map();      // id -> the engine's structure
        for (const { partId, entities } of parts)
            for (const [id, w] of Object.entries({ ...entities.objects, ...entities.monsters })) {
                if (w.id !== id || this.wire.has(id))
                    throw new Error(`importLivesnap: ${id} is defined twice or under another name`);
                this.wire.set(id, w);
                this.partOf.set(id, partId);
            }
    }
    get(id) {
        if (!id)
            return null;
        if (!this.built.has(id)) {
            const w = this.wire.get(id);
            if (!w)
                throw new Error(`importLivesnap: ${id} is not in the record`);
            if (id.startsWith('object'))
                this.object(w);
            else
                this.monster(w);
        }
        return this.built.get(id);
    }
    ref(ref) { return this.get(entityIdOf(ref)); }
    all(ids) { return (ids ?? []).map(id => this.get(id)); }

    object(w) {
        const { extra, placement } = w, otyp = F.objectType.get(w.type);
        const o = { o_id: idNumber(w.id), otyp, oclass: objects[otyp].oc_class, corpsenm: -1,
            nobj: null, where: WHERE[placement.kind] };
        this.built.set(w.id, o);
        fromWire(F.OBJECT, w, o);
        type_fields_from_wire(w, o);
        [o.ox, o.oy] = w.position ?? [0, 0];
        if (w.timersAttached)
            o.timed = w.timersAttached;
        const omid = extra.billingWeight ?? F.history('monster').get(extra.associatedIdentity);
        if (extra.givenName || extra.attachedMonster || omid)
            o.oextra = { ...(extra.givenName && { oname: extra.givenName }), ...(omid && { omid }),
                ...(extra.attachedMonster && { omonst: this.monsterFields(extra.attachedMonster, true) }) };
        if (otyp === LEASH)
            o.leashmon = w.leashedMonster ? idNumber(entityIdOf(w.leashedMonster)) : 0;
        const carrier = w.extensions?.[F.SADDLE_HISTORY]?.formerCarrier;
        if (otyp === SADDLE && carrier)
            o.corpsenm = idNumber(carrier);
        if (placement.kind === 'migrating') {
            const { destination, migrationOrigin, arrival, migrationTraits } = placement;
            const to = destination ? F.levelAt(destination.ledger) : { dnum: 0, dlevel: 0 };
            const from = F.levelAt(migrationOrigin.ledger);
            Object.assign(o, { ox: to.dnum, oy: to.dlevel, omigr_from_dnum: from.dnum, omigr_from_dlevel: from.dlevel,
                owornmask: F.arrival.get(arrival) | F.MIGRATION.get(placement) });
            if (placement.toSpecies)
                o.corpsenm = F.migrationTraits.get(migrationTraits);
        }
        const contents = this.all(w.contents);
        for (const c of contents)
            c.ocontainer = o;
        if (contents.length)
            link(o.cobj = contents);
        return o;
    }

    monster(w) {
        const m = this.monsterFields(w, false);
        this.built.set(w.id, m);
        const pack = this.all(w.inventory).reverse(); // minvent is newest first
        for (const o of pack)
            o.ocarry = m;
        link(m.minvent = pack);
        m.mw = this.ref(w.wielded);
        return m;
    }
    // `remnant`: a monster kept inside a corpse or statue, which has no place
    monsterFields(w, remnant) {
        const mnum = F.species.get(w.species), { extra } = w;
        const m = { m_id: idNumber(w.id), mnum, data: mons[mnum], minvent: null, mw: null, nmon: null };
        fromWire(F.MONSTER, w, m);
        fromWire(F.MONSTER_STATUS, w.statuses, m);
        [m.mx, m.my] = w.position ?? [0, 0];
        m.misc_worn_check = Number(w.wornMask) | (w.gearRecheckPending ? I_SPECIAL : 0);
        m.mstate = remnant ? 0 : F.PLACEMENTS[w.placement] | F.TRANSIT.get(w.transitState);
        if (w.destinationLevel) { // between levels: see monsterRecord() of the export
            const to = F.level.get(w.destinationLevel), from = F.levelAt(w.originLevel.ledger);
            [m.mux, m.muy] = [to.dnum, to.dlevel];
            m.mtrack = [{ x: F.arrival.get(w.arrivalMode), y: F.ORIGIN.get(w) }, F.point.get(w.preferredPosition),
                { x: from.dnum, y: from.dlevel }, { x: 0, y: 0 }];
        }
        m.wormno = w.wormState.kind === 'level worm' ? idNumber(w.wormState.wormId) : w.wormState.segmentCount ?? 0;
        appearance_from_wire(w.appearance, m);
        if (extra.givenName)
            m.mgivenname = extra.givenName;
        const made = {};
        for (const [field, [key, table]] of Object.entries(F.MONSTER_EXTRAS))
            if (extra[field])
                made[key] = fromWire(table, extra[field], { parentmid: m.m_id });
        const { eshk, ebones, ...onMonster } = made; // the port keeps the others on the monster itself
        Object.assign(m, onMonster);
        if (m.egd) {
            m.egd.fakecorr = extra.vaultGuard.fakeCorridor.map(c => fromWire(FAKE_CORRIDOR, c, {}));
            while (m.egd.fakecorr.length < FCSIZ)
                m.egd.fakecorr.push({ fx: 0, fy: 0, ftyp: 0, flags: 0 });
        }
        if (eshk) {
            eshk.billct = eshk.bill.length;
            eshk.bill_p = extra.shopkeeper.occupancyRecheckPending ? -1000 : eshk.bill;
        }
        const { mcorpsenm } = m;
        delete m.mcorpsenm;
        const mextra = { ...(eshk && { eshk }), ...(ebones && { ebones }),
            ...(mcorpsenm !== undefined && { mcorpsenm }) };
        if (Object.keys(mextra).length)
            m.mextra = mextra;
        return Object.assign(m, w.unmodeledState);
    }
}
// A placement kind -> obj.where
const WHERE = { free: 'OBJ_FREE', 'hero-inventory': 'OBJ_INVENT', deleted: 'OBJ_DELETED', floor: 'OBJ_FLOOR',
    buried: 'OBJ_BURIED', contained: 'OBJ_CONTAINED', 'monster-inventory': 'OBJ_MINVENT', 'shop-bill': 'OBJ_ONBILL',
    migrating: 'OBJ_MIGRATING' };

function appearance_from_wire(w, m) {
    const type = F.DISGUISES.findIndex(([kind]) => kind === w.kind), name = F.DISGUISES[type][1];
    m.m_ap_type = type | (w.descriptionKnown ? M_AP_F_DKNOWN : 0);
    m.mappearance = name ? name.get(w.value) : 0;
    if (w.altarAlignment)
        m.mcorpsenm = F.alignToMask(F.align.get(w.altarAlignment));
    if (w.objectSpecies)
        m.mcorpsenm = F.species.get(w.objectSpecies);
    if (w.fruit)
        m.mcorpsenm = idNumber(w.fruit);
}

// ---- a level ----

// Builds the level of `part` as the current one and returns the move at which
// the hero was last there.  u.uz must be that level already.
function build_level(part, things) {
    const g = game, L = g.level = new GameMap(), at = Number(part.lastActiveMove);
    const { entities, ordering, extensions } = part;
    const items = kind => (ordering[kind] ?? []).map(id => entities[kind][id]);
    build_map(L, part.map);
    L.flags = fromWire(F.LEVEL_FLAGS, part.flags, {});
    g.updest = F.arrivalRegion.get(part.arrival.upDestination);
    g.dndest = F.arrivalRegion.get(part.arrival.downDestination);
    L.doors = (part.doors ?? []).map(F.point.get);
    L.doorindex = L.doors.length;
    build_rooms(L, part);
    const said = extensions[F.DESCRIPTIONS]?.descriptions;
    if (said)
        g.ext.descriptions[level_key()] = said.map(({ position: [x, y], ...what }) => ({ x, y, ...what }));

    g.stairs = link(items('stairs').map(s => fromWire(F.STAIRWAY, s, {})), 'next');
    for (const { sx: x, sy: y, up, tolev } of F.chain(g.stairs, 'next').reverse()) // the first of a kind wins
        if (tolev.dnum === g.u.uz.dnum)
            L[up ? 'upstair' : 'dnstair'] = { x, y };
    L.objects = floor_in_pile_order(ordering, things);
    L.buriedobjlist = things.all(ordering.buriedObjects);
    link(L.objects);
    link(L.buriedobjlist);
    L.traps = items('traps').map(trap_from_wire);
    const optional = { head_engr: link(items('engravings').map(engraving_from_wire), 'nxt_engr'),
        bonesinfo: F.cemetery.get(entities.cemetery), damagelist: shopDamage.get(entities.shopDamage) };
    for (const [field, list] of Object.entries(optional)) {
        if (list)
            L[field] = list;
        else
            delete L[field];
    }

    const monsters = things.all(ordering.monsters);
    g.fmon = link(monsters, 'nmon');
    build_worms(items('worms'), things);
    for (const m of monsters) {
        if (m.mstate & MON_OFF_MAP_BITS || entityIdOf(g.livesnap_steed) === `monster:${m.m_id}`)
            continue;
        const { mstate } = m;       // place_monster() would clear it
        place_monster(m, m.mx, m.my);
        m.mstate = mstate;
        if (m.wormno)
            place_wsegs(m, null);
    }
    for (const r of Object.values(part.rooms ?? {}))
        if (r.resident)
            room_at(L, idNumber(r.id)).resident = things.ref(r.resident);
    L.regions = items('regions').map(r => region_from_wire(r, at));
    L.max_regions = part.regionAllocationCapacity ?? L.regions.length;
    build_water(part.waterLevel);
    g.exclusion_zones = F.exclusions.get(part.exclusions);
    const track = part.heroTrack;
    g._track = { utcnt: track.count, utpnt: track.nextIndex, utrack: track.slots.map(F.point.get) };
    return at;
}

function build_map(L, { columns, memory }) {
    for (let i = 0; i < COLNO * ROWNO; i++) {
        const x = i % COLNO, y = (i - x) / COLNO, loc = L.at(x, y);
        map_square_from_wire(field => columns[field]?.[i], loc);
        const seen = memory.rememberedGlyph?.[i];
        remember(loc, seen && glyph_from_wire(seen));
    }
    L.lastseentyp = Array.from({ length: COLNO }, (_, x) => Array.from({ length: ROWNO },
        (_, y) => F.terrain.get(memory.lastSeenTerrain?.[y * COLNO + x] ?? 'stone')));
}
function remember(loc, glyph) {
    if (glyph)
        loc.remembered_glyph = glyph;
    else
        delete loc.remembered_glyph;
}

// The floor chain.  The port reads each pile from this chain too, boulders
// first, while C has a chain per square that may be in another order.  A pile
// that would come out wrong is put in its recorded order, in the places that
// its objects have in the chain.
function floor_in_pile_order(ordering, things) {
    const floor = things.all(ordering.floorObjects), rank = o => (o.otyp === BOULDER ? 0 : 1);
    for (const pile of ordering.piles ?? []) {
        const wanted = things.all(pile.objects), places = floor.flatMap((o, i) => (wanted.includes(o) ? [i] : []));
        const shown = places.map(i => floor[i]).sort((a, b) => rank(a) - rank(b));
        if (shown.some((o, i) => o !== wanted[i]))
            places.forEach((place, i) => { floor[place] = wanted[i]; });
    }
    return floor;
}
const BOULDER = F.objectType.get('boulder');
const SUBROOM = MAXNROFROOMS + 1;   // the number of the first subroom
const room_at = (L, n) => (n >= SUBROOM ? L.subrooms[n - SUBROOM] : L.rooms[n]);

// As in C, rooms[] ends with a mark (hx: -1) after the last room and has the
// subrooms from SUBROOM on; the port keeps those in subrooms[] too.
function build_rooms(L, part) {
    const records = Object.values(part.rooms ?? {});
    L.rooms = [];
    L.subrooms = [];
    for (const w of records) {
        const n = idNumber(w.id), room = fromWire(F.ROOM, w, { resident: null, roomnoidx: n,
            nsubrooms: w.subrooms?.length ?? 0, needfill: w.needsFilling ? (w.fillingMode ? 2 : 1) : 0 });
        if (n >= SUBROOM)
            L.subrooms[n - SUBROOM] = room;
        else
            L.rooms[n] = room;
    }
    for (const w of records)
        room_at(L, idNumber(w.id)).sbrooms = (w.subrooms ?? []).map(id => room_at(L, idNumber(id)));
    L.nroom = L.rooms.length;
    L.nsubroom = L.subrooms.length;
    L.rooms[L.nroom] = { hx: -1 };
    L.subrooms.forEach((r, i) => { L.rooms[SUBROOM + i] = r; });
}

function engraving_from_wire(w) {
    const e = fromWire(F.ENGRAVING, w, {});
    e.actual_off = (w.recoverableText ?? w.actualText).length - w.actualText.length;
    e.remembered_off = (w.recoverableRememberedText ?? w.rememberedText).length - w.rememberedText.length;
    return e;
}

function trap_from_wire(w) {
    const t = fromWire(F.TRAP, w, { launch: { x: -1, y: -1 } });
    const spot = w.destinationPosition ?? w.launchPosition;
    if (spot)
        t.launch = F.point.get(spot);
    if (w.secondaryLaunchPosition)
        t.launch2 = F.point.get(w.secondaryLaunchPosition);
    if (w.adjacentPitMask !== undefined)
        t.conjoined = w.adjacentPitMask;
    if (w.noteIndex !== undefined)
        t.tnote = w.noteIndex;
    return t;
}

function build_worms(worms, things) {
    game.wheads = game.wtails = game.wgrowtime = null;
    if (!worms.length)
        return;
    game.wheads = new Array(MAX_NUM_WORMS).fill(null);
    game.wtails = new Array(MAX_NUM_WORMS).fill(null);
    game.wgrowtime = new Array(MAX_NUM_WORMS).fill(0);
    for (const w of worms) {
        const n = idNumber(w.id), segments = w.segments.map(([wx, wy]) => ({ wx, wy }));
        things.ref(w.monster).wormno = n;
        game.wtails[n] = link(segments, 'nseg');
        game.wheads[n] = segments.at(-1);
        game.wgrowtime[n] = Number(w.nextGrowthMove);
    }
}

function region_from_wire(w, at) {
    const inside = w.monstersInside.map(idNumber), { kind, monster } = w.attachment;
    const region = fromWire(F.REGION, w, create_region(w.rectangles.map(F.rect.get), w.rectangles.length));
    return Object.assign(region, {
        inside_f: INSIDE_GAS_CLOUD, expire_f: EXPIRE_GAS_CLOUD, glyph: F.mapSymbol.get(w.displaySymbol),
        attach_2_u: kind === 'hero', attach_2_m: kind === 'monster' ? idNumber(entityIdOf(monster)) : 0,
        ttl: (w.expirationMove ?? null) === null ? -1 : Number(w.expirationMove) - at,
        player_flags: (w.heroInside ? REG_HERO_INSIDE : 0) | (w.blamedOnHero ? 0 : REG_NOT_HEROS),
        monsters: inside, n_monst: inside.length, max_monst: w.monsterRosterCapacity ?? inside.length,
    });
}

// The bubbles are linked both ways, from bbubbles to ebubbles.
function build_water(w) {
    const g = game;
    g.bbubbles = g.ebubbles = g.hero_bubble = null;
    if (!w)
        return;
    const { lowX, highX, lowY, highY } = w.bounds;
    Object.assign(g, { wl_xmin: lowX - 1, wl_xmax: highX + 1, wl_ymin: lowY - 1, wl_ymax: highY + 1 });
    let prev = null;
    for (const { id, origin: [x, y], velocity, width, height, rows } of w.order.map(id => w.bubbles[id])) {
        const b = { x, y, dx: velocity.dx, dy: velocity.dy, prev, next: null, cons: null,
            bm: [width, height, ...rows] };
        if (prev)
            prev.next = b;
        else
            g.bbubbles = b;
        if (id === w.heroSteeringBubble)
            g.hero_bubble = b;
        prev = b;
    }
    g.ebubbles = prev;
}

// ---- timers and lights ----

// Each queue of the record as [part, engine structure] pairs, in its order.
// `part` is where the object, monster or square is, or 'global'.  A level's
// file takes along the entries of its own part; the running game has those of
// the current level and the global ones.
function timers_with_part({ scheduler, entities }, things) {
    return scheduler.timerQueue.map(id => {
        const { kind, target, deadline, action } = entities.timers[id], onLevel = kind === 'level';
        return [onLevel ? target.level : things.partOf.get(entityIdOf(target)), {
            timeout: Number(deadline), tid: idNumber(id), kind: onLevel ? TIMER_LEVEL : TIMER_OBJECT,
            func_index: F.timerAction.get(action), needs_fixup: 0,
            arg: onLevel ? { a_long: (target.position[0] << 16) | target.position[1] } : { a_obj: things.ref(target) },
        }];
    });
}
function lights_with_part(parts, things) {
    return parts.global.ordering.lightSources.map(ref => {
        const part = ref.$ref.split('#')[0] || 'global';
        const { heroAttached, target, radius } = parts[part].entities.lightSources[entityIdOf(ref)];
        const isObject = !heroAttached && entityIdOf(target).startsWith('object');
        const source = heroAttached ? game.youmonst : things.ref(target);
        return [part, { x: 0, y: 0, range: radius, flags: 0, type: isObject ? LS_OBJECT : LS_MONSTER,
            id: isObject ? { a_obj: source } : { a_monst: source } }];
    });
}
const chain_of_parts = (queue, ...parts) => link(queue.filter(([part]) => parts.includes(part)).map(([, t]) => t), 'next');

// ---- the game ----

// Fills in the hero `u`; equipment and inventory are for the caller.
function hero_from_wire(w, u, things) {
    fromWire(F.HERO, w, u);
    for (const part in F.HERO_PARTS)
        fromWire(F.HERO_PARTS[part], w[part], u, things);
    [u.tx, u.ty] = w.travelTarget ?? [u.tx || 0, u.ty || 0];
    u.utolev = w.destinationLevel ? F.level.get(w.destinationLevel) : { dnum: 0, dlevel: 0 };
    F.ATTRIBUTES.forEach((name, i) => {
        for (const [k, set] of Object.entries(F.ATTRIBUTE_SETS))
            u[set].a[i] = w.attributes[name][k];
    });
    for (const e of F.ENUMS.property)
        fromWire(F.PROPERTY, w.properties[e.key], u.uprops[e.cIndex]);
    u.utrap = w.trap.remainingTurns;
    u.utraptype = F.trappedIn.get(w.trap.kind);
    const { feltMask, displayOrder, ballUnderlyingGlyph, chainUnderlyingGlyph } = w.punishment;
    u.bc_felt = feltMask;
    u.bc_order = ['', 'ball,chain', 'chain,ball'].indexOf(String(displayOrder ?? []));
    const under = g => (g.kind === 'monster' && g.species === 'giant ant' ? 0 : glyph_from_wire(g) ?? null);
    u.bglyph = under(ballUnderlyingGlyph);
    u.cglyph = under(chainUnderlyingGlyph);
}
const spells_from_wire = (spells, size) => Array.from({ length: size },
    (_, i) => (spells?.[i] ? fromWire(F.SPELL, spells[i], {}) : { sp_id: 0, sp_lev: 0, sp_know: 0 }));

// The limits the engine gives its dungeon and quest scripts
const SANDBOX = { flags: 0, memlimit: 1 << 24, steps: 0, perpcall: 1 << 20 };
// init_dungeons() has made the ruleset's dungeons, whose levels differ from
// game to game; this puts them where the record has them.
function dungeon_from_wire(D) {
    const g = game, topo = g.dungeon_topology, dungeons = g.dungeons.slice(0, g.n_dgns);
    const dnums = new Map(dungeons.map((d, i) => [d.dname, i])), records = Object.entries(D.dungeons);
    if (dnums.size !== records.length || records.some(([name]) => !dnums.has(name)))
        throw new Error('importLivesnap: the record has other dungeons than this ruleset');
    for (const [name, w] of records)
        fromWire(F.DUNGEON, w, g.dungeons[dnums.get(name)]);
    for (const [role, field] of Object.entries(F.DUNGEON_ROLES))
        topo[field] = dnums.get(D[role]);
    for (const [name, field] of Object.entries(F.LEVEL_ANCHORS))
        topo[field] = D.levelAnchors[name] ? F.level.get(D.levelAnchors[name]) : { dnum: 0, dlevel: 0 };
    g.branches = link(D.branchOrder.map(id => fromWire(F.BRANCH, D.branches[id], {})), 'next');
    g.sp_levchn = link(D.specialLevelOrder.map(id => fromWire(F.SPECIAL_LEVEL, D.specialLevels[id], {})), 'next');
    g.level_info = [];
    for (const l of Object.values(D.generatedLevels))
        g.level_info[idNumber(l.level)] = { flags: (l.visited ? VISITED : 0) | (l.partExists ? LFILE_EXISTS : 0) };
    g.bubbles_up = D.planeBubbleTraversal === 'forward';
    if (D.invocationPosition)
        g.inv_pos = F.point.get(D.invocationPosition);
    g.luathemes = [];
    for (const [name, w] of records)
        if (w.themedRoomsAlignmentOrder) {
            const themes = g.luathemes[dnums.get(name)] = nhl_init(SANDBOX);
            nhl_loadlua(themes, w.themedRooms);
            themes.globals.align = F.themeAlignments.get(w.themedRoomsAlignmentOrder);
        }
}

// Object types (what they are in this game, and what of that the hero knows),
// then the overview of levels.
function knowledge_from_wire(K, overlays) {
    const define = (i, w) => {
        const o = fromWire(F.OBJECT_DEFINITION, w, objects[i]);
        o.oc_descr_idx = w.descriptionSource ? F.objectRow.get(w.descriptionSource) : i;
        if (w.generationProbability !== undefined)
            o.oc_prob = w.generationProbability;
        const aim = F.AIMS.indexOf(w.directionBehavior); // the wand of nothing's is random
        if (aim > 0)
            o.oc_dir = aim;
    };
    for (const e of F.ENUMS.objectAppearance)
        define(e.cIndex, overlays.appearanceDefinitions[e.key]);
    for (const { cIndex, key } of F.all_types('object')) {
        define(cIndex, overlays.objectDefinitions[key]);
        const w = K.objectTypeKnowledge[key], o = fromWire(F.OBJECT_KNOWLEDGE, w, objects[cIndex]);
        for (const deal of ['sell', 'buy']) {
            if (w[`${deal}PriceMinimumSeen`])
                o[`oc_${deal}_minseen`] = Number(w[`${deal}PriceMinimumSeen`]);
            if (w[`${deal}PriceMaximumSeen`])
                o[`oc_${deal}_maxseen`] = Number(w[`${deal}PriceMaximumSeen`]);
        }
    }
    game.disco = discoveries_from_wire(K.objectDiscoveries);
    const branches = new Map(F.chain(game.branches, 'next').map(b => [`branch:${b.id}`, b]));
    const overview = Object.values(K.levelOverview ?? {}).map(w => {
        const msrooms = Array.from({ length: 82 }, () => ({ seen: 0, untended: 0 })); // (MAXNROFROOMS + 1) * 2
        for (const r of w.rooms ?? [])
            msrooms[idNumber(r.room)] = { seen: bit(r.seen), untended: bit(r.untended) };
        const seen = fromWire(F.OVERVIEW, w, { msrooms, br: w.knownBranch ? branches.get(w.knownBranch) : null });
        seen.flags.spare1 = 0;
        seen.custom_lth = seen.custom?.length ?? 0;
        return seen;
    });
    overview.sort((a, b) => a.lev.dnum - b.lev.dnum || a.lev.dlevel - b.lev.dlevel);
    game.mapseenchn = link(overview, 'next');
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

// mvitals[]: births, deaths and what is known of each monster type
function vitality_from_wire(vitality, eggs) {
    const all = [];
    for (const { cIndex, key } of F.all_types('monster')) {
        const v = all[cIndex] = F.vitality.get(vitality[key]);
        v.mvflags |= (mons[cIndex].geno & G_NOCORPSE) | (eggs?.[key] ? MV_KNOWS_EGG : 0);
    }
    return all;
}

function progress_from_wire(P) {
    const g = game;
    g.quest_status = fromWire(F.QUEST, P.quest, g.quest_status ?? {});
    for (const { cIndex, key } of F.all_types('artifact'))
        if (P.artifacts[key])
            fromWire(F.ARTIFACT, P.artifacts[key], g.artiexist[cIndex]);
    (P.artifactDiscoveryOrder ?? []).forEach((k, i) => { g.artidisco[i] = F.artifact.get(k); });
    const oracles = (P.remainingOracles ?? []).map(Number);
    if (oracles.length)
        Object.assign(g, { oracle_loc: oracles, oracle_cnt: oracles.length, oracle_flg: 1 });
    g.tune = P.castleTune;
    g.killer = { id: 0, format: 0, name: '', next: F.delayedKillers.get(P.delayedKillers) };
    if (P.immediateKiller)
        fromWire(F.KILLER, P.immediateKiller, g.killer);
}

// Turn state and commands in progress, whose objects may be anywhere
function context_from_wire(C, things) {
    const g = game, { warntype } = fromWire(F.CONTEXT, C, g.context, things), attempt = C.lockAttempt;
    fromWire(F.STATICS, C, g);
    g.saved_hs = !!C.savedMealHungerCategory;
    if (g.saved_hs)
        g.save_hs = F.hungerState.get(C.savedMealHungerCategory);
    warntype.species = warntype.speciesidx >= 0 ? mons[warntype.speciesidx] : null;
    if (attempt) {
        const { method, target } = attempt, spot = target?.kind === 'door' ? target.position : attempt.door;
        g.xlock = { door: spot ? g.level.at(...spot) : null, box: things.ref(attempt.box),
            chance: attempt.successChance, usedtime: attempt.usedTurns, magic_key: !!attempt.magicKey,
            picktyp: method.kind === 'picking' ? F.objectType.get(method.tool) : bit(method.force === 'blade') };
    }
    if (C.rememberedTravelTarget)
        g.iflags.travelcc = F.point.get(C.rememberedTravelTarget);
    g.align_shift_oldmoves = Number(C.monsterAlignmentCacheMove ?? 0);
    const cached = C.monsterAlignmentCacheSpecialLevel;
    g.align_shift_lev = F.chain(g.sp_levchn, 'next').findLast(s => F.level.put(s.dlevel) === cached) ?? null;
}

// The message window's ring of rows and what was said last
function message_history_from_wire(H) {
    const g = game, win = g.tty_wins[g.WIN_MESSAGE], { rows } = win;
    const move = m => (m?.move ? Number(m.move) : null);
    fromWire(F.HISTORY_STATICS, H, g);
    const list = H.messages ?? [], n = list.length;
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
    g.gamelog = F.gameLog.get(H.gameLog);
    if (H.versionInformationInitialized)
        get_lua_version();
    if (H.wishHistory?.length)
        g.wish_history = [...H.wishHistory];
    g.cleave_clockwise = H.nextCleaverSweepDirection === 'clockwise';
}

// The hero, inventory and knowledge set aside while the tutorial is played
function tutorial_from_wire(T, things) {
    const g = game, S = T?.suspension;
    if (T?.hungerWarningCompleted)
        g.luacore.globals.tutorial_events[0] = undefined;
    if (!S)
        return;
    // start from a copy of the playing hero, without its pointers
    const u = structuredClone({ ...g.u, ustuck: null, usteed: null, bglyph: null, cglyph: null });
    hero_from_wire(S.hero, u, things);
    Object.assign(g, { gmst_stored: true, gmst_moves: Number(S.moves), gmst_ubak: u,
        gmst_invent: link(things.all(S.hero.inventory)), gmst_disco: discoveries_from_wire(S.objectDiscoveries),
        gmst_mvitals: vitality_from_wire(S.monsterVitality, S.eggKnowledge),
        gmst_spl_book: spells_from_wire(S.hero.spells, g.spl_book.length) });
}

function player_from_wire(P) {
    fromWire(F.PLAYER, P, game);
    game.flags.initalign = F.ENUMS.alignment.find(e => e.key === P.alignment).cIndex;
    if (P.preferredPet)
        game.preferred_pet = { kitten: 'c', 'little dog': 'd', pony: 'h' }[P.preferredPet];
}

// ---- the whole game ----

// Installs the modules the record enables, with their stored state; any others
// configured stay disabled.  What they then are and add must be what the record
// says.
async function restore_modules(extension) {
    const { modules: enabled = [], moduleState = {} } = extension ?? {};
    await restore_extensions({ ...game.ext, enabled: enabled.map(m => m.id), modules: enabled,
        state: structuredClone(moduleState) });
    const facts = ({ moduleState, ...lists } = {}) => JSON.stringify(Object.entries(lists).sort()
        .map(([k, list]) => [k, list.map(t => [t.id ?? t.key, t.version ?? t.like, t.namespace])]));
    if (facts(modules()[MODULES]) !== facts(extension))
        throw new Error("importLivesnap: the record's modules install other types here than it lists");
}

// What newgame() sets up before it makes the first level, then the record's
// version of it.
async function build_world(G) {
    const g = game;
    g.mvitals = vitality_from_wire(G.progress.monsterVitality, G.knowledge.eggKnowledge);
    init_objects();
    player_from_wire(G.player);
    g.flags.pantheon = F.pantheon.get(G.gameplayFlags.selectedPantheon); // a priest's gods
    await role_init();
    init_dungeons();
    init_artifacts();
    await u_init_misc();
    l_nhcore_init();
    player_from_wire(G.player);     // again, over what those have set

    dungeon_from_wire(G.dungeon);
    knowledge_from_wire(G.knowledge, G.staticOverlays);
    fromWire(F.GAMEPLAY_FLAGS, G.gameplayFlags, g);
    const { commandBindings, commandAutocompletions, messageRules, autopickupExceptions } = G.gameplayFlags;
    restore_bindings(commandBindings ?? []);
    g.autocomp_adj = (commandAutocompletions ?? []).map(c => c.command);
    g.plinemsg_types = (messageRules ?? []).map(r => ({ pattern: r.pattern, msgtype: F.messageAction.get(r.action) }));
    g.apelist = (autopickupExceptions ?? []).reduceRight((next, { pattern, action }) =>
        ({ pattern, grab: action === 'always pick up', next }), null);
    const { callbacks, tutorialTransitionAvailable, questTextLoaded } = G.scriptState.data;
    for (const [field, hook, handler] of CALLBACKS)
        if (callbacks[field]?.length)
            nhl_callback(hook, handler);
    for (const hook of [NHCORE_ENTER_TUTORIAL, NHCORE_LEAVE_TUTORIAL])
        g.nhcore_call_available[hook] = tutorialTransitionAvailable ?? true;
    if (questTextLoaded) {
        g.questlua = nhl_init(SANDBOX);
        nhl_loadlua(g.questlua, 'quest.lua');
    }
}

// Builds every level: those the hero has left go to their level files, and the
// current one stays in `game`.
function build_levels({ parts, manifest }, things) {
    const g = game, G = parts.global, timers = timers_with_part(G, things), lights = lights_with_part(parts, things);
    const billOf = partId => (G.ordering.billObjects ?? [])
        .filter(id => things.partOf.get(entityIdOf(things.wire.get(id).placement.shopkeeper)) === partId);
    const build_one = ({ part: { partId } }, ...queued) => {
        g.u.uz = F.level.get(parts[partId].levelId);
        g.moves = build_level(parts[partId], things);
        g.billobjs = link(things.all(billOf(partId)));
        g.timer_base = chain_of_parts(timers, partId, ...queued);
        g.light_base = chain_of_parts(lights, partId, ...queued);
    };
    g.livesnap_steed = G.hero.riding.steed; // build_level() leaves it off the map
    const isCurrent = l => l.levelId === manifest.currentLevel;
    for (const level of manifest.levels.filter(l => !isCurrent(l))) {
        build_one(level);
        g.omoves = g.moves;         // savelev() notes this as the time of leaving
        const n = idNumber(level.levelId), nhfp = create_levelfile(n, { v: '' });
        nhfp.mode = WRITING | FREEING;
        savelev(nhfp, n);
        nhfp.onclose(nhfp);
    }
    build_one(manifest.levels.find(isCurrent), 'global');
    delete g.livesnap_steed;
}

// Fills in a game that jsmain.js has started as far as its options and
// windows (NethackGame._start).
export async function restore_from_record(record) {
    const g = game, { parts } = record.game, G = parts.global, H = G.hero;
    getlock();
    set_savefile_name(true);
    await restore_modules(G.extensions[MODULES]);
    g.program_state.restoring = REST_LEVELS;
    await build_world(G);
    const things = new LiveEntities(Object.values(parts).filter(p => p.entities));
    build_levels(record.game, things);
    g.currentgraphics = Is_rogue_level(g.u.uz) ? ROGUESET : PRIMARYSET; // assign_graphics()
    g.program_state.restoring = 0;

    g.moves = g.omoves = Number(G.time.moves);
    g.urealtime = { realtime: 0, start_timing: 0, finish_time: 0 };
    fromWire(F.IDENTITY, G.identity, g);
    hero_from_wire(H, g.u, things);
    g.invent = link(things.all(H.inventory));
    for (const [name, slot] of Object.entries(F.EQUIPMENT))
        g[slot] = things.ref(H.equipment[name]);
    g.uball = things.ref(H.punishment.ball);
    g.uchain = things.ref(H.punishment.chain);
    g.unweapon = !!H.equipment.showBashingReminder;
    appearance_from_wire(H.polymorph.appearance, g.youmonst);
    g.spl_book = spells_from_wire(H.spells, g.spl_book?.length ?? 43);
    g.migrating_objs = link(things.all(G.ordering.migratingObjects));
    g.migrating_mons = link(things.all(G.ordering.migratingMonsters), 'nmon');
    g.mydogs = link(things.all(G.ordering.followersInTransit), 'nmon');
    progress_from_wire(G.progress);
    g.ffruit = F.fruits.get(G.staticOverlays.fruits);
    context_from_wire(G.commandContext, things);
    message_history_from_wire(G.history);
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
    notice_mon_off(); // the record says which monsters the hero has noticed
    await redraw(parts.presentation);
    notice_mon_on();
    g.coreCtx = fromWire(F.GENERATOR, G.rng.core, {});
    g.dispCtx = fromWire(F.GENERATOR, G.rng.display, {});
}

// set_uasmon() for the hero's present form, keeping what the record says of
// the properties it would grant.
function rebuild_form() {
    const { u, youmonst, context } = game, { umovement, mcham } = u, { warntype } = context;
    const props = u.uprops.map(p => ({ ...p }));
    set_uasmon();
    u.umovement = umovement;
    u.uprops.forEach((p, i) => Object.assign(p, props[i]));
    context.warntype = warntype;
    youmonst.cham = u.mcham = mcham;
}

// Draws the screen the exporting game showed.  docrt() draws what the hero
// remembers and sees; the presentation has what differs from that.
async function redraw(P) {
    const g = game, walls = wall_set(g.u.uz), { toplines, toplines_move, moves, u: { bc_felt } } = g;
    if (P?.mapWindow)
        fromWire(F.MAP_WINDOW, P.mapWindow, g.iflags);
    if (P?.displayOptions) {
        fromWire(F.DISPLAY_OPTIONS, { useColor: true, useInverse: true, ...P.displayOptions }, g.iflags);
        g.symset_name = P.displayOptions.primarySymbolSet ?? g.symset_name;
    }
    // a hallucinating hero's redraw would remember new pictures
    const spots = Array.from({ length: COLNO * ROWNO }, (_, i) => g.level.at(i % COLNO, Math.floor(i / COLNO)));
    const memory = spots.map(loc => loc.remembered_glyph);
    const met = g.level.monsters.map(m => m.meverseen); // nor does it meet anyone new
    await docrt();
    g.level.monsters.forEach((m, i) => { m.meverseen = met[i]; });
    if (g.u.uswallow)
        vision_recalc(2); // docrt() leaves the last view of a swallowed hero
    g.u.bc_felt = bc_felt;
    spots.forEach((loc, i) => remember(loc, memory[i]));
    if (P?.drawnGlyphs) {
        const drawn = new Map(P.drawnGlyphs.map(d => [d.y * COLNO + d.x, d.glyph]));
        spots.forEach((loc, i) => {
            const x = i % COLNO, y = (i - x) / COLNO;
            const wanted = drawn.get(i) ?? glyph_to_wire(loc.remembered_glyph, walls);
            if (!x || same_glyph(wanted, glyph_to_wire(glyph_at(x, y), walls)))
                return;
            const glyph = glyph_from_wire(wanted);
            if (glyph)
                show_glyph(x, y, glyph);
            else
                show_glyph_cell(x, y, ' ', NO_COLOR, false, 0, 'cmap', false, { unexplored: true });
        });
    }
    if (P?.statusTimeShown) { // the status line was drawn on an earlier move
        g.moves = Number(P.statusTimeShown);
        bot();
        g.moves = moves;
    }
    Object.assign(g, { toplines, toplines_move });
    const { currentMessages, requiresAcknowledgement } = P?.messageWindow ?? {};
    resume_message_window(currentMessages?.join('\n') ?? '', !!requiresAcknowledgement);
    await flush_screen(1);
}
// Equal but for fields that are null in one and missing in the other
const same_glyph = (a, b) => (a && typeof a === 'object' && b
    ? Object.keys({ ...a, ...b }).every(k => same_glyph(a[k], b[k])) : (a || null) === (b || null));
