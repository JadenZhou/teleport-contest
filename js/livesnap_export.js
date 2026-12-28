// livesnap_export.js -- writes the running game as a Livesnap record.
//
// The current level is read from the live game.  Levels the hero has left are
// encoded in their level files: each is loaded in place of the current one
// under a checkpoint, written out the same way, and everything is put back.

import { changed_bindings } from './cmd.js';
import { game } from './gstate.js';
import { takeCheckpoint, restoreCheckpoint } from './checkpoint.js';
import { getlev } from './restore.js';
import { Sfi } from './sfbase.js';
import { open_levelfile } from './files.js';
import { REST_LEVELS, NHCORE_ENTER_TUTORIAL, COLNO, ROWNO, MIGR_NOBREAK, MIGR_NOSCATTER, MIGR_TO_SPECIES, MIGR_LEFTOVERS,
         I_SPECIAL, REG_HERO_INSIDE, REG_NOT_HEROS } from './const.js';
import { objects, obj_descr, STATUE, CORPSE, TIN, EGG, FIGURINE, SLIME_MOLD, SADDLE, LEASH } from './objects.js';
import { level_objects_at } from './mkobj.js';
import { extcmdlist } from './func_tab.js';
import { MODULES, check_bundle, requirements } from './livesnap_schema.js';
import { level_key } from './ext_events.js';
import { mons } from './monsters.js';
import * as F from './livesnap_fields.js';
import { state_to_wire } from './livesnap_objects.js';
import { cell_to_wire, shop_damage_to_wire, corridor_to_wire } from './livesnap_map.js';
import { glyph_to_wire, wall_set } from './livesnap_glyphs.js';
import { glyph_at } from './display.js';
import { depth, maxledgerno } from './dungeon.js';
import { isaac64_init } from './isaac64.js';

const RULESET = { name: 'NetHack', version: '5.0.0', variant: 'upstream' };

export const chain = (head, next = 'nobj') => {
    if (Array.isArray(head)) return head;
    const all = [];
    for (let p = head; p; p = p[next]) all.push(p);
    return all;
};
const byId = (kind, things) => Object.fromEntries(things.map(t => [t.id, t]));
const oid = o => `object:${o.o_id}`, mid = m => `monster:${m.m_id}`;
const mextra = (m, k) => m.mextra?.[k] ?? m[k] ?? null;

function levelAddress(lev) {
    return { levelId: F.level.put(lev), dungeon: game.dungeons[lev.dnum].dname, depth: depth(lev),
             ledger: F.ledgerOf(lev) };
}

// Where entities are written, and the references to them, which can only be
// spelled once every entity's part is known.
class Entities {
    constructor() {
        this.home = new Map();
        this.refs = [];
        this.global = this.begin('global');
    }
    begin(part) {
        this.current = { part, monsters: {}, objects: {} };
        return this.current;
    }
    ref(id) {
        if (!id) return null;
        const ref = { $ref: id };
        this.refs.push([ref, id, this.current.part]);
        return ref;
    }
    object(o) { return this.ref(o && oid(o)); }
    monster(m) { return this.ref(m && mid(m)); }
    link() {
        for (const [ref, id, part] of this.refs) {
            const home = this.home.get(id);
            if (!home) throw new Error(`exportLivesnap: ${id} is referred to but not in the record`);
            const kind = id.startsWith('object') ? 'objects' : 'monsters';
            ref.$ref = `${home === part ? '' : home}#/entities/${kind}/${id}`;
        }
    }

    addObject(o, placement, position = null) {
        const id = oid(o);
        const w = { id, placement, position, ...F.toWire(F.OBJECT, o) };
        if (placement.kind === 'migrating') w.wornMask = '0';
        w.propertiesMask = '0';
        w.timersAttached = o.timed || 0;
        state_to_wire(o, w);
        if (o.otyp === LEASH) w.leashedMonster = this.ref(o.leashmon ? `monster:${o.leashmon}` : null);
        const name = o.oextra?.oname || null, omid = o.oextra?.omid || 0;
        w.nameSource = !name ? 'none' : o.oartifact ? 'artifact' : o.ghostly ? 'bones' : 'player';
        w.extra = { givenName: name, attachedMonster: o.oextra?.omonst ? this.monsterRecord(o.oextra.omonst, 'deleted', true) : null,
                    associatedIdentity: !o.globby && omid ? `monster:${omid}` : null,
                    billingWeight: o.globby && omid ? omid : null };
        w.extensions = {};
        if (o.otyp === SADDLE && placement.kind !== 'migrating' && o.corpsenm > 0)
            w.extensions['org.nethack.saddle-carrier-history'] = { formerCarrier: `monster:${o.corpsenm}` };
        w.contents = chain(o.cobj).map(c => this.addObject(c, { kind: 'contained', container: this.ref(id) }));
        this.current.objects[id] = w;
        this.home.set(id, this.current.part);
        return id;
    }

