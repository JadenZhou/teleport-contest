// wizard.js — the Wizard of Yendor's tricks and the nasty monsters.
// C ref: wizard.c — nasties[], pick_nasty(), has_aggravatables(),
// clonewiz(), nasty(), the Wizard's AI, amulet(), resurrect() (a new Wizard
// only), intervene() and cuss(). aggravate() is in potion.js.

import { DEADMONSTER } from './mon.js';
import { helpless } from './monmove.js';
import { monsym, is_lminion } from './makemon.js';
import { game } from './gstate.js';
import { ROLL_FROM, rn2, rnd } from './rng.js';
import * as MM from './monsters.js';
import { mons, G_HELL, G_NOHELL } from './monsters.js';
import { NEUTRAL, G_GENOD, Is_rogue_level, STRAT_WAITFORU, MM_NOWAIT,
    Is_astralevel,
         MM_NOMSG, NO_MM_FLAGS, M_AP_MONSTER, PROT_FROM_SHAPE_CHANGERS,
         In_endgame } from './const.js';
import { In_hell, In_W_tower } from './dungeon.js';
import { makemon, set_malign, m_at } from './makemon.js';
import { enexto } from './teleport.js';
import { add_to_minv, mksobj } from './mkobj.js';
import { FAKE_AMULET_OF_YENDOR } from './objects.js';
import { newsym, verbalize } from './display.js';
import { monster_census, msummon } from './minion.js';
import { big_to_little, is_minion, is_covetous,
         attacktype } from './mondata.js';
import { def_monsyms } from './drawing.js';
import { pline } from './display.js';
import { Monnam } from './do_name.js';
import { com_pager } from './questpgr.js';
import { wake_nearto } from './mon.js';
import { STRAT_NONE, STRAT_HEAL, STRAT_GROUND, STRAT_MONSTR, STRAT_PLAYER,
         STRAT_WAITMASK, STRAT_APPEARMSG, STRAT_STRATMASK, STRAT_GOAL,
         RLOC_MSG, BOLT_LIM, u_at } from './const.js';
import { AMULET_OF_YENDOR, BELL_OF_OPENING, CANDELABRUM_OF_INVOCATION,
         SPE_BOOK_OF_THE_DEAD } from './objects.js';
import { ART_ORB_OF_DETECTION } from './artilist.js';
import { builds_up } from './dungeon.js';
import { rloc, rloc_to, mnexto, noteleport_level } from './teleport.js';
import { mnearto, healmon, monnear } from './mon.js';
import { expels } from './mhitu.js';
import { inhishop } from './shk.js';
import { inhistemple } from './priest.js';
import { mon_has_amulet } from './dog.js';
import { cansee } from './vision.js';
import { distant_name, doname } from './objnam.js';
import { obj_extract_self } from './mkobj.js';
import { mpickobj } from './steal.js';
import { dist2, isok, sgn, distu } from './hacklib.js';
import { Deaf } from './youprop.js';
import { MAGIC_PORTAL as MAGIC_PORTAL_WZ, STRAT_WAITMASK as STRAT_WAITMASK_WZ } from './const.js';
import { Tobjnam as Tobjnam_wz } from './objnam.js';
import { You as You_wz } from './display.js';
import { makemon_flush_msg as makemon_flush_msg_wz } from './makemon.js';
import { sting_done } from './artifact.js';
import { makemon_msg } from './makemon.js';
import { rn1 } from './rng.js';
import { You_feel } from './display.js';
import { Blind } from './youprop.js';
import { hcolor } from './do_name.js';
import { rndcurse } from './sit.js';
import { aggravate } from './potion.js';

