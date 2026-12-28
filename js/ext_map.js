// ext_map.js -- the map side of the extension API (phase2/extensions/API.md,
// "Map operations"): reading and rebuilding squares, terrain descriptions,
// reflections, and permuteRectangles, which slides whole pieces of the level
// about (Quendor's Mirror Box and Twisty Passages).
//
// Modules reach these functions as api.map.* (ext_api.js); coordinates are
// absolute.  display.js asks here too: show_glyph() looks up a square's
// description, and newsym() and flush_screen() call paint_reflections().
// permute_rectangles() works in four steps: why_split() refuses a move that
// would tear a room, worm or trap apart; animate() slides pictures of the
// pieces over the old map; move_contents() moves the squares and everything
// that has a position; then walls, vision and the screen are made anew.

import { game } from './gstate.js';
import {
    COLNO, ROWNO, STONE, VWALL, HWALL, SDOOR, DOOR, CORR, ROOM, POOL, MOAT, IRONBARS,
    STAIRS, LADDER, ALTAR, THRONE, TREE, FOUNTAIN, SINK, IS_WALL,
    D_NODOOR, D_BROKEN, D_ISOPEN, D_CLOSED, D_LOCKED, D_TRAPPED, AM_SHRINE, T_LOOTED,
    TREE_LOOTED, TREE_SWARM, F_LOOTED, F_WARNED, S_LPUDDING, S_LDWASHER, S_LRING,
    TEMP_LIT, MELT_ICE_AWAY, W_NONDIGGABLE, W_NONPASSWALL, SVALL, is_pit,
    DRAWBRIDGE_UP, DRAWBRIDGE_DOWN, DBWALL, ROLLING_BOULDER_TRAP, isok,
} from './const.js';
import * as TERMINAL from './terminal.js';
import { BOULDER } from './objects.js';
import { typ2chr } from './nhlua.js';
import { t_at } from './trap.js';
import { m_at, sobj_at } from './makemon.js';
import { level_objects_at } from './mkobj.js';
import { set_levltyp } from './mkmaze.js';
import { liquid_flow } from './dig.js';
import { pooleffects } from './hack.js';
import { minliquid } from './mon.js';
import { obstructed } from './lock.js';
import { fix_wall_spines } from './mklev.js';
import { cansee, recalc_block_point, vision_recalc, vision_reset } from './vision.js';
import { place_worm_seg } from './worm.js';
import { mons } from './monsters.js';
import { tty_display_nhwindow } from './wintty.js';
import { cmap_index } from './symbols.js';
import {
    newsym, newsym_native, map_background, map_object, map_trap, show_glyph,
    flush_screen, docrt, set_wall_state, nh_delay_output, stairway_at, obj_to_glyph,
    newsym_rn2, hero_glyph, mon_to_glyph, shown_cell, show_cell, clear_cell,
} from './display.js';
import { ext_description, level_key, water_support_at } from './ext_events.js';

// Throw unless (x, y) is a square of the map.
export function need_square(x, y) {
    if (!Number.isInteger(x) || !Number.isInteger(y) || !isok(x, y))
        throw new TypeError(`(${x}, ${y}) is not a map square`);
}

// C ref: cmd.c levltyp[]
const LEVLTYP_NAMES = [
    'stone', 'vertical wall', 'horizontal wall', 'top-left corner wall',
    'top-right corner wall', 'bottom-left corner wall', 'bottom-right corner wall',
    'cross wall', 'tee-up wall', 'tee-down wall', 'tee-left wall', 'tee-right wall',
    'drawbridge wall', 'tree', 'secret door', 'secret corridor', 'pool', 'moat', 'water',
    'drawbridge up', 'lava pool', 'lava wall', 'iron bars', 'door', 'corridor', 'room',
    'stairs', 'ladder', 'fountain', 'throne', 'sink', 'grave', 'altar', 'ice',
    'drawbridge down', 'air', 'cloud',
];

