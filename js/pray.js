// pray.js — prayer and god-name helpers.
// C ref: pray.c
//
// The god-name helpers, and #pray: dopray(), can_pray(), in_trouble(),
// prayer_done(), angrygods(), gods_upset(), godvoice(), and pleased() up
// to its trouble fixing and boons.

import { Inhell } from './mklev.js';
import { game } from './gstate.js';
import { you_unwere } from './were.js';
import { livelog_printf, verbalize } from './display.js';
import { LL_CONDUCT, ParanoidPray, ParanoidConfirm } from './const.js';
import { rn2, rn1, rnl, rnz, ROLL_FROM, rn2_on_display_rng } from './rng.js';
import { roles, randrole } from './role.js';
import { HALLUC_RES, LEVITATION, FLYING } from './const.js';
import { A_NONE, A_LAWFUL, A_NEUTRAL, A_CHAOTIC, IS_ALTAR, Amask2align,
         AM_MASK, AM_SHRINE, PASSES_WALLS, STONED, SLIMED, STRANGLED, SICK,
         BLINDED, DEAF, STUNNED, CONFUSION, HALLUC, WOUNDED_LEGS, UNCHANGING,
         TT_LAVA, TT_BURIEDBALL, WEAK, HUNGRY, EXT_ENCUMBER, HVY_ENCUMBER,
         A_STR, A_WIS, A_CON, A_MAX, W_SADDLE, LOW_PM, SDOOR, SCORR, TIMEOUT,
         IS_OBSTRUCTED, isok, ECMD_OK, ECMD_TIME, M_AP_FURNITURE,
         MCORPSENM, MAXULEV, BOLT_LIM, TELL, NOTELL } from './const.js';
import {
    Disint_resistance, Shock_resistance, Antimagic, Confusion, Blinded, Blind, Strangled, Glib,
    Hallucination, Deaf, Wounded_legs, Levitation, Flying, Passes_walls, Unchanging,
    Reflecting, Fixed_abil
} from './youprop.js';
import { Upolyd, Luck } from './const.js';
import { M1_NOHANDS, M2_ROCKTHROW, S_HUMAN, PM_CLERIC, PM_KNIGHT, S_LICH, S_GHOST,
         S_VAMPIRE, S_WRAITH, S_MUMMY, S_ZOMBIE } from './monsters.js';
import { known_spell, spelleffects, can_chant } from './spell.js';
import { BOULDER, LOADSTONE, HELM_OF_OPPOSITE_ALIGNMENT, LEVITATION_BOOTS,
         RIN_LEVITATION, GAUNTLETS_OF_FUMBLING, FUMBLE_BOOTS, SADDLE,
         POT_WATER, SPE_TURN_UNDEAD, bimanual } from './objects.js';
import { pline } from './display.js';
import { In_hell } from './dungeon.js';
import { is_demon, is_undead, is_vampshifter, nohands, throws_rocks,
         eyecount } from './mondata.js';
import { ABASE, AMAX, adjattrib, adjalign, change_luck, exercise } from './attrib.js';
import { losexp } from './exper.js';
import { near_capacity, nomul } from './hack.js';
import { paranoid_query } from './cmd.js';
import { welded, freehand } from './wield.js';
import { sobj_at, is_pool, is_lava, m_at, set_malign } from './makemon.js';
import { confers_luck } from './timeout.js';
import { region_danger } from './region.js';
import { xlev_to_rank } from './botl.js';
import { tty_yn_function } from './wintty.js';
import { couldsee } from './vision.js';
import { killed } from './mon.js';
import { monflee } from './monmove.js';
import { resist, resist_async } from './zap.js';
import { aggravate } from './potion.js';
import { GLIB, PLNMSG_OBJ_GLOWS, TELEDS_NO_FLAGS, STOMACH, SICK_ALL, FIXED_ABIL, EYE } from "./const.js";
import { AMULET_OF_STRANGULATION } from './objects.js';
import { M1_NOEYES, PM_CYCLOPS, PM_FLOATING_EYE, mons } from './monsters.js';
import { Yobjnam2, vtense, makeplural } from './objnam.js';
import { hcolor } from './do_name.js';
import { body_part } from './insight.js';
import { uncurse } from './mkobj.js';
import { make_stoned, make_slimed, make_sick, make_blinded, make_deaf, make_stunned,
         make_confused, make_hallucinated, set_itimeout } from './potion.js';
import { Your, You, You_feel } from './display.js';
import { useup } from './invent.js';
import { safe_teleds } from './teleport.js';
import { reset_utrap, heal_legs } from './trap.js';
import { init_uhunger } from './eat.js';
import { region_safety } from './region.js';
import { rnd, d } from './rng.js';
import { setuhpmax } from './attrib.js';
import { unpunish, punish } from './read.js';
import { rndcurse, attrcurse } from './sit.js';
import { An } from './objnam.js';
import { ANTIMAGIC } from './const.js';
import { encumber_msg } from './pickup.js';
import { summon_minion } from './minion.js';
import { mon_nam as mon_nam_pr, Monnam as Monnam_pr } from './do_name.js';
import { resists_elec as resists_elec_pr, resists_disint as resists_disint_pr } from './mondata.js';
import { xkilled as xkilled_pr } from './mon.js';
import { ureflects as ureflects_pr } from './mcastu.js';
import { monstseesu as monstseesu_pr, monstunseesu as monstunseesu_pr } from './uhitm.js';
import { disintegrate_arm as disintegrate_arm_pr } from './do_wear.js';
import { unchanger, stuck_ring } from './do_wear.js';
import { RIN_SUSTAIN_ABILITY, CORPSE, STATUE } from './objects.js';
import { OMONST, ANIMATE_SPELL } from './const.js';
import { revive } from './zap.js';
import { buried_ball_to_freedom } from './dig.js';
import { animate_statue } from './trap.js';
import { done as done_pr } from './end.js';
import { killer as killer_pr } from './topten.js';
import { REFLECTING, SHOCK_RES, DISINT_RES, W_ARM, W_ARMC, W_ARMS, M_SEEN_REFL,
         M_SEEN_ELEC, M_SEEN_DISINT, XKILL_NOMSG, XKILL_NOCORPSE, XKILL_NOCONDUCT,
         KILLED_BY as KILLED_BY_PR, DIED as DIED_PR, Is_astralevel as Is_astralevel_pr,
         Is_sanctum as Is_sanctum_pr } from './const.js';
import { rescued_from_terrain } from './trap.js';
import { DISSOLVED } from './const.js';
import { gloves_simple_name } from './objnam.js';
import { rehumanize } from './polyself.js';
import { make_glib } from './potion.js';
import { mdistu } from './hacklib.js';
import { wake_nearby } from './mon.js';
import { losehp } from './trap.js';
import { KILLED_BY_AN } from './const.js';
import { uprop } from './youprop.js';
import { TELEPAT, FAST, STEALTH, PROTECTION, SEE_INVIS, FIRE_RES, COLD_RES,
         SLEEP_RES, POISON_RES, FOOT, P_LONG_SWORD, P_BROAD_SWORD, INTRINSIC,
         FROMOUTSIDE, LARGEST_INT, ACH_TUNE, LL_DIVINEGIFT, LL_ARTIFACT,
         LL_SPOILER, ONAME_GIFT, ONAME_KNOW_ARTI } from './const.js';
import { WEAPON_CLASS, SPBOOK_CLASS, STRANGE_OBJECT, LONG_SWORD, RUNESWORD,
         MAGIC_MARKER, SPE_FINGER_OF_DEATH, SPE_RESTORE_ABILITY,
         SPE_BLANK_PAPER, is_weptool, u_wield_art, objects,
         OBJ_NAME } from './objects.js';
import { PM_WIZARD, PM_MONK } from './monsters.js';
import { POTION_CLASS } from './objects.js';
import { ART_EXCALIBUR, ART_STORMBRINGER, ART_VORPAL_BLADE } from './artilist.js';
import { artiname, exist_artifact, is_art, discover_artifact } from './artifact.js';
import { otense, yname, an, xname } from './objnam.js';
import { is_human } from './mondata.js';
import { You_hear, see_monsters, newsym } from './display.js';
import { record_achievement, mbodypart } from './insight.js';
import { pluslvl } from './exper.js';
import { force_learn_spell, spell_skilltype, spe_Unknown, spe_Fresh,
         spe_Forgotten } from './spell.js';
import { P_RESTRICTED, unrestrict_weapon_skill, weapon_type,
         add_weapon_skill } from './weapon.js';
import { observe_object, makeknown } from './o_init.js';
import { ansimpleoname, simpleonames, actualoname } from './iactions.js';
import { upstart, s_suffix } from './hacklib.js';
import { obfree, carrying } from './invent.js';
import { mksobj, mkobj, bless, place_object, rnd_class, SPBOOK_no_NOVEL } from './mkobj.js';
import { dropy } from './do.js';
import { oname } from './do_name.js';
import { uhis } from './mhitu.js';
import { which_armor } from './worn.js';
import { shieldeff } from './display.js';
import { Stunned } from './youprop.js';
import { AM_SANCTUM, nothing_happens, KILLED_BY, DIED, ESCAPED, ASCENDED, A_CURRENT, A_ORIGINAL, A_CG_CONVERT,
         Align2amask, AM_CHAOTIC, ROOM, NON_PM, MM_NOMSG, STRAT_APPEARMSG, CXN_ARTICLE, AGGRAVATE_MONSTER, LUCKMAX } from './const.js';
import { floorfood, peek_at_iced_corpse_age, eaten_stat } from './eat.js';
import { AMULET_OF_YENDOR, FAKE_AMULET_OF_YENDOR, carried } from './objects.js';
import { Amulet_off } from './do_wear.js';
import { useupf, feel_cockatrice } from './invent.js';
import { killer } from './topten.js';
import { done } from './end.js';
import { tty_display_nhwindow } from './wintty.js';
import { pline_The } from './display.js';
import { ALIGNLIM } from './attrib.js';
import { findpriest, temple_occupied, p_coaligned, angry_priest } from './priest.js';
import { dlord } from './minion.js';
import { makemon } from './makemon.js';
import { a_monnam } from './do_name.js';
import { strcmpi, sgn } from './hacklib.js';
import { nartifact_exist, mk_artifact, artifact_origin } from './artifact.js';
import { bare_artifactname } from './iactions.js';
import { corpse_xname } from './objnam.js';
import { rider_corpse_revival } from './pickup.js';
import { your_race, is_unicorn } from './mondata.js';
import { has_omonst } from './trap.js';
import { get_mtraits } from './mkobj.js';
import { something } from './dokick.js';
import { PM_ACID_BLOB, PM_WRAITH } from './monsters.js';
import { align_str } from './insight.js';
import { uchangealign } from './attrib.js';
/* C ref: defsym.h S_altar (cmap index) */
export const S_altar = 33;
const NH_BLACK = "black"; /* color.h */
const NH_AMBER = "amber"; /* decl.h */
const NH_GOLDEN = "golden";
const NH_LIGHT_BLUE = "light blue";

// C ref: pray.c Moloch
const Moloch = "Moloch";

// C ref: pray.c u_gname()
/* returns the name of the hero's deity */
export function u_gname() {
    return align_gname(game.u.ualign.type);
}

// C ref: pray.c altarmask_at()
/* the altarmask of the altar at x,y, or of a mimic posing as one */
export function altarmask_at(x, y) {
    let res = 0;

    if (isok(x, y)) {
        const mon = m_at(x, y);

        if (mon && mon.m_ap_type === M_AP_FURNITURE
            && mon.mappearance === S_altar)
            res = (MCORPSENM(mon) !== -1) /* has_mcorpsenm(mon) */
                  ? MCORPSENM(mon) : 0;
        else if (IS_ALTAR(game.level.at(x, y).typ))
            res = game.level.at(x, y).altarmask;
    }
    return res;
}

// C ref: pray.c a_gname() -- the name of the deity of the altar the hero
// is standing on
export function a_gname() {
    return a_gname_at(game.u.ux, game.u.uy);
}

// C ref: pray.c a_gname_at() -- the name of an altar's deity
export function a_gname_at(x, y) {
    if (!IS_ALTAR(game.level.at(x, y).typ))
        return null;

    return align_gname(a_align(x, y));
}

// C ref: pray.c align_gname()
export function align_gname(alignment) {
    let gnam;

    switch (alignment) {
    case A_NONE:
        gnam = Moloch;
        break;
    case A_LAWFUL:
        gnam = game.urole.lgod;
        break;
    case A_NEUTRAL:
        gnam = game.urole.ngod;
        break;
    case A_CHAOTIC:
        gnam = game.urole.cgod;
        break;
    default:
        // impossible("unknown alignment.");
        gnam = "someone";
        break;
    }
    if (gnam[0] === '_')
        gnam = gnam.slice(1);
    return gnam;
}

// C ref: pray.c hallu_gods[]
const hallu_gods = [
    "the Flying Spaghetti Monster", /* Church of the FSM */
    "Eris",                         /* Discordianism */
    "the Martians",                 /* every science fiction ever */
    "Xom",                          /* Crawl */
    "AnDoR dRaKoN",                 /* ADOM */
    "the Central Bank of Yendor",   /* economics */
    "Tooth Fairy",                  /* real world(?) */
    "Om",                           /* Discworld */
    "Yawgmoth",                     /* Magic: the Gathering */
    "Morgoth",                      /* LoTR */
    "Cthulhu",                      /* Lovecraft */
    "the Ori",                      /* Stargate */
    "destiny",                      /* why not? */
    "your Friend the Computer",     /* Paranoia */
];