// C ref: wizard.c nasties[]
const nasties = [
    /* neutral */
    MM.PM_COCKATRICE, MM.PM_ETTIN, MM.PM_STALKER, MM.PM_MINOTAUR,
    MM.PM_OWLBEAR, MM.PM_PURPLE_WORM, MM.PM_XAN, MM.PM_UMBER_HULK,
    MM.PM_XORN, MM.PM_ZRUTY, MM.PM_LEOCROTTA, MM.PM_BALUCHITHERIUM,
    MM.PM_CARNIVOROUS_APE, MM.PM_FIRE_ELEMENTAL, MM.PM_JABBERWOCK,
    MM.PM_IRON_GOLEM, MM.PM_OCHRE_JELLY, MM.PM_GREEN_SLIME,
    MM.PM_DISPLACER_BEAST, MM.PM_GENETIC_ENGINEER,
    /* chaotic */
    MM.PM_BLACK_DRAGON, MM.PM_RED_DRAGON, MM.PM_ARCH_LICH, MM.PM_VAMPIRE_LEADER,
    MM.PM_MASTER_MIND_FLAYER, MM.PM_DISENCHANTER, MM.PM_WINGED_GARGOYLE,
    MM.PM_STORM_GIANT, MM.PM_OLOG_HAI, MM.PM_ELF_NOBLE, MM.PM_ELVEN_MONARCH,
    MM.PM_OGRE_TYRANT, MM.PM_CAPTAIN, MM.PM_GREMLIN,
    /* lawful */
    MM.PM_SILVER_DRAGON, MM.PM_ORANGE_DRAGON, MM.PM_GREEN_DRAGON,
    MM.PM_YELLOW_DRAGON, MM.PM_GUARDIAN_NAGA, MM.PM_FIRE_GIANT,
    MM.PM_ALEAX, MM.PM_COUATL, MM.PM_HORNED_DEVIL, MM.PM_BARBED_DEVIL,
    /* (Archons, titans, ki-rin, and golden nagas are suitably nasty, but
       they're summoners so would aggravate excessive summoning) */
];

// C ref: wizard.c pick_nasty()
/* also used by newcham() */
export function pick_nasty(
    difcap) /* if non-zero, try to make difficulty be lower than this */
{
    let alt, res = ROLL_FROM(nasties);

    /* To do?  Possibly should filter for appropriate forms when
     * in the elemental planes or surrounded by water or lava.
     *
     * We want monsters represented by uppercase on rogue level,
     * but we don't try very hard.
     */
    if (Is_rogue_level(game.u.uz)
        && !('A' <= monsym(mons[res]) && monsym(mons[res]) <= 'Z'))
        res = ROLL_FROM(nasties);

    /* if genocided or too difficult or out of place, try a substitute
       when a suitable one exists
           arch-lich -> master lich,
           master mind flayer -> mind flayer,
       but the substitutes are likely to be genocided too */
    alt = res;
    if ((game.mvitals[res].mvflags & G_GENOD) !== 0
        || (difcap > 0 && mons[res].difficulty >= difcap)
         /* note: nasty() -> makemon() ignores G_HELL|G_NOHELL;
            arch-lich and master lich are both flagged as hell-only;
            this filtering demotes arch-lich to master lich when
            outside of Gehennom (unless the latter has been genocided) */
        || (mons[res].geno & (In_hell(game.u.uz) ? G_NOHELL : G_HELL)) !== 0)
        alt = big_to_little(res);
    if (alt !== res && (game.mvitals[alt].mvflags & G_GENOD) === 0) {
        const mnam = mons[alt].pmnames[NEUTRAL],
            sp = mnam.lastIndexOf(' '),
            lastspace = sp >= 0 ? mnam.slice(sp) : null;

        /* only non-juveniles can become alternate choice */
        if (mnam.slice(0, 5) !== 'baby '
            && (!lastspace
                || (lastspace !== ' hatchling'
                    && lastspace !== ' pup'
                    && lastspace !== ' cub')))
            res = alt;
    }

    return res;
}

/* C ref: monst.h DEADMONSTER(), helpless(); mondata.c attacktype() */

// C ref: wizard.c wizapp[]
const wizapp = [
    MM.PM_HUMAN, MM.PM_WATER_DEMON, MM.PM_VAMPIRE, MM.PM_RED_DRAGON,
    MM.PM_TROLL, MM.PM_UMBER_HULK, MM.PM_XORN, MM.PM_XAN,
    MM.PM_COCKATRICE, MM.PM_FLOATING_EYE, MM.PM_GUARDIAN_NAGA, MM.PM_TRAPPER,
];

// C ref: wizard.c has_aggravatables()
/* are there any monsters mon could aggravate? */
export function has_aggravatables(mon) {
    const u = game.u;
    const in_w_tower = In_W_tower(mon.mx, mon.my, u.uz);

    if (in_w_tower !== In_W_tower(u.ux, u.uy, u.uz))
        return false;

    for (let mtmp = game.fmon; mtmp; mtmp = mtmp.nmon) {
        if (DEADMONSTER(mtmp))
            continue;
        if (in_w_tower !== In_W_tower(mtmp.mx, mtmp.my, u.uz))
            continue;
        if ((mtmp.mstrategy & STRAT_WAITFORU) !== 0 || helpless(mtmp))
            return true;
    }
    return false;
}

// C ref: wizard.c clonewiz()
/* "Double Trouble" spell cast by the Wizard; caller is responsible for
   only casting this when there is currently one wizard in existence;
   the clone can't use it unless/until its creator has been killed off */
