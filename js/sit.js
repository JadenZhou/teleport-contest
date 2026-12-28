// sit.js — the #sit command (M-s).
// C ref: sit.c dosit()

import { game } from './gstate.js';
import { pline, You, There, Your, You_cant, pline_The, vobj_at } from './display.js';
import { mon_nam, Monnam } from './do_name.js';
import { mhis } from './mhitu.js';
import { t_at, dotrap } from './trap.js';
import { can_reach_floor, sticks, uteetering_at_seen_pit,
         uescaped_shaft } from './engrave.js';
import { is_pool, is_lava } from './makemon.js';
import { is_ice } from './dig.js';
import { the, surface } from './iactions.js';
import { xname } from './objnam.js';
import { OBJ_AT, IS_SINK, IS_ALTAR, IS_GRAVE, IS_THRONE, Is_waterlevel,
         STAIRS, LADDER, FOUNTAIN, DRAWBRIDGE_DOWN, TT_LAVA, VIASITTING,
         LEVITATION, FLYING, COLD_RES, ECMD_OK, ECMD_TIME } from './const.js';
import { objects, CLOTH, COIN_CLASS, LARGE_BOX, CHEST, TOWEL, CORPSE,
         CREAM_PIE, Is_box, u_wield_art } from './objects.js';
import { mons, S_DRAGON, S_EEL, M1_HIDE, M1_HUMANOID, M1_SLITHY, M1_AMORPHOUS,
         M1_OVIPAROUS, M1_SWIM, PM_TRAPPER, PM_GREMLIN } from './monsters.js';
import { curse_async, unbless } from './mkobj.js';
import { spec_ability, SPFX_INTEL } from './artifact.js';
import { ART_MAGICBANE } from './artilist.js';
import { Tobjnam, Yobjnam2 } from './objnam.js';
import { hcolor } from './do_name.js';
import { which_armor } from './worn.js';
import { rn2, rnd } from './rng.js';
import { ANTIMAGIC, HALF_SPDAM, W_SADDLE } from './const.js';
import * as C from './const.js';
import { You_feel, see_monsters, newsym } from './display.js';
import { set_mimic_blocking } from './potion.js';
import {
    Cold_resistance, Antimagic, Blind, Hallucination, Levitation, Flying, Half_spell_damage
} from './youprop.js';
import { money_cnt } from './u_init.js';
import { useupf } from './invent.js';
import { hliquid, split_mon } from './potion.js';
import { dryup } from './fountain.js';
import { water_damage } from './trap.js';
import { WATER_WALKING_BOOTS } from './objects.js';
import { Deaf } from './youprop.js';
import { humanoid, slithy, amorphous, is_hider,
         is_swimmer } from './mondata.js';
import { shieldeff } from './display.js';
import { In_V_tower, Never_mind, A_MAX, KILLED_BY_AN, A_CON, SICK_ALL, NO_MM_FLAGS, Luck, INTRINSIC,
         TIMEOUT, EYE, HEAD, SEE_INVIS, FROMOUTSIDE, ROOM, CONFUSION, POLY_NOFLAGS } from './const.js';
import { tty_getlin, tty_yn_function } from './wintty.js';
import { rn1 } from './rng.js';
import { adjattrib, exercise, change_luck } from './attrib.js';
import { losehp, heal_legs } from './trap.js';
import { Shock_resistance, BlindedTimeout, HSee_invisible, HConfusion, uprop, Drain_resistance, Acid_resistance } from './youprop.js';
import { make_blinded,
         make_sick, make_confused, aggravate, make_glib } from './potion.js';