// C ref: pray.c halu_gname()
/* hallucination handling for priest/minion names: select a random god
   iff character is hallucinating */
export function halu_gname(alignment) {
    let gnam = null;
    let which;

    if (!Hallucination())
        return align_gname(alignment);

    /* Some roles (Priest) don't have a pantheon unless we're playing as
       that role, so keep trying until we get a role which does have one.
       [If playing a Priest, the current pantheon will be twice as likely
       to get picked as any of the others.  That's not significant enough
       to bother dealing with.] */
    do
        which = randrole(true);
    while (!roles[which].lgod);

    switch (rn2_on_display_rng(9)) {
    case 0:
    case 1:
        gnam = roles[which].lgod;
        break;
    case 2:
    case 3:
        gnam = roles[which].ngod;
        break;
    case 4:
    case 5:
        gnam = roles[which].cgod;
        break;
    case 6:
    case 7:
        gnam = hallu_gods[rn2_on_display_rng(hallu_gods.length)];
        break;
    case 8:
        gnam = Moloch;
        break;
    default:
        /* impossible("rn2 broken in halu_gname?!?") */
        break;
    }
    if (!gnam) {
        /* impossible("No random god name?") */
        gnam = "your Friend the Computer"; /* Paranoia */
    }
    if (gnam[0] === '_')
        gnam = gnam.slice(1);
    return gnam;
}

// C ref: pray.c align_gtitle()
/* return "god" or "goddess" */
export function align_gtitle(alignment) {
    let gnam;
    let result = "god";

    switch (alignment) {
    case A_LAWFUL:
        gnam = game.urole.lgod;
        break;
    case A_NEUTRAL:
        gnam = game.urole.ngod;
        break;
    case A_CHAOTIC:
        gnam = game.urole.cgod;
        break;
    default:
        gnam = null;
        break;
    }
    if (gnam && gnam[0] === '_')
        result = "goddess";
    return result;
}

// ── C ref: pray.c #pray: dopray(), can_pray(), in_trouble(), prayer_done(),
//    angrygods(), gods_upset(), pleased() (the parts reached so far) ──

// C ref: pray.c godvoices[]
const godvoices = [
    "booms out", "thunders", "rings out", "booms",
];

const PIOUS = 20;
const DEVOUT = 14;
const STRIDENT = 4;

const TROUBLE_STONED = 14;
const TROUBLE_SLIMED = 13;
const TROUBLE_STRANGLED = 12;
const TROUBLE_LAVA = 11;
const TROUBLE_SICK = 10;
const TROUBLE_STARVING = 9;
const TROUBLE_REGION = 8; /* stinking cloud */
const TROUBLE_HIT = 7;
const TROUBLE_LYCANTHROPE = 6;
const TROUBLE_COLLAPSING = 5;
const TROUBLE_STUCK_IN_WALL = 4;
const TROUBLE_CURSED_LEVITATION = 3;
const TROUBLE_UNUSEABLE_HANDS = 2;
const TROUBLE_CURSED_BLINDFOLD = 1;

const TROUBLE_PUNISHED = (-1);
const TROUBLE_FUMBLING = (-2);
const TROUBLE_CURSED_ITEMS = (-3);
const TROUBLE_SADDLE = (-4);
const TROUBLE_BLIND = (-5);
const TROUBLE_POISONED = (-6);
const TROUBLE_WOUNDED_LEGS = (-7);
const TROUBLE_HUNGRY = (-8);
const TROUBLE_STUNNED = (-9);
const TROUBLE_CONFUSED = (-10);
const TROUBLE_HALLUCINATION = (-11);

/* C ref: youprop.h -- intrinsic/extrinsic property tests */
function HProp(prop) { return game.u.uprops[prop]?.intrinsic || 0; }
function EProp(prop) { return game.u.uprops[prop]?.extrinsic || 0; }
/* C ref: pray.c ugod_is_angry(), on_altar(), on_shrine(), a_align() */
function ugod_is_angry() { return game.u.ualign.record < 0; }
function on_altar() { return IS_ALTAR(game.level.at(game.u.ux, game.u.uy).typ); }
function on_shrine() {
    return (game.level.at(game.u.ux, game.u.uy).altarmask & AM_SHRINE) !== 0;
}
function a_align(x, y) {
    return Amask2align(game.level.at(x, y).altarmask & AM_MASK);
}
/* C ref: obj.h Cursed_obj() */
function Cursed_obj(obj, typ) { return !!(obj && obj.otyp === typ && obj.cursed); }

// C ref: pray.c critically_low_hp()
/* critically low hit points if hp <= 5 or hp <= maxhp/N for some N */
export function critically_low_hp(only_if_injured) {
    const u = game.u;
    let divisor, hplim,
        curhp = Upolyd() ? u.mh : u.uhp,
        maxhp = Upolyd() ? u.mhmax : u.uhpmax;

    if (only_if_injured && !(curhp < maxhp))
        return false;
    hplim = 15 * u.ulevel;
    if (maxhp > hplim)
        maxhp = hplim;
    /* 7 used to be the unconditional divisor */
    switch (xlev_to_rank(u.ulevel)) { /* maps 1..30 into 0..8 */
    case 0:
    case 1:
        divisor = 5;
        break; /* explvl 1 to 5 */
    case 2:
    case 3:
        divisor = 6;
        break; /* explvl 6 to 13 */
    case 4:
    case 5:
        divisor = 7;
        break; /* explvl 14 to 21 */
    case 6:
    case 7:
        divisor = 8;
        break; /* explvl 22 to 29 */
    default:
        divisor = 9;
        break; /* explvl 30+ */
    }
    /* 5 is a magic number in TROUBLE_HIT handling below */
    return (curhp <= 5 || curhp * divisor <= maxhp);
}

// C ref: pray.c blocked_boulder()
function blocked_boulder(dx, dy) {
    const u = game.u;
    let count = 0;

    for (const otmp of game.level.objects || [])
        if (otmp.where === 'OBJ_FLOOR' && otmp.ox === u.ux + dx
            && otmp.oy === u.uy + dy && otmp.otyp === BOULDER)
            count += otmp.quan;

    const nx = u.ux + 2 * dx, ny = u.uy + 2 * dy; /* next spot beyond boulder(s) */
    switch (count) {
    case 0:
        /* no boulders--not blocked */
        return false;
    case 1:
        /* possibly blocked depending on if it's pushable */
        break;
    case 2:
        /* this is only approximate since multiple boulders might sink */
        if (isok(nx, ny) && (is_pool(nx, ny) || is_lava(nx, ny))) /* is_pool_or_lava() */
            break; /* still need Sokoban check below */
        /*FALLTHRU*/
    default:
        /* more than one boulder--blocked after they push the top one;
           don't force them to push it first to find out */
        return true;
    }

    if (dx && dy && game.level.flags.sokoban_rules) /* can't push boulder diagonally in Sokoban */
        return true;
    if (!isok(nx, ny))
        return true;
    if (IS_OBSTRUCTED(game.level.at(nx, ny).typ))
        return true;
    if (sobj_at(BOULDER, nx, ny))
        return true;

    return false;
}

// C ref: pray.c stuck_in_wall()
/* return True if surrounded by impassible rock, regardless of the state
   of your own location (for example, inside a doorless closet) */
export function stuck_in_wall() {
    const u = game.u;
    let count = 0;

    if (Passes_walls())
        return false;
    for (let i = -1; i <= 1; i++) {
        const x = u.ux + i;
        for (let j = -1; j <= 1; j++) {
            if (!i && !j)
                continue;
            const y = u.uy + j;
            if (!isok(x, y)
                || (IS_OBSTRUCTED(game.level.at(x, y).typ)
                    && (game.level.at(x, y).typ !== SDOOR
                        && game.level.at(x, y).typ !== SCORR))
                || (blocked_boulder(i, j) && !throws_rocks(game.youmonst.data)))
                ++count;
        }
    }
    return (count === 8);
}

// C ref: pray.c worst_cursed_item()
function worst_cursed_item() {
    const g = game;
    let otmp;

    /* if strained or worse, check for loadstone first */
    if (near_capacity() >= HVY_ENCUMBER) {
        for (otmp = g.invent; otmp; otmp = otmp.nobj)
            if (Cursed_obj(otmp, LOADSTONE))
                return otmp;
    }
    /* weapon takes precedence if it is interfering
       with taking off a ring or putting on a shield */
    if (welded(g.uwep) && (g.uright || bimanual(g.uwep))) { /* weapon */
        otmp = g.uwep;
    /* gloves come next, due to rings */
    } else if (g.uarmg && g.uarmg.cursed) { /* gloves */
        otmp = g.uarmg;
    /* then shield due to two handed weapons and spells */
    } else if (g.uarms && g.uarms.cursed) { /* shield */
        otmp = g.uarms;
    /* then cloak due to body armor */
    } else if (g.uarmc && g.uarmc.cursed) { /* cloak */
        otmp = g.uarmc;
    } else if (g.uarm && g.uarm.cursed) { /* suit */
        otmp = g.uarm;
    /* if worn helmet of opposite alignment is making you an adherent
       of the current god, he/she/it won't uncurse that for you */
    } else if (g.uarmh && g.uarmh.cursed /* helmet */
               && g.uarmh.otyp !== HELM_OF_OPPOSITE_ALIGNMENT) {
        otmp = g.uarmh;
    } else if (g.uarmf && g.uarmf.cursed) { /* boots */
        otmp = g.uarmf;
    } else if (g.uarmu && g.uarmu.cursed) { /* shirt */
        otmp = g.uarmu;
    } else if (g.uamul && g.uamul.cursed) { /* amulet */
        otmp = g.uamul;
    } else if (g.uleft && g.uleft.cursed) { /* left ring */
        otmp = g.uleft;
    } else if (g.uright && g.uright.cursed) { /* right ring */
        otmp = g.uright;
    } else if (g.ublindf && g.ublindf.cursed) { /* eyewear */
        otmp = g.ublindf; /* must be non-blinding lenses */
    /* if weapon wasn't handled above, do it now */
    } else if (welded(g.uwep)) { /* weapon */
        otmp = g.uwep;
    /* active secondary weapon even though it isn't welded */
    } else if (g.uswapwep && g.uswapwep.cursed && g.u.twoweap) {
        otmp = g.uswapwep;
    /* all worn items ought to be handled by now */
    } else {
        for (otmp = g.invent; otmp; otmp = otmp.nobj) {
            if (!otmp.cursed)
                continue;
            if (otmp.otyp === LOADSTONE || confers_luck(otmp))
                break;
        }
    }
    return otmp || null;
}

// C ref: pray.c in_trouble()
/*
 * Return 0 if nothing particular seems wrong, positive numbers for
 * serious trouble, and negative numbers for comparative annoyances.
 * This returns the worst problem. There may be others, and the gods
 * may fix more than one.
 */
function in_trouble() {
    const g = game;
    const u = g.u;

    /*
     * major troubles
     */
    if (HProp(STONED))
        return TROUBLE_STONED;
    if (HProp(SLIMED))
        return TROUBLE_SLIMED;
    if (HProp(STRANGLED))
        return TROUBLE_STRANGLED;
    if (u.utrap && u.utraptype === TT_LAVA)
        return TROUBLE_LAVA;
    if (HProp(SICK))
        return TROUBLE_SICK;
    if (u.uhs >= WEAK)
        return TROUBLE_STARVING;
    if (region_danger())
        return TROUBLE_REGION;
    if ((!Upolyd() || Unchanging()) && critically_low_hp(false))
        return TROUBLE_HIT;
    if (u.ulycn >= LOW_PM) /* ismnum(u.ulycn) */
        return TROUBLE_LYCANTHROPE;
    if (near_capacity() >= EXT_ENCUMBER && AMAX(A_STR) - ABASE(A_STR) > 3)
        return TROUBLE_COLLAPSING;
    if (stuck_in_wall())
        return TROUBLE_STUCK_IN_WALL;
    if (Cursed_obj(g.uarmf, LEVITATION_BOOTS)
        || stuck_ring(g.uleft, RIN_LEVITATION)
        || stuck_ring(g.uright, RIN_LEVITATION))
        return TROUBLE_CURSED_LEVITATION;
    if (nohands(g.youmonst.data) || !freehand()) {
        /* for bag/box access [cf use_container()]...
           make sure it's a case that we know how to handle;
           otherwise "fix all troubles" would get stuck in a loop */
        if (welded(g.uwep))
            return TROUBLE_UNUSEABLE_HANDS;
        let otmp;
        if (Upolyd() && nohands(g.youmonst.data)
            && (!Unchanging() || ((otmp = unchanger()) !== null && otmp.cursed)))
            return TROUBLE_UNUSEABLE_HANDS;
    }
    if (g.ublindf && g.ublindf.cursed && EProp(BLINDED)) /* Blindfolded */
        return TROUBLE_CURSED_BLINDFOLD;

    /*
     * minor troubles
     */
    if (g.uball || (u.utrap && u.utraptype === TT_BURIEDBALL)) /* Punished */
        return TROUBLE_PUNISHED;
    if (Cursed_obj(g.uarmg, GAUNTLETS_OF_FUMBLING)
        || Cursed_obj(g.uarmf, FUMBLE_BOOTS))
        return TROUBLE_FUMBLING;
    if (worst_cursed_item())
        return TROUBLE_CURSED_ITEMS;
    if (u.usteed) { /* can't voluntarily dismount from a cursed saddle */
        const otmp = which_armor(u.usteed, W_SADDLE);
        if (Cursed_obj(otmp, SADDLE))
            return TROUBLE_SADDLE;
    }

    if ((HProp(BLINDED) & TIMEOUT) > 1 && !(HProp(BLINDED) & ~TIMEOUT)
        && !u.uswallow)
        return TROUBLE_BLIND; /* attacktype_fordmg(u.ustuck AT_ENGL AD_BLND):
                                 engulfing isn't ported */
    /* deafness isn't its own trouble; healing magic cures deafness
       when it cures blindness, so do the same with trouble repair */
    if ((HProp(DEAF) & TIMEOUT) > 1)
        return TROUBLE_BLIND;

    for (let i = 0; i < A_MAX; i++)
        if (ABASE(i) < AMAX(i))
            return TROUBLE_POISONED;
    if (Wounded_legs() && !u.usteed)
        return TROUBLE_WOUNDED_LEGS;
    if (u.uhs >= HUNGRY)
        return TROUBLE_HUNGRY;
    if (HProp(STUNNED) & TIMEOUT)
        return TROUBLE_STUNNED;
    if (HProp(CONFUSION) & TIMEOUT)
        return TROUBLE_CONFUSED;
    if (HProp(HALLUC) & TIMEOUT)
        return TROUBLE_HALLUCINATION;
    return 0;
}