export async function clonewiz() {
    const u = game.u;
    let mtmp2;

    if ((mtmp2 = await makemon_msg(mons[MM.PM_WIZARD_OF_YENDOR], u.ux, u.uy, MM_NOWAIT))
        !== null) {
        mtmp2.msleeping = mtmp2.mtame = mtmp2.mpeaceful = 0;
        if (!u.uhave.amulet && rn2(2)) { /* give clone a fake */
            add_to_minv(mtmp2, mksobj(FAKE_AMULET_OF_YENDOR, true, false));
        }
        const P = u.uprops[PROT_FROM_SHAPE_CHANGERS];
        if (!(P.intrinsic || P.extrinsic)) { /* !Protection_from_shape_changers */
            mtmp2.m_ap_type = M_AP_MONSTER;
            mtmp2.mappearance = ROLL_FROM(wizapp);
        }
        newsym(mtmp2.mx, mtmp2.my);
    }
}

// C ref: wizard.c nasty()
/* create some nasty monsters, aligned with the caster or neutral; chaotic
   and unaligned are treated as equivalent; if summoner is Null, this is
   for late-game harassment (after the Wizard has been killed at least once
   or the invocation ritual has been performed), in which case we treat
   'summoner' as neutral, since that will produce the greatest number of
   creatures on average (in 3.6.0 and earlier, Null was treated as chaotic);
   returns the number of monsters created */
export async function nasty(summoner) {
    const u = game.u;
    let mtmp;
    const bypos = { x: 0, y: 0 };
    let i, j, count, census, tmp, makeindex,
        s_cls, m_cls, difcap, trylimit, castalign;
    /* when a monster casts the "summon nasties" spell, it gives feedback;
       when random post-Wizard harassment casts that, we give feedback */
    const mmflags = summoner ? MM_NOMSG : NO_MM_FLAGS;

    const MAXNASTIES = 10; /* more than this can be created */

    /* some candidates may be created in groups, so simple count
       of non-null makemon() return is inadequate */
    census = monster_census(false);

    if (!rn2(10) && In_hell(u.uz)) {
        /* this might summon a demon prince or lord */
        count = await msummon(null); /* summons like WoY */
    } else {
        count = 0;
        s_cls = summoner ? summoner.data.mlet : 0;
        difcap = summoner ? summoner.data.difficulty : 0; /* spellcasters */
        castalign = summoner ? sgn(summoner.data.maligntyp) : 0;
        tmp = (u.ulevel > 3) ? Math.trunc(u.ulevel / 3) : 1;
        /* if we don't have a casting monster, nasties appear around hero,
           otherwise they'll appear around spot summoner thinks she's at */
        bypos.x = u.ux;
        bypos.y = u.uy;
        for (i = rnd(tmp); i > 0 && count < MAXNASTIES; --i) {
            /* Of the 44 nasties[], 10 are lawful, 14 are chaotic,
             * and 20 are neutral.  [...] */
            for (j = 0; j < 20; j++) {
                /* Don't create more spellcasters of the monster's level or
                 * higher--avoids chain summoners filling up the level.
                 */
                trylimit = 10 + 1; /* 10 tries */
                let nextj = false;
                do {
                    if (!--trylimit) {
                        nextj = true; /* goto nextj */
                        break;
                    }
                    makeindex = pick_nasty(difcap);
                    m_cls = mons[makeindex].mlet;
                } while ((difcap > 0 && mons[makeindex].difficulty >= difcap
                          && attacktype(mons[makeindex], MM.AT_MAGC))
                         || (s_cls === MM.S_DEMON && m_cls === MM.S_ANGEL)
                         || (s_cls === MM.S_ANGEL && m_cls === MM.S_DEMON));
                if (nextj)
                    continue; /* break this loop, continue outer one */
                /* do this after picking the monster to place */
                if (summoner && !enexto(bypos, summoner.mux, summoner.muy,
                                        mons[makeindex]))
                    continue;
                /* this honors genocide but overrides extinction; it ignores
                   inside-hell-only (G_HELL) & outside-hell-only (G_NOHELL) */
                if ((mtmp = await nasty_makemon(mons[makeindex], bypos.x,
                                                bypos.y, mmflags)) !== null) {
                    mtmp.msleeping = mtmp.mpeaceful = mtmp.mtame = 0;
                    set_malign(mtmp);
                } else {
                    /* random monster to substitute for geno'd selection;
                       unlike direct choice, not forced to be hostile [why?];
                       limit spellcasters to inhibit chain summoning */
                    if ((mtmp = await nasty_makemon(null, bypos.x, bypos.y,
                                                    mmflags)) !== null) {
                        m_cls = mtmp.data.mlet;
                        if ((difcap > 0 && mtmp.data.difficulty >= difcap
                             /* always capping for substitutes made wanton
                                genocide become too strong in the endgame */
                             && rn2(In_endgame(u.uz) ? 3 : 7) /* usually */
                             && attacktype(mtmp.data, MM.AT_MAGC))
                            || (s_cls === MM.S_DEMON && m_cls === MM.S_ANGEL)
                            || (s_cls === MM.S_ANGEL && m_cls === MM.S_DEMON))
                            throw new Error('nasty(): unmakemon() not ported yet');
                    }
                }

                if (mtmp) {
                    /* if creating an arch-lich or Archon, further directly
                       selected nasties will have to be less difficult, and
                       substitues for geno victims will usually be less
                       (note: Archon is not in nasties[] but could be chosen
                       as random replacement for a genocided selection) */
                    if (mtmp.data === mons[MM.PM_ARCH_LICH]
                        || mtmp.data === mons[MM.PM_ARCHON]) {
                        tmp = Math.min(mons[MM.PM_ARCHON].difficulty, /* A:26 */
                                       mons[MM.PM_ARCH_LICH].difficulty); /* L:31 */
                        if (!difcap || difcap > tmp)
                            difcap = tmp; /* rest must be lower difficulty */
                    }
                    /* delay first use of spell or breath attack */
                    mtmp.mspec_used = rnd(4);

                    if (++count >= MAXNASTIES
                        || mtmp.data.maligntyp === 0
                        || sgn(mtmp.data.maligntyp) === castalign)
                        break;
                }
            } /* for j */
        } /* for i */
    }

    if (count)
        count = monster_census(false) - census;
    return count;
}

