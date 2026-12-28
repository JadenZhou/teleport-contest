// livesnap_import.js -- rebuilds a running game from a Livesnap record.
//
// The engine starts as for a new game (options, role, tables), but the
// dungeon, the levels and the hero come from the record.  A level the hero
// has left is built as the current one, then saved to its level file with
// savelev(), so later visits load it as they load any other.

import { game } from './gstate.js';
import { GameMap } from './game.js';
import { mons, NUMMONS } from './monsters.js';
import { objects, LEASH, SADDLE } from './objects.js';
import { WRITING, FREEING, REST_LEVELS, NHCB_NAMES_UNUSED } from './const.js';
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
        if (contents.length) o.cobj = link(contents);
        return o;
    }

    monster(w) {
        const m = this.monsterFields(w, false);
        this.made.set(w.id, m);
        const pack = this.all(w.inventory);
        for (const o of pack) { o.ocarry = m; }
        m.minvent = link(pack);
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
    make_gas_cloud(reg, w.damage);
    return Object.assign(reg, {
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
