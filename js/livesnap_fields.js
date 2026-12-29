// livesnap_fields.js -- how each piece of the game's state is written in a
// Livesnap record (phase2/state/FIELDS.md), for both directions.
//
// A codec translates one value: put() from the engine's form to the record's
// ("the wire"), get() back.  A table lists the fields of one record type as
// rows [wire field, engine path, codec].  toWire() and fromWire() walk a table
// in the two directions, so that a field is described once and the export and
// the import cannot disagree about it.  What a table can't say -- who owns an
// object, how a map is laid out, fields that depend on each other -- is in
// livesnap_export.js and livesnap_import.js.
//
// The object fields that depend on the object's type are in
// livesnap_objects.js, map squares in livesnap_map.js, drawn pictures in
// livesnap_glyphs.js.
//
// In this file: codecs, enums, identities and references, the table walkers,
// then the tables (hero, monsters, objects, levels, dungeon, knowledge, turn
// and command state, options and display).

import { format } from './livesnap_format.js';
import { game } from './gstate.js';
import { def_inv_order } from './invent.js';
import { objects } from './objects.js';
import { mons } from './monsters.js';
import { artilist } from './artifact.js';
import { extcmdlist } from './func_tab.js';
import { ROOMOFFSET, SHOPBASE, G_GENOD, G_EXTINCT, MIGR_NOBREAK, MIGR_NOSCATTER, MIGR_TO_SPECIES, MIGR_LEFTOVERS,
    MON_FLOOR, MON_OFFMAP, MON_DETACH, MON_MIGRATING, MON_LIMBO, MON_BUBBLEMOVE, MON_ENDGAME_FREE, MON_ENDGAME_MIGR,
    MON_OBLITERATE, MSGTYP_NORMAL, MSGTYP_NOSHOW, MSGTYP_STOP, MSGTYP_NOREP } from './const.js';

// The keys of two extensions to the format
export const DESCRIPTIONS = 'ai.mazesofmenace.phase2.map-descriptions.v1';
export const SADDLE_HISTORY = 'org.nethack.saddle-carrier-history';

// The ruleset registry names every object, monster, trap, ... by a key.
const { registry } = format;
export const ENUMS = registry.enums;

// ---- codecs ----

// put(engine value, refs) -> wire; get(wire, refs) -> engine value, also for
// the undefined of a field left out.  Only references use `refs`: it is the
// Entities of an export or the LiveEntities of an import.
const codec = (put, get) => ({ put, get });
const raw = codec(v => v ?? null, v => v ?? null);
export const int = codec(v => Number(v) || 0, v => v ?? 0);
export const long = codec(v => String(v || 0), v => Number(v ?? 0));  // int64
const str = codec(v => v || '', v => v ?? '');
export const text = codec(v => v || null, v => v ?? null);          // nullable
export const flag = codec(v => !!v, v => (v ? 1 : 0));    // C bit-field
const bool = codec(v => !!v, v => !!v);            // C boolean
export const not = codec(v => !v, v => !v);
export const xy = codec(([x, y]) => [x || 0, y || 0], v => v ?? [0, 0]);
export const point = codec(p => [p?.x || 0, p?.y || 0], v => ({ x: v?.[0] ?? 0, y: v?.[1] ?? 0 }));
export const pointOrNull = codec(p => (p?.x ? [p.x, p.y] : null), v => (v ? { x: v[0], y: v[1] } : null));
export const track = codec(t => Array.from({ length: 4 }, (_, i) => point.put(t?.[i])),
                           t => (t?.length ? t : [[0, 0], [0, 0], [0, 0], [0, 0]]).map(point.get));

// An enum given by a list of [engine value, key].  `none`, if given, is the
// engine value written as null.  A value without a name throws: a record must
// not hold a guess.
export function keyed(pairs, none) {
    const key = new Map(pairs), value = new Map(pairs.map(([v, k]) => [k, v]));
    return codec(
        v => {
            if (none !== undefined && (v === none || v === undefined)) return null;
            const k = key.get(v ?? 0);
            if (k === undefined) throw new Error(`Livesnap: no name for value ${v} (${pairs[0][1]}, ...)`);
            return k;
        },
        k => {
            if (k === undefined || k === null) return none ?? pairs[0][0];
            if (!value.has(k)) throw new Error(`Livesnap: unknown key "${k}"`);
            return value.get(k);
        });
}
// An enum whose engine values are 0, 1, 2...
export const labels = (...keys) => keyed(keys.map((k, i) => [i, k]));
// An enum of the ruleset registry
const fromRegistry = (name, by = 'cIndex', none = undefined) =>
    keyed(ENUMS[name].filter(e => e[by] !== undefined).map(e => [e[by], e.key]), none);

// The types a game's extension modules add stand after the ruleset's in the
// engine's tables.  A record names them "mod:<id>" and gives them the shape of
// the native type they are like.
const TABLES = { object: () => objects, monster: () => mons, artifact: artilist };
const module_type_name = type => `mod:${type.mod_id}`;
export const added_types = kind => TABLES[kind]().flatMap((t, i) => (t?.mod_id
    ? [{ ...ENUMS[kind].find(e => e.cIndex === t.mod_like), key: module_type_name(t), cIndex: i }] : []));
// The registry's entries for a kind, then those of the added types
export const all_types = kind => [...ENUMS[kind], ...added_types(kind)];
function typeName(kind, none) {
    const native = fromRegistry(kind, 'cIndex', none);
    return codec(
        v => {
            const type = TABLES[kind]()[v];
            return type?.mod_id ? module_type_name(type) : native.put(v);
        },
        k => added_types(kind).find(e => e.key === k)?.cIndex ?? native.get(k));
}

export const species = typeName('monster');
export const speciesOrNull = typeName('monster', -1);
export const objectType = typeName('object');
export const objectClass = fromRegistry('objectClass');
export const terrain = fromRegistry('terrain');
export const trapType = fromRegistry('trap');
const roomType = fromRegistry('roomType');
const material = fromRegistry('material');
export const color = fromRegistry('color');
export const artifact = typeName('artifact');
const artifactOrNull = typeName('artifact', 0);
export const align = fromRegistry('alignment', 'cValue');
export const mapSymbol = fromRegistry('mapSymbol');
const skill = fromRegistry('skill');
export const gender = fromRegistry('gender');
export const arrival = fromRegistry('migrationArrival');
export const timerAction = fromRegistry('timerAction');
const achievement = fromRegistry('achievement');
export const role = fromRegistry('role');
export const race = fromRegistry('race');
export const pantheon = fromRegistry('pantheon');
export const property = fromRegistry('property');
const appearance = fromRegistry('objectAppearance');
const appearanceIndex = new Set(ENUMS.objectAppearance.map(e => e.cIndex));
// Every row of objects[]: a named type, or an appearance no type owns.
export const objectRow = codec(i => (appearanceIndex.has(i) ? appearance : objectType).put(i),
    k => (k.includes(' appearance: ') ? appearance : objectType).get(k));
