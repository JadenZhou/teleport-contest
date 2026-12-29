// livesnap_export.js -- writes the running game as a Livesnap record.
//
// export_livesnap(), at the end of this file, works in this order:
//   1. the current level, from the live game;
//   2. the global part: hero, inventory, dungeon, knowledge, turn state...;
//   3. every other level the hero has visited.  Such a level exists only in
//      encoded form, in its level file.  Under a checkpoint each is loaded as
//      if the hero were there, written the same way as the current one, and
//      then the checkpoint puts the game back;
//   4. what spans levels: the timer queue, the light sources, the references;
//   5. the manifest and the envelope, with values equal to the schema's
//      defaults left out.
// The game is left as it was.
//
// The tables in livesnap_fields.js say how plain fields are written; the code
// here gathers things and decides which part of the record they belong to.
// Bits of a C field that the format has no name for go to `unmodeledState`.
//
// Not stored: what a restored game works out for itself (what is in sight, the
// moon's phase, the table of ranks...: "derived state" in livesnap_import.js),
// and the undo history, which a restored game starts anew.

import * as F from './livesnap_fields.js';
import { changed_bindings, changed_autocompletions } from './cmd.js';
import { game } from './gstate.js';
import { takeCheckpoint, restoreCheckpoint } from './checkpoint.js';
import { getlev } from './restore.js';
import { Sfi } from './sfbase.js';
import { open_levelfile } from './files.js';
import { REST_LEVELS, NHCORE_ENTER_TUTORIAL, COLNO, ROWNO, MAXNROFROOMS, I_SPECIAL, REG_HERO_INSIDE, REG_NOT_HEROS,
    MV_KNOWS_EGG, MIGR_NOBREAK, TIMER_OBJECT, VISITED, LFILE_EXISTS, M_AP_TYPMASK, M_AP_F_DKNOWN, MON_DETACH,
    MON_LIMBO, MON_MIGRATING, MON_OFFMAP } from './const.js';
import { objects, obj_descr, STATUE, CORPSE, TIN, EGG, FIGURINE, SLIME_MOLD, SADDLE, LEASH } from './objects.js';
import { level_objects_at } from './mkobj.js';
import { MODULES, check_against_schema, extensions_used_by, record_config } from './livesnap_schema.js';
import { level_key } from './ext_events.js';
import { mons } from './monsters.js';
import { chain, toWire } from './livesnap_fields.js';
import { type_fields_to_wire } from './livesnap_objects.js';
import { map_square_to_wire, shopDamage, FAKE_CORRIDOR } from './livesnap_map.js';
import { glyph_to_wire, wall_set } from './livesnap_glyphs.js';
import { glyph_at } from './display.js';
import { depth, maxledgerno } from './dungeon.js';
import { isaac64_init } from './isaac64.js';

const RULESET = { name: 'NetHack', version: '5.0.0', variant: 'upstream' };

const byId = things => Object.fromEntries(things.map(t => [t.id, t]));
const objectId = o => `object:${o.o_id}`, monsterId = m => `monster:${m.m_id}`;
// A monster's extra record, which the port keeps in mextra or on the monster
const mextra = (m, k) => m.mextra?.[k] ?? m[k] ?? null;

function levelAddress(lev) {
    return { levelId: F.level.put(lev), dungeon: game.dungeons[lev.dnum].dname, depth: depth(lev),
             ledger: F.ledgerOf(lev) };
}

// The monsters and objects of the record.  Each is written once, into the part
// that is current when it is added: its level's, or the global one for what the
// hero carries and what is between levels.  Its id is the engine's own number,
// which never changes: "object:<o_id>", "monster:<m_id>".
//
// A reference says which part its entity is in ("level:3#/entities/...", or
// "#/entities/..." within the same part).  That may not be known yet when the
// reference is written, so resolveRefs() spells them all at the end.
class Entities {
    constructor() {
        this.ownerPart = new Map();      // id -> the part it is in
        this.pendingRefs = [];             // [reference, id, the part it stands in]
        this.global = this.begin('global');
    }
    begin(part) {
        this.current = { part, monsters: {}, objects: {} };
        return this.current;
    }
    ref(id) {
        if (!id)
            return null;
        const ref = { $ref: id };
        this.pendingRefs.push([ref, id, this.current.part]);
        return ref;
    }
    object(o) { return this.ref(o && objectId(o)); }
    monster(m) { return this.ref(m && monsterId(m)); }
    // for a pointer that may be stale: null unless the entity has been written
    known(id) { return this.ownerPart.has(id) ? this.ref(id) : null; }
    resolveRefs() {
        for (const [ref, id, part] of this.pendingRefs) {
            const ownerPart = this.ownerPart.get(id);
            if (!ownerPart)
                throw new Error(`exportLivesnap: ${id} is referred to but not in the record`);
            const kind = id.startsWith('object') ? 'objects' : 'monsters';
            ref.$ref = `${ownerPart === part ? '' : ownerPart}#/entities/${kind}/${id}`;
        }
    }

    // Writes an object with all it contains, and returns its id.
    addObject(o, placement, position = null) {
        const id = objectId(o), { oname, omid, omonst } = o.oextra ?? {};
        const w = { id, placement, position, ...toWire(F.OBJECT, o), propertiesMask: '0', timersAttached: o.timed || 0,
                    extensions: {} };
        type_fields_to_wire(o, w);
        if (o.otyp === LEASH)
            w.leashedMonster = this.ref(o.leashmon ? `monster:${o.leashmon}` : null);
        w.nameSource = !oname ? 'none' : o.oartifact ? 'artifact' : o.ghostly ? 'bones' : 'player';
        // omid is a weight on a globby object, otherwise a monster's number
        w.extra = { givenName: oname || null,
                    attachedMonster: omonst ? this.monsterRecord(omonst, 'deleted', true) : null,
                    associatedIdentity: !o.globby && omid ? `monster:${omid}` : null,
                    billingWeight: o.globby && omid ? omid : null };
        if (placement.kind === 'migrating')
            w.wornMask = '0';       // owornmask says how it travels: see `placement`
        else if (o.otyp === SADDLE && o.corpsenm > 0)
            w.extensions[F.SADDLE_HISTORY] = { formerCarrier: `monster:${o.corpsenm}` };
        w.contents = chain(o.cobj).map(c => this.addObject(c, { kind: 'contained', container: this.ref(id) }));
        this.current.objects[id] = w;
        this.ownerPart.set(id, this.current.part);
        return id;
    }