// C ref: pray.c godvoice()
async function godvoice(g_align, words) {
    let quot = "";

    if (words)
        quot = "\"";
    else
        words = "";

    await pline(`The voice of ${align_gname(g_align)} ${ROLL_FROM(godvoices)}: ${
        quot}${words}${quot}`); /* pline_The() */
}

// C ref: pray.c gods_angry()
async function gods_angry(g_align) {
    await godvoice(g_align, "Thou hast angered me.");
}

// C ref: pray.c gods_upset() -- the g_align god is upset with you
async function gods_upset(g_align) {
    const u = game.u;
    if (g_align === u.ualign.type)
        u.ugangr++;
    else if (u.ugangr)
        u.ugangr--;
    await angrygods(g_align);
}

// C ref: pray.c desecrate_altar()
export async function desecrate_altar(highaltar, altaralign) {
    const u = game.u;
    let gvbuf;

    /*
     * REAL BAD NEWS!!! High altars cannot be converted.  Even an attempt
     * gets the god who owns it truly pissed off.  The same effect for
     * deliberately destroying a normal altar.
     */
    /* if you did this to your own altar, your god will hold a grudge... */
    if (altaralign === u.ualign.type) {
        adjalign(-20);
        u.ugangr += 5;
    }
    await You_feel("the air around you grow charged...");
    await pline(`Suddenly, you realize that ${
        align_gname(altaralign)} has noticed you...`);
    gvbuf = `So, mortal!  You dare desecrate my ${
        highaltar ? "High Temple" : "altar"}!`;
    await godvoice(altaralign, gvbuf);
    /* Throw everything we have at the player */
    await god_zaps_you(altaralign);
}

// C ref: pray.c god_zaps_you()
async function god_zaps_you(resp_god) {
    const u = game.u, g = game;

    if (u.uswallow) {
        await pline("Suddenly a bolt of lightning comes down at you from the heavens!");
        await pline(`It strikes ${mon_nam_pr(u.ustuck)}!`);
        if (!resists_elec_pr(u.ustuck)) {
            await pline(`${Monnam_pr(u.ustuck)} fries to a crisp!`);
            /* Yup, you get experience.  It takes guts to successfully
             * pull off this trick on your god, anyway.
             * Other credit/blame applies (luck or alignment adjustments),
             * but not direct kill count (pacifist conduct).
             */
            await xkilled_pr(u.ustuck, XKILL_NOMSG | XKILL_NOCONDUCT);
        } else
            await pline(`${Monnam_pr(u.ustuck)} seems unaffected.`);
    } else {
        await pline("Suddenly, a bolt of lightning strikes you!");
        if (Reflecting()) { /* Reflecting */
            await shieldeff(game.u.ux, game.u.uy);
            if (Blind())
                await pline("For some reason you're unaffected.");
            else
                await ureflects_pr("%s reflects from your %s.", "It");
            monstseesu_pr(M_SEEN_REFL);
        } else if (Shock_resistance()) { /* Shock_resistance */
            await shieldeff(game.u.ux, game.u.uy);
            await pline("It seems not to affect you.");
            monstseesu_pr(M_SEEN_ELEC);
            monstunseesu_pr(M_SEEN_REFL);
        } else {
            await fry_by_god(resp_god, false);
            monstunseesu_pr(M_SEEN_REFL | M_SEEN_ELEC);
        }
    }

    await pline(`${align_gname(resp_god)} is not deterred...`);
    if (u.uswallow) {
        await pline(`A wide-angle disintegration beam aimed at you hits ${
            mon_nam_pr(u.ustuck)}!`);
        if (!resists_disint_pr(u.ustuck)) {
            await pline(`${Monnam_pr(u.ustuck)} disintegrates into a pile of dust!`);
            await xkilled_pr(u.ustuck,
                             XKILL_NOMSG | XKILL_NOCORPSE | XKILL_NOCONDUCT);
        } else
            await pline(`${Monnam_pr(u.ustuck)} seems unaffected.`);
    } else {
        await pline("A wide-angle disintegration beam hits you!");

        /* disintegrate shield and body armor before disintegrating
         * the impudent mortal, like black dragon breath -3.
         */
        const ERefl = EProp(REFLECTING), EDisint = EProp(DISINT_RES);
        if (g.uarms && !(ERefl & W_ARMS) && !(EDisint & W_ARMS))
            await disintegrate_arm_pr(g.uarms);
        if (g.uarmc && !(ERefl & W_ARMC) && !(EDisint & W_ARMC))
            await disintegrate_arm_pr(g.uarmc);
        if (g.uarm && !(ERefl & W_ARM) && !(EDisint & W_ARM) && !g.uarmc)
            await disintegrate_arm_pr(g.uarm);
        if (g.uarmu && !g.uarm && !g.uarmc)
            await disintegrate_arm_pr(g.uarmu);
        if (!Disint_resistance()) { /* !Disint_resistance */
            await fry_by_god(resp_god, true);
            monstunseesu_pr(M_SEEN_DISINT);
        } else {
            await You(`bask in its ${NH_BLACK} glow for a minute...`);
            await godvoice(resp_god, "I believe it not!");
            monstseesu_pr(M_SEEN_DISINT);
        }
        if (Is_astralevel_pr(u.uz) || Is_sanctum_pr(u.uz)) {
            /* one more try for high altars */
            /* SetVoice(): speech synthesis only */
            await verbalize("Thou cannot escape my wrath, mortal!");
            await summon_minion(resp_god, false);
            await summon_minion(resp_god, false);
            await summon_minion(resp_god, false);
            await verbalize(`Destroy ${game.flags.female ? "her" : "him"}, my servants!`); /* uhim() */
        }
    }
}

// C ref: pray.c fry_by_god()
async function fry_by_god(resp_god, via_disintegration) {
    await You(`${!via_disintegration ? "fry to a crisp"
                                     : "disintegrate into a pile of dust"}!`);
    killer_pr().format = KILLED_BY_PR;
    killer_pr().name = `the wrath of ${align_gname(resp_god)}`;
    await done_pr(DIED_PR);
}

// C ref: pray.c angrygods()
async function angrygods(resp_god) {
    const u = game.u;
    let maxanger, new_ublesscnt;

    if (Inhell())
        resp_god = A_NONE;
    u.ublessed = 0; /* lose divine protection */

    /* changed from tmp = u.ugangr + abs (u.uluck) -- rph */
    /* added test for alignment diff -dlc */
    if (resp_god !== u.ualign.type)
        maxanger = Math.trunc(u.ualign.record / 2)
                   + (Luck() > 0 ? -Math.trunc(Luck() / 3) : -Luck());
    else
        maxanger = 3 * u.ugangr + ((Luck() > 0 || u.ualign.record >= STRIDENT)
                                   ? -Math.trunc(Luck() / 3)
                                   : -Luck());
    if (maxanger < 1)
        maxanger = 1; /* possible if bad align & good luck */
    else if (maxanger > 15)
        maxanger = 15; /* be reasonable */

    switch (rn2(maxanger)) {
    case 0:
    case 1:
        await You_feel(`that ${align_gname(resp_god)} is ${
            Hallucination() ? "bummed" : "displeased"}.`); /* You_feel() */
        break;
    case 2:
    case 3:
        await godvoice(resp_god, null);
        await pline(`"Thou ${(ugod_is_angry() && resp_god === u.ualign.type)
                              ? "hast strayed from the path"
                              : "art arrogant"}, ${
            game.youmonst.data.mlet === S_HUMAN ? "mortal" : "creature"}."`);
        /* SetVoice(): speech synthesis only */
        await verbalize("Thou must relearn thy lessons!");
        await adjattrib(A_WIS, -1, 0 /* FALSE */);
        await losexp(null);
        break;
    case 6:
        if (!game.uball) { /* !Punished */
            await gods_angry(resp_god);
            await punish(null);
            break;
        }
        /* FALLTHRU */
    case 4:
    case 5:
        await gods_angry(resp_god);
        if (!Blind() && !Antimagic())
            await pline(`${An(hcolor(NH_BLACK))} glow surrounds you.`);
        if (rn2(2) || !(await attrcurse()))
            await rndcurse();
        break;
    case 7:
    case 8:
        await godvoice(resp_god, null);
        /* SetVoice(): speech synthesis only */
        await verbalize(`Thou durst ${
            (on_altar() && (a_align(u.ux, u.uy) !== resp_god))
                ? "scorn"
                : "call upon"} me?`);
        /* [why isn't this using verbalize()?] */
        await pline(`"Then die, ${
            (game.youmonst.data.mlet === S_HUMAN) ? "mortal" : "creature"}!"`);
        await summon_minion(resp_god, false);
        break;

    default:
        await gods_angry(resp_god);
        await god_zaps_you(resp_god);
        break;
    }
    /* even though this might not be in response to prayer, set pray timer */
    new_ublesscnt = rnz(300);
    if (new_ublesscnt > u.ublesscnt)
        u.ublesscnt = new_ublesscnt;
}

// C ref: pray.c fix_curse_trouble()
async function fix_curse_trouble(otmp, what) {
    const g = game;
    if (!otmp) {
        console.error('impossible: fix_curse_trouble: nothing to uncurse.');
        return;
    }
    if (otmp === g.uarmg && Glib()) {
        make_glib(0);
        await Your(`${gloves_simple_name(g.uarmg)} are no longer slippery.`);
        if (!otmp.cursed)
            return;
    }
    if (!Blind() || (otmp === g.ublindf
                     && EProp(BLINDED) && !Blinded())) { /* Blindfolded_only */
        await pline(`${what ? what : Yobjnam2(otmp, "softly glow")} ${hcolor("amber") /* NH_AMBER */}.`);
        g.iflags.last_msg = PLNMSG_OBJ_GLOWS;
        otmp.bknown = !Hallucination(); /* ok to skip set_bknown() */
    }
    uncurse(otmp);
    /* update_inventory(): no perm_invent */
}