// The registry's entry for an object type; an added type has that of the native
// one it is like.
const nativeObjects = new Map(ENUMS.object.map(e => [e.cIndex, e]));
export const objectInfo = otyp => nativeObjects.get(objects[otyp].mod_like ?? otyp);

// A mask as a list of keys: [[bit, key], ...]
export const bits = pairs => codec(
    v => pairs.filter(([b]) => (v & b) !== 0).map(([, k]) => k),
    ks => pairs.reduce((v, [b, k]) => ((ks ?? []).includes(k) ? v | b : v), 0));
export const migrationTraits = bits(ENUMS.migrationTrait.map(e => [e.cValue, e.key]));
const logAttributes = bits(ENUMS.gameLogAttribute.map(e => [e.cValue, e.key]));

// A mask as a record of booleans: [[bit, key], ...]
const switches = pairs => codec(
    v => Object.fromEntries(pairs.map(([b, k]) => [k, (v & b) !== 0])),
    w => pairs.reduce((v, [b, k]) => (w[k] ? v | b : v), 0));

// AM_NONE, AM_CHAOTIC, AM_NEUTRAL, AM_LAWFUL
export const alignMask = keyed([[0, 'unaligned'], [1, 'chaotic'], [2, 'neutral'], [4, 'lawful']]);
// ... and the alignment values -128, -1, 0, 1
export const maskToAlign = m => ((m & 7) === 0 ? -128 : (m & 7) === 4 ? 1 : (m & 7) - 2);
export const alignToMask = a => (a < -1 ? 0 : a === 1 ? 4 : a + 2);
const MSA = keyed([[0, null], [3, 'chaotic'], [2, 'neutral'], [1, 'lawful']]);

// ---- identities and references ----

// The number in "kind:<n>"
export const idNumber = id => Number(id.slice(id.lastIndexOf(':') + 1));
const idOf = kind => codec(n => `${kind}:${n}`, idNumber);
// The same, but null for 0
export const history = kind => codec(n => (n ? `${kind}:${n}` : null), id => (id ? idNumber(id) : 0));

// References { $ref } to monsters and objects, for which the engine has
// pointers: see Entities (export) and LiveEntities (import).
const monsterRef = codec((m, refs) => refs.monster(m), (w, refs) => refs.ref(w));
const objectRef = codec((o, refs) => refs.object(o), (w, refs) => refs.ref(w));
// An occupation's object: a pointer, and an id for one left on another level.
// Null once the object is gone
const heldObject = codec(([o, id], refs) => refs.known((o?.o_id ?? id) && `object:${o?.o_id ?? id}`),
    (w, refs) => { const o = refs.ref(w); return [o, o?.o_id ?? 0]; });
// The monster last hit with a polearm, unless it has left the game
const poleTarget = codec(([m], refs) => refs.known(m && `monster:${m.m_id}`),
    (w, refs) => { const m = refs.ref(w); return [m, m?.m_id ?? 0]; });

const NO_LEVEL = { dnum: 0, dlevel: 0 };
// A level: d_level { dnum, dlevel } <-> "level:<ledger number>"
export const ledgerOf = lev => game.dungeons[lev.dnum].ledger_start + lev.dlevel;
export function levelAt(ledger) {
    const dnum = game.dungeons.findIndex((d, i) => i < game.n_dgns
        && ledger > d.ledger_start && ledger <= d.ledger_start + d.num_dunlevs);
    if (dnum < 0) throw new Error(`Livesnap: no dungeon has level ${ledger}`);
    return { dnum, dlevel: ledger - game.dungeons[dnum].ledger_start };
}
const hasLevel = l => !!l && l.dnum >= 0 && l.dlevel > 0;
export const level = codec(l => `level:${ledgerOf(l)}`, id => levelAt(idNumber(id)));
const levelOrNull = none => codec(l => (hasLevel(l) ? level.put(l) : null),
    id => (id ? level.get(id) : { ...none }));

// u.urooms and friends: characters biased by ROOMOFFSET
const roomList = codec(
    s => [...(s || '')].map(c => `room:${c.charCodeAt(0) - ROOMOFFSET}`),
    ids => (ids ?? []).map(id => String.fromCharCode(idNumber(id) + ROOMOFFSET)).join(''));
export const biasedRoom = codec(n => `room:${n - ROOMOFFSET}`, id => idNumber(id) + ROOMOFFSET);

// ---- the table walkers ----

export const list = item => codec((a, refs) => (a ?? []).map(v => item.put(v, refs)),
    (a, refs) => (a ?? []).map(v => item.get(v, refs)));
export const record = rows => codec((o, refs) => toWire(rows, o ?? {}, refs),
    (w, refs) => fromWire(rows, w ?? {}, {}, refs));

// The engine's linked lists, as arrays and back.  The port keeps a few of them
// as arrays already.
export function chain(head, next = 'nobj') {
    if (Array.isArray(head))
        return head;
    const all = [];
    for (let p = head; p; p = p[next])
        all.push(p);
    return all;
}
export function link(things, next = 'nobj') {
    things.forEach((o, i) => { o[next] = things[i + 1] ?? null; });
    return things[0] ?? null;
}
// A linked list of records
export const linked = (rows, next = 'next') => codec(head => chain(head, next).map(o => toWire(rows, o)),
    w => link((w ?? []).map(v => fromWire(rows, v, {})), next));

// An engine path is "a.b.c" within the engine's structure, or several of them
// ("ux,uy") for a codec that takes their values as an array.
const read = (o, path) => (path.includes(',') ? path.split(',').map(p => read(o, p))
    : path.split('.').reduce((v, k) => v?.[k], o));
function write(o, path, v) {
    if (path.includes(',')) {
        path.split(',').forEach((p, i) => write(o, p, v[i]));
        return;
    }
    const keys = path.split('.'), last = keys.pop();
    for (const k of keys)
        o = (o[k] ??= {});
    o[last] = v;
}
export function toWire(rows, o, refs) {
    return Object.fromEntries(rows.map(([field, path, c]) => [field, c.put(read(o, path), refs)]));
}
export function fromWire(rows, w, o, refs) {
    for (const [field, path, c] of rows)
        write(o, path, c.get(w[field], refs));
    return o;
}
// Rows that share a codec, their wire and engine names given as "wire=path wire=path ..."
export const rows = (c, spec) => spec.trim().split(/\s+/).map(s => {
    const [wire, path = wire] = s.split('=');
    return [wire, path, c];
});

const RECT = rows(int, 'lowX=lx highX=hx lowY=ly highY=hy');
export const rect = record(RECT);
const bounds = codec(([lx, hx, ly, hy]) => rect.put({ lx, hx, ly, hy }), w => [w.lowX, w.highX, w.lowY, w.highY]);
export const arrivalRegion = codec(
    d => ({ area: rect.put(d), exclusionArea: rect.put({ lx: d?.nlx, hx: d?.nhx, ly: d?.nly, hy: d?.nhy }) }),
    w => {
        const e = rect.get(w?.exclusionArea);
        return { ...rect.get(w?.area), nlx: e.lx, nly: e.ly, nhx: e.hx, nhy: e.hy };
    });