// getmap's flags: which bits each terrain names
const FLAG_NAMES = {
    [DOOR]: { broken: D_BROKEN, isopen: D_ISOPEN, closed: D_CLOSED, locked: D_LOCKED,
              trapped: D_TRAPPED },
    [ALTAR]: { shrine: AM_SHRINE },
    [THRONE]: { looted: T_LOOTED },
    [TREE]: { looted: TREE_LOOTED, swarm: TREE_SWARM },
    [FOUNTAIN]: { looted: F_LOOTED, warned: F_WARNED },
    [SINK]: { pudding: S_LPUDDING, dishwasher: S_LDWASHER, ring: S_LRING },
};

// C ref: nhlua.c nhl_getmap(), without a special level's origin
export function getmap(x, y) {
    need_square(x, y);
    const loc = game.level.at(x, y), { typ } = loc, flags = {};
    for (const [name, bit] of Object.entries(FLAG_NAMES[typ] ?? {}))
        flags[name] = (loc.flags & bit) !== 0;
    if (typ === DOOR)
        flags.nodoor = loc.flags === D_NODOOR;
    const stairs = (typ === STAIRS || typ === LADDER) && stairway_at(x, y);
    if (stairs)
        flags.up = !!stairs.up;
    return {
        glyph: loc.remembered_glyph?.cmapidx ?? 0, typ, typ_name: LEVLTYP_NAMES[typ],
        mapchr: typ2chr(typ), seenv: loc.seenv | 0, horizontal: !!loc.horizontal,
        lit: !!loc.lit, waslit: !!loc.waslit, roomno: loc.roomno | 0, edge: !!loc.edge,
        candig: !!loc.candig, has_trap: !!t_at(x, y), flags,
    };
}

export async function can_see(x, y) {
    need_square(x, y);
    if (game.vision_full_recalc)
        vision_recalc(0);
    return !!cansee(x, y);
}

export function is_lit(x, y) {
    need_square(x, y);
    return !!game.level.at(x, y).lit || ((game.viz_array?.[y]?.[x] ?? 0) & TEMP_LIT) !== 0;
}

// C ref: detect.c premap_detect(), for one rectangle and in mid-game: what
// the hero sees right now keeps its look and its waslit.
export async function reveal(x1, y1, x2, y2) {
    need_square(x1, y1);
    need_square(x2, y2);
    if (x1 > x2 || y1 > y2)
        throw new TypeError('reveal: the corners are out of order');
    const each = visit => {
        for (let x = x1; x <= x2; x++)
            for (let y = y1; y <= y2; y++)
                visit(x, y);
    };
    each((x, y) => {
        const loc = game.level.at(x, y);
        /* skip_premap_detect() */
        if (loc.typ === STONE && ((loc.wall_info | 0) & (W_NONDIGGABLE | W_NONPASSWALL)))
            return;
        loc.seenv = SVALL;
        if (!cansee(x, y))
            loc.waslit = true;
        if (loc.typ === SDOOR)
            loc.wall_info = loc.flags = 0;
        map_background(x, y, 1);
        const boulder = sobj_at(BOULDER, x, y);
        if (boulder)
            map_object(boulder, 1);
    });
    for (const trap of game.level.traps)
        if (trap.tx >= x1 && trap.tx <= x2 && trap.ty >= y1 && trap.ty <= y2) {
            trap.tseen = 1;
            map_trap(trap, 1);
        }
    each((x, y) => {
        if (cansee(x, y) || (x === game.u.ux && y === game.u.uy))
            newsym(x, y);
    });
}

// --- Descriptions: another look and farlook text for a terrain square ---

// NetHack's color names (coloratt.c colornames[]) and their aliases
const COLORS = {
    black: 'BLACK', red: 'RED', green: 'GREEN', brown: 'BROWN', blue: 'BLUE',
    magenta: 'MAGENTA', cyan: 'CYAN', gray: 'GRAY', orange: 'ORANGE',
    'light green': 'BRIGHT_GREEN', yellow: 'YELLOW', 'light blue': 'BRIGHT_BLUE',
    'light magenta': 'BRIGHT_MAGENTA', 'light cyan': 'BRIGHT_CYAN', white: 'WHITE',
    grey: 'GRAY', purple: 'MAGENTA', 'light purple': 'BRIGHT_MAGENTA',
    'bright purple': 'BRIGHT_MAGENTA', 'bright red': 'ORANGE', 'bright green': 'BRIGHT_GREEN',
    'bright blue': 'BRIGHT_BLUE', 'bright magenta': 'BRIGHT_MAGENTA',
    'bright cyan': 'BRIGHT_CYAN',
};
export function color_by_name(name) {
    return Object.hasOwn(COLORS, name) ? TERMINAL[`CLR_${COLORS[name]}`] : undefined;
}

