// wizcmds.js — wizard-mode commands.
// C ref: wizcmds.c
//
// Ported so far: #levelchange (wiz_level_change(), with exper.c losexp()
// and pluslvl()), ^I (wiz_identify()), #wizintrinsic (wiz_intrinsic())
// and the ^W wish (wiz_wish(), zap.c makewish(), with invent.c
// hold_another_object()).

import { game } from './gstate.js';
import { livelog_printf } from './display.js';
import { LL_CONDUCT, LL_WISH, LL_ARTIFACT } from './const.js';
import { pline } from './display.js';
import { tty_getlin } from './wintty.js';
import { MAXULEV, IRONBARS, ICE, Is_airlevel, Is_waterlevel, ONAME_WISH,
    NHW_TEXT, COLNO, ROWNO, u_at, DIED, next2u, SUPPRESS_IT, SUPPRESS_HALLUCINATION, has_mgivenname, SUPPRESS_SADDLE,
    ARTICLE_YOUR, ARTICLE_THE, ARTICLE_A, XKILL_NOMSG, ECMD_CANCEL, ARM, LOW_PM, G_GONE, G_EXTINCT, G_GENOD, NEUTRAL,
    Is_stronghold, Is_botlevel, NON_PM, MGIVENNAME, MIGR_EXACT_XY, MM_NOMSG, MIGR_RANDOM, IS_WALL, SDOOR, WM_MASK,
    CORR, IS_ROOM, IS_DOOR, STONE, In_endgame, COLD_RES, LS_OBJECT, LS_MONSTER, MON_OFFMAP, ACH_MINE_PRIZE,
    ACH_SOKO_PRIZE, PICK_ONE, isok,
         ONAME_KNOW_ARTI } from './const.js';
import { rn1 } from './rng.js';
import { readobjnam_async, doname, The, aobjnam } from './objnam.js';
import { splitobj } from './mkobj.js';
import { freeinv } from './invent.js';
import { dropx, dropy } from './do.js';
import { hitfloor } from './dothrow.js';
import { can_reach_floor } from './engrave.js';
import { observe_object } from './o_init.js';
import { Blind, Hallucination } from './youprop.js';
import { artifact_origin, touch_artifact } from './artifact.js';
import { place_object, obj_extract_self } from './mkobj.js';
import { addinv } from './u_init.js';
import { prinv } from './invent.js';
import * as O from './objects.js';
import { create_particular } from './read.js';
import { losexp, pluslvl } from './exper.js';
import { near_capacity, inv_cnt } from './hack.js';
import { encumber_msg } from './pickup.js';
import { MOD_ENCUMBER, Upolyd } from './const.js';
import { NHW_MENU, MENU_BEHAVE_STANDARD, MENU_ITEMFLAGS_NONE, PICK_ANY, TIMEOUT,
         HALLUC_RES, FIRE_RES, SICK, SLIMED, STONED, BLINDED, DEAF, HALLUC,
         STUNNED, VOMITING, WARN_OF_MON, GLIB, LEVITATION, FLYING,
         PROT_FROM_SHAPE_CHANGERS, WWALKING, SICK_VOMITABLE, SICK_NONVOMITABLE,
         KILLED_BY } from './const.js';
import { NO_COLOR, ATR_NONE } from './terminal.js';
import { rn2 } from './rng.js';
import { tty_create_nhwindow, tty_start_menu, tty_add_menu, tty_end_menu,
    tty_putstr, tty_display_nhwindow, tty_yn_function,
         tty_select_menu, tty_destroy_nhwindow, add_menu_str } from './wintty.js';
import { property_by_index } from './timeout.js';
import { make_blinded, make_deaf, make_hallucinated, make_sick, make_slimed,
         make_stoned, make_stunned, make_vomiting, make_glib,
         incr_itimeout } from './potion.js';
import { float_vs_flight, polyself } from './polyself.js';
import { pooleffects } from './hack.js';
import { docrt } from './display.js';
import { display_inventory } from './invent.js';
import { cmd_from_func } from './cmd.js';
import { uhis } from './mhitu.js';
import { CONFUSION, POLY_CONTROLLED } from './const.js';
import { map_trap, map_engraving } from './display.js';
import { do_mapping, findit } from './detect.js';
import { print_dungeon } from './dungeon.js';
import { setuqwep } from './wield.js';
import { Fumbling } from './youprop.js';
import { u_safe_from_fatal_corpse, st_all } from './pickup.js';
import { rescham } from './mon.js';
import { level_key } from './ext_events.js';
import { rumor_check_rows } from './rumors.js';
import { flip_level_rnd, flip_level } from './sp_lev.js';
import { setpaid } from './shk.js';
import { ballrelease, unplacebc, placebc } from './ball.js';
import { maybe_reset_pick } from './lock.js';
import { reset_utrap, set_uinwater } from './trap.js';
import { get_freeing_nhfile } from './files.js';
import { savelev } from './save.js';
import { close_nhfile } from './sfbase.js';
import { vision_reset } from './vision.js';
import { initrack } from './track.js';
import { deliver_splev_message } from './questpgr.js';
import { getpos } from './getpos.js';
import { mon_nam, x_monnam, mon_pmname, pmname, Mgender } from './do_name.js';
import { PM_SAMURAI, AD_PHYS, NUMMONS, mons, G_UNIQ, PM_GRID_BUG } from './monsters.js';
import { done } from './end.js';
import { m_at, nonliving, makemon, rndmonst } from './makemon.js';
import { upstart, plur } from './hacklib.js';
import { olfaction, mstrength, monsndx } from './mondata.js';
import { body_part, remove_achievement } from './insight.js';
import { glyph_is_monster } from './pager.js';
import { migrate_to_level, keepdogs, losedogs } from './dog.js';
import { Invocation_lev, mklev } from './mklev.js';
import { unmap_invisible, There, canspotmon, You, glyph_at, map_invisible, glyph_is_invisible, cls,
    flush_screen } from './display.js';
import { u_on_rndspot, u_collide_m } from './do.js';
import { mhurtle, hurtle } from './dothrow.js';
import { Warn_of_mon } from './youprop.js';
import { check_special_room } from './hack.js';
import { propertynames, mon_is_local } from './timeout.js';
import { paranoid_query, getdir } from './cmd.js';
import { on_level, get_level, depth, ledger_no, Is_special, On_W_tower_level, In_W_tower,
    rm_mapseen } from './dungeon.js';
import { xkilled, monkilled, dmonsfree, usmellmon, DEADMONSTER, mongone_async,
    kill_genocided_monsters } from './mon.js';
import { level_objects_at } from './mkobj.js';
import { bury_objs, may_dig } from './dig.js';

// C ref: wizcmds.c wiz_level_change() -- #levelchange
export async function wiz_level_change() {
    const u = game.u;
    let newlevel = 0;
    let ret;

    let buf = await tty_getlin("To what experience level do you want to be set?");
    buf = buf.replace(/[ \t]+/g, ' ').trim(); /* mungspaces() */
    if (buf[0] === '\x1b' || buf === '')
        ret = 0;
    else {
        /* sscanf(buf, "%d%c", &newlevel, &dummy) */
        const m = /^([+-]?\d+)(.?)/.exec(buf);
        ret = m ? (m[2] ? 2 : 1) : 0;
        if (m) newlevel = parseInt(m[1], 10);
    }

    if (ret !== 1) {
        await pline("Never mind.");
        return 0; /* ECMD_OK */
    }
    if (newlevel === u.ulevel) {
        await pline("You are already that experienced."); /* You() */
    } else if (newlevel < u.ulevel) {
        if (u.ulevel === 1) {
            await pline("You are already as inexperienced as you can get.");
            return 0;
        }
        if (newlevel < 1)
            newlevel = 1;
        while (u.ulevel > newlevel)
            await losexp("#levelchange");
    } else {
        if (u.ulevel >= MAXULEV) {
            await pline("You are already as experienced as you can get.");
            return 0;
        }
        if (newlevel > MAXULEV)
            newlevel = MAXULEV;
        while (u.ulevel < newlevel)
            await pluslvl(false);
    }
    /* blessed full healing or restore ability won't fix any lost levels */
    u.ulevelmax = u.ulevel;
    return 0; /* ECMD_OK */
}