// makemon() for nasty(): makemon()'s "<mon> appears" message and its
// dochugw(mtmp, FALSE) for an occupied hero are async here, so they are
// handed back and run by makemon_flush_msg() as soon as makemon() returns
// (see makemon()'s Norep() comment)
async function nasty_makemon(ptr, x, y, mmflags) {
    const g = game;
    let mtmp;
    g.makemon_want_msg = true;
    try {
        mtmp = makemon(ptr, x, y, mmflags);
    } finally {
        g.makemon_want_msg = false;
    }
    await sting_done(); /* newcham_sync() may have deferred monflee() */
    await makemon_flush_msg_wz();
    return mtmp;
}

// C ref: wizard.c random_insult[]
const random_insult = [
    "antic",      "blackguard",   "caitiff",    "chucklehead",
    "coistrel",   "craven",       "cretin",     "cur",
    "dastard",    "demon fodder", "dimwit",     "dolt",
    "fool",       "footpad",      "imbecile",   "knave",
    "maledict",   "miscreant",    "niddering",  "poltroon",
    "rattlepate", "reprobate",    "scapegrace", "varlet",
    "villein", /* (sic.) */
    "wittol",     "worm",         "wretch",
];

// C ref: wizard.c random_malediction[]
const random_malediction = [
    "Hell shall soon claim thy remains,", "I chortle at thee, thou pathetic",
    "Prepare to die, thou", "Resistance is useless,",
    "Surrender or die, thou", "There shall be no mercy, thou",
    "Thou shalt repent of thy cunning,", "Thou art as a flea to me,",
    "Thou art doomed,", "Thy fate is sealed,",
    "Verily, thou shalt be one dead"
];

// C ref: wizard.c cuss()
/* Insult or intimidate the player */
export async function cuss(mtmp) {
    const u = game.u;

    if (Deaf())
        return;
    if (mtmp.iswiz) {
        if (!rn2(5)) { /* typical bad guy action */
            await pline(`${Monnam(mtmp)} laughs fiendishly.`);
        } else if (u.uhave?.amulet && !rn2(random_insult.length)) {
            /* SetVoice(mtmp, 0, 80, 0) */
            await verbalize(`Relinquish the amulet, ${ROLL_FROM(random_insult)}!`);
        } else if (u.uhp < 5 && !rn2(2)) { /* Panic */
            /* SetVoice(mtmp, 0, 80, 0) */
            const fmt = rn2(2) ? "Even now thy life force ebbs, %s!"
                               : "Savor thy breath, %s, it be thy last!";
            await verbalize(fmt.replace('%s', ROLL_FROM(random_insult)));
        } else if (mtmp.mhp < 5 && !rn2(2)) { /* Parthian shot */
            /* SetVoice(mtmp, 0, 80, 0) */
            await verbalize(rn2(2) ? "I shall return." : "I'll be back.");
        } else {
            /* SetVoice(mtmp, 0, 80, 0) */
            const malediction = ROLL_FROM(random_malediction);
            await verbalize(`${malediction} ${ROLL_FROM(random_insult)}!`);
        }
    } else if (is_lminion(mtmp)
               && !(mtmp.isminion && mtmp.emin?.renegade)) {
        await com_pager("angel_cuss"); /* TODO: the Hallucination msg */
        /*com_pager(rn2(QTN_ANGELIC - 1 + (Hallucination ? 1 : 0))
          + QT_ANGELIC);*/
    } else {
        if (!rn2(is_minion(mtmp.data) ? 100 : 5))
            await pline(`${Monnam(mtmp)} casts aspersions on your ancestry.`);
        else
            await com_pager("demon_cuss");
    }
    await wake_nearto(mtmp.mx, mtmp.my, 5 * 5);
}