import { makewish } from './wizcmds.js';
import { verbalize, map_background, newsym_force } from './display.js';
import { makemon } from './makemon.js';
import { courtmon } from './mklev.js';
import { do_genocide, seffects } from './read.js';
import { do_mapping } from './detect.js';
import { eyecount, is_prince, is_vampire } from './mondata.js';
import { body_part } from './insight.js';
import { makeplural, vtense } from './objnam.js';
import { tele } from './teleport.js';
import { identify_pack, stackobj } from './invent.js';
import { impossible } from './hack.js';
import { cansee } from './vision.js';
import { losexp } from './exper.js';
import { update_inventory } from './dig.js';
import { find_hell } from './dungeon.js';
import { schedule_goto, UTOTYPE_NONE, dropy } from './do.js';
import { msummon } from './minion.js';
import { SPE_REMOVE_CURSE, SPBOOK_CLASS, EGG } from './objects.js';
import { polyself, egg_type_from_parent } from './polyself.js';
import { PM_GIANT_EEL, PM_ELECTRIC_EEL } from './monsters.js';
import { mksobj, weight, set_corpsenm } from './mkobj.js';
import { observe_object } from './o_init.js';
import { morehungry } from './eat.js';
import { A_WIS, TT_BEARTRAP, FOOT, TT_PIT, SPIKED_PIT, KILLED_BY, A_STR, TT_WEB, TT_INFLOOR, TT_BURIEDBALL } from './const.js';
import { Half_physical_damage,
         Slimed, Fire_resistance } from './youprop.js';
import { burn_away_slime } from './potion.js';
import { d } from './rng.js';
import { altar_wrath } from './pray.js';
import { likes_lava } from './mondata.js';
import { atoi } from './hacklib.js';
import { remove_worn_item } from './steal.js';
import { delobj } from './invent.js';

/* C ref: mondata.h macros used here */
const lays_eggs = (ptr) => (ptr.mflags1 & M1_OVIPAROUS) !== 0;
const eggs_in_water = (ptr) => (lays_eggs(ptr) && ptr.mlet === S_EEL && is_swimmer(ptr));
/* C ref: youprop.h Levitation, Flying, Underwater, Cold_resistance */
const Underwater = () => !!game.u.uinwater;
const Upolyd = () => (game.u.mtimedone !== 0);