const MAXWISHTRY = 5;
const thats_enough_tries = "That's enough tries!";

// C ref: invent.c hold_another_object()
export async function hold_another_object(obj, drop_fmt, drop_arg, hold_msg) {
    if (!Blind())
        observe_object(obj); /* maximize mergeability */
    if (obj.oartifact) {
        /* place_object may change these */
        const crysknife = (obj.otyp === O.CRYSKNIFE);
        const oerode = obj.oerodeproof;
        const wasUpolyd = Upolyd();

        /* in case touching this object turns out to be fatal */
        place_object(obj, game.u.ux, game.u.uy);

        if (!(await touch_artifact(obj, game.youmonst))) {
            obj_extract_self(obj); /* remove it from the floor */
            await dropy(obj);      /* now put it back again :-) */
            return obj;
        } else if (wasUpolyd && !Upolyd()) {
            /* lose your grip if you revert your form */
            if (drop_fmt)
                await pline(drop_fmt.replace('%s', drop_arg ?? ''));
            obj_extract_self(obj);
            await dropy(obj);
            return obj;
        }
        obj_extract_self(obj);
        if (crysknife) {
            obj.otyp = O.CRYSKNIFE;
            obj.oerodeproof = oerode;
        }
    }
    let drop_it = false;
    if (Fumbling()) {
        obj.nomerge = 1;
        /* dropping expects obj to be in invent; since it's going to be
           dropped, avoid perminv update when temporarily adding it */
        obj = await addinv(obj); /* addinv_core0(obj, NULL, FALSE) */
        drop_it = true; /* goto drop_it */
    } else if (obj.otyp === O.CORPSE
               && !u_safe_from_fatal_corpse(obj, st_all)
               && obj.wishedfor) {
        obj.wishedfor = 0;
        obj = await addinv(obj); /* addinv_core0(obj, NULL, FALSE) */
        drop_it = true; /* goto drop_it */
    } else {
        const oquan = obj.quan;
        let prev_encumbr = near_capacity(); /* before addinv() */

        /* encumbrance limit is max( current_state, pickup_burden );
           this used to use hardcoded MOD_ENCUMBER (stressed) instead
           of the 'pickup_burden' option (which defaults to stressed) */
        const pickup_burden = game.flags.pickup_burden ?? MOD_ENCUMBER;
        if (prev_encumbr < pickup_burden)
            prev_encumbr = pickup_burden;
        obj = await addinv(obj); /* addinv_core0(obj, NULL, FALSE) */
        if (inv_cnt(false) > 52 /* invlet_basic */
            || ((obj.otyp !== O.LOADSTONE || !obj.cursed)
                && near_capacity() > prev_encumbr)) {
            /* undo any merge which took place */
            if (obj.quan > oquan)
                obj = splitobj(obj, oquan);
            drop_it = true; /* goto drop_it */
        } else {
            if (game.flags.autoquiver && !game.uquiver && !obj.owornmask
                && (O.is_missile(obj) || O.ammo_and_launcher(obj, game.uwep)
                    || O.ammo_and_launcher(obj, game.uswapwep)))
                setuqwep(obj);
            if (hold_msg || drop_fmt)
                await prinv(hold_msg, obj, oquan);
            /* obj made it into inventory and is staying there */
            /* update_inventory(): no perm_invent */
            await encumber_msg();
        }
    }
    if (!drop_it)
        return obj;

    /* drop_it: */
    if (drop_fmt)
        await pline(drop_fmt.replace('%s', drop_arg ?? ''));
    obj.nomerge = 0;
    if (can_reach_floor(true) || game.u.uswallow) {
        await dropx(obj);
    } else {
        freeinv(obj);
        await hitfloor(obj, false);
    }
    return null; /* might be gone */
}

/* C ref: zap.c wish_history_add() (#ifdef DEBUG, which the Phase II build
   defines): the ring of MAX_WISH_HISTORY wishes is kept oldest first */
export function wish_history_add(buf) {
    if (!game.flags.debug)
        return;
    const hist = game.wish_history ??= [];
    if (hist.some(h => buf.toLowerCase().startsWith(h.toLowerCase())))
        return;
    hist.push(buf);
    if (hist.length > 20)
        hist.shift();
}

// C ref: zap.c wish_history_menu() -- the picked wish, or '' for none
async function wish_history_menu() {
    const win = tty_create_nhwindow(NHW_MENU);
    tty_start_menu(win, MENU_BEHAVE_STANDARD);
    const hist = game.wish_history;
    for (let i = hist.length; i > 0; i--)
        tty_add_menu(win, null, i, 0, 0, ATR_NONE, NO_COLOR, hist[i - 1],
                     MENU_ITEMFLAGS_NONE);
    tty_end_menu(win, "Wish what?");
    const res = await tty_select_menu(win, PICK_ONE);
    await tty_destroy_nhwindow(win);
    return res.n > 0 ? hist[res.selected[0].item - 1] : '';
}

/* C ref: dig.c wiz_debug_cmd_bury() -- the #wizbury command, bury
   everything at your loc and around */
export async function wiz_debug_cmd_bury() {
    const { ux, uy } = game.u;
    let before = 0, after = 0;

    for (let x = ux - 1; x <= ux + 1; x++)
        for (let y = uy - 1; y <= uy + 1; y++) {
            if (!isok(x, y))
                continue;
            before += level_objects_at(x, y).length;
            await bury_objs(x, y);
            after += level_objects_at(x, y).length;
        }
    const diff = before - after;
    if (before === 0)
        await pline("No objects here or adjacent to bury.");
    else if (diff === 0)
        await pline("No objects buried.");
    else
        await pline(`${diff} object${diff === 1 ? '' : 's'} buried.`);
    return 0; /* ECMD_OK */
}