    // `remnant` is a monster kept inside a corpse or statue (oextra->omonst):
    // it has no belongings and no place of its own.
    monsterRecord(m, placement, remnant = false) {
        const id = monsterId(m), worn = m.misc_worn_check || 0, mstate = m.mstate || 0;
        const betweenLevels = placement === 'migrating' || placement === 'limbo';
        const w = { id, species: F.species.put(m.data?.pmidx ?? m.mnum), placement, ...toWire(F.MONSTER, m),
            position: placement === 'floor' || m.mx || m.my ? [m.mx || 0, m.my || 0] : null,
            statuses: toWire(F.MONSTER_STATUS, m), transitState: F.TRANSIT.put(mstate),
            wornMask: String((worn & ~I_SPECIAL) >>> 0), gearRecheckPending: (worn & I_SPECIAL) !== 0,
            unmodeledState: !remnant && (mstate & ~F.TRANSIT_BITS) !== F.PLACEMENTS[placement] ? { mstate } : {},
            appearance: appearance_to_wire(m, mextra(m, 'mcorpsenm')), extensions: {} };
        // The engine reuses the fields of a monster that is between levels: mux
        // and muy for where it goes, mtrack for how, wormno for its length.
        if (betweenLevels) {
            const [arrival, wanted, from] = m.mtrack;
            Object.assign(w, { destinationLevel: F.level.put({ dnum: m.mux, dlevel: m.muy }),
                arrivalMode: F.arrival.put(arrival.x), preferredPosition: F.point.put(wanted),
                originLevel: levelAddress({ dnum: from.x, dlevel: from.y }), ...F.ORIGIN.put(arrival.y),
                track: [], believedHeroPosition: [0, 0] });
        }
        w.wormState = !m.wormno ? { kind: 'none' }
            : betweenLevels ? { kind: 'detached segments', segmentCount: m.wormno }
                : { kind: 'level worm', wormId: `worm:${m.wormno}` };
        w.extra = { givenName: mextra(m, 'mgivenname') || null };
        for (const [field, [key, table]] of Object.entries(F.MONSTER_EXTRAS)) {
            const extra = mextra(m, key);
            w.extra[field] = extra && { parentMonster: id, ...toWire(table, extra) };
        }
        const { vaultGuard: guard, shopkeeper: keeper } = w.extra;
        if (guard)
            guard.fakeCorridor = (mextra(m, 'egd').fakecorr ?? []).slice(0, guard.constructedLength)
                .map(c => toWire(FAKE_CORRIDOR, c));
        if (keeper) {
            const { billct, bill_p } = mextra(m, 'eshk');
            keeper.bill = keeper.bill.slice(0, billct || 0);
            keeper.occupancyRecheckPending = bill_p === -1000;
        }
        // minvent is newest first, the record oldest first
        w.inventory = remnant ? [] : [...chain(m.minvent)].reverse().map(o =>
            this.addObject(o, { kind: 'monster-inventory', monster: this.ref(id) }));
        w.wielded = remnant ? null : this.object(m.mw);
        return w;
    }
    addMonster(m, placement) {
        const id = monsterId(m);
        this.ownerPart.set(id, this.current.part);
        this.current.monsters[id] = this.monsterRecord(m, placement);
        return id;
    }
}

// What a hidden monster (or the hero) is taken for.  `corpsenm` tells more of
// it: an altar's alignment, a corpse's species, a fruit.
function appearance_to_wire(m, corpsenm) {
    const type = m.m_ap_type || 0, value = m.mappearance || 0;
    const [kind, name] = F.DISGUISES[type & M_AP_TYPMASK];
    const w = { kind, value: name && name.put(value), descriptionKnown: !!(type & M_AP_F_DKNOWN) };
    if (w.value === 'altar')
        w.altarAlignment = F.align.put(F.maskToAlign(corpsenm ?? 0));
    if (kind === 'object' && [CORPSE, STATUE, FIGURINE, EGG, TIN].includes(value))
        w.objectSpecies = F.speciesOrNull.put(corpsenm ?? -1);
    if (kind === 'object' && value === SLIME_MOLD)
        w.fruit = `fruit:${corpsenm}`;
    return w;
}

function placementOf({ mstate, mhp, mx }) {
    return mstate & MON_LIMBO ? 'limbo' : mstate & MON_MIGRATING ? 'migrating'
        : mhp <= 0 && mstate & MON_DETACH ? 'deleted' : mstate & MON_OFFMAP && !mx ? 'detached' : 'floor';
}

// ---- a level ----