// C ref: sit.c dosit() -- #sit command
export async function dosit() {
    const sit_message = (what) => `sit on the ${what}.`;
    const u = game.u;
    const youmonst = game.youmonst;
    const trap = t_at(u.ux, u.uy);
    const typ = game.level.at(u.ux, u.uy).typ;

    if (u.usteed) {
        await You(`are already sitting on ${mon_nam(u.usteed)}.`);
        return ECMD_OK;
    }
    if (u.uundetected && is_hider(youmonst.data)
        && u.umonnum !== PM_TRAPPER) /* trapper can stay hidden on floor */
        u.uundetected = 0; /* no longer on the ceiling */

    if (!can_reach_floor(false)) {
        if (u.uswallow)
            await There("are no seats in here!");
        else if (Levitation())
            await You("tumble in place.");
        else
            await You("are sitting on air.");
        return ECMD_OK;
    } else if (u.ustuck && !sticks(youmonst.data)) {
        /* holding monster is next to hero rather than beneath, but
           hero is in no condition to actually sit at has/her own spot */
        if (humanoid(u.ustuck.data))
            await pline(`${Monnam(u.ustuck)} won't offer ${mhis(u.ustuck)} lap.`);
        else
            await pline(`${Monnam(u.ustuck)} has no lap.`);
        return ECMD_OK;
    } else if (is_pool(u.ux, u.uy) && !Underwater()) { /* water walking */
        return await in_water();
    } else if (Upolyd() && u.umonnum === PM_GREMLIN
               && (typ === FOUNTAIN || is_pool(u.ux, u.uy))) {
        return await in_water();
    }

    if (OBJ_AT(u.ux, u.uy)
        /* ensure we're not standing on the precipice */
        && !(uteetering_at_seen_pit(trap) || uescaped_shaft(trap))) {
        const obj = vobj_at(u.ux, u.uy); /* svl.level.objects[u.ux][u.uy] */

        if (youmonst.data.mlet === S_DRAGON && obj.oclass === COIN_CLASS) {
            await You(`coil up around your ${
                (obj.quan + money_cnt(game.invent) < u.ulevel * 1000)
                ? "meager " : ""}hoard.`);
        } else if (obj.otyp === TOWEL) {
            await pline("It's probably not a good time for a picnic...");
        } else {
            if (slithy(youmonst.data))
                await You(`coil up around ${the(xname(obj))}.`);
            else
                await You(`sit on ${the(xname(obj))}.`);
            if (obj.otyp === CORPSE && amorphous(mons[obj.corpsenm]))
                await pline("It's squishy...");
            else if (obj.otyp === CREAM_PIE) {
                if (!Deaf()) {
                    /* Soundeffect(se_squelch, 30) */
                    await pline("Squelch!");
                }
                await useupf(obj, obj.quan);
            } else if (!(Is_box(obj)
                       || objects[obj.otyp].oc_material === CLOTH))
                await pline("It's not very comfortable...");
        }
    } else if (trap || (u.utrap && (u.utraptype >= TT_LAVA))) {
        if (u.utrap) {
            await exercise(A_WIS, false);
            if (u.utraptype === TT_BEARTRAP) {
                await You_cant(`sit down with your ${body_part(FOOT)} in the bear trap.`);
                u.utrap++;
            } else if (u.utraptype === TT_PIT) {
                if (trap && trap.ttyp === SPIKED_PIT) {
                    await You("sit down on a spike.  Ouch!");
                    await losehp(Half_physical_damage() ? rn2(2) : 1,
                                 "sitting on an iron spike", KILLED_BY);
                    await exercise(A_STR, false);
                } else
                    await You("sit down in the pit.");
                u.utrap += rn2(5);
            } else if (u.utraptype === TT_WEB) {
                await You("sit in the spider web and get entangled further!");
                u.utrap += rn1(10, 5);
            } else if (u.utraptype === TT_LAVA) {
                /* Must have fire resistance or they'd be dead already */
                await You(`sit in the ${hliquid("lava")}!`);
                if (Slimed())
                    await burn_away_slime();
                u.utrap += rnd(4);
                await losehp(d(2, 10), "sitting in lava", KILLED_BY);
            } else if (u.utraptype === TT_INFLOOR || u.utraptype === TT_BURIEDBALL) {
                await You_cant("maneuver to sit!");
                u.utrap++;
            }
        } else {
            /* when flying, "you land" might need some refinement; it sounds
               as if you're staying on the ground but you will immediately
               take off again unless you become stuck in a holding trap */
            await You(`${Flying() ? "land" : "sit down"}.`);
            await dotrap(trap, VIASITTING);
        }
    } else if ((Underwater() || Is_waterlevel(u.uz))
               && !eggs_in_water(youmonst.data)) {
        if (Is_waterlevel(u.uz))
            await There("are no cushions floating nearby.");
        else
            await You("sit down on the muddy bottom.");
    } else if (is_pool(u.ux, u.uy) && !eggs_in_water(youmonst.data)) {
        return await in_water();
    } else if (IS_SINK(typ)) {
        await You(sit_message("sink")); /* defsyms[S_sink].explanation */
        await Your(`${humanoid(youmonst.data) ? "rump" : "underside"} gets wet.`);
    } else if (IS_ALTAR(typ)) {
        await You(sit_message("altar")); /* defsyms[S_altar].explanation */
        await altar_wrath(u.ux, u.uy);
    } else if (IS_GRAVE(typ)) {
        await You(sit_message("grave")); /* defsyms[S_grave].explanation */
    } else if (typ === STAIRS) {
        await You(sit_message("stairs"));
    } else if (typ === LADDER) {
        await You(sit_message("ladder"));
    } else if (is_lava(u.ux, u.uy)) {
        /* must be WWalking */
        await You(sit_message(hliquid("lava")));
        await burn_away_slime();
        if (likes_lava(youmonst.data)) {
            await pline_The(`${hliquid("lava")} feels warm.`);
            return ECMD_TIME;
        }
        await pline_The(`${hliquid("lava")} burns you!`);
        await losehp(d(Fire_resistance() ? 2 : 10, 10), "sitting on lava", KILLED_BY);
    } else if (is_ice(u.ux, u.uy)) {
        await You(sit_message("ice")); /* defsyms[S_ice].explanation */
        if (!Cold_resistance())
            await pline_The("ice feels cold.");
    } else if (typ === DRAWBRIDGE_DOWN) {
        await You(sit_message("drawbridge"));
    } else if (IS_THRONE(typ)) {
        await You(sit_message("opulent throne")); /* defsyms[S_throne].explanation */
        await throne_sit_effect();
    } else if (lays_eggs(youmonst.data)) {
        return await lay_an_egg();
    } else {
        await pline(`Having fun sitting on the ${surface(u.ux, u.uy)}?`);
    }
    return ECMD_TIME;
}