// C ref: zap.c makewish()
export async function makewish() {
    const g = game;
    const u = g.u;
    let buf;
    let tries = 0;
    let otmp;
    const nothing = {}; /* only its address matters */
    const oldwisharti = u.uconduct.wisharti || 0;
    let bufcpy = '';
    let maybe_LL_arti;

    g.context.resume_wish = 0;
    if (g.flags.verbose)
        await pline("You may wish for an object."); /* You() */
    for (;;) { /* retry: */
        let promptbuf = "For what do you wish";
        if (g.iflags.cmdassist !== false && tries > 0)
            promptbuf += " (enter 'help' for assistance)";
        promptbuf += "?";

        if (g.iflags.menu_requested && g.wish_history?.length && !tries)
            buf = await wish_history_menu();
        else
            buf = await tty_getlin(promptbuf);

        buf = buf.replace(/[ \t]+/g, ' ').trim(); /* mungspaces() */
        if (buf[0] === '\x1b') {
            buf = '';
        } else if (buf.toLowerCase() === "help") {
            await wishcmdassist(MAXWISHTRY - tries);
            continue;
        }
        bufcpy = buf;
        otmp = await readobjnam_async(buf, nothing);
        if (!otmp) {
            await pline("Nothing fitting that description exists in the game.");
            if (++tries < MAXWISHTRY)
                continue;
            await pline(thats_enough_tries);
            otmp = await readobjnam_async(null, null);
            if (!otmp)
                return; /* for safety; should never happen */
        } else if (otmp === nothing) {
            /* explicitly wished for "nothing", presumably attempting
               to retain wishless conduct */
            livelog_printf(LL_WISH, "declined to make a wish");
            return;
        } else if (otmp === 'hands_obj') {
            wish_history_add(bufcpy);
            return;
        }
        wish_history_add(bufcpy);
        break;
    }

    if (otmp.oartifact) {
        /* update artifact bookkeeping; doesn't produce a livelog event */
        artifact_origin(otmp, ONAME_WISH | ONAME_KNOW_ARTI);
    }

    /* wisharti conduct handled in readobjnam() */
    maybe_LL_arti = ((oldwisharti < u.uconduct.wisharti) ? LL_ARTIFACT : 0);
    const wish = `"${bufcpy}", got "${doname(otmp)}"`.slice(0, 256 - 1); /* BUFSZ */
    /* KMH, conduct */
    if (!u.uconduct.wishes++)
        livelog_printf((LL_CONDUCT | LL_WISH | maybe_LL_arti),
                       `made ${uhis()} first wish - ${wish}`);
    else if (!oldwisharti && u.uconduct.wisharti)
        livelog_printf((LL_CONDUCT | LL_WISH | LL_ARTIFACT),
                       `made ${uhis()} first artifact wish - ${wish}`);
    else
        livelog_printf((LL_WISH | maybe_LL_arti), `wished for ${wish}`);
    /* TODO? maybe generate a second event describing what was received since
       these just echo player's request rather than show actual result */

    if (otmp.otyp === O.CORPSE && !u_safe_from_fatal_corpse(otmp, st_all))
        otmp.wishedfor = 1;

    const verb = ((Is_airlevel(u.uz) || u.uinwater)
                  ? "slip"
                  : (otmp.otyp === O.CORPSE && otmp.wishedfor)
                    ? "materialize" : "drop");
    const typ = g.level.at(u.ux, u.uy).typ;
    const oops_msg = (u.uswallow
                      ? "Oops!  %s out of your reach!"
                      : (Is_airlevel(u.uz) || Is_waterlevel(u.uz)
                         || typ < IRONBARS || typ >= ICE)
                        ? "Oops!  %s away from you!"
                        : !(otmp.otyp === O.CORPSE && otmp.wishedfor)
                          ? "Oops!  %s to the floor!"
                          : "Careful! %s on the floor!");

    /* The(aobjnam()) is safe since otmp is unidentified -dlc */
    await hold_another_object(otmp, oops_msg, The(aobjnam(otmp, verb)), null);
    u.ublesscnt += rn1(100, 50); /* the gods take notice */
    void oldwisharti;
}

// C ref: wizcmds.c wiz_wish() -- ^W
/* Unlimited wishes for debug mode by Paul Polderman */
// C ref: wizcmds.c wiz_genesis() -- #wizgenesis - generate monster(s); a
// count prefix will be honored
export async function wiz_genesis() {
    if (game.flags?.debug) {
        const mongen_saved = game.iflags.debug_mongen;

        game.iflags.debug_mongen = false;
        game.makemon_want_msg = true; /* see makemon()'s Norep() comment */
        try {
            await create_particular();
        } finally {
            game.makemon_want_msg = false;
        }
        game.iflags.debug_mongen = mongen_saved;
    } else
        throw new Error('wiz_genesis(): unavailcmd message not ported yet');
    return 0; /* ECMD_OK */
}

export async function wiz_wish() {
    const g = game;
    if (g.flags.debug) {
        const save_verbose = g.flags.verbose;

        g.flags.verbose = false;
        await makewish();
        g.flags.verbose = save_verbose;
        await encumber_msg();
    } else
        await pline("Unavailable command 'wizwish'."); /* unavailcmd */
    return 0; /* ECMD_OK */
}

// C ref: wizcmds.c wiz_identify() -- ^I, #wizidentify
export async function wiz_identify() {
    const g = game;
    if (g.flags?.debug) {
        g.iflags.override_ID = cmd_from_func("wiz_identify");
        /* command remapping might leave #wizidentify as the only way
           to invoke us, in which case cmd_from_func() will yield NUL;
           it won't matter to display_inventory()/display_pickinv()
           if ^I invokes some other command--what matters is that
           display_pickinv() and xname() see override_ID as nonzero */
        if (!g.iflags.override_ID)
            g.iflags.override_ID = 0x09; /* C('I') */
        await display_inventory(null, false);
        g.iflags.override_ID = 0;
    } else
        await pline("Unavailable command 'wizidentify'."); /* unavailcmd */
    return 0; /* ECMD_OK */
}

/* C ref: wizcmds.c DEFAULT_TIMEOUT_INCR */
const DEFAULT_TIMEOUT_INCR = 30;

// C ref: wizcmds.c wiz_intrinsic() -- #wizintrinsic
export async function wiz_intrinsic() {
    const g = game, u = g.u;
    if (g.flags?.debug) {
        const wizintrinsic = "#wizintrinsic";
        const fmt = (still, what) => `You are${still} ${what}.`;
        let buf;
        let i, j, n, amt, typ;
        const p = { v: 0 };
        let oldtimeout, newtimeout;
        let propname;
        const clr = NO_COLOR;
        const intrinsic = (prop) => (u.uprops[prop]?.intrinsic || 0);

        const win = tty_create_nhwindow(NHW_MENU);
        tty_start_menu(win, MENU_BEHAVE_STANDARD);
        if (g.iflags.cmdassist) {
            /* start menu with a subtitle */
            buf = `[Precede any selection with a count to increment by other than ${DEFAULT_TIMEOUT_INCR}.]`;
            add_menu_str(win, buf);
        }
        for (i = 0; (propname = property_by_index(i, p)) != null; ++i) {
            if (p.v === HALLUC_RES) {
                /* Grayswandir vs hallucination; ought to be redone to
                   use u.uprops[HALLUC].blocked instead of being treated
                   as a separate property; letting in be manually toggled
                   even only in wizard mode would be asking for trouble... */
                continue;
            }
            if (p.v === FIRE_RES) {
                /* FIRE_RES and properties beyond it (in the propertynames[]
                   ordering, not their numerical PROP values), can only be
                   set to timed values here so show a separator */
                add_menu_str(win, "--");
            }
            /* any.a_int = i + 1: +1 avoids 0 */
            oldtimeout = intrinsic(p.v) & TIMEOUT;
            if (oldtimeout)
                buf = `${propname.padEnd(27)} [${oldtimeout}]`;
            else
                buf = propname;
            tty_add_menu(win, null, i + 1, 0, 0, ATR_NONE, clr, buf,
                         MENU_ITEMFLAGS_NONE);
        }
        tty_end_menu(win, "Which intrinsics?");
        const res = await tty_select_menu(win, PICK_ANY);
        n = res.n;
        await tty_destroy_nhwindow(win);

        for (j = 0; j < n; ++j) {
            i = res.selected[j].item - 1; /* -1: reverse +1 above */
            propname = property_by_index(i, p);
            oldtimeout = intrinsic(p.v) & TIMEOUT;
            amt = (res.selected[j].count === -1) ? DEFAULT_TIMEOUT_INCR
                                                 : res.selected[j].count;
            if (amt <= 0) /* paranoia */
                continue;
            newtimeout = oldtimeout + amt;

            switch (p.v) {
            case SICK:
            case SLIMED:
            case STONED:
                if (oldtimeout > 0 && newtimeout > oldtimeout)
                    newtimeout = oldtimeout;
                break;
            }

            let def_feedback = false;
            switch (p.v) {
            case BLINDED:
                await make_blinded(newtimeout, true);
                break;
            case DEAF:
                await make_deaf(newtimeout, true);
                break;
            case HALLUC:
                await make_hallucinated(newtimeout, true, 0);
                break;
            case SICK:
                typ = !rn2(2) ? SICK_VOMITABLE : SICK_NONVOMITABLE;
                await make_sick(newtimeout, wizintrinsic, true, typ);
                break;
            case SLIMED:
                buf = fmt(!intrinsic(SLIMED) ? "" : " still", "turning into slime");
                await make_slimed(newtimeout, buf);
                break;
            case STONED:
                buf = fmt(!intrinsic(STONED) ? "" : " still", "turning into stone");
                await make_stoned(newtimeout, buf, KILLED_BY, wizintrinsic);
                break;
            case STUNNED:
                await make_stunned(newtimeout, true);
                break;
            case VOMITING:
                buf = fmt(!intrinsic(VOMITING) ? "" : " still", "vomiting");
                await make_vomiting(newtimeout, false);
                await pline(buf);
                break;
            case WARN_OF_MON:
                if (!Warn_of_mon()) {
                    const wt = g.context.warntype ??= {};

                    wt.speciesidx = PM_GRID_BUG;
                    wt.species = mons[wt.speciesidx];
                }
                def_feedback = true;
                break;
            case GLIB:
                /* slippery fingers might need a persistent inventory update
                   so needs more than simple incr_itimeout() but we want
                   the pline() issued with that */
                make_glib(newtimeout);
                def_feedback = true; /* FALLTHRU */
                break;
            default:
                def_feedback = true;
                break;
            }
            if (def_feedback) { /* def_feedback: */
                if (p.v !== GLIB)
                    incr_itimeout(p.v, amt);
                g.disp_botl = true; /* have pline() do a status update */
                await pline(`Timeout for ${propname} ${oldtimeout ? "increased by" : "set to"} ${amt}.`);
            }
            /* this has to be after incr_itimeout() */
            if (p.v === LEVITATION || p.v === FLYING)
                float_vs_flight();
            else if (p.v === PROT_FROM_SHAPE_CHANGERS)
                await rescham();
            if (p.v === WWALKING || p.v === LEVITATION || p.v === FLYING) {
                if (u.uinwater)
                    await pooleffects(false);
            }
        }
        await docrt();
    } else
        await pline("Unavailable command 'wizintrinsic'."); /* unavailcmd */
    return 0; /* ECMD_OK */
}

