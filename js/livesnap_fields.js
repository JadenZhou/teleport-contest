// livesnap_fields.js -- how each piece of the game's state is written in a
// Livesnap record (phase2/state/FIELDS.md), for both directions.
//
// A record type is a table of rows [wire field, engine path, codec].
// toWire() reads the engine's field and `put`s it on the wire; fromWire()
// `get`s the wire value (undefined when a default was left out) and writes
// the engine's field.  livesnap_export.js and livesnap_import.js walk these
// tables and handle what a table can't say: chains, ownership, maps.

import { format } from './livesnap_format.js';
import { game } from './gstate.js';
import { def_inv_order } from './invent.js';
import { objects } from './objects.js';
import { mons } from './monsters.js';
import { artilist } from './artifact.js';

// The ruleset registry names every object, monster, trap, ... by a key.
const { registry } = format;
export const ENUMS = registry.enums;

// ---- codecs: { put(engine value) -> wire, get(wire) -> engine value } ----

const codec = (put, get) => ({ put, get });
export const raw = codec(v => v ?? null, v => v ?? null);
export const int = codec(v => Number(v) || 0, v => v ?? 0);
export const long = codec(v => String(v || 0), v => Number(v ?? 0));  // int64
export const str = codec(v => v || '', v => v ?? '');
export const text = codec(v => v || null, v => v ?? null);          // nullable
export const flag = codec(v => !!v, v => (v ? 1 : 0));    // C bit-field
export const bool = codec(v => !!v, v => !!v);            // C boolean
export const not = codec(v => !v, v => !v);
export const xy = codec(([x, y]) => [x || 0, y || 0], v => v ?? [0, 0]);
export const point = codec(p => [p?.x || 0, p?.y || 0], v => ({ x: v?.[0] ?? 0, y: v?.[1] ?? 0 }));
export const pointOrNull = codec(p => (p?.x ? [p.x, p.y] : null), v => (v ? { x: v[0], y: v[1] } : null));
export const track = codec(t => Array.from({ length: 4 }, (_, i) => point.put(t?.[i])),
                           t => (t?.length ? t : [[0, 0], [0, 0], [0, 0], [0, 0]]).map(point.get));

// An enum given by a list of [engine value, key]; `none` is the engine value
// written as null.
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
export const labels = (...keys) => keyed(keys.map((k, i) => [i, k]));
const fromRegistry = (name, by = 'cIndex', none = undefined) =>
    keyed(ENUMS[name].filter(e => e[by] !== undefined).map(e => [e[by], e.key]), none);

// The types a game's extension modules add stand after the ruleset's in the
// engine's tables.  A record names them "mod:<id>" and gives them the shape of
// the native type they are like.
const TABLES = { object: () => objects, monster: () => mons, artifact: artilist };
const mod_key = type => `mod:${type.mod_id}`;
export const added_types = kind => TABLES[kind]().flatMap((t, i) => (t?.mod_id
    ? [{ ...ENUMS[kind].find(e => e.cIndex === t.mod_like), key: mod_key(t), cIndex: i }] : []));
export const all_types = kind => [...ENUMS[kind], ...added_types(kind)];
function typeName(kind, none) {
    const native = fromRegistry(kind, 'cIndex', none), added = v => TABLES[kind]()[v]?.mod_id;
    return codec(v => (added(v) ? mod_key(TABLES[kind]()[v]) : native.put(v)),
        k => added_types(kind).find(e => e.key === k)?.cIndex ?? native.get(k));
}

