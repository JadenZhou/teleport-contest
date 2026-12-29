// invent.js — inventory letters and inventory lines.
// C ref: invent.c assigninvlet(), reorder_invent(), obj_to_let(), prinv(),
//        xprname()

import { fingers_or_gloves } from './do_wear.js';
import { addtobill, stolen_value, get_obj_location,
    unpaid_cost,
         picked_container } from './shk.js';
import { in_rooms, impossible } from './hack.js';
import { hideunder_async } from './makemon.js';
import { get_count, GC_SAVEHIST } from './cmd.js';
import { LARGEST_INT } from './const.js';
import { game } from './gstate.js';
import { pline, You, pline_The, newsym, There } from './display.js';
import { obj_resists } from './dogmove.js';
import { maybe_unhide_at } from './mon.js';
import { doname, doname_with_price, makeplural } from './objnam.js';
import { rn2, rn2_on_display_rng } from './rng.js';
import { ing_suffix, visctrl, letter } from './hacklib.js';
import { def_oc_syms } from './drawing.js';
import { body_part, hidden_gold, currency, empty_handed } from './insight.js';
import { money_cnt } from './u_init.js';
import { welded } from './wield.js';
import { stairway_at, obj_to_glyph, menu_glyphinfo, db_under_typ as db_under_typ_iv } from './display.js';
import { an, vtense } from './objnam.js';
import { t_at, trapname } from './trap.js';
import { visible_region_at, reg_damg } from './region.js';
import { is_pool, is_lava } from './makemon.js';
import { engr_at, read_engr_at } from './engrave.js';
import { IS_DOOR, IS_FOUNTAIN, IS_THRONE, IS_SINK, IS_ALTAR, IS_GRAVE,
    PLNMSG_ONE_ITEM_HERE, BY_NEXTHERE, ismnum, CORPSTAT_MALE, CORPSTAT_FEMALE, COST_NOCONTENTS, GC_ECHOFIRST,
    GC_CONDHIST, SORTLOOT_LOOT, SORTLOOT_PACK,
         D_NODOOR, D_ISOPEN, D_BROKEN, ICE, DRAWBRIDGE_DOWN, DBWALL, TREE,
         IRONBARS, ECMD_OK } from './const.js';
import * as O from './objects.js';
import { NO_COLOR, ATR_NONE, ATR_INVERSE } from './terminal.js';
import {
    NHW_MENU, WIN_ERR, PICK_NONE, PICK_ONE, MENU_BEHAVE_STANDARD,
    MENU_ITEMFLAGS_NONE, MENU_ITEMFLAGS_SKIPMENUCOLORS, MENU_ITEMFLAGS_SKIPINVERT,
    LOST_NONE, LOST_THROWN, LOST_EXPLODING, BLINDED, HALLUC,
    ONAME, has_oname,
    GETOBJ_EXCLUDE, GETOBJ_DOWNPLAY, GETOBJ_SUGGEST, GETOBJ_EXCLUDE_INACCESS,
    GETOBJ_EXCLUDE_SELECTABLE, GETOBJ_EXCLUDE_NONINVENT, GETOBJ_ALLOWCNT,
    GETOBJ_PROMPT, Never_mind, FINGERTIP, HAND, W_ARMOR, W_ACCESSORY,
    W_SADDLE, W_WEAPONS, W_TOOL,
} from './const.js';
import { objects, Is_container, is_ammo } from './objects.js';
import * as M from './monsters.js';
import { mons, PM_COCKATRICE, PM_CHICKATRICE } from './monsters.js';
import { STONE_RES, BUC_BLESSED, BUC_CURSED, BUC_UNCURSED,
         BUC_UNKNOWN } from './const.js';
import { weight, erosion_matters, Is_candle, obj_extract_self, splitobj,
    clear_splitobjs,
         dead_species, curse, dealloc_obj } from './mkobj.js';
import { itemactions } from './iactions.js';
import { NON_PM, Is_knox_level,
         Is_earthlevel, Is_airlevel, Is_firelevel, Is_waterlevel } from './const.js';
import { dunlev, depth } from './dungeon.js';
import { is_quest_artifact } from './questpgr.js';
import { artitouch } from './quest.js';
import { set_artifact_intrinsic, set_artifact_intrinsic_sync } from './artifact.js';
import { record_achievement } from './insight.js';
import { align_str } from './insight.js';
import { a_gname } from './pray.js';
import { AM_SANCTUM, AM_SHRINE, Amask2align } from './const.js';
import { ACH_AMUL, ACH_CNDL, ACH_BELL, ACH_BOOK, ACH_MINE_PRIZE, ACH_SOKO_PRIZE,
         W_ART } from './const.js';
import { ART_MJOLLNIR } from './artilist.js';
import { setuqwep } from './wield.js';
import { confers_luck, stop_timer, obj_stop_timers, obj_to_any, attach_fig_transform_timeout } from './timeout.js';
import { FIG_TRANSFORM } from './const.js';
import { obj_merge_light_sources } from './light.js';
import { set_moreluck } from './attrib.js';
import { setnotworn, setworn } from './worn.js';
import { oname } from './do_name.js';
import { o_unleash } from './apply.js';
import { W_WEP, W_SWAPWEP, W_QUIVER, ONAME_SKIP_INVUPD } from './const.js';
import { food_disappears } from './eat.js';
import { maybe_reset_pick } from './lock.js';
import { costly_spot, shop_keeper, inside_shop, inhishop, next_shkp, onbill,
         same_price } from './shk.js';
import { add_to_billobjs, oid_price_adjustment } from './shk.js';
import {
    tty_create_nhwindow, tty_start_menu, tty_add_menu, tty_end_menu,
    tty_select_menu, tty_message_menu, tty_yn_function, tty_display_nhwindow,
    tty_putstr, tty_destroy_nhwindow, add_menu_str,
} from './wintty.js';
import { Blind, Hallucination } from './youprop.js';
/* display_minventory() */
import { MINV_ALL as MINV_ALL_IV, MINV_PICKMASK as MINV_PICKMASK_IV,
         INCLUDE_HERO as INCLUDE_HERO_IV, engulfing_u as engulfing_u_iv } from './const.js';
import { s_suffix as s_suffix_iv } from './hacklib.js';
import { noit_Monnam as noit_Monnam_iv, mon_nam } from './do_name.js';
import { mbodypart } from './insight.js';
import { STOMACH } from './const.js';
import { allow_all as allow_all_iv } from './pickup.js';
import { mons as mons_iv } from './monsters.js';
import { discover_object as discover_object_iv,
    observe_object,
         observe_object as observe_object_iv } from './o_init.js';
import { discover_artifact } from './artifact.js';
import { ice_descr as ice_descr_iv } from './pager.js';
import { yname as yname_iv } from './objnam.js';
import { livelog_printf as livelog_printf_iv } from './display.js';
import { LL_CONDUCT as LL_CONDUCT_IV } from './const.js';
import { not_fully_identified as not_fully_identified_iv } from './objnam.js';
import { query_objlist as query_objlist_iv } from './pickup.js';
import { sortloot as sortloot_pk } from './pickup.js';
/* ggetobj(), askchain() */
import { allow_category as allow_category_gg,
    query_objlist,
         add_valid_menu_class as add_valid_menu_class_gg,
         menu_class_present as menu_class_present_gg,
         count_justpicked as count_justpicked_gg, safe_qbuf as safe_qbuf_gg,
         container_gone as container_gone_gg } from './pickup.js';
import { bypass_obj as bypass_obj_gg, bypass_objlist as bypass_objlist_gg,
         clear_bypasses as clear_bypasses_gg } from './worn.js';
import { def_char_to_objclass as def_char_to_objclass_gg } from './drawing.js';
import { tty_getlin as tty_getlin_gg,
    tty_putmsghistory, tty_clear_nhwindow,
         tty_yn_function as tty_yn_function_gg } from './wintty.js';
import { unsplitobj as unsplitobj_gg, level_objects_at } from './mkobj.js';
import { highc as highc_gg } from './hacklib.js';
import { ARMOR_CLASS as ARMOR_CLASS_GG,                   TOOL_CLASS as TOOL_CLASS_GG, COIN_CLASS as COIN_CLASS_GG,
    WEAPON_CLASS as WEAPON_CLASS_GG, RING_CLASS as RING_CLASS_GG, AMULET_CLASS as AMULET_CLASS_GG,
         MAXOCLASSES as MAXOCLASSES_GG } from './objects.js';
import { SORTLOOT_INVLET as SORTLOOT_INVLET_GG, ALL_FINISHED as ALL_FINISHED_GG,
         BUC_BLESSED as BUC_BLESSED_GG, BUC_UNCURSED as BUC_UNCURSED_GG,
         BUC_CURSED as BUC_CURSED_GG, BUC_UNKNOWN as BUC_UNKNOWN_GG } from './const.js';
import { SORTLOOT_INUSE } from './const.js';
import { touch_petrifies } from './mondata.js';
import { SIGNAL_NOMENU, SIGNAL_ESCAPE, USE_INVLET,
         INVORDER_SORT, PICK_ANY, thats_enough_tries,
         MENU_TRADITIONAL as MENU_TRADITIONAL_IV, MENU_FULL as MENU_FULL_IV,
         HALLUC as HALLUC_IV, HALLUC_RES as HALLUC_RES_IV } from './const.js';
import { inv_cnt as inv_cnt_iv } from './hack.js';
import { ECMD_CANCEL as ECMD_CANCEL_IV, ECMD_FAIL as ECMD_FAIL_IV } from './const.js';
import { ECMD_TIME as ECMD_TIME_IV, ICE as ICE_IV, is_pit as is_pit_iv,
         Is_airlevel as Is_airlevel_iv,
         Is_waterlevel as Is_waterlevel_iv } from './const.js';
import { can_reach_floor as can_reach_floor_iv } from './engrave.js';
import { surface as surface_iv } from './iactions.js';
import { DRAWBRIDGE_UP as DRAWBRIDGE_UP_IV } from './const.js';
import { query_category as query_category_iv } from './pickup.js';
import { force_decor as force_decor_iv } from './pickup.js';
import { doinvbill as doinvbill_iv } from './shk.js';
import { mungspaces as mungspaces_iv } from './hacklib.js';
import { MENU_PARTIAL as MENU_PARTIAL_IV, UNPAID_TYPES as UNPAID_TYPES_IV,
         BILLED_TYPES as BILLED_TYPES_IV, BUC_UNKNOWN as BUC_UNKNOWN_IV,
         JUSTPICKED as JUSTPICKED_IV,
         INCLUDE_VENOM as INCLUDE_VENOM_IV } from './const.js';
import { shopper_financial_report as shopper_financial_report_iv } from './shk.js';
import { unpunish } from './read.js';
import { throwing_weapon } from './dothrow.js';
import { wait_synch } from './end.js';
import { learn_egg_type } from './polyself.js';
/* feel_cockatrice() */
import { corpse_xname } from './objnam.js';
import { killer_xname } from './mthrowu.js';
import { instapetrify } from './trap.js';
import { poly_when_stoned } from './mondata.js';
import { CXN_PFX_THE, CXN_ARTICLE as CXN_ARTICLE_IV } from './const.js';
import { hliquid } from './potion.js';
import { is_drawbridge_wall } from './dbridge.js';
import { is_ice } from './dig.js';
import { readchar } from './cmd.js';
import { cmdq_pop, cmdq_remember } from './cmdq.js';
import { is_pool_or_lava } from './hack.js';
import { impossible_async } from './display.js';
import { is_plural, pair_of } from './wield.js';
import { doname_with_cgender, doname_with_price_and_cgender, xname, distant_name } from './objnam.js';
import { simpleonames } from './iactions.js';
import { defer_async } from './artifact.js';
import { Underwater } from './youprop.js';
import { def_char_to_objclass } from './drawing.js';
import { s_suffix } from './hacklib.js';
import { dungeon_display_name } from './ext_events.js';
/* display_minventory() */
/* ggetobj(), askchain() */
/* feel_cockatrice() */

const invlet_basic = 52;
const GOLD_SYM = '$';
const NOINVSYM = '#';
const CONTAINED_SYM = '>';
const HANDS_SYM = '-';
/* C ref: cmd.c quitchars[] */
const quitchars = " \r\n\x1b";

// C ref: flag.h flags.invlet_constant (default on; options are not
// parsed for it yet)
function invlet_constant() {
    return game.flags?.invlet_constant ?? true;
}