// C ref: wizcmds.c wiz_where() -- #wizwhere, ^O in wizard mode
export async function wiz_where() {
    if (game.flags?.debug)
        await print_dungeon(false);
    else
        await pline("Unavailable command 'wizwhere'."); /* unavailcmd */
    return 0; /* ECMD_OK */
}

// C ref: wizcmds.c wiz_map() -- #wizmap, ^F
/* the #wizmap command - reveal the level map
   and any traps or engravings on it */
export async function wiz_map() {
    const g = game;
    if (g.flags?.debug) {
        const up = g.u.uprops;
        const save_Hconf = up[CONFUSION].intrinsic,
              save_Hhallu = up[HALLUC].intrinsic;

        /* notice_mon_off(): a11y mon_notices isn't ported (off by default) */
        up[CONFUSION].intrinsic = up[HALLUC].intrinsic = 0;
        for (const t of g.level.traps || []) { /* gf.ftrap */
            t.tseen = 1;
            map_trap(t, true);
        }
        for (let ep = g.level.head_engr || null; ep; ep = ep.nxt_engr) {
            map_engraving(ep, true);
        }
        await do_mapping();
        /* notice_mon_on() */
        up[CONFUSION].intrinsic = save_Hconf;
        up[HALLUC].intrinsic = save_Hhallu;
    } else
        await pline("Unavailable command 'wizmap'."); /* unavailcmd */
    return 0; /* ECMD_OK */
}

// C ref: wizcmds.c wiz_polyself()
/* #polyself command - change hero's form */
export async function wiz_polyself() {
    await polyself(POLY_CONTROLLED);
    return 0; /* ECMD_OK */
}

// C ref: wizcmds.c wiz_detect() -- #wizdetect, ^E
/* the #wizdetect command - detect secret doors, traps, hidden monsters */
export async function wiz_detect() {
    if (game.flags?.debug)
        await findit();
    else
        await pline("Unavailable command 'wizdetect'."); /* unavailcmd */
    return 0; /* ECMD_OK */
}

// C ref: zap.c wishcmdassist() -- the answer to typing "help"
async function wishcmdassist(triesleft) {
    const cardinals = ["zero", "one", "two", "three", "four", "five"];
    const rows = [
        'Wish details:',
        '',
        'Enter the name of an object, such as "potion of monster detection",',
        '"scroll labeled README", "elven mithril-coat", or "Grimtooth"',
        '(without the quotes).',
        '',
        'For object types which come in stacks, you may specify a plural name',
        'such as "potions of healing", or specify a count, such as "1000 gold',
        'pieces", although that aspect of your wish might not be granted.',
        '',
        'You may also specify various prefix values which might be used to',
        'modify the item, such as "uncursed" or "rustproof" or "+1".',
        'Most modifiers shown when viewing your inventory can be specified.',
        '',
        'You may specify \'nothing\' to explicitly decline this wish.',
    ];

    if (!game.u.uconduct.wishes)
        rows.push("Doing so will preserve 'wishless' conduct.");
    rows.push('', `If you specify an unrecognized object name ${
        cardinals[triesleft] ?? "too many"}${
        triesleft < MAXWISHTRY ? " more" : ""} time${plur(triesleft)},`,
              "a randomly chosen item will be granted.", '');
    if (game.iflags.cmdassist !== false)
        rows.push("(Suppress this assistance with !cmdassist in your config file.)");
    await show_rows(rows, true);
}

// put rows of text into a text window (or a corner one) and show it
async function show_rows(rows, blocking, type = NHW_TEXT) {
    const win = tty_create_nhwindow(type);
    for (const row of rows)
        await tty_putstr(win, 0, row);
    await tty_display_nhwindow(win, blocking);
    await tty_destroy_nhwindow(win);
}

// one row of text for each map row, from cell(x, y)
function map_rows(cell, startx = 1, stopx = COLNO) {
    return Array.from({ length: ROWNO }, (_, y) => {
        let row = '';
        for (let x = startx; x < stopx; x++)
            row += cell(x, y);
        return row;
    });
}

// C ref: wizcmds.c wiz_kill()
/* #wizkill - pick targets and reduce them to 0HP;
   by default, the hero is credited/blamed; use 'm' prefix to avoid that */
