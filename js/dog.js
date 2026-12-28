// dog.js — pets.
// C ref: dog.c — newedog, initedog, pet_type, makedog.
//
// Not ported yet: make_familiar, pick_familiar_pm, dog movement/food
// (dogmove.c), keepdogs/losedogs, tamedog and the rest of dog.c.

import { picked_container } from './shk.js';
import { expels, unstuck } from './mhitu.js';
import { sticks } from './engrave.js';
import { Upolyd, DISMOUNT_THROWN } from './const.js';
import { restore_cham } from './restore.js';
import { dismount_steed } from './steed.js';
import { helpless } from './monmove.js';
import { set_residency } from './shk.js';
import { SCROLL_CLASS, SPBOOK_CLASS, CORPSE } from './objects.js';
import { FULL_MOON, DOGFOOD, ACCFOOD, MANFOOD, NEED_HTH_WEAPON, ismnum } from './const.js';
import { PM_MEDUSA, M3_WANTSARTI, M3_COVETOUS, S_DOG, AT_WEAP } from './monsters.js';
import { canspotmon } from './display.js';
import { cansee } from './vision.js';
import { night } from './calendar.js';
import { dogfood, dog_eat, finish_meating } from './dogmove.js';
import { the } from './iactions.js';
import { xname, Tobjnam } from './objnam.js';
import { place_object } from './mkobj.js';
import { make_happy_shk } from './shk.js';
import { is_human, is_demon, emits_light, attacktype } from './mondata.js';
import { mon_wield_item } from './weapon.js';
import { wake_nearto } from './mon.js';
import { rnd } from './rng.js';
import { Hallucination } from './youprop.js';
import { Role_if } from './const.js';
import { uhis } from './mhitu.js';
import { livelog_printf } from './display.js';
import { LL_CONDUCT } from './const.js';
import { an } from './objnam.js';
import { mon_pmname, christen_monst } from './do_name.js';
import { game } from './gstate.js';
import { redraw_worm, count_wsegs, wormgone, get_wormno, initworm,
         MAX_NUM_WORMS } from './worm.js';
import { rn2 } from './rng.js';
import { A_CHA, MM_EDOG, NO_MINVENT, NON_PM, STRAT_WAITFORU,
         STRAT_ARRIVE, MON_MIGRATING, MON_LIMBO, MIGR_EXACT_XY, RLOC_NOMSG,
         PROT_FROM_SHAPE_CHANGERS } from './const.js';
import { mons, PM_LITTLE_DOG, PM_KITTEN, PM_PONY, PM_CAVE_DWELLER,
         PM_SAMURAI, PM_BARBARIAN, PM_RANGER, M2_STALK,
         PM_LONG_WORM } from './monsters.js';
import { AMULET_OF_YENDOR, EXPENSIVE_CAMERA } from './objects.js';
import { carrying } from './invent.js';
import { makemon, is_domestic, set_malign, put_saddle_on_mon,
         m_at, pm_to_cham, place_monster } from './makemon.js';
import { monsndx, regenerates } from './mondata.js';
import { healmon, see_monster_closeup } from './mon.js';
import { M1_CARNIVORE, M1_HERBIVORE, S_MIMIC } from './monsters.js';
import { LARGEST_INT, M_AP_NOTHING, In_endgame } from './const.js';
import { mon_track_clear } from './monmove.js';
import { mnexto, rloc_to } from './teleport.js';
import { on_level, ledger_to_dnum, ledger_to_dlev, depth,
         In_W_tower, ledger_no } from './dungeon.js';
import { relmon, mnearto, m_into_limbo } from './mon.js';
import { stairway_find_from, stairway_find, somexy } from './mklev.js';
import { in_rooms, impossible } from './hack.js';
import { m_unleash } from './apply.js';
import { humanoid } from './mondata.js';
import { s_suffix } from './hacklib.js';
import { rloc } from './teleport.js';
import { rn1 } from './rng.js';
import { MIGR_APPROX_XY, MIGR_WITH_HERO, MIGR_STAIRS_UP, MIGR_STAIRS_DOWN,
         MIGR_LADDER_UP, MIGR_LADDER_DOWN, MIGR_SSTAIRS, MIGR_PORTAL,
         MIGR_RANDOM, MIGR_LEFTOVERS, ROOMOFFSET, COLNO, ROWNO,
    TERRAIN_FALLOUT_MASK } from './const.js';
import { vision_recalc } from './vision.js';
import { PM_FLAMING_SPHERE, PM_SHOCKING_SPHERE, PM_BABY_GOLD_DRAGON,
         PM_FIRE_VORTEX, PM_FIRE_ELEMENTAL, PM_GOLD_DRAGON,
         S_LIGHT } from './monsters.js';
import { mintrap } from './trap.js';
import { MAGIC_PORTAL, Is_qstart } from './const.js';
import { NO_TRAP_FLAGS } from './const.js';
import { pline, canseemon, newsym } from './display.js';
import { yelp, growl } from './sounds.js';
import { AGGRAVATE_MONSTER, CONFLICT } from './const.js';
import { Monnam } from './do_name.js';
import { ACURR } from './attrib.js';
import { deliver_obj_to_mon } from './dokick.js';
import { haseyes as haseyes_wd } from './mondata.js';
import { body_part as body_part_wd } from './insight.js';
import { EYE as EYE_WD } from './const.js';
import { pline_mon } from './display.js';
import { MM_IGNOREWATER, MM_NOMSG, CORPSTAT_GENDER, CORPSTAT_FEMALE, MM_FEMALE, CORPSTAT_MALE, MM_MALE,
         has_oname, ONAME } from './const.js';
import { pline_The, You } from './display.js';
import { is_pool } from './makemon.js';
import { minliquid } from './mon.js';
import { free_emin } from './minion.js';
import { G_EXTINCT, MAXMONNO } from './const.js';
import { mbirth_limit, rndmonst_adj } from './makemon.js';
import { spell_skilltype } from './spell.js';
import { SPE_CREATE_FAMILIAR } from './objects.js';
import { P_SKILL } from './weapon.js';
import { There } from './display.js';

const DF_ALL = 0x04; /* hack.h */


