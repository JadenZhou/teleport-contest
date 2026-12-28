// The #lookaround command (cmd.c): describe in words what the hero can see.
import { game } from './gstate.js';
import { COLNO, ROWNO, DIR_W, N_DIRS, xdir, ydir, ECMD_OK, GFILTER_VIEW,
         GLOC_INTERESTING, IS_STWALL, IS_DOOR, IS_TREE, IS_WATERWALL, IS_ROOM,
         LAVAWALL, IRONBARS, SCORR, SDOOR, DRAWBRIDGE_UP, CORR, ROOMOFFSET,
         isok, u_at } from './const.js';
import { selection_new, selection_free, selection_getbounds, selection_getpoint,
         selection_floodfill, set_selection_floodfillchk } from './selvar.js';
import { glyph_at, pline, pline_xy, set_msg_xy } from './display.js';
import { cansee } from './vision.js';
import { an } from './objnam.js';
import { gather_locs_interesting } from './getpos.js';
import { do_screen_description, glyph_is_unexplored } from './pager.js';

// the selection's points, with whether each lies on its bounding box's edge
function* selected_points(sel) {
    const r = {};
    selection_getbounds(sel, r);
    for (let x = r.lx; x <= r.hx; x++)
        for (let y = r.ly; y <= r.hy; y++)
            if (isok(x, y))
                yield { x, y, inside: !!selection_getpoint(x, y, sel),
                        edge: x === r.lx || x === r.hx || y === r.ly || y === r.hy };
}

// C ref: cmd.c u_have_seen_whole_selection(), u_have_seen_bounds_selection(),
// u_can_see_whole_selection()
const seen_whole = (pts) => pts.every(p => !p.inside || !glyph_is_unexplored(glyph_at(p.x, p.y)));
const seen_bounds = (pts) => seen_whole(pts.filter(p => p.edge));
const can_see_whole = (pts) => pts.every(p => !p.inside || cansee(p.x, p.y));

// C ref: selvar.c selection_size_description()
function selection_size_description(sel, pts) {
    const r = {};
    selection_getbounds(sel, r);
    const dx = r.hx - r.lx + 1, dy = r.hy - r.ly + 1;
    const shape = pts.some(p => !p.inside) ? "irregularly shaped"
                  : (dx === dy) ? "square" : "rectangular";
    return `${shape} ${dx} by ${dy}`;
}

// C ref: cmd.c dolookaround_floodfill_findroom()
function findroom(x, y) {
    const typ = game.level.at(x, y).typ;
    return !(IS_STWALL(typ) || IS_DOOR(typ) || IS_TREE(typ) || IS_WATERWALL(typ)
             || typ === LAVAWALL || typ === IRONBARS || typ === SCORR
             || typ === SDOOR || typ === DRAWBRIDGE_UP);
}

// C ref: cmd.c lookaround_known_room() -- describe the room at x,y
async function lookaround_known_room(x, y) {
    const sel = selection_new();
    const what = ((game.u.urooms || "\0").charCodeAt(0) >= ROOMOFFSET) ? "room" : "area";
    const here = u_at(x, y);

    set_selection_floodfillchk(findroom);
    selection_floodfill(sel, x, y, true);
    const pts = [...selected_points(sel)];
    const size = an(selection_size_description(sel, pts));

    if (!here)
        set_msg_xy(x, y);
    if (seen_whole(pts)) {
        const how = (here && selection_getpoint(x, y, sel) && can_see_whole(pts))
            ? "are in" : here ? "remember this as" : "remember that as";
        await pline(`You ${how} ${size} ${what}.`);
    } else if (seen_bounds(pts)) {
        await pline(`You guess ${here ? "this" : "that"} to be ${size} ${what}.`);
    } else {
        await pline(`You can't guess the size of ${here ? "this" : "that"} area.`);
    }
    selection_free(sel, true);
}

// C ref: cmd.c dolookaround()
export async function dolookaround() {
    const { u, a11y, iflags } = game;
    const save_filter = iflags.getloc_filter, save_msg = a11y.accessiblemsg;
    const typ = game.level.at(u.ux, u.uy).typ;
    let corr_next2u = false;

    a11y.accessiblemsg = true;
    if (typ === CORR) {
        /* In a corridor, mention corridors next to you. */
        corr_next2u = true;
    } else if (IS_DOOR(typ)) {
        /* In a doorway, describe the rooms next to you */
        for (let i = DIR_W; i < N_DIRS; i += 2) {
            const x = u.ux + xdir[i], y = u.uy + ydir[i];
            if (isok(x, y) && IS_ROOM(game.level.at(x, y).typ))
                await lookaround_known_room(x, y);
        }
        corr_next2u = true;
    } else {
        await lookaround_known_room(u.ux, u.uy);
    }

    iflags.getloc_filter = GFILTER_VIEW;
    for (let y = 0; y < ROWNO; y++)
        for (let x = 1; x < COLNO; x++) {
            if (u_at(x, y))
                continue;
            const glyph = corr_next2u && glyph_at(x, y);
            const iscorr = glyph && glyph.kind === 'cmap'
                && (glyph.cmapidx === 22 || glyph.cmapidx === 23); /* S_corr, S_litcorr */
            if (iscorr || await gather_locs_interesting(x, y, GLOC_INTERESTING)) {
                const { firstmatch } = do_screen_description({ x, y }, true, 0);
                await pline_xy(x, y, `${firstmatch}.`);
            }
        }

    iflags.getloc_filter = save_filter;
    a11y.accessiblemsg = save_msg;
    return ECMD_OK;
}