// C ref: sit.c dosit() in_water: label
async function in_water() {
    const u = game.u;

    await You(`sit in the ${hliquid("water")}.`);
    if (Upolyd() && u.umonnum === PM_GREMLIN) {
        if (await split_mon(game.youmonst, null)) {
            if (game.level.at(u.ux, u.uy).typ === FOUNTAIN)
                await dryup(u.ux, u.uy, true);
        }
        /* splitting--or failing to do so--protects gear from the water */
    } else {
        if (!rn2(10) && game.uarm)
            await water_damage(game.uarm, "armor", true);
        if (!rn2(10) && game.uarmf && game.uarmf.otyp !== WATER_WALKING_BOOTS)
            await water_damage(game.uarm, "armor", true);
    }
    return ECMD_TIME;
}

/* C ref: color.h NH_BLACK */
const NH_BLACK = "black";

// C ref: sit.c rndcurse()
/* curse a few inventory items at random! */
export async function rndcurse() {
    let nobj = 0;
    let cnt, onum;
    let otmp;
    const mal_aura = (s) => `feel a malignant aura surround ${s}.`;

    if (u_wield_art(ART_MAGICBANE) && rn2(20)) {
        await You(mal_aura("the magic-absorbing blade"));
        return;
    }

    if (Antimagic()) {
        await shieldeff(game.u.ux, game.u.uy);
    }

    await You(mal_aura("you"));

    for (otmp = game.invent; otmp; otmp = otmp.nobj) {
        /* gold isn't subject to being cursed or blessed */
        if (otmp.oclass === COIN_CLASS)
            continue;
        nobj++;
    }
    cnt = rnd(Math.trunc(6 / ((Antimagic() ? 1 : 0)
                              + (Half_spell_damage() ? 1 : 0) + 1)));
    if (nobj) {
        for (; cnt > 0; cnt--) {
            onum = rnd(nobj);
            for (otmp = game.invent; otmp; otmp = otmp.nobj) {
                /* as above */
                if (otmp.oclass === COIN_CLASS)
                    continue;
                if (--onum === 0)
                    break; /* found the target */
            }
            /* the !otmp case should never happen; picking an already
               cursed item happens--avoid "resists" message in that case */
            if (!otmp || otmp.cursed)
                continue; /* next target */

            if (otmp.oartifact && spec_ability(otmp, SPFX_INTEL)
                && rn2(10) < 8) {
                await pline(`${Tobjnam(otmp, "resist")}!`);
                continue;
            }

            if (otmp.blessed)
                unbless(otmp);
            else
                await curse_async(otmp);
        }
        /* update_inventory(): no perm_invent window */
    }

    /* treat steed's saddle as extended part of hero's inventory */
    if (game.u.usteed && !rn2(4)
        && (otmp = which_armor(game.u.usteed, W_SADDLE)) && !otmp.cursed) {
        /* skip if already cursed */
        if (otmp.blessed)
            unbless(otmp);
        else
            await curse_async(otmp);
        if (!Blind()) {
            await pline(`${Yobjnam2(otmp, "glow")} ${
                hcolor(otmp.cursed ? NH_BLACK : "brown")}.`);
            otmp.bknown = Hallucination() ? 0 : 1; /* bypass set_bknown() */
        } else {
            otmp.bknown = 0; /* bypass set_bknown() */
        }
    }
}

// C ref: sit.c attrcurse()
/* remove a random INTRINSIC ability from hero.
   returns the intrinsic property which was removed,
   or 0 if nothing was removed. */