// C ref: pray.c fix_worst_trouble()
async function fix_worst_trouble(trouble) {
    const g = game;
    const u = g.u;
    let i, maxhp;
    let otmp = null;
    let what = null;
    const leftglow = "Your left ring softly glows",
          rightglow = "Your right ring softly glows";

    switch (trouble) {
    case TROUBLE_STONED:
        await make_stoned(0, "You feel more limber.", 0, null);
        break;
    case TROUBLE_SLIMED:
        await make_slimed(0, "The slime disappears.");
        break;
    case TROUBLE_STRANGLED:
        if (g.uamul && g.uamul.otyp === AMULET_OF_STRANGULATION) {
            await Your("amulet vanishes!");
            useup(g.uamul);
        }
        await You("can breathe again.");
        u.uprops[STRANGLED].intrinsic = 0; /* Strangled = 0 */
        g.disp_botl = true;
        break;
    case TROUBLE_LAVA:
        /* teleport should always succeed, but if not, just untrap them */
        if (!(await safe_teleds(TELEDS_NO_FLAGS)))
            await reset_utrap(true);
        await rescued_from_terrain(DISSOLVED); /* DISSOLVED: pending cause of death
                                                * if trouble didn't get cured */
        break;
    case TROUBLE_STARVING:
        /* temporarily lost strength recovery now handled by init_uhunger() */
        /*FALLTHRU*/
    case TROUBLE_HUNGRY:
        await Your(`${body_part(STOMACH)} feels content.`);
        await init_uhunger();
        g.disp_botl = true;
        break;
    case TROUBLE_SICK:
        await You_feel("better.");
        await make_sick(0, null, false, SICK_ALL);
        break;
    case TROUBLE_REGION:
        /* stinking cloud, with hero vulnerable to HP loss */
        await region_safety();
        break;
    case TROUBLE_HIT:
        /* "fix all troubles" will keep trying if hero has
           5 or less hit points, so make sure they're always
           boosted to be more than that */
        await You_feel("much better.");
        if (Upolyd()) {
            maxhp = u.mhmax + rnd(5);
            setuhpmax(Math.max(maxhp, 5 + 1), false); /* acts as setmhmax() */
            u.mh = u.mhmax;
        }
        maxhp = u.uhpmax;
        if (maxhp < u.ulevel * 5 + 11)
            maxhp += rnd(5);
        /* True: update u.uhpmax even if currently poly'd */
        setuhpmax(Math.max(maxhp, 5 + 1), true);
        u.uhp = u.uhpmax; /* setuhpmax() will do this when u.uhp is higher
                           * than u.uhpmax; prayer also does this if lower */
        g.disp_botl = true;
        break;
    case TROUBLE_COLLAPSING:
        /* override Fixed_abil; uncurse that if feasible */
        await You_feel(`${(AMAX(A_STR) - ABASE(A_STR) > 6) ? "much " : ""}stronger.`);
        u.acurr.a[A_STR] = u.amax.a[A_STR]; /* ABASE(A_STR) = AMAX(A_STR) */
        g.disp_botl = true;
        if (Fixed_abil()) {
            if ((otmp = stuck_ring(g.uleft, RIN_SUSTAIN_ABILITY)) !== null) {
                if (otmp === g.uleft)
                    what = leftglow;
            } else if ((otmp = stuck_ring(g.uright, RIN_SUSTAIN_ABILITY))
                       !== null) {
                if (otmp === g.uright)
                    what = rightglow;
            }
            if (otmp) {
                await fix_curse_trouble(otmp, what);
                break;
            }
        }
        break;
    case TROUBLE_STUCK_IN_WALL:
        /* no control, but works on no-teleport levels */
        if (await safe_teleds(TELEDS_NO_FLAGS)) {
            await Your("surroundings change.");
        } else {
            /* safe_teleds() couldn't find a safe place; perhaps the
               level is completely full.  As a last resort, confer
               intrinsic wall/rock-phazing.  Hero might get stuck
               again fairly soon.... */
            set_itimeout(PASSES_WALLS, d(4, 4) + 4); /* 8..20 */
            /* how else could you move between packed rocks or among
               lattice forming "solid" rock? */
            await You_feel("much slimmer.");
        }
        break;
    case TROUBLE_CURSED_LEVITATION:
        if (Cursed_obj(g.uarmf, LEVITATION_BOOTS)) {
            otmp = g.uarmf;
        } else if ((otmp = stuck_ring(g.uleft, RIN_LEVITATION)) !== null) {
            if (otmp === g.uleft)
                what = leftglow;
        } else if ((otmp = stuck_ring(g.uright, RIN_LEVITATION)) !== null) {
            if (otmp === g.uright)
                what = rightglow;
        }
        await fix_curse_trouble(otmp, what);
        break;
    case TROUBLE_UNUSEABLE_HANDS:
        if (welded(g.uwep)) {
            otmp = g.uwep;
            await fix_curse_trouble(otmp, what);
            break;
        }
        if (Upolyd() && nohands(g.youmonst.data)) {
            if (!Unchanging()) {
                await Your("shape becomes uncertain.");
                await rehumanize(); /* "You return to {normal} form." */
            } else if ((otmp = unchanger()) !== null && otmp.cursed) {
                /* otmp is an amulet of unchanging */
                await fix_curse_trouble(otmp, what);
                break;
            }
        }
        if (nohands(g.youmonst.data) || !freehand())
            console.error('impossible: fix_worst_trouble: couldn\'t cure hands.');
        break;
    case TROUBLE_CURSED_BLINDFOLD:
        otmp = g.ublindf;
        await fix_curse_trouble(otmp, what);
        break;
    case TROUBLE_LYCANTHROPE:
        await you_unwere(true);
        break;
    case TROUBLE_PUNISHED:
        await Your("chain disappears.");
        if (u.utrap && u.utraptype === TT_BURIEDBALL)
            await buried_ball_to_freedom();
        else
            await unpunish();
        break;
    case TROUBLE_FUMBLING:
        if (Cursed_obj(g.uarmg, GAUNTLETS_OF_FUMBLING))
            otmp = g.uarmg;
        else if (Cursed_obj(g.uarmf, FUMBLE_BOOTS))
            otmp = g.uarmf;
        await fix_curse_trouble(otmp, what);
        break;
    case TROUBLE_CURSED_ITEMS:
        otmp = worst_cursed_item();
        if (otmp === g.uright)
            what = rightglow;
        else if (otmp === g.uleft)
            what = leftglow;
        await fix_curse_trouble(otmp, what);
        break;
    case TROUBLE_POISONED:
        /* override Fixed_abil; ignore items which confer that */
        if (Hallucination())
            await pline("There's a tiger in your tank.");
        else
            await You_feel("in good health again.");
        for (i = 0; i < A_MAX; i++) {
            if (ABASE(i) < AMAX(i)) {
                u.acurr.a[i] = u.amax.a[i]; /* ABASE(i) = AMAX(i) */
                g.disp_botl = true;
            }
        }
        await encumber_msg();
        break;
    case TROUBLE_BLIND: { /* handles deafness as well as blindness */
        let msgbuf = "";
        let eyes = body_part(EYE);
        const cure_deaf = (HProp(DEAF) & TIMEOUT) ? true : false;

        if (Blinded()) {
            if (eyecount(g.youmonst.data) !== 1)
                eyes = makeplural(eyes);
            msgbuf = `Your ${eyes} ${vtense(eyes, "feel")} better`;
            u.ucreamed = 0;
            await make_blinded(0, false);
        }
        if (cure_deaf) {
            await make_deaf(0, false);
            if (!Deaf())
                msgbuf += `${!msgbuf ? "You" : " and you"} can hear again`;
        }
        if (msgbuf)
            await pline(`${msgbuf}.`);
        break;
    }
    case TROUBLE_WOUNDED_LEGS:
        await heal_legs(0);
        break;
    case TROUBLE_STUNNED:
        await make_stunned(0, true);
        break;
    case TROUBLE_CONFUSED:
        await make_confused(0, true);
        break;
    case TROUBLE_HALLUCINATION:
        await pline("Looks like you are back in Kansas.");
        await make_hallucinated(0, false, 0);
        break;
    case TROUBLE_SADDLE:
        otmp = which_armor(u.usteed, W_SADDLE);
        if (!Blind()) {
            await pline(`${Yobjnam2(otmp, "softly glow")} ${hcolor(NH_AMBER)}.`);
            otmp.bknown = 1; /* set_bknown(otmp, 1): perm_invent isn't ported */
        }
        uncurse(otmp);
        break;
    }
}

// C ref: pray.c at_your_feet()
async function at_your_feet(str) {
    const u = game.u;

    if (Blind())
        str = "Something"; /* Something */
    if (u.uswallow) {
        /* barrier between you and the floor */
        await pline(`${str} ${vtense(str, "drop")} into ${
            s_suffix(mon_nam_pr(u.ustuck))} ${mbodypart(u.ustuck, STOMACH)}.`);
    } else {
        await pline(`${str} ${vtense(str, Blind() ? "land" : "appear")} ${
            Levitation() ? "beneath" : "at"} your ${makeplural(body_part(FOOT))}!`);
    }
}

// C ref: pray.c ok_wep()
function ok_wep(o) { return !!(o && (o.oclass === WEAPON_CLASS || is_weptool(o))); }

// C ref: pray.c gcrownu()
async function gcrownu() {
    const g = game;
    const u = g.u;
    let obj;
    let what;
    let already_exists, in_hand;
    let class_gift;

    uprop(SEE_INVIS).intrinsic |= FROMOUTSIDE;
    uprop(FIRE_RES).intrinsic |= FROMOUTSIDE;
    uprop(COLD_RES).intrinsic |= FROMOUTSIDE;
    uprop(SHOCK_RES).intrinsic |= FROMOUTSIDE;
    uprop(SLEEP_RES).intrinsic |= FROMOUTSIDE;
    uprop(POISON_RES).intrinsic |= FROMOUTSIDE;
    await godvoice(u.ualign.type, null);

    class_gift = STRANGE_OBJECT;
    /* 3.3.[01] had this in the A_NEUTRAL case,
       preventing chaotic wizards from receiving a spellbook */
    if (g.urole.mnum === PM_WIZARD /* Role_if() */
        && !u_wield_art(ART_VORPAL_BLADE)
        && !u_wield_art(ART_STORMBRINGER)
        && !carrying(SPE_FINGER_OF_DEATH)) {
        class_gift = SPE_FINGER_OF_DEATH;
    } else if (g.urole.mnum === PM_MONK && (!g.uwep || !g.uwep.oartifact)
               && !carrying(SPE_RESTORE_ABILITY)) {
        /* monks rarely wield a weapon */
        class_gift = SPE_RESTORE_ABILITY;
    }

    obj = ok_wep(g.uwep) ? g.uwep : null;
    already_exists = in_hand = false; /* lint suppression */
    switch (u.ualign.type) {
    case A_LAWFUL:
        u.uevent.uhand_of_elbereth = 1;
        /* SetVoice((struct monst *) 0, 0, 80, voice_deity) */
        await verbalize("I crown thee...  The Hand of Elbereth!");
        livelog_printf(LL_DIVINEGIFT,
                       `was crowned "The Hand of Elbereth" by ${u_gname()}`);
        break;
    case A_NEUTRAL:
        u.uevent.uhand_of_elbereth = 2;
        in_hand = u_wield_art(ART_VORPAL_BLADE);
        already_exists = exist_artifact(LONG_SWORD,
                                        artiname(ART_VORPAL_BLADE));
        /* SetVoice((struct monst *) 0, 0, 80, voice_deity) */
        await verbalize("Thou shalt be my Envoy of Balance!");
        livelog_printf(LL_DIVINEGIFT,
                       `became ${s_suffix(u_gname())} Envoy of Balance`);
        break;
    case A_CHAOTIC:
        u.uevent.uhand_of_elbereth = 3;
        in_hand = u_wield_art(ART_STORMBRINGER);
        already_exists = exist_artifact(RUNESWORD,
                                        artiname(ART_STORMBRINGER));
        what = (((already_exists && !in_hand) || class_gift !== STRANGE_OBJECT)
                ? "take lives"
                : "steal souls");
        /* SetVoice((struct monst *) 0, 0, 80, voice_deity) */
        await verbalize(`Thou art chosen to ${what} for My Glory!`);
        livelog_printf(LL_DIVINEGIFT,
                       `was chosen to ${what} for the Glory of ${u_gname()}`);
        break;
    }

    if (objects[class_gift].oc_class === SPBOOK_CLASS) {
        obj = mksobj(class_gift, true, false);
        /* get book type before dropping (don't think that could destroy
           the book because we need to be on an altar in order to become
           crowned, but be paranoid about it) */
        const bbuf = actualoname(obj); /* for livelog; "spellbook of <foo>"
                                        * even if hero doesn't know book */
        bless(obj);
        obj.bknown = 1; /* ok to skip set_bknown() */
        observe_object(obj, Hallucination());
        await at_your_feet(upstart(ansimpleoname(obj)));
        await dropy(obj);
        u.ugifts++;
        /* not an artifact, but treat like one for this situation;
           classify as a spoiler in case player hasn't IDed the book yet */
        livelog_printf(LL_DIVINEGIFT | LL_ARTIFACT | LL_SPOILER,
                       `was bestowed with ${bbuf}`);

        /* when getting a new book for known spell, enhance
           currently wielded weapon rather than the book */
        if (known_spell(class_gift) !== spe_Unknown && ok_wep(g.uwep))
            obj = g.uwep; /* to be blessed,&c */
    }

    switch (u.ualign.type) {
    case A_LAWFUL:
        if (class_gift !== STRANGE_OBJECT) {
            ; /* already got bonus above */
        } else if (obj && obj.otyp === LONG_SWORD && !obj.oartifact) {
            const lbuf = simpleonames(obj); /* before transformation */

            if (!Blind())
                await Your("sword shines brightly for a moment.");
            obj = oname(obj, artiname(ART_EXCALIBUR),
                        ONAME_GIFT | ONAME_KNOW_ARTI);
            if (is_art(obj, ART_EXCALIBUR)) {
                u.ugifts++;
                livelog_printf(LL_DIVINEGIFT | LL_ARTIFACT,
                               `had ${uhis()} wielded ${lbuf} transformed into ${
                                   artiname(ART_EXCALIBUR)}`);
            }
        }
        /* acquire Excalibur's skill regardless of weapon or gift */
        unrestrict_weapon_skill(P_LONG_SWORD);
        if (is_art(obj, ART_EXCALIBUR))
            discover_artifact(ART_EXCALIBUR);
        break;
    case A_NEUTRAL:
        if (class_gift !== STRANGE_OBJECT) {
            ; /* already got bonus above */
        } else if (obj && in_hand) {
            await Your(`${xname(obj)} goes snicker-snack!`);
            observe_object(obj, Hallucination());
        } else if (!already_exists) {
            obj = mksobj(LONG_SWORD, false, false);
            obj = oname(obj, artiname(ART_VORPAL_BLADE),
                        ONAME_GIFT | ONAME_KNOW_ARTI);
            obj.spe = 1;
            await at_your_feet("A sword");
            await dropy(obj);
            u.ugifts++;
            livelog_printf(LL_DIVINEGIFT | LL_ARTIFACT,
                           `was bestowed with ${artiname(ART_VORPAL_BLADE)}`);
        }
        /* acquire Vorpal Blade's skill regardless of weapon or gift */
        unrestrict_weapon_skill(P_LONG_SWORD);
        if (is_art(obj, ART_VORPAL_BLADE))
            discover_artifact(ART_VORPAL_BLADE);
        break;
    case A_CHAOTIC: {
        const swordbuf = `${hcolor(NH_BLACK)} sword`;

        if (class_gift !== STRANGE_OBJECT) {
            ; /* already got bonus above */
        } else if (obj && in_hand) {
            await Your(`${swordbuf} hums ominously!`);
            observe_object(obj, Hallucination());
        } else if (!already_exists) {
            obj = mksobj(RUNESWORD, false, false);
            obj = oname(obj, artiname(ART_STORMBRINGER),
                        ONAME_GIFT | ONAME_KNOW_ARTI);
            obj.spe = 1;
            await at_your_feet(An(swordbuf));
            await dropy(obj);
            u.ugifts++;
            livelog_printf(LL_DIVINEGIFT | LL_ARTIFACT,
                           `was bestowed with ${artiname(ART_STORMBRINGER)}`);
        }
        /* acquire Stormbringer's skill regardless of weapon or gift */
        unrestrict_weapon_skill(P_BROAD_SWORD);
        if (is_art(obj, ART_STORMBRINGER))
            discover_artifact(ART_STORMBRINGER);
        break;
    }
    default:
        obj = null; /* lint */
        break;
    }

    /* enhance weapon regardless of alignment or artifact status */
    if (ok_wep(obj)) {
        bless(obj);
        obj.oeroded = obj.oeroded2 = 0;
        obj.oerodeproof = 1;
        obj.bknown = obj.rknown = 1; /* ok to skip set_bknown() */
        if (obj.spe < 1)
            obj.spe = 1;
        /* acquire skill in this weapon */
        unrestrict_weapon_skill(weapon_type(obj));
    } else if (class_gift === STRANGE_OBJECT) {
        /* opportunity knocked, but there was nobody home... */
        await You_feel("unworthy.");
    }
    /* update_inventory(): perm_invent isn't ported */

    /* lastly, confer an extra skill slot/credit beyond the
       up-to-29 you can get from gaining experience levels */
    await add_weapon_skill(1);
    return;
}