// A checked description record (as a save lists it), or a TypeError
function description({ x, y, text, glyph, color }) {
    if (typeof text !== 'string' || !text.length || text.length > 160 || /[\0\r\n]/.test(text))
        throw new TypeError('a map description needs 1 to 160 characters of text');
    if (glyph != null && !(typeof glyph === 'string'
                           && (/^[!-~]$/.test(glyph) || cmap_index(glyph) >= 0)))
        throw new TypeError(`unknown map symbol '${glyph}'`);
    if (color != null && color_by_name(color) === undefined)
        throw new TypeError(`unknown color '${color}'`);
    return { x, y, text, ...(glyph != null && { glyph }), ...(color != null && { color }) };
}

const descriptions = () => (game.ext.descriptions[level_key()] ??= []);

// des.map_description(), at an absolute square
export function add_description(spec) {
    need_square(spec.x, spec.y);
    if (ext_description(spec.x, spec.y))
        throw new Error(`(${spec.x}, ${spec.y}) is already described`);
    descriptions().push(description(spec));
}

export async function set_description(x, y, text, color, glyph) {
    need_square(x, y);
    if (text === null && (color != null || glyph != null))
        throw new TypeError('clearing a description takes no color or glyph');
    const old = ext_description(x, y);
    const now = text === null ? null : description({ x, y, text, glyph, color });
    if (JSON.stringify(old) === JSON.stringify(now))
        return false;
    const all = descriptions().filter(d => d !== old);
    game.ext.descriptions[level_key()] = now ? [...all, now] : all;
    newsym(x, y);
    return true;
}

// --- Rebuilding squares ---

const STRUCTURES = {
    'vertical wall': [VWALL, 0], 'horizontal wall': [HWALL, 0], 'iron bars': [IRONBARS, 0],
    'secret door': [SDOOR, 0], 'closed door': [DOOR, D_CLOSED],
    'locked door': [DOOR, D_LOCKED], 'open door': [DOOR, D_ISOPEN],
};

export async function set_structure(x, y, kind) {
    need_square(x, y);
    if (!Object.hasOwn(STRUCTURES, kind))
        throw new TypeError(`unknown structure '${kind}'`);
    const [typ, mask] = STRUCTURES[kind], loc = game.level.at(x, y);
    const hero_here = x === game.u.ux && y === game.u.uy;
    if (![STONE, VWALL, HWALL, SDOOR, DOOR, IRONBARS, ROOM, CORR, POOL, MOAT].includes(loc.typ))
        return false;
    if ((loc.typ === POOL || loc.typ === MOAT)
        && (hero_here || m_at(x, y) || water_support_at(x, y) || level_objects_at(x, y).length))
        return false;
    if (loc.typ === typ && ((typ !== DOOR && typ !== SDOOR) || loc.flags === mask))
        return false;
    if (kind !== 'open door' && (hero_here || await obstructed(x, y, true)))
        return false;
    set_levltyp(x, y, typ);
    loc.flags = mask;
    loc.wall_info = 0;
    const walled = (wx, wy) => isok(wx, wy) && IS_WALL(game.level.at(wx, wy).typ);
    loc.horizontal = typ === HWALL || (typ === DOOR || typ === SDOOR
        ? (walled(x - 1, y) || walled(x + 1, y)) && !(walled(x, y - 1) && walled(x, y + 1))
        : false);
    redraw_changed(x, y);
    return true;
}

function redraw_changed(x, y) {
    recalc_block_point(x, y);
    game.vision_full_recalc = 1;
    vision_recalc(0);
    newsym(x, y);
}

const TERRAINS = { floor: ROOM, pool: POOL, moat: MOAT };