    // `remnant` is a monster kept inside a corpse or statue (oextra->omonst)
    monsterRecord(m, placement, remnant = false) {
        const id = mid(m), self = { parentMonster: id };
        const moving = placement === 'migrating' || placement === 'limbo';
        const w = { id, species: F.species.put(m.data?.pmidx ?? m.mnum), placement, ...F.toWire(F.MONSTER, m) };
        w.position = placement === 'floor' || m.mx || m.my ? [m.mx || 0, m.my || 0] : null;
        w.statuses = F.toWire(F.MONSTER_STATUS, m);
        const worn = m.misc_worn_check || 0, mstate = m.mstate || 0;
        w.wornMask = String((worn & ~I_SPECIAL) >>> 0);
        w.gearRecheckPending = (worn & I_SPECIAL) !== 0;
        w.speciesLeftovers = ((m.migflags || 0) & MIGR_LEFTOVERS) !== 0;
        w.transitState = { bubbleMoving: !!(mstate & 0x10), endgameFree: !!(mstate & 0x20),
                           endgameMigrating: !!(mstate & 0x40), obliterate: !!(mstate & 0x80),
                           stillArriving: !!(mstate & 0x100) };
        const typed = { floor: 0, migrating: 4, limbo: 12, deleted: 2, detached: 1, following: 0 }[placement];
        w.unmodeledState = !remnant && (mstate & ~0x1f0) !== typed ? { mstate } : {};
        if (moving) {
            const [arrival, wanted, from] = m.mtrack, origin = { dnum: from.x, dlevel: from.y };
            Object.assign(w, { destinationLevel: F.level.put({ dnum: m.mux, dlevel: m.muy }),
                arrivalMode: F.arrival.put(arrival.x), preferredPosition: F.point.put(wanted),
                originLevel: levelAddress(origin), arrivingFromDeeperLevel: !!(arrival.y & 1),
                originWasWizardTower: !!(arrival.y & 2), track: [], believedHeroPosition: [0, 0] });
        }
        w.wormState = !m.wormno ? { kind: 'none' } : moving
            ? { kind: 'detached segments', segmentCount: m.wormno } : { kind: 'level worm', wormId: `worm:${m.wormno}` };
        w.appearance = appearance_to_wire(m, mextra(m, 'mcorpsenm'));
        const part = (key, rows) => { const e = mextra(m, key); return e ? { ...self, ...F.toWire(rows, e) } : null; };
        const guard = part('egd', F.GUARD), keeper = part('eshk', F.SHOPKEEPER);
        if (guard) guard.fakeCorridor = (mextra(m, 'egd').fakecorr ?? []).slice(0, guard.constructedLength).map(corridor_to_wire);
        if (keeper) {
            const shk = mextra(m, 'eshk');
            keeper.bill = keeper.bill.slice(0, shk.billct || 0);
            keeper.occupancyRecheckPending = shk.bill_p === -1000;
        }
        w.extra = { givenName: mextra(m, 'mgivenname') || null, vaultGuard: guard, shopkeeper: keeper,
                    priest: m.ispriest || mextra(m, 'epri') ? part('epri', F.PRIEST) : null,
                    minion: part('emin', F.MINION), pet: part('edog', F.PET), bones: part('ebones', F.BONES) };
        w.extensions = {};
        w.inventory = remnant ? [] : [...chain(m.minvent)].reverse().map(o =>
            this.addObject(o, { kind: 'monster-inventory', monster: this.ref(id) }));
        w.wielded = remnant ? null : this.object(m.mw);
        return w;
    }
    addMonster(m, placement) {
        const id = mid(m);
        this.home.set(id, this.current.part);
        this.current.monsters[id] = this.monsterRecord(m, placement);
        return id;
    }
}

const M_AP_F_DKNOWN = 8;
function appearance_to_wire(m, corpsenm) {
    const type = m.m_ap_type || 0, value = m.mappearance || 0;
    const w = { kind: ['self', 'map feature', 'object', 'monster'][type & 7], value: null,
                descriptionKnown: !!(type & M_AP_F_DKNOWN) };
    if (w.kind === 'map feature') {
        w.value = F.mapSymbol.put(value);
        if (w.value === 'altar') w.altarAlignment = F.align.put(F.maskToAlign(corpsenm ?? 0));
    } else if (w.kind === 'object') {
        w.value = F.objectType.put(value);
        if ([CORPSE, STATUE, FIGURINE, EGG, TIN].includes(value)) w.objectSpecies = F.speciesOrNull.put(corpsenm ?? -1);
        if (value === SLIME_MOLD) w.fruit = `fruit:${corpsenm}`;
    } else if (w.kind === 'monster') {
        w.value = F.species.put(value);
    }
    return w;
}

const placementOf = m => (m.mstate & 8 ? 'limbo' : m.mstate & 4 ? 'migrating'
    : m.mhp <= 0 && m.mstate & 2 ? 'deleted' : m.mstate & 1 && !m.mx ? 'detached' : 'floor');

// ---- a level ----