// ---- the hero ----

export const IDENTITY = [       // the next number each kind of thing will get
    ...rows(long, 'nextEntity=context.ident nextDungeonBranch=add_branch_id heroSequence=hero_seq'),
    ['nextTimer', 'timer_id', codec(n => String(n || 1), Number)],
];
export const PLAYER = [
    ['role', 'flags.initrole', role], ['race', 'flags.initrace', race], ['initialGender', 'flags.initgend', gender],
    ['gender', 'flags.female', codec(female => gender.put(female ? 1 : 0), gender.get)],
    ...rows(str, `name=plname characterCode=pl_character dogName=dogname catName=catname
        horseName=horsename fruitName=pl_fruit`),
];
// One of the game's random number generators (js/isaac64.js), 64-bit words as hex
const word = codec(v => BigInt.asUintN(64, BigInt(v)).toString(16).padStart(16, '0'), w => BigInt(`0x${w}`));
export const GENERATOR = [
    ...rows(word, 'accumulator=a lastResult=b counter=c'), ['remaining', 'n', int],
    ...rows(codec(words => Array.from(words, word.put), w => w.map(word.get)), 'memory=m results=r'),
];

export const ATTRIBUTES = ['strength', 'intelligence', 'wisdom', 'dexterity', 'constitution', 'charisma'];
export const hungerState = labels('satiated', 'not hungry', 'hungry', 'weak', 'fainting', 'fainted', 'starved');
const attributeSet = codec(
    s => Object.fromEntries(ATTRIBUTES.map((k, i) => [k, s?.a?.[i] || 0])),
    w => ({ a: ATTRIBUTES.map(k => w[k]) }));

// What is known of each attribute -> the engine's six numbers of that sort
export const ATTRIBUTE_SETS = { current: 'acurr', maximum: 'amax', bonus: 'abon', exercise: 'aexe',
    temporary: 'atemp', temporaryTimeout: 'atime' };

// How the hero is about to leave for another level (UTOTYPE_xxx)
const MECHANISM = keyed([[0, 'ordinary'], [1, 'stairs'], [2, 'falling'], [4, 'portal']]);
const DEPARTURE = switches([[0x10, 'removePortal'], [0x20, 'deferred']]);
const departure = codec(v => ({ mechanism: MECHANISM.put(v & 7), ...DEPARTURE.put(v) }),
    w => MECHANISM.get(w.mechanism) | DEPARTURE.get(w));

// u.weapon_skills[], by the skills' names
const SKILL = rows(int, 'current=skill maximum=max_skill advance');
const skills = codec(
    all => Object.fromEntries(ENUMS.skill.filter(e => all[e.cIndex]).map(e => [e.key, toWire(SKILL, all[e.cIndex])])),
    w => {
        const all = [];
        for (const { key, cIndex } of ENUMS.skill)
            if (w[key])
                all[cIndex] = fromWire(SKILL, w[key], {});
        return all;
    });
// A rank title (achievements 23 to 30) reached as a woman is kept negative.
const isRank = a => Math.abs(a) >= 23 && Math.abs(a) <= 30;
const achievements = codec(
    all => (all ?? []).filter(a => a).map(a => ({ achievement: achievement.put(Math.abs(a)),
        gender: !isRank(a) ? null : a < 0 ? 'female' : 'male' })),
    w => (w ?? []).map(a => achievement.get(a.achievement) * (a.gender === 'female' ? -1 : 1)));

export const HERO = [
    ...rows(xy, 'position=ux,uy previousPosition=ux0,uy0'),
    ...rows(level, 'level=uz previousLevel=uz0'),
    ['cameFromLevel', 'ucamefrom', levelOrNull(NO_LEVEL)],
    ...rows(flag, `moved=umoved inWater=uinwater canSenseUnsafeFood=uedibility
        buried=uburied undetected=uundetected`),
    ...rows(int, `corridorTurnBias=last_str_turn movementPoints=umovement mortality=umortality
        vaultTurns=uinvault confuseMonsterCharges=umconf creamBlindnessTurns=ucreamed`),
    ...rows(long, 'moneyAtStart=umoney0 sleepStartMove=usleep lastCleansedMove=ucleansed'),
    ...rows(speciesOrNull, 'graveAriseSpecies=ugrave_arise lycanthropeSpecies=ulycn'),
    ['sicknessKinds', 'usick_type', bits([[1, 'food poisoning'], [2, 'illness']])],
    ['handedness', 'uhandedness', labels('right-handed', 'left-handed')],
    ['destinationType', 'utotype', departure], ['achievements', 'uachieved', achievements],
];