// Writes the level now in `game`, called `uz`.  `at` is the move the hero was
// last there; for the current level, now.  Returns the part and three things
// that export_livesnap() collects over all levels.
function levelPart(entities, uz, lastActiveMove, isCurrentLevel) {
    const level = game.level, id = F.level.put(uz), here = entities.begin(id);
    const onLevel = kind => o => entities.addObject(o, { kind, level: id }, [o.ox, o.oy]);
    const monsters = chain(game.fmon, 'nmon').map(m => entities.addMonster(m, placementOf(m)));
    const floorObjects = level.objects.map(onLevel('floor'));
    const buriedObjects = chain(level.buriedobjlist).map(onLevel('buried'));
    const traps = (level.traps ?? []).map(trap_to_wire);
    const engravings = chain(level.head_engr, 'nxt_engr').map(engraving_to_wire);
    const stairs = chain(game.stairs, 'next')
        .map(s => ({ id: `stair:${s.sx}:${s.sy}`, ...toWire(F.STAIRWAY, s), extensions: {} }));
    const regions = (level.regions ?? []).map((r, i) => region_to_wire(r, i, lastActiveMove, isCurrentLevel, entities));
    const worms = wormRecords(entities);
    const rooms = roomRecords(level, entities, here);
    const lights = lightSources(entities, here);
    const timers = timersOf(entities, id);

    // Unpaid things the hero has used up belong to a bill, not to the level.
    entities.current = entities.global;
    const keeperOf = o => chain(game.fmon, 'nmon')
        .find(m => m.isshk && mextra(m, 'eshk').bill?.some(b => b.bo_id === o.o_id));
    const billObjects = chain(game.billobjs)
        .map(o => entities.addObject(o, { kind: 'shop-bill', shopkeeper: entities.monster(keeperOf(o)) }));

    const track = game._track, ids = list => list.map(t => t.id);
    return { timers, lights, billObjects, wire: {
        format: 'nethack-livesnap-level-1', schemaVersion: 1, ruleset: RULESET, partId: id, levelId: id,
        identity: levelAddress(uz), lastActiveMove: String(lastActiveMove),
        regionAllocationCapacity: isCurrentLevel ? level.max_regions || 0 : regions.length,
        flags: toWire(F.LEVEL_FLAGS, level.flags),
        arrival: { upDestination: F.arrivalRegion.put(game.updest), downDestination: F.arrivalRegion.put(game.dndest) },
        map: mapColumns(level, uz), doors: (level.doors ?? []).slice(0, level.doorindex || 0).map(F.point.put),
        rooms: byId(rooms), roomOrder: ids(rooms),
        entities: { monsters: here.monsters, objects: here.objects, traps: byId(traps), engravings: byId(engravings),
            stairs: byId(stairs), regions: byId(regions), lightSources: lights.local, worms: byId(worms),
            cemetery: F.cemetery.put(level.bonesinfo), shopDamage: shopDamage.put(level.damagelist) },
        // the engine's lists are ordered, and play depends on the order
        ordering: { monsters, floorObjects, buriedObjects, piles: pilesTopToBottom(level), traps: ids(traps),
            engravings: ids(engravings), stairs: ids(stairs), regions: ids(regions),
            lightSources: Object.keys(lights.local), worms: ids(worms) },
        exclusions: F.exclusions.put(game.exclusion_zones),
        heroTrack: { capacity: 100, count: track?.utcnt || 0, nextIndex: track?.utpnt || 0,
            slots: Array.from({ length: 100 }, (_, i) => F.point.put(track?.utrack?.[i])) },
        waterLevel: waterLevel(uz, isCurrentLevel), specialState: { kind: 'none', data: {} }, extensions: descriptions(uz),
    } };
}

// Each square with objects, in row-major order, and its pile from the top down
function pilesTopToBottom(level) {
    const squares = new Set(level.objects.map(o => o.oy * COLNO + o.ox));
    return [...squares].sort((a, b) => a - b).map(square => {
        const x = square % COLNO, y = (square - x) / COLNO;
        return { at: [x, y], objects: level_objects_at(x, y).map(objectId) };
    });
}

function trap_to_wire(t) {
    const w = { id: `trap:${t.tx}:${t.ty}`, ...toWire(F.TRAP, t), extensions: {} };
    const spot = t.launch ?? t.teledest;
    if (w.type === 'teleportation trap' && spot?.x > 0) {
        w.destinationPosition = F.point.put(spot);
    } else if (w.type === 'rolling boulder trap') {
        w.launchPosition = F.point.put(spot);
        w.secondaryLaunchPosition = F.point.put(t.launch2);
    } else if (w.type === 'pit' || w.type === 'spiked pit') {
        w.adjacentPitMask = t.conjoined || 0;
    } else if (w.type === 'squeaky board') {
        w.noteIndex = t.tnote || 0;
    }
    return w;
}

// Leading characters that were wiped out stay in storage, as blanks, until the
// level is saved: actual_off and remembered_off count them.
function engraving_to_wire(e) {
    const w = { id: `engraving:${e.engr_x}:${e.engr_y}`, ...toWire(F.ENGRAVING, e), extensions: {} };
    if (e.actual_off)
        w.recoverableText = ' '.repeat(e.actual_off) + w.actualText;
    if (e.remembered_off)
        w.recoverableRememberedText = ' '.repeat(e.remembered_off) + w.rememberedText;
    return w;
}

// Every region is a gas cloud.  Its remaining time is written as the move it
// ends at.
function region_to_wire(r, i, lastActiveMove, isCurrentLevel, entities) {
    return {
        id: `region:${i + 1}`, kind: 'gas cloud', rectangles: r.rects.map(F.rect.put), ...toWire(F.REGION, r),
        attachment: r.attach_2_u ? { kind: 'hero' } : r.attach_2_m
            ? { kind: 'monster', monster: entities.ref(`monster:${r.attach_2_m}`) } : { kind: 'none' },
        expirationMove: r.ttl === -1 ? null : String(lastActiveMove + r.ttl),
        heroInside: !!(r.player_flags & REG_HERO_INSIDE), blamedOnHero: !(r.player_flags & REG_NOT_HEROS),
        monstersInside: (r.monsters ?? []).slice(0, r.n_monst ?? undefined).map(m => `monster:${m}`),
        monsterRosterCapacity: isCurrentLevel ? r.max_monst || 0 : r.n_monst || 0,
        displaySymbol: r.arg?.a_int > 0 ? 'poison cloud' : 'cloud', extensions: {},
    };
}

// The tails of long worms, by worm number
function wormRecords(entities) {
    return [...(game.wtails ?? []).entries()].filter(([n, tail]) => n && tail).map(([n, tail]) => ({
        id: `worm:${n}`, monster: entities.monster(chain(game.fmon, 'nmon').find(m => m.wormno === n)),
        segments: chain(tail, 'nseg').map(s => [s.wx, s.wy]), nextGrowthMove: String(game.wgrowtime[n] || 0),
    }));
}