export async function wiz_kill() {
    const u = game.u, iflags = game.iflags, flags = game.flags;
    const cc = { x: u.ux, y: u.uy };
    const save_verbose = flags.verbose, save_autodescribe = iflags.autodescribe;
    const uarehere = { dnum: u.uz.dnum, dlevel: u.uz.dlevel };
    let prompt = "Pick first monster to slay";

    for (;;) {
        await pline(`${prompt}:`);
        prompt = "Next monster";

        flags.verbose = false;
        iflags.autodescribe = true;
        const ans = await getpos(cc, true, "a monster");
        flags.verbose = save_verbose;
        iflags.autodescribe = save_autodescribe;
        if (ans < 0 || cc.x < 1)
            break;

        let mtmp = null;
        if (u_at(cc.x, cc.y)) {
            if (u.usteed) {
                const c = await tty_yn_function(`Kill ${mon_nam(u.usteed)}?`, "ynq", 'q');
                if (c === 'q')
                    break;
                if (c === 'y')
                    mtmp = u.usteed;
            }
            if (!mtmp) {
                if (await paranoid_query(true, `${game.urole.mnum === PM_SAMURAI
                    ? "Perform seppuku" : "Commit suicide"}?`)) {
                    game.killer = { ...game.killer, name: `${uhis()} own player`,
                                    format: KILLED_BY };
                    await done(DIED);
                }
                break;
            }
        } else if (u.uswallow) {
            mtmp = next2u(cc.x, cc.y) ? u.ustuck : null;
        } else {
            mtmp = m_at(cc.x, cc.y);
        }

        /* whether there's an unseen monster here or not, player will know
           that there's no monster here after the kill or failed attempt;
           let hero know too */
        unmap_invisible(cc.x, cc.y);

        if (!mtmp) {
            await There("is no monster there.");
            break;
        }
        /* we don't require that the monster be seen or sensed so
           we issue our own message in order to name it in case it
           isn't; note that if it triggers other kills, those might
           be referred to as "it" */
        const tame = !!mtmp.mtame,
            seen = (canspotmon(mtmp) || (u.uswallow && mtmp === u.ustuck)),
            flgs = SUPPRESS_IT | SUPPRESS_HALLUCINATION
                   | ((tame && has_mgivenname(mtmp)) ? SUPPRESS_SADDLE : 0),
            articl = tame ? ARTICLE_YOUR : seen ? ARTICLE_THE : ARTICLE_A,
            adjs = tame ? (!seen ? "poor, unseen" : "poor")
                        : (!seen ? "unseen" : null),
            Mn = x_monnam(mtmp, articl, adjs, flgs, false);

        if (!iflags.menu_requested) {
            /* normal case: hero is credited/blamed */
            await You(`${nonliving(mtmp.data) ? "destroy" : "kill"} ${Mn}!`);
            await xkilled(mtmp, XKILL_NOMSG);
        } else { /* 'm'-prefix */
            /* we know that monsters aren't moving because player has
               just issued this #wizkill command, but if 'mtmp' is a
               gas spore whose explosion kills any other monsters we
               need to have the mon_moving flag be True in order to
               avoid blaming or crediting hero for their deaths */
            game.context.mon_moving = true;
            await pline(`${upstart(Mn)} is ${nonliving(mtmp.data) ? "destroyed" : "killed"}.`);
            /* Null second arg suppresses the usual message */
            await monkilled(mtmp, null, AD_PHYS);
            game.context.mon_moving = false;
        }
        /* end targetting loop if an engulfer dropped hero onto a level-
           changing trap */
        if (u.utotype || !on_level(u.uz, uarehere))
            break;
    }
    /* since #wizkill takes no game time, it is possible to kill something
       in the main dungeon and immediately level teleport into the endgame
       which will delete the main dungeon's level files */
    dmonsfree();
    return 0; /* ECMD_OK: no time elapses */
}

// C ref: wizcmds.c wiz_smell() -- #wizsmell: smell a monster
export async function wiz_smell() {
    const u = game.u;
    const cc = { x: u.ux, y: u.uy };

    if (!olfaction(game.youmonst.data)) {
        await You("are incapable of detecting odors in your present form.");
        return 0; /* ECMD_OK */
    }

    await You("can move the cursor to a monster that you want to smell.");
    for (;;) {
        await pline("Pick a monster to smell.");
        if (await getpos(cc, true, "a monster") < 0 || cc.x < 0)
            return ECMD_CANCEL; /* done */
        const here = u_at(cc.x, cc.y), is_you = here && !u.usteed;
        const mptr = is_you ? game.youmonst.data
                     : (here ? u.usteed : m_at(cc.x, cc.y))?.data;
        /* Buglet: mapping or unmapping "remembered, unseen monster" should
           cause time to elapse; since we're in wizmode, don't bother */
        const glyph = glyph_at(cc.x, cc.y);
        /* Is it a monster? */
        if (mptr) {
            if (is_you)
                await You(`surreptitiously sniff under your ${body_part(ARM)}.`);
            if (!await usmellmon(mptr))
                await pline(`${is_you ? "You seem" : "That monster seems"} to not give off any smell.`);
            if (!glyph_is_monster(glyph))
                map_invisible(cc.x, cc.y);
        } else {
            await You("don't smell any monster there.");
            if (glyph_is_invisible(glyph))
                unmap_invisible(cc.x, cc.y);
        }
    }
}

// C ref: insight.c doborn() -- #wizborn: creatures born and died
export async function doborn() {
    const fmt = (died, born, c, name) =>
        `${String(died).padStart(4)} ${String(born).padStart(4)} ${c} ${name.padEnd(30)}`;
    let nborn = 0, ndied = 0;
    const rows = ["died born"];

    for (let i = LOW_PM; i < NUMMONS; i++) {
        const { born = 0, died = 0, mvflags = 0 } = game.mvitals[i] || {};
        const gone = mvflags & G_GONE;
        if (born || died || gone) {
            rows.push(fmt(died, born, gone === G_EXTINCT ? 'E'
                          : gone === G_GENOD ? 'G' : gone ? 'X' : ' ',
                          mons[i].pmnames[NEUTRAL]));
            nborn += born;
            ndied += died;
        }
    }
    rows.push("", fmt(ndied, nborn, ' ', ""));
    await show_rows(rows, false);
    return 0; /* ECMD_OK */
}

// C ref: wizcmds.c wiz_migrate_mons(), list_migrating_mons()
/* list monsters which are due to arrive on other levels, then send some
   random monsters to the next one */
export async function wiz_migrate_mons() {
    const u = game.u;
    const tolevel = { dnum: 0, dlevel: 0 };

    if (Is_stronghold(u.uz))
        Object.assign(tolevel, game.dungeon_topology.d_valley_level);
    else if (!Is_botlevel(u.uz))
        get_level(tolevel, depth(u.uz) + 1);

    const all = [], going = (mtmp) =>
        (mtmp.mux === u.uz.dnum && mtmp.muy === u.uz.dlevel) ? 'c'
        : (mtmp.mux === tolevel.dnum && mtmp.muy === tolevel.dlevel) ? 'n' : 'o';
    for (let mtmp = game.migrating_mons; mtmp; mtmp = mtmp.nmon)
        all.push(mtmp);
    const count = (c) => all.filter(m => going(m) === c).length;
    if (!all.length) {
        await pline("No monsters currently migrating.");
    } else {
        await pline(`${count('c')} mon${plur(count('c'))} pending for current level, ${
            count('n')} for next level, ${count('o')} for others.`);
        const xtra = [...'cno'].filter(c => !count(c)).join('');
        const c = await tty_yn_function("List which?",
            [...'cno'].filter(ch => count(ch)).join('') + "a q" + (xtra ? '\x1b' + xtra : ''), 'q');
        const list = c === 'a' ? all : all.filter(m => going(m) === c);
        if (list.length) {
            const rows = ['cno'.includes(c)
                ? `Monster${plur(list.length)} migrating to ${
                    { c: "current level", n: "next level", o: "'other' levels" }[c]}:`
                : "All migrating monsters:", ""];
            list.sort((a, b) => a.mux - b.mux || a.muy - b.muy || a.m_id - b.m_id);
            for (const mtmp of list) {
                let buf = `  ${mtmp.mtame ? "tame " : mtmp.mpeaceful ? "peaceful " : ""}${
                    mon_pmname(mtmp)}`;
                if (mtmp.mx || mtmp.my)
                    buf += ` <${mtmp.mx},${mtmp.my}>`;
                if ((mtmp.cham ?? NON_PM) !== NON_PM)
                    buf += `{${pmname(mons[mtmp.cham], Mgender(mtmp))}}`;
                if (has_mgivenname(mtmp)) /* if mtmp is named, include that */
                    buf += ` named ${MGIVENNAME(mtmp)}`;
                if (c === 'o' || c === 'a')
                    buf += ` to ${mtmp.mux}:${mtmp.muy}`;
                if (mtmp.mtrack[0].x === MIGR_EXACT_XY)
                    buf += ` at <${mtmp.mtrack[1].x},${mtmp.mtrack[1].y}>`;
                rows.push(buf);
            }
            await show_rows(rows, false);
        } else if (c !== 'q') {
            await pline("None.");
        }
    }

    if (!tolevel.dnum && !tolevel.dlevel) {
        await pline("Can't get there from here.");
        return 0;
    }
    const inbuf = await tty_getlin(
        "How many random monsters to migrate to next level? [0]");
    if (!inbuf || inbuf[0] === '\x1b')
        return 0;

    let mcount = parseInt(inbuf, 10) || 0;
    const use_random_mon = mcount >= 0;
    mcount = Math.min(Math.abs(mcount), (COLNO - 1) * ROWNO);
    const mongen_saved = game.iflags.debug_mongen;
    game.iflags.debug_mongen = false;
    while (mcount-- > 0) {
        const mtmp = use_random_mon ? await makemon(rndmonst(), 0, 0, MM_NOMSG)
                                    : game.fmon;
        if (mtmp)
            await migrate_to_level(mtmp, ledger_no(tolevel), MIGR_RANDOM, null);
    }
    game.iflags.debug_mongen = mongen_saved;
    return 0; /* ECMD_OK */
}