export async function set_terrain(x, y, kind) {
    need_square(x, y);
    if (!Object.hasOwn(TERRAINS, kind))
        throw new TypeError(`unknown terrain '${kind}'`);
    const typ = TERRAINS[kind], loc = game.level.at(x, y);
    if (![STONE, ROOM, CORR, POOL, MOAT, VWALL, HWALL].includes(loc.typ) || loc.typ === typ)
        return false;
    set_levltyp(x, y, typ);
    loc.flags = loc.wall_info = 0;
    loc.horizontal = false;
    recalc_block_point(x, y);
    game.vision_full_recalc = 1;
    if (typ !== ROOM)
        await liquid_flow(x, y, typ, t_at(x, y), null);
    else if (x === game.u.ux && y === game.u.uy)
        await pooleffects(false);
    else if (m_at(x, y))
        await minliquid(m_at(x, y));
    vision_recalc(0);
    newsym(x, y);
    return true;
}

// --- Reflections: a square that shows what stands on another one ---
// game.ext.reflections holds the current level's overlays as
// { from: [x, y], to: [x, y], painted }.  They are only ever drawn over the
// map, never remembered.

// The glyph seen in the mirror: the hero, a monster or the top object
function reflected_glyph([x, y]) {
    if (x === game.u.ux && y === game.u.uy)
        return hero_glyph(newsym_rn2);
    const mon = m_at(x, y);
    if (mon) {
        const glyph = mon_to_glyph(mon, newsym_rn2);
        /* a module type's own color shows only where the monster stands */
        const like = mons[glyph.mndx].mod_like;
        return like === undefined ? glyph : { ...glyph, color: mons[like].mcolor };
    }
    const [top] = level_objects_at(x, y);
    return top ? obj_to_glyph(top, newsym_rn2) : null;
}

function paint(overlay) {
    const glyph = reflected_glyph(overlay.from);
    if (glyph)
        show_glyph(...overlay.to, glyph);
    else if (overlay.painted)
        newsym_native(...overlay.to);
    overlay.painted = !!glyph;
    return !!glyph;
}

// Called for each redrawn square, and for all of them before a flush
export function paint_reflections(x, y) {
    for (const overlay of game.ext?.reflections ?? [])
        if (x === undefined || (overlay.to[0] === x && overlay.to[1] === y))
            paint(overlay);
}

export async function reflect(sx, sy, tx, ty) {
    need_square(sx, sy);
    need_square(tx, ty);
    /* an image already painted there is this one's to clear */
    const painted = game.ext.reflections.some(({ to, painted: p }) => p && to[0] === tx && to[1] === ty);
    const overlay = { from: [sx, sy], to: [tx, ty], painted };
    game.ext.reflections = [...without_target(tx, ty), overlay];
    return paint(overlay);
}
const without_target = (x, y) =>
    game.ext.reflections.filter(({ to }) => to[0] !== x || to[1] !== y);

export async function unreflect(x, y) {
    need_square(x, y);
    game.ext.reflections = without_target(x, y);
    newsym(x, y);
    return true;
}

// --- permuteRectangles ---

const RECTANGLE = ['height', 'width', 'x', 'y'];

function check_rectangles(rects, order, options) {
    const bad = why => { throw new TypeError(`permuteRectangles: ${why}`); };
    if (!Array.isArray(rects) || !rects.length)
        bad('no rectangles');
    const { width, height } = rects[0];
    rects.forEach((r, i) => {
        if (Object.keys(r).sort().join() !== RECTANGLE.join() || r.width !== width
            || r.height !== height || !(width > 0 && height > 0))
            bad('the rectangles must be equal { x, y, width, height }');
        need_square(r.x, r.y);
        need_square(r.x + width - 1, r.y + height - 1);
        for (const o of rects.slice(0, i))
            if (Math.abs(o.x - r.x) < width && Math.abs(o.y - r.y) < height)
                bad('the rectangles overlap');
    });
    if (!Array.isArray(order) || order.length !== rects.length
        || [...order].sort((a, b) => a - b).some((n, i) => n !== i + 1))
        bad('the order is not a permutation');
    const { animationStep, animationWeights, ...rest } = options;
    const is_step = n => Number.isInteger(n) && n >= 1 && n <= 79;
    if (Object.keys(rest).length || (animationStep !== undefined && animationWeights !== undefined)
        || (animationStep !== undefined && !is_step(animationStep))
        || (animationWeights !== undefined
            && !(Array.isArray(animationWeights) && animationWeights.length >= 1
                 && animationWeights.length <= 80 && animationWeights.every(is_step))))
        bad('bad animation options');
}