// Rooms are numbered as in C, where subrooms stand after the last room.
function roomRecords(level, entities, here) {
    const rooms = [...level.rooms.slice(0, level.nroom || 0).entries(),
                   ...(level.subrooms ?? []).slice(0, level.nsubroom || 0).map((r, i) => [MAXNROFROOMS + 1 + i, r])];
    const idOf = new Map(rooms.map(([n, r]) => [r, `room:${n}`]));
    return rooms.map(([n, r]) => ({
        id: `room:${n}`, ...toWire(F.ROOM, r), needsFilling: !!r.needfill, roomNumberIndex: r.made_as ?? r.roomnoidx,
        ...(r.needfill === 2 && { fillingMode: 'level flags only' }),
        subrooms: (r.sbrooms ?? []).slice(0, r.nsubrooms || 0).map(s => idOf.get(s)),
        resident: r.resident?.m_id && here.monsters[monsterId(r.resident)] ? entities.monster(r.resident) : null,
    }));
}

// The moving bubbles of the Plane of Water, or the clouds of the Plane of Air.
// The engine's bounds include a border of one square.
function waterLevel(uz, isCurrentLevel) {
    if (!game.bbubbles)
        return null;
    const bubbles = chain(game.bbubbles, 'next'), idOf = b => `bubble:${bubbles.indexOf(b) + 1}`;
    const isWater = uz.dlevel === game.dungeon_topology.d_water_level.dlevel;
    return {
        kind: isWater ? 'water bubbles' : 'air clouds',
        bounds: { lowX: game.wl_xmin + 1, highX: game.wl_xmax - 1, lowY: game.wl_ymin + 1, highY: game.wl_ymax - 1 },
        bubbles: byId(bubbles.map(b => {
            const [width, height, ...rows] = b.bm;
            return { id: idOf(b), origin: [b.x, b.y], velocity: { dx: b.dx, dy: b.dy }, width, height,
                     rows: rows.slice(0, height), extensions: {} };
        })),
        order: bubbles.map(idOf),
        heroSteeringBubble: isCurrentLevel && isWater && bubbles.includes(game.hero_bubble) ? idOf(game.hero_bubble) : null,
    };
}

// The engine has one chain of light sources (light_base).  A light goes with
// what gives it, so to this level's part or the global one; `all` keeps the
// order of the chain as [id, part].
function lightSources(entities, here) {
    const all = [], local = {}, globals = {};
    for (const { id: { a_obj, a_monst }, range } of chain(game.light_base, 'next')) {
        const isHero = a_monst === game.youmonst, target = isHero ? null : a_obj ? objectId(a_obj) : monsterId(a_monst);
        const id = `light:${target ?? 'hero'}`, isLocal = !isHero && entities.ownerPart.get(target) === here.part;
        entities.current = isLocal ? here : entities.global;
        (isLocal ? local : globals)[id] =
            { id, target: entities.ref(target), radius: range || 0, heroAttached: isHero, extensions: {} };
        all.push([id, entities.current.part]);
    }
    return { all, local, globals };
}

// The timers now running (timer_base, soonest first).  All stand in the global
// part, each naming its object, or its level and square.
function timersOf(entities, levelId) {
    entities.current = entities.global;
    return chain(game.timer_base, 'next').map(({ tid, timeout, kind, func_index, arg }) => {
        const isObject = kind === TIMER_OBJECT, spot = arg?.a_long ?? arg; // x and y in 16 bits each
        return { id: `timer:${tid}`, deadline: String(timeout), kind: isObject ? 'object' : 'level',
            action: F.timerAction.put(func_index), extensions: {},
            target: isObject ? entities.object(arg.a_obj)
                : { level: levelId, position: [(spot >>> 16) & 0xffff, spot & 0xffff] } };
    });
}

// The map as columns: one array per field of a square, in row-major order.  A
// field that has its neutral value everywhere is left out.
function mapColumns(level, uz) {
    const columns = {}, rememberedGlyph = [], lastSeenTerrain = [], walls = wall_set(uz);
    const emptyCellValue = (field, value) => (field === 'terrain' ? 'stone' : value === true ? false
        : field === 'seenDirections' || field === 'terrainTransitionResidue' ? 0 : null);
    for (let i = 0; i < COLNO * ROWNO; i++) {
        const x = i % COLNO, y = (i - x) / COLNO, loc = level.at(x, y);
        for (const [field, value] of Object.entries(map_square_to_wire(loc))) {
            if (columns[field] || (value && value !== 'stone'))
                (columns[field] ??= new Array(COLNO * ROWNO).fill(emptyCellValue(field, value)))[i] = value;
        }
        rememberedGlyph.push(glyph_to_wire(loc.remembered_glyph, walls));
        lastSeenTerrain.push(F.terrain.put(level.lastseentyp?.[x]?.[y] || 0));
    }
    const memory = {};
    if (rememberedGlyph.some(g => g.kind !== 'unexplored'))
        memory.rememberedGlyph = rememberedGlyph;
    if (lastSeenTerrain.some(t => t !== 'stone'))
        memory.lastSeenTerrain = lastSeenTerrain;
    return { width: COLNO, height: ROWNO, cellOrder: 'row-major-yx', columns, memory };
}

// ---- the global part ----

const generator = c => ({ algorithm: 'isaac64', algorithmVersion: 1, wordEncoding: 'u64-lower-hex-16',
    ...toWire(F.GENERATOR, c) });