// Writes the level now in `game` into `entities`; `at` is its last active move.
function levelPart(entities, uz, at, isCurrent) {
    const L = game.level, id = F.level.put(uz);
    const here = entities.begin(id);
    const floor = { kind: 'floor', level: id }, buried = { kind: 'buried', level: id };
    const monsters = chain(game.fmon, 'nmon').map(m => entities.addMonster(m, placementOf(m)));
    const floorObjects = L.objects.map(o => entities.addObject(o, floor, [o.ox, o.oy]));
    const buriedObjects = chain(L.buriedobjlist).map(o => entities.addObject(o, buried, [o.ox, o.oy]));

    const squares = [...new Set(L.objects.map(o => o.oy * COLNO + o.ox))].sort((a, b) => a - b);
    const piles = squares.map(s => {
        const x = s % COLNO, y = (s - x) / COLNO;
        return { at: [x, y], objects: level_objects_at(x, y).map(oid) };
    });
    const traps = (L.traps ?? []).map(t => {
        const w = { id: `trap:${t.tx}:${t.ty}`, ...F.toWire(F.TRAP, t), extensions: {} };
        const spot = t.launch ?? t.teledest;
        if (w.type === 'teleportation trap') {
            if (spot && spot.x > 0) w.destinationPosition = F.point.put(spot);
        } else if (w.type === 'rolling boulder trap') {
            w.launchPosition = F.point.put(spot);
            w.secondaryLaunchPosition = F.point.put(t.launch2);
        } else if (w.type === 'pit' || w.type === 'spiked pit') {
            w.adjacentPitMask = t.conjoined || 0;
        } else if (w.type === 'squeaky board') {
            w.noteIndex = t.tnote || 0;
        }
        return w;
    });
    const engravings = chain(L.head_engr, 'nxt_engr').map(e => {
        const w = { id: `engraving:${e.engr_x}:${e.engr_y}`, ...F.toWire(F.ENGRAVING, e), extensions: {} };
        // wiped leading characters stay in storage, as blanks, until the level is saved
        const { actual_text, remembered_text } = e.engr_txt;
        if (e.actual_off) w.recoverableText = ' '.repeat(e.actual_off) + actual_text;
        if (e.remembered_off) w.recoverableRememberedText = ' '.repeat(e.remembered_off) + remembered_text;
        return w;
    });
    const stairs = chain(game.stairs, 'next').map(s => ({ id: `stair:${s.sx}:${s.sy}`, ...F.toWire(F.STAIRWAY, s), extensions: {} }));
    const regions = (L.regions ?? []).map((r, i) => ({
        id: `region:${i + 1}`, kind: 'gas cloud', rectangles: r.rects.map(F.rect.put),
        attachment: r.attach_2_u ? { kind: 'hero' } : r.attach_2_m
            ? { kind: 'monster', monster: entities.ref(`monster:${r.attach_2_m}`) } : { kind: 'none' },
        enterMessage: r.enter_msg || null, leaveMessage: r.leave_msg || null,
        expirationMove: r.ttl === -1 ? null : String(at + r.ttl),
        heroInside: !!(r.player_flags & REG_HERO_INSIDE), blamedOnHero: !(r.player_flags & REG_NOT_HEROS),
        monstersInside: (r.monsters ?? []).slice(0, r.n_monst ?? undefined).map(m => `monster:${m}`),
        monsterRosterCapacity: isCurrent ? r.max_monst || 0 : r.n_monst || 0,
        visible: !!r.visible, displaySymbol: r.arg?.a_int > 0 ? 'poison cloud' : 'cloud',
        damage: r.arg?.a_int ?? 0, extensions: {},
    }));
    const worms = [];
    for (let n = 1; n < (game.wtails?.length ?? 0); n++) {
        if (!game.wtails[n]) continue;
        const owner = chain(game.fmon, 'nmon').find(m => m.wormno === n);
        worms.push({ id: `worm:${n}`, monster: entities.monster(owner),
                     segments: chain(game.wtails[n], 'nseg').map(s => [s.wx, s.wy]),
                     nextGrowthMove: String(game.wgrowtime[n] || 0) });
    }
    const rooms = [...L.rooms.slice(0, L.nroom || 0).entries(),
                   ...(L.subrooms ?? []).slice(0, L.nsubroom || 0).map((r, i) => [41 + i, r])];
    const roomIds = new Map(rooms.map(([i, r]) => [r, `room:${i}`]));
    const roomRecords = rooms.map(([i, r]) => ({
        id: `room:${i}`, ...F.toWire(F.ROOM, r), needsFilling: !!r.needfill,
        roomNumberIndex: r.made_as ?? r.roomnoidx,
        ...(r.needfill === 2 && { fillingMode: 'level flags only' }),
        subrooms: (r.sbrooms ?? []).slice(0, r.nsubrooms || 0).map(s => roomIds.get(s)),
        resident: r.resident?.m_id && here.monsters[mid(r.resident)] ? entities.monster(r.resident) : null,
    }));
    const lights = lightSources(entities, here);
    const timers = timersOf(entities, id);
    entities.current = entities.global;
    const billObjects = chain(game.billobjs).map(o => entities.addObject(o, { kind: 'shop-bill', shopkeeper: entities.monster(
        chain(game.fmon, 'nmon').find(m => m.isshk && mextra(m, 'eshk').bill?.some(b => b.bo_id === o.o_id))) }));
    const map = mapPart(L, uz);
    return { timers, lights, billObjects, wire: {
        format: 'nethack-livesnap-level-1', schemaVersion: 1, ruleset: RULESET, partId: id, levelId: id,
        identity: levelAddress(uz), lastActiveMove: String(at),
        regionAllocationCapacity: isCurrent ? L.max_regions || 0 : regions.length,
        flags: F.toWire(F.LEVEL_FLAGS, L.flags),
        arrival: { upDestination: F.arrivalRegion.put(game.updest), downDestination: F.arrivalRegion.put(game.dndest) },
        map, doors: (L.doors ?? []).slice(0, L.doorindex || 0).map(F.point.put),
        rooms: byId('room', roomRecords), roomOrder: roomRecords.map(r => r.id),
        entities: { monsters: here.monsters, objects: here.objects, traps: byId('trap', traps),
            engravings: byId('engraving', engravings), stairs: byId('stair', stairs), regions: byId('region', regions),
            lightSources: here.lightSources, worms: byId('worm', worms),
            cemetery: chain(L.bonesinfo, 'next').map(b => F.toWire(F.CEMETERY, b)),
            shopDamage: chain(L.damagelist, 'next').map(shop_damage_to_wire) },
        ordering: { monsters, floorObjects, buriedObjects, piles, traps: traps.map(t => t.id),
            engravings: engravings.map(e => e.id), stairs: stairs.map(s => s.id), regions: regions.map(r => r.id),
            lightSources: lights.local, worms: worms.map(w => w.id) },
        exclusions: chain(game.exclusion_zones, 'next').map(z => ({ type: F.EXCLUSION.put(z.zonetype), rectangle: F.rect.put(z) })),
        heroTrack: { capacity: 100, count: game._track?.utcnt || 0, nextIndex: game._track?.utpnt || 0,
            slots: Array.from({ length: 100 }, (_, i) => F.point.put(game._track?.utrack?.[i])) },
        waterLevel: waterLevel(uz, isCurrent), specialState: { kind: 'none', data: {} }, extensions: descriptions(uz),
    } };
}

function waterLevel(uz, isCurrent) {
    if (!game.bbubbles) return null;
    const bubbles = chain(game.bbubbles, 'next');
    const id = b => `bubble:${bubbles.indexOf(b) + 1}`;
    const isWater = uz.dlevel === game.dungeon_topology.d_water_level.dlevel;
    return { kind: isWater ? 'water bubbles' : 'air clouds',
        bounds: { lowX: game.wl_xmin + 1, highX: game.wl_xmax - 1, lowY: game.wl_ymin + 1, highY: game.wl_ymax - 1 },
        bubbles: byId('bubble', bubbles.map(b => ({ id: id(b), origin: [b.x, b.y], velocity: { dx: b.dx, dy: b.dy },
            width: b.bm[0], height: b.bm[1], rows: Array.from(b.bm).slice(2, 2 + b.bm[1]), extensions: {} }))),
        order: bubbles.map(id), heroSteeringBubble: isCurrent && isWater && bubbles.includes(game.hero_bubble) ? id(game.hero_bubble) : null };
}

// Splits light_base between this level's part and the global one.
function lightSources(entities, here) {
    const all = [], local = [], globals = {};
    here.lightSources = {};
    for (const ls of chain(game.light_base, 'next')) {
        const thing = ls.id.a_obj ?? ls.id.a_monst, isHero = thing === game.youmonst;
        const target = isHero ? null : ls.id.a_obj ? oid(thing) : mid(thing);
        const id = isHero ? 'light:hero' : `light:${target}`;
        const isLocal = !isHero && entities.home.get(target) === here.part;
        entities.current = isLocal ? here : entities.global;
        const w = { id, target: entities.ref(target), radius: ls.range || 0, heroAttached: isHero, extensions: {} };
        (isLocal ? here.lightSources : globals)[id] = w;
        if (isLocal) local.push(id);
        all.push([id, isLocal ? here.part : 'global']);
    }
    return { all, local, globals };
}