// C ref: wizcmds.c wiz_show_vision() -- #vision
export async function wiz_show_vision() {
    await show_rows(["Flags: 0x1 could see, 0x2 in sight, 0x4 temp lit", "",
        ...map_rows((x, y) => u_at(x, y) ? '@'
                    : game.viz_array[y][x] ? String.fromCharCode(48 + game.viz_array[y][x])
                      : ' ').map(row => row.trimEnd())], true);
    return 0; /* ECMD_OK */
}

// C ref: wizcmds.c wiz_show_seenv() -- #seenv
export async function wiz_show_seenv() {
    /* Each seenv description takes up 2 characters, so center
       the seenv display around the hero. */
    let startx = Math.max(1, game.u.ux - (COLNO >> 2));
    const stopx = Math.min(startx + (COLNO >> 1), COLNO);
    /* can't have a line exactly 80 chars long */
    if (stopx - startx === COLNO >> 1)
        startx++;

    await show_rows(map_rows((x, y) => {
        const v = (game.level.at(x, y).seenv || 0) & 0xff;
        return u_at(x, y) ? '@@' : v ? v.toString(16).padStart(2, '0') : '  ';
    }, startx, stopx).map(row => row.trimEnd()), true);
    return 0; /* ECMD_OK */
}

// C ref: wizcmds.c wiz_show_wmodes() -- #wmode
export async function wiz_show_wmodes() {
    await show_rows(["", ...map_rows((x, y) => {
        const lev = game.level.at(x, y);
        return u_at(x, y) ? '@'
            : (IS_WALL(lev.typ) || lev.typ === SDOOR) ? String((lev.wall_info || 0) & WM_MASK)
              : lev.typ === CORR ? '#'
                : (IS_ROOM(lev.typ) || IS_DOOR(lev.typ)) ? '.' : 'x';
    })], true);
    return 0; /* ECMD_OK */
}

/* int-to-char conversion of terrain types */
const levltyp_char = (typ) => (typ < 10) ? String(typ)
    : String.fromCharCode(typ < 36 ? 97 + typ - 10 : 65 + typ - 36);

// C ref: wizcmds.c wiz_map_levltyp()
/* the #terrain command's internal levl[][].typ codes */
export async function wiz_map_levltyp() {
    const { uz } = game.u, slev = Is_special(uz), topo = game.dungeon_topology;
    const f = game.level.flags;
    /* map row 0, levl[][0], is drawn on the second line of tty screen */
    const rows = ["", ...map_rows((x, y) => {
        const { typ } = game.level.at(x, y);
        return (typ === STONE && !may_dig(x, y)) ? '*' : levltyp_char(typ);
    }).map((row, y) => row + (game.level.at(0, y).typ !== STONE || may_dig(0, y) ? '!' : ''))];

    let dsc = `D:${uz.dnum},L:${uz.dlevel}`;
    if (slev) {
        dsc += ` "${slev.proto}"`;
        for (const [flag, name] of [['maze_like', 'mazelike'], ['hellish', 'hellish'],
                                    ['town', 'town'], ['rogue_like', 'roguelike']])
            if (slev.flags[flag])
                dsc += ` ${name}`;
    }
    /* level features */
    if (f.nfountains)
        dsc += ` {:${f.nfountains}`;
    if (f.nsinks)
        dsc += ` {:${f.nsinks}`;
    for (const [on, name] of [
        [f.has_vault, 'vault'], [f.has_shop, 'shop'], [f.has_temple, 'temple'],
        [f.has_court, 'throne'], [f.has_zoo, 'zoo'], [f.has_morgue, 'morgue'],
        [f.has_barracks, 'barracks'], [f.has_beehive, 'hive'], [f.has_swamp, 'swamp'],
        /* level flags */
        [f.noteleport, 'noTport'], [f.hardfloor, 'noDig'], [f.nommap, 'noMMap'],
        [!f.hero_memory, 'noMem'], [f.shortsighted, 'shortsight'],
        [f.graveyard, 'graveyard'], [f.is_maze_lev, 'maze'],
        [f.is_cavernous_lev, 'cave'], [f.arboreal, 'tree'],
        [f.sokoban_rules, 'sokoban-rules'],
        [Invocation_lev(uz), 'invoke'], [On_W_tower_level(uz), 'tower'],
    ])
        if (on)
            dsc += ` ${name}`;
    /* append a branch identifier for completeness' sake */
    dsc += uz.dnum === 0 ? ' dungeon'
        : uz.dnum === topo.d_mines_dnum ? ' mines'
        : uz.dnum === topo.d_sokoban_dnum ? ' sokoban'
        : uz.dnum === topo.d_quest_dnum ? ' quest'
        : on_level(uz, topo.d_knox_level) ? ' ludios'
        : uz.dnum === 1 ? ' gehennom'
        : uz.dnum === topo.d_tower_dnum ? ' vlad'
        : In_endgame(uz) ? ' endgame'
        : ` ${(game.dungeons[uz.dnum].dname || 'unknown').replace(/^the /i, '')}`;
    rows.push(dsc.slice(0, COLNO - 1)); /* limit the line length to map width */
    await show_rows(rows, true);
}

// C ref: wizcmds.c levltyp[]
const levltyp = [
    "stone", "vertical wall", "horizontal wall", "top-left corner wall",
    "top-right corner wall", "bottom-left corner wall",
    "bottom-right corner wall", "cross wall", "tee-up wall", "tee-down wall",
    "tee-left wall", "tee-right wall", "drawbridge wall", "tree",
    "secret door", "secret corridor", "pool", "moat", "water",
    "drawbridge up", "lava pool", "lava wall", "iron bars", "door",
    "corridor", "room", "stairs", "ladder", "fountain", "throne", "sink",
    "grave", "altar", "ice", "drawbridge down", "air", "cloud",
    /* not a real terrain type, but used for undiggable stone
       by wiz_map_levltyp() */
    "unreachable/undiggable",
];

// C ref: wizcmds.c wiz_levltyp_legend()
/* explanation of base terrain dump: left hand column holds the first half,
   right hand column the second half */