// Parts of struct you that are records of their own on the wire
export const HERO_PARTS = {
    direction: rows(int, 'dx dy dz'),
    experience: [
        ...rows(int, 'currentLevel=ulevel highestRecoverableLevel=ulevelmax highestLevelEver=ulevelpeak'),
        ...rows(long, 'experiencePoints=uexp scoreExperience=urexp'),
        ...rows(list(int), 'levelHpGains=uhpinc levelEnergyGains=ueninc')],
    health: rows(int, 'current=uhp maximum=uhpmax peakMaximum=uhppeak'),
    energy: rows(int, 'current=uen maximum=uenmax peakMaximum=uenpeak'),
    polymorph: [
        ...rows(species, 'baseSpecies=umonster currentSpecies=umonnum'),
        ['chameleonBaseSpecies', 'mcham', speciesOrNull],
        ...rows(int, 'currentHp=mh maximumHp=mhmax remainingTurns=mtimedone'),
        ...rows(attributeSet, 'savedHumanCurrentAttributes=macurr savedHumanMaximumAttributes=mamax'),
        ['savedHumanGender', 'mfemale', gender]],
    visionRanges: rows(int, 'night=nv_range xray=xray_range unblindTelepathy=unblind_telepat_range'),
    hunger: [['nutrition', 'uhunger', int], ['category', 'uhs', hungerState]],
    alignment: [
        ...rows(align, 'type=ualign.type baseOriginal=ualignbase.1 baseCurrent=ualignbase.0'),
        ...rows(int, 'record=ualign.record abuse=ualign.abuse')],
    luck: rows(int, 'base=uluck carriedBonus=moreluck'),
    combatBonuses: rows(int, `toHit=uhitinc damage=udaminc armorClass=uac spellProtection=uspellprot
        spellProtectionRemaining=usptime spellProtectionInterval=uspmtime`),
    prayer: [
        ...rows(int, `godAnger=ugangr artifactGifts=ugifts blessing=ublessed blessingCooldown=ublesscnt
            demigodTurns=udg_cnt`),
        ['invulnerable', 'uinvulnerable', flag]],
    rooms: rows(roomList, `currentRooms=urooms previousRooms=urooms0 enteredRooms=uentered
        currentShops=ushops previousShops=ushops0 enteredShops=ushops_entered leftShops=ushops_left`),
    conduct: rows(int, `animalFood=uconduct.unvegetarian animalProduct=uconduct.unvegan
        food=uconduct.food gnostic=uconduct.gnostic weaponHits=uconduct.weaphit kills=uconduct.killer
        literate=uconduct.literate objectPolymorphs=uconduct.polypiles
        selfPolymorphs=uconduct.polyselfs wishes=uconduct.wishes artifactWishes=uconduct.wisharti
        historicElbereth=uconduct.hf_reserved1 sokobanCheats=uconduct.sokocheat
        petsObtained=uconduct.pets reserved1=uconduct.undos_used reserved2=uconduct.reserved2
        reserved3=uconduct.reserved3 reserved4=uconduct.reserved4`),
    roleplay: [
        ...rows(bool, `blind=uroleplay.blind nudist=uroleplay.nudist deaf=uroleplay.deaf
            pauper=uroleplay.pauper rerollEnabled=uroleplay.reroll`),
        ...rows(int, 'bonesFilesLoaded=uroleplay.numbones rerollsUsed=uroleplay.numrerolls')],
    events: [
        ...rows(flag, `minorOracle=uevent.minor_oracle majorOracle=uevent.major_oracle
            readTribute=uevent.read_tribute questCalled=uevent.qcalled questExpelled=uevent.qexpelled
            questCompleted=uevent.qcompleted openedCastleDrawbridge=uevent.uopened_dbridge
            invoked=uevent.invoked enteredGehennom=uevent.gehennom_entered demigod=uevent.udemigod
            vibratingSquare=uevent.uvibrated ascended=uevent.ascended amuletWish=uevent.amulet_wish`),
        ...rows(int, 'castleTuneKnowledge=uevent.uheard_tune handOfElbereth=uevent.uhand_of_elbereth')],
    possessions: rows(flag, `amulet=uhave.amulet bell=uhave.bell book=uhave.book
        candelabrum=uhave.menorah questArtifact=uhave.questart`),
    swallowing: [['active', 'uswallow', flag], ['swallowedTurns', 'uswldtim', int], ['stuckTo', 'ustuck', monsterRef]],
    riding: [['steed', 'usteed', monsterRef], ['gallopTurns', 'ugallop', int],
        ['totalRidingTurns', 'urideturns', long]],
    skills: [['slots', 'weapon_slots', int], ['advances', 'skills_advanced', int], ['twoWeaponing', 'twoweap', flag],
        ['advancementHistory', 'skill_record', list(skill)], ['skills', 'weapon_skills', skills]],
};
export const PROPERTY = rows(long, 'intrinsic extrinsic blocked');
export const EQUIPMENT = {  // wire slot -> engine pointer
    primaryWeapon: 'uwep', secondaryWeapon: 'uswapwep', quiver: 'uquiver', armor: 'uarm',
    cloak: 'uarmc', helmet: 'uarmh', shield: 'uarms', gloves: 'uarmg', boots: 'uarmf',
    shirt: 'uarmu', amulet: 'uamul', leftRing: 'uleft', rightRing: 'uright',
    facewear: 'ublindf', skin: 'uskin',
};

export const SPELL = [['spell', 'sp_id', objectType], ...rows(int, 'level=sp_lev knowledge=sp_know')];

// ---- monsters ----

// Where a monster is -> its mstate, apart from the bits TRANSIT names
export const PLACEMENTS = { floor: MON_FLOOR, following: MON_FLOOR, detached: MON_OFFMAP, deleted: MON_DETACH,
    migrating: MON_MIGRATING, limbo: MON_LIMBO | MON_MIGRATING };
export const TRANSIT = switches([[MON_BUBBLEMOVE, 'bubbleMoving'], [MON_ENDGAME_FREE, 'endgameFree'],
    [MON_ENDGAME_MIGR, 'endgameMigrating'], [MON_OBLITERATE, 'obliterate'], [0x100, 'stillArriving']]);
export const TRANSIT_BITS = 0x1f0;
// How a migrating monster left its level
export const ORIGIN = switches([[1, 'arrivingFromDeeperLevel'], [2, 'originWasWizardTower']]);
// What a hidden monster is taken for, by m_ap_type
export const DISGUISES = [['self', null], ['map feature', mapSymbol], ['object', objectType], ['monster', species]];

export const MONSTER = [
    ['originalShapechangerSpecies', 'cham', speciesOrNull],
    ['believedHeroPosition', 'mux,muy', xy],
    ['track', 'mtrack', track],
    ['goal', 'mgoal', point],
    ...rows(int, `hitPoints=mhp maximumHitPoints=mhpmax level=m_lev alignmentValue=malign movement
        specialCooldown=mspec_used eatingTurns=meating tameness=mtame fleeTurns=mfleetim
        blindTurns=mblinded frozenTurns=mfrozen`),
    ...rows(keyed([[1, 'slowed'], [0, 'normal'], [2, 'fast']]), 'speed=mspeed intrinsicSpeed=permspeed'),
    ...rows(long, `lastMove=mlstmv trapKnowledge=mtrapseen
        intrinsicResistances=mintrinsics extrinsicResistances=mextrinsics
        observedHeroResistances=seen_resistance`),
    ['strategy', 'mstrategy', codec(v => String((v || 0) >>> 0), v => Number(v ?? 0))],  // unsigned long
    ['weaponPreference', 'weapon_check', fromRegistry('weaponCheck')],
    ['speciesLeftovers', 'migflags', codec(v => (v & MIGR_LEFTOVERS) !== 0, v => (v ? MIGR_LEFTOVERS : 0))],
];
export const MONSTER_STATUS = [
    ...rows(flag, `female invisible=minvis invisibilityBlocked=invis_blkd intrinsicallyInvisible=perminvis
        cancelled=mcan buried=mburied undetected=mundetected revived=mrevived cloned=mcloned
        vengeful=mavenge fleeing=mflee sleeping=msleeping stunned=mstun confused=mconf
        peaceful=mpeaceful trapped=mtrapped leashed=mleashed shopkeeper=isshk minion=isminion
        vaultGuard=isgd priest=ispriest wizard=iswiz temporarilyLit=mtemplit everSeen=meverseen
        currentlySpotted=mspotted wandExperienced=mwandexp`),
    ...rows(bool, 'canSee=mcansee canMove=mcanmove generatedWithLevel=mgenmklev'),
];
const PET = [
    ...rows(int, `abuse apport lastDropDistance=dropdist revivals maximumHpPenalty=mhpmax_penalty`),
    ...rows(long, 'hungryAtMove=hungrytime lastDropMove=droptime lastWhistleMove=whistletime'),
    ['previousGoal', 'ogoal', point], ['heroTriedToKill', 'killed_by_u', flag],
];
const PRIEST = [
    ['shrineAlignment', 'shralign', align], ['shrineRoom', 'shroom', biasedRoom],
    ['shrinePosition', 'shrpos', point], ['shrineLevel', 'shrlevel', level],
    ['cheapskateCount', 'cheapskate_count', int],
    ...rows(long, `lastIntoneMove=intone_time lastEnterMove=enter_time lastHostileMove=hostile_time
        lastPeacefulMove=peaceful_time`),
];
const GUARD = [
    ...rows(int, `restoreCursor=fcbeg constructedLength=fcend warningCount=warncnt
        dropGoldDemandCount=dropgoldcnt`), ['witnessFlags', 'witness', long],
    ['vaultRoom', 'vroom', idOf('room')], ['released', 'gddone', flag],
    ['goal', 'gdx,gdy', xy], ['previousPosition', 'ogx,ogy', xy],
    ['homeLevel', 'gdlevel', level],
];
const BILL = [['objectId', 'bo_id', idOf('object')],
    ['usedUp', 'useup', flag], ...rows(long, 'unitPrice=price usedQuantity=bquan')];