export const species = typeName('monster');
export const speciesOrNull = typeName('monster', -1);
export const objectType = typeName('object');
export const objectClass = fromRegistry('objectClass');
export const terrain = fromRegistry('terrain');
export const trapType = fromRegistry('trap');
export const roomType = fromRegistry('roomType');
export const material = fromRegistry('material');
export const color = fromRegistry('color');
export const artifact = typeName('artifact');
export const artifactOrNull = typeName('artifact', 0);
export const align = fromRegistry('alignment', 'cValue');
export const mapSymbol = fromRegistry('mapSymbol');
export const skill = fromRegistry('skill');
export const gender = fromRegistry('gender');
export const arrival = fromRegistry('migrationArrival');
export const timerAction = fromRegistry('timerAction');
export const achievement = fromRegistry('achievement');
export const role = fromRegistry('role');
export const race = fromRegistry('race');
export const pantheon = fromRegistry('pantheon');
const appearance = fromRegistry('objectAppearance');
const appearanceIndex = new Set(ENUMS.objectAppearance.map(e => e.cIndex));
// Every row of objects[]: a named type, or an appearance no type owns.
export const objectRow = codec(i => (appearanceIndex.has(i) ? appearance : objectType).put(i),
    k => (k.includes(' appearance: ') ? appearance : objectType).get(k));
const nativeObjects = new Map(ENUMS.object.map(e => [e.cIndex, e]));
export const objectInfo = otyp => nativeObjects.get(objects[otyp].mod_like ?? otyp);

// A mask as a list of keys: [[bit, key], ...]
export const bits = pairs => codec(
    v => pairs.filter(([b]) => (v & b) !== 0).map(([, k]) => k),
    ks => pairs.reduce((v, [b, k]) => ((ks ?? []).includes(k) ? v | b : v), 0));
export const migrationTraits = bits(ENUMS.migrationTrait.map(e => [e.cValue, e.key]));
export const logAttributes = bits(ENUMS.gameLogAttribute.map(e => [e.cValue, e.key]));

// AM_NONE, AM_CHAOTIC, AM_NEUTRAL, AM_LAWFUL
export const alignMask = keyed([[0, 'unaligned'], [1, 'chaotic'], [2, 'neutral'], [4, 'lawful']]);
// ... and the alignment values -128, -1, 0, 1
export const maskToAlign = m => ((m & 7) === 0 ? -128 : (m & 7) === 4 ? 1 : (m & 7) - 2);
export const alignToMask = a => (a < -1 ? 0 : a === 1 ? 4 : a + 2);
export const MSA = keyed([[0, null], [3, 'chaotic'], [2, 'neutral'], [1, 'lawful']]);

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
export const levelOrNull = none => codec(l => (hasLevel(l) ? level.put(l) : null),
    id => (id ? level.get(id) : { ...none }));

// The number in "kind:<n>"
export const idNumber = id => Number(id.slice(id.lastIndexOf(':') + 1));
// A historical identity: an id number, or null for 0
export const history = kind => codec(n => (n ? `${kind}:${n}` : null), id => (id ? idNumber(id) : 0));
// u.urooms and friends: characters biased by ROOMOFFSET
const ROOMOFFSET = 3;
export const roomList = codec(
    s => [...(s || '')].map(c => `room:${c.charCodeAt(0) - ROOMOFFSET}`),
    ids => (ids ?? []).map(id => String.fromCharCode(idNumber(id) + ROOMOFFSET)).join(''));
export const biasedRoom = codec(n => `room:${n - ROOMOFFSET}`, id => idNumber(id) + ROOMOFFSET);
export const room = codec(n => `room:${n}`, idNumber);

export const list = item => codec(a => (a ?? []).map(item.put), a => (a ?? []).map(item.get));
export const record = rows => codec(o => toWire(rows, o ?? {}), w => fromWire(rows, w ?? {}, {}));

// ---- tables ----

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
export function toWire(rows, o, out = {}) {
    for (const [wire, path, c] of rows)
        out[wire] = c.put(read(o, path));
    return out;
}
export function fromWire(rows, w, o) {
    for (const [wire, path, c] of rows)
        write(o, path, c.get(w[wire]));
    return o;
}
// Rows whose wire and engine names are given as "wire=path wire=path ..."
export const rows = (c, spec) => spec.trim().split(/\s+/).map(s => {
    const [wire, path = wire] = s.split('=');
    return [wire, path, c];
});

