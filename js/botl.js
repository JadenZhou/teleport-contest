// botl.js — bottom status lines: rank titles.
// C ref: botl.c
//
// Ported so far: xlev_to_rank(), rank_to_xlev(), rank_of(), rank(),
// max_rank_sz(), describe_level(). The status-line rendering itself is
// still in display.js.

import { game } from './gstate.js';
import { condition_ranking } from './display.js';
import { add_menu_heading } from './invent.js';
import { NO_COLOR, ATR_NONE } from './terminal.js';
import {
    NHW_MENU, PICK_ANY, MENU_BEHAVE_STANDARD, MENU_ITEMFLAGS_NONE,
    MENU_ITEMFLAGS_SELECTED, MENU_ITEMFLAGS_SKIPINVERT,
} from './const.js';
import {
    tty_create_nhwindow, tty_start_menu, tty_add_menu, tty_end_menu,
    tty_select_menu, tty_destroy_nhwindow,
} from './wintty.js';
import { roles } from './role.js';
import { str_start_is, upstart, strcmpi } from './hacklib.js';
import { humanoid } from './mondata.js';
import { Underwater } from './youprop.js';
import { weapon_type } from './weapon.js';
import { weapon_descr } from './insight.js';
import { helm_simple_name } from './objnam.js';
import { db_under_typ } from './display.js';
import { ART_MITRE_OF_HOLINESS, ART_TSURUGI_OF_MURAMASA } from './artilist.js';
import { is_sword, is_weptool, bimanual, WEAPON_CLASS, AKLYS, CREAM_PIE,
         RIN_PROTECTION, AMULET_OF_GUARDING, CLOAK_OF_PROTECTION } from './objects.js';
import { STONE, TREE, CORR, ROOM, DOOR, MOAT, WATER, DRAWBRIDGE_UP, MAX_TYPE,
         D_ISOPEN, D_CLOSED, D_LOCKED, D_TRAPPED, Is_earthlevel,
         Is_medusa_level, Is_juiblex_level, Is_waterlevel, P_LANCE,
         P_QUARTERSTAFF, P_MORNING_STAR, P_POLEARMS, P_UNICORN_HORN } from './const.js';
import { NON_PM, In_endgame } from './const.js';
import { depth, dunlev, on_level, endgamelevelname } from './dungeon.js';
import { dungeon_display_name } from './ext_events.js';

// C ref: botl.c xlev_to_rank()
/* convert experience level (1..30) to rank index (0..8) */
export function xlev_to_rank(xlev) {
    /*
     *   1..2  => 0
     *   3..5  => 1
     *   6..9  => 2
     *  10..13 => 3
     *      ...
     *  26..29 => 7
     *    30   => 8
     * Conversion is precise but only partially reversible.
     */
    return (xlev <= 2) ? 0 : (xlev <= 30) ? Math.trunc((xlev + 2) / 4) : 8;
}

// C ref: botl.c rank_to_xlev()
/* convert rank index (0..8) to experience level (1..30) */
export function rank_to_xlev(rank) {
    /*
     *  0 =>  1..2
     *  1 =>  3..5
     *  2 =>  6..9
     *  3 => 10..13
     *      ...
     *  7 => 26..29
     *  8 =>   30
     * We return the low end of each range.
     */
    return (rank < 1) ? 1 : (rank < 2) ? 3
           : (rank < 8) ? ((rank * 4) - 2) : 30;
}

// C ref: botl.c rank_of()
export function rank_of(lev, monnum, female) {
    let role;
    let i;

    /* Find the role */
    for (i = 0; roles[i].name.m; i++)
        if (monnum === roles[i].mnum)
            break;
    role = roles[i];
    if (!role.name.m)
        role = game.urole;

    /* Find the rank */
    for (i = xlev_to_rank(lev); i >= 0; i--) {
        if (female && role.rank[i].f)
            return role.rank[i].f;
        if (role.rank[i].m)
            return role.rank[i].m;
    }

    /* Try the role name, instead */
    if (female && role.name.f)
        return role.name.f;
    else if (role.name.m)
        return role.name.m;
    return "Player";
}

// C ref: botl.c rank()
export function rank() {
    return rank_of(game.u.ulevel, game.urole.mnum, game.flags.female);
}

// C ref: botl.c title_to_mon()
/* monster index of the role whose rank title 'str' starts with; the rank
   index and title length are returned in 'out' (C: int pointers) */