function timersOf(entities, levelId) {
    entities.current = entities.global;
    return chain(game.timer_base, 'next').map(t => {
        const arg = t.arg?.a_long ?? t.arg;
        return { id: `timer:${t.tid}`, deadline: String(t.timeout), kind: t.kind === 3 ? 'object' : 'level',
            action: F.timerAction.put(t.func_index), extensions: {},
            target: t.kind === 3 ? entities.object(t.arg.a_obj)
                : { level: levelId, position: [(arg >>> 16) & 0xffff, arg & 0xffff] } };
    });
}

// Columns run in row-major order; one that holds only defaults is left out.
function mapPart(L, uz) {
    const columns = {}, rememberedGlyph = [], lastSeenTerrain = [];
    const walls = wall_set(uz);
    let i = 0;
    for (let y = 0; y < ROWNO; y++)
        for (let x = 0; x < COLNO; x++, i++) {
            const loc = L.at(x, y), cell = cell_to_wire(loc);
            for (const k in cell) {
                const value = cell[k];
                if (!columns[k]) {
                    if (value === null || value === false || value === 0 || value === 'stone') continue;
                    const neutral = k === 'terrain' ? 'stone' : value === true ? false
                        : k === 'seenDirections' || k === 'terrainTransitionResidue' ? 0 : null;
                    columns[k] = new Array(COLNO * ROWNO).fill(neutral);
                }
                columns[k][i] = value;
            }
            rememberedGlyph.push(glyph_to_wire(loc.remembered_glyph, walls));
            lastSeenTerrain.push(F.terrain.put(L.lastseentyp?.[x]?.[y] || 0));
        }
    const memory = {};
    if (rememberedGlyph.some(g => g.kind !== 'unexplored')) memory.rememberedGlyph = rememberedGlyph;
    if (lastSeenTerrain.some(t => t !== 'stone')) memory.lastSeenTerrain = lastSeenTerrain;
    return { width: COLNO, height: ROWNO, cellOrder: 'row-major-yx', columns, memory };
}

// ---- the global part ----

const hex = v => BigInt.asUintN(64, BigInt(v)).toString(16).padStart(16, '0');
const rngStream = c => ({
    algorithm: 'isaac64', algorithmVersion: 1, wordEncoding: 'u64-lower-hex-16',
    accumulator: hex(c.a), lastResult: hex(c.b), counter: hex(c.c), remaining: c.n,
    memory: Array.from(c.m, hex), results: Array.from(c.r, hex),
});

const LIVE_SLOTS = slot => game[slot];
// `slots(name)` finds the object in an equipment slot
function heroRecord(entities, u, inventory, spell_book, slots = LIVE_SLOTS) {
    const suspended = slots !== LIVE_SLOTS, w = F.toWire(F.HERO, u);
    for (const part in F.HERO_PARTS) w[part] = F.toWire(F.HERO_PARTS[part], u);
    w.travelTarget = game.context.travel && !suspended ? [u.tx || 0, u.ty || 0] : null;
    const how = u.utotype || 0;
    w.destinationLevel = how && u.utolev ? F.level.put(u.utolev) : null;
    w.destinationType = { mechanism: how & 1 ? 'stairs' : how & 4 ? 'portal' : how & 2 ? 'falling' : 'ordinary',
                          removePortal: !!(how & 0x10), deferred: !!(how & 0x20) };
    w.polymorph.appearance = suspended ? { kind: 'self', value: null }
        : appearance_to_wire(game.youmonst, mextra(game.youmonst, 'mcorpsenm'));
    w.attributes = Object.fromEntries(F.ATTRIBUTES.map((k, i) => [k, { current: u.acurr.a[i], maximum: u.amax.a[i],
        bonus: u.abon.a[i], exercise: u.aexe.a[i], temporary: u.atemp.a[i], temporaryTimeout: u.atime.a[i] }]));
    w.properties = Object.fromEntries(F.ENUMS.property.map(e => [e.key, F.toWire(F.PROPERTY, u.uprops[e.cIndex])]));
    w.trap = { kind: u.utrap ? F.trappedIn.put(u.utraptype || 0) : 'none', remainingTurns: u.utrap || 0 };
    w.swallowing = { active: !!u.uswallow, swallowedTurns: u.uswldtim || 0, stuckTo: entities.monster(u.ustuck) };
    w.riding = { steed: entities.monster(u.usteed), gallopTurns: u.ugallop || 0, totalRidingTurns: String(u.urideturns || 0) };
    const under = g => (g === 0 ? { kind: 'monster', species: F.species.put(0), gender: 'male', presentation: 'normal' }
        : glyph_to_wire(g === -1 ? null : g, wall_set(u.uz)));
    w.punishment = { ball: entities.object(slots('uball')), chain: entities.object(slots('uchain')), feltMask: u.bc_felt || 0,
        displayOrder: [[], ['ball', 'chain'], ['chain', 'ball']][u.bc_order || 0] ?? [],
        ballUnderlyingGlyph: under(u.bglyph), chainUnderlyingGlyph: under(u.cglyph) };
    w.equipment = Object.fromEntries(Object.entries(F.EQUIPMENT).map(([k, slot]) => [k, entities.object(slots(slot))]));
    w.equipment.showBashingReminder = !!game.unweapon && !suspended;
    w.inventory = inventory;
    w.skills = { slots: u.weapon_slots || 0, advances: u.skills_advanced || 0, twoWeaponing: !!u.twoweap,
        advancementHistory: (u.skill_record ?? []).slice(0, u.skills_advanced || 0).map(F.skill.put),
        skills: Object.fromEntries(F.ENUMS.skill.filter(e => u.weapon_skills[e.cIndex]).map(e => {
            const s = u.weapon_skills[e.cIndex];
            return [e.key, { current: s.skill || 0, maximum: s.max_skill || 0, advance: s.advance || 0 }];
        })) };
    w.spells = spells(spell_book);
    w.achievements = achievements(u.uachieved);
    w.extensions = {};
    return w;
}
const spells = (book = []) => {
    const end = book.findIndex(s => !s.sp_id);
    return book.slice(0, end < 0 ? book.length : end).map(s => ({ spell: F.objectType.put(s.sp_id), level: s.sp_lev, knowledge: s.sp_know }));
};
// Ranks reached by a female hero are recorded as negative numbers.
const achievements = list => (list ?? []).filter(a => a).map(a => ({
    achievement: F.achievement.put(Math.abs(a)),
    gender: Math.abs(a) >= 23 && Math.abs(a) <= 30 ? (a < 0 ? 'female' : 'male') : null,
}));