// C ref: dog.c newedog()
export function newedog(mtmp) {
    /* if (!mtmp->mextra) mtmp->mextra = newmextra(); -- mextra fields
       live directly on the monster in JS */
    if (!mtmp.edog) {
        /* alloc + memset(0) */
        mtmp.edog = {
            droptime: 0, dropdist: 0, apport: 0, whistletime: 0,
            hungrytime: 0, ogoal: { x: 0, y: 0 }, abuse: 0, revivals: 0,
            mhpmax_penalty: 0, killed_by_u: 0, parentmid: 0,
        };
        mtmp.edog.parentmid = mtmp.m_id;
    }
}

// C ref: dog.c initedog()
export function initedog(mtmp, everything) {
    const edogp = mtmp.edog;
    const minhungry = (game.moves || 0) + 1000;
    const minimumtame = is_domestic(mtmp.data) ? 10 : 5;

    mtmp.mtame = Math.max(minimumtame, mtmp.mtame || 0);
    mtmp.mpeaceful = 1;
    mtmp.mavenge = 0;
    set_malign(mtmp); /* recalc alignment now that it's tamed */
    if (everything) {
        mtmp.mleashed = 0;
        mtmp.meating = 0;
        edogp.droptime = 0;
        edogp.dropdist = 10000;
        edogp.apport = ACURR(A_CHA);
        edogp.whistletime = 0;
        /* edogp->hungrytime = 0L; // set below */
        edogp.ogoal = { x: -1, y: -1 }; /* force error if used before set */
        edogp.abuse = 0;
        edogp.revivals = 0;
        edogp.mhpmax_penalty = 0;
        edogp.killed_by_u = 0;
    } else {
        if (edogp.apport <= 0)
            edogp.apport = 1;
    }
    /* always set for newly tamed pet or feral former pet; hungrytime might
       already be higher when taming magic affects already tame monst */
    if (edogp.hungrytime < minhungry)
        edogp.hungrytime = minhungry;
    /* livelog first pet, but only if you didn't start with one (the starting
     * pet will be initialized before in_moveloop is true) */
    if (!game.u.uconduct.pets && game.program_state?.in_moveloop) {
        /* "obtained" a pet rather than "tamed" it because it might have come
         * from a figurine or some other method in which it was created tame
         * using an() is safe unless it somehow becomes possible to tame a
         * unique monster */
        livelog_printf(LL_CONDUCT, `obtained ${uhis()} first pet (${an(mon_pmname(mtmp))})`);
    }
    game.u.uconduct.pets++;
}

// C ref: dog.c pet_type()
function pet_type() {
    if (game.urole.petnum !== NON_PM)
        return game.urole.petnum;
    else if (game.preferred_pet === 'c')
        return PM_KITTEN;
    else if (game.preferred_pet === 'd')
        return PM_LITTLE_DOG;
    else
        return rn2(2) ? PM_KITTEN : PM_LITTLE_DOG;
}

// C ref: dog.c makedog()
export async function makedog() {
    const g = game;
    let mtmp;
    let petname;
    let pettype;

    if (!g.context) g.context = {};
    if (g.preferred_pet === 'n') {
        /* static init yields 0 (PM_GIANT_ANT); fix that up now */
        g.context.startingpet_typ = NON_PM;
        return null;
    }

    pettype = g.context.startingpet_typ = pet_type();
    petname = (pettype === PM_LITTLE_DOG) ? (g.dogname || '')
              : (pettype === PM_KITTEN) ? (g.catname || '')
                : (pettype === PM_PONY) ? (g.horsename || '')
                  : '';

    /* default pet names */
    if (!petname && pettype === PM_LITTLE_DOG) {
        /* All of these names were for dogs. */
        if (Role_if(PM_CAVE_DWELLER))
            petname = "Slasher"; /* The Warrior */
        if (Role_if(PM_SAMURAI))
            petname = "Hachi"; /* Shibuya Station */
        if (Role_if(PM_BARBARIAN))
            petname = "Idefix"; /* Obelix */
        if (Role_if(PM_RANGER))
            petname = "Sirius"; /* Orion's dog */
    }

    /* specifying NO_MINVENT prevents makemon() from having a 1% chance
       of creating a pony with an already worn saddle; dogs and cats
       aren't affected because they don't have any initial inventory
       [if anybody adds stranger pets that are expected to have such,
       they'll need to modify this] */
    mtmp = makemon(mons[pettype], g.u.ux, g.u.uy, MM_EDOG | NO_MINVENT);

    if (!mtmp)
        return null; /* pets were genocided [how?] */

    if (!g.context.startingpet_mid) {
        g.context.startingpet_mid = mtmp.m_id;
        if (!g.u.uroleplay.pauper) {
            /* initial horses start wearing a saddle (pauper hero excluded) */
            if (pettype === PM_PONY) {
                /* NULL obj arg means put_saddle_on_mon()
                 * will carry out the saddle creation */
                put_saddle_on_mon(null, mtmp);
            }
        }
        /* starting pet's type has been seen up close (unless PermaBlind)
           and for tourist treat it as having already been photographed */
        g.bhitpos = { x: mtmp.mx, y: mtmp.my };
        g.notonhead = false;
        await see_monster_closeup(mtmp, !!carrying(EXPENSIVE_CAMERA)); /* photo */
    } else {
        console.error("impossible: makedog() when startingpet_mid is already non-zero?");
    }

    const petname_used = g.petname_used || 0; /* gp.petname_used++ */
    g.petname_used = petname_used + 1;
    if (!petname_used && petname)
        mtmp = christen_monst(mtmp, petname);

    initedog(mtmp, true);
    return mtmp;
}

// C ref: dog.c abuse_dog()
/* hero has abused pet */
export async function abuse_dog(mtmp) {
    if (!mtmp.mtame)
        return;

    const p = (i) => game.u.uprops[i];
    if (!!(p(AGGRAVATE_MONSTER).intrinsic || p(AGGRAVATE_MONSTER).extrinsic)
        || !!(p(CONFLICT).intrinsic || p(CONFLICT).extrinsic)) /* Aggravate_monster || Conflict */
        mtmp.mtame = Math.trunc(mtmp.mtame / 2);
    else
        mtmp.mtame--;

    if (mtmp.mtame && !mtmp.isminion)
        mtmp.edog.abuse++;

    if (!mtmp.mtame && mtmp.mleashed)
        await m_unleash(mtmp, true);

    /* don't make a sound if pet is in the middle of leaving the level */
    /* newsym isn't necessary in this case either */
    if (mtmp.mx !== 0) {
        if (mtmp.mtame && rn2(mtmp.mtame))
            await yelp(mtmp);
        else
            await growl(mtmp); /* give them a moment's worry */

        if (!mtmp.mtame) {
            newsym(mtmp.mx, mtmp.my);
            if (mtmp.wormno)
                redraw_worm(mtmp);
        }
    }
}