/*
 *      New for 3.1  Strategy / Tactics for the wiz, as well as other
 *      monsters that are "after" something (defined via mflag3).
 *
 *      The strategy section decides *what* the monster is going
 *      to attempt, the tactics section implements the decision.
 */

/* C ref: obj.h any_quest_artifact() */
export function any_quest_artifact(o) { return (o.oartifact || 0) >= ART_ORB_OF_DETECTION; }
/* C ref: wizard.c M_Wants() */
function M_Wants(mtmp, mask) { return (mtmp.data.mflags3 & mask) !== 0; }

// C ref: wizard.c which_arti()
function which_arti(mask) {
    switch (mask) {
    case MM.M3_WANTSAMUL:
        return AMULET_OF_YENDOR;
    case MM.M3_WANTSBELL:
        return BELL_OF_OPENING;
    case MM.M3_WANTSCAND:
        return CANDELABRUM_OF_INVOCATION;
    case MM.M3_WANTSBOOK:
        return SPE_BOOK_OF_THE_DEAD;
    default:
        break; /* 0 signifies quest artifact */
    }
    return 0;
}

// C ref: wizard.c mon_has_arti()
/*
 *      If "otyp" is zero, it triggers a check for the quest_artifact,
 *      since bell, book, candle, and amulet are all objects, not really
 *      artifacts right now.  [MRS]
 */
function mon_has_arti(mtmp, otyp) {
    /* JS minvent is an array, oldest first (C's chain reversed) */
    for (const otmp of (mtmp.minvent || []).slice().reverse()) {
        if (otyp) {
            if (otmp.otyp === otyp)
                return true;
        } else if (any_quest_artifact(otmp))
            return true;
    }
    return false;
}

// C ref: wizard.c other_mon_has_arti()
/*
 * Returns some monster other than mtmp that
 * has artifact, or NULL monst pointer.
 */
function other_mon_has_arti(mtmp, otyp) {
    for (let mtmp2 = game.fmon; mtmp2; mtmp2 = mtmp2.nmon)
        /* no need for !DEADMONSTER check here since they have no inventory */
        if (mtmp2 !== mtmp)
            if (mon_has_arti(mtmp2, otyp))
                return mtmp2;

    return null;
}

// C ref: wizard.c on_ground()
/*
 * Returns obj of type specified if there is one
 * on the ground, otherwise returns NULL obj pointer.
 */
function on_ground(otyp) {
    /* fobj is game.level.objects (newest first) */
    for (const otmp of game.level.objects || [])
        if (otyp) {
            if (otmp.otyp === otyp)
                return otmp;
        } else if (any_quest_artifact(otmp))
            return otmp;
    return null;
}

// C ref: wizard.c you_have()
function you_have(mask) {
    const uhave = game.u.uhave || {};
    switch (mask) {
    case MM.M3_WANTSAMUL:
        return !!uhave.amulet;
    case MM.M3_WANTSBELL:
        return !!uhave.bell;
    case MM.M3_WANTSCAND:
        return !!uhave.menorah;
    case MM.M3_WANTSBOOK:
        return !!uhave.book;
    case MM.M3_WANTSARTI:
        return !!uhave.questart;
    default:
        break;
    }
    return false;
}