function dungeonState() {
    const g = game, topo = g.dungeon_topology;
    const all = g.dungeons.slice(0, g.n_dgns);
    const name = dnum => g.dungeons[dnum]?.dname;
    const themes = d => { const a = g.luathemes?.[g.dungeons.indexOf(d)]?.globals?.align; return a?.length ? a.map(k => ({ law: 'lawful', neutral: 'neutral', chaos: 'chaotic' }[k])) : null; };
    const endpoint = lev => (lev.dnum >= g.n_dgns ? { kind: 'unplaced' } : { kind: 'level', level: F.level.put(lev), position: null });
    const branches = chain(g.branches, 'next').map(b => ({ id: `branch:${b.id}`, endpointA: endpoint(b.end1), endpointB: endpoint(b.end2),
        type: F.BRANCH_TYPE.put(b.type), endOrientation: b.end1_up ? 'endpoint A upward' : 'endpoint B upward' }));
    const special = chain(g.sp_levchn, 'next').map(s => F.toWire(F.SPECIAL_LEVEL, s));
    const generated = [];
    for (let n = 1; n < (g.level_info?.length ?? 0); n++) {
        const flags = g.level_info[n]?.flags || 0;
        if (!(flags & 7)) continue;
        const lev = F.levelAt(n), seen = chain(g.mapseenchn, 'next').find(m => F.ledgerOf(m.lev) === n);
        generated.push({ level: `level:${n}`, address: levelAddress(lev), visited: !!(flags & 1),
            partExists: g.levelfiles?.has?.(n) || n === F.ledgerOf(g.u.uz) || !!(flags & 4), annotation: seen?.custom || null });
    }
    return {
        dungeons: Object.fromEntries(all.map(d => [d.dname, { ...F.toWire(F.DUNGEON, d), themedRoomsAlignmentOrder: themes(d) }])),
        branches: byId('branch', branches), branchOrder: branches.map(b => b.id),
        specialLevels: Object.fromEntries(special.map((s, i) => [`special:${i + 1}`, s])),
        specialLevelOrder: special.map((s, i) => `special:${i + 1}`),
        generatedLevels: Object.fromEntries(generated.map(l => [l.level, l])),
        mainDungeon: name(0), ...Object.fromEntries(Object.entries(F.DUNGEON_ROLES).map(([k, f]) => [k, name(topo[f])])),
        levelAnchors: Object.fromEntries(Object.entries(F.LEVEL_ANCHORS).map(([k, f]) => [k, topo[f]?.dlevel ? F.level.put(topo[f]) : null])),
        planeBubbleTraversal: g.bubbles_up ? 'forward' : 'reverse',
        invocationPosition: g.inv_pos?.x ? F.point.put(g.inv_pos) : null,
    };
}

const cemetery = head => chain(head, 'next').map(b => F.toWire(F.CEMETERY, b));

function knowledge() {
    const g = game, types = {};
    const cost = n => (n ? String(n) : null);
    for (const { cIndex: i, key } of F.all_types('object')) {
        const o = objects[i], sold = (o.oc_sell_minseen || 0) <= (o.oc_sell_maxseen || 0) && o.oc_sell_maxseen,
            bought = (o.oc_buy_minseen || 0) <= (o.oc_buy_maxseen || 0) && o.oc_buy_maxseen;
        types[key] = { nameKnown: !!o.oc_name_known, encountered: !!o.oc_encountered, userName: o.oc_uname || null,
            sellPriceMinimumSeen: sold ? cost(o.oc_sell_minseen) : null, sellPriceMaximumSeen: sold ? cost(o.oc_sell_maxseen) : null,
            buyPriceMinimumSeen: bought ? cost(o.oc_buy_minseen) : null, buyPriceMaximumSeen: bought ? cost(o.oc_buy_maxseen) : null };
    }
    const overview = chain(g.mapseenchn, 'next').map(m => ({
        level: F.level.put(m.lev), features: F.toWire(F.OVERVIEW_FEATURES, m.feat), flags: F.toWire(F.OVERVIEW_FLAGS, m.flags),
        customName: m.custom || null, finalRestingPlaces: cemetery(m.final_resting_place),
        rooms: (m.msrooms ?? []).flatMap((r, i) => (r.seen || r.untended ? [{ room: `room:${i}`, seen: !!r.seen, untended: !!r.untended }] : [])),
        knownBranch: m.br ? `branch:${m.br.id}` : null,
    }));
    return { objectDiscoveries: discoveries(g.disco), objectTypeKnowledge: types,
             levelOverview: Object.fromEntries(overview.map(o => [o.level, o])),
             eggKnowledge: eggs(g.mvitals), extensions: {} };
}
const discoveries = disco => (disco ?? []).filter(o => o).map(F.objectType.put);
const eggs = mv => Object.fromEntries(F.all_types('monster').filter(e => mv[e.cIndex]?.mvflags & 8).map(e => [e.key, true]));
const vitality = mv => Object.fromEntries(F.all_types('monster').map(e => [e.key, F.vitality.put(mv[e.cIndex])]));

function progress() {
    const g = game, killers = chain(g.killer?.next, 'next');
    return {
        quest: F.toWire(F.QUEST, g.quest_status),
        artifacts: Object.fromEntries(F.all_types('artifact').filter(e => g.artiexist[e.cIndex]).map(e => [e.key, F.toWire(F.ARTIFACT, g.artiexist[e.cIndex])])),
        artifactDiscoveryOrder: (g.artidisco ?? []).filter(a => a).map(F.artifact.put),
        monsterVitality: vitality(g.mvitals),
        remainingOracles: (g.oracle_loc ?? []).slice(0, g.oracle_cnt || 0).map(String),
        castleTune: g.tune || '', extensions: {},
        immediateKiller: g.killer?.name ? F.toWire(F.KILLER, g.killer) : null,
        delayedKillers: killers.map(k => ({ property: F.ENUMS.property.find(e => e.cIndex === k.id).key, ...F.toWire(F.KILLER, k) })),
    };
}