export function title_to_mon(str, out) {
    let i, j;

    /* Loop through each of the roles */
    for (i = 0; roles[i].name.m; i++) {
        /* loop through each of the rank titles for role #i */
        for (j = 0; j < 9; j++) {
            if (roles[i].rank[j].m
                && str_start_is(str, roles[i].rank[j].m, true)) {
                if (out) {
                    out.rank_indx = j;
                    out.title_length = roles[i].rank[j].m.length;
                }
                return roles[i].mnum;
            }
            if (roles[i].rank[j].f
                && str_start_is(str, roles[i].rank[j].f, true)) {
                if (out) {
                    out.rank_indx = j;
                    out.title_length = roles[i].rank[j].f.length;
                }
                return roles[i].mnum;
            }
        }
    }
    if (out)
        out.title_length = 0;
    return NON_PM;
}

// C ref: botl.c max_rank_sz()
export function max_rank_sz() {
    const urole = game.urole;
    let i, r, maxr = 0;

    for (i = 0; i < 9; i++) {
        if (urole.rank[i].m && (r = urole.rank[i].m.length) > maxr)
            maxr = r;
        if (urole.rank[i].f && (r = urole.rank[i].f.length) > maxr)
            maxr = r;
    }
    game.mrank_sz = maxr;
    return;
}

/* C ref: botl.c condtests[CONDITION_COUNT] -- useropt, opt_in or out,
   enabled; the default value for enabled is !opt_in (status condition
   option changes aren't ported, so this keeps the defaults) */
const opt_in = 1, opt_out = 0; /* C ref: flag.h */
export const condtests = [
    { useropt: "barehanded",  opt: opt_in,  enabled: false },
    { useropt: "blind",       opt: opt_out, enabled: true },
    { useropt: "busy",        opt: opt_in,  enabled: false },
    { useropt: "conf",        opt: opt_out, enabled: true },
    { useropt: "deaf",        opt: opt_out, enabled: true },
    { useropt: "iron",        opt: opt_out, enabled: true },
    { useropt: "fly",         opt: opt_out, enabled: true },
    { useropt: "foodPois",    opt: opt_out, enabled: true },
    { useropt: "glowhands",   opt: opt_in,  enabled: false },
    { useropt: "grab",        opt: opt_out, enabled: true },
    { useropt: "hallucinat",  opt: opt_out, enabled: true },
    { useropt: "held",        opt: opt_in,  enabled: false },
    { useropt: "ice",         opt: opt_in,  enabled: false },
    { useropt: "lava",        opt: opt_out, enabled: true },
    { useropt: "levitate",    opt: opt_out, enabled: true },
    { useropt: "paralyzed",   opt: opt_in,  enabled: false },
    { useropt: "ride",        opt: opt_out, enabled: true },
    { useropt: "sleep",       opt: opt_in,  enabled: false },
    { useropt: "slime",       opt: opt_out, enabled: true },
    { useropt: "slip",        opt: opt_in,  enabled: false },
    { useropt: "stone",       opt: opt_out, enabled: true },
    { useropt: "strngl",      opt: opt_out, enabled: true },
    { useropt: "stun",        opt: opt_out, enabled: true },
    { useropt: "submerged",   opt: opt_in,  enabled: false },
    { useropt: "termIll",     opt: opt_out, enabled: true },
    { useropt: "tethered",    opt: opt_in,  enabled: false },
    { useropt: "trap",        opt: opt_in,  enabled: false },
    { useropt: "unconscious", opt: opt_in,  enabled: false },
    { useropt: "woundedlegs", opt: opt_in,  enabled: false },
    { useropt: "holding",     opt: opt_in,  enabled: false },
];

// C ref: botl.c cond_menu()
/* display a menu of all available status condition options and let player
   toggled them on or off; returns true iff any changes are made */
export async function cond_menu() {
    const menutitle = ["alphabetically", "by ranking"];
    const alphabetically = (a, b) => strcmpi(condtests[a].useropt, condtests[b].useropt);
    let n, selected;

    for (;;) {
        const sortorder = game.condmenu_sortorder ? 1 : 0;
        const sequence = condtests.map((_, idx) => idx).sort(
            sortorder ? (a, b) => condition_ranking(a) - condition_ranking(b)
                                  || alphabetically(a, b)
                      : alphabetically);
        const tmpwin = tty_create_nhwindow(NHW_MENU);
        tty_start_menu(tmpwin, MENU_BEHAVE_STANDARD);
        tty_add_menu(tmpwin, null, 1, 'S', 0, ATR_NONE, NO_COLOR,
                     `change sort order from "${menutitle[sortorder]}" to "${
                         menutitle[1 - sortorder]}"`, MENU_ITEMFLAGS_SKIPINVERT);
        add_menu_heading(tmpwin, `sorted ${menutitle[sortorder]}`);
        for (const idx of sequence)
            tty_add_menu(tmpwin, null, idx + 2, 0, 0, ATR_NONE, NO_COLOR,
                         `cond_${condtests[idx].useropt.padEnd(14)}`,
                         cond_enabled(idx) ? MENU_ITEMFLAGS_SELECTED
                                           : MENU_ITEMFLAGS_NONE);
        tty_end_menu(tmpwin, "Choose status conditions to toggle");
        ({ n, selected } = await tty_select_menu(tmpwin, PICK_ANY));
        await tty_destroy_nhwindow(tmpwin);
        if (!selected.some(s => s.item === 1))
            break;
        game.condmenu_sortorder = 1 - sortorder; /* sort change requested */
    }
    if (n < 0)
        return false;
    const picked = new Set(selected.map(s => s.item - 2));
    const changed = condtests.some((_, idx) => cond_enabled(idx) !== picked.has(idx));
    if (changed) {
        game.cond_enabled = condtests.map((_, idx) => picked.has(idx));
        game.disp_botl = true;
    }
    return changed;
}