export async function attrcurse() {
    const u = game.u;
    const P = u.uprops;
    let ret = 0;
    /* the C switch falls through from case n to case n+1 until a held
       intrinsic is found */
    const step = async (n) => {
        switch (n) {
        case 1:
            if (P[C.FIRE_RES].intrinsic & C.INTRINSIC) {
                P[C.FIRE_RES].intrinsic &= ~C.INTRINSIC;
                await You_feel("warmer.");
                return C.FIRE_RES;
            }
            return 0;
        case 2:
            if (P[C.TELEPORT].intrinsic & C.INTRINSIC) {
                P[C.TELEPORT].intrinsic &= ~C.INTRINSIC;
                await You_feel("less jumpy.");
                return C.TELEPORT;
            }
            return 0;
        case 3:
            if (P[C.POISON_RES].intrinsic & C.INTRINSIC) {
                P[C.POISON_RES].intrinsic &= ~C.INTRINSIC;
                await You_feel("a little sick!");
                return C.POISON_RES;
            }
            return 0;
        case 4:
            if (P[C.TELEPAT].intrinsic & C.INTRINSIC) {
                P[C.TELEPAT].intrinsic &= ~C.INTRINSIC;
                if (Blind() && !(P[C.TELEPAT].intrinsic || P[C.TELEPAT].extrinsic))
                    see_monsters(); /* Can't sense mons anymore! */
                await Your("senses fail!");
                return C.TELEPAT;
            }
            return 0;
        case 5:
            if (P[C.COLD_RES].intrinsic & C.INTRINSIC) {
                P[C.COLD_RES].intrinsic &= ~C.INTRINSIC;
                await You_feel("cooler.");
                return C.COLD_RES;
            }
            return 0;
        case 6:
            if (P[C.INVIS].intrinsic & C.INTRINSIC) {
                P[C.INVIS].intrinsic &= ~C.INTRINSIC;
                await You_feel("paranoid.");
                return C.INVIS;
            }
            return 0;
        case 7:
            if (P[C.SEE_INVIS].intrinsic & C.INTRINSIC) {
                P[C.SEE_INVIS].intrinsic &= ~C.INTRINSIC;
                if (!((P[C.SEE_INVIS].intrinsic || P[C.SEE_INVIS].extrinsic)
                      && !P[C.SEE_INVIS].blocked)) { /* !See_invisible */
                    set_mimic_blocking();
                    see_monsters();
                    /* might not be able to see self anymore */
                    newsym(u.ux, u.uy);
                }
                await You(`${Hallucination() ? "tawt you taw a puttie tat"
                                             : "thought you saw something"}!`);
                return C.SEE_INVIS;
            }
            return 0;
        case 8:
            if (P[C.FAST].intrinsic & C.INTRINSIC) {
                P[C.FAST].intrinsic &= ~C.INTRINSIC;
                await You_feel("slower.");
                return C.FAST;
            }
            return 0;
        case 9:
            if (P[C.STEALTH].intrinsic & C.INTRINSIC) {
                P[C.STEALTH].intrinsic &= ~C.INTRINSIC;
                await You_feel("clumsy.");
                return C.STEALTH;
            }
            return 0;
        case 10:
            /* intrinsic protection is just disabled, not set back to 0 */
            if (P[C.PROTECTION].intrinsic & C.INTRINSIC) {
                P[C.PROTECTION].intrinsic &= ~C.INTRINSIC;
                await You_feel("vulnerable.");
                return C.PROTECTION;
            }
            return 0;
        case 11:
            if (P[C.AGGRAVATE_MONSTER].intrinsic & C.INTRINSIC) {
                P[C.AGGRAVATE_MONSTER].intrinsic &= ~C.INTRINSIC;
                await You_feel("less attractive.");
                return C.AGGRAVATE_MONSTER;
            }
            return 0;
        default:
            return 0;
        }
    };

    for (let n = rnd(11); n <= 11 && !ret; n++)
        ret = await step(n);
    return ret;
}