const SHOPKEEPER = [
    ...rows(long, 'robbed credit debit loan'),
    ['shopType', 'shoptype', roomType], ['shopRoom', 'shoproom', biasedRoom],
    ...rows(bool, 'following surcharge dismissKops=dismiss_kops sequenceWasPeaceful=seq_peaceful'),
    ...rows(point, 'homePosition=shk doorPosition=shd'),
    ['shopLevel', 'shoplevel', level],
    ...rows(int, 'breakSequence=break_seq visitCount=visitct'),
    ...rows(str, 'customerName=customer shopkeeperName=shknam'),
    ['bill', 'bill', list(record(BILL))],
];
const MINION = [['alignment', 'min_align', align], ['renegade', 'renegade', bool]];
const BONES = [
    ['role', 'role', role], ['race', 'race', race],
    ['oldAlignment', 'oldalign', record([['type', 'type', align], ...rows(int, 'record abuse')])],
    ...rows(int, 'experienceLevelAtDeath=deathlevel luck'),
    ['species', 'mnum', species], ...rows(flag, 'female demigod crowned'),
];

// What a shopkeeper, pet, ... has besides: wire field -> [engine field, table]
export const MONSTER_EXTRAS = { vaultGuard: ['egd', GUARD], shopkeeper: ['eshk', SHOPKEEPER], priest: ['epri', PRIEST],
    minion: ['emin', MINION], pet: ['edog', PET], bones: ['ebones', BONES] };

// ---- objects ----

export const OBJECT = [
    ['type', 'otyp', objectType],
    ['quantity', 'quan', long], ['weight', 'owt', int], ['inventoryLetter', 'invlet', str],
    ['artifact', 'oartifact', artifactOrNull], ...rows(long, 'age wornMask=owornmask'),
    ['nutritionRemaining', 'oeaten', int],
    ...rows(flag, `blessed cursed knownExact=known knownDescription=dknown knownBuc=bknown
        knownErosionProof=rknown knownContents=cknown knownLock=lknown knownTrap=tknown unpaid
        noCharge=no_charge lit=lamplit greased globby pickedUpPreviously=pickup_prev ghostly`),
    ['lossReason', 'how_lost', labels('none', 'other', 'dropped', 'stolen', 'destroyed')],
];

// The bits of a migrating object's owornmask above its way of arrival
export const MIGRATION = switches([[MIGR_NOBREAK, 'doNotBreak'], [MIGR_NOSCATTER, 'doNotScatter'],
    [MIGR_TO_SPECIES, 'toSpecies'], [MIGR_LEFTOVERS, 'leftovers']]);

// ---- levels ----

export const TRAP = [
    ['type', 'ttyp', trapType], ['position', 'tx,ty', xy],
    ['destinationLevel', 'dst', levelOrNull({ dnum: -1, dlevel: -1 })],
    ['seen', 'tseen', bool], ...rows(flag, 'triggeredOnce=once madeByHero=madeby_u'),
];
export const trappedIn = labels('none', 'bear trap', 'pit', 'web', 'lava', 'embedded in floor', 'buried ball');
const engravingType = labels('none', 'dust', 'engraving', 'burn', 'mark', 'blood', 'headstone');
export const ENGRAVING = [
    ['position', 'engr_x,engr_y', xy],
    ['type', 'engr_type', engravingType],
    ['completionMove', 'engr_time', long],
    ...rows(str, `actualText=engr_txt.actual_text rememberedText=engr_txt.remembered_text
        pristineText=engr_txt.pristine_text`),
    ...rows(flag, 'guardsObjects=guardobjects wipeproof=nowipeout read=eread revealed=erevealed'),
];
export const STAIRWAY = [
    ['position', 'sx,sy', xy], ...rows(bool, 'up ladder=isladder traversedByHero=u_traversed'),
    ['destinationLevel', 'tolev', level],
];
export const ROOM = [
    ['bounds', 'lx,hx,ly,hy', bounds],
    ...rows(roomType, 'type=rtype originalType=orig_rtype'),
    ['lit', 'rlit', flag], ['needsJoining', 'needjoining', flag], ['irregular', 'irregular', bool],
    ...rows(int, 'firstDoorIndex=fdoor doorCount=doorct roomNumberIndex=made_as'),
];
export const LEVEL_FLAGS = [
    ...rows(int, 'fountainCount=nfountains sinkCount=nsinks temperature'),
    ['stasisUntilMove', 'stasis_until', long],
    ...rows(bool, `hasShop=has_shop hasVault=has_vault hasZoo=has_zoo hasCourt=has_court
        hasMorgue=has_morgue hasBeehive=has_beehive hasBarracks=has_barracks hasTemple=has_temple
        hasSwamp=has_swamp noTeleport=noteleport hardFloor=hardfloor noMagicMapping=nommap
        heroMemory=hero_memory shortSightedMonsters=shortsighted graveyard sokobanRules=sokoban_rules
        maze=is_maze_lev cavernous=is_cavernous_lev arboreal hasTown=has_town wizardBones=wizard_bones
        corridorMaze=corrmaze randomMonsterGeneration=rndmongen deathDrops=deathdrops
        noAutoSearch=noautosearch fumaroles stormy`),
];
export const REGION = [
    ...rows(text, 'enterMessage=enter_msg leaveMessage=leave_msg'), ['visible', 'visible', bool],
    ['damage', 'arg.a_int', int],
];
const EXCLUSION = labels('down stair', 'up stair', 'portal', 'branch', 'teleport',
    'up teleport', 'down teleport', 'monster generation');
export const exclusions = linked([['type', 'zonetype', EXCLUSION], ['rectangle', 'lx,hx,ly,hy', bounds]]);
// Bones: who died where
export const cemetery = linked([['who', 'who', str], ['deathReason', 'how', str],
    ['deathDatetime', 'when', str], ['position', 'frpx,frpy', xy], ['known', 'bonesknown', bool]]);

// ---- the dungeon ----