// The hero `u`.  While the tutorial is played there are two: the one playing and
// the real one set aside, whose equipment `slots(name)` then finds by other
// means and who has none of the state that `game` keeps outside of u.
const LIVE_SLOTS = slot => game[slot];
function heroRecord(entities, u, inventory, spellBook, slots = LIVE_SLOTS) {
    const suspended = slots !== LIVE_SLOTS, w = toWire(F.HERO, u);
    for (const part in F.HERO_PARTS)
        w[part] = toWire(F.HERO_PARTS[part], u, entities);
    w.skills.advancementHistory.splice(w.skills.advances);
    w.travelTarget = game.context.travel && !suspended ? [u.tx || 0, u.ty || 0] : null;
    w.destinationLevel = u.utotype && u.utolev ? F.level.put(u.utolev) : null;
    w.polymorph.appearance = suspended ? { kind: 'self', value: null }
        : appearance_to_wire(game.youmonst, mextra(game.youmonst, 'mcorpsenm'));
    w.attributes = Object.fromEntries(F.ATTRIBUTES.map((name, i) =>
        [name, Object.fromEntries(Object.entries(F.ATTRIBUTE_SETS).map(([k, set]) => [k, u[set].a[i]]))]));
    w.properties = Object.fromEntries(F.ENUMS.property.map(e => [e.key, toWire(F.PROPERTY, u.uprops[e.cIndex])]));
    w.trap = { kind: u.utrap ? F.trappedIn.put(u.utraptype || 0) : 'none', remainingTurns: u.utrap || 0 };
    // u.bglyph and u.cglyph are glyph numbers in C, zeroed at the start: 0 is
    // the first monster's glyph
    const under = g => (g === 0 ? { kind: 'monster', species: F.species.put(0), gender: 'male', presentation: 'normal' }
        : glyph_to_wire(g === -1 ? null : g, wall_set(u.uz)));
    w.punishment = { ball: entities.object(slots('uball')), chain: entities.object(slots('uchain')),
        feltMask: u.bc_felt || 0, displayOrder: [[], ['ball', 'chain'], ['chain', 'ball']][u.bc_order || 0] ?? [],
        ballUnderlyingGlyph: under(u.bglyph), chainUnderlyingGlyph: under(u.cglyph) };
    w.equipment = { showBashingReminder: !!game.unweapon && !suspended };
    for (const [name, slot] of Object.entries(F.EQUIPMENT))
        w.equipment[name] = entities.object(slots(slot));
    // the spell book's first empty entry ends it
    const book = spellBook ?? [], end = book.findIndex(s => !s.sp_id);
    w.spells = book.slice(0, end < 0 ? book.length : end).map(s => toWire(F.SPELL, s));
    return { ...w, inventory, extensions: {} };
}

function dungeonState() {
    const g = game, topo = g.dungeon_topology;
    const branches = chain(g.branches, 'next').map(b => toWire(F.BRANCH, b));
    const special = chain(g.sp_levchn, 'next').map((s, i) => [`special:${i + 1}`, toWire(F.SPECIAL_LEVEL, s)]);
    const generatedLevels = {};
    for (let n = 1; n < (g.level_info?.length ?? 0); n++) {
        const flags = g.level_info[n]?.flags || 0;
        const seen = chain(g.mapseenchn, 'next').find(m => F.ledgerOf(m.lev) === n);
        if (!(flags & 7) && !seen)
            continue;
        generatedLevels[`level:${n}`] = { level: `level:${n}`, address: levelAddress(F.levelAt(n)),
            visited: !!(flags & VISITED),
            partExists: g.levelfiles?.has?.(n) || n === F.ledgerOf(g.u.uz) || !!(flags & LFILE_EXISTS),
            annotation: seen?.custom || null };
    }
    const dungeons = {};
    g.dungeons.slice(0, g.n_dgns).forEach((d, i) => {
        const order = g.luathemes?.[i]?.globals?.align;
        dungeons[d.dname] = { ...toWire(F.DUNGEON, d),
            themedRoomsAlignmentOrder: order?.length ? F.themeAlignments.put(order) : null };
    });
    const w = {
        dungeons, branches: byId(branches), branchOrder: branches.map(b => b.id),
        specialLevels: Object.fromEntries(special), specialLevelOrder: special.map(([id]) => id),
        generatedLevels: generatedLevels, mainDungeon: g.dungeons[0].dname, levelAnchors: {},
        planeBubbleTraversal: g.bubbles_up ? 'forward' : 'reverse', invocationPosition: F.pointOrNull.put(g.inv_pos),
    };
    for (const [role, field] of Object.entries(F.DUNGEON_ROLES))
        w[role] = g.dungeons[topo[field]]?.dname;
    for (const [name, field] of Object.entries(F.LEVEL_ANCHORS))
        w.levelAnchors[name] = topo[field]?.dlevel ? F.level.put(topo[field]) : null;
    return w;
}

// What the hero knows of object types and levels
function knowledge() {
    const types = {}, overview = {};
    for (const { cIndex, key } of F.all_types('object')) {
        const o = objects[cIndex], w = types[key] = toWire(F.OBJECT_KNOWLEDGE, o);
        for (const deal of ['sell', 'buy']) {
            const low = o[`oc_${deal}_minseen`] || 0, high = o[`oc_${deal}_maxseen`] || 0, seen = high && low <= high;
            w[`${deal}PriceMinimumSeen`] = seen && low ? String(low) : null;
            w[`${deal}PriceMaximumSeen`] = seen ? String(high) : null;
        }
    }
    for (const m of chain(game.mapseenchn, 'next')) {
        const w = toWire(F.OVERVIEW, m);
        w.rooms = (m.msrooms ?? []).map((r, i) => ({ room: `room:${i}`, seen: !!r.seen, untended: !!r.untended }))
            .filter(r => r.seen || r.untended);
        w.knownBranch = m.br ? `branch:${m.br.id}` : null;
        overview[w.level] = w;
    }
    return { objectDiscoveries: discoveries(game.disco), objectTypeKnowledge: types, levelOverview: overview,
             eggKnowledge: eggs(game.mvitals), extensions: {} };
}
const discoveries = disco => (disco ?? []).filter(o => o).map(F.objectType.put);
const eggs = mvitals => Object.fromEntries(F.all_types('monster')
    .filter(e => mvitals[e.cIndex]?.mvflags & MV_KNOWS_EGG).map(e => [e.key, true]));
const vitality = mvitals => Object.fromEntries(F.all_types('monster')
    .map(e => [e.key, F.vitality.put(mvitals[e.cIndex])]));

function progress() {
    const g = game, artifacts = F.all_types('artifact').filter(e => g.artiexist[e.cIndex]);
    return {
        quest: toWire(F.QUEST, g.quest_status),
        artifacts: Object.fromEntries(artifacts.map(e => [e.key, toWire(F.ARTIFACT, g.artiexist[e.cIndex])])),
        artifactDiscoveryOrder: (g.artidisco ?? []).filter(a => a).map(F.artifact.put),
        monsterVitality: vitality(g.mvitals),
        remainingOracles: (g.oracle_loc ?? []).slice(0, g.oracle_cnt || 0).map(String),
        castleTune: g.tune || '', extensions: {},
        immediateKiller: g.killer?.name ? toWire(F.KILLER, g.killer) : null,
        delayedKillers: F.delayedKillers.put(g.killer?.next),
    };
}