function overlays() {
    const definition = i => {
        const o = objects[i], from = o.oc_descr_idx ?? i;
        return { unidentifiedDescription: obj_descr[from].oc_descr ?? null, color: F.color.put(o.oc_color),
            material: F.material.put(o.oc_material), tough: !!o.oc_tough, descriptionSource: from === i ? null : F.objectRow.put(from) };
    };
    return {
        fruits: chain(game.ffruit, 'nextf').map(f => ({ id: `fruit:${f.fid}`, name: f.fname })),
        objectDefinitions: Object.fromEntries(F.all_types('object').map(({ cIndex: i, key }) => [key,
            { ...definition(i), generationProbability: objects[i].oc_prob || 0, directionBehavior: F.direction(objects[i]) }])),
        appearanceDefinitions: Object.fromEntries(F.ENUMS.objectAppearance.map(e => [e.key, definition(e.cIndex)])),
        extensions: {},
    };
}

const PICK_TOOLS = { 'skeleton key': 'SKELETON_KEY', 'lock pick': 'LOCK_PICK', 'credit card': 'CREDIT_CARD' };
function lockAttempt(entities) {
    const x = game.xlock;
    if (!x || (!x.usedtime && !x.box && !x.door)) return null;
    const box = entities.object(x.box), door = x.door ? doorSpot(x.door) : null;
    return { usedTurns: x.usedtime || 0, successChance: x.chance || 0, magicKey: !!x.magic_key, box, door,
        method: x.picktyp > 1 ? { kind: 'picking', tool: Object.keys(PICK_TOOLS).find(k => F.objectType.get(k) === x.picktyp) }
            : { kind: 'forcing', force: x.picktyp ? 'blade' : 'blunt' },
        target: x.box ? { kind: 'box', object: entities.object(x.box) } : door ? { kind: 'door', position: door } : null };
}
function doorSpot(loc) {
    if (loc.x !== undefined && loc.typ === undefined) return [loc.x, loc.y];
    for (let x = 0; x < COLNO; x++)
        for (let y = 0; y < ROWNO; y++)
            if (game.level.at(x, y) === loc) return [x, y];
    return null;
}

const REPEAT_KINDS = { key: q => ({ kind: 'key', character: typeof q.key === 'number' ? String.fromCharCode(q.key) : q.key }),
    ec: q => ({ kind: 'command', command: extcmdlist.find(c => c.ef_funct === q.fn)?.ef_txt ?? q.fn }),
    dir: q => ({ kind: 'direction', direction: { dx: q.dirx ?? q.dx, dy: q.diry ?? q.dy, dz: q.dirz ?? q.dz } }),
    userinput: () => ({ kind: 'user input' }), int: q => ({ kind: 'integer', value: q.intval }) };

function commandContext(entities) {
    const g = game, c = g.context;
    const object = (o, id) => entities.object(o && typeof o === 'object' ? o : null) ?? (id && entities.home.has(`object:${id}`) ? entities.ref(`object:${id}`) : null);
    const v = c.victual ?? {}, tin = c.tin ?? {}, book = c.spbook ?? {}, dig = c.digging ?? {}, eng = c.engraving ?? {};
    const poleTarget = c.polearm?.hitmon;
    return {
        ...F.toWire(F.CONTEXT, c), ...F.toWire(F.STATICS, g),
        digging: { effort: dig.effort || 0, level: dig.level?.dlevel ? F.level.put(dig.level) : null, position: F.point.put(dig.pos),
            lastDigMove: String(dig.lastdigtime || 0), down: !!dig.down, chewing: !!dig.chew, warned: !!dig.warned, quiet: !!dig.quiet },
        meal: { object: object(v.piece, v.o_id), usedTurns: v.usedtime || 0, requiredTurns: v.reqtime || 0, nutritionPerTurnCode: v.nmod || 0,
            couldChoke: !!v.canchoke, fullWarningGiven: !!v.fullwarn, eating: !!v.eating, resetAtTurnEnd: !!v.doreset },
        tin: { object: object(tin.tin, tin.o_id), usedTurns: tin.usedtime || 0, requiredTurns: tin.reqtime || 0 },
        spellbook: { object: object(book.book, book.o_id), remainingDelay: book.delay || 0 },
        engraving: { text: eng.text || '', nextCharacterIndex: eng.nextc || 0, stylus: object(eng.stylus), actionCount: eng.actionct || 0,
            type: F.engravingType.put(eng.type || 0), position: F.point.put(eng.pos) },
        polearm: { lastTarget: poleTarget && entities.home.has(mid(poleTarget)) ? entities.monster(poleTarget) : null },
        warningTarget: { objectTraits: F.migrationTraits.put(c.warntype?.obj || 0), polymorphedTraits: F.migrationTraits.put(c.warntype?.polyd || 0),
            species: F.speciesOrNull.put(c.warntype?.speciesidx ?? -1) },
        lockAttempt: lockAttempt(entities),
        repeatCommand: chain(g.cmdq_repeat, 'next').map(q => REPEAT_KINDS[q.typ](q)),
        rememberedTravelTarget: g.iflags.travelcc?.x > 0 ? F.point.put(g.iflags.travelcc) : null,
        monsterAlignmentCacheMove: String(g.align_shift_oldmoves || 0),
        monsterAlignmentCacheSpecialLevel: g.align_shift_lev ? F.level.put(g.align_shift_lev.dlevel ?? g.align_shift_lev) : null,
        savedMealHungerCategory: null, extensions: {},
    };
}

function historyState() {
    const g = game, win = g.tty_wins[g.WIN_MESSAGE], next = win.maxrow || 0;
    const ring = [...(win.data ?? []).keys()].sort((a, b) => (a < next) - (b < next) || a - b).filter(i => win.data[i]);
    const entry = (text, move) => ({ text, move: move ? String(move) : null });
    return {
        ...F.toWire(F.HISTORY_STATICS, g),
        messages: ring.map(i => entry(win.data[i], win.moves?.[i])),
        pendingMessage: g.toplines ? entry(g.toplines, g.toplines_move) : null,
        messageRecallOffset: win.data?.length ? (win.maxrow - win.maxcol + win.rows) % win.rows : 0,
        oldestAtNextWrite: !!win.data?.[win.maxrow], versionInformationInitialized: !!g.lua_ver,
        nextCleaverSweepDirection: g.cleave_clockwise ? 'clockwise' : 'counterclockwise', wishHistory: g.wish_history ?? [],
        gameLog: chain(g.gamelog, 'next').map(l => ({ move: String(l.turn), text: l.text, attributes: F.logAttributes.put(l.flags) })),
    };
}