// C ref: wizard.c target_on()
function target_on(mask, mtmp) {
    const u = game.u;
    let otmp, mtmp2;

    if (!M_Wants(mtmp, mask))
        return STRAT_NONE;

    if (!mtmp.mgoal)
        mtmp.mgoal = { x: 0, y: 0 };
    const otyp = which_arti(mask);
    if (!mon_has_arti(mtmp, otyp)) {
        if (you_have(mask)) {
            mtmp.mgoal.x = u.ux;
            mtmp.mgoal.y = u.uy;
            return (STRAT_PLAYER | mask);
        } else if ((otmp = on_ground(otyp))) {
            mtmp.mgoal.x = otmp.ox;
            mtmp.mgoal.y = otmp.oy;
            return (STRAT_GROUND | mask);
        } else if ((mtmp2 = other_mon_has_arti(mtmp, otyp)) !== null
                 /* when seeking the Amulet, avoid targeting the Wizard
                    or temple priests (to protect Moloch's high priest) */
                 && (otyp !== AMULET_OF_YENDOR
                     || (!mtmp2.iswiz && !inhistemple(mtmp2)))) {
            mtmp.mgoal.x = mtmp2.mx;
            mtmp.mgoal.y = mtmp2.my;
            return (STRAT_MONSTR | mask);
        }
    }
    mtmp.mgoal.x = mtmp.mgoal.y = 0;
    return STRAT_NONE;
}

// C ref: wizard.c strategy()
function strategy(mtmp) {
    let strat, dstrat;

    if (!is_covetous(mtmp.data)
        /* perhaps a shopkeeper has been polymorphed into a master
           lich; we don't want it teleporting to the stairs to heal
           because that will leave its shop untended */
        || (mtmp.isshk && inhishop(mtmp))
        /* likewise for temple priests */
        || (mtmp.ispriest && inhistemple(mtmp)))
        return STRAT_NONE;

    switch (Math.trunc((mtmp.mhp * 3) / mtmp.mhpmax)) { /* 0-3 */

    default:
    case 0: /* panic time - mtmp is almost snuffed */
        return STRAT_HEAL;

    case 1: /* the wiz is less cautious */
        if (mtmp.data !== mons[MM.PM_WIZARD_OF_YENDOR])
            return STRAT_HEAL;
        /* FALLTHRU */
    case 2:
        dstrat = STRAT_HEAL;
        break;

    case 3:
        dstrat = STRAT_NONE;
        break;
    }

    if (game.context?.made_amulet)
        if ((strat = target_on(MM.M3_WANTSAMUL, mtmp)) !== STRAT_NONE)
            return strat;

    if (game.u.uevent?.invoked) { /* priorities change once gate opened */
        if ((strat = target_on(MM.M3_WANTSARTI, mtmp)) !== STRAT_NONE)
            return strat;
        if ((strat = target_on(MM.M3_WANTSBOOK, mtmp)) !== STRAT_NONE)
            return strat;
        if ((strat = target_on(MM.M3_WANTSBELL, mtmp)) !== STRAT_NONE)
            return strat;
        if ((strat = target_on(MM.M3_WANTSCAND, mtmp)) !== STRAT_NONE)
            return strat;
    } else {
        if ((strat = target_on(MM.M3_WANTSBOOK, mtmp)) !== STRAT_NONE)
            return strat;
        if ((strat = target_on(MM.M3_WANTSBELL, mtmp)) !== STRAT_NONE)
            return strat;
        if ((strat = target_on(MM.M3_WANTSCAND, mtmp)) !== STRAT_NONE)
            return strat;
        if ((strat = target_on(MM.M3_WANTSARTI, mtmp)) !== STRAT_NONE)
            return strat;
    }
    return dstrat;
}

// C ref: stairs.c stairway_find_type_dir()
export function stairway_find_type_dir(isladder, up) {
    let tmp = game.stairs;

    while (tmp && !(!!tmp.isladder === !!isladder && !!tmp.up === !!up))
        tmp = tmp.next;
    return tmp || null;
}

// C ref: wizard.c choose_stairs()
/* pick a destination for a covetous monster to flee to so that it can
   heal or for guardians (Kops) to congregate at to block hero's progress;
   returns {x, y} of the spot, or null when no spot is found (C leaves the
   caller's *sx,*sy as-is) */
export function choose_stairs(
    dir) /* True: forward, False: backtrack (usually up) */
{
    const u = game.u;
    let stway;
    const stdir = builds_up(u.uz) ? dir : !dir;

    /* look for stairs in direction 'stdir' (True: up, False: down) */
    stway = stairway_find_type_dir(false, stdir);
    if (!stway) {
        /* no stairs; look for ladder it that direction */
        stway = stairway_find_type_dir(true, stdir);
        if (!stway) {
            /* no ladder either; look for branch stairs or ladder in any
               direction */
            for (stway = game.stairs; stway; stway = stway.next)
                if (stway.tolev.dnum !== u.uz.dnum)
                    break;
            /* if no branch stairs/ladder, check for regular stairs in
               opposite direction, then for regular ladder if necessary */
            if (!stway) {
                stway = stairway_find_type_dir(false, !stdir);
                if (!stway)
                    stway = stairway_find_type_dir(true, !stdir);
            }
        }
        /* [note: 'stway' could still be Null if the only access to this
           level is via magic portal] */
    }

    if (stway)
        return { x: stway.sx, y: stway.sy };
    return null;
}