// C ref: mondata.c levl_follower()
function levl_follower(mtmp) {
    const u = game.u;
    if (mtmp === u.usteed)
        return true;

    /* Wizard with Amulet won't bother trying to follow across levels */
    if (mtmp.iswiz && mon_has_amulet(mtmp))
        return false;
    /* some monsters will follow even while intending to flee from you */
    if (mtmp.mtame || mtmp.iswiz
        || (mtmp.isshk && mtmp.mextra?.eshk?.following)) /* is_fshk() */
        return true;
    /* stalking types follow, but won't when fleeing unless you hold
       the Amulet */
    return !!((mtmp.data.mflags2 & M2_STALK)
              && (!mtmp.mflee || u.uhave?.amulet));
}

// C ref: steal.c mon_has_amulet()
export function mon_has_amulet(mtmp) {
    for (const otmp of mtmp.minvent || [])
        if (otmp.otyp === AMULET_OF_YENDOR)
            return true;
    return false;
}

// C ref: dog.c mon_leave()
/* bookkeeping when mtmp is about to leave the current level;
   common to keepdogs() and migrate_to_level() */
function mon_leave(mtmp) {
    let num_segs = 0; /* return value */

    /* set minvent's obj->no_charge to 0 */
    for (const obj of mtmp.minvent || []) {
        if (obj.cobj && obj.cobj.length) /* Has_contents(obj) */
            picked_container(obj); /* does the right thing */
        obj.no_charge = 0;
    }

    /* if this is a shopkeeper, clear the 'resident' field of her shop;
       if/when she returns, it will be set back by mon_arrive()  */
    if (mtmp.isshk)
        set_residency(mtmp, true);

    /* if this is a long worm, handle its tail segments before mtmp itself;
       we pass possibly truncated segment count to caller via return value  */
    if (mtmp.wormno) {
        const cnt = count_wsegs(mtmp), mx = mtmp.mx, my = mtmp.my;

        /* since monst->wormno is overloaded to hold the number of
           tail segments during migration, a very long worm with
           more segments than can fit in that field gets truncated */
        num_segs = Math.min(cnt, MAX_NUM_WORMS - 1);
        wormgone(mtmp);
        /* put the head back; note: mtmp might not be on the map if this
           is happening during a failed attempt to migrate to this level */
        if (mx)
            place_monster(mtmp, mx, my);
    }

    return num_segs;
}

// C ref: dog.c keep_mon_accessible()
/* when hero leaves a level, some monsters should be placed on the
   migrating_mons list instead of being stashed inside the level's file */
function keep_mon_accessible(mon) {
    const u = game.u;
    /* the Wizard is kept accessible so that his harassment can fetch
       him instead of creating a new instance but also so that he can
       be put back at his current location if hero returns to his level */
    if (mon.iswiz)
        return true;
    /* monsters with special attachment to a particular level only need
       to be kept accessible when on some other level */
    const eshk = mon.mextra?.eshk, epri = mon.epri || mon.mextra?.epri,
        egd = mon.egd || mon.mextra?.egd;
    if ((mon.isshk && eshk && !on_level(u.uz, eshk.shoplevel))
        || (mon.ispriest && epri && !on_level(u.uz, epri.shrlevel))
        || (mon.isgd && egd && !on_level(u.uz, egd.gdlevel)))
        return true;
    /* normal monsters go into the level save file instead of being held
       on the migrating_mons list for off-level accessibility */
    return false;
}

// C ref: dog.c keepdogs()
// Followers that come along are moved from fmon to game.mydogs (a leashed
// pet keeps its leash).  The steed is not ported yet.
export async function keepdogs(pets_only) /* true for ascension or final escape */ {
    const g = game;
    const u = g.u;
    let mtmp, mtmp2;

    for (mtmp = g.fmon; mtmp; mtmp = mtmp2) {
        mtmp2 = mtmp.nmon;
        if (mtmp.mhp <= 0) /* DEADMONSTER() */
            continue;
        if (pets_only) {
            if (!mtmp.mtame)
                continue; /* reject non-pets */
            /* don't block pets from accompanying hero's dungeon
               escape or ascension simply due to mundane trifles;
               unlike level change for steed, don't bother trying
               to achieve a normal trap escape first */
            mtmp.mtrapped = 0;
            finish_meating(mtmp);
            mtmp.msleeping = 0;
            mtmp.mfrozen = 0;
            mtmp.mcanmove = 1;
        }
        if (((Math.abs(mtmp.mx - u.ux) <= 1 && Math.abs(mtmp.my - u.uy) <= 1 /* monnear() */
              && levl_follower(mtmp))
             /* the wiz will level t-port from anywhere to chase
                the amulet; if you don't have it, will chase you
                only if in range. -3. */
             || (u.uhave?.amulet && mtmp.iswiz))
            && (!helpless(mtmp)
                /* eg if level teleport or new trap, steed has no control
                   to avoid following */
                || (mtmp === u.usteed))
            /* monster won't follow if it hasn't noticed you yet */
            && !(mtmp.mstrategy & STRAT_WAITFORU)) {
            let stay_behind = false;

            if (mtmp.mtrapped)
                await mintrap(mtmp, NO_TRAP_FLAGS); /* try to escape */
            if (mtmp === u.usteed) {
                /* make sure steed is eligible to accompany hero */
                throw new Error('keepdogs(): steed accompanying hero not ported yet');
            } else if (mtmp.meating || mtmp.mtrapped) {
                if (canseemon(mtmp))
                    await pline_mon(mtmp, `${Monnam(mtmp)} is still ${
                        mtmp.meating ? "eating" : "trapped"}.`);
                stay_behind = true;
            } else if (mon_has_amulet(mtmp)) {
                if (canseemon(mtmp))
                    await pline(`${Monnam(mtmp)} seems very disoriented for a moment.`);
                stay_behind = true;
            }
            if (stay_behind) {
                if (mtmp.mleashed) {
                    await pline(`${humanoid(mtmp.data)
                                   ? (mtmp.female ? "Her" : "His")
                                   : "Its"} leash suddenly comes loose.`);
                    m_unleash(mtmp, false);
                }
                /* (mtmp == u.usteed: impossible("steed left behind?");
                   can't happen, the steed case stops above) */
                continue;
            }

            /* prepare to take mtmp off the map */
            const num_segs = mon_leave(mtmp);
            /* take off map and move mtmp from fmon list to mydogs */
            relmon(mtmp, 'mydogs'); /* mtmp->mx,my retain current value */
            mtmp.mx = mtmp.my = 0; /* mx==0 implies migrating */
            mtmp.wormno = num_segs;
            mtmp.mlstmv = g.moves;
        } else if (keep_mon_accessible(mtmp)) {
            /* we want to be able to find the Wizard when his next
               resurrection chance comes up, but have him resume his
               present location if player returns to this level before
               that time; also needed for monsters (shopkeeper, temple
               priest, vault guard) who have level data in mon->mextra
               in case #wizmakemap is used to replace their home level
               while they're away from it */
            await migrate_to_level(mtmp, ledger_no(g.u.uz), MIGR_EXACT_XY,
                             null);
        } else if (mtmp.mleashed) {
            /* this can happen if your quest leader ejects you from the
               "home" level while a leashed pet isn't next to you */
            await pline(`${s_suffix(Monnam(mtmp))} leash goes slack.`);
            m_unleash(mtmp, false);
        }
    }
}