// While the tutorial is played, the real hero and inventory are set aside.
function tutorialState(entities) {
    const g = game, events = g.luacore?.globals.tutorial_events;
    const state = { hungerWarningCompleted: !!events && events[0] === undefined, suspension: null };
    if (g.gmst_stored) {
        const pack = chain(g.gmst_invent), u = g.gmst_ubak;
        const inventory = pack.map(o => entities.addObject(o, { kind: 'free' }));
        const worn = slot => pack.find(o => o.owornmask & WORN_MASKS[slot]) ?? null;
        state.suspension = { moves: String(g.gmst_moves), hero: heroRecord(entities, u, inventory, g.gmst_spl_book, worn),
            objectDiscoveries: discoveries(g.gmst_disco), monsterVitality: vitality(g.gmst_mvitals), eggKnowledge: eggs(g.gmst_mvitals) };
    }
    return state;
}
// W_ARM ... W_CHAIN
export const WORN_MASKS = { uarm: 1, uarmc: 2, uarmh: 4, uarms: 8, uarmg: 0x10, uarmf: 0x20, uarmu: 0x40, uwep: 0x100,
    uquiver: 0x200, uswapwep: 0x400, uamul: 0x10000, uleft: 0x20000, uright: 0x40000, ublindf: 0x80000,
    uskin: 0x20000000, uball: 0x200000, uchain: 0x400000 };

export const CALLBACKS = [['commandBefore', 'cmd_before', 'tutorial_cmd_before', 'tutorial command filter'],
    ['levelEnter', 'level_enter', 'tutorial_enter', 'tutorial enter'],
    ['levelLeave', 'level_leave', 'tutorial_leave', 'tutorial leave'], ['endTurn', 'end_turn', 'tutorial_turn', 'tutorial turn']];
const callbacks = () => Object.fromEntries(CALLBACKS.map(([k, , , handler], i) => [k, game.nhcb_counts?.[i] ? [handler] : []]));

function globalPart(entities, config) {
    const g = game, u = g.u;
    const part = entities.current = entities.global;
    const inventory = chain(g.invent).map(o => entities.addObject(o, { kind: 'hero-inventory' }));
    const migratingObjects = chain(g.migrating_objs).map(o => {
        const code = o.owornmask || 0, species = !!(code & MIGR_TO_SPECIES);
        return entities.addObject(o, { kind: 'migrating', destination: o.ox || o.oy ? levelAddress({ dnum: o.ox, dlevel: o.oy }) : null,
            migrationOrigin: levelAddress({ dnum: o.omigr_from_dnum || 0, dlevel: o.omigr_from_dlevel || 0 }),
            arrival: F.arrival.put(code & 1023), doNotBreak: !!(code & MIGR_NOBREAK), doNotScatter: !!(code & MIGR_NOSCATTER),
            toSpecies: species, leftovers: !!(code & MIGR_LEFTOVERS), migrationTraits: species ? F.migrationTraits.put(o.corpsenm) : [] });
    });
    const following = chain(g.mydogs, 'nmon').map(m => entities.addMonster(m, 'following'));
    const migratingMonsters = chain(g.migrating_mons, 'nmon').map(m => entities.addMonster(m, m.mstate & 8 ? 'limbo' : 'migrating'));
    return { part, wire: {
        format: 'nethack-livesnap-global-1', schemaVersion: 1, ruleset: RULESET, partId: 'global',
        identity: { gameId: 'game:livesnap', nextEntity: String(g.context.ident), nextTimer: String(g.timer_id || 1),
            nextLightSource: String(g.context.ident), nextDungeonBranch: String(g.add_branch_id ?? 0), heroSequence: String(g.hero_seq || 0) },
        time: { moves: String(g.moves), turnSequence: String(g.moves), elapsedSimulationSeconds: '0', birthDatetime: birthDatetime(config), realTimeSeconds: '0' },
        rng: { core: rngStream(g.coreCtx), display: rngStream(g.dispCtx), lua: rngStream(luaStream(config.seed)) },
        player: { name: g.plname, role: F.role.put(g.flags.initrole), race: F.race.put(g.flags.initrace),
            gender: F.gender.put(g.flags.female ? 1 : 0), initialGender: F.gender.put(g.flags.initgend), alignment: F.align.put(u.ualignbase[1]),
            characterCode: g.pl_character ?? '', preferredPet: { c: 'kitten', d: 'little dog', h: 'pony' }[g.preferred_pet] ?? null,
            dogName: g.dogname || '', catName: g.catname || '', horseName: g.horsename || '', fruitName: g.pl_fruit || '', gameSeed: String(config.seed) },
        gameplayFlags: { ...F.toWire(F.GAMEPLAY_FLAGS, { flags: g.flags, iflags: g.iflags, a11y: g.a11y }), autopickupExceptions: autopickupExceptions(),
            messageRules: [], commandBindings: changed_bindings(), commandAutocompletions: [] },
        hero: heroRecord(entities, u, inventory, g.spl_book), tutorial: tutorialState(entities), dungeon: dungeonState(), knowledge: knowledge(), progress: progress(),
        entities: { monsters: part.monsters, objects: part.objects },
        ordering: { migratingMonsters, migratingObjects, followersInTransit: following },
        commandContext: commandContext(entities), history: historyState(), staticOverlays: overlays(),
        scriptState: { kind: 'upstream-5.0.0', data: { callbacks: callbacks(),
            tutorialTransitionAvailable: !!g.nhcore_call_available?.[NHCORE_ENTER_TUTORIAL], questTextLoaded: !!g.questlua } },
        extensions: modules(),
    } };
}
const autopickupExceptions = () => chain(game.apelist, 'next').map(a => ({ pattern: a.pattern, action: a.grab ? 'always pick up' : 'never pick up' }));

// The script's generator is seeded like the core one and never advanced.
function luaStream(seed) {
    let s = BigInt.asUintN(64, BigInt(seed));
    const bytes = new Uint8Array(8);
    for (let i = 0; i < 8; i++, s >>= 8n) bytes[i] = Number(s & 0xffn);
    return isaac64_init(bytes);
}

function birthDatetime({ datetime, tzOffset = 0 }) {
    const [, y, mo, d, h, mi, s] = datetime.match(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)$/).map(Number);
    return new Date(Date.UTC(y, mo - 1, d, h, mi + tzOffset, s)).toISOString().replace('.000Z', 'Z');
}