// C ref: invent.c assigninvlet()
export function assigninvlet(otmp) {
    const inuse = new Array(invlet_basic).fill(false);
    let i;

    /* there should be at most one of these in inventory... */
    if (otmp.oclass === O.COIN_CLASS) {
        otmp.invlet = GOLD_SYM;
        return;
    }

    for (let obj = game.invent; obj; obj = obj.nobj)
        if (obj !== otmp) {
            const c = obj.invlet || '';
            if (c >= 'a' && c <= 'z')
                inuse[c.charCodeAt(0) - 97] = true;
            else if (c >= 'A' && c <= 'Z')
                inuse[c.charCodeAt(0) - 65 + 26] = true;
            if (c && c === otmp.invlet)
                otmp.invlet = 0;
        }
    const c = otmp.invlet || '';
    if (c && ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')))
        return;
    for (i = game.lastinvnr + 1; i !== game.lastinvnr; i++) {
        if (i === invlet_basic) {
            i = -1;
            continue;
        }
        if (!inuse[i])
            break;
    }
    otmp.invlet = inuse[i] ? NOINVSYM
        : (i < 26) ? String.fromCharCode(97 + i)
        : String.fromCharCode(65 + i - 26);
    game.lastinvnr = i;
}

/* note: assumes ASCII; toggling a bit puts lowercase in front of uppercase */
function inv_rank(o) {
    return (o.invlet ? String(o.invlet).charCodeAt(0) : 0) ^ 0o40;
}

// C ref: invent.c reorder_invent()
/* sort the inventory; used by addinv() and doorganize() */
export function reorder_invent() {
    let otmp, prev, next;
    let need_more_sorting;

    do {
        need_more_sorting = false;
        for (otmp = game.invent, prev = null; otmp; ) {
            next = otmp.nobj;
            if (next && inv_rank(next) < inv_rank(otmp)) {
                need_more_sorting = true;
                if (prev)
                    prev.nobj = next;
                else
                    game.invent = next;
                otmp.nobj = next.nobj;
                next.nobj = otmp;
                prev = next;
            } else {
                prev = otmp;
                otmp = next;
            }
        }
    } while (need_more_sorting);
}

// C ref: invent.c obj_to_let()
function obj_to_let(obj) {
    if (!invlet_constant()) {
        obj.invlet = NOINVSYM;
        reassign();
    }
    return obj.invlet;
}

// C ref: invent.c prinv()
/*
 * Print the indicated quantity of the given object.  If quan == 0L then use
 * the current quantity.
 */
export async function prinv(prefix, obj, quan) {
    const total_of = (quan && (quan < obj.quan));
    let totalbuf = '';

    if (!prefix)
        prefix = "";

    if (total_of)
        totalbuf = ` (${obj.quan} in total).`;
    await pline(`${prefix}${prefix ? " " : ""}`
                + xprname(obj, null, obj_to_let(obj), !total_of, 0, quan)
                + (game.flags?.verbose ? totalbuf : ""));
}

// C ref: invent.c xprname()
export function xprname(obj, txt, let_, dot, cost, quan) {
    const use_invlet = (invlet_constant() && obj != null
                        && let_ !== CONTAINED_SYM && let_ !== HANDS_SYM);
    let savequan = 0;
    let suffix;

    if (quan && obj) {
        savequan = obj.quan;
        obj.quan = quan;
    }
    if (!txt)
        txt = doname(obj);

    let txtwidth = 0; /* "%c - %.*s%s", or "%c - %-45.*s%s" for costs */
    if (cost !== 0 || let_ === '*') {
        const menu_tab_sep = !!game.iflags?.menu_tab_sep;
        /* if dot is true, we're doing Iu, otherwise Ix */
        if (dot && use_invlet)
            let_ = obj.invlet;
        suffix = `${menu_tab_sep ? '\t' : ' '}${String(cost).padStart(6)} ${
            currency(cost).slice(0, 50)}`;
        if (!menu_tab_sep)
            txtwidth = 45;
    } else {
        /* ordinary inventory display or pickup message */
        if (use_invlet)
            let_ = obj.invlet;
        suffix = dot ? "." : "";
    }
    const li = `${let_} - ${txt.padEnd(txtwidth)}${suffix}`; /* Sprintf(li, fmt, ...) */

    if (savequan)
        obj.quan = savequan;

    return li;
}

// C ref: invent.c names[] -- conversion from a class to a string for
// printing; this must match the object class order
const names = [
    null, "Illegal objects", "Weapons", "Armor", "Rings", "Amulets", "Tools",
    "Comestibles", "Potions", "Scrolls", "Spellbooks", "Wands", "Coins",
    "Gems/Stones", "Boulders/Statues", "Iron balls", "Chains", "Venoms",
];
const oth_symbols = CONTAINED_SYM;
const oth_names = ["Bagged/Boxed items"];

// C ref: options.c def_inv_order[]
export const def_inv_order = [
    O.COIN_CLASS, O.AMULET_CLASS, O.WEAPON_CLASS, O.ARMOR_CLASS,
    O.FOOD_CLASS, O.SCROLL_CLASS, O.SPBOOK_CLASS, O.POTION_CLASS,
    O.RING_CLASS, O.WAND_CLASS, O.TOOL_CLASS, O.GEM_CLASS, O.ROCK_CLASS,
    O.BALL_CLASS, O.CHAIN_CLASS,
];

// C ref: flag.h flags.inv_order -- the packorder option
export function inv_order() {
    return game.flags.inv_order || def_inv_order;
}

// C ref: invent.c let_to_name()
const INVBUF_SYMPADDING = 8; /* arbitrary */
export function let_to_name(let_, unpaid, showsym) {
    const oclass = (typeof let_ === 'number' && let_ >= 1
                    && let_ < O.MAXOCLASSES) ? let_ : 0;
    let class_name, pos;

    if (oclass)
        class_name = names[oclass];
    else if ((pos = oth_symbols.indexOf(let_)) >= 0)
        class_name = oth_names[pos];
    else
        class_name = names[O.ILLOBJ_CLASS];

    const invbuf = unpaid ? `Unpaid ${class_name}` : class_name;
    if (oclass && showsym)
        return `${invbuf}${"".padEnd(INVBUF_SYMPADDING - 1 - class_name.length)}  ('${
            def_oc_syms[oclass]}')`;
    return invbuf;
}

// C ref: windows.c add_menu_heading()
// C ref: invent.c invlet_index()
export function invlet_index(ilet) {
    const i = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz".indexOf(ilet || ' ');

    return i < 0 ? invlet_basic : i;
}

/* the objects from obj to the end of its obj->nobj chain; a floor object's
   chain is fobj, which is game.level.objects here */
export function nobj_chain(obj) {
    if (obj?.where === 'OBJ_FLOOR')
        return game.level.objects.slice(game.level.objects.indexOf(obj));
    const list = [];
    for (; obj; obj = obj.nobj)
        list.push(obj);
    return list;
}

// C ref: invent.c check_for_puzzling_nonmerge()
/* mark the puzzling items: corpses of one species which differ in gender */
export function check_for_puzzling_nonmerge(objchn) {
    const mnums = new Array(invlet_basic + 1).fill(0),
          gndr = new Array(invlet_basic + 1).fill(0);
    let puzzling_cnt = 0, at_least_one = false;

    game.puzzling_criteria = 0;
    game.puzzling_ilets = new Array(invlet_basic + 1).fill(0);

    for (const obj of objchn) {
        if (obj.otyp === O.CORPSE && ismnum(obj.corpsenm)) {
            const idx = invlet_index(obj.invlet);

            if (idx < invlet_basic) {
                mnums[idx] = obj.corpsenm;
                gndr[idx] = (obj.spe & CORPSTAT_MALE) ? CORPSTAT_MALE
                                                      : CORPSTAT_FEMALE;
                at_least_one = true;
            }
        }
    }
    if (at_least_one) {
        for (let i = 0; i < invlet_basic; ++i) {
            for (let k = i + 1; k < invlet_basic; ++k) {
                if (mnums[k] === mnums[i] && gndr[k] !== gndr[i]) {
                    ++puzzling_cnt;
                    game.puzzling_ilets[i] = game.puzzling_ilets[k] = 1;
                }
            }
        }
        if (puzzling_cnt)
            game.puzzling_criteria = 411;
    }
    return puzzling_cnt;
}

export function add_menu_heading(tmpwin, buf) {
    let attr = game.iflags?.menu_headings?.attr ?? ATR_INVERSE,
        color = game.iflags?.menu_headings?.color ?? NO_COLOR;

    /* suppress highlighting during end-of-game disclosure */
    if (game.program_state?.gameover) {
        attr = ATR_NONE;
        color = NO_COLOR;
    }

    tty_add_menu(tmpwin, null, 0, '', '', attr, color,
                 buf, MENU_ITEMFLAGS_SKIPMENUCOLORS);
}

// C ref: sortloot.c sortloot_cmp() -- the inventory letter key for
// SORTLOOT_INVLET
function sortloot_invlet_key(c) {
    if (c >= 'a' && c <= 'z')
        return c.charCodeAt(0) - 97 + 2;
    if (c >= 'A' && c <= 'Z')
        return c.charCodeAt(0) - 65 + 2 + 26;
    if (c === GOLD_SYM)
        return 1;
    return 1 + 52 + 1; /* '#' and anything else go last */
}

// C ref: sortloot.c sortloot() -- inventory with SORTLOOT_INVLET (plus
// SORTLOOT_PACK for flags.sortpack) and no filter
function sortloot_invent(sortpack) {
    const list = [];
    for (let o = game.invent; o; o = o.nobj)
        list.push({ obj: o, indx: list.length,
                    orderclass: sortpack ? inv_order().indexOf(o.oclass) + 1 : 0 });
    /* loot_classify(), for each item once two are compared by class:
       xname() observes it too, but the menu's symbol needs it sooner */
    if (sortpack && list.length > 1 && !Blind())
        for (const { obj } of list)
            observe_object(obj);
    list.sort((a, b) => {
        if (sortpack && a.orderclass !== b.orderclass)
            return a.orderclass - b.orderclass;
        const k = sortloot_invlet_key(a.obj.invlet) - sortloot_invlet_key(b.obj.invlet);
        if (k)
            return k;
        return a.indx - b.indx; /* never equal */
    });
    return list;
}

// C ref: invent.c display_pickinv() -- internal function used by
// display_inventory and getobj that can display inventory and return a
// count as well as a letter (wizard identify only when everything is
// identified already; no perm_invent, no in-use-only listing)
async function display_pickinv(lets, /* non-compacted list of invlet values */
                               xtra_choice, /* non-object "bare hands" or "fingers" */
                               query, /* optional; prompt string for menu */
                               allowxtra, /* hands are allowed (maybe alternate) choice */
                               want_reply, /* True: select an item, False: just display */
                               out_cnt) /* optional; count player entered when selecting an item */ {
    let n, classcount;
    let ret;
    const clr = NO_COLOR;
    let sortpack = game.flags?.sortpack ?? true;
    const usextra = !!(xtra_choice && allowxtra);

    if (lets && !lets.length)
        lets = null; /* simplify tests: (lets) instead of (lets && *lets) */

    const wizid = !!(game.flags?.debug && game.iflags?.override_ID);

    /* partial inventory in perm_invent setting; don't operate on
       full inventory window, use an alternate one instead; create
       the first time needed and keep it for re-use as needed later */
    if (game.cached_pickinv_win == null || game.cached_pickinv_win === WIN_ERR)
        game.cached_pickinv_win = tty_create_nhwindow(NHW_MENU);
    const win = game.cached_pickinv_win;
    const inuse_only = (game.flags?.sortloot === 'i');

    n = lets ? lets.length
             : !game.invent ? 0 : !game.invent.nobj ? 1 : 2;
    /* for xtra_choice, there's another 'item' not included in initial 'n';
       for !lets (full invent) and for override_ID (wizard mode identify),
       skip message_menu handling of single item even if item count was 1 */
    if (usextra || (n === 1 && (!lets || wizid)))
        ++n;
    if (n === 0) {
        await pline("Not carrying anything.");
        return '\0';
    }
    /* oxymoron? temporarily assign permanent inventory letters */
    if (!invlet_constant())
        reassign();

    if (n === 1 && !game.iflags?.force_invmenu && !game.iflags?.menu_requested) {
        /* when only one item of interest, use pline instead of menus;
           we actually use a fake message-line menu in order to allow
           the user to perform selection at the --More-- prompt for tty */
        ret = '\0';
        if (usextra) {
            ret = await tty_message_menu(HANDS_SYM, PICK_ONE,
                                         xprname(null, xtra_choice,
                                                 HANDS_SYM, true, 0, 0));
        } else {
            let otmp;
            for (otmp = game.invent; otmp; otmp = otmp.nobj)
                if (!lets || otmp.invlet === lets[0])
                    break;
            if (otmp)
                ret = await tty_message_menu(otmp.invlet,
                                             want_reply ? PICK_ONE : PICK_NONE,
                                             xprname(otmp, null, lets[0],
                                                     true, 0, 0));
        }
        if (out_cnt)
            out_cnt.v = -1; /* select all */
        return ret;
    }

    let sortedinvent;
    let inuse_fakeobj = null;
    let inusecount = 0, prevorderclass = 0;
    if (inuse_only) {
        /* flags.sortpack = FALSE; sortflags = SORTLOOT_INUSE (override);
           filter = is_inuse */
        sortpack = false;
        if (!game.uwep) {
            /*
             * inuse_only and not wielding anything: insert "bare hands"
             * into primary weapon slot.  Unlike adding an extra menu
             * entry for 'xtra_choice' at top of menu, we need an object
             * in invent for it to be sorted into desired position.
             * It will need custom formatting below.
             */
            inuse_fakeobj = { otyp: 0, oclass: 0, /* STRANGE_OBJECT, ILLOBJ_CLASS */
                              invlet: HANDS_SYM, /* '-' */
                              owornmask: W_WEP, /* inuse_classify needs this */
                              where: 'OBJ_INVENT', /* is_inuse filter needs this */
                              nobj: game.invent };
        }
        const olist = [];
        for (let o = inuse_fakeobj || game.invent; o; o = o.nobj)
            olist.push(o);
        sortedinvent = sortloot_pk(olist, SORTLOOT_INUSE, false, is_inuse);
        /* inuse_only: if we inserted bare hands as a fake weapon, remove
           them (they were never linked into invent here); if
           inuse_fakeobj is the only thing present in sortedinvent, get
           rid of it in order to produce "not using any items" */
        if (inuse_fakeobj && sortedinvent.length === 1
            && sortedinvent[0].obj === inuse_fakeobj)
            sortedinvent = [];
    } else if (game.flags?.sortloot === 'f') {
        sortedinvent = sortloot_pk(nobj_chain(game.invent),
                                   SORTLOOT_LOOT | (sortpack ? SORTLOOT_PACK : 0),
                                   false, null);
    } else {
        sortedinvent = sortloot_invent(sortpack);
    }
    const puzzling_count = check_for_puzzling_nonmerge(nobj_chain(game.invent));
    tty_start_menu(win, MENU_BEHAVE_STANDARD);
    const wizid_fakeobj = { wizid_fakeobj: true }; /* struct obj wizid_fakeobj */
    if (wizid) {
        let prompt;
        const unid_cnt = count_unidentified(game.invent);

        prompt = "Debug Identify"; /* 'title' rather than 'prompt' */
        if (unid_cnt)
            prompt += ` -- unidentified or partially identified item${unid_cnt !== 1 ? "s" : ""}`;
        add_menu_str(win, prompt);
        if (!unid_cnt) {
            add_menu_str(win,
                         "(all items are permanently identified already)");
        } else {
            prompt = `select ${(unid_cnt === 1) ? "it" : "any or all of them"} to permanently identify`;
            /* wiz_identify stuffed the wiz_identify command character (^I)
               into iflags.override_ID for our use as an accelerator;
               it could be ambiguous if player has assigned a letter to
               the #wizidentify command, so include it as a group accelerator
               but use '_' as the primary selector */
            if (unid_cnt > 1)
                prompt += ` (${visctrl(game.iflags.override_ID)} for all)`;
            tty_add_menu(win, null, wizid_fakeobj, '_',
                         String.fromCharCode(game.iflags.override_ID), ATR_NONE, clr, prompt, MENU_ITEMFLAGS_SKIPINVERT);
        }
    } else if (usextra) {
        if (sortpack)
            add_menu_heading(win, "Miscellaneous");
        tty_add_menu(win, null, HANDS_SYM, HANDS_SYM, '', ATR_NONE, clr,
                     xtra_choice, MENU_ITEMFLAGS_NONE);
    }

    let invlet = 0;
    for (;;) { /* nextclass: */
        classcount = 0;
        for (const srtinv of sortedinvent) {
            const otmp = srtinv.obj;
            /* for showing a set of specific letters, skip ones not in the set */
            if (lets && !lets.includes(otmp.invlet))
                continue;
            if (!sortpack || otmp.oclass === (inv_order()[invlet] ?? O.VENOM_CLASS)) {
                if (wizid && !not_fully_identified_iv(otmp))
                    continue;
                if (inuse_only) {
                    /* for inuse-only, start with an extra header */
                    if (!inusecount++)
                        add_menu_heading(win, "Inventory in use");
                }
                /* maybe insert a class header */
                if (inuse_only ? (srtinv.orderclass !== prevorderclass)
                               : (sortpack && !classcount)) {
                    const withsym = (want_reply && game.iflags?.menu_head_objsym);
                    const class_header = inuse_only
                        ? inuse_header(srtinv.orderclass)
                        : let_to_name(inv_order()[invlet] ?? O.VENOM_CLASS, false, withsym);

                    add_menu_heading(win, class_header);
                    classcount++;
                    prevorderclass = srtinv.orderclass;
                }
                const ilet = otmp.invlet;
                /* any.a_obj = otmp (wizid) or any.a_char = ilet */
                if (otmp === inuse_fakeobj) {
                    /* fake item to format as "bare|gloved hands" */
                    const formattedobj = makeplural(body_part(HAND));
                    const barehands = `${game.uarmg ? "gloved" : "bare"} ${formattedobj} (no weapon)`;
                    tty_add_menu(win, null, ilet, ilet, '',
                                 ATR_NONE, clr, barehands, MENU_ITEMFLAGS_NONE);
                } else {
                    /* normal inventory item */
                    const tmpglyph = obj_to_glyph(otmp, rn2_on_display_rng);
                    tty_add_menu(win, menu_glyphinfo(tmpglyph),
                                 wizid ? otmp : ilet, ilet,
                                 wizid ? def_oc_syms[otmp.oclass] : '',
                                 ATR_NONE, clr, !puzzling_count ? doname(otmp)
                                                : doname_with_cgender(otmp),
                                 MENU_ITEMFLAGS_NONE);
                }
            }
        }
        if (!sortpack)
            break;
        if (++invlet < inv_order().length)
            continue;
        if (invlet > inv_order().length)
            break; /* venom has been done */
        /* venom_inv: one more pass, for a class that isn't in inv_order */
    }
    /* default for force_invmenu is a menu listing likely candidates;
       add '*' for 'list all' as an extra choice unless the menu already
       includes everything; when reissuing the menu after player has
       picked '*', add '?' for 'list likely candidates' to reverse that */
    if (game.iflags.force_invmenu && want_reply) {
        const list_all = (allowxtra && !usextra)
                         || (lets && lets.length < inv_cnt_iv(true));
        if (list_all || !lets) {
            const ch = list_all ? '*' : '?';
            add_menu_heading(win, "Special");
            tty_add_menu(win, null, ch, ch, 0, ATR_NONE, NO_COLOR,
                         list_all ? "(list everything)" : "(list likely candidates)",
                         MENU_ITEMFLAGS_NONE);
        }
    }

    tty_end_menu(win, (query && query[0]) ? query : null);
    const res = await tty_select_menu(win, wizid ? PICK_ANY
                                           : want_reply ? PICK_ONE : PICK_NONE);
    n = res.n;
    if (n > 0 && wizid) {
        let all_id = false;

        /* identifying items will update perm_invent, calling this
           routine recursively, and we don't want the nested call
           to filter on unID'd items */
        game.iflags.override_ID = 0;
        ret = '\0';
        for (let i = 0; i < n; ++i) {
            const otmp = res.selected[i].item;
            if (otmp === wizid_fakeobj) {
                await identify_pack(0, false);
                /* identify_pack() performs update_inventory() */
                all_id = true;
                break;
            } else {
                if (not_fully_identified_iv(otmp))
                    await identify(otmp);
                /* identify() does not perform update_inventory() */
            }
        }
        /* if (!all_id) update_inventory(): no perm_invent */
        void all_id;
    } else if (n > 0) {
        ret = res.selected[0].item;
        if (out_cnt)
            out_cnt.v = res.selected[0].count;
    } else
        ret = !n ? '\0' : '\x1b'; /* cancelled */
    return ret;
}

// C ref: invent.c display_inventory() -- the command queue is not ported
export async function display_inventory(lets, want_reply) {
    const cmdq = cmdq_pop();
    if (cmdq) {
        if (cmdq.typ === 'key')
            for (let otmp = game.invent; otmp; otmp = otmp.nobj)
                if (otmp.invlet === cmdq.key
                    && (!lets?.length || lets.includes(def_oc_syms[otmp.oclass])))
                    return otmp.invlet;
        /* cmdq not a key, or did not find the object, abort */
        game.cmdq = []; /* cmdq_clear(CQ_CANNED) */
        return '\0';
    }
    return await display_pickinv(lets, null, null, false, want_reply, null);
}

// C ref: invent.c freeinv_core()
export function freeinv_core(obj) {
    const u = game.u;

    if (obj.oclass === O.COIN_CLASS) {
        game.disp_botl = true;
        return;
    } else if (obj.otyp === O.AMULET_OF_YENDOR) {
        if (!u.uhave.amulet)
            defer_async(() => impossible_async("don't have amulet?"));
        u.uhave.amulet = 0;
    } else if (obj.otyp === O.CANDELABRUM_OF_INVOCATION) {
        if (!u.uhave.menorah)
            defer_async(() => impossible_async("don't have candelabrum?"));
        u.uhave.menorah = 0;
    } else if (obj.otyp === O.BELL_OF_OPENING) {
        if (!u.uhave.bell)
            defer_async(() => impossible_async("don't have silver bell?"));
        u.uhave.bell = 0;
    } else if (obj.otyp === O.SPE_BOOK_OF_THE_DEAD) {
        if (!u.uhave.book)
            defer_async(() => impossible_async("don't have the book?"));
        u.uhave.book = 0;
    } else if (obj.oartifact) {
        if (is_quest_artifact(obj)) {
            if (!u.uhave.questart)
                defer_async(() => impossible_async("don't have quest artifact?"));
            u.uhave.questart = 0;
        }
        set_artifact_intrinsic_sync(obj, 0, W_ART);
    }

    if (obj.otyp === O.LOADSTONE) {
        curse(obj);
    } else if (confers_luck(obj)) {
        set_moreluck();
        game.disp_botl = true;
    } else if (obj.otyp === O.FIGURINE && obj.timed) {
        stop_timer(FIG_TRANSFORM, obj_to_any(obj));
    }

    if (game.context?.tin?.tin === obj) {
        game.context.tin.tin = null;
        game.context.tin.o_id = 0;
    }
}

// C ref: invent.c freeinv() -- remove an object from the hero's inventory
export function freeinv(obj) {
    /* extract_nobj(obj, &gi.invent) */
    let prev = null;
    for (let o = game.invent; o; prev = o, o = o.nobj) {
        if (o === obj) {
            if (prev) prev.nobj = o.nobj;
            else game.invent = o.nobj;
            break;
        }
    }
    obj.nobj = null;
    obj.where = 'OBJ_FREE';
    obj.pickup_prev = 0;
    freeinv_core(obj);
    /* update_inventory(): no perm_invent */
}

// C ref: invent.c addinv_core1()
/*
 * Adjust hero intrinsics as if this object was being added to the hero's
 * inventory.  Called _before_ the object has been added to the hero's
 * inventory.
 */
export async function addinv_core1(obj) {
    const u = game.u;

    if (obj.oclass === O.COIN_CLASS) {
        game.disp_botl = true;
    } else if (obj.otyp === O.AMULET_OF_YENDOR) {
        if (u.uhave.amulet)
            await impossible_async('already have amulet?');
        u.uhave.amulet = 1;
        record_achievement(ACH_AMUL);
    } else if (obj.otyp === O.CANDELABRUM_OF_INVOCATION) {
        if (u.uhave.menorah)
            await impossible_async('already have candelabrum?');
        u.uhave.menorah = 1;
        record_achievement(ACH_CNDL);
    } else if (obj.otyp === O.BELL_OF_OPENING) {
        if (u.uhave.bell)
            await impossible_async('already have silver bell?');
        u.uhave.bell = 1;
        record_achievement(ACH_BELL);
    } else if (obj.otyp === O.SPE_BOOK_OF_THE_DEAD) {
        if (u.uhave.book)
            await impossible_async('already have the book?');
        u.uhave.book = 1;
        record_achievement(ACH_BOOK);
    } else if (obj.oartifact) {
        if (is_quest_artifact(obj)) {
            if (u.uhave.questart)
                await impossible_async('already have quest artifact?');
            u.uhave.questart = 1;
            await artitouch(obj);
        }
        await set_artifact_intrinsic(obj, 1, W_ART);
    }

    /* "special achievements"; revealed in end of game disclosure and
       dumplog, originally just recorded in XLOGFILE */
    const achieveo = game.context?.achieveo;
    if (achieveo && obj.o_id === achieveo.mines_prize_oid) { /* is_mines_prize() */
        record_achievement(ACH_MINE_PRIZE);
        achieveo.mines_prize_oid = 0; /* done w/ luckstone o_id */
        obj.nomerge = 0; /* was set in create_object(sp_lev.c) */
    } else if (achieveo && obj.o_id === achieveo.soko_prize_oid) { /* is_soko_prize() */
        record_achievement(ACH_SOKO_PRIZE);
        achieveo.soko_prize_oid = 0; /* done w/ bag/amulet o_id */
        obj.nomerge = 0; /* (got set in sp_lev.c) */
    }
}

// C ref: invent.c addinv_core2()
/*
 * Adjust hero intrinsics (and perform other side effects) as if this
 * object was being added to the hero's inventory.  Called _after_ the
 * object has been added to the hero's inventory.
 */
export async function addinv_core2(obj) {
    if (confers_luck(obj)) {
        /* new luckstone must be in inventory by this point
           for correct calculation */
        set_moreluck();
    }

    /* Archeologists can decipher the writing on a scroll label to work out
       what they are (exception: unlabeled scrolls don't have a label to
       decipher) */
    if (inv_Role_if(M.PM_ARCHEOLOGIST) && obj.oclass === O.SCROLL_CLASS
        && obj.otyp !== O.SCR_BLANK_PAPER && !Blind()
        && !objects[obj.otyp].oc_name_known) {
        observe_object_iv(obj, Hallucination());
        await pline(`You decipher the label on ${yname_iv(obj)}.`);
        discover_object_iv(obj.otyp, true, true, true); /* makeknown() */

        /* conduct: this is avoidable via not picking up / wishing for
           scrolls */
        if (!game.u.uconduct.literate++)
            livelog_printf_iv(LL_CONDUCT_IV,
                              "became literate by deciphering a scroll label");
    }
}

// C ref: invent.c addinv_core0()
/*
 * Add obj to the hero's inventory.  Make sure the object is "free".
 * Adjust hero attributes as necessary.
 */
async function addinv_core0(obj, other_obj, update_perm_invent) {
    let otmp, prev;

    if (obj.where !== 'OBJ_FREE')
        throw new Error('addinv: obj not free');
    if (obj.how_lost === LOST_EXPLODING)
        return null;

    /* normally addtobill() clears no_charge when items in a shop are
       picked up, but won't do so if the shop has become untended */
    obj.no_charge = 0; /* should not be set in hero's invent */
    if (obj.cobj && obj.cobj.length) /* Has_contents(obj) */
        picked_container(obj); /* clear no_charge */
    const obj_was_thrown = (obj.how_lost === LOST_THROWN);
    obj.how_lost = LOST_NONE;

    if (game.loot_reset_justpicked) {
        game.loot_reset_justpicked = false;
        reset_justpicked(game.invent);
    }

    await addinv_core1(obj); /* handle most side effects of carrying obj */

    added: {
        /* for addinv_before(); if something has been removed and is now
           being reinserted, try to put it in the same place instead of
           merging or placing at end */
        if (other_obj) {
            for (otmp = game.invent; otmp; otmp = otmp.nobj) {
                if (otmp.nobj === other_obj) {
                    obj.nobj = other_obj;
                    otmp.nobj = obj;
                    obj.where = 'OBJ_INVENT';
                    break added;
                }
            }
        }

        /* merge with quiver in preference to any other inventory slot
           in case quiver and wielded weapon are both eligible; adding
           extra to quivered stack is more useful than to wielded one */
        if (game.uquiver) {
            const r = { otmp: game.uquiver, obj };
            if (merged(r)) {
                if (r.learned) /* merged()'s message */
                    await pline("You learn more about your items by comparing them.");
                game.uquiver = r.otmp;
                obj = game.uquiver;
                break added;
            }
        }
        /* merge if possible; find end of chain in the process */
        for (prev = null, otmp = game.invent; otmp; prev = otmp, otmp = otmp.nobj) {
            const r = { otmp, obj };
            if (merged(r)) {
                if (r.learned) /* merged()'s message */
                    await pline("You learn more about your items by comparing them.");
                obj = r.otmp;
                break added;
            }
        }
        /* didn't merge, so insert into chain */
        assigninvlet(obj);
        if (invlet_constant() || !prev) {
            obj.nobj = game.invent; /* insert at beginning */
            game.invent = obj;
            if (invlet_constant())
                reorder_invent();
        } else {
            prev.nobj = obj; /* insert at end */
            obj.nobj = null;
        }
        obj.where = 'OBJ_INVENT';

        /* fill empty quiver if obj was thrown */
        if (obj_was_thrown && game.flags?.pickup_thrown && !game.uquiver
            && obj.oartifact !== ART_MJOLLNIR && obj.otyp !== O.AKLYS
            && (throwing_weapon(obj) || is_ammo(obj)))
            setuqwep(obj);
    }
    /* added: */
    obj.pickup_prev = 1;
    await addinv_core2(obj); /* handle extrinsics conferred by carrying obj */
    carry_obj_effects(obj); /* carrying affects the obj */
    if (update_perm_invent) {
        /* update_inventory(): no perm_invent window */
    }
    return obj;
}

// C ref: invent.c addinv() -- add obj to the hero's inventory in the
// default fashion
export async function addinv(obj) {
    return await addinv_core0(obj, null, true);
}

// C ref: invent.c addinv_before()
/* add obj to the hero's inventory by inserting in front of a specific item */
export async function addinv_before(obj, other_obj) {
    /* if 'other_obj' is present this will implicitly be 'nomerge' */
    return await addinv_core0(obj, other_obj, true);
}

// C ref: invent.c addinv_nomerge()
/* add obj to the hero's inventory by inserting in alphabetical order */
export async function addinv_nomerge(obj) {
    const save_nomerge = obj.nomerge;

    obj.nomerge = 1;
    const result = await addinv(obj);
    obj.nomerge = save_nomerge;
    return result;
}

// C ref: invent.c useupall()
/* used up all of an inventory item */
export function useupall(obj) {
    setnotworn(obj);
    freeinv(obj);
    obfree(obj, null); /* deletes contents also */
}

// C ref: invent.c useup()
/* an item in inventory is going away after being used */
export function useup(obj) {
    /* Note:  This works correctly for containers because they (containers)
       don't merge. */
    if (obj.quan > 1) {
        obj.in_use = 0; /* no longer in use */
        obj.quan--;
        obj.owt = weight(obj);
        /* update_inventory(): no perm_invent */
    } else {
        useupall(obj);
    }
}

/* C ref: shk.c onbill() -- in shk.js */

// C ref: shk.c delete_contents()
export function delete_contents(obj) {
    let curr;

    while ((curr = (obj.cobj && obj.cobj.length) ? obj.cobj[0] : null) !== null) {
        obj_extract_self(curr);
        obfree(curr, null);
    }
}

// C ref: shk.c obfree()
/* delete obj from the game; 'merge' is the stack it merged into, if any */
export function obfree(obj, merge) {
    if (obj.otyp === O.LEASH && obj.leashmon)
        o_unleash(obj);
    if (obj.oclass === O.FOOD_CLASS)
        food_disappears(obj);
    if (obj.oclass === O.SPBOOK_CLASS) {
        /* book_disappears(obj) */
        const ctx = game.context;
        if (ctx.spbook && obj === ctx.spbook.book) {
            ctx.spbook.book = null;
            ctx.spbook.o_id = 0;
        }
    }
    if (obj.cobj && obj.cobj.length) /* Has_contents(obj) */
        delete_contents(obj);
    if (O.Is_container(obj))
        maybe_reset_pick(obj);
    if (obj.otyp === O.BOULDER)
        obj.next_boulder = 0;

    let shkp = null;
    if (obj.unpaid) {
        /* look for a shopkeeper who owns this object */
        for (shkp = next_shkp(game.fmon, true); shkp;
             shkp = next_shkp(shkp.nmon, true))
            if (onbill(obj, shkp, true))
                break;
    }
    /* sanity check, in case obj is on bill but not marked 'unpaid' */
    if (!shkp)
        shkp = shop_keeper(game.u.ushops ? (game.u.ushops.charCodeAt(0) || 0) : 0);
    /*
     * Note:  `shkp = shop_keeper(*u.ushops)' used to be
     *    unconditional.  But obfree() is used all over
     *    the place, so making its behavior be dependent
     *    upon player location doesn't make much sense.
     */

    let bp, bpm;
    if ((bp = onbill(obj, shkp, false)) !== null) {
        if (!merge) {
            bp.useup = true;
            obj.unpaid = 0; /* only for doinvbill */
            /* for used up glob, put back original weight in case it gets
               formatted ('I x' or itemized billing) with 'wizweight' On */
            if (obj.globby && !obj.owt && obj.oextra?.omid) /* has_omid() */
                obj.owt = obj.oextra.omid; /* OMID(obj) */
            add_to_billobjs(obj);
            return;
        }
        bpm = onbill(merge, shkp, false);
        if (!bpm) {
            /* this used to be a rename */
            /* !merge already returned */
            impossible(`obfree: not on bill, otyp,where,quan,unpaid = (${
                obj.otyp},${obj.where},${obj.quan},${obj.unpaid ? 1 : 0}) (${
                merge.otyp},${merge.where},${merge.quan},${merge.unpaid ? 1 : 0})?`);
            return;
        } else {
            const eshkp = shkp.mextra.eshk;

            /* this was a merger */
            bpm.bquan += bp.bquan;
            eshkp.billct--;
            Object.assign(bp, eshkp.bill_p[eshkp.billct]); /* *bp = bill_p[billct] */
            eshkp.bill_p.length = eshkp.billct;
        }
    } else {
        /* not on bill; if the item is being merged away rather than
           just deleted and has a higher price adjustment than the stack
           being merged into, give the latter the former's obj->o_id so
           that the merged stack takes on higher price; matters if hero
           eventually buys them from a shop, but doesn't matter if hero
           owns them and intends to sell (unless he subsequently buys
           them back) or if no shopping activity ever involves them */
        if (merge && (oid_price_adjustment(obj, obj.o_id)
                      > oid_price_adjustment(merge, merge.o_id)))
            merge.o_id = obj.o_id;
    }
    if (obj.owornmask) {
        /* impossible("obfree: deleting worn obj (%d: %ld)", ...) */
        /* unfortunately at this point we don't know whether worn mask
           applied to hero or a monster or perhaps something bogus, so
           can't call remove_worn_item() to get <X>_off() side-effects */
        setnotworn(obj);
    }
    dealloc_obj(obj);
}

// C ref: invent.c carry_obj_effects()
/*
 * Some objects are affected by being carried.
 * Make those adjustments here. Called _after_ the object
 * has been added to the hero's or monster's inventory,
 * and after hero's intrinsics have been updated.
 */
export function carry_obj_effects(obj) {
    /* Cursed figurines can spontaneously transform when carried. */
    if (obj.otyp === O.FIGURINE) {
        if (obj.cursed && obj.corpsenm !== NON_PM
            && !dead_species(obj.corpsenm, true)) {
            attach_fig_transform_timeout(obj);
        }
    }
}

// C ref: invent.c nxtobj()
/* return the next object of the given type after obj in its list
   (the floor's nexthere chain when by_nexthere) */
export function nxtobj(obj, type, by_nexthere) {
    if (by_nexthere) {
        const pile = level_objects_at(obj.ox, obj.oy);
        return pile.find((o, i) => i > pile.indexOf(obj) && o.otyp === type) ?? null;
    }
    let otmp = obj; /* start with the object after this one */
    do {
        otmp = otmp.nobj;
        if (!otmp)
            break;
    } while (otmp.otyp !== type);

    return otmp || null;
}

// C ref: invent.c carrying()
/* return the first object of the given type in the hero's inventory */
export function carrying(type) {
    for (let otmp = game.invent; otmp; otmp = otmp.nobj)
        if (otmp.otyp === type)
            return otmp;
    return null;
}

// C ref: invent.c merge_choice()
/* scan a list of objects to see whether another object will merge with
   one of them; used in pickup.c when all 52 inventory slots are in use,
   to figure out whether another object could still be picked up */
export function merge_choice(objlist, obj) {
    if (!objlist) /* might be checking 'obj' against empty inventory */
        return null;
    if (obj.otyp === O.SCR_SCARE_MONSTER) /* punt on these */
        return null;
    /* if this is an item on the shop floor, the attributes it will
       have when carried are different from what they are now; prevent
       that from eliciting an incorrect result from mergable() */
    const save_nocharge = obj.no_charge;
    let shkp;
    if (objlist === game.invent && obj.where === 'OBJ_FLOOR'
        && (shkp = shop_keeper(inside_shop(obj.ox, obj.oy))) != null) {
        if (obj.no_charge)
            obj.no_charge = 0;
        /* A billable object won't have its `unpaid' bit set, so would
           erroneously seem to be a candidate to merge with a similar
           ordinary object.  That's no good, because once it's really
           picked up, it won't merge after all.  It might merge with
           another unpaid object, but we can't check that here (depends
           too much upon shk's bill) and if it doesn't merge it would
           end up in the '#' overflow inventory slot, so reject it now. */
        else if (inhishop(shkp))
            return null;
    }
    do {
        if (mergable(objlist, obj))
            break;
        objlist = objlist.nobj;
    } while (objlist);
    obj.no_charge = save_nocharge;
    return objlist;
}

// C ref: pickup.c reset_justpicked() -- reset last-picked-up flags
export function reset_justpicked(olist) {
    for (let otmp = olist; otmp; otmp = otmp.nobj)
        otmp.pickup_prev = 0;
}

// C ref: invent.c compactify() -- compact a string of inventory letters
// by dashing runs of letters
function compactify(buf) {
    const b = buf.split('');
    b.push('\0', '\0');
    let i1 = 1, i2 = 1;
    let ilet, ilet1, ilet2;

    ilet2 = b[0];
    ilet1 = b[1];
    b[++i2] = b[++i1];
    ilet = b[i1];
    while (ilet && ilet !== '\0') {
        if (ilet.charCodeAt(0) === ilet1.charCodeAt(0) + 1) {
            if (ilet1.charCodeAt(0) === ilet2.charCodeAt(0) + 1)
                b[i2 - 1] = ilet1 = '-';
            else if (ilet2 === '-') {
                b[i2 - 1] = ilet1 = String.fromCharCode(ilet1.charCodeAt(0) + 1);
                b[i2] = b[++i1];
                ilet = b[i1];
                continue;
            }
        } else if (ilet === NOINVSYM) {
            /* compact three or more consecutive '#'
               characters into "#-#" */
            if (i2 >= 2 && b[i2 - 2] === NOINVSYM && b[i2 - 1] === NOINVSYM)
                b[i2 - 1] = '-';
            else if (i2 >= 3 && b[i2 - 3] === NOINVSYM && b[i2 - 2] === '-'
                     && b[i2 - 1] === NOINVSYM)
                --i2;
        }
        ilet2 = ilet1;
        ilet1 = ilet;
        b[++i2] = b[++i1];
        ilet = b[i1];
    }
    const end = b.indexOf('\0');
    return b.slice(0, end < 0 ? b.length : end).join('');
}

// C ref: invent.c splittable() -- some objects shouldn't be split when
// count given to getobj or askchain
export function splittable(obj) {
    return !((obj.otyp === O.LOADSTONE && obj.cursed)
             || (obj === game.uwep && welded(game.uwep)));
}

// C ref: invent.c mime_action()
async function mime_action(word) {
    let buf = word;
    let bp, pfx = null, sfx = null;

    if ((bp = buf.indexOf(" on the ")) >= 0) {
        /* rub on the stone[s] */
        sfx = buf.slice(bp + 1); /* "something <sfx>" */
        buf = buf.slice(0, bp);
    }
    if ((buf.startsWith("rub the ") && buf.slice(8).includes(" on"))
        || (buf.startsWith("dip ") && buf.slice(4).includes(" into"))) {
        /* "rub the royal jelly on" -> "rubbing the royal jelly on", or
           "dip <foo> into" => "dipping <foo> into" */
        pfx = buf.slice(3 + 1); /* "<pfx> something" */
        buf = buf.slice(0, 3);
    }
    if ((bp = buf.indexOf(" or ")) >= 0) {
        const first = buf.slice(0, bp);
        buf = (rn2(2) ? first : buf.slice(bp + 4));
    }

    await You(`mime ${ing_suffix(buf)}${pfx ? " " : ""}${pfx ? pfx : ""}`
              + ` something${sfx ? " " : ""}${sfx ? sfx : ""}.`);
}

// C ref: invent.c any_obj_ok() -- getobj callback that allows any object
// - but not hands
export function any_obj_ok(obj) {
    if (obj)
        return GETOBJ_SUGGEST;
    return GETOBJ_EXCLUDE;
}

// C ref: invent.c getobj_hands_txt() -- return string describing your
// hands based on action
function getobj_hands_txt(action) {
    if (action === "grease") {
        return `your ${fingers_or_gloves(false)}`;
    } else if (action === "write with") {
        return `your ${body_part(FINGERTIP)}`;
    } else if (action === "wield") {
        return `your ${game.uarmg ? "gloved" : "bare"} ${makeplural(body_part(HAND))}`
            + `${!game.uwep ? " (wielded)" : ""}`;
    } else if (action === "ready") {
        return `empty quiver${!game.uquiver ? " (nothing readied)" : ""}`;
    } else {
        return `your ${makeplural(body_part(HAND))}`;
    }
}

/* C ref: invent.c hands_obj -- the explicit "no object" result */
export const hands_obj = { hands_obj: true, otyp: 0, oclass: 0, quan: 0 };

// C ref: invent.c getobj()
/*
 * getobj returns:
 *      struct obj *xxx:        object to do something with.
 *      (struct obj *) 0        error return: no object.
 *      &hands_obj              explicitly no object (as in w-).
 */
export async function getobj(word, /* usually a direct verb such as "drop" */
                             obj_ok, /* callback to classify an object's suitability */
                             ctrlflags) /* some control to fine-tune the behavior */ {
    let otmp;
    let ilet = '\0';
    let buf = '';
    let altlets = '';
    let lets;
    let suggested = 0;
    const allowcnt = !!(ctrlflags & GETOBJ_ALLOWCNT);
    let forceprompt = !!(ctrlflags & GETOBJ_PROMPT);
    let allownone = false;
    let inaccess = 0; /* counts GETOBJ_EXCLUDE_INACCESS items to decide
                       * between "you don't have anything to <foo>"
                       * versus "you don't have anything _else_ to <foo>"
                       * (also used for GETOBJ_EXCLUDE_NONINVENT) */
    let cnt = 0;
    let cntgiven = false;
    let msggiven = false;
    let oneloop = false;
    let qbuf;

    let cq = cmdq_pop();
    if (cq?.typ === 'int') { /* getting a partial stack */
        if (!allowcnt) {
            game.cmdq = []; /* cmdq_clear(CQ_CANNED) */
            return null;
        }
        cnt = cq.intval;
        cntgiven = true;
        cq = cmdq_pop(); /* goto need_more_cq: now, get the key */
        if (!cq)
            return null;
    }
    if (cq && cq.typ !== 'userinput') {
        /* user-input means pick something interactively now, with more
           in the command queue for after that; if not user-input, it
           has to be a key here */
        otmp = null; /* in case of non-key or lookup failure */
        if (cq.typ === 'key') {
            let v;

            if (cq.key === HANDS_SYM) {
                /* check whether the hands/self choice is suitable */
                v = obj_ok(null);
                if (v === GETOBJ_SUGGEST || v === GETOBJ_DOWNPLAY)
                    otmp = hands_obj;
            } else {
                /* there could be more than one match if key is '#';
                   take first one which passes the obj_ok callback */
                for (otmp = game.invent; otmp; otmp = otmp.nobj)
                    if (otmp.invlet === cq.key) {
                        v = obj_ok(otmp);
                        if (v === GETOBJ_SUGGEST || v === GETOBJ_DOWNPLAY)
                            break;
                    }
            }
        } else {
            throw new Error('getobj(): queued user-input is not ported yet');
        }
        if (!otmp) /* didn't find what we were looking for, */
            game.cmdq = []; /* so discard any other queued cmnds */
        else if (cntgiven && cnt >= 1 && otmp.quan > cnt)
            return split_getobj(otmp, cnt);
        return otmp;
    }

    /* is "hands"/"self" a valid thing to do this action on? */
    switch (obj_ok(null)) {
    case GETOBJ_SUGGEST: /* treat as likely candidate */
        allownone = true;
        buf += HANDS_SYM;
        buf += ' '; /* put a space after the '-' in the prompt */
        break;
    case GETOBJ_DOWNPLAY: /* acceptable but not shown as likely choice */
    case GETOBJ_EXCLUDE_INACCESS:
    case GETOBJ_EXCLUDE_SELECTABLE:
        allownone = true;
        altlets += HANDS_SYM;
        break;
    case GETOBJ_EXCLUDE_NONINVENT: /* player skipped some alternative that's
                                    * not in inventory, now the hands/self
                                    * possibility is telling us so */
        forceprompt = false;
        inaccess++;
        break;
    default:
        break;
    }
    const bpstart = buf.length; /* bp = buf + bpstart */

    if (!invlet_constant())
        reassign();

    /* force invent to be in invlet order before collecting candidate
       inventory letters */
    const sortedinvent = sortloot_invent(false);
    let bp = '';
    for (const srtinv of sortedinvent) {
        otmp = srtinv.obj;
        switch (obj_ok(otmp)) {
        case GETOBJ_EXCLUDE_INACCESS:
            /* remove inaccessible things */
            inaccess++;
            break;
        case GETOBJ_EXCLUDE:
        case GETOBJ_EXCLUDE_SELECTABLE:
            /* remove more inappropriate things, but unlike the first it won't
               trigger an "else" in "you don't have anything else to ___" */
            break;
        case GETOBJ_DOWNPLAY:
            /* acceptable but not listed as likely candidates in the prompt
               or in the inventory subset if player responds with '?' - thus,
               don't add it to lets with bp, but add it to altlets with ap */
            forceprompt = true;
            altlets += otmp.invlet;
            break;
        case GETOBJ_SUGGEST:
            bp += otmp.invlet; /* adding otmp->invlet is all that's needed */
            suggested++;
            break;
        case GETOBJ_EXCLUDE_NONINVENT: /* not applicable for invent items */
        default:
            throw new Error('getobj(): bad return from getobj callback');
        }
    }

    /* If no objects were suggested but we added '- ' at the beginning for
     * hands, destroy the trailing space */
    if (suggested === 0 && bpstart > 0 && buf[bpstart - 1] === ' ')
        buf = buf.slice(0, bpstart - 1);
    lets = bp; /* necessary since we destroy buf */
    if (suggested > 5) /* compactify string */
        bp = compactify(bp);
    buf = buf.slice(0, suggested === 0 ? buf.length : bpstart) + bp;

    if (suggested === 0 && !forceprompt && !allownone) {
        await You(`don't have anything ${inaccess ? "else " : ""}to ${word}.`);
        return null;
    }
    for (;;) {
        cnt = 0;
        cntgiven = false;
        qbuf = `What do you want to ${word}?`;
        if (game.in_doagain) {
            ilet = String.fromCharCode(await readchar());
        } else if (game.iflags?.force_invmenu) {
            /* don't overwrite a possible quitchars */
            if (!oneloop)
                ilet = (lets.length || altlets.length) ? '?' : '*';
            if (!msggiven)
                tty_putmsghistory(qbuf, false);
            msggiven = true;
            oneloop = true;
        } else {
            if (!buf.length)
                qbuf += " [*]";
            else
                qbuf += ` [${buf} or ?*]`;
            ilet = await tty_yn_function(qbuf, null, '\0');
        }
        if (ilet >= '0' && ilet <= '9') {
            if (!allowcnt) {
                await pline("No count allowed with this command.");
                continue;
            }
            const tmpkey = await get_count(null, ilet.charCodeAt(0), LARGEST_INT,
                                           'getobj_tmpcnt', GC_SAVEHIST);
            ilet = String.fromCharCode(tmpkey);
            if (game.getobj_tmpcnt) {
                cnt = game.getobj_tmpcnt;
                cntgiven = true;
            }
        }
        if (quitchars.includes(ilet)) {
            if (game.flags?.verbose ?? true)
                await pline(Never_mind);
            return null;
        }
        if (ilet === HANDS_SYM) { /* '-' */
            if (!allownone)
                await mime_action(word);
            return (allownone ? hands_obj : null);
        }
        let redo;
        do { /* redo_menu: */
            redo = false;
            /* since gold is now kept in inventory, we need to do processing
               for select-from-invent before checking whether gold has been
               picked */
            if (ilet === '?' || ilet === '*') {
                let allowed_choices = (ilet === '?') ? lets : null;
                const ctmp = { v: 0 };
                let handsbuf = null;

                if (ilet === '?' && !lets.length && altlets.length)
                    allowed_choices = altlets;

                if (!allowed_choices || allowed_choices[0] === HANDS_SYM
                    || buf[0] === HANDS_SYM)
                    handsbuf = getobj_hands_txt(word);
                ilet = await display_pickinv(allowed_choices, handsbuf,
                                             game.iflags.force_invmenu
                                                 ? `What do you want to ${word}?` : '',
                                             allownone, true,
                                             allowcnt ? ctmp : null);
                if (!ilet || ilet === '\0') {
                    if (oneloop)
                        return null;
                    ilet = null; /* continue */
                    break;
                }
                if (ilet === HANDS_SYM)
                    return hands_obj;
                if (ilet === '\x1b') {
                    if (game.flags?.verbose ?? true)
                        await pline(Never_mind);
                    return null;
                }
                if (ilet === '*' || ilet === '?') {
                    redo = true;
                    continue;
                }
                if (allowcnt && ctmp.v >= 0) {
                    cnt = ctmp.v;
                    cntgiven = true;
                }
                /* they typed a letter (not a space) at the prompt */
            }
        } while (redo);
        if (ilet === null)
            continue;
        /* find the item which was picked */
        for (otmp = game.invent; otmp; otmp = otmp.nobj)
            if (otmp.invlet === ilet)
                break;
        /* some items have restrictions */
        if (ilet === GOLD_SYM
            /* guard against the [hypothetical] chance of having more
               than one invent slot of gold and picking the non-'$' one */
            || (otmp && otmp.oclass === O.COIN_CLASS)) {
            if (otmp && obj_ok(otmp) <= GETOBJ_EXCLUDE) {
                await You(`cannot ${word} gold.`);
                return null;
            }
            if (cntgiven && cnt <= 0) {
                if (cnt < 0)
                    await pline_The("LRS would be very interested to know"
                                    + " you have that much.");
                return null;
            }
        }
        if (cntgiven && word === "throw") {
            const only_one = "can only throw one at a time";

            /* permit counts for throwing gold, but don't accept counts
               for other things since the throw code will split off a
               single item anyway */
            if (cnt === 0 || !otmp)
                return null;
            const coins = (otmp.oclass === O.COIN_CLASS);
            if (cnt > 1 && (!coins || cnt > otmp.quan)) {
                if (cnt > otmp.quan)
                    await You(`only have ${otmp.quan}${(!coins && otmp.quan > 1) ? " and " : ""}`
                              + `${(!coins && otmp.quan > 1) ? only_one : ""}.`);
                else
                    await You(`${only_one}.`);
                continue;
            }
        }
        game.disp_botl = true; /* May have changed the amount of money */
        if (otmp && !game.in_doagain) {
            if (cntgiven && cnt > 0)
                cmdq_remember({ typ: 'int', intval: cnt });
            cmdq_remember({ typ: 'key', key: ilet });
        }
        /* verify the chosen object */
        if (!otmp) {
            await You("don't have that object.");
            if (game.in_doagain)
                return null;
            continue;
        } else if (cnt < 0 || otmp.quan < cnt) {
            await You(`don't have that many!  You have only ${otmp.quan}.`);
            if (game.in_doagain)
                return null;
            continue;
        }
        break;
    }
    if (obj_ok(otmp) === GETOBJ_EXCLUDE) {
        await silly_thing(word, otmp);
        return null;
    }
    /* split_otmp: */
    if (cntgiven) {
        if (cnt === 0)
            return null;
        if (cnt !== otmp.quan)
            otmp = split_getobj(otmp, cnt);
    }
    return otmp;
}

// C ref: invent.c getobj(), the end of split_otmp:
function split_getobj(otmp, cnt) {
    /* don't split a stack of cursed loadstones */
    if (splittable(otmp))
        otmp = splitobj(otmp, cnt);
    else if (otmp.otyp === O.LOADSTONE && otmp.cursed)
        /* kludge for canletgo()'s can't-drop-this message */
        otmp.corpsenm = cnt;
    return otmp;
}

// C ref: invent.c count_unpaid()
/*
 * Returns the number of unpaid items within the given list.  This includes
 * contained objects.  The list is an invent-style nobj chain or a
 * container's cobj array.
 */
export function count_unpaid(list) {
    let count = 0;

    for (const o of objchain_items(list)) {
        if (o.unpaid)
            count++;
        if (o.cobj && o.cobj.length) /* Has_contents() */
            count += count_unpaid(o.cobj);
    }
    return count;
}

/* an object chain as an array: JS keeps invent as an nobj chain and
   floor piles, minvent and container contents as arrays */
export function objchain_items(list) {
    if (Array.isArray(list))
        return list;
    const res = [];
    for (let o = list; o; o = o.nobj)
        res.push(o);
    return res;
}

// C ref: invent.c count_buc()
/*
 * Returns the number of items with b/u/c/unknown within the given list.
 * This does NOT include contained objects.
 *
 * Assumes that the hero sees or touches or otherwise senses the objects
 * at some point:  bknown is forced for priest[ess], like in xname().
 */
export function count_buc(list, type, filterfunc) {
    let count = 0;

    for (const o of objchain_items(list)) {
        /* priests always know bless/curse state */
        if (game.urole.mnum === M.PM_CLERIC)
            o.bknown = (o.oclass !== O.COIN_CLASS) ? 1 : 0;
        /* some actions exclude some or most items */
        if (filterfunc && !filterfunc(o))
            continue;

        /* coins are either uncursed or unknown based upon option setting */
        if (o.oclass === O.COIN_CLASS) {
            if (type === (game.flags.goldX ? BUC_UNKNOWN : BUC_UNCURSED))
                ++count;
            continue;
        }
        /* check whether this object matches the requested type */
        if (!o.bknown
                ? (type === BUC_UNKNOWN)
                : o.blessed ? (type === BUC_BLESSED)
                            : o.cursed ? (type === BUC_CURSED)
                                       : (type === BUC_UNCURSED))
            ++count;
    }
    return count;
}

// C ref: invent.c silly_thing()
export async function silly_thing(word, otmp) {
    /* see comment about Amulet of Yendor in objtyp_is_callable(do_name.c);
       known fakes yield the silly thing feedback */
    if (word === "call"
        && (otmp.otyp === O.AMULET_OF_YENDOR
            || (otmp.otyp === O.FAKE_AMULET_OF_YENDOR && !otmp.known)))
        await pline_The("Amulet doesn't like being called names.");
    else
        await pline(`That is a silly thing to ${word}.`);
}

// C ref: invent.c is_worn()
export function is_worn(otmp) {
    return (otmp.owornmask & (W_ARMOR | W_ACCESSORY | W_SADDLE | W_WEAPONS))
        ? true : false;
}

// C ref: stairs.c stairs_description()
function stairs_description(sway, stcase) {
    const tolev = sway.tolev;
    const stairs = sway.isladder ? "ladder" : stcase ? "staircase" : "stairs";
    const updown = sway.up ? "up" : "down";
    let outbuf;

    /* known_branch_stairs(): hero knows where the stairs go */
    if (!(tolev.dnum !== game.u.uz.dnum && sway.u_traversed)) {
        /* ordinary stairs or branch stairs to not-yet-visited branch */
        outbuf = `${stairs} ${updown}`;
        if (sway.u_traversed) {
            const specialdepth = (tolev.dnum === game.dungeon_topology.d_quest_dnum
                                  || Is_knox_level(tolev)); /* single_level_branch(): knox */
            const to_dlev = specialdepth ? dunlev(tolev) : depth(tolev);

            outbuf += ` to level ${to_dlev}`;
        }
    } else if (game.u.uz.dnum === 0 && game.u.uz.dlevel === 1 && sway.up) {
        /* stairs up from level one are a special case */
        /* stairs up from level one are a special case; they are marked
           as having been traversed because the hero obviously started
           the game by coming down them, but the remote side varies
           depending on whether the Amulet is being carried */
        const amulet = game.u.uhave?.amulet;
        outbuf = `${!amulet ? "" : "branch "}${stairs} ${updown} ${
            !amulet ? "out of the dungeon"
            /* minimize our expectations about what comes next */
            : (Is_earthlevel(tolev) || Is_airlevel(tolev)
               || Is_firelevel(tolev) || Is_waterlevel(tolev))
              ? "to the Elemental Planes"
              : "to the end game"}`;
    } else {
        /* known branch stairs; tacking on destination level is too verbose */
        outbuf = `branch ${stairs} ${updown} to ${dungeon_display_name(tolev.dnum)}`;
        /* dungeons[].dname is capitalized; undo that for "The <Branch>" */
        outbuf = outbuf.replace("The ", "the "); /* strsubst() */
    }
    return outbuf;
}

/* C ref: drawing.c defsyms[].explanation for the dungeon features that
   dfeature_at() names */
const dfeature_expl = {
    S_ndoor: "doorway", S_vodoor: "open door", S_vcdoor: "closed door",
    S_fountain: "fountain", S_throne: "opulent throne", S_lava: "molten lava",
    S_sink: "sink", S_vodbridge: "lowered drawbridge",
    S_vcdbridge: "raised drawbridge", S_grave: "grave", S_tree: "tree",
};

// C ref: invent.c dfeature_at()
export function dfeature_at(x, y) {
    const lev = game.level.at(x, y);
    const ltyp = lev.typ;
    let cmap = null;
    let dfeature = null;
    const stway = stairway_at(x, y);

    if (IS_DOOR(ltyp)) {
        switch (lev.doormask) {
        case D_NODOOR:
            cmap = 'S_ndoor';
            break; /* "doorway" */
        case D_ISOPEN:
            cmap = 'S_vodoor';
            break; /* "open door" */
        case D_BROKEN:
            dfeature = "broken door";
            break;
        default:
            cmap = 'S_vcdoor';
            break; /* "closed door" */
        }
        /* override door description for open drawbridge */
        if (is_drawbridge_wall(x, y) >= 0)
            dfeature = "open drawbridge portcullis", cmap = null;
    } else if (IS_FOUNTAIN(ltyp))
        cmap = 'S_fountain'; /* "fountain" */
    else if (IS_THRONE(ltyp))
        cmap = 'S_throne'; /* "opulent throne" */
    else if (is_lava(x, y))
        cmap = 'S_lava'; /* "molten lava" */
    else if (is_ice(x, y))
        dfeature = ice_descr_iv(x, y), cmap = null; /* "ice" */
    else if (is_pool(x, y))
        dfeature = "pool of water";
    else if (IS_SINK(ltyp))
        cmap = 'S_sink'; /* "sink" */
    else if (IS_ALTAR(ltyp)) {
        dfeature = `${(lev.altarmask & AM_SANCTUM) ? "high " : ""}altar to ${
            a_gname()} (${align_str(Amask2align(lev.altarmask & ~AM_SHRINE))})`;
    }
    else if (stway)
        dfeature = stairs_description(stway, true);
    else if (ltyp === DRAWBRIDGE_DOWN)
        cmap = 'S_vodbridge'; /* "lowered drawbridge" */
    else if (ltyp === DBWALL)
        cmap = 'S_vcdbridge'; /* "raised drawbridge" */
    else if (IS_GRAVE(ltyp))
        cmap = 'S_grave'; /* "grave" */
    else if (ltyp === TREE)
        cmap = 'S_tree'; /* "tree" */
    else if (ltyp === IRONBARS)
        dfeature = "set of iron bars";

    if (cmap)
        dfeature = dfeature_expl[cmap];
    return dfeature;
}

// C ref: invent.c will_feel_cockatrice()
export function will_feel_cockatrice(otmp, force_touch) {
    const bl = game.u.uprops?.[BLINDED];
    const Blind = !!((bl?.intrinsic || bl?.extrinsic) && !bl?.blocked);
    const sr = game.u.uprops?.[STONE_RES];
    const Stone_resistance = !!(sr?.intrinsic || sr?.extrinsic);

    if ((Blind || force_touch) && !game.uarmg && !Stone_resistance
        && (otmp.otyp === O.CORPSE
            && touch_petrifies(mons[otmp.corpsenm])))
        return true;
    return false;
}

// C ref: invent.c feel_cockatrice()
export async function feel_cockatrice(otmp, force_touch) {
    let kbuf;

    if (will_feel_cockatrice(otmp, force_touch)) {
        /* "the <cockatrice> corpse" */
        kbuf = corpse_xname(otmp, null, CXN_PFX_THE);

        if (poly_when_stoned(game.youmonst.data))
            await You(`touched ${kbuf} with your bare ${
                makeplural(body_part(HAND))}.`);
        else
            await pline(`Touching ${kbuf} is a fatal mistake...`);
        /* normalize body shape here; hand, not body_part(HAND) */
        kbuf = `touching ${killer_xname(otmp)} bare-handed`;
        /* will call polymon() for the poly_when_stoned() case */
        await instapetrify(kbuf);
    }
}

// C ref: invent.c look_here()
export async function look_here(obj_cnt, /* obj_cnt > 0 implies that autopickup is in progress */
                                lookhere_flags) {
    const u = game.u;
    const bl = u.uprops?.[BLINDED];
    const Blind = !!((bl?.intrinsic || bl?.extrinsic) && !bl?.blocked);
    const verb = Blind ? "feel" : "see";
    let dfeature = null;
    let fbuf = '';
    const picked_some = (lookhere_flags & 1) !== 0; /* LOOKHERE_PICKED_SOME */
    let skip_dfeature = (lookhere_flags & 2) !== 0; /* LOOKHERE_SKIP_DFEATURE */

    /* default pile_limit is 5; a value of 0 means "never skip" */
    const pile_limit = game.flags?.pile_limit ?? 5;
    const skip_objects = (pile_limit > 0 && obj_cnt >= pile_limit);
    if (u.uswallow) {
        const mtmp = u.ustuck;

        /*
         * FIXME?
         *  Engulfer's inventory can include worn items (specific case is
         *  Juiblex being created with an amulet as random defensive item)
         *  which will be flagged as "(being worn)".  This code includes
         *  such a worn item under the header "Contents of <mon>'s stomach",
         *  a nifty trick for how/where to wear stuff.  The situation is
         *  rare enough to turn a blind eye.
         */
        fbuf = `Contents of ${s_suffix_iv(mon_nam(mtmp))} ${mbodypart(mtmp, STOMACH)}`;
        /* Skip "Contents of " by using fbuf index 12 */
        await You(`${Blind ? "try" : "look around"} to ${verb} what is lying in ${fbuf.slice(12)}.`);
        const minv = mtmp.minvent || [];
        if (minv.length) {
            for (const otmp of minv) {
                /* If swallower is an animal, it should have become stone
                 * but... */
                if (otmp.otyp === O.CORPSE)
                    await feel_cockatrice(otmp, false);
            }
            if (Blind)
                fbuf = "You feel";
            fbuf += ":";
            await display_minventory(mtmp, MINV_ALL_IV | PICK_NONE, fbuf);
        } else {
            await You(`${verb} no objects here.`);
        }
        return (Blind ? ECMD_TIME_IV : ECMD_OK);
    }
    if (!skip_objects) {
        let regbuf = '';
        const reg = visible_region_at(u.ux, u.uy);
        if (reg)
            regbuf = `a ${reg_damg(reg) ? "poison gas" : "vapor"} cloud`;
        let trap = t_at(u.ux, u.uy);
        if (trap && !trap.tseen)
            trap = null;
        if (reg || trap)
            await There(`is ${reg ? regbuf : ""}${(reg && trap) ? " and " : ""}${
                trap ? an(trapname(trap.ttyp, false)) : ""} here.`);
    }

    const here = level_objects_at(u.ux, u.uy);
    const puzzling_count = check_for_puzzling_nonmerge(nobj_chain(here[0]));
    dfeature = dfeature_at(u.ux, u.uy);
    if (dfeature && dfeature === "pool of water" && u.uinwater)
        dfeature = null;

    if (Blind) {
        const drift = Is_airlevel_iv(u.uz) || Is_waterlevel_iv(u.uz);

        if (dfeature && dfeature.startsWith("altar ")) {
            /* don't say "altar" twice, dfeature has more info */
            await You("try to feel what is here.");
        } else if (SURFACE_AT_iv(u.ux, u.uy) === ICE_IV) {
            /* using describe_decor() to handle ice is simpler than
               replicating it in the conditional message construction */
            if (!game.flags.mention_decor || game.iflags.prev_decor === ICE_IV)
                await force_decor_iv(false);
            /* plain "ice" if blind and levitating, otherwise "solid ice" &c;
              "There is [thin ]ice here.  You try to feel what is on it." */
            await You("try to feel what is on it.");
            skip_dfeature = true; /* ice already described */
        } else {
            const cant_reach = !can_reach_floor_iv(true);
            const surf = surface_iv(u.ux, u.uy),
                  where = cant_reach ? "lying beneath you"
                                     : "lying here on the ",
                  onwhat = cant_reach ? "" : surf;

            await You(`try to feel what is ${drift ? "floating here" : where}${
                drift ? "" : onwhat}.`);

            if (dfeature && !drift && dfeature === surf)
                skip_dfeature = true; /* terrain feature already identified */
        }
        const trap = t_at(u.ux, u.uy);
        if (!can_reach_floor_iv(trap && is_pit_iv(trap.ttyp))) {
            await pline("But you can't reach it!");
            return ECMD_OK;
        }
    }

    if (dfeature && !skip_dfeature) {
        let article = 1; /* 0 => none, 1 => a/an */
        const sp = dfeature.indexOf(' ');
        if (dfeature === "molten lava" || dfeature === "iron bars"
            || dfeature === "ice" || dfeature.startsWith("frozen ")
            || (sp >= 0 && dfeature.slice(sp).toLowerCase() === " ice"))
            article = 0;
        if (article === 1)
            dfeature = an(dfeature);
        fbuf = `There ${vtense(dfeature, "are")} ${dfeature} here.`;
    }

    if (!here.length || is_lava(u.ux, u.uy)
        || (is_pool(u.ux, u.uy) && !u.uinwater)) {
        if (dfeature && !skip_dfeature)
            await pline(fbuf);
        await read_engr_at(u.ux, u.uy); /* Eric Backus */
        if (!skip_objects && (Blind || !dfeature))
            await You(`${verb} no objects here.`);
        return (Blind ? ECMD_TIME_IV : ECMD_OK);
    }
    /* we know there is something here */

    if (skip_objects) {
        if (dfeature && !skip_dfeature)
            await pline(fbuf);
        await read_engr_at(u.ux, u.uy); /* Eric Backus */
        if (obj_cnt === 1 && here[0].quan === 1)
            await There(`is ${picked_some ? "another" : "an"} object here.`);
        else
            await There(`are ${(obj_cnt === 2) ? "two"
                               : (obj_cnt < 5) ? "a few"
                                 : (obj_cnt < 10) ? "several"
                                   : "many"}${picked_some ? " more" : ""} objects here.`);
        for (const otmp of here)
            if (otmp.otyp === O.CORPSE && will_feel_cockatrice(otmp, false)) {
                await pline(`${(obj_cnt > 1) ? "Including"
                               : (otmp.quan > 1) ? "They're"
                                 : "It's"} ${
                    corpse_xname(otmp, null, CXN_ARTICLE_IV)}${
                    poly_when_stoned(game.youmonst.data) ? ""
                    : ", unfortunately"}.`);
                await feel_cockatrice(otmp, false);
                break;
            }
    } else if (here.length === 1) {
        /* only one object */
        if (dfeature && !skip_dfeature)
            await pline(fbuf);
        await read_engr_at(u.ux, u.uy); /* Eric Backus */
        const otmp = here[0];
        await You(`${verb} here ${doname_with_price(otmp)}.`);
        game.iflags.last_msg = PLNMSG_ONE_ITEM_HERE;
        if (otmp.otyp === O.CORPSE)
            await feel_cockatrice(otmp, false);
    } else {
        await tty_display_nhwindow(game.WIN_MESSAGE, false);
        const tmpwin = tty_create_nhwindow(NHW_MENU);
        if (dfeature && !skip_dfeature) {
            await tty_putstr(tmpwin, 0, fbuf);
            await tty_putstr(tmpwin, 0, "");
        }
        await tty_putstr(tmpwin, 0, `${picked_some ? "Other things" : "Things"} that ${Blind ? "you feel" : "are"} here:`);
        let felt_cockatrice = null;
        for (const otmp of here) {
            if (otmp.otyp === O.CORPSE && will_feel_cockatrice(otmp, false)) {
                felt_cockatrice = otmp;
                await tty_putstr(tmpwin, 0, `${puzzling_count ? doname_with_cgender(otmp)
                                                             : doname(otmp)}...`);
                break;
            }
            await tty_putstr(tmpwin, 0, puzzling_count
                                         ? doname_with_price_and_cgender(otmp)
                                         : doname_with_price(otmp));
        }
        await tty_display_nhwindow(tmpwin, true);
        await tty_destroy_nhwindow(tmpwin);
        if (felt_cockatrice)
            await feel_cockatrice(felt_cockatrice, false);
        await read_engr_at(u.ux, u.uy); /* Eric Backus */
    }
    return (Blind ? ECMD_TIME_IV : ECMD_OK);
}

// C ref: invent.c dolook() -- the ':' command; the MSGTYPE hiding has
// nothing to hide while message types aren't configurable
export async function dolook() {
    return await look_here(0, 0);
}


/* C ref: invent.c inuse_headers[4], the in-use "Accessories" heading that
   dispinv_with_action() can relabel */
let inuse_accessories = "Accessories";

/* C ref: invent.c inuse_headers[] -- menu heading lines used instead of
   object classes when sorting by in-use; [4] shown first, [1] last */
function inuse_header(orderclass) {
    return ["", "Miscellaneous", "Worn Armor", "Wielded/Readied Weapons",
            inuse_accessories][orderclass];
}

// C ref: invent.c is_inuse()
/* is 'obj' being used by the hero?  worn, wielded, active lamp or leash;
   not to be confused with obj->in_use, which finishes using up an item
   (destroys it) if restoring a save file finds that bit set */
export function is_inuse(obj) {
    return (obj.where === 'OBJ_INVENT' /* carried() */
            && (is_worn(obj) || tool_being_used(obj)));
}

// C ref: invent.c doprinuse()
/* '*' command; combines the ')' + '[' + '=' + '"' + '(' commands;
   show inventory of all currently wielded, worn, or used objects */
export async function doprinuse() {
    let ct = 0;

    /* no longer need to collect letters; sortloot() takes care of it, but
       still want to count far enough to know whether anything is in use */
    for (let otmp = game.invent; otmp; otmp = otmp.nobj)
        if (is_inuse(otmp)) {
            ++ct;
            break;
        }
    if (!ct)
        await You("are not wearing or wielding anything.");
    else
        await dispinv_with_action(null, true, null);
    return ECMD_OK;
}

// C ref: invent.c dispinv_with_action()
async function dispinv_with_action(lets, use_inuse_ordering, alt_label) {
    let save_accessories = null;
    let save_sortloot = null;
    const len = lets ? lets.length : 0;
    const menumode = (len !== 1 || game.iflags?.menu_requested) ? true : false;
    const save_force_invmenu = game.iflags.force_invmenu;

    if (use_inuse_ordering) {
        save_accessories = inuse_accessories;
        save_sortloot = game.flags.sortloot;

        game.flags.sortloot = 'i'; /* checked by display_pickinv() */
        if (alt_label)
            inuse_accessories = alt_label;
    }
    game.iflags.force_invmenu = false;

    let c;
    try {
        c = await display_inventory(lets, menumode);
    } finally {
        if (use_inuse_ordering) {
            game.flags.sortloot = save_sortloot;
            inuse_accessories = save_accessories;
        }
    }
    game.iflags.force_invmenu = save_force_invmenu;

    if (c && c !== '\x1b') {
        let nextobj;
        for (let otmp = game.invent; otmp; otmp = nextobj) {
            nextobj = otmp.nobj;
            if (otmp.invlet === c)
                return await itemactions(otmp);
        }
    }
    return 0; /* ECMD_OK */
}

// C ref: invent.c ddoinv() -- the #inventory command
export async function ddoinv() {
    return await dispinv_with_action(null, false, null);
}

// C ref: invent.c tally_BUCX()
/* similar to count_buc(), but tallies all states at once
   rather than looking for a specific type; returns the six counters */
export function tally_BUCX(list, by_nexthere) {
    const t = { bcnt: 0, ucnt: 0, ccnt: 0, xcnt: 0, ocnt: 0, jcnt: 0 };

    void by_nexthere;
    for (const o of objchain_items(list)) { /* a JS floor pile is an array */
        /* priests always know bless/curse state */
        if (game.urole.mnum === M.PM_CLERIC)
            o.bknown = (o.oclass !== O.COIN_CLASS) ? 1 : 0;
        if (o.pickup_prev)
            ++t.jcnt;
        /* coins are either uncursed or unknown based upon option setting */
        if (o.oclass === O.COIN_CLASS) {
            if (game.flags.goldX)
                ++t.xcnt;
            else
                ++t.ucnt;
            continue;
        }
        /* ordinary items */
        if (!o.bknown)
            ++t.xcnt;
        else if (o.blessed)
            ++t.bcnt;
        else if (o.cursed)
            ++t.ccnt;
        else /* neither blessed nor cursed => uncursed */
            ++t.ucnt;
    }
    return t;
}

/* C char codes used by dotypeinv()/this_type_only() */
const chB = 0x42, chU = 0x55, chC = 0x43, chX = 0x58, chP = 0x50,
      chu = 0x75, chx = 0x78;

// C ref: invent.c this_type_only()
function this_type_only(obj) {
    const this_type = game.this_type || 0;
    let res = (obj.oclass === this_type);

    if (this_type === chP) {
        res = !!obj.pickup_prev;
    } else if (obj.oclass === O.COIN_CLASS) {
        /* if filtering by bless/curse state, gold is classified as
           either unknown or uncursed based on user option setting */
        if (this_type && [chB, chU, chC, chX].includes(this_type))
            res = (this_type === (game.flags.goldX ? chX : chU));
    } else {
        switch (this_type) {
        case chB:
            res = !!(obj.bknown && obj.blessed);
            break;
        case chU:
            res = !!(obj.bknown && !(obj.blessed || obj.cursed));
            break;
        case chC:
            res = !!(obj.bknown && obj.cursed);
            break;
        case chX:
            res = !obj.bknown;
            break;
        default:
            break; /* use 'res' as-is */
        }
    }
    return res;
}

// C ref: invent.c doperminv() -- the #perminv command.  The tty draws no
// persistent window, so there is nothing to scroll when it is enabled
export async function doperminv() {
    if (!game.iflags.perm_invent)
        await pline("Persistent inventory ('perm_invent' option) is not presently enabled.");
    else if (!game.invent)
        await pline("Persistent inventory display is empty.");
    return ECMD_OK;
}

// C ref: invent.c find_unpaid() -- the unpaid objects of an inventory or a
// container's contents, those inside containers right after them
function* find_unpaid(list) {
    for (const obj of objchain_items(list)) {
        if (obj.unpaid)
            yield obj;
        yield* find_unpaid(obj.cobj);
    }
}

// C ref: shk.c unknwn_contnr_contents() -- the outermost container of obj
// whose contents aren't known
function unknwn_contnr_contents(obj) {
    let result = null;

    while (obj.where === 'OBJ_CONTAINED') {
        const parent = obj.ocontainer;
        if (!parent.cknown)
            result = parent;
        obj = parent;
    }
    return result;
}

// C ref: invent.c dounpaid() -- list the unpaid items, with their costs
async function dounpaid(
    count,       /* unpaid items in inventory */
    floorcount,  /* unpaid items on floor (rare) */
    buriedcount) /* unpaid items under the floor (extremely rare) */
{
    const xtracount = floorcount + buriedcount;
    const iflags = game.iflags;
    const priced_name = (obj, let_) => {
        const cost = unpaid_cost(obj, COST_NOCONTENTS);
        iflags.suppress_price = (iflags.suppress_price || 0) + 1; /* suppress "(unpaid)" suffix */
        const line = xprname(obj, distant_name(obj, doname), let_, true, cost, 0);
        iflags.suppress_price--;
        return line;
    };

    if (count === 1 && !xtracount) {
        const otmp = find_unpaid(game.invent).next().value;
        if (!unknwn_contnr_contents(otmp)) {
            /* 1 item; use pline instead of popup menu */
            await pline(priced_name(otmp, otmp.where === 'OBJ_INVENT'
                                          ? otmp.invlet : CONTAINED_SYM));
            return;
        }
    }

    const win = tty_create_nhwindow(NHW_MENU);
    const carried = [...objchain_items(game.invent)];
    const unpaid = carried.filter(obj => obj.unpaid);
    let totcost = 0;

    if (!invlet_constant())
        reassign();
    const sortpack = game.flags.sortpack ?? true;
    for (const oclass of sortpack ? inv_order() : [0]) {
        const listed = unpaid.filter(obj => !sortpack || obj.oclass === oclass);
        if (sortpack && listed.length)
            await tty_putstr(win, 0, let_to_name(oclass, true, false));
        for (const otmp of listed) {
            totcost += unpaid_cost(otmp, COST_NOCONTENTS);
            await tty_putstr(win, 0, priced_name(otmp, otmp.invlet));
        }
    }
    if (count > unpaid.length) {
        /* something unpaid is contained */
        if (sortpack)
            await tty_putstr(win, 0, let_to_name(CONTAINED_SYM, true, false));
        for (const otmp of carried) {
            if (!otmp.cobj?.length)
                continue;
            let contcost = 0;
            for (const marker of find_unpaid(otmp.cobj)) {
                contcost += unpaid_cost(marker, COST_NOCONTENTS);
                if (otmp.cknown)
                    await tty_putstr(win, 0, priced_name(marker, CONTAINED_SYM));
            }
            totcost += contcost;
            if (!otmp.cknown)
                /* Shopkeeper knows what to charge for contents */
                await tty_putstr(win, 0, xprname(null, `${s_suffix(xname(otmp))} contents`,
                                                 CONTAINED_SYM, true, contcost, 0));
        }
    }
    if (count > 0) {
        await tty_putstr(win, 0, "");
        await tty_putstr(win, 0, xprname(null, "Total:", '*', false, totcost, 0));
    }
    /* an unpaid item can be on the floor if dropped on the shop boundary
       (then possibly moved all the way into the shop during wall repair);
       one can be buried if it started that way and a pit was dug at its
       spot then filled by a boulder */
    if (xtracount > 0) {
        const floorverb = (xtracount > 1) ? "are" : "is",
              where = !buriedcount ? "on the floor"
                      : !floorcount ? "under the floor" : "on or under the floor";
        if (!count) {
            await You(`aren't carrying any unpaid items but there ${floorverb} ${
                xtracount} ${where}.`);
        } else {
            await tty_putstr(win, 0, "");
            await tty_putstr(win, 0, `(There ${floorverb} ${xtracount} more unpaid object${
                (xtracount > 1) ? "s" : ""} ${where}.)`);
        }
    }
    if (count > 0)
        await tty_display_nhwindow(win, false);
    await tty_destroy_nhwindow(win);
}

// C ref: invent.c dotypeinv() -- the #inventtype command
export async function dotypeinv() {
    const prompt = "What type of object do you want an inventory of?";
    const u = game.u;
    let c = 0; /* C char: an object class or a letter's char code */
    let n, i = 0;
    let title = '';
    let before = "", after = "";
    const billx = !!(u.ushops && u.ushops.length) && !!doinvbill_iv(0);
    const pick_list = [];
    let traditional = true, not_carried = false;

    game.this_type = 0;
    game.this_title = null;
    doI: {
        if (!game.invent && !billx) {
            await You("aren't carrying anything.");
            break doI;
        }
        const u_carried = count_unpaid(game.invent);
        const u_floor = count_unpaid(game.level.objects || []);
        const u_buried = count_unpaid(game.level.buriedobjlist || []);
        const any_unpaid = u_carried + u_floor + u_buried;
        const { bcnt, ucnt, ccnt, xcnt, jcnt } = tally_BUCX(game.invent, false);

        const menu_style = game.flags.menu_style ?? MENU_FULL_IV;
        if (menu_style !== MENU_TRADITIONAL_IV) {
            if (menu_style === MENU_FULL_IV
                || menu_style === MENU_PARTIAL_IV) {
                traditional = false;
                i = UNPAID_TYPES_IV;
                if (billx)
                    i |= BILLED_TYPES_IV;
                if (bcnt)
                    i |= BUC_BLESSED;
                if (ucnt)
                    i |= BUC_UNCURSED;
                if (ccnt)
                    i |= BUC_CURSED;
                if (xcnt)
                    i |= BUC_UNKNOWN_IV;
                if (jcnt)
                    i |= JUSTPICKED_IV;
                i |= INCLUDE_VENOM_IV;
                n = await query_category_iv(prompt, game.invent, i,
                                            pick_list, PICK_ONE);
                if (!n)
                    break doI;
                game.this_type = c = pick_list[0].item;
            }
        }
        if (traditional)
        {
            /* collect list of classes of objects carried, for use as a prompt */
            let types = collect_obj_classes(game.invent, false, null).ilets;
            const others = [[any_unpaid, 'u'], [billx, 'x'], [bcnt, 'B'], [ucnt, 'U'],
                            [ccnt, 'C'], [xcnt, 'X'], [jcnt, 'P']];
            const present = others.filter(([cnt]) => cnt).map(([, ch]) => ch).join('');
            if (present)
                types += ' ' + present;
            let ch = any_unpaid ? 'u' : billx ? 'x' : types[0];
            if (types.length > 1) { /* else only one thing to itemize */
                /* add everything not already included; user won't see these */
                const extra_types = others.filter(([cnt]) => !cnt).map(([, o]) => o)
                    .concat(def_oc_syms.filter(sym => !types.includes(sym))).join('');
                ch = await tty_yn_function(prompt, `${types}\x1b${extra_types}`,
                                           '\0', true);
                if (ch === '\0') {
                    tty_clear_nhwindow(game.WIN_MESSAGE);
                    break doI;
                }
                not_carried = !types.includes(ch);
            }
            c = "BUCXPux".includes(ch) ? ch.charCodeAt(0) : def_char_to_objclass(ch);
            game.this_type = c;
        }

        if (c === chx || (c === chX && billx && !xcnt)) {
            if (billx)
                await doinvbill_iv(1);
            else
                await pline(`No used-up objects${
                    any_unpaid ? " on your shopping bill" : ""}.`);
            break doI;
        }
        if (c === chu || (c === chU && any_unpaid && !ucnt)) {
            if (any_unpaid)
                await dounpaid(u_carried, u_floor, u_buried);
            else
                await You("are not carrying any unpaid objects.");
            break doI;
        }

        /* (oclass is only needed by the traditional prompt) */
        /* these are used for traditional when not applicable and also for
           constructing a title to be used by query_objlist() */
        switch (c) {
        case chB:
            before = "known to be blessed ";
            break;
        case chU:
            before = "known to be uncursed ";
            break;
        case chC:
            before = "known to be cursed ";
            break;
        case chX:
            after = " whose blessed/uncursed/cursed status is unknown";
            break; /* better phrasing is desirable */
        case chP:
            after = " that were just picked up";
            break;
        default:
            before = "such ";
            break;
        }

        if (not_carried) {
            await You(`have no ${before}objects${after}.`);
            break doI;
        }
        if ([chB, chU, chC, chX, chP].includes(c)) {
            /* the before and after phrases for "you have no..." can both be
               treated as mutually-exclusive suffices when creating a title */
            title = `Items ${(before && before.length) ? before : after}`;
            /* get rid of trailing space from 'before' and double-space from
               'after's leading space */
            title = mungspaces_iv(title);
            title += ":"; /* after removing unwanted trailing space */
            game.this_title = title;
        }

        const invlist = objchain_items(game.invent);
        if (await query_objlist_iv(null, invlist,
                                   (((game.flags.invlet_constant ?? true)
                                     ? USE_INVLET : 0)
                                    | INVORDER_SORT | INCLUDE_VENOM_IV),
                                   pick_list, PICK_ONE, this_type_only) > 0) {
            const otmp = pick_list[0].obj;

            await itemactions(otmp); /* always returns ECMD_OK */
        }
    }
    /* doI_done: */
    game.this_type = 0;
    game.this_title = null;
    return ECMD_OK;
}

// C ref: invent.c doprgold() -- the #showgold command
export async function doprgold() {
    /* Command takes containers into account. */
    const umoney = money_cnt(game.invent);

    /* Only list the money you know about.  Guards and shopkeepers
       can somehow tell if there is any gold anywhere on your
       person, but you have no such preternatural gold-sense. */
    const hmoney = hidden_gold(false);

    if (game.flags.verbose) {
        let buf;

        if (!umoney) {
            buf = "Your wallet is empty";
        } else {
            buf = `Your wallet contains ${umoney} ${currency(umoney)}`;
        }
        if (hmoney) {
            buf += `, ${umoney ? "and" : "but"} you have ${hmoney} `
                   + `${umoney ? "more" : currency(hmoney)} stashed away in your pack`;
        }
        await pline(`${buf}.`);
    } else {
        const total = umoney + hmoney;
        if (total)
            await You(`are carrying a total of ${total} ${currency(total)}.`);
        else
            await You("have no money.");
    }
    await shopper_financial_report_iv();

    if (umoney && game.iflags.menu_requested) {
        /* mustn't use TRUE or gold wouldn't show up unless it was quivered */
        await dispinv_with_action("$", false, null);
    }

    return ECMD_OK;
}

/* C ref: shk.c shopper_financial_report() is shk.js shopper_financial_report() */

// C ref: invent.c doprwep() -- the #seeweapon command
export async function doprwep() {
    if (!game.uwep) {
        await You(`are ${empty_handed()}.`);
    } else if (!game.iflags.menu_requested) {
        await prinv(null, game.uwep, 0);
        if (game.u.twoweap)
            await prinv(null, game.uswapwep, 0);
    } else {
        /* 4: uwep, uswapwep, uquiver, terminator */
        let lets = '';

        /* obj_to_let() will assign letters to all of invent if necessary
           (for '!fixinv') so doesn't need to be repeated once called here */
        lets += obj_to_let(game.uwep);
        if (game.uswapwep)
            lets += game.uswapwep.invlet;
        if (game.uquiver)
            lets += game.uquiver.invlet;

        await dispinv_with_action(lets, true, null);
    }
    return ECMD_OK;
}

// C ref: invent.c wearing_armor()
export function wearing_armor() {
    const g = game;
    return !!(g.uarm || g.uarmc || g.uarmf || g.uarmg
              || g.uarmh || g.uarms || g.uarmu);
}

// C ref: invent.c noarmor()
/* caller is responsible for checking !wearing_armor() */
async function noarmor(report_uskin) {
    if (!game.uskin || !report_uskin) {
        await You("are not wearing any armor.");
    } else {
        /* shorten "set of <color> dragon scales" to "<color> scales"
           and "<color> dragon scale mail" to "<color> scale mail" */
        const uskinname = simpleonames(game.uskin).replace(/^set of /i, '')
            .replace(/ dragon /i, ' ');

        await You(`are not wearing armor but have ${uskinname} embedded in your skin.`);
    }
}

// C ref: invent.c doprarm() -- the #seearmor command
export async function doprarm() {
    const g = game;
    /*
     * Note:  players sometimes get here by pressing a function key which
     * transmits ''ESC [ <something>'' rather than by pressing '[';
     * there's nothing we can--or should-do about that here.
     */

    if (!wearing_armor()) {
        await noarmor(true);
    } else {
        /* 8: up to 7 pieces of armor plus terminator */
        let lets = '';

        /* obj_to_let() will assign letters to all of invent if necessary
           (for '!fixinv') so doesn't need to be repeated once called, but
           each armor slot doesn't know whether any that precede have made
           that call so just do it for each one; use SORTPACK_INUSE order */
        if (g.uarm)
            lets += obj_to_let(g.uarm);
        if (g.uarmc)
            lets += obj_to_let(g.uarmc);
        if (g.uarms)
            lets += obj_to_let(g.uarms);
        if (g.uarmh)
            lets += obj_to_let(g.uarmh);
        if (g.uarmg)
            lets += obj_to_let(g.uarmg);
        if (g.uarmf)
            lets += obj_to_let(g.uarmf);
        if (g.uarmu)
            lets += obj_to_let(g.uarmu);

        await dispinv_with_action(lets, true, null);
    }
    return ECMD_OK;
}

// C ref: invent.c doprring() -- the #seerings command
export async function doprring() {
    const g = game;
    if (!g.uleft && !g.uright) {
        await You("are not wearing any rings.");
    } else {
        /* 3: uright, uleft, terminator */
        let lets = '';
        let use_inuse_mode = false;

        /* if either ring is a meat ring, switch to use_inuse_mode in order
           to label it/them as "Rings" rather than "Comestibles" */
        if (g.uright) {
            lets += obj_to_let(g.uright);
            if (g.uright.oclass !== O.RING_CLASS)
                use_inuse_mode = true;
        }
        if (g.uleft) {
            lets += obj_to_let(g.uleft);
            if (g.uleft.oclass !== O.RING_CLASS)
                use_inuse_mode = true;
        }
        /* also switch to use_inuse_mode if there are two rings or player
           used the 'm' prefix */
        if (lets.length > 1 || g.iflags.menu_requested)
            use_inuse_mode = true;

        await dispinv_with_action(lets, use_inuse_mode,
                                  /* note; alternate label will be ignored
                                     if 'use_inuse_mode' is False */
                                  (lets.length === 1) ? "Ring" : "Rings");
    }
    return ECMD_OK;
}

// C ref: invent.c dopramulet() -- the #seeamulet command
export async function dopramulet() {
    if (!game.uamul) {
        await You("are not wearing an amulet.");
    } else {
        /* using display_inventory() instead of prinv() allows player
           to use 'm "' to force and menu and be able to choose amulet
           in order to perform a context-sensitive item action */
        const lets = obj_to_let(game.uamul);

        await dispinv_with_action(lets, true, "Amulet");
    }
    return ECMD_OK;
}

// C ref: invent.c tool_being_used()
/* is 'obj' a tool that's in use?  can't simply check obj->owornmask */
function tool_being_used(obj) {
    /*
     * [Should this also include lit potions of oil?  They're not tools
     *  but they are "in use" without being noticeable via obj->owornmask.]
     */
    if ((obj.owornmask & (W_TOOL | W_SADDLE)) !== 0)
        return true;
    if (obj.oclass !== O.TOOL_CLASS)
        return false;
    /* [don't actually need to check uwep here; caller catches it] */
    return !!(obj === game.uwep || obj.lamplit
              || (obj.otyp === O.LEASH && obj.leashmon));
}

// C ref: invent.c doprtool() -- the #seetools command
export async function doprtool() {
    let lets = '';

    for (let otmp = game.invent; otmp; otmp = otmp.nobj)
        if (tool_being_used(otmp)) {
            /* we could be carrying more than 52 items; theoretically they
               might all be lit candles so avoid potential lets[] overflow */
            if (lets.length >= 52)
                break;
            lets += obj_to_let(otmp);
        }
    if (!lets.length)
        await You("are not using any tools.");
    else
        await dispinv_with_action(lets, true, null);
    return ECMD_OK;
}

/* C ref: role.h Role_if() */
function inv_Role_if(pm) { return game.urole?.mnum === pm; }
/* C ref: obj.h Is_pudding() */
function inv_Is_pudding(o) {
    return (o.otyp === O.GLOB_OF_GRAY_OOZE || o.otyp === O.GLOB_OF_BROWN_PUDDING
            || o.otyp === O.GLOB_OF_GREEN_SLIME || o.otyp === O.GLOB_OF_BLACK_PUDDING);
}
/* C ref: mondata.h is_reviver() */
function inv_is_reviver(ptr) {
    const n = mons.indexOf(ptr);
    return n === M.PM_DEATH || n === M.PM_FAMINE || n === M.PM_PESTILENCE
        || ptr.mlet === M.S_TROLL;
}

// C ref: invent.c mergable()
export function mergable(otmp, /* potential 'into' stack */
                         obj) { /* 'combine' stack */
    /* fail if already the same object, if different types, if either is
       explicitly marked to prevent merge, or if not mergable in general */
    if (obj === otmp || obj.otyp !== otmp.otyp
        || obj.nomerge || otmp.nomerge || !objects[obj.otyp].oc_merge)
        return false;

    /* coins of the same kind will always merge */
    if (obj.oclass === O.COIN_CLASS)
        return true;

    if (!!obj.cursed !== !!otmp.cursed || !!obj.blessed !== !!otmp.blessed)
        return false;

    if ((obj.how_lost || 0) === LOST_EXPLODING
        || (otmp.how_lost || 0) === LOST_EXPLODING)
        return false;
    if ((otmp.how_lost || 0) !== LOST_NONE
        && (obj.how_lost || 0) !== (otmp.how_lost || 0))
        return false;

    if (obj.globby)
        return true;
    /* Checks beyond this point either aren't applicable to globs
     * or don't inhibit their merger.
     */

    if (!!obj.unpaid !== !!otmp.unpaid || (obj.spe | 0) !== (otmp.spe | 0)
        || !!obj.no_charge !== !!otmp.no_charge
        || !!obj.obroken !== !!otmp.obroken
        || !!obj.otrapped !== !!otmp.otrapped
        || !!obj.lamplit !== !!otmp.lamplit)
        return false;

    if (obj.oclass === O.FOOD_CLASS
        && ((obj.oeaten | 0) !== (otmp.oeaten | 0)
            || !!obj.orotten !== !!otmp.orotten))
        return false;

    if (!!obj.dknown !== !!otmp.dknown
        || (!!obj.bknown !== !!otmp.bknown && !inv_Role_if(M.PM_CLERIC)
            && (Blind() || Hallucination()))
        || (obj.oeroded | 0) !== (otmp.oeroded | 0)
        /* C's odiluted and orotten are oeroded, norevive is oeroded2 */
        || !obj.odiluted !== !otmp.odiluted || !obj.orotten !== !otmp.orotten
        || !obj.norevive !== !otmp.norevive
        || (obj.oeroded2 | 0) !== (otmp.oeroded2 | 0)
        || !!obj.greased !== !!otmp.greased)
        return false;

    if ((erosion_matters(obj))
        && (!!obj.oerodeproof !== !!otmp.oerodeproof
            || (!!obj.rknown !== !!otmp.rknown
                && (Blind() || Hallucination()))))
        return false;

    if (obj.otyp === O.CORPSE || obj.otyp === O.EGG || obj.otyp === O.TIN) {
        if (obj.corpsenm !== otmp.corpsenm)
            return false;
    }

    /* hatching eggs don't merge; ditto for revivable corpses */
    if ((obj.otyp === O.EGG && (obj.timed || otmp.timed))
        || (obj.otyp === O.CORPSE && otmp.corpsenm >= M.LOW_PM
            && inv_is_reviver(mons[otmp.corpsenm])))
        return false;

    /* allow candle merging only if their ages are close */
    /* see begin_burn() for a reference for the magic "25" */
    if (Is_candle(obj) && Math.trunc(obj.age / 25) !== Math.trunc(otmp.age / 25))
        return false;

    /* burning potions of oil never merge */
    if (obj.otyp === O.POT_OIL && obj.lamplit)
        return false;

    /* don't merge surcharged item with base-cost item */
    if (obj.unpaid && !same_price(obj, otmp))
        return false;

    /* some additional information is always incompatible */
    if (obj.oextra?.omonst || obj.oextra?.omid
        || otmp.oextra?.omonst || otmp.oextra?.omid)
        return false;

    /* if they have names, make sure they're the same */
    const objnamelth = ONAME(obj).length;
    const otmpnamelth = ONAME(otmp).length;
    if ((objnamelth !== otmpnamelth
         && ((objnamelth && otmpnamelth) || obj.otyp === O.CORPSE))
        || (objnamelth && otmpnamelth
            && has_oname(obj) && has_oname(otmp)
            && ONAME(obj).slice(0, objnamelth) !== ONAME(otmp).slice(0, objnamelth)))
        return false;

    /* if one has an attached mail command, other must have same command */
    if (!obj.oextra?.omailcmd ? !!otmp.oextra?.omailcmd
        : (!otmp.oextra?.omailcmd || obj.oextra.omailcmd !== otmp.oextra.omailcmd))
        return false;

    /* MAIL_STRUCTURES */
    if (obj.otyp === O.SCR_MAIL
        && obj.spe > 0 && (obj.o_id % 2) !== (otmp.o_id % 2))
        return false;

    /* should be moot since matching artifacts wouldn't be unique */
    if ((obj.oartifact | 0) !== (otmp.oartifact | 0))
        return false;

    if (!!obj.known !== !!otmp.known && (Blind() || Hallucination()))
        return false;

    return true;
}

// C ref: invent.c stackobj()
/* try to merge obj with another object on the floor at its spot; the
   pile (level.objects[x][y] via nexthere) is read top first from the
   floor chain game.level.objects */
export function stackobj(obj) {
    for (const otmp of (game.level.objects || []).slice()) {
        if (otmp.ox !== obj.ox || otmp.oy !== obj.oy
            || otmp.where !== 'OBJ_FLOOR')
            continue;
        if (otmp !== obj && merged({ otmp: obj, obj: otmp }))
            break;
    }
}

// C ref: invent.c merged() -- 'r' is { otmp, obj } (C: potmp, pobj);
// returns 1 when obj was merged into otmp
export function merged(r) {
    let otmp = r.otmp;
    const obj = r.obj;
    let discovered = false;

    if (mergable(otmp, obj)) {
        /* Approximate age */
        if (!obj.lamplit && !obj.globby)
            otmp.age = Math.trunc(((otmp.age * otmp.quan) + (obj.age * obj.quan))
                                  / (otmp.quan + obj.quan));

        if (!otmp.globby)
            otmp.quan += obj.quan;
        /* temporary special case for gold objects!!!! */
        if (otmp.oclass === O.COIN_CLASS) {
            otmp.owt = weight(otmp);
            otmp.bknown = 0;
        /* and puddings!!!1!!one! */
        } else if (!inv_Is_pudding(otmp))
            otmp.owt = weight(otmp);
        if (!has_oname(otmp) && has_oname(obj))
            otmp = r.otmp = oname(otmp, obj.oextra.oname, ONAME_SKIP_INVUPD);
        obj_extract_self(obj);

        if (obj.pickup_prev && otmp.where === 'OBJ_INVENT')
            otmp.pickup_prev = 1;
        /* really should merge the timeouts */
        if (obj.lamplit)
            obj_merge_light_sources(obj, otmp);
        if (obj.timed)
            obj_stop_timers(obj); /* follows lights */

        /* objects can be identified by comparing them */
        if (!!obj.known !== !!otmp.known) {
            otmp.known = 1;
            discovered = true;
        }
        if (!!obj.rknown !== !!otmp.rknown) {
            otmp.rknown = 1;
            if (otmp.oerodeproof)
                discovered = true;
        }
        if (!!obj.bknown !== !!otmp.bknown) {
            otmp.bknown = 1;
            if (!inv_Role_if(M.PM_CLERIC))
                discovered = true;
        }
        /* fixup for `#adjust' merging wielded darts, daggers, &c */
        if (obj.owornmask && otmp.where === 'OBJ_INVENT') {
            let wmask = otmp.owornmask | obj.owornmask;

            /* Both the items might be worn in competing slots;
               merger preference (regardless of which is which):
             primary weapon + alternate weapon -> primary weapon;
             primary weapon + quiver -> primary weapon;
             alternate weapon + quiver -> alternate weapon.
               (Prior to 3.3.0, it was not possible for the two
               stacks to be worn in different slots and `obj'
               didn't need to be unworn when merging.) */
            if (wmask & W_WEP) {
                wmask = W_WEP;
            } else if (wmask & W_SWAPWEP) {
                wmask = W_SWAPWEP;
            } else if (wmask & W_QUIVER) {
                wmask = W_QUIVER;
            } else {
                console.error(`impossible: merging strangely worn items (${wmask})`);
                wmask = otmp.owornmask;
            }
            if ((otmp.owornmask & ~wmask) !== 0)
                setnotworn(otmp);
            setworn(otmp, wmask);
            setnotworn(obj);
        }
        if (obj.bypass)
            otmp.bypass = 1;
        /* handle puddings a bit differently */
        if (obj.globby)
            throw new Error('merged(): obj_absorb() is not ported yet');
        /* Print a message if item comparison discovers more
           information about the items (with the exception of thrown
           items, where this would be too spammy as such items get
           unidentified by monsters very frequently).  pline() is async
           in JS, so the caller (addinv_core0(), the only one merging into
           the hero's inventory) prints it right after merged() returns;
           nothing else in merged() or obfree() gives a message */
        if (discovered && otmp.where === 'OBJ_INVENT'
            && (obj.how_lost || 0) !== LOST_THROWN
            && (otmp.how_lost || 0) !== LOST_THROWN)
            r.learned = true;
        obfree(obj, otmp); /* free(obj), bill->otmp */
        return 1;
    }
    return 0;
}

// C ref: invent.c delallobj()
/* destroy all objects at <x,y> */
export async function delallobj(x, y) {
    /* for (otmp = svl.level.objects[x][y]; otmp; otmp = otmp2): the pile
       at <x,y> from the floor chain */
    const pile = level_objects_at(x, y);
    for (const otmp of pile) {
        if (otmp === game.uball)
            await unpunish();
        /* after unpunish(), or might get deallocated chain */
        if (otmp === game.uchain)
            continue;
        if (otmp.where !== 'OBJ_FLOOR')
            continue; /* unpunish() took the chain off the floor */
        delobj(otmp);
    }
}

// C ref: invent.c delobj()
/* destroy object in fobj chain (if unpaid, it remains on the bill) */
export function delobj(obj) {
    delobj_core(obj, false);
}

// C ref: invent.c delobj_core()
/* destroy object; caller has control over whether to destroy something
   that ordinarily shouldn't be destroyed */
export function delobj_core(obj, force) {
    /* obj_resists(obj,0,0) protects the Amulet, the invocation tools,
       and Rider corpses */
    if (!force && obj_resists(obj, 0, 0)) {
        /* player might be doing something stupid, but we
         * can't guarantee that.  assume special artifacts
         * are indestructible via drawbridges, and exploding
         * chests, and golem creation, and ...
         */
        obj.in_use = 0; /* in case caller has set this to 1 */
        return;
    }
    const update_map = (obj.where === 'OBJ_FLOOR');
    /* obj_extract_self() -> freeinv() for a carried object; obfree()
       frees contents (delete_contents()) and stops on a bill entry */
    obj_extract_self(obj);
    if (update_map) { /* floor object's coordinates are always up to date */
        maybe_unhide_at(obj.ox, obj.oy);
        newsym(obj.ox, obj.oy);
    }
    obfree(obj, null); /* frees contents also */
}

// C ref: invent.c useupf()
/* use up an object that's on the floor, charging for it as needed */
export async function useupf(obj, numused) {
    let otmp;
    const at_u = (obj.ox === game.u.ux && obj.oy === game.u.uy);

    /* burn_floor_objects() keeps an object pointer that it tries to
     * useupf() multiple times, so obj must survive if plural */
    if (obj.quan > numused)
        otmp = splitobj(obj, numused);
    else
        otmp = obj;
    if (!game.context.mon_moving && costly_spot(otmp.ox, otmp.oy)) {
        /* strchr(u.urooms, *in_rooms(...)) also matches the terminator */
        const r0 = in_rooms(otmp.ox, otmp.oy, 0).charAt(0);
        if (r0 === '' || (game.u.urooms || '').includes(r0))
            await addtobill(otmp, false, false, false);
        else
            await stolen_value(otmp, otmp.ox, otmp.oy, false, false);
    }
    delobj(otmp);
    if (at_u && game.u.uundetected
        && (game.youmonst.data.mflags1 & M.M1_CONCEAL) !== 0) /* hides_under() */
        await hideunder_async(game.youmonst);
}

// C ref: invent.c set_cknown_lknown()
/* set obj->{cknown,lknown} if applicable */
export function set_cknown_lknown(obj) {
    if (Is_container(obj) || obj.otyp === O.STATUE)
        obj.cknown = obj.lknown = 1;
    else if (obj.otyp === O.TIN)
        obj.cknown = 1;
    /* TODO? cknown might be extended to candy bar, where it would mean that
       wrapper's text was known which in turn indicates candy bar's content */
    return;
}

// C ref: invent.c fully_identify_obj()
/* make an object actually be identified; no display updating */
export function fully_identify_obj(otmp) {
    discover_object_iv(otmp.otyp, true, true, true); /* makeknown() */
    if (otmp.oartifact)
        discover_artifact(otmp.oartifact);
    observe_object_iv(otmp, Hallucination());
    otmp.known = otmp.bknown = otmp.rknown = 1;
    set_cknown_lknown(otmp); /* set otmp->{cknown,lknown} if applicable */
    if (otmp.otyp === O.EGG && otmp.corpsenm !== NON_PM)
        learn_egg_type(otmp.corpsenm);
}

// C ref: invent.c identify()
/* ggetobj callback routine; identify an object and give immediate feedback */
export async function identify(otmp) {
    fully_identify_obj(otmp);
    await prinv(null, otmp, 0);
    return 1;
}

// C ref: invent.c menu_identify()
/* menu of unidentified objects; select and identify up to id_limit of them */
async function menu_identify(id_limit) {
    let n, i, first = 1, tryct = 5;
    /* assumptions:  id_limit > 0 and at least one unID'd item is present */

    while (id_limit) {
        const buf = `What would you like to identify ${first ? "first" : "next"}?`;
        const olist = [];
        for (let o = game.invent; o; o = o.nobj)
            olist.push(o);
        const pick_list = [];
        n = await query_objlist_iv(buf, olist, (SIGNAL_NOMENU | SIGNAL_ESCAPE
                                                 | USE_INVLET | INVORDER_SORT),
                                   pick_list, PICK_ANY, not_fully_identified_iv);

        if (n > 0) {
            if (n > id_limit)
                n = id_limit;
            for (i = 0; i < n; i++, id_limit--)
                await identify(pick_list[i].obj);
            if (id_limit)
                wait_synch(); /* Before we loop to pop open another menu */
            first = 0;
        } else if (n === -2) { /* player used ESC to quit menu */
            break;
        } else if (n === -1) { /* no eligible items found */
            await pline("That was all.");
            break;
        } else if (!--tryct) { /* stop re-prompting */
            await pline(thats_enough_tries);
            break;
        } else { /* try again */
            await pline("Choose an item; use ESC to decline.");
        }
    }
}

// C ref: invent.c count_unidentified()
/* count the unidentified items */
export function count_unidentified(objchn) {
    let unid_cnt = 0;

    for (let obj = objchn; obj; obj = obj.nobj)
        if (not_fully_identified_iv(obj))
            ++unid_cnt;
    return unid_cnt;
}

// C ref: invent.c identify_pack()
/* dialog with user to identify a given number of items; 0 means all */
export async function identify_pack(id_limit,
                                    learning_id) { /* T: just read unknown identify scroll */
    let obj;
    let n, unid_cnt = count_unidentified(game.invent);

    if (!unid_cnt) {
        await You(`have already identified ${!learning_id ? "all" : "the rest"} of your possessions.`);
    } else if (!id_limit || id_limit >= unid_cnt) {
        /* identify everything */
        /* TODO:  use fully_identify_obj and cornline/menu/whatever here */
        for (obj = game.invent; obj; obj = obj.nobj) {
            if (not_fully_identified_iv(obj)) {
                await identify(obj);
                if (--unid_cnt < 1)
                    break;
            }
        }
    } else {
        /* identify up to `id_limit' items */
        n = 0;
        if ((game.flags.menu_style ?? MENU_FULL_IV) === MENU_TRADITIONAL_IV)
            do {
                n = await ggetobj("identify", identify, id_limit, false, null);
                if (n < 0)
                    break; /* quit or no eligible items */
            } while ((id_limit -= n) > 0);
        if (n === 0 || n < -1)
            await menu_identify(id_limit);
    }
    /* update_inventory(): no perm_invent */
}

// C ref: invent.c taking_off()
function taking_off(action) {
    return action === "take off" || action === "remove";
}

// C ref: invent.c ckvalidcat()
function ckvalidcat(otmp) {
    /* use allow_category() from pickup.c */
    return allow_category_gg(otmp) ? 1 : 0;
}

// C ref: invent.c ckunpaid()
function ckunpaid(otmp) {
    return (otmp.unpaid || (otmp.cobj && count_unpaid(otmp.cobj))) ? 1 : 0;
}

// C ref: pickup.c collect_obj_classes() -- the object class symbols of the
// chain; returns { ilets, itemcount }.  JS floor piles (here) and
// container contents are arrays, invent an nobj chain.
export function collect_obj_classes(otmp, here, filter) {
    let ilets = '';
    let itemcount = 0;

    void here; /* objchain_items() walks either form */
    for (const o of objchain_items(otmp)) {
        const c = def_oc_syms[o.oclass];
        if (!ilets.includes(c) && (!filter || filter(o)))
            ilets += c;
        itemcount += 1;
    }
    return { ilets, itemcount };
}

// C ref: worn.c nxt_unbypassed_loot() -- like nxt_unbypassed_obj() but
// walks a sortloot() array, skipping entries no longer on listhead's chain
function nxt_unbypassed_loot(lootarray, listhead) {
    const list = objchain_items(listhead);
    for (const la of lootarray) {
        const obj = la.obj;
        const o = list.includes(obj) ? obj : null;
        if (o && !obj.bypass) {
            bypass_obj_gg(obj);
            return obj;
        }
    }
    return null;
}

/* C ref: invent.c removeables[] */
const removeables_gg = [ARMOR_CLASS_GG, WEAPON_CLASS_GG, RING_CLASS_GG,
                        AMULET_CLASS_GG, TOOL_CLASS_GG];

// C ref: invent.c ggetobj() -- Interactive version of getobj - used for
// Drop, Identify, and Takeoff (A).  Return the number of times fn was
// called successfully.  If combo is TRUE, we just use this to get a
// category list.  resultflags, if given, is an object whose 'flags'
// field receives the result flags.
export async function ggetobj(word, fn, mx, combo, resultflags) {
    const g = game;
    let ckfn = null;
    let ofilter = null;
    let takeoff, ident, allflag, m_seen;
    let oletct, iletct, unpaid, oc_of_sym;
    let olets, ilets;
    let extra_removeables;
    let buf = '';

    if (!g.invent) {
        await You(`have nothing to ${word}.`);
        if (resultflags)
            resultflags.flags = ALL_FINISHED_GG;
        return 0;
    }
    if (resultflags)
        resultflags.flags = 0;
    takeoff = ident = allflag = m_seen = false;
    add_valid_menu_class_gg(0); /* reset */
    if (taking_off(word)) {
        takeoff = true;
        ofilter = is_worn;
    } else if (word === "identify") {
        ident = true;
        ofilter = not_fully_identified_iv;
    }

    ilets = collect_obj_classes(g.invent, false, ofilter).ilets;
    iletct = ilets.length;
    unpaid = count_unpaid(g.invent);

    if (ident && !iletct) {
        return -1; /* no further identifications */
    } else if (g.invent) {
        ilets += ' ';
        if (unpaid)
            ilets += 'u';
        if (count_buc(g.invent, BUC_BLESSED_GG, ofilter))
            ilets += 'B';
        if (count_buc(g.invent, BUC_UNCURSED_GG, ofilter))
            ilets += 'U';
        if (count_buc(g.invent, BUC_CURSED_GG, ofilter))
            ilets += 'C';
        if (count_buc(g.invent, BUC_UNKNOWN_GG, ofilter))
            ilets += 'X';
        if (count_justpicked_gg(g.invent))
            ilets += 'P';
        ilets += 'a';
    }
    ilets += 'i';
    if (!combo)
        ilets += 'm'; /* allow menu presentation on request */

    for (;;) {
        const qbuf = `What kinds of thing do you want to ${word}? [${ilets}]`;
        buf = await tty_getlin_gg(qbuf);
        if (buf[0] === '\x1b')
            return 0;
        if (buf.includes('i')) {
            /* applicable inventory letters; if empty, show entire invent */
            let ailets = '';
            if (ofilter)
                for (let otmp = g.invent, nextobj; otmp; otmp = nextobj) {
                    nextobj = otmp.nobj;
                    /* strchr() check: limit overflow items to one '#' */
                    if (ofilter(otmp) && !ailets.includes(otmp.invlet))
                        ailets += otmp.invlet;
                }
            if (await display_inventory(ailets, true) === '\x1b')
                return 0;
        } else
            break;
    }

    extra_removeables = [];
    if (takeoff) {
        /* arbitrary types of items can be placed in the weapon slots
           [any duplicate entries in extra_removeables[] won't matter] */
        if (g.uwep)
            extra_removeables.push(g.uwep.oclass);
        if (g.uswapwep)
            extra_removeables.push(g.uswapwep.oclass);
        if (g.uquiver)
            extra_removeables.push(g.uquiver.oclass);
    }

    olets = [];
    oletct = 0;
    for (const sym of buf) {
        if (sym === ' ')
            continue;
        oc_of_sym = def_char_to_objclass_gg(sym);
        if (takeoff && oc_of_sym !== MAXOCLASSES_GG) {
            if (extra_removeables.includes(oc_of_sym)) {
                ; /* skip rest of takeoff checks */
            } else if (!removeables_gg.includes(oc_of_sym)) {
                await pline("Not applicable.");
                return 0;
            } else if (oc_of_sym === ARMOR_CLASS_GG && !wearing_armor()) {
                await noarmor(false);
                return 0;
            } else if (oc_of_sym === WEAPON_CLASS_GG && !g.uwep && !g.uswapwep
                       && !g.uquiver) {
                await You("are not wielding anything.");
                return 0;
            } else if (oc_of_sym === RING_CLASS_GG && !g.uright && !g.uleft) {
                await You("are not wearing rings.");
                return 0;
            } else if (oc_of_sym === AMULET_CLASS_GG && !g.uamul) {
                await You("are not wearing an amulet.");
                return 0;
            } else if (oc_of_sym === TOOL_CLASS_GG && !g.ublindf) {
                await You("are not wearing a blindfold.");
                return 0;
            }
        }

        if (sym === 'a') {
            allflag = true;
        } else if (sym === 'A') {
            ; /* same as the default */
        } else if (sym === 'u') {
            add_valid_menu_class_gg(sym.charCodeAt(0));
            ckfn = ckunpaid;
        } else if ("BUCXP".includes(sym)) {
            add_valid_menu_class_gg(sym.charCodeAt(0)); /* 'B','U','C','X', or 'P' */
            ckfn = ckvalidcat;
        } else if (sym === 'm') {
            m_seen = true;
        } else if (oc_of_sym === MAXOCLASSES_GG) {
            await You(`don't have any ${sym}'s.`);
        } else {
            if (!olets.includes(oc_of_sym)) {
                add_valid_menu_class_gg(oc_of_sym);
                olets[oletct++] = oc_of_sym;
            }
        }
    }

    if (m_seen) {
        return (allflag
                || (!oletct && ckfn !== ckunpaid && ckfn !== ckvalidcat))
               ? -2 : -3;
    } else if ((g.flags.menu_style ?? MENU_FULL_IV) !== MENU_TRADITIONAL_IV
               && combo && !allflag) {
        return 0;
    } else {
        const cnt = await askchain(() => game.invent, olets, allflag, fn, ckfn,
                                   mx, word);
        /*
         * askchain() has already finished the job in this case
         * so set a special flag to convey that back to the caller
         * so that it won't continue processing.
         * Fix for bug C331-1 reported by Irina Rempt-Drijfhout.
         */
        if (combo && allflag && resultflags)
            resultflags.flags |= ALL_FINISHED_GG;
        return cnt;
    }
}

// C ref: invent.c askchain() -- Walk through the chain starting at objchn
// and ask for all objects with olet in olets (if nonNULL) and satisfying
// ckfn (if nonnull) whether the action in question (i.e., fn) has to be
// performed.  objchn is a function returning the chain's current head
// (C passes struct obj **, since *objchn might change); olets is an array
// of object classes.
export async function askchain(objchn, olets, allflag, fn, ckfn, mx, word) {
    let otmp, otmpo;
    let sym, ilet;
    let cnt = 0, dud = 0, tmp;
    let first;
    let oi = 0; /* index into olets */

    const takeoff = taking_off(word);
    const ident = (word === "identify");
    const take_out = (word === "take out");
    const put_in = (word === "put in");
    const nodot = (word === "nodot" || word === "drop" || ident
                   || takeoff || take_out || put_in);
    const ininv = (objchn() === game.invent);
    const bycat = (menu_class_present_gg('u'.charCodeAt(0))
                   || menu_class_present_gg('B'.charCodeAt(0))
                   || menu_class_present_gg('U'.charCodeAt(0))
                   || menu_class_present_gg('C'.charCodeAt(0))
                   || menu_class_present_gg('X'.charCodeAt(0))
                   || menu_class_present_gg('P'.charCodeAt(0)));

    /* someday maybe we'll sort by 'olets' too (temporarily replace
       flags.packorder and pass SORTLOOT_PACK), but not yet... */
    const sortedchn = sortloot_pk(objchain_items(objchn()).slice(),
                                  SORTLOOT_INVLET_GG, false, null);

    first = true;
    ret: {
        /*
         * Interrogate in the object class order specified.
         * For example, if a person specifies =/ then first all rings
         * will be asked about followed by all wands.  -dgk
         */
        for (;;) { /* nextclass: */
            ilet = 'a'.charCodeAt(0) - 1;
            if (objchain_items(objchn())[0]?.oclass === COIN_CLASS_GG)
                ilet--; /* extra iteration */
            /*
             * Multiple Drop can change the gi.invent chain while it operates
             * (dropping a burning potion of oil while levitating creates
             * an explosion which can destroy inventory items), so simple
             * list traversal is inadequate here.  Use each object's bypass
             * bit to keep track of which list elements have already been
             * processed.
             */
            bypass_objlist_gg(objchn(), false); /* clear chain's bypass bits */
            while ((otmp = nxt_unbypassed_loot(sortedchn, objchn())) !== null) {
                if (ilet === 'z'.charCodeAt(0))
                    ilet = 'A'.charCodeAt(0);
                else if (ilet === 'Z'.charCodeAt(0))
                    ilet = NOINVSYM.charCodeAt(0); /* '#' */
                else
                    ilet++;
                if (olets && oi < olets.length && otmp.oclass !== olets[oi])
                    continue;
                if (takeoff && !is_worn(otmp))
                    continue;
                if (ident && !not_fully_identified_iv(otmp))
                    continue;
                if (ckfn && !ckfn(otmp))
                    continue;
                if (bycat && !ckvalidcat(otmp))
                    continue;
                if (!allflag) {
                    const let_ = String.fromCharCode(ilet);
                    let qpfx = '';
                    if (first) {
                        /* traditional_loot() skips prompting when only one
                           class of objects is involved, so prefix the first
                           object being queried here with an explanation why */
                        if (take_out || put_in)
                            qpfx = `${highc_gg(word[0])}${word.slice(1)}: `;
                        first = false;
                    }
                    /* safeq_xprname() for inventory, else doname() */
                    const qbuf = safe_qbuf_gg(qpfx, "?", otmp,
                                              ininv ? (o) => xprname(o, null, let_, !nodot, 0, 0)
                                                    : doname,
                                              "item");
                    /* nyaq(qbuf) or nyNaq(qbuf), bypassing canned input
                       for ^A */
                    sym = await tty_yn_function_gg(qbuf,
                                                   (takeoff || ident || otmp.quan < 2)
                                                       ? "ynaq" : "yn#aq",
                                                   'n');
                } else
                    sym = 'y';

                otmpo = otmp;
                if (sym === '#') {
                    /* Number was entered; split the object unless it
                       corresponds to 'all'.  2 special cases: cursed
                       loadstones and welded weapons (eg, multiple daggers)
                       will remain as merged unit; done to avoid splitting
                       an object that won't be droppable (even if we're
                       picking up rather than dropping). */
                    sym = 'y';
                    if (game.yn_number < otmp.quan && splittable(otmp))
                        otmp = splitobj(otmp, game.yn_number);
                }
                switch (sym) {
                case 'a':
                    allflag = 1;
                    /*FALLTHRU*/
                case 'y':
                    tmp = await fn(otmp);
                    if (tmp <= 0) {
                        if (container_gone_gg(fn)) {
                            /* otmp caused magic bag to explode;
                               both are now gone */
                            otmp = null; /* and return */
                        } else if (otmp && otmp !== otmpo) {
                            /* split occurred, merge again */
                            unsplitobj_gg(otmp);
                        }
                        if (tmp < 0)
                            break ret;
                    }
                    cnt += tmp;
                    if (--mx === 0)
                        break ret;
                    /*FALLTHRU*/
                case 'n':
                    if (nodot)
                        dud++;
                    /*FALLTHRU*/
                default:
                    break;
                case 'q':
                    /* special case for seffects() */
                    if (ident)
                        cnt = -1;
                    break ret;
                }
            }
            if (olets && oi < olets.length && ++oi < olets.length)
                continue; /* goto nextclass */
            break;
        }

        if (!takeoff && (dud || cnt))
            await pline("That was all.");
        else if (!dud && !cnt)
            await pline("No applicable objects.");
    }
    /* ret: unsortloot(&sortedchn); */
    /* can't just clear bypass bit of items in objchn because the action
       applied to selected ones might move them to a different chain */
    clear_bypasses_gg();
    return cnt;
}


/* C ref: rm.h SURFACE_AT() */
function SURFACE_AT_iv(x, y) {
    const lev = game.level.at(x, y);
    return (lev.typ === DRAWBRIDGE_UP_IV) ? db_under_typ_iv(lev.drawbridgemask || 0)
                                          : lev.typ;
}

// C ref: mkobj.c extract_nobj() -- for the hero's inventory chain
function extract_nobj_invent(obj) {
    let curr, prev;

    for (prev = null, curr = game.invent; curr; prev = curr, curr = curr.nobj) {
        if (curr === obj) {
            if (prev)
                prev.nobj = curr.nobj;
            else
                game.invent = curr.nobj;
            break;
        }
    }
    if (!curr)
        throw new Error('extract_nobj: object lost'); /* panic() */
    obj.where = 'OBJ_FREE';
    obj.nobj = null;
}

// C ref: invent.c reassign()
/* give consecutive letters to every item in inventory (for !fixinv mode);
   gold is always forced to '$' slot at head of list */
export function reassign() {
    let i;
    let obj, prevobj, goldobj;

    /* first, remove [first instance of] gold from invent, if present */
    prevobj = goldobj = null;
    for (obj = game.invent; obj; prevobj = obj, obj = obj.nobj)
        if (obj.oclass === O.COIN_CLASS) {
            goldobj = obj;
            if (prevobj)
                prevobj.nobj = goldobj.nobj;
            else
                game.invent = goldobj.nobj;
            break;
        }
    /* second, re-letter the rest of the list */
    for (obj = game.invent, i = 0; obj; obj = obj.nobj, i++)
        obj.invlet = (i < 26) ? String.fromCharCode(0x61 + i) /* 'a' + i */
                     : (i < 52) ? String.fromCharCode(0x41 + i - 26) /* 'A' + i - 26 */
                       : NOINVSYM;
    /* third, assign gold the "letter" '$' and re-insert it at head */
    if (goldobj) {
        goldobj.invlet = GOLD_SYM;
        goldobj.nobj = game.invent;
        game.invent = goldobj;
    }
    if (i >= 52)
        i = 52 - 1;
    game.lastinvnr = i;
}

// C ref: invent.c check_invent_gold()
export function check_invent_gold(why) { /* 'why' == caller in case of warning */
    let goldstacks = 0, wrongslot = 0;

    /* there should be at most one stack of gold in invent, in slot '$' */
    for (let otmp = game.invent; otmp; otmp = otmp.nobj)
        if (otmp.oclass === O.COIN_CLASS) {
            ++goldstacks;
            if (otmp.invlet !== GOLD_SYM)
                ++wrongslot;
        }

    if (goldstacks > 1 || wrongslot > 0) {
        console.error(`impossible: ${why}: ${(wrongslot > 1) ? "gold in wrong slots"
                      : (wrongslot > 0) ? "gold in wrong slot" : ""}${
                      (wrongslot > 0 && goldstacks > 1) ? " and " : ""}${
                      (goldstacks > 1) ? "multiple gold stacks" : ""}`);
        return true; /* gold can be #adjusted */
    }

    return false; /* gold can't be #adjusted */
}

// C ref: invent.c adjust_ok()
/* normal getobj callback for item to #adjust; excludes gold */
function adjust_ok(obj) {
    if (!obj || obj.oclass === O.COIN_CLASS)
        return GETOBJ_EXCLUDE;

    return GETOBJ_SUGGEST;
}

// C ref: invent.c adjust_gold_ok()
/* getobj callback for item to #adjust if gold is wonky; allows gold */
function adjust_gold_ok(obj) {
    if (!obj)
        return GETOBJ_EXCLUDE;

    return GETOBJ_SUGGEST;
}

// C ref: invent.c doorganize()
/* #adjust command: inventory organizer by Del Lamb */
export async function doorganize() {
    /* when no invent, or just gold in '$' slot, there's nothing to adjust */
    if (!game.invent || (game.invent.oclass === O.COIN_CLASS
                         && game.invent.invlet === GOLD_SYM
                         && !game.invent.nobj)) {
        await You(`aren't carrying anything ${
                  !game.invent ? "to adjust" : "adjustable"}.`);
        return ECMD_OK;
    }

    if (!invlet_constant())
        reassign();

    /* filter passed to getobj() depends upon gold sanity */
    const adjust_filter = check_invent_gold("adjust") ? adjust_gold_ok
                                                      : adjust_ok;

    /* get object the user wants to organize (the 'from' slot) */
    const obj = await getobj("adjust", adjust_filter,
                             GETOBJ_PROMPT | GETOBJ_ALLOWCNT);

    return doorganize_core(obj);
}

// C ref: invent.c display_used_invlets()
/* menu of the inventory letters in use, except avoidlet; returns the one
   picked, or ESC when cancelled */
async function display_used_invlets(avoidlet) {
    if (!game.invent)
        return null;
    const win = tty_create_nhwindow(NHW_MENU);
    const sortpack = game.flags.sortpack ?? true;
    const others = [...objchain_items(game.invent)].filter(obj => obj.invlet !== avoidlet);

    tty_start_menu(win, MENU_BEHAVE_STANDARD);
    for (const oclass of sortpack ? inv_order() : [0]) {
        const listed = others.filter(obj => !sortpack || obj.oclass === oclass);
        if (sortpack && listed.length)
            add_menu_heading(win, let_to_name(oclass, false, false));
        for (const otmp of listed)
            tty_add_menu(win, menu_glyphinfo(obj_to_glyph(otmp, rn2_on_display_rng)),
                         otmp.invlet, otmp.invlet, 0, ATR_NONE, NO_COLOR,
                         doname(otmp), MENU_ITEMFLAGS_NONE);
    }
    tty_end_menu(win, "Inventory letters used:");
    const { n, selected } = await tty_select_menu(win, PICK_ONE);
    await tty_destroy_nhwindow(win);
    return (n > 0) ? selected[0].item : !n ? null : '\x1b';
}

// C ref: invent.c adjust_split()
/* alternate version of #adjust used by itemactions() for splitting */
export async function adjust_split() {
    let obj;
    let splitamount = 0;

    /* invlet should be queued so no getobj prompting is expected */
    obj = await getobj("split", adjust_ok, 0 /* GETOBJ_NOFLAGS */);
    if (!obj || obj.quan < 2 || obj.otyp === O.GOLD_PIECE)
        return ECMD_FAIL_IV; /* caller has set things up to avoid this */

    if (obj.quan === 2) {
        splitamount = 1;
    } else {
        /* get first digit; doesn't wait for <return> */
        const dig = await tty_yn_function("Split off how many?", null, '\0', true);
        if (!(dig >= '0' && dig <= '9')) {
            await pline(Never_mind);
            return ECMD_CANCEL_IV;
        }
        /* got first digit, get more until next non-digit (except for
           backspace/delete which will take away most recent digit and
           keep going; we expect one of ' ', '\n', or '\r') */
        const let_ = String.fromCharCode(
            await get_count(null, dig.charCodeAt(0), 0, 'adjust_split_count',
                            GC_ECHOFIRST | GC_CONDHIST));
        splitamount = game.adjust_split_count;
        if (let_ === '\x1b' || !quitchars.includes(let_)) {
            await pline(Never_mind);
            return ECMD_CANCEL_IV;
        }
    }
    if (splitamount < 1 || splitamount >= obj.quan) {
        const Amount = "Amount to split from current stack must be";

        if (splitamount < 1)
            await pline(`${Amount} at least 1.`);
        else
            await pline(`${Amount} less than ${obj.quan}.`);
        return ECMD_CANCEL_IV;
    }

    /* normally a split would take place in getobj() if player supplies
       a count there, so doorganize_core() figures out 'splitamount'
       from the object; it will undo the split if player cancels while
       selecting the destination slot */
    obj = splitobj(obj, splitamount);
    return doorganize_core(obj);
}

// C ref: invent.c doorganize_core()
async function doorganize_core(obj) {
    let otmp, splitting, bumped;
    let ix, trycnt;
    let let_;
    const GOLD_INDX = 0, GOLD_OFFSET = 1;
    const OVRFLW_INDX = GOLD_OFFSET + invlet_basic; /* past gold+2*26 letters */
    let lets; /* room for '$a-zA-Z#' */
    let qbuf;
    let objname, otmpname;
    let adj_type;
    let ever_mind = false;

    if (!obj)
        return ECMD_CANCEL_IV;

    /* can only be gold if check_invent_gold() found a problem:  multiple '$'
       stacks and/or gold in some other slot, otherwise (*adjust_filter)()
       won't allow gold to be picked; if player has picked any stack of gold
       as #adjust 'from' slot, we'll force the 'to' slot to be '$' below */
    const isgold = (obj.oclass === O.COIN_CLASS);

    /* figure out whether user gave a split count to getobj() */
    splitting = bumped = null;
    for (otmp = game.invent; otmp; otmp = otmp.nobj)
        if (otmp.nobj === obj) { /* knowledge of splitobj() operation */
            if (otmp.invlet === obj.invlet)
                splitting = otmp;
            break;
        }

    /* merged(); C's merged() gives the "comparing" message itself */
    const do_merged = async (r) => {
        const res = merged(r);
        if (res && r.learned)
            await pline("You learn more about your items by comparing them.");
        return res;
    };

    /* initialize the list with all lower and upper case letters */
    lets = new Array(1 + invlet_basic + 1 + 1);
    lets[GOLD_INDX] = (obj.oclass === O.COIN_CLASS) ? GOLD_SYM : ' ';
    ix = GOLD_OFFSET;
    for (let c = 97; c <= 122; c++)
        lets[ix++] = String.fromCharCode(c); /* 'a'..'z' */
    for (let c = 65; c <= 90; c++)
        lets[ix++] = String.fromCharCode(c); /* 'A'..'Z' */
    lets[OVRFLW_INDX] = ' ';
    lets[lets.length - 1] = '\0';
    /* for floating inv letters, truncate list after the first open slot */
    if (!invlet_constant() && (ix = inv_cnt_iv(false)) < invlet_basic)
        lets[ix + (splitting ? 1 : 2)] = '\0';

    /* blank out all the letters currently in use in the inventory
       except those that will be merged with the selected object */
    for (otmp = game.invent; otmp; otmp = otmp.nobj)
        if (otmp !== obj && !mergable(otmp, obj)) {
            let_ = otmp.invlet;
            if (let_ >= 'a' && let_ <= 'z')
                lets[GOLD_OFFSET + let_.charCodeAt(0) - 97] = ' ';
            else if (let_ >= 'A' && let_ <= 'Z')
                lets[GOLD_OFFSET + let_.charCodeAt(0) - 65 + 26] = ' ';
            /* overflow defaults to off, but it we find a stack using that
               slot, switch to on -- the opposite of normal invlet handling */
            else if (let_ === NOINVSYM)
                lets[OVRFLW_INDX] = NOINVSYM;
        }

    /* compact the list by removing all the blanks */
    let compacted = '';
    for (ix = 0; lets[ix] !== '\0'; ix++)
        if (lets[ix] !== ' ')
            compacted += lets[ix];
    /* and by dashing runs of letters */
    if (compacted.length > 5)
        compacted = compactify(compacted);
    lets = compacted;

    /* get 'to' slot to use as destination */
    if (!splitting)
        qbuf = "Adjust letter";
    else /* note: splitting->quan is the amount being left in original slot */
        qbuf = `Split ${obj.quan}`;
    qbuf += ` to what [${lets}]${game.invent ? " (? see used letters)" : ""}?`;
    let noadjust = false;
    for (trycnt = 1; ; ++trycnt) {
        let_ = !isgold ? await tty_yn_function(qbuf, null, '\0', true) /* yn_function() */
                       : GOLD_SYM;
        if (let_ === '?' || let_ === '*')
        {
            let_ = await display_used_invlets(splitting ? obj.invlet : null);
            if (!let_)
                continue;
            if (let_ === '\x1b') {
                noadjust = true;
                break;
            }
        }
        if (quitchars.includes(let_)
            /* adjusting to same slot is meaningful since all
               compatible stacks get collected along the way,
               but splitting to same slot is not */
            || (splitting && let_ === obj.invlet)) {
            noadjust = true;
            break;
        } else if (let_ === GOLD_SYM && obj.oclass !== O.COIN_CLASS) {
            await pline(`Only gold coins may be moved into the '${GOLD_SYM}' slot.`);
            ever_mind = true;
            noadjust = true;
            break;
        }
        /* letter() classifies '@' as one; compactify() can put '-' in lets;
           the only thing of interest that strchr() might find is '$' or '#'
           since letter() catches everything else that we put into lets[] */
        if ((letter(let_) && let_ !== '@') || (lets.includes(let_) && let_ !== '-'))
            break; /* got one */
        if (trycnt === 5) {
            noadjust = true;
            break;
        }
        await pline("Select an inventory slot letter."); /* else try again */
    }
    if (noadjust) {
        /* noadjust: */
        if (splitting)
            await do_merged({ otmp: splitting, obj });
        if (!ever_mind)
            await pline(Never_mind);
        return ECMD_OK;
    }

    const collect = (let_ === obj.invlet);
    /* change the inventory and print the resulting item */
    adj_type = collect ? "Collecting:"
               : !splitting ? "Moving:"
                 : "Splitting:";

    /*
     * don't use freeinv/addinv to avoid double-touching artifacts,
     * dousing lamps, losing luck, cursing loadstone, etc.
     */
    extract_nobj_invent(obj);

    for (otmp = game.invent; otmp; ) {
        otmpname = has_oname(otmp) ? otmp.oextra.oname : null;
        /* it's tempting to pull this outside the loop, but merged() could
           free ONAME(obj) [via obfree()] and replace it with ONAME(otmp) */
        objname = has_oname(obj) ? obj.oextra.oname : null;

        if (collect) {
            /* Collecting: #adjust an inventory stack into its same slot;
               keep it there and merge other compatible stacks into it.
               Traditional inventory behavior is to merge unnamed stacks
               with compatible named ones; we only want that if it is
               the 'from' stack (obj) with a name and candidate (otmp)
               without one, not unnamed 'from' with named candidate. */
            const r = { otmp, obj };
            if ((!otmpname || (objname && objname === otmpname))
                && await do_merged(r)) {
                /*adj_type = "Collecting:"; //already set to this*/
                obj = otmp = r.otmp;
                otmp = otmp.nobj;
                extract_nobj_invent(obj);
                continue; /* otmp has already been updated */
            }
        } else if (otmp.invlet === let_) {
            /* Merging: when from and to are compatible */
            let r = { otmp, obj };
            if ((!otmpname || (objname && objname === otmpname))
                && await do_merged(r)) {
                adj_type = "Merging:";
                obj = otmp = r.otmp;
                otmp = otmp.nobj;
                extract_nobj_invent(obj);
                break; /* otmp has been updated and we're done merging */
            }
            /* Moving or splitting: don't merge extra compatible stacks.
               Found 'otmp' in destination slot; merge if compatible,
               otherwise bump whatever is there to an open slot. */
            if (!splitting) {
                adj_type = "Swapping:";
                otmp.invlet = obj.invlet;
            } else {
                /* strip 'from' name if it has one */
                if (objname && !obj.oartifact)
                    obj.oextra.oname = ''; /* ONAME(obj) = (char *) 0 */
                if (!mergable(otmp, obj)) {
                    /* won't merge; put 'from' name back */
                    if (objname)
                        obj.oextra.oname = objname;
                } else {
                    /* will merge; discard 'from' name */
                    if (objname)
                        objname = null;
                }

                r = { otmp, obj };
                if (await do_merged(r)) {
                    adj_type = "Splitting and merging:";
                    obj = otmp = r.otmp;
                    extract_nobj_invent(obj);
                } else if (inv_cnt_iv(false) >= invlet_basic) {
                    await do_merged({ otmp: splitting, obj }); /* undo split */
                    /* "knapsack cannot accommodate any more items" */
                    await pline("Your pack is too full."); /* Your() */
                    return ECMD_OK;
                } else {
                    bumped = otmp;
                    extract_nobj_invent(bumped);
                }
            } /* moving vs splitting */
            break; /* not collecting and found 'to' slot */
        } /* collect */
        otmp = otmp.nobj;
    }

    /* inline addinv; insert loose object at beginning of inventory */
    obj.invlet = let_;
    obj.nobj = game.invent;
    obj.where = 'OBJ_INVENT';
    game.invent = obj;
    reorder_invent();
    if (bumped) {
        /* splitting the 'from' stack is causing an incompatible
           stack in the 'to' slot to be moved into an open one;
           we need to do another inline insertion to inventory */
        assigninvlet(bumped);
        bumped.nobj = game.invent;
        bumped.where = 'OBJ_INVENT';
        game.invent = bumped;
        reorder_invent();
    }

    /* messages deferred until inventory has been fully reestablished */
    await prinv(adj_type, obj, 0);
    if (bumped)
        await prinv("Moving:", bumped, 0);
    if (splitting)
        clear_splitobjs(); /* reset splitobj context */
    /* update_inventory(): no perm_invent */
    return ECMD_OK;
}


// C ref: invent.c invdisp_nothing()
/* used by display_minventory() and display_cinventory() */
async function invdisp_nothing(hdr, txt) {
    let win;

    win = tty_create_nhwindow(NHW_MENU);
    tty_start_menu(win, MENU_BEHAVE_STANDARD);
    add_menu_heading(win, hdr);
    add_menu_str(win, "");
    add_menu_str(win, txt);
    tty_end_menu(win, null);
    await tty_select_menu(win, PICK_NONE); /* free(selected): nothing kept */
    await tty_destroy_nhwindow(win);
    return;
}

// C ref: invent.c worn_wield_only()
/* query_objlist callback: return things that are worn or wielded */
function worn_wield_only(obj) {
    /* check for things that *are* worn or wielded (only used for monsters,
       so we don't worry about excluding W_CHAIN, W_ARTI and the like) */
    return !!obj.owornmask;
}

// C ref: invent.c display_binventory()
/* list the items buried at <x,y>, and those under water or lava there;
   returns how many there are */
export async function display_binventory(x, y, as_if_seen) {
    let underwhat = "here", n2 = 0;
    const pile = level_objects_at(x, y);
    /* if hero is underwater, player should use the normal look_here command
       instead of probing */
    if (is_pool_or_lava(x, y) && !Underwater() && pile.length) {
        const [obj] = pile, liquid = hliquid(is_pool(x, y) ? "water" : "lava");
        n2 = pile.length;
        if (n2 === 1) {
            const plural = is_plural(obj);
            await There(`${plural ? "are" : "is"} ${doname(obj)} under the ${liquid} here.`);
            /* "pair of boots" is singular but "beneath it" sounds strange */
            underwhat = plural || pair_of(obj) ? "under them" : "beneath it";
        } else {
            await query_objlist(`Things that are under the ${liquid} here:`, pile, BY_NEXTHERE,
                                [], PICK_NONE, () => true);
            underwhat = "beneath them";
        }
    }
    const buried = (game.level.buriedobjlist || []).filter(o => o.ox === x && o.oy === y);
    if (as_if_seen)
        buried.forEach(o => observe_object(o));
    if (buried.length)
        await query_objlist(`Things that are buried ${underwhat}:`, buried, INVORDER_SORT,
                            [], PICK_NONE, () => true);
    return buried.length + n2;
}

// C ref: invent.c display_cinventory()
/*
 * Display the contents of a container in inventory style.
 * Currently, this is only used for statues, via wand of probing.
 * [No longer true; also used for boxes when #force and #tip...]
 */
export async function display_cinventory(obj) {
    const qbuf = safe_qbuf_gg("Contents of ", ":", obj, doname, "that");

    if (obj.cobj?.length)
        await query_objlist_iv(qbuf, obj.cobj, INVORDER_SORT, [], PICK_NONE,
                            allow_all_iv);
    else
        await invdisp_nothing(qbuf, "(empty)");
    obj.cknown = 1;
}

// C ref: invent.c display_minventory()
/*
 * Display a monster's inventory.
 * Returns a pointer to the object from the monster's inventory selected
 * or NULL if nothing was selected.
 *
 * By default, only worn and wielded items are displayed.  The caller
 * can pick one.  Modifier flags are:
 *
 *      PICK_NONE, PICK_ONE - standard menu control
 *      PICK_ANY            - allowed, but we only return a single object
 *      MINV_NOLET          - nothing selectable
 *      MINV_ALL            - display all inventory
 */
export async function display_minventory(
    mon,    /* monster whose minvent we're showing */
    dflags, /* control over what to display */
    title) { /* menu title */
    const g = game;
    let ret;
    let tmp;
    let n;
    const selected = [];
    const minvent = mon.minvent || [];
    const do_all = (dflags & MINV_ALL_IV) !== 0,
        incl_hero = (do_all && engulfing_u_iv(mon)),
        have_inv = (minvent.length > 0),
        have_any = (have_inv || incl_hero),
        pickings = (dflags & MINV_PICKMASK_IV);

    tmp = `${s_suffix_iv(noit_Monnam_iv(mon))} ${do_all ? "possessions" : "armament"}:`;

    if (do_all ? have_any : (mon.misc_worn_check || mon.mw /* MON_WEP(mon) */)) {
        /* Fool the 'weapon in hand' routine into
         * displaying 'weapon in claw', etc. properly.
         */
        g.youmonst.data = mon.data;
        /* in case inside a shop, don't append "for sale" prices */
        if (!g.iflags) g.iflags = {};
        g.iflags.suppress_price = (g.iflags.suppress_price || 0) + 1;

        /* &(mon->minvent): the C chain is newest first */
        n = await query_objlist_iv(title ? title : tmp, minvent.slice().reverse(),
                                   (INVORDER_SORT | (incl_hero ? INCLUDE_HERO_IV : 0)),
                                   selected, pickings,
                                   do_all ? allow_all_iv : worn_wield_only);

        g.iflags.suppress_price--;
        /* was 'set_uasmon();' but that potentially has side-effects */
        g.youmonst.data = mons_iv[g.u.umonnum]; /* basic part of set_uasmon() */
    } else {
        await invdisp_nothing(title ? title : tmp, "(none)");
        n = 0;
    }

    if (n > 0) {
        ret = selected[0].obj;
    } else
        ret = null;
    return ret;
}

// C ref: invent.c count_contents()
/* count the objects inside a container */
export function count_contents(
    container,
    nested,     /* include contents of any nested containers */
    quantity,   /* count all vs count separate stacks        */
    everything, /* all objects vs only unpaid objects        */
    newdrop) {  /* on floor, but hero-owned items haven't
                 * been marked no_charge yet and shop-owned
                 * items are still marked unpaid -- used
                 * when asking the player whether to sell    */
    let shoppy = false;
    let count = 0;

    if (!everything && !newdrop) {
        let topc;
        let loc;

        for (topc = container; topc.where === 'OBJ_CONTAINED';
             topc = topc.ocontainer)
            continue;
        if (topc.where === 'OBJ_FLOOR' && (loc = get_obj_location(topc, 0)) != null)
            shoppy = costly_spot(loc[0], loc[1]);
    }
    for (const otmp of container.cobj || []) {
        if (nested && otmp.cobj && otmp.cobj.length) /* Has_contents() */
            count += count_contents(otmp, nested, quantity, everything,
                                    newdrop);
        if (everything || otmp.unpaid || (shoppy && !otmp.no_charge))
            count += quantity ? otmp.quan : 1;
    }
    return count;
}