// C ref: dog.c migrate_to_level()
export async function migrate_to_level(
    mtmp,
    tolev, /* destination level */
    xyloc, /* MIGR_xxx destination xy location: */
    cc)    /* optional destination coordinates */
{
    const u = game.u;
    const new_lev = { dnum: 0, dlevel: 0 };
    let xyflags;
    const mx = mtmp.mx, my = mtmp.my; /* <mx,my> needed below */

    if (mtmp.mleashed) {
        mtmp.mtame--;
        await m_unleash(mtmp, true);
    }

    /* prepare to take mtmp off the map */
    const num_segs = mon_leave(mtmp);
    /* take off map and move mtmp from fmon list to migrating_mons */
    relmon(mtmp, 'migrating_mons'); /* mtmp->mx,my retain their value */
    mtmp.mstate = ((mtmp.mstate || 0) & ~TERRAIN_FALLOUT_MASK) | MON_MIGRATING;

    new_lev.dnum = ledger_to_dnum(tolev);
    new_lev.dlevel = ledger_to_dlev(tolev);
    /* overload mtmp->[mx,my], mtmp->[mux,muy], and mtmp->mtrack[] as
       destination codes */
    xyflags = (depth(new_lev) < depth(u.uz)) ? 1 : 0; /* 1 => up */
    if (In_W_tower(mx, my, u.uz))
        xyflags |= 2;
    mtmp.wormno = num_segs;
    mtmp.mlstmv = game.moves;
    if (!mtmp.mtrack)
        mon_track_clear(mtmp);
    /* (mtrack[] entries are replaced rather than modified: JS shares the
       coordinate objects that mon_track_add() shifts along) */
    mtmp.mtrack[2] = { x: u.uz.dnum,  /* migrating from this dungeon */
                       y: u.uz.dlevel }; /* migrating from this dungeon level */
    mtmp.mtrack[1] = { x: cc ? cc.x : mx,
                       y: cc ? cc.y : my };
    mtmp.mtrack[0] = { x: xyloc, y: xyflags };
    mtmp.mux = new_lev.dnum;
    mtmp.muy = new_lev.dlevel;
    mtmp.mx = mtmp.my = 0; /* mx==0 implies migrating */

    /* don't extinguish a mobile light; it still exists but has changed
       from local (monst->mx > 0) to global (mx==0, not on this level) */
    if (emits_light(mtmp.data))
        vision_recalc(0);
}

// C ref: dog.c update_mlstmv()
/* record `last move time' for all monsters prior to level save so that
   mon_arrive() can catch up for lost time when they're restored later */
export function update_mlstmv() {
    /* iter_mons(set_mon_lastmove) */
    for (let mtmp = game.fmon; mtmp; mtmp = mtmp.nmon)
        if (!(mtmp.mhp <= 0)) /* !DEADMONSTER(mtmp) */
            mtmp.mlstmv = game.moves; /* set_mon_lastmove() */
}

/* note: always reset when used so doesn't need to be part of struct 'g'
   [C's static 'failed_arrivals' is game.failed_arrivals here: per-game
   state is kept in game] */

const With_you = 0, After_you = 1, Before_you = 2; /* mon_arrive() 'when' */
const MON_STILL_ARRIVING = 0x100;

// C ref: dog.c losedogs()
// Shopkeepers dismissing Kops (make_happy_shoppers()) are not ported yet.
export async function losedogs() {
    const g = game;
    const u = g.u;
    let mtmp, prev;
    let dismissKops = 0, xyloc;

    g.failed_arrivals = null;

    /* check for returning shk(s) */
    for (mtmp = g.migrating_mons; mtmp; mtmp = mtmp.nmon) {
        if (mtmp.mux !== u.uz.dnum || mtmp.muy !== u.uz.dlevel)
            continue;
        if (mtmp.isshk)
            throw new Error('losedogs(): returning shopkeeper not ported yet');
    }
    /* make the same check for gm.mydogs */
    for (mtmp = g.mydogs; mtmp && dismissKops >= 0; mtmp = mtmp.nmon) {
        if (mtmp.isshk) {
            /* hostile shk might accompany hero */
            if (!mtmp.mpeaceful)
                dismissKops = -1;
        }
    }

    if (dismissKops > 0)
        throw new Error('losedogs(): make_happy_shoppers() not ported yet');

    /* put monsters who went onto migrating_mons in order to be accessible
       when other levels are active back to their positions on this level */
    for (prev = null, mtmp = g.migrating_mons; mtmp; ) {
        xyloc = mtmp.mtrack[0].x; /* (for legibility) */
        const next = mtmp.nmon;
        if (mtmp.mux === u.uz.dnum && mtmp.muy === u.uz.dlevel
            && xyloc === MIGR_EXACT_XY) {
            /* remove mtmp from migrating_mons */
            if (prev) prev.nmon = next; else g.migrating_mons = next;
            await mon_arrive(mtmp, Before_you);
        } else {
            prev = mtmp;
        }
        mtmp = next;
    }

    /* place pets and/or any other monsters who accompany hero */
    while ((mtmp = g.mydogs) != null) {
        g.mydogs = mtmp.nmon;
        await mon_arrive(mtmp, With_you);
    }

    /* time for migrating monsters to arrive */
    for (prev = null, mtmp = g.migrating_mons; mtmp; ) {
        xyloc = mtmp.mtrack[0].x;
        const next = mtmp.nmon;
        if (mtmp.mux === u.uz.dnum && mtmp.muy === u.uz.dlevel
            && xyloc !== MIGR_EXACT_XY) {
            /* remove mtmp from migrating_mons */
            if (prev) prev.nmon = next; else g.migrating_mons = next;
            /* note: if there's no room, it ends up on failed_arrivals list */
            await mon_arrive(mtmp, After_you);
        } else {
            prev = mtmp;
        }
        mtmp = next;
    }

    /* put any monsters who couldn't arrive back on migrating_mons,
       clearing out the temporary 'failed_arrivals' list in the process */
    while ((mtmp = g.failed_arrivals) != null) {
        g.failed_arrivals = mtmp.nmon;
        /* mon_arrive() put mtmp onto fmon, but if there wasn't room to
           arrive, relmon() was used to take it off again; put it back now
           because m_into_limbo() expects it to be there */
        mtmp.nmon = g.fmon;
        g.fmon = mtmp;
        /* set this monster to migrate back to this level if hero leaves
           and then returns */
        await m_into_limbo(mtmp);
    }
}