// C ref: sit.c throne_sit_effect()
async function throne_sit_effect() {
    const u = game.u;

    let tx = u.ux, ty = u.uy;

    let special_throne = !!In_V_tower(u.uz);

    if (rnd(6) > 4) { /* [why so convoluted? it's the same as '!rn2(3)'] */
        let effect = rnd(13);

        if (game.flags.debug && !game.iflags.debug_fuzzer) {
            let buf = '';
            let which;


            buf = await tty_getlin("Throne sit effect (1..13) [0=random]");
            if (buf[0] === '\x1b') {
                await pline(`${Never_mind}`);
                return; /* caller will still cause a move to elapse */
            }
            which = atoi(buf);
            if (which >= 1 && which <= 13)
                effect = which;
        }

        if (special_throne) {
            await special_throne_effect(effect);
            return;
        }

        switch (effect) {
        case 1:
            {
                let aidx = rn2(A_MAX), aamt = -rn1(4, 3); /* PRNG args in order */
                await adjattrib(aidx, aamt, false);
            }
            await losehp(rnd(10), "cursed throne", KILLED_BY_AN);
            break;
        case 2:
            await adjattrib(rn2(A_MAX), 1, false);
            break;
        case 3:
            await pline(`A${(Shock_resistance()) ? "n" : " massive"} electric shock shoots through your body!`);
            await losehp(Shock_resistance() ? rnd(6) : rnd(30), "electric chair",
                   KILLED_BY_AN);
            exercise(A_CON, false);
            break;
        case 4:
            await You_feel("much, much better!");
            if (Upolyd()) {
                if (u.mh >= (u.mhmax - 5))
                    u.mhmax += 4;
                u.mh = u.mhmax;
            }
            if (u.uhp >= (u.uhpmax - 5)) {
                u.uhpmax += 4;
                if (u.uhpmax > u.uhppeak)
                    u.uhppeak = u.uhpmax;
            }
            u.uhp = u.uhpmax;
            u.ucreamed = 0;
            await make_blinded(0, true);
            await make_sick(0, null, false, SICK_ALL);
            await heal_legs(0);
            game.disp_botl = true;
            break;
        case 5:
            await take_gold();
            break;
        case 6:
            if (u.uluck + rn2(5) < 0) {
                await You_feel("your luck is changing.");
                change_luck(1);
            } else
                await makewish();
            break;
        case 7:
            {
                let cnt = rnd(10);

                /* Magical voice not affected by deafness */
                await pline("A voice echoes:");
                
                await verbalize(`Thine audience hath been summoned, ${game.flags.female ? "Dame" : "Sire"}!`);
                while (cnt--)
                    makemon(courtmon(), tx, ty, NO_MM_FLAGS);
                break;
            }
        case 8:
            /* Magical voice not affected by deafness */
            await pline("A voice echoes:");
            
            await verbalize(`By thine Imperious order, ${game.flags.female ? "Dame" : "Sire"}...`);
            await do_genocide(5); /* REALLY|ONTHRONE, see do_genocide() */
            break;
        case 9:
            /* Magical voice not affected by deafness */
            await pline("A voice echoes:");
            
            await verbalize("A curse upon thee for sitting upon this most holy throne!");
            if (Luck() > 0) {
                await make_blinded(BlindedTimeout() + rn1(100, 250), true);
                change_luck((Luck() > 1) ? -rnd(2) : -1);
            } else
                await rndcurse();
            break;
        case 10:
            if (Luck() < 0 || (HSee_invisible() & INTRINSIC)) {
                if (game.level.flags.nommap) {
                    await pline("A terrible drone fills your head!");
                    await make_confused((HConfusion() & TIMEOUT) + rnd(30),
                                  false);
                } else {
                    await pline("An image forms in your mind.");
                    await do_mapping();
                }
            } else {
                /* avoid "vision clears" if hero can't see */
                if (!Blind()) {
                    await Your("vision becomes clear.");
                } else {
                    let num_of_eyes = eyecount(game.youmonst.data);
                    let eye = body_part(EYE);

                    /* note: 1 eye case won't actually happen--can't
                       sit on throne when poly'd into always-levitating
                       floating eye and can't polymorph into Cyclops */
                    switch (num_of_eyes) { /* 2, 1, or 0 */
                    default:
                    case 2: /* more than 1 eye */
                        eye = makeplural(eye);
                        /*FALLTHROUGH*/
                        /*FALLTHRU*/
                    case 1: /* one eye (Cyclops, floating eye) */
                        await Your(`${eye} ${vtense(eye, "tingle")}...`);
                        break;
                    case 0: /* no eyes */
                        await You(`have a very strange feeling in your ${body_part(HEAD)}.`);
                        break;
                    }
                }
                uprop(SEE_INVIS).intrinsic |= FROMOUTSIDE;
                newsym(u.ux, u.uy);
            }
            break;
        case 11:
            if (Luck() < 0) {
                await You_feel("threatened.");
                aggravate();
            } else {
                await You_feel("a wrenching sensation.");
                await tele(); /* teleport him */
            }
            break;
        case 12:
            await You("are granted an insight!");
            if (game.invent) {
                /* rn2(5) agrees w/seffects() */
                await identify_pack(rn2(5), false);
            }
            break;
        case 13:
            await Your("mind turns into a pretzel!");
            await make_confused((HConfusion() & TIMEOUT) + rn1(7, 16),
                          false);
            break;
        default:
            impossible("throne effect");
            break;
        }
    } else {
        if (is_prince(game.youmonst.data) || u.uevent.uhand_of_elbereth)
            await You_feel("very comfortable here.");
        else
            await You_feel("somehow out of place...");
    }

    /* 5.0: when the random chance for removal is hit, ask for confirmation
       if in wizard mode, and remove the throne even if hero was teleported
       away from it.  [This used to remove a throne at hero's current
       location if there happened to be one, so for the teleport case that
       only happened when teleporting back to the same point where hero
       started from.]  "Analyzing a throne" doesn't really make any sense
       but if the answer is yes than it will vanish in a puff of logic. */
    if (!special_throne &&
        !rn2(3) && (!game.flags.debug || await tty_yn_function("Analyze throne?", "yn", 'n') === 'y')) {
        game.level.at(tx, ty).typ = ROOM, game.level.at(tx, ty).flags = 0;
        map_background(tx, ty, false);
        newsym_force(tx, ty);
        /* "[God] promptly vanishes in a puff of logic" is from
           Douglas Adams' _The_Hitchhiker's_Guide_to_the_Galaxy_. */
        await pline_The(`throne ${cansee(tx, ty) ? "vanishes" : "has vanished"} in a puff of logic.`);
    }
}

