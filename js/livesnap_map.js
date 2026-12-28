// livesnap_map.js -- one map square's terrain state (FIELDS.md 8.2, 9.8).
//
// C keeps every terrain's own state in one five-bit word, rm.flags; the port
// spreads that word over a few fields.  Livesnap names the bits that mean
// something for the current terrain and keeps the rest as a residue.
//
// So a square is written in two steps: rm_flags() puts the word together from
// the port's fields, flags_to_wire() names its bits.  Reading goes the other
// way, with flags_from_wire() and set_rm_flags().

import * as F from './livesnap_fields.js';
import { STONE, DBWALL, TREE, SDOOR, SCORR, IRONBARS, DOOR, DRAWBRIDGE_UP, DRAWBRIDGE_DOWN, SINK, FOUNTAIN,
         THRONE, GRAVE, LADDER, STAIRS, ALTAR, ICE } from './const.js';

const DOOR_STATES = [[0, 'doorway'], [1, 'broken'], [2, 'open'], [4, 'closed'], [8, 'locked']];
const doorState = F.keyed(DOOR_STATES);
const bridgeWay = F.labels('north', 'south', 'east', 'west');
const bridgeUnder = F.keyed([[0, 'moat'], [4, 'lava'], [8, 'ice'], [16, 'floor']]);
const ladderWay = F.keyed([[0, null], [1, 'up'], [2, 'down']]);
const iceOrigin = F.keyed([[0, null], [8, 'pool'], [16, 'moat']]);
const SOLID = [[8, 'wallNonDiggable'], [16, 'wallNonPassable']];

// terrain -> { bits: [[bit, wire flag], ...], fields: [[mask, wire field, codec], ...] }
const kinds = new Map();
const define = (types, bits, fields = []) => types.forEach(t => kinds.set(t, { bits, fields }));
define([STONE, IRONBARS], SOLID);
define(Array.from({ length: DBWALL }, (_, i) => i + 1), SOLID, [[7, 'wallMode', F.int]]);
define([TREE], [[1, 'treeLooted'], [2, 'treeSwarmReleased'], ...SOLID]);
define([SDOOR], [[16, 'doorTrapped']], [[7, 'wallMode', F.int], [8, 'doorState', F.keyed([[0, null], [8, 'locked']])]]);
define([DOOR], [[16, 'doorTrapped']], [[15, 'doorState', doorState]]);
define([DRAWBRIDGE_UP, DRAWBRIDGE_DOWN], [], [[3, 'drawbridgeDirection', bridgeWay],
    [28, 'drawbridgeSubstrate', bridgeUnder]]);
define([SINK], [[1, 'sinkLootedPudding'], [2, 'sinkLootedDishwasher'], [4, 'sinkLootedRing']]);
define([FOUNTAIN], [[1, 'fountainLooted'], [2, 'fountainWarned']]);
define([THRONE], [[1, 'throneLooted']]);
define([GRAVE], [[1, 'graveEmpty']]);
define([LADDER], [], [[3, 'ladderDirection', ladderWay]]);
define([ICE], [], [[24, 'iceOrigin', iceOrigin]]);
define([ALTAR], [[8, 'altarShrine'], [16, 'altarSanctum']], [[7, 'altarAlignment', F.alignMask]]);
const none = { bits: [], fields: [] };

// Adds the flags word of a square of terrain `typ` to its wire form w.
function flags_to_wire(typ, word, w) {
    const { bits, fields } = kinds.get(typ) ?? none;
    let named = 0;
    for (const [bit, field] of bits) {
        named |= bit;
        if (word & bit) w[field] = true;
    }
    for (const [m, field, codec] of fields) {
        named |= m;
        w[field] = codec.put(word & m);
    }
    if (word & ~named) w.terrainTransitionResidue = word & ~named;
    return w;
}
// `at(field)` reads a field of the wire form.
function flags_from_wire(typ, at) {
    const { bits, fields } = kinds.get(typ) ?? none;
    let word = at('terrainTransitionResidue') ?? 0;
    for (const [bit, field] of bits)
        if (at(field)) word |= bit;
    for (const [, field, codec] of fields)
        word |= codec.get(at(field));
    return word;
}

// Which of the port's fields holds the word for each terrain.
const HOLDER = new Map([[ALTAR, 'altarmask'], [LADDER, 'ladder'], [STAIRS, 'ladder'], [ICE, 'icedpool'],
    [SINK, 'looted'], [FOUNTAIN, 'looted'], [THRONE, 'looted'], [TREE, 'looted']]);
const isWallLike = typ => typ <= DBWALL || typ === SDOOR || typ === SCORR || typ === TREE || typ === IRONBARS;