export async function wiz_levltyp_legend() {
    const half = levltyp.length / 2, rows = ["#terrain encodings:", ""];
    const item = (j) => ` ${levltyp[j].startsWith("unreachable") ? '*'
        : levltyp_char(j)} - ${levltyp[j].padEnd(28)}`;

    for (let i = 0; i < half; ++i)
        rows.push(item(i) + item(i + half));
    await show_rows(rows, true);
}

// C ref: timeout.c wiz_timeout_queue(), print_queue() -- #timeout: display
// timeout queue; the recorder prints every address as "<ptr>"
export async function wiz_timeout_queue() {
    const u = game.u;
    const rows = [`Current time = ${game.moves}.`, "", "Active timeout queue:", ""];
    const funcs = ["rot_organic", "rot_corpse", "revive_mon", "zombify_mon",
        "burn_object", "hatch_egg", "fig_transform", "shrink_glob", "melt_ice_away"];
    const timeout = (p) => (u.uprops[p.prop_num]?.intrinsic || 0) & TIMEOUT;

    if (!game.timer_base)
        rows.push(" <empty>");
    else
        rows.push("timeout  id   kind   call");
    for (let curr = game.timer_base; curr; curr = curr.next)
        rows.push(` ${String(curr.timeout).padStart(4)}   ${String(curr.tid).padStart(4)}  ${
            ["none", "level", "global", "object", "monster"][curr.kind].padEnd(6)} ${
            funcs[curr.func_index]}(<ptr>)`);

    /* Timed properties:
     * check every one; the majority can't obtain temporary timeouts in
     * normal play but those can be forced via the #wizintrinsic command. */
    const timed = propertynames.filter(timeout);
    const longestlen = Math.max(0, ...timed.map(p => p.prop_name.length));
    let special = propertynames.findIndex(p => p.prop_num === COLD_RES);
    rows.push("", timed.length ? "Timed properties:" : "No timed properties.");
    if (timed.length)
        rows.push("");
    for (const p of timed) {
        if (special > 0 && propertynames.indexOf(p) >= special) {
            rows.push(" -- settable via #wizintrinsic only --");
            special = 0;
        }
        rows.push(` ${p.prop_name.padEnd(longestlen)} ${String(timeout(p)).padStart(4)}`);
    }
    if (u.uswldtim)
        /* decremented when engulfer makes a move, so can last longer than
           the number of turns reported if engulfer is slow */
        rows.push("", `Swallow countdown is ${u.uswldtim}.`);
    if (u.uinvault)
        rows.push("", `Vault counter is ${u.uinvault}.`);
    /* C ref: region.c visible_region_summary() */
    const regions = (game.level.regions || []).filter(reg => reg.visible && reg.ttl !== -2);
    if (regions.length)
        rows.push("", "Visible regions");
    const sep = game.iflags.menu_tab_sep ? '\t' : '  ';
    for (const { ttl, arg, bounding_box: b } of regions)
        rows.push(`${String(ttl + 1).padStart(5)}${sep}${
            (arg?.a_int ? `poison gas (${arg.a_int})` : "vapor").padEnd(16)}${
            sep}@[${b.lx},${b.ly}..${b.hx},${b.hy}]`);
    const left = (game.level.flags.stasis_until ?? -1) - game.moves;
    if (left >= 0)
        rows.push("", `Level is no-teleport for ${left + 1} ${left > 0 ? "turns" : "more turn"}.`);
    await show_rows(rows, false, NHW_MENU);
    return 0; /* ECMD_OK */
}

// C ref: light.c wiz_light_sources() -- #lightsources
export async function wiz_light_sources() {
    const u = game.u, pos = (n) => String(n).padStart(2);
    const rows = [`Mobile light sources: hero @ (${pos(u.ux)},${pos(u.uy)})`, ""];

    if (game.light_base)
        rows.push("location range flags  type    id",
                  "-------- ----- ------ ----  -------");
    else
        rows.push("<none>");
    for (let ls = game.light_base; ls; ls = ls.next) {
        const mon = ls.id.a_monst;
        const kind = ls.type === LS_OBJECT ? "obj"
            : ls.type !== LS_MONSTER ? "???"
              : mon === game.youmonst ? "you"
                : mon_is_local(mon) ? "mon" : "<m>"; /* migrating monster */
        rows.push(`  ${pos(ls.x)},${pos(ls.y)}   ${pos(ls.range)}   0x${
            (ls.flags || 0).toString(16).padStart(4, '0')}  ${kind}  <ptr>`);
    }
    await show_rows(rows, false, NHW_MENU);
    return 0; /* ECMD_OK */
}

// C ref: rumors.c rumor_check() -- #wizrumorcheck
export async function wiz_rumor_check() {
    await show_rows(rumor_check_rows(), true);
    return 0; /* ECMD_OK */
}

// C ref: wizcmds.c wiz_mon_diff()
/* #wizmondiff command - display discrepancies between hardcoded and
   calculated monster difficulty */
export async function wiz_mon_diff() {
    const rows = ["Review of monster difficulty ratings [index:level]:"];
    const pad = (n, w) => String(n).padStart(w);

    mons.slice(0, NUMMONS).forEach((ptr, cnt) => {
        const mcalculated = mstrength(ptr), mdiff = ptr.difficulty - mcalculated;
        if (mdiff)
            rows.push(`${ptr.pmnames[NEUTRAL].padEnd(18)} [${pad(cnt, 3)}:${
                pad(Math.min(ptr.mlevel, 50), 2)}]: calculated: ${pad(mcalculated, 2)
                }, hardcoded: ${pad(ptr.difficulty, 2)} (${mdiff > 0 ? '+' : ''}${mdiff})`);
    });
    await show_rows(rows.length > 1 ? rows
        : ["No monster difficulty discrepancies were detected."], false);
    return 0; /* ECMD_OK */
}

// C ref: wizcmds.c wiz_objprobs() -- #wizobjprobs
export async function wiz_objprobs() {
    const probsum = [], rows = [];
    let oclass = null;

    for (let otyp = O.FIRST_OBJECT; otyp < O.NUM_OBJECTS; otyp++) {
        const o = O.objects[otyp];
        probsum[o.oc_class] = (probsum[o.oc_class] || 0) + (o.oc_prob || 0);
    }
    for (let otyp = O.FIRST_OBJECT; otyp < O.NUM_OBJECTS; otyp++) {
        const o = O.objects[otyp], prob = o.oc_prob || 0;
        /* placeholders for extra descriptions aren't generatable objects */
        if (!O.OBJ_NAME(o))
            continue;
        if (oclass !== null && o.oc_class !== oclass)
            rows.push("");
        oclass = o.oc_class;
        const pct = probsum[oclass] ? (prob * 100 / probsum[oclass]).toFixed(2) : "nan";
        rows.push(`${String(prob).padStart(4)} / ${String(probsum[oclass]).padStart(4)
            } (${pct.padStart(6)}%): ${O.OBJ_NAME(o)}`);
    }
    await show_rows(rows, false);
    return 0; /* ECMD_OK */
}

// C ref: wizcmds.c wiz_telekinesis()
/* #wiztelekinesis - send a monster or yourself flying */
export async function wiz_telekinesis() {
    const u = game.u;
    const cc = { x: u.ux, y: u.uy };

    await pline("Pick a monster to hurtle.");
    do {
        if (await getpos(cc, true, "a monster") < 0 || cc.x < 1)
            return ECMD_CANCEL;

        const mtmp = m_at(cc.x, cc.y);
        if ((mtmp && canspotmon(mtmp)) || u_at(cc.x, cc.y)) {
            if (!await getdir("which direction?"))
                return ECMD_CANCEL;

            if (mtmp) {
                await mhurtle(mtmp, u.dx, u.dy, 6);
                if (!DEADMONSTER(mtmp) && canspotmon(mtmp))
                    cc.x = mtmp.mx, cc.y = mtmp.my;
            } else {
                await hurtle(u.dx, u.dy, 6, false);
                cc.x = u.ux, cc.y = u.uy;
            }
        }
    } while (!u.utotype);
    return 0; /* ECMD_OK */
}