// The game's object types after shuffling: which description, color... each has
function staticOverlays() {
    const definition = i => {
        const from = objects[i].oc_descr_idx ?? i;
        return { ...toWire(F.OBJECT_DEFINITION, objects[i]), unidentifiedDescription: obj_descr[from].oc_descr ?? null,
            descriptionSource: from === i ? null : F.objectRow.put(from) };
    };
    return {
        fruits: F.fruits.put(game.ffruit),
        objectDefinitions: Object.fromEntries(F.all_types('object').map(({ cIndex: i, key }) =>
            [key, { ...definition(i), generationProbability: objects[i].oc_prob || 0,
                    directionBehavior: F.direction(objects[i]) }])),
        appearanceDefinitions: Object.fromEntries(F.ENUMS.objectAppearance.map(e => [e.key, definition(e.cIndex)])),
        extensions: {},
    };
}

// Picking or forcing a lock, if the hero has begun to
const PICK_TOOLS = ['skeleton key', 'lock pick', 'credit card'];
function lockAttempt(entities) {
    const x = game.xlock;
    if (!x || (!x.usedtime && !x.box && !x.door))
        return null;
    const door = x.door ? doorSpot(x.door) : null;
    return { usedTurns: x.usedtime || 0, successChance: x.chance || 0, magicKey: !!x.magic_key,
        box: entities.object(x.box), door,
        method: x.picktyp > 1 ? { kind: 'picking', tool: PICK_TOOLS.find(k => F.objectType.get(k) === x.picktyp) }
            : { kind: 'forcing', force: x.picktyp ? 'blade' : 'blunt' },
    };
}
// The engine points at the door's square; the record gives its position, or
// null when it is not on this level.
function doorSpot(loc) {
    if (loc.x !== undefined && loc.typ === undefined)
        return [loc.x, loc.y];
    for (let x = 0; x < COLNO; x++)
        for (let y = 0; y < ROWNO; y++)
            if (game.level.at(x, y) === loc)
                return [x, y];
    return null;
}

// The state of the turn and of commands in progress.  This comes after the
// inventories, since occupations keep pointers that may be out of date.
function commandContext(entities) {
    const g = game, cacheLevel = g.align_shift_lev, w = toWire(F.CONTEXT, g.context, entities);
    w.novel.passageIndices.length = w.novel.passageCount;
    return {
        ...w, ...toWire(F.STATICS, g),
        lockAttempt: lockAttempt(entities),
        rememberedTravelTarget: g.iflags.travelcc?.x > 0 ? F.point.put(g.iflags.travelcc) : null,
        monsterAlignmentCacheMove: String(g.align_shift_oldmoves || 0),
        monsterAlignmentCacheSpecialLevel: cacheLevel ? F.level.put(cacheLevel.dlevel ?? cacheLevel) : null,
        savedMealHungerCategory: g.saved_hs ? F.hungerState.put(g.save_hs) : null, extensions: {},
    };
}

// Messages, oldest first.  The message window keeps them in a ring of rows:
// `maxrow` is the next to be written, so what stands from there on is older.
function historyState() {
    const g = game, win = g.tty_wins[g.WIN_MESSAGE], next = win.maxrow || 0, rows = [...(win.data ?? []).keys()];
    const entry = (text, move) => ({ text, move: move ? String(move) : null });
    return {
        ...toWire(F.HISTORY_STATICS, g),
        messages: [...rows.slice(next), ...rows.slice(0, next)].filter(i => win.data[i])
            .map(i => entry(win.data[i], win.moves?.[i])),
        pendingMessage: g.toplines ? entry(g.toplines, g.toplines_move) : null,
        messageRecallOffset: rows.length ? (win.maxrow - win.maxcol + win.rows) % win.rows : 0,
        oldestAtNextWrite: !!win.data?.[win.maxrow], versionInformationInitialized: !!g.lua_ver,
        nextCleaverSweepDirection: g.cleave_clockwise ? 'clockwise' : 'counterclockwise',
        wishHistory: g.wish_history ?? [], gameLog: F.gameLog.put(g.gamelog),
    };
}

// While the tutorial is played, the real hero, inventory and knowledge are set
// aside (nhlua.js, gmst_xxx).
function tutorialState(entities) {
    const g = game, events = g.luacore?.globals.tutorial_events;
    const state = { hungerWarningCompleted: !!events && events[0] === undefined, suspension: null };
    if (g.gmst_stored) {
        const pack = chain(g.gmst_invent), u = g.gmst_ubak;
        const inventory = pack.map(o => entities.addObject(o, { kind: 'free' }));
        const worn = slot => pack.find(o => o.owornmask & WORN_MASKS[slot]) ?? null;
        state.suspension = { moves: String(g.gmst_moves),
            hero: heroRecord(entities, u, inventory, g.gmst_spl_book, worn),
            objectDiscoveries: discoveries(g.gmst_disco),
            monsterVitality: vitality(g.gmst_mvitals), eggKnowledge: eggs(g.gmst_mvitals) };
    }
    return state;
}
// Equipment slots -> W_ARM ... W_CHAIN
const WORN_MASKS = { uarm: 1, uarmc: 2, uarmh: 4, uarms: 8, uarmg: 0x10, uarmf: 0x20, uarmu: 0x40, uwep: 0x100,
    uquiver: 0x200, uswapwep: 0x400, uamul: 0x10000, uleft: 0x20000, uright: 0x40000, ublindf: 0x80000,
    uskin: 0x20000000, uball: 0x200000, uchain: 0x400000 };

// The tutorial's callbacks, in the order of nhcb_counts[]: the record's field
// and handler name, the engine's hook and function
export const CALLBACKS = [['commandBefore', 'cmd_before', 'tutorial_cmd_before', 'tutorial command filter'],
    ['levelEnter', 'level_enter', 'tutorial_enter', 'tutorial enter'],
    ['levelLeave', 'level_leave', 'tutorial_leave', 'tutorial leave'],
    ['endTurn', 'end_turn', 'tutorial_turn', 'tutorial turn']];