// C ref: sit.c special_throne_effect()
async function special_throne_effect(effect) {
    const u = game.u;

    let tx = u.ux, ty = u.uy;

    switch (effect) {
    case 1:
    case 2:
    case 3:
    case 4:
        /* 4 chances of a wish, but then the throne disappears.

           This is the only way the throne can disappear from sitting
           on it, so if you sit on it enough (enduring the negative
           effects) you are guaranteed an eventual wish. */
        await makewish();
        game.level.at(tx, ty).typ = ROOM, game.level.at(tx, ty).flags = 0;
        map_background(tx, ty, false);
        newsym_force(tx, ty);
        await pline_The("throne disintegrates, having spent its power.");
        break;
    case 5:
        /* permanent level drain */
        await pline("Sitting on the throne was a terrible experience.");
        if (!Drain_resistance()) {
            await losexp("a bad experience sitting on a throne");
            if (u.ulevelmax > u.ulevel)
                u.ulevelmax -= 1;
        }
        break;
    case 6:
    {
        /* grease hands and inventory

           Same rules for which items can be affected as grease_ok in apply.c */
        let otmp;

        await pline("A greasy liquid sprays all over you!");
        for (otmp = game.invent; otmp; otmp = otmp.nobj)
            if (otmp.oclass !== COIN_CLASS)
                otmp.greased = 1;
        make_glib(rn1(101, 100));
        update_inventory();
        break;
    }
    case 7:
        /* lose an intrinsic */
        await attrcurse();
        await pline_The("throne somehow seems to be amused.");
        break;
    case 8:
    {
        /* level teleport to Vibrating Square level */
        const vs_level = {};
        find_hell(vs_level);
        vs_level.dlevel = game.dungeons[vs_level.dnum].num_dunlevs - 1;
        if (u.uhave.amulet)
            await You_feel("extremely disoriented for a moment.");
        else
            schedule_goto(
                vs_level, UTOTYPE_NONE, null,
                "You feel extremely out of place.");
        break;
    }
    case 9:
    {
        /* summon demons; a NULL argument to msummon summons demons as
           though they were summoned by the Wizard of Yendor */
        await pline_The("throne seeems to be calling for help!");
        await msummon(null);
        await msummon(null);
        await msummon(null);
        break;
    }
    case 10:
    {
        /* confused blessed remove curse effect */
        let fake_spellbook;
        let save_confusion = HConfusion();

        fake_spellbook = {};
        fake_spellbook.otyp = SPE_REMOVE_CURSE;
        fake_spellbook.oclass = SPBOOK_CLASS;
        fake_spellbook.blessed = 1;
        uprop(CONFUSION).intrinsic = 1;
        await seffects(fake_spellbook);
        uprop(CONFUSION).intrinsic = save_confusion;
        break;
    }
    case 11:
        /* polymorph effect (not blocked by magic resistance, but other things
           that protect from polymorphs work) */
        if (is_vampire(game.youmonst.data)) {
            await You_feel("unworthy.");
        } else {
            await pline("This throne was not meant for those such as you!");
            await You_feel("a change coming over you.");
            await polyself(POLY_NOFLAGS);
        }
        break;
    case 12:
        /* acid damage */
        await pline("The throne is covered in acid!");
        await losehp(Acid_resistance() ? rnd(16) : rnd(80), "acidic chair",
               KILLED_BY_AN);
        exercise(A_CON, false);
        break;
    case 13:
    {
        /* ability shuffle */
        let ability;
        await pline("As you sit on the throne, your body and mind start to warp.");
        for (ability = 0; ability < A_MAX; ++ability) {
            await adjattrib(ability, rn2(5) - 2, -1);
        }
        break;
    }
    }
}