// C ref: pray.c give_spell()
async function give_spell() {
    const u = game.u;
    let otmp;
    let spe_let;
    let spe_knowledge, trycnt = u.ulevel + 1;

    /* not yet known spells and forgotten spells are given preference over
       usable ones; also, try to grant spell that hero could gain skill in
       (even though being restricted doesn't prevent learning and casting) */
    otmp = mkobj(SPBOOK_no_NOVEL, true);
    while (--trycnt > 0) {
        if (otmp.otyp !== SPE_BLANK_PAPER) {
            if (known_spell(otmp.otyp) <= spe_Unknown
                && !P_RESTRICTED(spell_skilltype(otmp.otyp)))
                break; /* forgotten or not yet known */
        } else {
            /* blank paper is acceptable if not discovered yet or
               if hero has a magic marker to write something on it
               (doesn't matter if marker is out of charges); it will
               become discovered (below) without needing to be read */
            if (!objects[SPE_BLANK_PAPER].oc_name_known
                || carrying(MAGIC_MARKER))
                break;
        }
        otmp.otyp = rnd_class(game.bases[SPBOOK_CLASS], SPE_BLANK_PAPER);
    }
    /*
     * 25% chance of learning the spell directly instead of
     * receiving the book for it, unless it's already well known.
     * The chance is not influenced by whether hero is illiterate.
     */
    if (otmp.otyp !== SPE_BLANK_PAPER && !rn2(4)
        && (spe_knowledge = known_spell(otmp.otyp)) !== spe_Fresh) {
        /* force_learn_spell() should only return '\0' if the book
           is blank paper or the spell is known and has retention
           of spe_Fresh, so no 'else' case is needed here */
        if ((spe_let = force_learn_spell(otmp.otyp)) !== '\0') {
            /* for spellbook class, OBJ_NAME() yields the name of
               the spell rather than "spellbook of <spell-name>" */
            const spe_name = OBJ_NAME(objects[otmp.otyp]);

            if (spe_knowledge === spe_Unknown) /* prior to learning */
                /* appending "spell 'a'" seems slightly silly but
                   is similar to "added to your repertoire, as 'a'"
                   and without any spellbook on hand a novice player
                   might not recognize that 'spe_name' is a spell */
                await pline(`Divine knowledge of ${spe_name} fills your mind!  Spell '${spe_let}'.`);
            else
                await Your(`knowledge of spell '${spe_let}' - ${spe_name} is ${
                    (spe_knowledge === spe_Forgotten) ? "restored" : "refreshed"}.`);
        }
        obfree(otmp, null); /* discard the book */
    } else {
        observe_object(otmp, Hallucination());
        /* don't set bknown */
        /* discovering blank paper will make it less likely to
           be given again; small chance to arbitrarily discover
           some other book type without having to read it first */
        if (otmp.otyp === SPE_BLANK_PAPER || !rn2(100))
            makeknown(otmp.otyp);
        bless(otmp);
        await at_your_feet(upstart(ansimpleoname(otmp)));
        place_object(otmp, u.ux, u.uy);
        newsym(u.ux, u.uy);
    }
    return;
}

// C ref: pray.c pleased()
async function pleased(g_align) {
    const u = game.u;
    /* don't use p_trouble, worst trouble may get fixed while praying */
    let trouble = in_trouble(); /* what's your worst difficulty? */
    let pat_on_head = 0;

    await You_feel(`that ${align_gname(g_align)} is ${
        (u.ualign.record >= DEVOUT)
            ? Hallucination() ? "pleased as punch" : "well-pleased"
            : (u.ualign.record >= STRIDENT)
                ? Hallucination() ? "ticklish" : "pleased"
                : Hallucination() ? "full" : "satisfied"}.`); /* You_feel() */

    /* not your deity */
    if (on_altar() && game.p_aligntyp !== u.ualign.type) {
        adjalign(-1);
        return;
    } else if (u.ualign.record < 2 && trouble <= 0)
        adjalign(1);

    if (!trouble && u.ualign.record >= DEVOUT) {
        /* if hero was in trouble, but got better, no special favor */
        if (game.p_trouble === 0)
            pat_on_head = 1;
    } else {
        let action;
        let tryct = 0;
        const prayer_luck = Math.max(Luck(), -1); /* => (prayer_luck + 2 > 0) */
        action = rn1(prayer_luck + (on_altar() ? 3 + (on_shrine() ? 1 : 0) : 2), 1);
        if (!on_altar())
            action = Math.min(action, 3);
        if (u.ualign.record < STRIDENT)
            action = (u.ualign.record > 0 || !rnl(2)) ? 1 : 0;

        switch (Math.min(action, 5)) {
        case 5:
            pat_on_head = 1;
            /*FALLTHRU*/
        case 4:
            do
                await fix_worst_trouble(trouble);
            while ((trouble = in_trouble()) !== 0);
            break;

        case 3:
            /* up to 10 troubles */
            await fix_worst_trouble(trouble);
            /*FALLTHRU*/
        case 2:
            /* up to 9 troubles */
            while ((trouble = in_trouble()) > 0 && (++tryct < 10))
                await fix_worst_trouble(trouble);
            break;

        case 1:
            if (trouble > 0)
                await fix_worst_trouble(trouble);
            break;
        case 0:
            break; /* your god blows you off, too bad */
        }
    }

    /* note: can't get pat_on_head unless all troubles have just been
       fixed or there were no troubles to begin with; hallucination
       won't be in effect so special handling for it is superfluous */
    if (pat_on_head)
        switch (rn2((Luck() + 6) >> 1)) {
        case 0:
            break;
        case 1: {
            const uwep = game.uwep;
            if (uwep && (welded(uwep) || uwep.oclass === WEAPON_CLASS
                         || is_weptool(uwep))) {
                let repair_buf = "";

                if (uwep.oeroded || uwep.oeroded2)
                    repair_buf = ` and ${otense(uwep, "are")} now as good as new`;

                if (uwep.cursed) {
                    if (!Blind()) {
                        await pline(`${Yobjnam2(uwep, "softly glow")} ${
                            hcolor(NH_AMBER)}${repair_buf}.`);
                        game.iflags.last_msg = PLNMSG_OBJ_GLOWS;
                    } else
                        await You_feel(`the power of ${u_gname()} over ${yname(uwep)}.`);
                    uncurse(uwep);
                    uwep.bknown = 1; /* ok to bypass set_bknown() */
                    repair_buf = "";
                } else if (!uwep.blessed) {
                    if (!Blind()) {
                        await pline(`${Yobjnam2(uwep, "softly glow")} with ${
                            an(hcolor(NH_LIGHT_BLUE))} aura${repair_buf}.`);
                        game.iflags.last_msg = PLNMSG_OBJ_GLOWS;
                    } else
                        await You_feel(`the blessing of ${u_gname()} over ${yname(uwep)}.`);
                    bless(uwep);
                    uwep.bknown = 1; /* ok to bypass set_bknown() */
                    repair_buf = "";
                }

                /* fix any rust/burn/rot damage, but don't protect
                   against future damage */
                if (uwep.oeroded || uwep.oeroded2) {
                    uwep.oeroded = uwep.oeroded2 = 0;
                    /* only give this message if we didn't just bless
                       or uncurse (which has already given a message) */
                    if (repair_buf)
                        await pline(`${Yobjnam2(uwep, Blind() ? "feel" : "look")} as good as new!`);
                }
                /* update_inventory(): perm_invent isn't ported */
            }
            break;
        }
        case 3:
            /* takes 2 hints to get the music to enter the stronghold;
               skip if you've solved it via mastermind or destroyed the
               drawbridge (both set uopened_dbridge) or if you've already
               travelled past the Valley of the Dead (gehennom_entered) */
            if (!u.uevent.uopened_dbridge && !u.uevent.gehennom_entered) {
                if ((u.uevent.uheard_tune || 0) < 1) {
                    await godvoice(g_align, null);
                    /* SetVoice((struct monst *) 0, 0, 80, voice_deity) */
                    await verbalize(`Hark, ${is_human(game.youmonst.data)
                                                ? "mortal" : "creature"}!`);
                    /* SetVoice((struct monst *) 0, 0, 80, voice_deity) */
                    await verbalize(
                       "To enter the castle, thou must play the right tune!");
                    u.uevent.uheard_tune = (u.uevent.uheard_tune || 0) + 1;
                    break;
                } else if (u.uevent.uheard_tune < 2) {
                    /* Soundeffect(se_divine_music, 50) */
                    await You_hear("a divine music...");
                    await pline(`It sounds like:  "${game.tune}".`);
                    u.uevent.uheard_tune++;
                    record_achievement(ACH_TUNE);
                    break;
                }
            }
            /*FALLTHRU*/
        case 2:
            if (!Blind())
                await You(`are surrounded by ${an(hcolor(NH_GOLDEN))} glow.`);
            /* if any levels have been lost (and not yet regained),
               treat this effect like blessed full healing */
            if (u.ulevel < u.ulevelmax) {
                u.ulevelmax -= 1; /* see potion.c */
                await pluslvl(false);
            } else {
                u.uhpmax += 5;
                if (u.uhpmax > (u.uhppeak || 0))
                    u.uhppeak = u.uhpmax;
                if (Upolyd())
                    u.mhmax += 5;
            }
            u.uhp = u.uhpmax;
            if (Upolyd())
                u.mh = u.mhmax;
            if (ABASE(A_STR) < AMAX(A_STR)) {
                u.acurr.a[A_STR] = u.amax.a[A_STR]; /* ABASE(A_STR) = AMAX(A_STR) */
                game.disp_botl = true; /* before potential message */
                await encumber_msg();
            }
            if (u.uhunger < 900)
                await init_uhunger();
            /* luck couldn't have been negative at start of prayer because
               the prayer would have failed, but might have been decremented
               due to a timed event (delayed death of peaceful monster hit
               by hero-created stinking cloud) during the praying interval */
            if (u.uluck < 0)
                u.uluck = 0;
            /* superfluous; if hero was blinded we'd be handling trouble
               rather than issuing a pat-on-head */
            u.ucreamed = 0;
            await make_blinded(0, true);
            game.disp_botl = true;
            break;
        case 4: {
            let otmp, nextobj;
            let any = 0;

            if (Blind())
                await You_feel(`the power of ${u_gname()}.`);
            else
                await You(`are surrounded by ${an(hcolor(NH_LIGHT_BLUE))} aura.`);
            for (otmp = game.invent; otmp; otmp = nextobj) {
                nextobj = otmp.nobj;
                if (otmp.cursed
                    && (otmp !== game.uarmh /* [see worst_cursed_item()] */
                        || game.uarmh.otyp !== HELM_OF_OPPOSITE_ALIGNMENT)) {
                    if (!Blind()) {
                        await pline(`${Yobjnam2(otmp, "softly glow")} ${hcolor(NH_AMBER)}.`);
                        game.iflags.last_msg = PLNMSG_OBJ_GLOWS;
                        otmp.bknown = 1; /* ok to bypass set_bknown() */
                        ++any;
                    }
                    uncurse(otmp);
                }
            }
            /* if (any) update_inventory(): perm_invent isn't ported */
            break;
        }
        case 5: {
            const msg = (s) => `"and thus I grant thee the gift of ${s}!"`;

            await godvoice(u.ualign.type,
                           "Thou hast pleased me with thy progress,");
            if (!(uprop(TELEPAT).intrinsic & INTRINSIC)) {
                uprop(TELEPAT).intrinsic |= FROMOUTSIDE;
                await pline(msg("Telepathy"));
                if (Blind())
                    see_monsters();
            } else if (!(uprop(FAST).intrinsic & INTRINSIC)) {
                uprop(FAST).intrinsic |= FROMOUTSIDE;
                await pline(msg("Speed"));
            } else if (!(uprop(STEALTH).intrinsic & INTRINSIC)) {
                uprop(STEALTH).intrinsic |= FROMOUTSIDE;
                await pline(msg("Stealth"));
            } else {
                if (!(uprop(PROTECTION).intrinsic & INTRINSIC)) {
                    uprop(PROTECTION).intrinsic |= FROMOUTSIDE;
                    if (!u.ublessed)
                        u.ublessed = rn1(3, 2);
                } else
                    u.ublessed++;
                await pline(msg("my protection"));
            }
            /* SetVoice((struct monst *) 0, 0, 80, voice_deity) */
            await verbalize("Use it wisely in my name!");
            break;
        }
        case 7:
        case 8:
            if (u.ualign.record >= PIOUS && !u.uevent.uhand_of_elbereth) {
                await gcrownu();
                break;
            }
            /*FALLTHRU*/
        case 6:
            await give_spell();
            break;
        default:
            console.error("impossible: Confused deity!");
            break;
        }

    u.ublesscnt = rnz(350);
    let kick_on_butt = u.uevent.udemigod ? 1 : 0;
    if (u.uevent.uhand_of_elbereth)
        kick_on_butt++;
    if (kick_on_butt)
        u.ublesscnt += kick_on_butt * rnz(1000);

    /* Avoid games that go into infinite loops of copy-pasted commands
       with no human interaction; this is a DoS vector against the
       computer running NetHack.  Once the turn counter is over 100000,
       every additional 100 turns increases the prayer timeout by 1,
       thus eventually hunger prayers will fail and some other source
       of nutrition will be required.  The increase gets throttled if
       it ever reaches 32K so that configurations using 16-bit ints are
       still viable. */
    if (game.moves > 100000) {
        let incr = Math.trunc((game.moves - 100000) / 100);
        const largest_ublesscnt_incr = LARGEST_INT - u.ublesscnt;

        if (incr > largest_ublesscnt_incr)
            incr = largest_ublesscnt_incr;
        u.ublesscnt += incr;
    }
}