// C ref: dog.c mon_arrive()
// Portal arrivals are not ported yet.
export async function mon_arrive(mtmp, when) {
    const g = game;
    const u = g.u;
    let num_segs;

    mtmp.mstate = ((mtmp.mstate || 0) & ~TERRAIN_FALLOUT_MASK)
                  | MON_STILL_ARRIVING;
    /* mtmp->nmon = fmon; fmon = mtmp; */
    mtmp.nmon = g.fmon;
    g.fmon = mtmp;
    if (mtmp.isshk)
        set_residency(mtmp, false);

    num_segs = mtmp.wormno;
    /* baby long worms have no tail so don't use is_longworm() */
    if (mtmp.data === mons[PM_LONG_WORM]) {
        mtmp.wormno = get_wormno();
        if (mtmp.wormno)
            initworm(mtmp, num_segs);
    } else
        mtmp.wormno = 0;

    /* some monsters might need to do something special upon arrival
       _after_ the current level has been fully set up; see dochug() */
    mtmp.mstrategy |= STRAT_ARRIVE;
    mtmp.mstate &= ~(MON_MIGRATING | MON_LIMBO);

    /* make sure mnexto(rloc_to(set_apparxy())) doesn't use stale data */
    mtmp.mux = u.ux, mtmp.muy = u.uy;
    if (!mtmp.mtrack)
        mon_track_clear(mtmp);
    const xyloc = mtmp.mtrack[0].x;
    const xyflags = mtmp.mtrack[0].y;
    let xlocale = mtmp.mtrack[1].x;
    let ylocale = mtmp.mtrack[1].y;
    const fromdlev = { dnum: mtmp.mtrack[2].x, dlevel: mtmp.mtrack[2].y };
    mon_track_clear(mtmp);
    /* restore_cham() waits until 'mtmp' is on the map because
       reverting to normal shape redisplays it at <mx,my> */

    if (mtmp === u.usteed) {
        restore_cham(mtmp); /* steed is already at the hero's spot */
        mtmp.mstate &= ~MON_STILL_ARRIVING;
        return; /* don't place steed on the map */
    }
    if (when === With_you) {
        /* When a monster accompanies you, sometimes it will arrive
           at your intended destination and you'll end up next to
           that spot.  This code doesn't control the final outcome;
           goto_level(do.c) decides who ends up at your target spot
           when there is a monster there too. */
        if (!m_at(u.ux, u.uy)
            && !rn2(mtmp.mtame ? 10 : mtmp.mpeaceful ? 5 : 2))
            await rloc_to(mtmp, u.ux, u.uy);
        else
            await mnexto(mtmp, RLOC_NOMSG);
        if (mtmp.mx) /* mnexto() might have put it in limbo */
            restore_cham(mtmp);
        mtmp.mstate &= ~MON_STILL_ARRIVING;
        return;
    }
    /* (when == Wiz_arrive: the Wizard's resurrect() isn't ported) */
    /*
     * The monster arrived on this level independently of the player.
     * Its coordinate fields were overloaded for use as flags that
     * specify its final destination.
     */
    let wander, stway;

    if (mtmp.mlstmv < g.moves - 1) {
        /* heal monster for time spent in limbo */
        const nmv = g.moves - 1 - mtmp.mlstmv;

        mon_catchup_elapsed_time(mtmp, nmv);

        /* let monster move a bit on new level (see placement code below) */
        wander = Math.min(nmv, 8);
    } else
        wander = 0;

    switch (xyloc) {
    case MIGR_APPROX_XY: /* {x,y}locale set above */
        break;
    case MIGR_EXACT_XY:
        wander = 0;
        break;
    case MIGR_WITH_HERO:
        xlocale = u.ux, ylocale = u.uy;
        break;
    case MIGR_STAIRS_UP:
        if ((stway = stairway_find_from(fromdlev, false)) !== null) {
            xlocale = stway.sx;
            ylocale = stway.sy;
        }
        break;
    case MIGR_STAIRS_DOWN:
        if ((stway = stairway_find_from(fromdlev, false)) !== null) {
            xlocale = stway.sx;
            ylocale = stway.sy;
        }
        break;
    case MIGR_LADDER_UP:
        if ((stway = stairway_find_from(fromdlev, true)) !== null) {
            xlocale = stway.sx;
            ylocale = stway.sy;
        }
        break;
    case MIGR_LADDER_DOWN:
        if ((stway = stairway_find_from(fromdlev, true)) !== null) {
            xlocale = stway.sx;
            ylocale = stway.sy;
        }
        break;
    case MIGR_SSTAIRS:
        if ((stway = stairway_find(fromdlev)) !== null) {
            xlocale = stway.sx;
            ylocale = stway.sy;
        }
        break;
    case MIGR_PORTAL: {
        if (In_endgame(u.uz))
            /* there is no arrival portal for endgame levels: a random
               spot in the updest region */
            throw new Error('mon_arrive(): endgame MIGR_PORTAL arrival not ported yet');
        /* find the arrival portal */
        const t = (g.level.traps || []).find(tr => tr.ttyp === MAGIC_PORTAL);
        if (t) {
            xlocale = t.tx, ylocale = t.ty;
            break;
        } else if (!(u.uevent?.qexpelled
                     && (Is_qstart(u.uz0) || Is_qstart(u.uz)))) {
            throw new Error('mon_arrive(): impossible("no corresponding portal?")');
        }
        xlocale = ylocale = 0; /* FALLTHROUGH to MIGR_RANDOM */
        break;
    }
    default:
    case MIGR_RANDOM:
        xlocale = ylocale = 0;
        break;
    }

    if (((mtmp.migflags || 0) & MIGR_LEFTOVERS) !== 0) {
        /* Pick up the rest of the MIGR_TO_SPECIES objects */
        if (g.migrating_objs)
            deliver_obj_to_mon(mtmp, 0, DF_ALL);
    }

    if (xlocale && wander) {
        /* monster moved a bit; pick a nearby location */
        /* mnearto() deals w/stone, et al */
        const r = in_rooms(xlocale, ylocale, 0);

        if (r && r.length) {
            const c = { x: 0, y: 0 };

            /* somexy() handles irregular rooms */
            if (somexy(g.level.rooms[r.charCodeAt(0) - ROOMOFFSET], c))
                xlocale = c.x, ylocale = c.y;
            else
                xlocale = ylocale = 0;
        } else { /* not in a room */
            let i, j;

            i = Math.max(1, xlocale - wander);
            j = Math.min(COLNO - 1, xlocale + wander);
            xlocale = rn1(j - i, i);
            i = Math.max(0, ylocale - wander);
            j = Math.min(ROWNO - 1, ylocale + wander);
            ylocale = rn1(j - i, i);
        }
    } /* moved a bit */

    mtmp.mx = 0; /*(already is 0)*/
    mtmp.my = xyflags;

    let failed_to_place;
    if (xlocale)
        failed_to_place = !(await mnearto(mtmp, xlocale, ylocale, false,
                                          RLOC_NOMSG));
    else
        failed_to_place = !(await rloc(mtmp, RLOC_NOMSG));

    if (failed_to_place) {
        /* (when == Wiz_arrive => m_into_limbo(mtmp): the Wizard's
           resurrect() doesn't call mon_arrive() here) */
        /* losedogs() will deal with this */
        relmon(mtmp, 'failed_arrivals');
    } else {
        restore_cham(mtmp);
    }
    mtmp.mstate &= ~MON_STILL_ARRIVING;
}