// What the screen shows and memory doesn't: FIELDS.md 14.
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
        format: 'nethack-livesnap-presentation-1', schemaVersion: 1, partId: 'presentation', terminal: { columns: 80, rows: 24 },
        messageWindow: { currentMessages: shown.join('') ? [shown.join('\n')] : [], requiresAcknowledgement: tty.toplin === 1 && shown.join('') !== '',
                         stagedMessages: g.toplines ? [g.toplines] : [] },
        mapWindow: F.toWire(F.MAP_WINDOW, g.iflags),
        displayOptions: { ...F.toWire(F.DISPLAY_OPTIONS, g.iflags), primarySymbolSet: g.symset?.[0]?.name ?? null },
        drawnGlyphs, statusTimeShown: stale ? String(g.status_moves) : null, extensions: {},
    };
}

// Reads the level file of ledger `n` into `game`, as it was when the hero
// left: nothing catches up, because no time has passed since.
async function load_level(n) {
    const g = game, u = g.u;
    const nhfp = open_levelfile(n, { v: '' });
    if (!nhfp) return null;
    u.uz = F.levelAt(n);
    u.ustuck = u.usteed = null;
    g.timer_base = g.light_base = null;
    g.bbubbles = g.ebubbles = g.exclusion_zones = null;
    g.wheads = g.wtails = g.wgrowtime = null;
    g.program_state.restoring = REST_LEVELS;
    g.moves = nhfp.recs.find(([tag]) => tag === 'lev-timestmp')[1];
    await getlev(nhfp, 0, n);
    // getlev() turns the light chain and simultaneous timers around and makes
    // the engravings new: go by what the file holds
    const saved = tag => {
        const recs = nhfp.recs.filter(([t]) => t === tag), copy = { ...nhfp, recs, rpos: 0, fixups: [] };
        return recs.map(() => Sfi(copy, tag));
    };
    const relink = (list, next) => list.reduceRight((after, o) => { o[next] = after; return o; }, null);
    g.light_base = relink(chain(g.light_base, 'next').reverse(), 'next');
    const order = saved('timer').map(t => t.tid);
    g.timer_base = relink(chain(g.timer_base, 'next').sort((a, b) => order.indexOf(a.tid) - order.indexOf(b.tid)), 'next');
    let ep = g.level.head_engr;
    for (const { engr_time } of chain(saved('engravings')[0], 'nxt_engr')) {
        ep.engr_time = engr_time;
        ep = ep.nxt_engr;
    }
    return g.moves;
}

// The enabled modules, what they stored and the types they add.
export function modules() {
    const { modules: enabled, state } = game.ext;
    if (!enabled.length) return {};
    const types = (kind, table) => F.added_types(kind).map(({ key, cIndex }) => ({ key,
        ...(table && { like: F.ENUMS[kind].find(e => e.cIndex === table[cIndex].mod_like).key }) }));
    return { [MODULES]: { modules: enabled.map(({ id, version, namespace }) => ({ id, version, namespace })),
        moduleState: structuredClone(state), objectTypes: types('object', objects), monsterTypes: types('monster', mons),
        artifactTypes: types('artifact') } };
}
// What a module says of the squares of level uz.
function descriptions(uz) {
    const list = game.ext.descriptions[level_key(uz)] ?? [];
    return list.length ? { [DESCRIPTIONS]: { descriptions: [...list].sort((a, b) => a.y - b.y || a.x - b.x)
        .map(({ x, y, ...what }) => ({ position: [x, y], ...what })) } } : {};
}
export const DESCRIPTIONS = 'ai.mazesofmenace.phase2.map-descriptions.v1';

export async function export_livesnap(config, historyEnabled) {
    config = { ...config, jsModules: config.jsModules?.filter(m => game.ext.enabled.includes(m.id)) };
    const here = F.ledgerOf(game.u.uz), entities = new Entities();
    const current = levelPart(entities, game.u.uz, game.moves, true);
    const levels = [[here, current.wire]], global = globalPart(entities, config);
    const lights = [current.lights], timers = [...current.timers], billObjects = [...current.billObjects];

    const saved = takeCheckpoint();
    try {
        for (let n = 1; n <= maxledgerno(); n++) {
            const at = n !== here && await load_level(n);
            if (!at) continue;
            const level = levelPart(entities, game.u.uz, at, false);
            levels.push([n, level.wire]);
            lights.push(level.lights);
            timers.push(...level.timers);
            billObjects.push(...level.billObjects);
        }
    } finally {
        restoreCheckpoint(saved);
    }

    const wire = global.wire;
    wire.entities.timers = byId('timer', timers);
    wire.entities.lightSources = Object.assign({}, ...lights.map(l => l.globals));
    wire.scheduler = { timerQueue: timers.map(t => t.id), extensions: {} };
    wire.ordering.lightSources = lights.flatMap(l => l.all).map(([id, home]) => ({ $ref: `${home === 'global' ? '' : home}#/entities/lightSources/${id}` }));
    wire.ordering.billObjects = billObjects;
    entities.link();

    levels.sort(([a], [b]) => (`level:${a}` < `level:${b}` ? -1 : 1));
    const part = (partId, kind) => ({ partId, format: `nethack-livesnap-${kind}-1` });
    const moves = String(game.moves);
    return {
        format: 'mazes-phase2-session-3', config: recordConfig(config), settings: { historyEnabled },
        game: check_bundle({
            format: 'nethack-livesnap-bundle-1', schemaVersion: 1,
            manifest: {
                format: 'nethack-livesnap-manifest-1', schemaVersion: 1, profile: 'continuous', ruleset: RULESET,
                gameId: wire.identity.gameId, generation: '1',
                checkpoint: { kind: 'top-level-command-boundary', moves, inputSequence: moves, turnSequence: moves },
                currentLevel: `level:${here}`, global: part('global', 'global'),
                levels: levels.map(([n, l]) => ({ levelId: l.levelId, part: part(l.partId, 'level'), roomOrder: l.roomOrder })),
                presentation: part('presentation', 'presentation'), requirements: requirements([wire, ...levels.map(([, l]) => l)]), extensions: {},
            },
            parts: { global: wire, ...Object.fromEntries(levels.map(([, l]) => [l.partId, l])), presentation: presentation() },
        }, true)[1],
    };
}

export const recordConfig = c => {
    const config = { seed: c.seed, datetime: c.datetime, tzOffset: c.tzOffset ?? 0, nethackrc: c.nethackrc };
    for (const k of ['unix_username', 'configfile_path'])
        if (c[k] !== undefined) config[k] = c[k];
    if (c.jsModules?.length) config.jsModules = c.jsModules;
    return config;
};