const LEVEL_KIND = rows(bool, `town hellish mazeLike=maze_like rogueLike=rogue_like unconnected`);
export const DUNGEON = [
    ...rows(str, 'displayName=dname prototype=proto bonesKey=boneid fillLevel=fill_lvl themedRooms=themerms'),
    ...rows(int, `entryLevelNumber=entry_lev reachedLevelNumber=dunlev_ureached
        levelCount=num_dunlevs ledgerStart=ledger_start depthStart=depth_start`),
    ['alignment', 'flags.align', alignMask],
    ...LEVEL_KIND.slice(1).map(([w, p, c]) => [w, `flags.${p}`, c]),
];
// The order in which a themed-rooms script has shuffled the alignments
export const themeAlignments = list(keyed([['law', 'lawful'], ['neutral', 'neutral'], ['chaos', 'chaotic']]));
export const SPECIAL_LEVEL = [
    ['key', 'proto', str], ['level', 'dlevel', level], ['bonesKey', 'boneid', str],
    ['variantCount', 'rndlevs', int],
    ['flags', 'flags', record(LEVEL_KIND)], ['alignment', 'flags.align', alignMask],
];
export const LEVEL_ANCHORS = Object.fromEntries(`oracle medusa castle=stronghold valley sanctum
    waterPlane=water firePlane=fire airPlane=air earthPlane=earth astralPlane=astral questHome=qstart
    questLocate=qlocate questGoal=nemesis minesEnd=mineend sokobanEnd=sokoend asmodeus baalzebub
    bigRoom=bigroom fakeWizardPortal=portal juiblex knox orcus rogueLevel=rogue wizardTower1=wiz1
    wizardTower2=wiz2 wizardTower3=wiz3`.split(/\s+/).map(s => {
    const [wire, name = wire] = s.split('=');
    return [wire, `d_${name}_level`];
}));
export const DUNGEON_ROLES = { minesDungeon: 'd_mines_dnum', questDungeon: 'd_quest_dnum',
    sokobanDungeon: 'd_sokoban_dnum', tutorialDungeon: 'd_tutorial_dnum', towerDungeon: 'd_tower_dnum' };
// A branch end that has no level has a dungeon number past the last dungeon's.
const endpoint = codec(
    lev => (lev.dnum >= game.n_dgns ? { kind: 'unplaced' } : { kind: 'level', level: level.put(lev), position: null }),
    w => (w.kind === 'unplaced' ? { dnum: game.n_dgns, dlevel: 0 } : level.get(w.level)));
const upward = labels('endpoint B upward', 'endpoint A upward');
export const BRANCH = [
    ['id', 'id', idOf('branch')], ['type', 'type', labels('stairs', 'no endpoint A', 'no endpoint B', 'portal')],
    ...rows(endpoint, 'endpointA=end1 endpointB=end2'),
    ['endOrientation', 'end1_up', codec(up => upward.put(up ? 1 : 0), upward.get)],
];

// ---- what the hero knows and has done ----

const UNTENDED = SHOPBASE - 1;    // a shop without its keeper
const OVERVIEW_FEATURES = [
    ...rows(int, `fountains=nfount sinks=nsink altars=naltar thrones=nthrone graves=ngrave trees=ntree
        water lava ice shops=nshop temples=ntemple`),
    ['altarAlignment', 'msalign', MSA],
    ['shopType', 'shoptype', codec(n => (!n ? null : n === UNTENDED ? 'untended' : roomType.put(n)),
        k => (!k ? 0 : k === 'untended' ? UNTENDED : roomType.get(k)))],
];
const OVERVIEW_FLAGS = rows(flag, `notReachable=notreachable forgotten=forgot
    knownBones=knownbones oracle sokobanSolved=sokosolved bigRoom=bigroom castle castleTuneKnown=castletune
    valley sanctum=msanctum ludios rogueLevel=roguelevel questSummons=quest_summons questing
    vibratingSquare=vibrating_square`);
export const OVERVIEW = [
    ['level', 'lev', level], ['features', 'feat', record(OVERVIEW_FEATURES)],
    ['flags', 'flags', record(OVERVIEW_FLAGS)],
    ['customName', 'custom', text], ['finalRestingPlaces', 'final_resting_place', cemetery],
];
export const OBJECT_KNOWLEDGE = [...rows(flag, 'nameKnown=oc_name_known encountered=oc_encountered'),
    ['userName', 'oc_uname', text]];
// What this game has made of an object type or an appearance
export const OBJECT_DEFINITION = [['color', 'oc_color', color], ['material', 'oc_material', material],
    ['tough', 'oc_tough', flag]];
export const ARTIFACT = rows(flag, `exists found gift wish named viaDip=viadip levelDefined=lvldef bones
    randomlyGenerated=rndm`);
export const QUEST = [
    ...rows(flag, `firstHomeReached=first_start metLeader=met_leader leaderAngry=pissed_off
        questAssigned=got_quest leaderKilled=killed_leader firstLocateReached=first_locate
        metIntermediary=met_intermed finalQuestAssigned=got_final metNemesis=met_nemesis
        nemesisKilled=killed_nemesis fightingNemesis=in_battle cheatingDetected=cheater
        touchedArtifact=touched_artifact offeredArtifact=offered_artifact receivedThanks=got_thanks
        leaderDead=leader_is_dead`),
    ...rows(int, 'readinessRejections=not_ready goalVisits=made_goal'),
    ...rows(gender, 'leaderGender=ldrgend nemesisGender=nemgend deityGender=godgend'),
    ['leader', 'leader_m_id', history('monster')],
];
export const vitality = codec(
    m => ({ born: m.born || 0, died: m.died || 0,
            genocided: !!(m.mvflags & G_GENOD), extinct: !!(m.mvflags & G_EXTINCT),
            seenClose: !!m.seen_close, photographed: !!m.photographed }),
    w => ({ born: w.born, died: w.died, mvflags: (w.genocided ? G_GENOD : 0) | (w.extinct ? G_EXTINCT : 0),
            ...(w.seenClose && { seen_close: 1 }), ...(w.photographed && { photographed: 1 }) }));

export const KILLER = [['format', 'format', labels('killed by an', 'killed by', 'no prefix')], ['name', 'name', str]];
export const delayedKillers = linked([['property', 'id', property], ...KILLER]);
export const fruits = linked([['id', 'fid', idOf('fruit')], ['name', 'fname', raw]], 'nextf');

// ---- turn and command state ----