const RECT = rows(int, 'lowX=lx highX=hx lowY=ly highY=hy');
export const rect = record(RECT);
export const arrivalRegion = codec(
    d => ({ area: rect.put(d), exclusionArea: rect.put({ lx: d?.nlx, hx: d?.nhx, ly: d?.nly, hy: d?.nhy }) }),
    w => {
        const e = rect.get(w?.exclusionArea);
        return { ...rect.get(w?.area), nlx: e.lx, nly: e.ly, nhx: e.hx, nhy: e.hy };
    });

export const ATTRIBUTES = ['strength', 'intelligence', 'wisdom', 'dexterity', 'constitution', 'charisma'];
export const attributeSet = codec(
    s => Object.fromEntries(ATTRIBUTES.map((k, i) => [k, s?.a?.[i] || 0])),
    w => ({ a: ATTRIBUTES.map(k => w[k]) }));

const KILLER_FORMATS = labels('killed by an', 'killed by', 'no prefix');
export const KILLER = [['format', 'format', KILLER_FORMATS], ['name', 'name', str]];

export const HERO = [
    ...rows(xy, 'position=ux,uy previousPosition=ux0,uy0'),
    ...rows(level, 'level=uz previousLevel=uz0'),
    ['cameFromLevel', 'ucamefrom', levelOrNull({ dnum: 0, dlevel: 0 })],
    ...rows(flag, `moved=umoved inWater=uinwater canSenseUnsafeFood=uedibility
        buried=uburied undetected=uundetected`),
    ...rows(int, `corridorTurnBias=last_str_turn movementPoints=umovement mortality=umortality
        vaultTurns=uinvault confuseMonsterCharges=umconf creamBlindnessTurns=ucreamed`),
    ...rows(long, 'moneyAtStart=umoney0 sleepStartMove=usleep lastCleansedMove=ucleansed'),
    ...rows(speciesOrNull, 'graveAriseSpecies=ugrave_arise lycanthropeSpecies=ulycn'),
    ['sicknessKinds', 'usick_type', bits([[1, 'food poisoning'], [2, 'illness']])],
    ['handedness', 'uhandedness', labels('right-handed', 'left-handed')],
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
    hunger: [['nutrition', 'uhunger', int], ['category', 'uhs',
        labels('satiated', 'not hungry', 'hungry', 'weak', 'fainting', 'fainted', 'starved')]],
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
        petsObtained=uconduct.pets reserved1=uconduct.reserved1 reserved2=uconduct.reserved2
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
};
export const PROPERTY = rows(long, 'intrinsic extrinsic blocked');
export const EQUIPMENT = {  // wire slot -> engine pointer
    primaryWeapon: 'uwep', secondaryWeapon: 'uswapwep', quiver: 'uquiver', armor: 'uarm',
    cloak: 'uarmc', helmet: 'uarmh', shield: 'uarms', gloves: 'uarmg', boots: 'uarmf',
    shirt: 'uarmu', amulet: 'uamul', leftRing: 'uleft', rightRing: 'uright',
    facewear: 'ublindf', skin: 'uskin',
};