// How far each frame has carried a displacement d, as a list of functions
function frame_offsets(moves, { animationStep = 1, animationWeights }) {
    if (animationWeights) {
        const total = animationWeights.reduce((a, b) => a + b);
        let passed = 0;
        return animationWeights.map(w => {
            passed += w;
            const p = passed;
            return d => Math.sign(d)
                * Math.floor((Math.abs(d) * p * 2 + total) / (2 * total));
        });
    }
    const longest = Math.max(...moves.map(m => Math.max(Math.abs(m.dx), Math.abs(m.dy))));
    return Array.from({ length: Math.ceil(longest / animationStep) }, (_, k) =>
        d => Math.sign(d) * Math.min(Math.abs(d), (k + 1) * animationStep));
}

export async function permute_rectangles(rects, order, options = {}) {
    check_rectangles(rects, order, options);
    const moves = rects.map((r, i) => {
        const to = rects[order[i] - 1];
        return { ...r, dx: to.x - r.x, dy: to.y - r.y };
    });
    const inside = (r, x, y) => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height;
    const still = { dx: 0, dy: 0 };
    const shift = (x, y) => moves.find(m => inside(m, x, y)) ?? still;
    const reason = why_split(shift);
    if (reason)
        return { ok: false, reason };
    await animate(moves.filter(m => m.dx || m.dy), frame_offsets(moves, options));
    vision_recalc(2);
    move_contents(moves, shift);
    fix_wall_spines(1, 0, COLNO - 1, ROWNO - 1);
    set_wall_state();
    vision_reset();
    game.vision_full_recalc = 1;
    await docrt();
    return { ok: true };
}

const same_shift = (a, b) => a.dx === b.dx && a.dy === b.dy;

// Does every square of the box (that `counts`) move alike?
function moves_whole(shift, lx, ly, hx, hy, counts = () => true) {
    let first = null;
    for (let x = lx; x <= hx; x++)
        for (let y = ly; y <= hy; y++)
            if (counts(x, y) && !same_shift(first ??= shift(x, y), shift(x, y)))
                return false;
    return true;
}

// The regions an arriving hero may be put in, each { lx, ly, hx, hy }
const arrival_boxes = () => [game.updest, game.dndest].filter(Boolean).flatMap(r =>
    [r.lx && { lx: r.lx, ly: r.ly, hx: r.hx, hy: r.hy },
     r.nlx > 0 && { lx: r.nlx, ly: r.nly, hx: r.nhx, hy: r.nhy }].filter(Boolean));

function rooms_and_subrooms() {
    const rooms = game.level.rooms.filter(r => r && r.hx >= 0);
    return rooms.flatMap(r => [r, ...(r.sbrooms ?? []).slice(0, r.nsubrooms | 0)]);
}

// The structure the permutation would tear apart, or null
function why_split(shift) {
    for (const r of rooms_and_subrooms())
        if (!moves_whole(shift, r.lx, r.ly, r.hx, r.hy, !r.irregular ? undefined
            : (x, y) => game.level.at(x, y).roomno === r.roomnoidx + 3))
            return 'split_room';
    for (const r of arrival_boxes())
        if (!moves_whole(shift, r.lx, r.ly, r.hx, r.hy))
            return 'split_arrival';
    for (const mon of game.level.monsters)
        if (mon.wormno && !worm_squares(mon).every(({ wx, wy }) =>
            same_shift(shift(wx, wy), shift(mon.mx, mon.my))))
            return 'split_worm';
    for (const trap of game.level.traps) {
        const own = shift(trap.tx, trap.ty);
        if (trap.ttyp === ROLLING_BOULDER_TRAP
            && ![trap.launch, trap.launch2].every(at => same_shift(shift(at.x, at.y), own)))
            return 'split_trap';
        if (is_pit(trap.ttyp) && trap.conjoined
            && game.level.traps.some(t => is_pit(t.ttyp) && t.conjoined
                && Math.max(Math.abs(t.tx - trap.tx), Math.abs(t.ty - trap.ty)) === 1
                && !same_shift(shift(t.tx, t.ty), own)))
            return 'split_pit';
    }
    for (let x = 1; x < COLNO; x++)
        for (let y = 0; y < ROWNO; y++)
            if ([DRAWBRIDGE_UP, DRAWBRIDGE_DOWN].includes(game.level.at(x, y).typ)) {
                /* the span and its portcullis, on one of its sides */
                if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) =>
                    isok(x + dx, y + dy) && [DBWALL, DOOR].includes(game.level.at(x + dx, y + dy).typ)
                    && !same_shift(shift(x + dx, y + dy), shift(x, y))))
                    return 'split_drawbridge';
            }
    return null;
}