// C ref: wizard.c tactics()
export async function tactics(mtmp) {
    const u = game.u;
    const strat = strategy(mtmp);
    let sx = 0, sy = 0, mx, my;

    mtmp.mstrategy =
        ((mtmp.mstrategy || 0) & (STRAT_WAITMASK | STRAT_APPEARMSG)) | strat;

    switch (strat) {
    case STRAT_HEAL: { /* hide and recover */
        mx = mtmp.mx, my = mtmp.my;

        if (u.uswallow && u.ustuck === mtmp)
            await expels(mtmp, mtmp.data, true);

        /* if wounded, hole up on or near the stairs (to block them) */
        const sxy = choose_stairs((mtmp.m_id % 2) !== 0);
        if (sxy)
            sx = sxy.x, sy = sxy.y;
        mtmp.mavenge = 1; /* covetous monsters attack while fleeing */
        if (In_W_tower(mx, my, u.uz)
            || (mtmp.iswiz && !sx && !mon_has_amulet(mtmp))) {
            if (!noteleport_level(mtmp)
                && !rn2(3 + Math.trunc(mtmp.mhp / 10)))
                await rloc(mtmp, RLOC_MSG);
        } else if (sx && (mx !== sx || my !== sy)) {
            if (!noteleport_level(mtmp)
                && !(await mnearto(mtmp, sx, sy, true, RLOC_MSG))) {
                /* couldn't move to the target spot for some reason,
                   so stay where we are (don't actually need rloc_to()
                   because mtmp is still on the map at <mx,my>... */
                await rloc_to(mtmp, mx, my);
                return 0;
            }
            mx = mtmp.mx, my = mtmp.my; /* update cached location */
        }
        /* if you're not around, cast healing spells */
        if (distu(mx, my) > (BOLT_LIM * BOLT_LIM))
            if (mtmp.mhp <= mtmp.mhpmax - 8) {
                healmon(mtmp, rnd(8), 0);
                return 1;
            }
    }
        /* FALLTHRU */

    case STRAT_NONE: /* harass */
        if (!noteleport_level(mtmp) && !rn2(!mtmp.mflee ? 5 : 33))
            await mnexto(mtmp, RLOC_MSG);
        return 0;

    default: /* kill, maim, pillage! */
    {
        const where = (strat & STRAT_STRATMASK);
        const tx = mtmp.mgoal.x, ty = mtmp.mgoal.y;
        const targ = (strat & STRAT_GOAL);
        let otmp;

        if (!targ || !isok(tx, ty)) { /* simply wants you to close */
            return 0;
        }
        if (noteleport_level(mtmp) && !monnear(mtmp, tx, ty))
            return 0;
        if (u_at(tx, ty) || where === STRAT_PLAYER) {
            /* player is standing on it (or has it) */
            mx = mtmp.mx, my = mtmp.my;
            if (noteleport_level(mtmp)
                || !(await mnearto(mtmp, tx, ty, false, RLOC_MSG)))
                await rloc_to(mtmp, mx, my); /* no room? stay put */
            return 0;
        }
        if (where === STRAT_GROUND) {
            if (!m_at(tx, ty) /* !MON_AT(tx, ty) */
                || (mtmp.mx === tx && mtmp.my === ty)) {
                /* teleport to it and pick it up */
                await rloc_to(mtmp, tx, ty); /* clean old pos */

                if ((otmp = on_ground(which_arti(targ))) !== null) {
                    if (cansee(mtmp.mx, mtmp.my))
                        await pline(`${Monnam(mtmp)} picks up ${
                            distant_name(otmp, doname)}.`);
                    obj_extract_self(otmp);
                    mpickobj(mtmp, otmp);
                    return 1;
                } else
                    return 0;
            } else {
                /* a monster is standing on it - cause some trouble */
                if (!rn2(5) && !noteleport_level(mtmp))
                    await mnexto(mtmp, RLOC_MSG);
                return 0;
            }
        } else { /* a monster has it - 'port beside it. */
            mx = mtmp.mx, my = mtmp.my;
            if (!noteleport_level(mtmp)
                && !(await mnearto(mtmp, tx, ty, false, RLOC_MSG)))
                await rloc_to(mtmp, mx, my); /* no room? stay put */
            return 0;
        }
    } /* default case */
    } /* switch */
    /*NOTREACHED*/
}

// C ref: wizard.c amulet()
/* if you have the Amulet: maybe the Amulet feels warm near the portal, and
   maybe wake the Wizard */