// C ref: pray.c water_prayer()
/* either blesses or curses water on the altar,
 * returns true if it found any water here.
 */
async function water_prayer(bless_water) {
    const u = game.u;
    let changed = 0;
    let other = false;
    const bc_known = !(Blind() || Hallucination());

    /* svl.level.objects[u.ux][u.uy] via ->nexthere */
    for (const otmp of game.level.objects || []) {
        if (otmp.where !== 'OBJ_FLOOR' || otmp.ox !== u.ux || otmp.oy !== u.uy)
            continue;
        /* turn water into (un)holy water */
        if (otmp.otyp === POT_WATER
            && (bless_water ? !otmp.blessed : !otmp.cursed)) {
            otmp.blessed = bless_water ? 1 : 0;
            otmp.cursed = !bless_water ? 1 : 0;
            otmp.bknown = bc_known ? 1 : 0; /* ok to bypass set_bknown() */
            changed += otmp.quan;
        } else if (otmp.oclass === POTION_CLASS)
            other = true;
    }
    if (!Blind() && changed) {
        await pline(`${((other && changed > 1) ? "Some of the"
                                                : (other ? "One of the" : "The"))
                    } potion${((other || changed > 1) ? "s" : "")} on the altar glow${
                    (changed > 1 ? "" : "s")} ${
                    (bless_water ? hcolor(NH_LIGHT_BLUE) : hcolor(NH_BLACK))} for a moment.`);
    }
    return changed > 0;
}

// C ref: pray.c can_pray()
export async function can_pray(praying) /* false means no messages should be given */ {
    const g = game;
    const u = g.u;
    let alignment;

    g.p_aligntyp = on_altar() ? a_align(u.ux, u.uy) : u.ualign.type;
    g.p_trouble = in_trouble();

    if (is_demon(g.youmonst.data) /* ok if chaotic or none (Moloch) */
        && (g.p_aligntyp === A_LAWFUL || g.p_aligntyp !== A_NEUTRAL)) {
        if (praying)
            await pline(`The very idea of praying to a ${
                g.p_aligntyp ? "lawful" : "neutral"} god is repugnant to you.`); /* pline_The() */
        return false;
    }

    if (praying)
        await pline(`You begin praying to ${align_gname(g.p_aligntyp)}.`); /* You() */

    if (u.ualign.type && u.ualign.type === -g.p_aligntyp)
        alignment = -u.ualign.record; /* Opposite alignment altar */
    else if (u.ualign.type !== g.p_aligntyp)
        alignment = Math.trunc(u.ualign.record / 2); /* Different alignment altar */
    else
        alignment = u.ualign.record;

    if (g.p_aligntyp === A_NONE) /* praying to Moloch */
        g.p_type = -2;
    else if ((g.p_trouble > 0) ? (u.ublesscnt > 200)   /* big trouble */
             : (g.p_trouble < 0) ? (u.ublesscnt > 100) /* minor difficulty */
               : (u.ublesscnt > 0))                    /* not in trouble */
        g.p_type = 0;                     /* too soon... */
    else if (Luck() < 0 || u.ugangr || alignment < 0)
        g.p_type = 1; /* too naughty... */
    else /* alignment >= 0 */ {
        if (on_altar() && u.ualign.type !== g.p_aligntyp)
            g.p_type = 2;
        else
            g.p_type = 3;
    }

    if (is_undead(g.youmonst.data) && !Inhell()
        && (g.p_aligntyp === A_LAWFUL
            || (g.p_aligntyp === A_NEUTRAL && !rn2(10))))
        g.p_type = -1;

    return !praying ? (g.p_type === 3 && !Inhell()) : true;
}

// C ref: pray.c pray_revive()
async function pray_revive() {
    const u = game.u;
    let otmp = null;

    /* svl.level.objects[u.ux][u.uy] via ->nexthere */
    for (const o of game.level.objects || [])
        if (o.where === 'OBJ_FLOOR' && o.ox === u.ux && o.oy === u.uy
            && (o.otyp === CORPSE || o.otyp === STATUE)
            && OMONST(o) /* has_omonst() */
            && OMONST(o).mtame && !OMONST(o).isminion) {
            otmp = o;
            break;
        }

    if (!otmp)
        return false;

    if (otmp.otyp === CORPSE)
        return ((await revive(otmp, true)) !== null);
    else {
        return ((await animate_statue(otmp, u.ux, u.uy, ANIMATE_SPELL, null)) !== null);
    }
}

// C ref: pray.c dopray() -- the #pray command
export async function dopray() {
    const g = game;
    const u = g.u;
    let ok;

    /*
     * If ParanoidPray is set, confirm prayer to avoid accidental slips
     * of Alt+p.  If ParanoidConfirm is also set, require "yes" rather
     * than just "y" (will also require "no" to decline).
     */
    if (ParanoidPray()) {
        ok = (await paranoid_query(ParanoidConfirm(),
                                   "Are you sure you want to pray?"));
        if (!ok) /* declined the "are you sure?" confirmation */
            return ECMD_OK;
    }

    if (!u.uconduct.gnostic++)
        livelog_printf(LL_CONDUCT, "rejected atheism with a prayer");

    /* set up p_type and p_alignment */
    if (!(await can_pray(true)))
        return ECMD_OK;

    if (g.flags.debug && g.p_type >= 0) {
        const forcesuccess = "Force the gods to be pleased?";

        /* if we asked "are you sure?" above we suppressed the response
           from the do-again buffer, so need to suppress this response too;
           otherwise subsequent ^A would use this answer for "are you sure?"
           and bypass confirmation (gi.in_doagain: ^A isn't ported) */
        if (ParanoidPray()) {
            ok = (await tty_yn_function(forcesuccess, "yn", 'n') === 'y'); /* YN() */
        } else {
            ok = (await tty_yn_function(forcesuccess, "yn", 'n') === 'y'); /* y_n() */
        }
        if (ok) {
            u.ublesscnt = 0;
            if (u.uluck < 0)
                u.uluck = 0;
            if (u.ualign.record <= 0)
                u.ualign.record = 1;
            u.ugangr = 0;
            if (g.p_type < 2)
                g.p_type = 3;
        }
    }
    nomul(-3);
    g.multi_reason = "praying";
    g.nomovemsg = "You finish your prayer.";
    g.afternmv = prayer_done;

    if (g.p_type === 3 && !Inhell()) {
        /* if you've been true to your god you can't die while you pray */
        if (!Blind())
            await pline("You are surrounded by a shimmering light."); /* You() */
        u.uinvulnerable = 1;
    }

    return ECMD_TIME;
}

// C ref: pray.c prayer_done() -- M. Stephenson (1.0.3b)
async function prayer_done() {
    const g = game;
    const u = g.u;
    const alignment = g.p_aligntyp;

    u.uinvulnerable = 0;
    if (g.p_type === -2) {
        /* praying at an unaligned altar, not necessarily in Gehennom */
        await You(`${!Deaf() ? "hear" : "intuit"} diabolical laughter all around you...`);
        await wake_nearby(false);
        adjalign(-2);
        await exercise(A_WIS, false);
        if (!Inhell()) {
            /* hero's god[dess] seems to be keeping his/her head down */
            await pline("Nothing else happens."); /* not actually true... */
            return 1;
        } /* else use regular Inhell result below */
    } else if (g.p_type === -1) {
        /* praying while poly'd into an undead creature while non-chaotic */
        await godvoice(alignment,
                       (alignment === A_LAWFUL)
                          ? "Vile creature, thou durst call upon me?"
                          : "Walk no more, perversion of nature!");
        await You_feel("like you are falling apart.");
        /* KMH -- Gods have mastery over unchanging */
        await rehumanize();
        /* no Half_physical_damage adjustment here */
        await losehp(rnd(20), "residual undead turning effect", KILLED_BY_AN);
        await exercise(A_CON, false);
        return 1;
    }
    if (Inhell()) {
        await pline(`Since you are in Gehennom, ${align_gname(alignment)} can't help you.`);
        /* haltingly aligned is least likely to anger */
        if (u.ualign.record <= 0 || rnl(u.ualign.record))
            await angrygods(u.ualign.type);
        return 0;
    }

    if (g.p_type === 0) {
        if (on_altar() && u.ualign.type !== alignment)
            await water_prayer(false);
        u.ublesscnt += rnz(250);
        change_luck(-3);
        await gods_upset(u.ualign.type);
    } else if (g.p_type === 1) {
        if (on_altar() && u.ualign.type !== alignment)
            await water_prayer(false);
        await angrygods(u.ualign.type); /* naughty */
    } else if (g.p_type === 2) {
        if (await water_prayer(false)) {
            /* attempted water prayer on a non-coaligned altar */
            u.ublesscnt += rnz(250);
            change_luck(-3);
            await gods_upset(u.ualign.type);
        } else
            await pleased(alignment);
    } else {
        /* coaligned */
        if (on_altar()) {
            await pray_revive();
            await water_prayer(true);
        }
        await pleased(alignment); /* nice */
    }
    return 1;
}



/* C ref: pray.c static int turn_undead_range, turn_undead_msg_cnt */
let turn_undead_range = 0;
let turn_undead_msg_cnt = 0;

// C ref: pray.c maybe_turn_mon_iter()
/* iterable for undead turning by priest/knight */
async function maybe_turn_mon_iter(mtmp) {
    const u = game.u;
    /* 3.6.3: used to use cansee() here but the purpose is to prevent
       #turn operating through walls, not to require that the hero be
       able to see the target location */
    if (!couldsee(mtmp.mx, mtmp.my)
        || mdistu(mtmp) > turn_undead_range)
        return;

    if (!mtmp.mpeaceful
        && (is_undead(mtmp.data) || is_vampshifter(mtmp)
            || (is_demon(mtmp.data) && (u.ulevel > (MAXULEV / 2))))) {
        mtmp.msleeping = 0;
        if (Confusion()) {
            if (!turn_undead_msg_cnt++)
                await pline("Unfortunately, your voice falters.");
            mtmp.mflee = 0;
            mtmp.mfrozen = 0;
            mtmp.mcanmove = 1;
        } else if (!(await resist_async(mtmp, 0, 0, TELL))) {
            let xlev = 6;
            let flee = true;

            /* this is intentional, lichs are tougher than zombies;
               each case adds 2 and falls through to the next */
            switch (mtmp.data.mlet) {
            case S_LICH:
                xlev += 2;
                /* FALLTHRU */
            // eslint-disable-next-line no-fallthrough
            case S_GHOST:
                xlev += 2;
                /* FALLTHRU */
            // eslint-disable-next-line no-fallthrough
            case S_VAMPIRE:
                xlev += 2;
                /* FALLTHRU */
            // eslint-disable-next-line no-fallthrough
            case S_WRAITH:
                xlev += 2;
                /* FALLTHRU */
            // eslint-disable-next-line no-fallthrough
            case S_MUMMY:
                xlev += 2;
                /* FALLTHRU */
            // eslint-disable-next-line no-fallthrough
            case S_ZOMBIE:
                if (u.ulevel >= xlev && !resist(mtmp, 0, 0, NOTELL)) {
                    if (u.ualign.type === A_CHAOTIC) {
                        mtmp.mpeaceful = 1;
                        set_malign(mtmp);
                    } else { /* damn them */
                        await killed(mtmp);
                    }
                    flee = false;
                } /* else flee */
                break;
            default:
                break;
            }
            if (flee)
                await monflee(mtmp, 0, false, true);
        }
    }
}