// C ref: wizcmds.c wiz_flip_level() -- #wizfliplevel: transpose the level
export async function wiz_flip_level() {
    const c = await tty_yn_function(
        "Flip 0=randomly, 1=vertically, 2=horizontally, 3=both:", "0123", '\0');

    if (c && "0123".includes(c)) {
        if (c === '0')
            flip_level_rnd(3, true);
        else
            flip_level(+c, true);
        await docrt();
    } else {
        await pline("Never mind.");
    }
    return 0; /* ECMD_OK */
}

// C ref: cmd.c makemap_unmakemon()
/* get rid of a monster which belongs to the level being replaced */
async function makemap_unmakemon(mtmp, migratory) {
    const mv = game.mvitals[monsndx(mtmp.data)];

    /* uncreate any unique monster so that it is eligible to be remade
       on the new incarnation of the level; ignores DEADMONSTER() [why?] */
    if (mtmp.data.geno & G_UNIQ)
        mv.mvflags &= ~G_EXTINCT;
    if (mv.born)
        mv.born--;

    /* vault is going away; get rid of guard who might be in play or
       be parked at <0,0>; for the latter, might already be flagged as
       dead but is being kept around because of the 'isgd' flag */
    if (mtmp.isgd)
        mtmp.isgd = 0; /* after this, fall through to mongone() */
    else if (DEADMONSTER(mtmp))
        return; /* already set to be discarded */
    else if (mtmp.isshk && on_level(game.u.uz, mtmp.mextra.eshk.shoplevel))
        setpaid(mtmp);
    if (migratory) {
        /* caller has removed 'mtmp' from migrating_mons; put it onto fmon
           so that dmonsfree() bookkeeping for number of dead or removed
           monsters won't get out of sync; it is not on the map but
           mongone() -> m_detach() -> mon_leaving_level() copes with that */
        mtmp.mstate = MON_OFFMAP;
        mtmp.nmon = game.fmon;
        game.fmon = mtmp;
    }
    await mongone_async(mtmp);
}

// C ref: cmd.c makemap_remove_mons()
async function makemap_remove_mons() {
    const { uz } = game.u;
    let mtmp, next, prev = null;

    /* keep steed and other adjacent pets after releasing them
       from traps, stopping eating, &c as if hero were ascending */
    await keepdogs(true); /* (pets-only; normally we'd be using 'FALSE') */
    /* get rid of all the monsters that didn't make it to 'mydogs' */
    for (mtmp = game.fmon; mtmp; mtmp = mtmp.nmon)
        if (!DEADMONSTER(mtmp))
            await makemap_unmakemon(mtmp, false);
    /* some monsters retain details of this level in mon->mextra; that
       data becomes invalid when the level is replaced by a new one;
       get rid of them now if migrating or already arrived elsewhere */
    for (mtmp = game.migrating_mons; mtmp; mtmp = next) {
        next = mtmp.nmon;
        if ((mtmp.isshk && on_level(uz, mtmp.mextra.eshk.shoplevel))
            || (mtmp.ispriest && on_level(uz, mtmp.epri.shrlevel))
            || (mtmp.isgd && on_level(uz, mtmp.egd.gdlevel))) {
            if (prev)
                prev.nmon = next;
            else
                game.migrating_mons = next;
            await makemap_unmakemon(mtmp, true);
        } else
            prev = mtmp;
    }
    dmonsfree(); /* release dead and 'unmade' monsters */
}

// C ref: wizcmds.c wiz_makemap(), cmd.c makemap_prepost()
/* #wizmakemap - discard current dungeon level and replace with a new one */
export async function wiz_makemap() {
    const g = game, u = g.u, ctx = g.context;
    const wiztower = In_W_tower(u.ux, u.uy, u.uz);
    let mtmp;

    await makemap_remove_mons();
    rm_mapseen(ledger_no(u.uz)); /* discard overview info for level */
    /* achievement tracking; if replacing a level that has a
       special prize, lose credit for previously finding it and
       reset for the new instance of that prize */
    const proto = Is_special(u.uz)?.proto || '';
    for (const [level, achieve, prize, oid] of [
        ['minend', ACH_MINE_PRIZE, "Mine's-end", 'mines_prize_oid'],
        ['soko1', ACH_SOKO_PRIZE, "Soko-prize", 'soko_prize_oid']])
        if (proto === level) {
            if (remove_achievement(achieve))
                await pline(`${prize} achievement revoked.`);
            if (ctx.achieveo)
                ctx.achieveo[oid] = 0;
        }
    if (g.uball) { /* Punished */
        await ballrelease(false);
        unplacebc();
    }
    /* reset lock picking unless it's for a carried container */
    maybe_reset_pick(null);
    /* reset interrupted digging if it was taking place on this level */
    if (ctx.digging?.level && on_level(ctx.digging.level, u.uz))
        ctx.digging = { chew: false, warned: false, quiet: false, down: false,
                        effort: 0, lastdigtime: 0,
                        pos: { x: 0, y: 0 }, level: { dnum: 0, dlevel: 0 } };
    /* reset cached targets */
    g.iflags.travelcc = { x: 0, y: 0 }; /* travel destination */
    if (ctx.polearm)
        ctx.polearm.hitmon = null; /* polearm target */
    await reset_utrap(false); /* escape from trap */
    await check_special_room(true); /* room exit */
    g.updest = { lx: 0, ly: 0, hx: 0, hy: 0, nlx: 0, nly: 0, nhx: 0, nhy: 0 };
    g.dndest = { ...g.updest };
    u.ustuck = null;
    u.uswallow = u.uswldtim = 0;
    await set_uinwater(0); /* u.uinwater = 0 */
    u.uundetected = 0; /* not hidden, even if means are available */
    dmonsfree(); /* purge dead monsters from 'fmon' */

    /* discard current level; "saving" is used to release dynamic data */
    const nhfp = get_freeing_nhfile();
    savelev(nhfp, ledger_no(u.uz));
    close_nhfile(nhfp);

    if (g.ext)
        delete g.ext.descriptions[level_key()];

    /* create a new level; various things like bestowing a guardian
       angel on Astral or setting off alarm on Ft.Ludios are handled
       by goto_level(do.c) so won't occur for replacement levels */
    await mklev();

    vision_reset();
    g.vision_full_recalc = 1;
    await cls();
    /* was using safe_teleds() but that doesn't honor arrival region
       on levels which have such; we don't force stairs, just area */
    await u_on_rndspot((u.uhave.amulet ? 1 : 0) /* 'going up' flag */
                       | (wiztower ? 2 : 0));
    await losedogs();
    await kill_genocided_monsters();
    /* u_on_rndspot() might pick a spot that has a monster, or losedogs()
       might pick the hero's spot (only if there isn't already a monster
       there), so we might have to move hero or the co-located monster */
    if ((mtmp = m_at(u.ux, u.uy)))
        await u_collide_m(mtmp);
    initrack();
    if (g.uball) { /* Punished */
        unplacebc();
        await placebc();
    }
    await docrt();
    await flush_screen(1);
    await deliver_splev_message(); /* level entry */
    await check_special_room(false); /* room entry */
    return 0; /* ECMD_OK */
}