// C's rm.flags for a square
function rm_flags(loc) {
    const own = loc[HOLDER.get(loc.typ)]; // C has one field: a door's state replaced what was there
    if (loc.typ === DOOR) return own ?? (loc.flags | 0);
    return (loc.typ === SDOOR ? loc.flags & 24 : loc.flags | 0) | (loc.wall_info | 0) | (own | 0);
}

// roomno: none, or a square shared by rooms; higher numbers name one room
const NO_ROOM = 0, SHARED = 1, SHARED_PLUS = 2;
export function cell_to_wire(loc) {
    const typ = loc.typ;
    const w = flags_to_wire(typ, rm_flags(loc), { terrain: F.terrain.put(typ) });
    // `horizontal` has other names on fountains and graves
    if (typ === FOUNTAIN) w.fountainBlessed = !!(loc.blessedftn ?? loc.horizontal);
    else if (typ === GRAVE) w.graveDisturbed = !!(loc.disturbed ?? loc.horizontal);
    else if (loc.horizontal) w.orientation = 'horizontal';
    else if ((typ >= 1 && typ <= DBWALL) || typ === SDOOR || typ === DOOR || typ === IRONBARS
             || typ === DRAWBRIDGE_UP || typ === DRAWBRIDGE_DOWN) w.orientation = 'vertical';
    w.digDownAllowed = !!loc.candig && typ !== SDOOR;
    w.arborealSecretDoor = typ === SDOOR && !!(loc.arboreal_sdoor || loc.candig);
    w.lit = !!loc.lit;
    w.wasLit = !!loc.waslit;
    w.roomEdge = !!loc.edge;
    w.seenDirections = loc.seenv || 0;
    const roomno = loc.roomno || NO_ROOM;
    w.room = roomno > SHARED_PLUS ? F.biasedRoom.put(roomno) : null;
    w.roomMembershipSearch = roomno === SHARED ? 'diagonal neighbors' : roomno === SHARED_PLUS ? 'all neighbors' : null;
    return w;
}

// `at(field)` reads this square's entry of a map column, or undefined.
export function cell_from_wire(at, loc) {
    const typ = loc.typ = F.terrain.get(at('terrain') ?? 'stone');
    set_rm_flags(loc, flags_from_wire(typ, at));
    loc.horizontal = at('orientation') === 'horizontal' ? 1 : 0;
    if (typ === FOUNTAIN) loc.blessedftn = at('fountainBlessed') ? 1 : 0;
    if (typ === GRAVE) loc.disturbed = at('graveDisturbed') ? 1 : 0;
    if (at('digDownAllowed')) loc.candig = 1;
    if (at('arborealSecretDoor')) loc.arboreal_sdoor = 1;
    loc.lit = !!at('lit');
    loc.waslit = !!at('wasLit');
    loc.edge = at('roomEdge') ? 1 : 0;
    loc.seenv = at('seenDirections') ?? 0;
    const search = at('roomMembershipSearch'), room = at('room');
    loc.roomno = room ? F.biasedRoom.get(room)
        : search === 'diagonal neighbors' ? SHARED : search ? SHARED_PLUS : NO_ROOM;
}
function set_rm_flags(loc, word) {
    loc.flags = 0;
    loc.wall_info = 0;
    if (loc.typ === SDOOR) { // a wall's mode beside a door's state
        loc.wall_info = word & 7;
        loc.flags = word & ~7;
    } else if (loc.typ === TREE) { // what fell from it beside a wall's protection
        loc.looted = word & 3;
        loc.wall_info = word & ~3;
    } else loc[HOLDER.get(loc.typ) ?? (isWallLike(loc.typ) ? 'wall_info' : 'flags')] = word;
}

// A square as remembered elsewhere: [terrain, flags word]
const remembered = {
    put: ([typ, word]) => flags_to_wire(typ, word || 0, { terrain: F.terrain.put(typ) }),
    get: w => {
        const typ = F.terrain.get(w.terrain);
        return [typ, flags_from_wire(typ, field => w[field])];
    },
};
// What the shopkeepers of a level will repair
export const shopDamage = F.linked([...F.rows(F.long, 'createdMove=when repairCost=cost'),
    ['position', 'place', F.point], ['originalTerrain', 'typ,flags', remembered]]);
// What was where a vault guard has dug a corridor.  Its flags word is spread
// over two fields, like a square's.
export const FAKE_CORRIDOR = [['position', 'fx,fy', F.xy], ['state', 'ftyp,flags', {
    put: ([typ, flags]) => remembered.put([typ, typeof flags === 'object' ? flags.doormask | flags.wall_info : flags]),
    get: w => {
        const [typ, word] = remembered.get(w);
        return [typ, { doormask: word, wall_info: word }];
    },
}]];