// A long worm's segments, tail first; the last one is under its head
function worm_squares(mon) {
    const segments = [];
    for (let s = game.wtails[mon.wormno]; s; s = s.nseg)
        segments.push(s);
    return segments;
}

// Move everything that lies in the rectangles, each by its rectangle's shift.
function move_contents(moves, shift) {
    const { level, u } = game, { locations } = level;
    // point(o, 'tx', 'ty') moves the position kept in those two fields
    const point = (o, fx, fy) => {
        if (!o || !isok(o[fx], o[fy]))
            return;
        const { dx, dy } = shift(o[fx], o[fy]);
        o[fx] += dx;
        o[fy] += dy;
    };
    const box = r => {
        const { dx, dy } = shift(r.lx, r.ly);
        r.lx += dx; r.hx += dx;
        r.ly += dy; r.hy += dy;
    };

    const squares = [];
    for (const m of moves)
        for (let x = m.x; x < m.x + m.width; x++)
            for (let y = m.y; y < m.y + m.height; y++)
                squares.push([x + m.dx, y + m.dy, locations[x][y]]);
    for (const [x, y, loc] of squares)
        locations[x][y] = loc; /* what was last seen there stays as it was */

    for (const r of rooms_and_subrooms())
        box(r);
    for (let i = 0; i < level.doorindex; i++)
        point(level.doors[i], 'x', 'y');
    for (let s = game.stairs; s; s = s.next)
        point(s, 'sx', 'sy');
    point(level.upstair, 'x', 'y');
    for (const t of level.traps) {
        /* a teleport trap's destination shares its field with `launch` */
        for (const end of new Set([t.launch, t.launch2, t.teledest]))
            point(end, 'x', 'y');
        point(t, 'tx', 'ty');
    }
    for (const o of [...level.objects, ...(level.buriedobjlist ?? [])])
        point(o, 'ox', 'oy');
    for (const mon of level.monsters) {
        for (const seg of mon.wormno ? worm_squares(mon) : [])
            point(seg, 'wx', 'wy');
        point(mon, 'mx', 'my');
    }
    if (level.wsegs?.size) {
        level.wsegs.clear();
        for (const mon of level.monsters)
            for (const seg of mon.wormno ? worm_squares(mon).slice(0, -1) : [])
                place_worm_seg(mon, seg.wx, seg.wy);
    }
    const { dx, dy } = shift(u.ux, u.uy);
    if (dx || dy) {
        point(u, 'ux', 'uy');
        u.ux0 = u.ux, u.uy0 = u.uy;
    }
    for (let e = level.head_engr ?? null; e; e = e.nxt_engr)
        point(e, 'engr_x', 'engr_y');
    for (const d of descriptions())
        point(d, 'x', 'y');
    for (const dest of [game.updest, game.dndest].filter(d => d?.lx)) {
        const excluded = dest.nlx > 0 ? shift(dest.nlx, dest.nly) : still_box;
        dest.nlx += excluded.dx; dest.nhx += excluded.dx;
        dest.nly += excluded.dy; dest.nhy += excluded.dy;
        box(dest);
    }
    move_exclusion_zones(shift);
    for (let t = game.timer_base; t; t = t.next)
        if (t.func_index === MELT_ICE_AWAY) {
            const at = { x: t.arg.a_long >> 16 & 0xffff, y: t.arg.a_long & 0xffff };
            point(at, 'x', 'y');
            t.arg.a_long = at.x << 16 | at.y;
        }
}