export const MONSTER = [
    ['originalShapechangerSpecies', 'cham', speciesOrNull],
    ['believedHeroPosition', 'mux,muy', xy],
    ['track', 'mtrack', track],
    ['goal', 'mgoal', point],
    ...rows(int, `hitPoints=mhp maximumHitPoints=mhpmax level=m_lev alignmentValue=malign movement
        specialCooldown=mspec_used eatingTurns=meating tameness=mtame fleeTurns=mfleetim
        blindTurns=mblinded frozenTurns=mfrozen`),
    ...rows(keyed([[1, 'slowed'], [0, 'normal'], [2, 'fast']]), 'speed=mspeed intrinsicSpeed=permspeed'),
    ...rows(long, `lastMove=mlstmv strategy=mstrategy trapKnowledge=mtrapseen
        intrinsicResistances=mintrinsics extrinsicResistances=mextrinsics
        observedHeroResistances=seen_resistance`),
    ['weaponPreference', 'weapon_check', fromRegistry('weaponCheck')],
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
export const PET = [
    ...rows(int, `abuse apport lastDropDistance=dropdist revivals maximumHpPenalty=mhpmax_penalty`),
    ...rows(long, 'hungryAtMove=hungrytime lastDropMove=droptime lastWhistleMove=whistletime'),
    ['previousGoal', 'ogoal', point], ['heroTriedToKill', 'killed_by_u', flag],
];
export const PRIEST = [
    ['shrineAlignment', 'shralign', align], ['shrineRoom', 'shroom', biasedRoom],
    ['shrinePosition', 'shrpos', point], ['shrineLevel', 'shrlevel', level],
    ['cheapskateCount', 'cheapskate_count', int],
    ...rows(long, `lastIntoneMove=intone_time lastEnterMove=enter_time lastHostileMove=hostile_time
        lastPeacefulMove=peaceful_time`),
];
const NO_LEVEL = { dnum: 0, dlevel: 0 };
export const GUARD = [
    ...rows(int, `restoreCursor=fcbeg constructedLength=fcend warningCount=warncnt
        dropGoldDemandCount=dropgoldcnt`), ['witnessFlags', 'witness', long],
    ['vaultRoom', 'vroom', room], ['released', 'gddone', flag],
    ['goal', 'gdx,gdy', xy], ['previousPosition', 'ogx,ogy', xy],
    ['homeLevel', 'gdlevel', level],
];
const BILL = [['objectId', 'bo_id', codec(n => `object:${n}`, idNumber)],
    ['usedUp', 'useup', flag], ...rows(long, 'unitPrice=price usedQuantity=bquan')];
export const SHOPKEEPER = [
    ...rows(long, 'robbed credit debit loan'),
    ['shopType', 'shoptype', roomType], ['shopRoom', 'shoproom', biasedRoom],
    ...rows(bool, 'following surcharge dismissKops=dismiss_kops sequenceWasPeaceful=seq_peaceful'),
    ...rows(point, 'homePosition=shk doorPosition=shd'),
    ['shopLevel', 'shoplevel', level],
    ...rows(int, 'breakSequence=break_seq visitCount=visitct'),
    ...rows(str, 'customerName=customer shopkeeperName=shknam'),
    ['bill', 'bill', list(record(BILL))],
];
export const MINION = [['alignment', 'min_align', align], ['renegade', 'renegade', bool]];
export const BONES = [
    ['role', 'role', role], ['race', 'race', race],
    ['oldAlignment', 'oldalign', record([['type', 'type', align], ...rows(int, 'record abuse')])],
    ...rows(int, 'experienceLevelAtDeath=deathlevel luck'),
    ['species', 'mnum', species], ...rows(flag, 'female demigod crowned'),
];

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

export const TRAP = [
    ['type', 'ttyp', trapType], ['position', 'tx,ty', xy],
    ['destinationLevel', 'dst', levelOrNull({ dnum: -1, dlevel: -1 })],
    ['seen', 'tseen', bool], ...rows(flag, 'triggeredOnce=once madeByHero=madeby_u'),
];
export const trappedIn = labels('none', 'bear trap', 'pit', 'web', 'lava', 'embedded in floor', 'buried ball');
export const engravingType = labels('none', 'dust', 'engraving', 'burn', 'mark', 'blood', 'headstone');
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
    ['bounds', 'lx,hx,ly,hy', codec(([lx, hx, ly, hy]) => rect.put({ lx, hx, ly, hy }),
        w => [w.lowX, w.highX, w.lowY, w.highY])],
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
export const EXCLUSION = labels('down stair', 'up stair', 'portal', 'branch', 'teleport',
    'up teleport', 'down teleport', 'monster generation');
export const CEMETERY = [['who', 'who', str], ['deathReason', 'how', str],
    ['deathDatetime', 'when', str], ['position', 'frpx,frpy', xy], ['known', 'bonesknown', bool]];

const LEVEL_KIND = rows(bool, `town hellish mazeLike=maze_like rogueLike=rogue_like unconnected`);
export const DUNGEON = [
    ...rows(str, 'displayName=dname prototype=proto bonesKey=boneid fillLevel=fill_lvl themedRooms=themerms'),
    ...rows(int, `entryLevelNumber=entry_lev reachedLevelNumber=dunlev_ureached
        levelCount=num_dunlevs ledgerStart=ledger_start depthStart=depth_start`),
    ['alignment', 'flags.align', alignMask],
    ...LEVEL_KIND.slice(1).map(([w, p, c]) => [w, `flags.${p}`, c]),
];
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
export const BRANCH_TYPE = labels('stairs', 'no endpoint A', 'no endpoint B', 'portal');

export const OVERVIEW_FEATURES = [
    ...rows(int, `fountains=nfount sinks=nsink altars=naltar thrones=nthrone graves=ngrave trees=ntree
        water lava ice shops=nshop temples=ntemple`),
    ['altarAlignment', 'msalign', MSA],
    ['shopType', 'shoptype', codec(n => (!n ? null : n === 13 ? 'untended' : roomType.put(n)),
        k => (!k ? 0 : k === 'untended' ? 13 : roomType.get(k)))], // SHOPBASE - 1
];
export const OVERVIEW_FLAGS = rows(flag, `notReachable=notreachable forgotten=forgot
    knownBones=knownbones oracle sokobanSolved=sokosolved bigRoom=bigroom castle castleTuneKnown=castletune
    valley sanctum=msanctum ludios rogueLevel=roguelevel questSummons=quest_summons questing
    vibratingSquare=vibrating_square`);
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
    m => ({ born: m.born || 0, died: m.died || 0, genocided: !!(m.mvflags & 2), extinct: !!(m.mvflags & 1),
            seenClose: !!m.seen_close, photographed: !!m.photographed }),
    w => ({ born: w.born, died: w.died, mvflags: (w.genocided ? 2 : 0) | (w.extinct ? 1 : 0),
            ...(w.seenClose && { seen_close: 1 }), ...(w.photographed && { photographed: 1 }) }));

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
    ['lifeLists', 'lifelist', record(rows(long, 'seenUpClose=total_seen_upclose photographed=total_photographed'))],
];
export const STATICS = [
    ['lastPushedBoulder', 'bldrpush_oid', objectId],
    ...rows(long, `lastMonsterCombatNoiseMove=noisetime lastWarningWailMove=wailmsg lastBoulderPushMessageMove=bldrpushtime
        lastShopkeeperFollowMessageMove=followmsg lastShopkeeperPickComplaintMove=pickmsgmove`),
    ['lastMonsterCombatNoiseWasFar', 'far_noise', bool],
    ['lastHitPosition', 'bhitpos', point],
    ['lastMonsterCorpseDestroyed', 'disintegested', bool],
    ['deferredDecorPending', 'defer_decor', bool],
    ['lastReportedBurden', 'oldcap', fromRegistry('burden')],
    ...rows(int, `inventoryLetterCursor=lastinvnr unsafeWaitWarningCount=did_nothing_flag
        unsafeSearchWarningCount=already_found_flag`),
];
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

const optLetter = (letters, ...keys) => keyed(keys.map((k, i) => [letters[i], k]));
// flags.pickup_types and inv_order hold object classes as character codes
const classList = none => codec(
    s => (s ? [...s].map(c => c.charCodeAt(0)) : none).map(objectClass.put),
    ks => String.fromCharCode(...(ks ?? []).map(objectClass.get)));
export const DISCLOSURES = ['inventory', 'attributes', 'vanquished', 'genocided', 'conduct', 'overview'];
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
    ['inventoryClassOrder', 'flags.inv_order', classList(def_inv_order)],
    ['pickupClasses', 'flags.pickup_types', classList([])],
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