// condtests[idx].enabled: the option's default until a game changes it
export function cond_enabled(idx) {
    return (game.cond_enabled || condtests.map(ct => ct.enabled))[idx];
}

// C ref: botl.c describe_level()
/* 'dflgs' 1: append trailing space; 2: include dungeon branch name;
   returns [ret, buf] (C: fills buf, returns 1 for a special branch level) */
export function describe_level(dflgs) {
    const u = game.u;
    const topo = game.dungeon_topology;
    const addspace = (dflgs & 1) !== 0; /* (used to be unconditional) */
    let addbranch = (dflgs & 2) !== 0;  /* False: status, True: livelog */
    let ret = 1;
    let buf;

    if (topo.d_knox_level.dlevel && on_level(u.uz, topo.d_knox_level)) {
        /* Is_knox(&u.uz) */
        buf = `${dungeon_display_name(u.uz.dnum)}`;
        addbranch = false;
    } else if (u.uz.dnum === topo.d_quest_dnum) { /* In_quest(&u.uz) */
        buf = `Home ${dunlev(u.uz)}`;
    } else if (In_endgame(u.uz)) {
        /* [3.6.2: this used to be "Astral Plane" or generic "End Game"] */
        buf = endgamelevelname(depth(u.uz));
        if (!addbranch)
            buf = buf.replace("Plane of ", ""); /* just keep <element> */
        addbranch = false;
    } else {
        /* ports with more room may expand this one */
        if (!addbranch)
            buf = `${(u.uz.dnum === topo.d_tutorial_dnum) /* In_tutorial() */
                     ? "Tutorial" : "Dlvl"}:${String(depth(u.uz)).padEnd(2)}`;
        else
            buf = `level ${depth(u.uz)}`;
        ret = 0;
    }
    if (addbranch) {
        buf += `, ${dungeon_display_name(u.uz.dnum)}`;
        buf = buf.replace("The ", "the "); /* strsubst() */
    }
    if (addspace)
        buf += " ";
    return [ret, buf];
}

// ── optional status fields: weapon(s), armor and terrain ──

// C ref: botl.c weapon_status()
/* weapon description for status lines */
function weapon_status() {
    const { uwep, uswapwep, uarmg, youmonst, u } = game;

    if (!uwep)
        return uarmg ? "Empty-hnd" /* empty handed means "gloves only" */
               : humanoid(youmonst.data) ? "Bare-hnds" : "No-weapon";
    const skill = weapon_type(uwep);
    if (u.twoweap)
        return (u.usteed && (skill === P_LANCE
                             || weapon_type(uswapwep) === P_LANCE))
               ? "Dual+joust" : "Dual-weps";
    let res;
    if (u.usteed && skill === P_LANCE)
        res = "joust";
    else if (uwep.otyp === AKLYS)
        res = "aklys";
    else if (is_sword(uwep))
        res = "sword";
    else
        res = { [P_QUARTERSTAFF]: "staff", [P_MORNING_STAR]: "mrng-star",
                [P_POLEARMS]: "pole", [P_UNICORN_HORN]: "unihorn" }[skill]
              ?? weapon_descr(uwep);
    if (res === "food" && uwep.otyp === CREAM_PIE)
        res = "pie";
    const two = (uwep.oclass === WEAPON_CLASS || is_weptool(uwep))
                && bimanual(uwep) && !/^(2|two)/i.test(res);
    /* avoid embedded spaces: this is part of a space-separated line */
    return ((two ? "2H-" : "") + upstart(res)).replace(/ /g, "-");
}