// Each zone becomes the rows of adjoining squares that its squares move to.
function move_exclusion_zones(shift) {
    const rows = [];
    for (let ez = game.exclusion_zones; ez; ez = ez.next) {
        const now = new Set();
        for (let x = ez.lx; x <= ez.hx; x++)
            for (let y = ez.ly; y <= ez.hy; y++) {
                const { dx, dy } = shift(x, y);
                now.add((y + dy) * COLNO + x + dx);
            }
        for (const at of [...now].sort((a, b) => a - b)) {
            const x = at % COLNO, y = (at - x) / COLNO, last = rows.at(-1);
            if (last?.from === ez && last.ly === y && last.hx === x - 1)
                last.hx = x;
            else
                rows.push({ from: ez, zonetype: ez.zonetype, lx: x, ly: y, hx: x, hy: y });
        }
    }
    game.exclusion_zones = rows.reduceRight((next, { from, ...ez }) => ({ ...ez, next }), null);
}
const still_box = { dx: 0, dy: 0 };

// Show the pieces sliding, as pictures of what the player saw at the start.
async function animate(moves, offsets) {
    const images = moves.filter(m => {
        for (let x = m.x; x < m.x + m.width; x++)
            for (let y = m.y; y < m.y + m.height; y++)
                if (game.level.at(x, y).typ !== STONE)
                    return true;
        return false;
    }).map(m => {
        const cells = [];
        for (let i = 0; i < m.width; i++)
            for (let j = 0; j < m.height; j++)
                cells.push({ i, j, cell: shown_cell(m.x + i, m.y + j) });
        const { ux, uy } = game.u;
        return { ...m, cells, floor_only: cells.every(c => is_open_ground(c.cell)),
                 has_hero: ux >= m.x && ux < m.x + m.width && uy >= m.y && uy < m.y + m.height };
    });
    if (!images.length)
        return;
    await tty_display_nhwindow(game.WIN_MESSAGE, false);

    const key = (x, y) => y * COLNO + x;
    /* what lies under the images: the floor that will land there, or rock */
    const under = new Map();
    for (const m of images)
        for (const { i, j } of m.cells)
            under.set(key(m.x + i, m.y + j), null);
    for (const m of images)
        for (const { i, j, cell } of m.cells) {
            const at = key(m.x + m.dx + i, m.y + m.dy + j);
            if (under.has(at) && is_open_ground(cell))
                under.set(at, cell);
        }
    const draw = (m, x, y, which) => {
        for (const { i, j, cell } of m.cells)
            if (which(cell) && isok(x + i, y + j))
                show_cell(x + i, y + j, cell);
    };
    const floors = images.filter(m => m.floor_only && !m.has_hero);
    const pieces = images.filter(m => !floors.includes(m))
        .sort((a, b) => a.has_hero - b.has_hero);

    let shown = () => 0;            // how far the previous frame had moved
    for (const offset of offsets) {
        for (const m of images)
            for (const { i, j } of m.cells) {
                const x = m.x + shown(m.dx) + i, y = m.y + shown(m.dy) + j;
                const cell = under.get(key(x, y));
                if (cell)
                    show_cell(x, y, cell);
                else if (cell === null)
                    clear_cell(x, y);
                else if (game.level.at(x, y).remembered_glyph)
                    show_glyph(x, y, game.level.at(x, y).remembered_glyph);
                else
                    clear_cell(x, y);
            }
        for (const m of floors) {
            draw(m, m.x, m.y, () => true);
            draw(m, m.x + m.dx, m.y + m.dy, () => true);
        }
        for (const which of [is_open_ground, c => !is_open_ground(c)])
            for (const m of pieces)
                draw(m, m.x + offset(m.dx), m.y + offset(m.dy), which);
        await flush_screen(1);
        await nh_delay_output();
        shown = offset;
    }
}

// Stone, a room's floor (dark or not) or a corridor (lit or not)
function is_open_ground({ disp_kind, disp_gid }) {
    return disp_kind === 'cmap' && [0, 19, 20, 22, 23].includes(disp_gid?.cmapidx);
}