const callbacks = () => Object.fromEntries(CALLBACKS.map(([field, , , handler], i) =>
    [field, game.nhcb_counts?.[i] ? [handler] : []]));

// Everything that is not part of one level
function globalPart(entities, config) {
    const g = game, u = g.u;
    const part = entities.current = entities.global;
    const inventory = chain(g.invent).map(o => entities.addObject(o, { kind: 'hero-inventory' }));
    const migratingObjects = chain(g.migrating_objs).map(o => {
        // ox, oy, omigr_from_xxx and owornmask say where it goes, whence and how
        const how = o.owornmask || 0, flags = F.MIGRATION.put(how);
        return entities.addObject(o, { kind: 'migrating', arrival: F.arrival.put(how & (MIGR_NOBREAK - 1)), ...flags,
            destination: o.ox || o.oy ? levelAddress({ dnum: o.ox, dlevel: o.oy }) : null,
            migrationOrigin: levelAddress({ dnum: o.omigr_from_dnum || 0, dlevel: o.omigr_from_dlevel || 0 }),
            migrationTraits: flags.toSpecies ? F.migrationTraits.put(o.corpsenm) : [] });
    });
    const following = chain(g.mydogs, 'nmon').map(m => entities.addMonster(m, 'following'));
    const migratingMonsters = chain(g.migrating_mons, 'nmon').map(m =>
        entities.addMonster(m, m.mstate & MON_LIMBO ? 'limbo' : 'migrating'));
    return {
        format: 'nethack-livesnap-global-1', schemaVersion: 1, ruleset: RULESET, partId: 'global',
        identity: { gameId: 'game:livesnap', nextLightSource: String(g.context.ident), ...toWire(F.IDENTITY, g) },
        time: { moves: String(g.moves), turnSequence: String(g.moves), elapsedSimulationSeconds: '0',
            birthDatetime: birthDatetime(config), realTimeSeconds: '0' },
        rng: { core: generator(g.coreCtx), display: generator(g.dispCtx), lua: generator(unusedLuaRngFromSeed(config.seed)) },
        player: { ...toWire(F.PLAYER, g), alignment: F.align.put(u.ualignbase[1]), gameSeed: String(config.seed),
            preferredPet: { c: 'kitten', d: 'little dog', h: 'pony' }[g.preferred_pet] ?? null },
        gameplayFlags: { ...toWire(F.GAMEPLAY_FLAGS, g), commandBindings: changed_bindings(),
            messageRules: (g.plinemsg_types ?? []).map(r => ({ pattern: r.pattern, action: F.messageAction.put(r.msgtype) })),
            commandAutocompletions: changed_autocompletions(),
            autopickupExceptions: chain(g.apelist, 'next')
                .map(a => ({ pattern: a.pattern, action: a.grab ? 'always pick up' : 'never pick up' })) },
        hero: heroRecord(entities, u, inventory, g.spl_book), tutorial: tutorialState(entities),
        dungeon: dungeonState(), knowledge: knowledge(), progress: progress(),
        entities: { monsters: part.monsters, objects: part.objects },
        ordering: { migratingMonsters, migratingObjects, followersInTransit: following },
        commandContext: commandContext(entities), history: historyState(), staticOverlays: staticOverlays(),
        scriptState: { kind: 'upstream-5.0.0', data: { callbacks: callbacks(),
            tutorialTransitionAvailable: !!g.nhcore_call_available?.[NHCORE_ENTER_TUTORIAL],
            questTextLoaded: !!g.questlua } },
        extensions: modules(),
    };
}
// The script's generator is seeded like the core one and never advanced.
function unusedLuaRngFromSeed(seed) {
    let s = BigInt.asUintN(64, BigInt(seed));
    const bytes = new Uint8Array(8);
    for (let i = 0; i < 8; i++, s >>= 8n)
        bytes[i] = Number(s & 0xffn);
    return isaac64_init(bytes);
}

// When the game began, in UTC
function birthDatetime({ datetime, tzOffset = 0 }) {
    const [, y, mo, d, h, mi, s] = datetime.match(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)$/).map(Number);
    return new Date(Date.UTC(y, mo - 1, d, h, mi + tzOffset, s)).toISOString().replace('.000Z', 'Z');
}

// What the screen shows and the game's state doesn't tell (FIELDS.md 14): the
// message shown, map squares drawn unlike the hero's memory of them, and a
// turn counter on the status line that has not been redrawn yet.
function presentation() {
    const g = game, tty = g.ttyDisplay, walls = wall_set(g.u.uz);
    const win = g.tty_wins[g.WIN_MESSAGE], grid = g.nhDisplay.grid;
    const drawnGlyphs = [];
    for (let y = 0; y < ROWNO; y++)
        for (let x = 1; x < COLNO; x++) {
            const glyph = glyph_to_wire(glyph_at(x, y), walls);
            if (JSON.stringify(glyph) !== JSON.stringify(glyph_to_wire(g.level.at(x, y).remembered_glyph, walls)))
                drawnGlyphs.push({ x, y, glyph });
        }
    const shown = [];
    for (let row = 0; tty.toplin && row <= (win.cury || 0); row++)
        shown.push(grid[row].map(c => c.ch).join('').trimEnd());
    const stale = g.flags.time && g.status_moves !== undefined && g.status_moves !== g.moves;
    return {
        format: 'nethack-livesnap-presentation-1', schemaVersion: 1, partId: 'presentation',
        terminal: { columns: 80, rows: 24 },
        messageWindow: { currentMessages: shown.join('') ? [shown.join('\n')] : [],
                         requiresAcknowledgement: tty.toplin === 1 && shown.join('') !== '',
                         stagedMessages: g.toplines ? [g.toplines] : [] },
        mapWindow: toWire(F.MAP_WINDOW, g.iflags),
        displayOptions: { ...toWire(F.DISPLAY_OPTIONS, g.iflags), primarySymbolSet: g.symset_name ?? null },
        drawnGlyphs, statusTimeShown: stale ? String(g.status_moves) : null, extensions: {},
    };
}

// ---- the levels the hero has left ----