// C ref: dog.c mon_catchup_elapsed_time()
/* heal monster for time spent elsewhere */
export function mon_catchup_elapsed_time(
    mtmp,
    nmv) /* number of moves */
{
    let imv = 0; /* avoid zillions of casts and lint warnings */

    /* NH_DEVEL_STATUS != NH_STATUS_RELEASED in this build */
    if (nmv < 0) { /* crash likely... */
        throw new Error('panic: catchup from future time?');
    } else if (nmv === 0) { /* safe, but shouldn't happen */
        /* impossible("catchup from now?") */
    } else if (nmv >= LARGEST_INT) /* paranoia */
        imv = LARGEST_INT - 1;
    else
        imv = nmv;

    /* might stop being afraid, blind or frozen */
    /* set to 1 and allow final decrement in movemon() */
    if (mtmp.mblinded) {
        if (imv >= mtmp.mblinded)
            mtmp.mblinded = 1;
        else
            mtmp.mblinded -= imv;
    }
    if (mtmp.mfrozen) {
        if (imv >= mtmp.mfrozen)
            mtmp.mfrozen = 1;
        else
            mtmp.mfrozen -= imv;
    }
    if (mtmp.mfleetim) {
        if (imv >= mtmp.mfleetim)
            mtmp.mfleetim = 1;
        else
            mtmp.mfleetim -= imv;
    }

    /* might recover from temporary trouble */
    if (mtmp.mtrapped && rn2(imv + 1) > (40 / 2 | 0))
        mtmp.mtrapped = 0;
    if (mtmp.mconf && rn2(imv + 1) > (50 / 2 | 0))
        mtmp.mconf = 0;
    if (mtmp.mstun && rn2(imv + 1) > (10 / 2 | 0))
        mtmp.mstun = 0;

    /* might finish eating or be able to use special ability again */
    if (mtmp.meating) {
        if (imv > mtmp.meating)
            finish_meating(mtmp);
        else
            mtmp.meating -= imv;
    }
    if (imv > (mtmp.mspec_used || 0))
        mtmp.mspec_used = 0;
    else
        mtmp.mspec_used -= imv;

    /* reduce tameness for every 150 moves you are separated */
    if (mtmp.mtame) {
        const wilder = Math.trunc((imv + 75) / 150);
        if (mtmp.mtame > wilder)
            mtmp.mtame -= wilder; /* less tame */
        else if (mtmp.mtame > rn2(wilder))
            mtmp.mtame = 0; /* untame */
        else
            mtmp.mtame = mtmp.mpeaceful = 0; /* hostile! */
    }
    /* check to see if it would have died as a pet; if so, go wild instead
     * of dying the next time we call dog_move()
     */
    if (mtmp.mtame && !mtmp.isminion
        && ((mtmp.data.mflags1 & M1_CARNIVORE) /* carnivorous() */
            || (mtmp.data.mflags1 & M1_HERBIVORE))) { /* herbivorous() */
        const edog = mtmp.edog;

        if ((game.moves > edog.hungrytime + 500 && mtmp.mhp < 3)
            || (game.moves > edog.hungrytime + 750))
            mtmp.mtame = mtmp.mpeaceful = 0;
    }

    if (!mtmp.mtame && mtmp.mleashed) {
        /* leashed monsters should always be with hero, consequently
           never losing any time to be accounted for later */
        impossible("catching up for leashed monster?");
        m_unleash(mtmp, false);
    }

    /* recover lost hit points */
    if (!regenerates(mtmp.data))
        imv = Math.trunc(imv / 20);
    healmon(mtmp, imv, 0);

    /* set_mon_lastmove(mtmp) */
    mtmp.mlstmv = game.moves;
}

// C ref: dog.c tamedog()
/*
 * Make monster mtmp next to you (if it is a dog or cat or whatever)
 * a pet; this is applied to food or scrolls/spells of taming.
 * Returns True if the taming succeeded (the original mtmp is kept;
 * newedog()/initedog() set up the pet extension on it).
 */