// C ref: sit.c lay_an_egg()
async function lay_an_egg() {
    const u = game.u;

    let uegg;

    if (!game.flags.female) {
        await pline(`${Hallucination() ? "You may think you are a platypus, but a male still" : "Males"} can't lay eggs!`);
        return ECMD_OK;
    } else if (u.uhunger < objects[EGG].oc_nutrition) {
        await You("don't have enough energy to lay an egg.");
        return ECMD_OK;
    } else if (eggs_in_water(game.youmonst.data)) {
        if (!(Underwater() || Is_waterlevel(u.uz))) {
            await pline("A splash tetra you are not.");
            return ECMD_OK;
        }
        if (Upolyd()
            && (game.youmonst.data === mons[PM_GIANT_EEL]
                || game.youmonst.data === mons[PM_ELECTRIC_EEL])) {
            await You("yearn for the Sargasso Sea.");
            return ECMD_OK;
        }
    }
    uegg = mksobj(EGG, false, false);
    uegg.spe = 1;
    uegg.quan = 1;
    uegg.owt = weight(uegg);
    /* this sets hatch timers if appropriate */
    set_corpsenm(uegg, egg_type_from_parent(u.umonnum, false));
    uegg.known = 1;
    observe_object(uegg);
    await You(`${eggs_in_water(game.youmonst.data) ? "spawn" : "lay"} an egg.`);
    await dropy(uegg);
    stackobj(uegg);
    await morehungry(objects[EGG].oc_nutrition);
    return ECMD_TIME;
}

// C ref: sit.c take_gold()
export async function take_gold() {
    let otmp, nobj;
    let lost_money = 0;

    for (otmp = game.invent; otmp; otmp = nobj) {
        nobj = otmp.nobj;
        if (otmp.oclass === COIN_CLASS) {
            lost_money = 1;
            await remove_worn_item(otmp, false);
            delobj(otmp);
        }
    }
    if (!lost_money) {
        await You_feel("a strange sensation.");
    } else {
        await You("notice you have no gold!");
        game.disp_botl = true;
    }
}