// C ref: botl.c armor_status()
/* armor description for status lines */
function armor_status() {
    const g = game;
    const worn = [[g.uarmg, 'G', "gloves"], [g.uarmc, 'C', "cloak"],
                  [g.uarm, 'A', "suit"], [g.uarmu, 'U', "shirt"],
                  [g.uarmh, 'H', g.uarmh && helm_simple_name(g.uarmh)],
                  [g.uarmf, 'B', "boots"], [g.uarms, 'S', "shield"]].filter(w => w[0]);
    const buf = !worn.length ? "naked"
                : worn.length === 1 ? worn[0][2] /* just one piece; spell it out */
                  : worn.map(w => w[1]).join('');
    /* add a hint about MC by appending a plus sign if that's augmented */
    const mc = g.uright?.otyp === RIN_PROTECTION
               || g.uleft?.otyp === RIN_PROTECTION
               || g.uamul?.otyp === AMULET_OF_GUARDING
               || g.uarmc?.otyp === CLOAK_OF_PROTECTION
               || g.uarmh?.oartifact === ART_MITRE_OF_HOLINESS
               || g.uwep?.oartifact === ART_TSURUGI_OF_MURAMASA;

    return upstart(buf + (mc ? '+' : ''));
}

/* C ref: botl.c terrain_descr[], indexed by levl[][].typ; the names from
   Floor on are for rm.h's additional xFLOOR .. xWATERWALL */
const Wall = "Wall";
const terrain_descr = [
    "Stone", Wall, Wall, Wall, Wall, Wall, Wall, Wall, Wall, Wall,
    Wall, Wall, "Portcullis", "Tree", Wall, "Stone", "Pool", "Moat", "Water", "(gap)",
    "Lava", "LavaWall", "Bars", "Doorway", "Corridor", "Room", "Stairs", "Ladder",
    "Fountain", "Throne", "Sink", "Grave", "Altar", "Ice", "Bridge", "Air", "Cloud",
    "", Wall, "Floor", "Ground", "Open-door", "Shut-door", "Swamp", "Submerged",
    "Sea", "WaterWall",
];
const xFLOOR = 39, xGROUND = 40, xOPENDOOR = 41, xSHUTDOOR = 42, xSWAMP = 43,
    xSUBMERGED = 44, xSEA = 45, xWATERWALL = 46;

// C ref: hack.c classify_terrain()
/* for status: set up iflags.terrain_typ, an index into terrain_descr[] */
export function classify_terrain() {
    const g = game;
    const { ux, uy, uz } = g.u;
    const lev = g.level.at(ux, uy);
    let typ = g.level.lastseentyp?.[ux]?.[uy] ?? 0; /* lev->typ */

    if (Underwater()) {
        typ = xSUBMERGED;
    } else if (typ === STONE) {
        if (g.level.flags.arboreal)
            typ = TREE;
    } else if (typ === CORR || typ === ROOM) {
        typ = !Is_earthlevel(uz) ? xFLOOR : xGROUND;
    } else if (typ === DOOR) {
        /* defaults to "doorway" (door-less or broken) */
        if (lev.doormask & D_ISOPEN)
            typ = xOPENDOOR;
        else if (lev.doormask & (D_CLOSED | D_LOCKED | D_TRAPPED))
            typ = xSHUTDOOR;
    } else if (typ === DRAWBRIDGE_UP) {
        typ = db_under_typ(lev.drawbridgemask ?? lev.flags);
        if (typ === STONE || typ === ROOM)
            typ = xGROUND;
    } else if (typ === MOAT) {
        if (Is_medusa_level(uz))
            typ = xSEA;
        else if (Is_juiblex_level(uz))
            typ = xSWAMP;
    } else if (typ === WATER && !Is_waterlevel(uz)) {
        typ = xWATERWALL;
    }

    if (typ !== g.iflags.terrain_typ) {
        /* terrain at hero's spot is different */
        g.iflags.terrain_typ = typ;
        /* request a status update unless hero is running */
        if (g.flags.terrainstatus && !g.context.run)
            g.disp_botl = true;
    }
}

// C ref: botl.c bot_via_windowport() -- the optionally displayed fields,
// each with the leading blank of its status_fieldfmt " %s"
export function extra_status() {
    const { flags, iflags } = game;
    let buf = '';

    if (flags.weaponstatus)
        buf += ` ${weapon_status()}`;
    if (flags.armorstatus)
        buf += ` ${armor_status()}`;
    if (flags.terrainstatus) {
        if ((iflags.terrain_typ ?? MAX_TYPE) === MAX_TYPE)
            classify_terrain();
        buf += ` ${terrain_descr[iflags.terrain_typ]}`;
    }
    return buf;
}