export async function tamedog(
    mtmp,
    obj, /* food or scroll/spell */
    givemsg) {
    let blessed_scroll = false;

    if (obj && (obj.oclass === SCROLL_CLASS || obj.oclass === SPBOOK_CLASS)) {
        blessed_scroll = obj.blessed ? true : false;
        /* the rest of this routine assumes 'obj' represents food */
        obj = null;
    }
    /* reduce timed sleep or paralysis, leaving mtmp->mcanmove as-is
       (note: if mtmp is donning armor, this will reduce its busy time) */
    if (mtmp.mfrozen)
        mtmp.mfrozen = Math.trunc((mtmp.mfrozen + 1) / 2);
    /* end indefinite sleep; using distance==1 limits the waking to mtmp */
    if (mtmp.msleeping)
        await wake_nearto(mtmp.mx, mtmp.my, 1); /* [different from wakeup()] */

    /* The Wiz, Medusa and the quest nemeses aren't even made peaceful. */
    if (mtmp.iswiz || mtmp.data === mons[PM_MEDUSA]
        || (mtmp.data.mflags3 & M3_WANTSARTI))
        return false;

    /* worst case, at least it'll be peaceful. */
    if (givemsg && !mtmp.mpeaceful && canspotmon(mtmp)) {
        await pline_mon(mtmp, `${Monnam(mtmp)} seems ${Hallucination() ? "really chill"
                                                            : "more amiable"}.`);
        givemsg = false; /* don't give another message below */
    }
    mtmp.mpeaceful = 1;
    set_malign(mtmp);
    if (game.flags.moonphase === FULL_MOON && night() && rn2(6) && obj
        && mtmp.data.mlet === S_DOG)
        return false;

    /* If we cannot tame it, at least it's no longer afraid. */
    mtmp.mflee = 0;
    mtmp.mfleetim = 0;

    /* make grabber let go now, whether it becomes tame or not */
    if (mtmp === game.u.ustuck) {
        if (game.u.uswallow)
            await expels(mtmp, mtmp.data, true);
        else if (!(Upolyd() && sticks(game.youmonst.data)))
            await unstuck(mtmp);
    }

    /* feeding it treats makes it tamer */
    if (mtmp.mtame && obj) {
        let tasty;

        if (mtmp.mcanmove && !mtmp.mconf && !mtmp.meating
            && ((tasty = dogfood(mtmp, obj)) === DOGFOOD
                || (tasty <= ACCFOOD
                    && mtmp.edog.hungrytime <= game.moves))) {
            /* pet will "catch" and eat this thrown food */
            if (canseemon(mtmp)) {
                const big_corpse =
                    (obj.otyp === CORPSE && ismnum(obj.corpsenm)
                     && mons[obj.corpsenm].msize > mtmp.data.msize);
                await pline_mon(mtmp, `${Monnam(mtmp)} catches ${the(xname(obj))}${
                            !big_corpse ? "." : ", or vice versa!"}`);
            } else if (cansee(mtmp.mx, mtmp.my))
                await pline(`${Tobjnam(obj, "stop")}.`);
            /* dog_eat expects a floor object */
            place_object(obj, mtmp.mx, mtmp.my);
            await dog_eat(mtmp, obj, mtmp.mx, mtmp.my, false);
            /* eating might have killed it, but that doesn't matter here;
               a non-null result suppresses "miss" message for thrown
               food and also implies that the object has been deleted */
            return true;
        } else
            return false;
    }

    /* maximum tameness is 20, only reachable via eating; if already tame but
       less than 10, taming magic might make it become tamer; blessed scroll
       or skilled spell raises low tameness by 2 or 3, uncursed by 0 or 1 */
    if (mtmp.mtame && mtmp.mtame < 10) {
        if (mtmp.mtame < rnd(10))
            mtmp.mtame++;
        if (blessed_scroll) {
            mtmp.mtame += 2;
            if (mtmp.mtame > 10)
                mtmp.mtame = 10;
        }
        return false; /* didn't just get tamed */
    }
    /* pacify angry shopkeeper but don't tame him/her/it/them */
    if (mtmp.isshk) {
        await make_happy_shk(mtmp, false);
        return false;
    }

    if (!mtmp.mcanmove
        /* monsters with conflicting structures cannot be tamed
           [note: the various mextra structures don't actually conflict
           with each other anymore] */
        || mtmp.isshk || mtmp.isgd || mtmp.ispriest || mtmp.isminion
        || (mtmp.data.mflags3 & M3_COVETOUS) !== 0 /* is_covetous() */
        || is_human(mtmp.data)
        || (is_demon(mtmp.data) && !is_demon(game.youmonst.data))
        || (obj && dogfood(mtmp, obj) >= MANFOOD))
        return false;

    if (mtmp.m_id === game.quest_status?.leader_m_id)
        return false;

    /* add the pet extension */
    if (!mtmp.edog) { /* !has_edog(mtmp) */
        newedog(mtmp);
        initedog(mtmp, true);
    } else {
        initedog(mtmp, false);
    }

    if (obj) { /* thrown food */
        /* defer eating until the edog extension has been set up */
        place_object(obj, mtmp.mx, mtmp.my); /* put on floor */
        /* devour the food (might grow into larger, genocided monster) */
        if (await dog_eat(mtmp, obj, mtmp.mx, mtmp.my, true) === 2)
            return true; /* oops, it died... */
        /* `obj' is now obsolete */
    }

    if (givemsg && canspotmon(mtmp))
        await pline_mon(mtmp, `${Monnam(mtmp)} seems quite ${Hallucination() ? "approachable"
                                                                   : "friendly"}.`);

    newsym(mtmp.mx, mtmp.my);
    if (mtmp.wormno)
        redraw_worm(mtmp);
    if (attacktype(mtmp.data, AT_WEAP)) {
        mtmp.weapon_check = NEED_HTH_WEAPON;
        await mon_wield_item(mtmp);
    }
    return true;
}

// C ref: dog.c wary_dog()
/*
 * Called during pet revival or pet life-saving.
 * If you killed the pet, it revives wild.
 * If you abused the pet a lot while alive, it revives wild.
 * If you abused the pet at all while alive, it revives untame.
 * If the pet wasn't abused and was very tame, it might revive tame.
 */