// Reads the level file of ledger `n` into `game` and returns the move at which
// it was saved, or null if there is none.  The game's clock is set back to that
// move, so that getlev() finds no time to catch up on: the level stays as the
// hero left it.  Only for use under a checkpoint.
async function load_saved_level(n) {
    const g = game, u = g.u;
    const nhfp = open_levelfile(n, { v: '' });
    if (!nhfp)
        return null;
    u.uz = F.levelAt(n);
    u.ustuck = u.usteed = null;
    g.timer_base = g.light_base = null;
    g.bbubbles = g.ebubbles = g.exclusion_zones = null;
    g.wheads = g.wtails = g.wgrowtime = null;
    g.program_state.restoring = REST_LEVELS;
    g.moves = nhfp.recs.find(([tag]) => tag === 'lev-timestmp')[1];
    await getlev(nhfp, 0, n);
    // getlev() reverses the lights, reorders timers due at the same time, makes
    // the engravings new without their leading blanks, ends gas clouds that are
    // due, and forgets doors that belong to no room.  The record wants what the
    // file holds, so read those from it again.
    const saved = tag => {
        const recs = nhfp.recs.filter(([t]) => t === tag), copy = { ...nhfp, recs, rpos: 0, fixups: [] };
        return recs.map(() => Sfi(copy, tag));
    };
    g.light_base = F.link(chain(g.light_base, 'next').reverse(), 'next');
    const order = saved('timer').map(t => t.tid);
    g.timer_base = F.link(chain(g.timer_base, 'next').sort((a, b) =>
         order.indexOf(a.tid) - order.indexOf(b.tid)), 'next');
    const engravings = chain(saved('engravings')[0], 'nxt_engr');
    chain(g.level.head_engr, 'nxt_engr').forEach((e, i) => {
        const { engr_time, engr_txt } = engravings[i];
        Object.assign(e, { engr_time, engr_txt, actual_off: 0, remembered_off: 0 });
    });
    g.level.regions = saved('regions')[0]?.regions ?? [];
    g.level.doorindex = saved('lev-doorindex')[0];
    return g.moves;
}

// The global part's extension: the enabled modules, what each has stored, and
// the types they add, each with the native type it is like.
export function modules() {
    const { modules: enabled, state } = game.ext;
    if (!enabled.length)
        return {};
    const types = (kind, table) => F.added_types(kind).map(({ key, cIndex }) => ({ key,
        ...(table && { like: F.ENUMS[kind].find(e => e.cIndex === table[cIndex].mod_like).key }) }));
    return { [MODULES]: { modules: enabled.map(({ id, version, namespace }) => ({ id, version, namespace })),
        moduleState: structuredClone(state), objectTypes: types('object', objects),
        monsterTypes: types('monster', mons),
        artifactTypes: types('artifact') } };
}
// What a module says of the squares of level uz.
function descriptions(uz) {
    const list = game.ext.descriptions[level_key(uz)] ?? [];
    return list.length ? { [F.DESCRIPTIONS]: { descriptions: [...list].sort((a, b) => a.y - b.y || a.x - b.x)
        .map(({ x, y, ...what }) => ({ position: [x, y], ...what })) } } : {};
}
// ---- the whole record ----

// Every level but the current one, `here`.  Each is loaded into the running
// game in turn, which is then put back as it was.
async function saved_level_parts(entities, here) {
    const levels = [], checkpoint = takeCheckpoint();
    try {
        for (let n = 1; n <= maxledgerno(); n++) {
            const lastActiveMove = n !== here && await load_saved_level(n);
            if (lastActiveMove)
                levels.push(levelPart(entities, game.u.uz, lastActiveMove, false));
        }
    } finally {
        restoreCheckpoint(checkpoint);
    }
    return levels;
}

export async function export_livesnap(config, historyEnabled) {
    // only modules that are enabled in this game are recorded
    config = { ...config, jsModules: config.jsModules?.filter(m => game.ext.enabled.includes(m.id)) };
    const here = F.ledgerOf(game.u.uz), entities = new Entities();
    const levels = [levelPart(entities, game.u.uz, game.moves, true), ...await saved_level_parts(entities, here)];
    const wire = globalPart(entities, config);

    // The timer and light queues list the current level's first, then those of
    // each other level.
    const timers = levels.flatMap(l => l.timers);
    wire.entities.timers = byId(timers);
    wire.entities.lightSources = Object.assign({}, ...levels.map(l => l.lights.globals));
    wire.scheduler = { timerQueue: timers.map(t => t.id), extensions: {} };
    wire.ordering.lightSources = levels.flatMap(l => l.lights.all)
        .map(([id, ownerPart]) => ({ $ref: `${ownerPart === 'global' ? '' : ownerPart}#/entities/lightSources/${id}` }));
    wire.ordering.billObjects = levels.flatMap(l => l.billObjects);
    entities.resolveRefs();

    const parts = levels.map(l => l.wire);
    parts.sort((a, b) => (a.levelId < b.levelId ? -1 : 1));
    const part = (partId, kind) => ({ partId, format: `nethack-livesnap-${kind}-1` });
    const moves = String(game.moves);
    return {
        format: 'mazes-phase2-session-3', config: record_config(config), settings: { historyEnabled },
        game: check_against_schema({
            format: 'nethack-livesnap-bundle-1', schemaVersion: 1,
            manifest: {
                format: 'nethack-livesnap-manifest-1', schemaVersion: 1, profile: 'continuous', ruleset: RULESET,
                gameId: wire.identity.gameId, generation: '1',
                checkpoint: { kind: 'top-level-command-boundary', moves, inputSequence: moves, turnSequence: moves },
                currentLevel: `level:${here}`, global: part('global', 'global'),
                levels: parts.map(l => ({ levelId: l.levelId, part: part(l.partId, 'level'), roomOrder: l.roomOrder })),
                presentation: part('presentation', 'presentation'), requirements: extensions_used_by([wire, ...parts]),
                extensions: {},
            },
            parts: { global: wire, ...Object.fromEntries(parts.map(l => [l.partId, l])), presentation: presentation() },
        }, true)[1],
    };
}