// C ref: pray.c doturn() -- #turn command (M-t)
export async function doturn() {
    const g = game;
    const u = g.u;
    /* Knights & Priest(esse)s only please */
    let Gname;

    if (g.urole.mnum !== PM_CLERIC && g.urole.mnum !== PM_KNIGHT) { /* Role_if() */
        /* Try to use the "turn undead" spell. */
        if (known_spell(SPE_TURN_UNDEAD))
            return await spelleffects(SPE_TURN_UNDEAD, false, false);
        await pline("You don't know how to turn undead!"); /* You() */
        return ECMD_OK;
    }
    if (!u.uconduct.gnostic++)
        livelog_printf(LL_CONDUCT, "rejected atheism by turning undead");

    Gname = halu_gname(u.ualign.type);

    /* [What about needing free hands (does #turn involve any gesturing)?] */
    if (!can_chant(g.youmonst)) {
        /* "evilness": "demons and undead" is too verbose and too precise */
        await pline(`You are ${Strangled() ? "not able to call"
                                                : "incapable of calling"} upon ${
                        Gname} to turn aside evilness.`); /* You() */
        /* violates agnosticism due to intent; conduct tracking is not
           supposed to affect play but we make an exception here:  use a
           move if this is the first time agnostic conduct has been broken */
        return (u.uconduct.gnostic === 1) ? ECMD_TIME : ECMD_OK;
    }
    if ((u.ualign.type !== A_CHAOTIC
         && (is_demon(g.youmonst.data)
             || is_undead(g.youmonst.data) || is_vampshifter(g.youmonst)))
        || u.ugangr > 6) { /* "Die, mortal!" */
        await pline(`For some reason, ${Gname} seems to ignore you.`);
        aggravate();
        await exercise(A_WIS, false);
        return ECMD_TIME;
    }
    if (Inhell()) {
        /* not actually calling upon Moloch but use alternate
           phrasing anyway if hallucinatory feedback says it's him */
        await pline(`Since you are in Gehennom, ${Gname} ${
                        (Gname === Moloch) ? "won't" : "can't"} help you.`);
        aggravate();
        return ECMD_TIME;
    }
    await pline(`Calling upon ${Gname}, you chant an arcane formula.`);
    await exercise(A_WIS, true);

    /* note: does not perform unturn_dead() on victims' inventories */
    turn_undead_range = BOLT_LIM + Math.trunc(u.ulevel / 5); /* 8 to 14 */
    turn_undead_range *= turn_undead_range;
    turn_undead_msg_cnt = 0;

    /* iter_mons(maybe_turn_mon_iter) */
    for (let mtmp = g.fmon; mtmp; mtmp = mtmp.nmon) {
        if (mtmp.mhp < 1) /* DEADMONSTER(mtmp) */
            continue;
        await maybe_turn_mon_iter(mtmp);
    }

    /*
     *  There is no detrimental effect on self for successful #turn
     *  while in demon or undead form.  That can only be done while
     *  chaotic oneself (see "For some reason" above) and chaotic
     *  turning only makes targets peaceful.
     */
    nomul(-(5 - Math.trunc((u.ulevel - 1) / 6))); /* -5 .. -1 */
    g.multi_reason = "trying to turn the monsters";
    g.nomovemsg = "You can move again."; /* You_can_move_again */
    return ECMD_TIME;
}

// C ref: pray.c altar_wrath()
export async function altar_wrath(x, y) {
    const u = game.u;
    const altaralign = a_align(x, y);

    if (u.ualign.type === altaralign && u.ualign.record > -rn2(4)) {
        await godvoice(altaralign, "How darest thou desecrate my altar!");
        /* (void) */ await adjattrib(A_WIS, -1, 0 /* FALSE */);
        u.ualign.record--;
    } else {
        await pline(`${!Deaf() ? "A voice (could it be"
                               : "Despite your deafness, you seem to hear"} ${
            align_gname(altaralign)}${!Deaf() ? "?) whispers" : " say"}:`);
        /* SetVoice((struct monst *) 0, 0, 80, voice_deity) */
        await verbalize("Thou shalt pay, infidel!");
        /* higher luck is more likely to be reduced; as it approaches -5
           the chance to lose another point drops down, eventually to 0 */
        if (Luck() > -5 && rn2(Luck() + 6))
            change_luck(rn2(20) ? -1 : -2);
    }
}

// C ref: pray.c dosacrifice()
export async function dosacrifice() {
    const u = game.u;

    let otmp;
    let highaltar;
    let altaralign = a_align(u.ux, u.uy);

    if (!on_altar() || u.uswallow) {
        await You(`are not ${(Levitation() || Flying()) ? "over" : "on"} an altar.`);
        return ECMD_OK;
    } else if (Confusion() || Stunned()) {
        await You("are too impaired to perform the rite.");
        return ECMD_OK;
    }
    highaltar = (game.level.at(u.ux, u.uy).altarmask & AM_SANCTUM);

    otmp = await floorfood("sacrifice", 1);
    if (!otmp)
        return ECMD_OK;

    if (otmp.otyp === AMULET_OF_YENDOR) {
        if (!highaltar) {
            await offer_too_soon(altaralign);
            return ECMD_TIME;
        } else {
            await offer_real_amulet(otmp, altaralign);
            /*NOTREACHED*/
        }
    } /* real Amulet */

    if (otmp.otyp === FAKE_AMULET_OF_YENDOR) {
        await offer_fake_amulet(otmp, highaltar, altaralign);
        return ECMD_TIME;
    } /* fake Amulet */

    if (otmp.otyp === CORPSE) {
        await offer_corpse(otmp, highaltar, altaralign);
        return ECMD_TIME;
    }

    await pline(nothing_happens);
    return ECMD_TIME;
}

// C ref: pray.c offer_real_amulet()
async function offer_real_amulet(otmp, altaralign) {
    const u = game.u;

    const cloud_of_smoke = (color) => `A cloud of ${hcolor(color)} smoke surrounds you...`;

    /* The final Test.  Did you win? */
    if (game.uamul === otmp)
        await Amulet_off();
    if (carried(otmp))
        useup(otmp); /* well, it's gone now */
    else
        await useupf(otmp, 1);

    await You(`offer the Amulet of Yendor to ${a_gname()}...`);

    if (altaralign === A_NONE) {
        /* Moloch's high altar at the bottom of Gehennom. */
        if (u.ualign.record > -99)
            u.ualign.record = -99;
        await pline("An invisible choir chants, and you are bathed in darkness...");
        /*[apparently shrug/snarl can be sensed without being seen]*/
        await pline(`${Moloch} shrugs and retains dominion over ${u_gname()},`);
        await pline("then mercilessly snuffs out your life.");
        killer().name = `${s_suffix(Moloch)} indifference`;
        killer().format = KILLED_BY;
        await done(DIED);
        /* life-saved (or declined to die in wizard/explore mode) */
        await pline(`${Moloch} snarls and tries again...`);
        await fry_by_god(A_NONE, true); /* wrath of Moloch */
        /* declined to die in wizard or explore mode */
        await pline(cloud_of_smoke(NH_BLACK));
        await done(ESCAPED);
        /*NOTREACHED*/
    } else if (u.ualign.type !== altaralign) {
        /* And the opposing team picks you up and carries you off
           on their shoulders. */
        adjalign(-99);
        await pline(`${a_gname()} accepts your gift, and gains dominion over ${u_gname()}...`);
        await pline(`${u_gname()} is enraged...`);
        await pline(`Fortunately, ${a_gname()} permits you to live...`);
        await pline(cloud_of_smoke("orange"));
        await done(ESCAPED);
        /*NOTREACHED*/
    } else {
        /* You've won the game!  Feedback-wise, it's a bit of a let down. */
        u.uevent.ascended = 1;
        adjalign(10);
        await pline("An invisible choir sings, and you are bathed in radiance...");
        await godvoice(altaralign, "Mortal, thou hast done well!");
        await tty_display_nhwindow(game.WIN_MESSAGE, false);
        
        await verbalize("In return for thy service, I grant thee the gift of Immortality!");
        await You(`ascend to the status of Demigod${game.flags.female ? "dess" : ""}...`);
        await done(ASCENDED);
        /*NOTREACHED*/
    }
    /*NOTREACHED*/
}

// C ref: pray.c offer_negative_valued()
async function offer_negative_valued(highaltar, altaralign) {
    const u = game.u;

    if (altaralign !== u.ualign.type && highaltar) {
        await desecrate_altar(highaltar, altaralign);
    } else {
        await gods_upset(altaralign);
    }
}

// C ref: pray.c offer_fake_amulet()
async function offer_fake_amulet(otmp, highaltar, altaralign) {
    const u = game.u;

    if (!highaltar && !otmp.known) {
        await offer_too_soon(altaralign);
        return;
    }
    
    await You_hear("a nearby thunderclap.");
    if (!otmp.known) {
        await You(`realize you have made a ${Hallucination() ? "boo-boo" : "mistake"}.`);
        otmp.known = true;
        change_luck(-1);
    } else {
        /* don't you dare try to fool the gods */
        if (Deaf())
            await pline("Oh, no."); /* didn't hear thunderclap */
        change_luck(-3);
        adjalign(-1);
        u.ugangr += 3;
        await offer_negative_valued(highaltar, altaralign);
    }
}

// C ref: pray.c offer_different_alignment_altar()
async function offer_different_alignment_altar(otmp, altaralign) {
    const u = game.u;

    /* Is this a conversion ? */
    /* An unaligned altar in Gehennom will always elicit rejection. */
    if (ugod_is_angry() || (altaralign === A_NONE && Inhell())) {
        if (u.ualignbase[A_CURRENT] === u.ualignbase[A_ORIGINAL]
            && altaralign !== A_NONE) {
            await You(`have a strong feeling that ${u_gname()} is angry...`);
            await consume_offering(otmp);
            await pline(`${a_gname()} accepts your allegiance.`);

            await uchangealign(altaralign, A_CG_CONVERT);
            /* Beware, Conversion is costly */
            change_luck(-3);
            u.ublesscnt += 300;
        } else {
            u.ugangr += 3;
            adjalign(-5);
            await pline(`${a_gname()} rejects your sacrifice!`);
            await godvoice(altaralign, "Suffer, infidel!");
            change_luck(-5);
            await adjattrib(A_WIS, -2, true);
            if (!Inhell())
                await angrygods(u.ualign.type);
        }
    } else {
        await consume_offering(otmp);
        await You(`sense a conflict between ${u_gname()} and ${a_gname()}.`);
        if (rn2(8 + u.ulevel) > 5) {
            let pri;
            let shrine;

            await You_feel(`the power of ${u_gname()} increase.`);
            exercise(A_WIS, true);
            change_luck(1);
            shrine = on_shrine();
            game.level.at(u.ux, u.uy).altarmask = Align2amask(u.ualign.type);
            if (shrine)
                game.level.at(u.ux, u.uy).altarmask |= AM_SHRINE;
            newsym(u.ux, u.uy); /* in case Invisible to self */
            if (!Blind())
                await pline_The(`altar glows ${hcolor((u.ualign.type === A_LAWFUL) ? "white" : u.ualign.type ? NH_BLACK : "gray")}.`);

            if (rnl(u.ulevel) > 6 && u.ualign.record > 0
                && rnd(u.ualign.record) > Math.trunc((3 * ALIGNLIM()) / 4))
                await summon_minion(altaralign, true);
            /* anger priest; test handles bones files */
            if ((pri = findpriest(temple_occupied(u.urooms)))
                && !p_coaligned(pri))
                await angry_priest();
        } else {
            await pline(`Unluckily, you feel the power of ${u_gname()} decrease.`);
            change_luck(-1);
            exercise(A_WIS, false);
            if (rnl(u.ulevel) > 6 && u.ualign.record > 0
                && rnd(u.ualign.record) > Math.trunc((7 * ALIGNLIM()) / 8))
                await summon_minion(altaralign, true);
        }
    }
}