const objectId = history('object'), runModes = fromRegistry('commandRunMode', 'cValue');
export const CONTEXT = [   // struct context_info, and statics kept in `game`
    ...rows(int, `wizardCount=no_of_wizards mysteriousForceCounter=mysteryforce
        randomizedEscapeIntroducer=rndencode warningLevel=warnlevel makeObjectTrapWarningCount=mkot_trap_warn_count`),
    ...rows(long, `nextAttributeCheckMove=next_attrib_check nextClairvoyanceMove=seer_turn
        lastSnickersneeMove=snickersnee_turn lastStethoscopeMove=stethoscope_seq
        tipsShown=tips`),
    ['runMode', 'run', codec(v => runModes.put(v || 0), k => runModes.get(k ?? 'none'))],
    ['startingPet', 'startingpet_mid', history('monster')],
    ['startingPetSpecies', 'startingpet_typ', speciesOrNull],
    ['currentFruit', 'current_fruit', history('fruit')],
    ...rows(flag, `travel firstTravelStep=travel1 forceFight=forcefight suppressPickup=nopick
        madeAmulet=made_amulet monstersMoving=mon_moving movementInProgress=mv
        objectBypassesPresent=bypasses doorOpenedThisMonsterTurn=door_opened resumeWish=resume_wish`),
    ['heroMovesThisCycle', 'move', codec(() => true, () => 1)],
    ['jingle', 'jingle', str],
    ['takeoff', 'takeoff', record([...rows(long, 'remainingMask=mask currentMask=what'),
        ['remainingDelay', 'delay', int], ['cancelledPuttingOn', 'cancelled_don', bool],
        ['verb', 'disrobing', str]])],
    ['splitObjects', 'objsplit', record(rows(objectId, 'parent=parent_oid child=child_oid'))],
    ['tribute', 'tribute', record(rows(bool, 'enabled bookStocked=bookstock deathNoticed=deathnoticed'))],
    ['novel', 'novel', record([['object', 'id', objectId], ['passageCount', 'count', int],
        ['passageIndices', 'pasg', list(int)]])],
    ['achievementTracking', 'achieveo', record([
        ...rows(objectId, `minesPrize=mines_prize_oid sokobanPrize=soko_prize_oid castlePrize=castle_prize_old`),
        ...rows(fromRegistry('object', 'cIndex', 0), `minesPrizeType=mines_prize_otyp
            sokobanPrizeType=soko_prize_otyp castlePrizeType=castle_prize_otyp`),
        ['minetownReached', 'minetn_reached', flag]])],
    // what the hero was busy with, and may take up again
    ['digging', 'digging', record([['level', 'level', levelOrNull(NO_LEVEL)], ['position', 'pos', point],
        ['effort', 'effort', int], ['lastDigMove', 'lastdigtime', long],
        ...rows(bool, 'down chewing=chew warned quiet')])],
    ['meal', 'victual', record([['object', 'piece,o_id', heldObject],
        ...rows(int, 'usedTurns=usedtime requiredTurns=reqtime nutritionPerTurnCode=nmod'),
        ...rows(flag, 'couldChoke=canchoke fullWarningGiven=fullwarn eating resetAtTurnEnd=doreset')])],
    ['tin', 'tin', record([['object', 'tin,o_id', heldObject],
        ...rows(int, 'usedTurns=usedtime requiredTurns=reqtime')])],
    ['spellbook', 'spbook', record([['object', 'book,o_id', heldObject], ['remainingDelay', 'delay', int]])],
    ['engraving', 'engraving', record([['text', 'text', str], ['stylus', 'stylus', objectRef],
        ['type', 'type', engravingType], ['position', 'pos', point],
        ...rows(int, 'nextCharacterIndex=nextc actionCount=actionct')])],
    ['polearm', 'polearm', record([['lastTarget', 'hitmon,m_id', poleTarget]])],
    ['warningTarget', 'warntype', record([...rows(migrationTraits, 'objectTraits=obj polymorphedTraits=polyd'),
        ['species', 'speciesidx', speciesOrNull]])],
    ['lifeLists', 'lifelist', record(rows(long, 'seenUpClose=total_seen_upclose photographed=total_photographed'))],
];
// The queue of keys and commands that ^A repeats: [engine typ, wire kind, table]
const QUEUED = [
    ['key', 'key', [['character', 'key', codec(k => (typeof k === 'number' ? String.fromCharCode(k) : k), k => k)]]],
    ['ec', 'command', [['command', 'fn', codec(fn => extcmdlist.find(c => c.ef_funct === fn)?.ef_txt ?? fn,
        name => extcmdlist.find(c => c.ef_txt === name)?.ef_funct)]]],
    ['dir', 'direction', [['direction', 'dirx,diry,dirz',
        codec(([dx, dy, dz]) => ({ dx, dy, dz }), w => [w.dx, w.dy, w.dz])]]],
    ['userinput', 'user input', []],
    ['int', 'integer', [['value', 'intval', raw]]],
];
const queued = codec(
    q => {
        const [, kind, table] = QUEUED.find(([typ]) => typ === q.typ);
        return { kind, ...toWire(table, q) };
    },
    w => {
        const [typ, , table] = QUEUED.find(([, kind]) => kind === w.kind);
        return fromWire(table, w, { typ });
    });
export const STATICS = [
    ['repeatCommand', 'cmdq_repeat', list(queued)],
    ['lastPushedBoulder', 'bldrpush_oid', objectId],
    ...rows(long, `lastMonsterCombatNoiseMove=noisetime lastWarningWailMove=wailmsg
        lastBoulderPushMessageMove=bldrpushtime
        lastShopkeeperFollowMessageMove=followmsg lastShopkeeperPickComplaintMove=pickmsgmove`),
    ['lastMonsterCombatNoiseWasFar', 'far_noise', bool],
    ['lastHitPosition', 'bhitpos', point],
    ['lastMonsterCorpseDestroyed', 'disintegested', bool],
    ['deferredDecorPending', 'defer_decor', bool],
    ['lastReportedBurden', 'oldcap', fromRegistry('burden')],
    ...rows(int, `inventoryLetterCursor=lastinvnr unsafeWaitWarningCount=did_nothing_flag
        unsafeSearchWarningCount=already_found_flag`),
];
export const gameLog = linked([['move', 'turn', long], ['text', 'text', raw], ['attributes', 'flags', logAttributes]]);
export const HISTORY_STATICS = [
    ['lastHidingMonster', 'last_hider', history('monster')],
    ...rows(bool, `whatDoesIntroShown=whatdoes_once simpleOptionsHelpEnabled=simple_options_help`),
    ...rows(int, `warningArtifactVisibleMonsterCount=warn_obj_cnt
        autoSelectHintWithoutConfirmationCount=A_first_hint autoSelectHintWithConfirmationCount=A_second_hint`),
    ...rows(long, `returningWeaponMessageCooldownMove=returning_msgmove
        elementalSiegeMessageCooldownMove=elemental_clog_msgmv lastCannibalismCheckMove=ate_brains`),
    ['lastMentionedDecor', 'iflags.prev_decor', codec(v => terrain.put(v || 0), k => terrain.get(k ?? 'stone'))],
    ['pendingDelayedShapeChange', 'mvl_change', labels('none', 'polymorph', 'lycanthropy')],
    ['repeatSuppressionMessage', 'prevmsg', str],
    ['lastMessageKind', 'iflags.last_msg', labels('none', 'one item here', 'tower of flame',
        'caught in explosion', 'enveloped in gas', 'object glows', 'object name only', 'okay do not die',
        'back on ground', 'growl', 'hide under')],
];

// ---- options and display ----

// An option that the engine keeps as one of `letters`
const optLetter = (letters, ...keys) => keyed(keys.map((k, i) => [letters[i], k]));
// flags.pickup_types holds object classes as character codes
const classCodes = codec(
    s => [...(s ?? '')].map(c => objectClass.put(c.charCodeAt(0))),
    ks => String.fromCharCode(...(ks ?? []).map(objectClass.get)));
const classOrder = codec(v => (v ?? def_inv_order).map(objectClass.put), ks => ks?.map(objectClass.get));
const DISCLOSURES = ['inventory', 'attributes', 'vanquished', 'genocided', 'conduct', 'overview'];
const disclosure = optLetter('-+yn#?', 'never', 'always', 'prompt yes', 'prompt no',
    'always choose order', 'prompt choose order');