export async function amulet() {
    const g = game;
    let mtmp;
    let amu;

    if ((((amu = g.uamul) != null && amu.otyp === AMULET_OF_YENDOR)
         || ((amu = g.uwep) != null && amu.otyp === AMULET_OF_YENDOR))
        && !rn2(15)) {
        for (const ttmp of (g.level.traps || [])) {
            if (ttmp.ttyp === MAGIC_PORTAL_WZ) {
                const du = dist2(ttmp.tx, ttmp.ty, g.u.ux, g.u.uy); /* distu() */
                if (du <= 9)
                    await pline(`${Tobjnam_wz(amu, "feel")} hot!`);
                else if (du <= 64)
                    await pline(`${Tobjnam_wz(amu, "feel")} very warm.`);
                else if (du <= 144)
                    await pline(`${Tobjnam_wz(amu, "feel")} warm.`);
                /* else, the amulet feels normal */
                break;
            }
        }
    }

    if (!g.context.no_of_wizards)
        return;
    /* find Wizard, and wake him if necessary */
    for (mtmp = g.fmon; mtmp; mtmp = mtmp.nmon) {
        if (mtmp.mhp <= 0) /* DEADMONSTER(mtmp) */
            continue;
        if (mtmp.iswiz && mtmp.msleeping && !rn2(40)) {
            mtmp.msleeping = 0;
            if (!(dist2(mtmp.mx, mtmp.my, g.u.ux, g.u.uy) < 3)) /* !m_next2u(mtmp) */
                await You_wz(
      "get the creepy feeling that somebody noticed your taking the Amulet.");
            return;
        }
    }
}

// C ref: wizard.c resurrect()
/* Let's resurrect the Wizard, for some unexpected fun. */
export async function resurrect() {
    const g = game;
    let mtmp;
    let verb;

    if (!g.context.no_of_wizards) {
        /* make a new Wizard */
        verb = "kill";
        g.makemon_want_msg = true; /* see makemon()'s Norep() comment */
        try {
            mtmp = makemon(mons[MM.PM_WIZARD_OF_YENDOR], g.u.ux, g.u.uy, MM_NOWAIT);
        } finally {
            g.makemon_want_msg = false;
        }
        await makemon_flush_msg_wz(); /* makemon()'s "<mon> appears" */
        /* affects experience; he's not coming back from a corpse
           but is subject to repeated killing like a revived corpse */
        if (mtmp)
            mtmp.mrevived = 1;
    } else {
        /* look for a migrating Wizard */
        verb = "elude";
        /* mon_catchup_elapsed_time(), mon_arrive(mtmp, -1) */
        throw new Error('resurrect(): bringing back a migrating Wizard not ported yet');
    }

    if (mtmp) {
        /* FIXME: when a new wizard is created by makemon(), it gives
           a "<mon> appears" message, delivered after he's been placed
           on the map; however, when an existing wizard comes off
           migrating_mons, he ends up triggering "<mon> vanishes and
           reappears" on his first move (tactics when hero is carrying
           the Amulet); setting STRAT_WAITMASK suppresses that but then
           he just sits wherever he is, "meditating", contradicting the
           threatening message below */
        mtmp.mstrategy &= ~STRAT_WAITMASK_WZ;

        mtmp.mtame = 0, mtmp.mpeaceful = 0; /* paranoia */
        set_malign(mtmp);
        if (!Deaf()) {
            await pline("A voice booms out...");
            /* SetVoice(mtmp, 0, 80, 0): speech output only */
            await verbalize(`So thou thought thou couldst ${verb} me, fool.`);
        }
    }
}

// C ref: wizard.c intervene()
/* Here, we make trouble for the poor shmuck who actually
   managed to do in the Wizard. */
export async function intervene() {
    const which = Is_astralevel(game.u.uz) ? rnd(4) : rn2(6);

    /* cases 0 and 5 don't apply on the Astral level */
    switch (which) {
    case 0:
    case 1:
        await You_feel("vaguely nervous.");
        break;
    case 2:
        if (!Blind())
            await You_wz(`notice a ${hcolor("black")} glow surrounding you.`);
        await rndcurse();
        break;
    case 3:
        aggravate();
        break;
    case 4:
        await nasty(null);
        break;
    case 5:
        await resurrect();
        break;
    }
}

// C ref: wizard.c wizdeadorgone() -- the Wizard has died or left
export function wizdeadorgone() {
    const u = game.u;

    game.context.no_of_wizards--;
    if (!u.uevent.udemigod) {
        u.uevent.udemigod = true;
        u.udg_cnt = rn1(250, 50);
    }
}