// C ref: pray.c sacrifice_your_race()
async function sacrifice_your_race(otmp, highaltar, altaralign) {
    const u = game.u;

    let pm;

    if (is_demon(game.youmonst.data)) {
        await You("find the idea very satisfying.");
        exercise(A_WIS, true);
    } else if (u.ualign.type !== A_CHAOTIC) {
        await pline("You'll regret this infamous offense!");
        exercise(A_WIS, false);
    }

    if (highaltar
        && (altaralign !== A_CHAOTIC || u.ualign.type !== A_CHAOTIC)) {
        await desecrate_altar(highaltar, altaralign);
        return;
    } else if (altaralign !== A_CHAOTIC && altaralign !== A_NONE) {
        /* curse the lawful/neutral altar */
        await pline_The(`altar is stained with ${game.urace.adj} blood.`);
        game.level.at(u.ux, u.uy).altarmask = AM_CHAOTIC;
        newsym(u.ux, u.uy); /* in case Invisible to self */
        await angry_priest();
    } else {
        let dmon;
        let demonless_msg;

        /* Human sacrifice on a chaotic or unaligned altar */
        /* is equivalent to demon summoning */
        if (altaralign === A_CHAOTIC && u.ualign.type !== A_CHAOTIC) {
            await pline(`The blood floods the altar, which vanishes in ${an(hcolor(NH_BLACK))} cloud!`);
            game.level.at(u.ux, u.uy).typ = ROOM;
            game.level.at(u.ux, u.uy).altarmask = 0;
            newsym(u.ux, u.uy);
            await angry_priest();
            demonless_msg = "cloud dissipates";
        } else {
            /* either you're chaotic or altar is Moloch's or both */
            await pline_The("blood covers the altar!");
            change_luck(altaralign === A_NONE ? -2 : 2);
            demonless_msg = "blood coagulates";
        }
        if ((pm = dlord(altaralign)) !== NON_PM
            && (dmon = makemon(mons[pm], u.ux, u.uy, MM_NOMSG))) {
            let dbuf = '';

            dbuf = a_monnam(dmon);
            if (!strcmpi(dbuf, "it"))
                dbuf = "something dreadful";
            else
                dmon.mstrategy &= ~STRAT_APPEARMSG;
            await You(`have summoned ${dbuf}!`);
            if (sgn(u.ualign.type) === sgn(dmon.data.maligntyp))
                dmon.mpeaceful = true;
            await You("are terrified, and unable to move.");
            nomul(-3);
            game.multi_reason = "being terrified of a demon";
            game.nomovemsg = null;
        } else
            await pline_The(`${demonless_msg}.`);
    }

    if (u.ualign.type !== A_CHAOTIC) {
        adjalign(-5);
        u.ugangr += 3;
        await adjattrib(A_WIS, -1, true);
        if (!Inhell())
            await angrygods(u.ualign.type);
        change_luck(-5);
    } else
        adjalign(5);
    if (carried(otmp))
        useup(otmp);
    else
        await useupf(otmp, 1);
}

// C ref: pray.c bestow_artifact()
async function bestow_artifact(max_giftvalue) {
    const u = game.u;

    let nartifacts = nartifact_exist();
    let do_bestow = u.ulevel > 2 && u.uluck >= 0;
    if (do_bestow) {
        /* you were already in pretty good standing */
        /* The player can gain an artifact */
        /* The chance goes down as the number of artifacts goes up */
        if (game.flags.debug)
            do_bestow = await tty_yn_function("Gift an artifact?", "yn", 'n') === 'y';
        else
            do_bestow = !rn2(6 + (2 * u.ugifts * nartifacts));
    }

    if (do_bestow) {
        let otmp;
        /* mk_artifact() with NULL obj and a_align() arg can return NULL */
        otmp = mk_artifact(null, a_align(u.ux, u.uy),
                           max_giftvalue, true);
        if (otmp) {
            let buf = '';

            artifact_origin(otmp, ONAME_GIFT | ONAME_KNOW_ARTI);
            if (otmp.spe < 0)
                otmp.spe = 0;
            if (otmp.cursed)
                uncurse(otmp);
            otmp.oerodeproof = true;
            buf = (Hallucination() ? "a doodad"
                            : Blind() ? "an object"
                            : ansimpleoname(otmp));
            if (!Blind())
                buf += ` named ${bare_artifactname(otmp)}`;
            await at_your_feet(upstart(buf));
            await dropy(otmp);
            await godvoice(u.ualign.type, "Use my gift wisely!");
            u.ugifts++;
            u.ublesscnt = rnz(300 + (50 * nartifacts));
            exercise(A_WIS, true);
            livelog_printf(LL_DIVINEGIFT | LL_ARTIFACT, `was bestowed with ${artiname(otmp.oartifact)} by ${align_gname(u.ualign.type)}`);
            /* make sure we can use this weapon */
            unrestrict_weapon_skill(weapon_type(otmp));
            if (!Hallucination() && !Blind()) {
                observe_object(otmp);
                makeknown(otmp.otyp);
                discover_artifact(otmp.oartifact);
            }
            return true;
        }
    }
    return false;
}

// C ref: pray.c offer_corpse()
async function offer_corpse(otmp, highaltar, altaralign) {
    const u = game.u;

    let value;
    let ptr;
    let mtmp;

    /*
     * Was based on nutritional value and aging behavior (< 50 moves).
     * Sacrificing a food ration got you max luck instantly, making the
     * gods as easy to please as an angry dog!
     *
     * Now only accepts corpses, based on the game's evaluation of their
     * toughness.  Human and pet sacrifice, as well as sacrificing unicorns
     * of your alignment, is strongly discouraged.
     */
const MAXVALUE = 24; /* Highest corpse value (besides Wiz) */

    /* KMH, conduct */
    if (!u.uconduct.gnostic++)
        livelog_printf(LL_CONDUCT, `rejected atheism by offering ${corpse_xname(otmp, null, CXN_ARTICLE)} on an altar of ${a_gname()}`);

    /* you're handling this corpse, even if it was killed upon the altar
     */
    await feel_cockatrice(otmp, true);
    if (await rider_corpse_revival(otmp, false))
        return;

    ptr = mons[otmp.corpsenm];

    /* same race or former pet results apply even if the corpse is
       too old (value==0) */
    if (your_race(ptr)) {
        await sacrifice_your_race(otmp, highaltar, altaralign);
        return;
    }
    if (has_omonst(otmp)
               && (mtmp = get_mtraits(otmp, false))
               && mtmp.mtame) {
            /* mtmp is a temporary pointer to a tame monster's attributes,
             * not a real monster */
        await pline("So this is how you repay loyalty?");
        adjalign(-3);
        uprop(AGGRAVATE_MONSTER).intrinsic |= FROMOUTSIDE;
        await offer_negative_valued(highaltar, altaralign);
        return;
    }

    value = await eval_offering(otmp, altaralign);
    if (value === 0) {
        /* too old; don't give undead or unicorn bonus or penalty */
        await pline(nothing_happens);
        return;
    }
    if (value < 0) {
        await offer_negative_valued(highaltar, altaralign);
        return;
    }

    if (altaralign !== u.ualign.type && highaltar) {
        await desecrate_altar(highaltar, altaralign);
        return;
    }
    if (u.ualign.type !== altaralign) {
        /* Sacrificing at an altar of a different alignment */
        await offer_different_alignment_altar(otmp, altaralign);
        return;
    }
    await consume_offering(otmp);
    /* OK, you get brownie points. */
    if (u.ugangr) {
        let saved_anger = u.ugangr;
        u.ugangr -= Math.trunc((value * (u.ualign.type === A_CHAOTIC ? 2 : 3))
                     / MAXVALUE);
        if (u.ugangr < 0)
            u.ugangr = 0;
        if (u.ugangr !== saved_anger) {
            if (u.ugangr) {
                await pline(`${u_gname()} seems ${Hallucination() ? "groovy" : "slightly mollified"}.`);

                if (u.uluck < 0)
                    change_luck(1);
            } else {
                await pline(`${u_gname()} seems ${Hallucination() ? "cosmic (not a new fact)" : "mollified"}.`);

                if (u.uluck < 0)
                    u.uluck = 0;
            }
        } else { /* not satisfied yet */
            if (Hallucination())
                await pline_The("gods seem tall.");
            else
                await You("have a feeling of inadequacy.");
        }
    } else if (ugod_is_angry()) {
        if (value > MAXVALUE)
            value = MAXVALUE;
        if (value > -u.ualign.record)
            value = -u.ualign.record;
        adjalign(value);
        await You_feel("partially absolved.");
    } else if (u.ublesscnt > 0) {
        let saved_cnt = u.ublesscnt;
        u.ublesscnt -= Math.trunc((value * (u.ualign.type === A_CHAOTIC ? 500 : 300))
                        / MAXVALUE);
        if (u.ublesscnt < 0)
            u.ublesscnt = 0;
        if (u.ublesscnt !== saved_cnt) {
            if (u.ublesscnt) {
                if (Hallucination())
                    await You("realize that the gods are not like you and I.");
                else
                    await You("have a hopeful feeling.");
                if (u.uluck < 0)
                    change_luck(1);
            } else {
                if (Hallucination())
                    await pline("Overall, there is a smell of fried onions.");
                else
                    await You("have a feeling of reconciliation.");
                if (u.uluck < 0)
                    u.uluck = 0;
            }
        }
    } else {
        let orig_luck, luck_increase;

        if (await bestow_artifact(value))
            return;

        orig_luck = u.uluck;
        luck_increase = Math.trunc((value * LUCKMAX) / (MAXVALUE * 2));

        /* sacrificing can't increase non-bonus Luck to above the value of the
           sacrifice; this prevents players immediately maxing their Luck as
           soon as they find an altar and a few rations via sacrificing lots
           of low-valued corpses, which can unbalance the early game */
        if (orig_luck > value)
            luck_increase = 0;
        else if (orig_luck + luck_increase > value)
            luck_increase = value - orig_luck;

        change_luck(luck_increase);
        if (u.uluck < 0)
            u.uluck = 0;
        if (u.uluck !== orig_luck) {
            if (Blind())
                await You(`think ${something} brushed your ${body_part(FOOT)}.`);
            else
                await You((Hallucination()
                ? "see crabgrass at your %s.  A funny thing in a dungeon."
                : "glimpse a four-leaf clover at your %s."
                ).replace('%s', makeplural(body_part(FOOT))));
        }
    }
}

// C ref: pray.c sacrifice_value()
function sacrifice_value(otmp) {
    let value = 0;

    if (otmp.corpsenm === PM_ACID_BLOB
        || (game.moves <= peek_at_iced_corpse_age(otmp) + 50)) {
        value = mons[otmp.corpsenm].difficulty + 1;
        if (otmp.oeaten)
            value = eaten_stat(value, otmp);
    }
    return value;
}

// C ref: pray.c eval_offering()
async function eval_offering(otmp, altaralign) {
    const u = game.u;

    let ptr;
    let value;

    value = sacrifice_value(otmp);

    if (!value)
        return 0;

    ptr = mons[otmp.corpsenm];

    if (is_undead(ptr)) { /* Not demons--no demon corpses */
        /* most undead that leave a corpse yield 'human' (or other race)
           corpse so won't get here; the exception is wraith; give the
           bonus for wraith to chaotics too because they are sacrificing
           something valuable (unless hero refuses to eat such things) */
        if (u.ualign.type !== A_CHAOTIC
            /* reaching this side of the 'or' means hero is chaotic */
            || (ptr === mons[PM_WRAITH] && u.uconduct.unvegetarian))
            value += 1;
    } else if (is_unicorn(ptr)) {
        let unicalign = sgn(ptr.maligntyp);

        if (unicalign === altaralign) {
            /* When same as altar, always a very bad action.
             */
            await pline(`Such an action is an insult to ${(unicalign === A_CHAOTIC) ? "chaos" : unicalign ? "law" : "balance"}!`);
            await adjattrib(A_WIS, -1, true);
            return -1;
        } else if (u.ualign.type === altaralign) {
            /* When different from altar, and altar is same as yours,
             * it's a very good action.
             */
            if (u.ualign.record < ALIGNLIM)
                await You_feel(`appropriately ${align_str(u.ualign.type)}.`);
            else
                await You_feel("you are thoroughly on the right path.");
            adjalign(5);
            value += 3;
        } else if (unicalign === u.ualign.type) {
            /* When sacrificing unicorn of your alignment to altar not of
             * your alignment, your god gets angry and it's a conversion.
             */
            u.ualign.record = -1;
            value = 1;
        } else {
            /* Otherwise, unicorn's alignment is different from yours
             * and different from the altar's.  It's an ordinary (well,
             * with a bonus) sacrifice on a cross-aligned altar.
             */
            value += 3;
        }
    }
    return value;
}

// C ref: pray.c consume_offering()
async function consume_offering(otmp) {
    const u = game.u;

    if (Hallucination())
        switch (rn2(3)) {
        case 0:
            await Your("sacrifice sprouts wings and a propeller and roars away!");
            break;
        case 1:
            await Your("sacrifice puffs up, swelling bigger and bigger, and pops!");
            break;
        case 2:
            await Your("sacrifice collapses into a cloud of dancing particles and fades away!");
            break;
        }
    else if (Blind() && u.ualign.type === A_LAWFUL)
        await Your("sacrifice disappears!");
    else
        await Your(`sacrifice is consumed in a ${(u.ualign.type === A_LAWFUL) ? "flash of light" : (u.ualign.type === A_NEUTRAL) ? "plume of smoke" : "burst of flame"}!`);
    if (carried(otmp))
        useup(otmp);
    else
        await useupf(otmp, 1);
    exercise(A_WIS, true);
}

// C ref: pray.c offer_too_soon()
async function offer_too_soon(altaralign) {
    const u = game.u;

    if (altaralign === A_NONE && Inhell()) {
        /* offering on an unaligned altar in Gehennom;
           hero has left Moloch's Sanctum (caller handles that)
           so is in the process of getting away with the Amulet;
           for any unaligned altar outside of Gehennom, give the
           "you feel ashamed" feedback for wrong alignment below */
        await gods_upset(A_NONE); /* Moloch becomes angry */
        return;
    }
    await You_feel(`${Hallucination() ? "homesick" /* if on track, give a big hint */ : (altaralign === u.ualign.type) ? "an urge to return to the surface" /* else headed towards celestial disgrace */ : "ashamed"}.`);
}