export async function wary_dog(mtmp, was_dead) {
    const u = game.u;
    let edog;
    const quietly = was_dead;

    finish_meating(mtmp);

    if (!mtmp.mtame)
        return;
    edog = !mtmp.isminion ? mtmp.edog : null; /* EDOG(mtmp) */

    /* if monster was starving when it died, undo that now */
    if (edog && edog.mhpmax_penalty) {
        mtmp.mhpmax += edog.mhpmax_penalty;
        mtmp.mhp += edog.mhpmax_penalty; /* heal it */
        edog.mhpmax_penalty = 0;
    }

    if (edog && (edog.killed_by_u === 1 || edog.abuse > 2)) {
        mtmp.mpeaceful = mtmp.mtame = 0;
        if (edog.abuse >= 0 && edog.abuse < 10)
            if (!rn2(edog.abuse + 1))
                mtmp.mpeaceful = 1;
        if (!quietly && cansee(mtmp.mx, mtmp.my)) {
            if (haseyes_wd(game.youmonst.data)) {
                if (haseyes_wd(mtmp.data))
                    await pline_mon(mtmp, `${Monnam(mtmp)} ${mtmp.mpeaceful ? "seems unable"
                                                                  : "refuses"} to look you in the ${
                                    body_part_wd(EYE_WD)}.`);
                else
                    await pline_mon(mtmp, `${Monnam(mtmp)} avoids your gaze.`);
            }
        }
    } else {
        /* chance it goes wild anyway - Pet Sematary */
        mtmp.mtame = rn2(mtmp.mtame + 1);
        if (!mtmp.mtame)
            mtmp.mpeaceful = rn2(2);
    }

    if (!mtmp.mtame) {
        if (!quietly && canspotmon(mtmp))
            await pline_mon(mtmp, `${Monnam(mtmp)} ${mtmp.mpeaceful ? "is no longer tame"
                                                          : "has become feral"}.`);
        newsym(mtmp.mx, mtmp.my);
        /* a life-saved monster might be leashed;
           don't leave it that way if it's no longer tame */
        if (mtmp.mleashed)
            await m_unleash(mtmp, true);
        if (mtmp === u.usteed)
            await dismount_steed(DISMOUNT_THROWN);
    } else if (edog) {
        /* it's still a pet; start a clean pet-slate now */
        edog.revivals++;
        edog.killed_by_u = 0;
        edog.abuse = 0;
        edog.ogoal.x = edog.ogoal.y = -1;
        if (was_dead || edog.hungrytime < game.moves + 500)
            edog.hungrytime = game.moves + 500;
        if (was_dead) {
            edog.droptime = 0;
            edog.dropdist = 10000;
            edog.whistletime = 0;
            edog.apport = 5;
        } /* else lifesaved, so retain current values */
    }
}

// C ref: dog.c make_familiar()
export async function make_familiar(otmp, x, y, quietly) {
    let pm;
    let mtmp = 0;
    let chance, trycnt = 100;
    let reallytame = true;

    do {
        let mmflags;
        let cgend;

        if (!(pm = await pick_familiar_pm(otmp, quietly)))
            break;

        mmflags = MM_EDOG | MM_IGNOREWATER | NO_MINVENT | MM_NOMSG;
        cgend = otmp ? (otmp.spe & CORPSTAT_GENDER) : 0;
        mmflags |= ((cgend === CORPSTAT_FEMALE) ? MM_FEMALE
                    : (cgend === CORPSTAT_MALE) ? MM_MALE : 0);

        mtmp = makemon(pm, x, y, mmflags);
        if (otmp) { /* figurine */
            if (!mtmp) {
                /* monster has been genocided or target spot is occupied */
                if (!quietly)
                    await pline_The("figurine writhes and then shatters into pieces!");
                break;
            } else if (mtmp.isminion) {
                /* Fixup for figurine of an Angel:  makemon() is willing to
                   create a random Angel as either an ordinary monster or as
                   a minion of random allegiance.  We don't want the latter
                   here in case it successfully becomes a pet. */
                mtmp.isminion = 0;
                free_emin(mtmp);
                /* [This could and possibly should be redone as a new
                   MM_flag passed to makemon() to suppress making a minion
                   so that no post-creation fixup would be needed.] */
            }
        }
    } while (!mtmp && --trycnt > 0);

    if (!mtmp)
        return null;

    if (is_pool(mtmp.mx, mtmp.my) && await minliquid(mtmp))
        return null;

    if (otmp) { /* figurine; resulting monster might not become a pet */
        chance = rn2(10); /* 0==tame, 1==peaceful, 2==hostile */
        if (chance > 2)
            chance = otmp.blessed ? 0 : !otmp.cursed ? 1 : 2;
        /* 0,1,2:  b=80%,10,10; nc=10%,80,10; c=10%,10,80 */
        if (chance > 0) {
            reallytame = false; /* not tame after all */
            if (chance === 2) {  /* hostile (cursed figurine) */
                if (!quietly)
                    await You("get a bad feeling about this.");
                mtmp.mpeaceful = 0;
                set_malign(mtmp);
            }
        }
        /* if figurine has been named, give same name to the monster */
        if (has_oname(otmp))
            mtmp = christen_monst(mtmp, ONAME(otmp));
    }
    if (reallytame)
        initedog(mtmp, true);
    mtmp.msleeping = 0;
    set_malign(mtmp); /* more alignment changes */
    newsym(mtmp.mx, mtmp.my);

    /* must wield weapon immediately since pets will otherwise drop it */
    if (mtmp.mtame && attacktype(mtmp.data, AT_WEAP)) {
        mtmp.weapon_check = NEED_HTH_WEAPON;
        await mon_wield_item(mtmp);
    }
    return mtmp;
}

// C ref: dog.c pick_familiar_pm()
async function pick_familiar_pm(otmp, quietly) {
    let pm = null;

    if (otmp) { /* figurine; otherwise spell */
        let mndx = otmp.corpsenm;
        pm = mons[mndx];
        /* activating a figurine provides one way to exceed the
           maximum number of the target critter created--unless
           it has a special limit (erinys, Nazgul) */
        if ((game.mvitals[mndx].mvflags & G_EXTINCT)
            && mbirth_limit(mndx) !== MAXMONNO) {
            if (!quietly)
                /* have just been given "You <do something with>
                   the figurine and it transforms." message */
                await pline("... into a pile of dust.");
            return null;
        }
    } else if (!rn2(3)) {
        pm = mons[pet_type()];
    } else {
        let skill = spell_skilltype(SPE_CREATE_FAMILIAR);
        let max = 3 * P_SKILL(skill);

        pm = rndmonst_adj(0, max);
        if (!pm && !quietly)
            await There("seems to be nothing available for a familiar.");
    }
    return pm;
}