const dottedVersion = codec(
    v => (v ? `${(v >>> 24) & 255}.${(v >>> 16) & 255}.${(v >>> 8) & 255}` : ''),
    s => (s ? s.split('.').reduce((v, n) => (v << 8) | Number(n), 0) << 8 >>> 0 : 0));
const KEY_LAYOUTS = keyed([['false,0', 'vi'], ['false,1', 'vi with y-z swap'], ['true,0', 'numeric keypad'],
    ['true,1', 'numeric keypad with pc compatibility'], ['true,2', 'phone keypad'],
    ['true,3', 'phone keypad with pc compatibility']]);
export const GAMEPLAY_FLAGS = [
    ...rows(bool, `acoustics=flags.acoustics autoDig=flags.autodig autoQuiver=flags.autoquiver
        autoOpen=flags.autoopen beginner=flags.beginner mailEnabled=flags.biff bonesEnabled=flags.bones
        confirmTameAttack=flags.confirm debugMode=flags.debug exploreMode=flags.explore
        helpEnabled=flags.help tipsEnabled=flags.tips tutorialEnabled=flags.tutorial
        ignoreInterrupts=flags.ignintr insuranceCheckpoint=flags.ins_chkpt
        constantInventoryLetters=flags.invlet_constant mentionDecor=flags.mention_decor
        mentionWalls=flags.mention_walls timedDelay=flags.nap pickup=flags.pickup
        pickupStolen=flags.pickup_stolen pickupThrown=flags.pickup_thrown pushOldWeapon=flags.pushweapon
        quickFarsight=flags.quick_farsight restOnSpace=flags.rest_on_space safePet=flags.safe_dog
        safeWait=flags.safe_wait armorStatus=flags.armorstatus darkRoom=flags.dark_room
        goldUsesUnknownClass=flags.goldX implicitUncursed=flags.implicit_uncursed
        litCorridor=flags.lit_corridor showOwnScores=flags.end_own showExperience=flags.showexp
        showScore=flags.showscore showVersion=flags.showvers silentBell=flags.silent
        sortInventory=flags.sortpack sparkleEffects=flags.sparkle standoutMore=flags.standout
        terrainStatus=flags.terrainstatus showTime=flags.time tombstone=flags.tombstone
        verboseCombat=flags.verbose weaponStatus=flags.weaponstatus showHeroAsRace=flags.showrace
        travelCommandEnabled=flags.travelcmd fruitCreated=flags.made_fruit
        commandAssistance=iflags.cmdassist fireAssist=iflags.fireassist autoDescribe=iflags.autodescribe
        statusUpdates=iflags.status_updates accessibleMessages=a11y.accessiblemsg
        combineMetaEscape=iflags.altmeta eightBitInput=iflags.wc_eight_bit_input
        extendedCommandMenu=iflags.extmenu inventorySelectionMenus=iflags.force_invmenu
        locationCommandMenu=iflags.herecmd_menu queryMenus=iflags.query_menu
        popupDialogs=iflags.wc_popup_dialog showDamageMessages=iflags.showdamage
        showPriceQuotes=iflags.pricequotes announceMonsterSpots=a11y.mon_notices
        announceMonsterMovement=a11y.mon_movement announceMapChanges=a11y.glyph_updates`),
    ['pickupDropped', 'flags.nopick_dropped', not],
    ...rows(long, `paranoidConfirmations=flags.paranoia_bits versionComponents=flags.versinfo
        autoUnlockActions=flags.autounlock`),
    ...rows(int, `pileLimit=flags.pile_limit scoreListTop=flags.end_top scoreListAround=flags.end_around
        messageHistoryLimit=iflags.msg_history`),
    ['pickupBurden', 'flags.pickup_burden', fromRegistry('burden')],
    ['vanquishedSort', 'flags.vanq_sortmode', labels(...ENUMS.vanquishedSort.map(e => e.key))],
    ['selectedPantheon', 'flags.pantheon', pantheon],
    ['suppressAlertsBefore', 'flags.suppress_alert', dottedVersion],
    ['discoverySort', 'flags.discosort', optLetter('osca', ...ENUMS.discoverySort.map(e => e.key))],
    ['lootSort', 'flags.sortloot', optLetter('nlf', 'none', 'loot', 'full')],
    ['inventoryClassOrder', 'flags.inv_order', classOrder],
    ['pickupClasses', 'flags.pickup_types', classCodes],
    ['menuStyle', 'flags.menu_style', fromRegistry('menuStyle')],
    ['lootLetterStyle', 'flags.lootabc', keyed(ENUMS.lootLetterStyle.map((e, i) => [!!i, e.key]))],
    ['runDisplayMode', 'flags.runmode', fromRegistry('runDisplayMode')],
    ['disclosurePolicy', 'flags.end_disclose', codec(
        d => Object.fromEntries(DISCLOSURES.map((k, i) => [k, disclosure.put(d?.[i] ?? 'n')])),
        w => DISCLOSURES.map(k => disclosure.get(w[k])))],
    ['directionKeyLayout', 'iflags.num_pad,iflags.num_pad_mode', codec(
        ([on, mode]) => KEY_LAYOUTS.put(`${!!on},${mode || 0}`),
        k => { const [on, mode] = KEY_LAYOUTS.get(k ?? 'vi').split(','); return [on === 'true', Number(mode)]; })],
    ['menuInvertBehavior', 'iflags.menuinvertmode', labels('toggle every row',
        'skip protected rows when selecting', 'never toggle protected rows')],
    ['previousMessageDisplay', 'iflags.prevmsg_window', optLetter('scfr', 'single message', 'combination',
        'full history', 'reversed history')],
];
// What a MSGTYPE rule does with the messages that match its pattern.
export const messageAction = keyed([[MSGTYP_NORMAL, 'show'], [MSGTYP_NOSHOW, 'hide'],
    [MSGTYP_STOP, 'stop for acknowledgement'], [MSGTYP_NOREP, 'suppress repeats']]);
// The parts of the presentation that the options menu can change.
export const MAP_WINDOW = rows(bool, 'highlightPets=wc_hilite_pet highlightObjectPiles=hilite_pile');
export const DISPLAY_OPTIONS = rows(bool, 'useColor=wc_color useInverse=wc_inverse hitPointBar=wc2_hitpointbar');

// objects[].oc_dir: how a wand or spell aims, or the ways a weapon hits (P_PIERCE...)
export const AIMS = ['not applicable', 'non-directional', 'immediate', 'ray'];
const BLOWS = ['none', 'piercing', 'slashing', 'piercing and slashing', 'whacking',
    'piercing and whacking', 'slashing and whacking', 'piercing, slashing, and whacking'];
export const direction = o => {
    const key = ENUMS.objectClass.find(e => e.cIndex === o.oc_class)?.key, d = o.oc_dir || 0;
    return key === 'wand' || key === 'spellbook' ? AIMS[d]
        : key === 'weapon' || d ? BLOWS[d] : 'none';
};
