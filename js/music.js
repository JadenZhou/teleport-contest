// music.js -- port of NetHack 5.0 music.c: playing musical instruments
// (do_play_instrument(), do_improvisation() and the effects they need).

import { game } from './gstate.js';
import { rn2, rnd, rn1 } from './rng.js';
import { pline, You, You_feel, You_cant } from './display.js';
import { yname, Tobjnam, Yname2, an } from './objnam.js';
import { thesimpleoname } from './iactions.js';
import { exercise } from './attrib.js';
import { incr_itimeout } from './potion.js';
import { resist } from './zap.js';
import { onscary, monflee } from './monmove.js';
import { dist2, mdistu } from './hacklib.js';
import { tty_yn_function } from './wintty.js';
import { ACURR } from './attrib.js';
import * as O from './objects.js';
import { objects, TOOL_CLASS } from './objects.js';
import { G_UNIQ, M1_MINDLESS, M1_BREATHLESS, M1_NOHEAD, MZ_SMALL, MS_SILENT,
    AD_COLD, AD_FIRE, S_SNAKE, S_NYMPH, mons, PM_GUARD, PM_ARCHEOLOGIST,
         MS_BUZZ, S_EEL } from './monsters.js';
import { STUNNED, CONFUSION, DEAF, STRANGLED, UNCHANGING, STRAT_WAITMASK,
    KILLED_BY, BZ_OFS_AD, ROWNO, COLNO, Is_stronghold, isok, ACH_TUNE, DRAWBRIDGE_DOWN, PIT, u_at, ROOM, ARTICLE_THE,
    has_mgivenname, SUPPRESS_SADDLE, XKILL_NOMSG, TT_BURIEDBALL, TT_PIT, NO_KILLER_PREFIX, Role_if, Upolyd, is_pit,
    M_AP_TYPE, M_AP_NOTHING, M_AP_MONSTER, FOUNTAIN, SINK, ALTAR, AM_SANCTUM, Amask2align, AM_MASK, GRAVE, THRONE,
    SCORR, CORR, SDOOR, DOOR, D_NODOOR, SHOPBASE, Is_astralevel, In_endgame, Is_sanctum, In_sokoban, In_V_tower,
         NOTELL, A_DEX, A_WIS, ECMD_OK, ECMD_TIME, Never_mind } from './const.js';
import {
    Stunned, Confusion, Deaf, Strangled, Unchanging, Underwater, Hallucination
} from './youprop.js';
import { consume_obj_charge as consume_obj_charge_mu } from './apply.js';
import { sleep_monst as sleep_monst_mu } from './trap.js';
import { slept_monst as slept_monst_mu } from './mhitm.js';
import { tamedog as tamedog_mu } from './dog.js';
import { d as d_mu } from './rng.js';
import { NOTELL as NOTELL_MU } from './const.js';
import { mindless, unique_corpstat, can_blow } from './mondata.js';
import { getdir } from './cmd.js';
import { uhim } from './mhitu.js';
import { makeknown } from './o_init.js';
import { record_achievement, align_str } from './insight.js';
import { close_drawbridge, open_drawbridge } from './dbridge.js';
import { DEADMONSTER, xkilled, wakeup, seemimic } from './mon.js';
import { a_monnam, Monnam, x_monnam, mon_nam, Amonnam } from './do_name.js';
import { m_at, sobj_at } from './makemon.js';
import { cansee, unblock_point, recalc_block_point } from './vision.js';
import { obj_extract_self } from './mkobj.js';
import { flooreffects } from './do.js';
import { fillholetyp, liquid_flow } from './dig.js';
import { set_levltyp } from './mkmaze.js';
import { ceiling_hider } from './engrave.js';
import { altarmask_at, desecrate_altar } from './pray.js';
import { cvt_sdoor_to_door } from './detect.js';
import { in_rooms } from './hack.js';
import { add_damage } from './shk.js';
import { rnl } from './rng.js';
import { pline_The, You_hear, canseemon, newsym, Norep, Your } from './display.js';
import { xname } from './objnam.js';
import { the } from './iactions.js';
import { zapyourself, flash_str, ubuzz, find_drawbridge } from './zap.js';
import { mungspaces, plur } from './hacklib.js';
import { tty_getlin } from './wintty.js';
import { BOULDER } from './objects.js';
import { Blind, Levitation, Flying, Fumbling } from './youprop.js';
import { losehp, maketrap, t_at, mselftouch, reset_utrap, set_utrap, Maybe_Half_Phys, selftouch } from './trap.js';
import { is_mercenary, is_flyer, is_clinger, humanoid, slithy, nolimbs } from './mondata.js';

// C ref: music.c awaken_scare()
/* wake up monster, possibly scare it */
async function awaken_scare(mtmp, scary) {
    mtmp.msleeping = 0;
    mtmp.mcanmove = 1;
    mtmp.mfrozen = 0;
    /* may scare some monsters -- waiting monsters excluded */
    if (!unique_corpstat(mtmp.data)
        && (mtmp.mstrategy & STRAT_WAITMASK) !== 0)
        mtmp.mstrategy &= ~STRAT_WAITMASK;
    else if (scary
             && !mindless(mtmp.data)
             && !resist(mtmp, TOOL_CLASS, 0, NOTELL)
             /* some monsters are immune */
             && onscary(0, 0, mtmp))
        await monflee(mtmp, 0, false, true);
}

// C ref: music.c awaken_monsters()
/*
 * Wake every monster in range...
 */
async function awaken_monsters(distance) {
    let distm;

    for (let mtmp = game.fmon; mtmp; mtmp = mtmp.nmon) {
        if (mtmp.mhp < 1) /* DEADMONSTER(mtmp) */
            continue;
        if ((distm = mdistu(mtmp)) < distance)
            await awaken_scare(mtmp, (distm < Math.trunc(distance / 3)));
    }
}

const beats = [
    "stepper", "one drop", "slow two", "triple stroke roll",
    "double shuffle", "half-time shuffle", "second line", "train"
];

const PLAY_NORMAL = 0x00;
const PLAY_STUNNED = 0x01;
const PLAY_CONFUSED = 0x02;
const PLAY_HALLU = 0x04;

// C ref: music.c do_improvisation()
/*
 * The player is trying to extract something from his/her instrument.
 */
async function do_improvisation(instr) {
    const u = game.u;
    let mode, do_spec = !(Stunned() || Confusion()) ? 1 : 0;
    let mundane = false;
    const same_old_song = { val: false };
    let itmp_otyp = instr.otyp;

    /* if won't yield special effect, make sound of mundane counterpart */
    if (!do_spec || (instr.spe || 0) <= 0)
        while (objects[itmp_otyp].oc_magic) {
            itmp_otyp -= 1;
            mundane = true;
        }

    mode = PLAY_NORMAL;
    if (Stunned())
        mode |= PLAY_STUNNED;
    if (Confusion())
        mode |= PLAY_CONFUSED;
    if (Hallucination())
        mode |= PLAY_HALLU;

    if (!rn2(2)) {
        /*
         * TEMPORARY?  for multiple impairments, don't always
         * give the generic "it's far from music" message.
         */
        /* remove if STUNNED+CONFUSED ever gets its own message below */
        if (mode === (PLAY_STUNNED | PLAY_CONFUSED))
            mode = !rn2(2) ? PLAY_STUNNED : PLAY_CONFUSED;
        /* likewise for stunned and/or confused combined with hallucination */
        if (mode & PLAY_HALLU)
            mode = PLAY_HALLU;
    }

    /* 3.6.3: most of these gave "You produce <blah>" and then many of
       the instrument-specific messages below which immediately follow
       also gave "You produce <something>."  That looked strange so we
       now use a different verb here */
    switch (mode) {
    case PLAY_NORMAL:
        await You(`start playing ${yname(instr)}.`);
        break;
    case PLAY_STUNNED:
        if (!Deaf())
            await You("radiate an obnoxious droning sound.");
        else
            await You_feel("a monotonous vibration.");
        break;
    case PLAY_CONFUSED:
        if (!Deaf())
            await You("generate a raucous noise.");
        else
            await You_feel("a jarring vibration.");
        break;
    case PLAY_HALLU:
        await You("disseminate a kaleidoscopic display of floating butterflies.");
        break;
    /* TODO? give some or all of these combinations their own feedback;
       hallucination ones should reference senses other than hearing... */
    default:
        await pline("What you perform is quite far from music...");
        break;
    }

    const improvisation = improvised_notes(same_old_song);
    void improvisation; /* Hero_playnotes(): sound only */

    switch (itmp_otyp) { /* note: itmp.otyp might differ from instr->otyp */
    case O.MAGIC_FLUTE: /* Make monster fall asleep */
        await consume_obj_charge_mu(instr, true);

        await You(`${!Deaf() ? "" : "seem to "}produce ${
            Hallucination() ? "piped" : "soft"}${
            same_old_song.val ? ", familiar" : ""} music.`);
        /* Hero_playnotes(obj_to_instr(&itmp), improvisation, 50): sound only */
        await put_monsters_to_sleep(u.ulevel * 5);
        await exercise(A_DEX, true);
        break;
    case O.WOODEN_FLUTE: /* May charm snakes */
        do_spec &= (rn2(ACURR(A_DEX)) + u.ulevel > 25) ? 1 : 0;
        if (!Deaf())
            await pline(`${Tobjnam(instr, do_spec ? "trill" : "toot")}${
                same_old_song.val ? " a familiar tune" : ""}.`);
        else
            await You_feel(`${yname(instr)} ${do_spec ? "trill" : "toot"}.`);
        if (do_spec)
            await charm_snakes(u.ulevel * 3);
        await exercise(A_DEX, true);
        break;
    case O.FIRE_HORN:  /* Idem wand of fire */
    case O.FROST_HORN: /* Idem wand of cold */
        await consume_obj_charge_mu(instr, true);

        if (!await getdir(null)) {
            await pline(`${Tobjnam(instr, "vibrate")}.`);
            break;
        } else if (!u.dx && !u.dy && !u.dz) {
            const damage = await zapyourself(instr, true);
            if (damage)
                await losehp(damage, `using a magical horn on ${uhim()}self`,
                             KILLED_BY); /* fire or frost damage */
        } else {
            const type = BZ_OFS_AD((instr.otyp === O.FROST_HORN) ? AD_COLD
                                                                 : AD_FIRE);

            if (!Blind())
                await pline(`A ${flash_str(type, false)} blasts out of the horn!`);
            game.current_wand = instr;
            await ubuzz(type, rn1(6, 6));
            game.current_wand = null;
        }
        makeknown(instr.otyp);
        break;
    case O.TOOLED_HORN: /* Awaken or scare monsters */
        if (!Deaf())
            await You(`produce a frightful, grave${
                same_old_song.val ? ", yet familiar," : ""} sound.`);
        else
            await You("blow into the horn.");
        await awaken_monsters(u.ulevel * 30);
        await exercise(A_WIS, false);
        break;
    case O.BUGLE: /* Awaken & attract soldiers */
        if (!Deaf())
            await You(`extract a loud${
                same_old_song.val ? ", familiar" : ""} noise from ${
                yname(instr)}.`);
        else
            await You("blow into the bugle.");
        await awaken_soldiers(game.youmonst);
        exercise(A_WIS, false);
        break;
    case O.MAGIC_HARP: /* Charm monsters */
        await consume_obj_charge_mu(instr, true);

        if (!Deaf())
            await pline(`${Tobjnam(instr, "produce")} very attractive${
                same_old_song.val ? " and familiar" : ""} music.`);
        else
            await You_feel("very soothing vibrations.");
        /* Hero_playnotes(obj_to_instr(&itmp), improvisation, 50): sound only */
        await charm_monsters(Math.trunc((u.ulevel - 1) / 3) + 1);
        await exercise(A_DEX, true);
        break;
    case O.WOODEN_HARP: /* May calm Nymph */
        do_spec &= (rn2(ACURR(A_DEX)) + u.ulevel > 25) ? 1 : 0;
        if (!Deaf())
            await pline(`${Yname2(instr)} ${
                (do_spec && same_old_song.val)
                    ? "produces a familiar, lilting melody"
                    : (do_spec) ? "produces a lilting melody"
                        : (same_old_song.val) ? "twangs a familiar tune"
                            : "twangs"}.`);
        else
            await You_feel("soothing vibrations.");
        if (do_spec)
            await calm_nymphs(u.ulevel * 3);
        await exercise(A_DEX, true);
        break;
    case O.DRUM_OF_EARTHQUAKE: /* create several pits */
        /* a drum of earthquake does not cause deafness
           while still magically functional, nor afterwards
           when it invokes the LEATHER_DRUM case instead and
           mundane is flagged */
        await consume_obj_charge_mu(instr, true);

        await You("produce a heavy, thunderous rolling!");
        await pline_The(`entire ${
            generic_lvl_desc()} is shaking around you!`);
        await do_earthquake(Math.trunc((u.ulevel - 1) / 3) + 1);
        /* shake up monsters in a much larger radius... */
        await awaken_monsters(ROWNO * COLNO);
        makeknown(O.DRUM_OF_EARTHQUAKE);
        break;
    case O.LEATHER_DRUM: /* Awaken monsters */
        if (!mundane) {
            if (!Deaf()) {
                await You(`beat a ${same_old_song.val ? "familiar " : ""}deafening row!`);
                incr_itimeout(DEAF, rn1(20, 30));
            } else {
                await You("pound on the drum.");
            }
            await exercise(A_WIS, false);
        } else {
            /* TODO maybe: sound effects for these riffs */
            const verb = rn2(2) ? "butcher" : rn2(2) ? "manage" : "pull off";
            await You(`${verb} ${an(beats[rn2(beats.length)])}.`);
        }
        await awaken_monsters(u.ulevel * (mundane ? 5 : 40));
        game.disp_botl = true;
        break;
    default:
        /* impossible("What a weird instrument (%d)!", instr->otyp) */
        return 0;
    }
    return 2; /* That takes time */
}

// C ref: music.c improvised_notes()
function improvised_notes(same_as_last_time) {
    const notes = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
    /* target buffer has to be in svc.context, otherwise saving game
     * between improvised recitals would not be able to maintain
     * the same_as_last_time context. */
    const ctx = game.context;
    if (ctx.jingle === undefined)
        ctx.jingle = '';

    /* You can change your tune, usually */
    if (!(Unchanging() && ctx.jingle !== '')) {
        const notecount = rnd(6 - 1); /* SIZE(svc.context.jingle) - 1: 1 - 5 */
        let jingle = '';

        for (let i = 0; i < notecount; ++i)
            jingle += notes[rn2(notes.length)]; /* ROLL_FROM(notes) */
        ctx.jingle = jingle;
        same_as_last_time.val = false;
    } else {
        same_as_last_time.val = true;
    }
    return ctx.jingle;
}

// C ref: music.c do_play_instrument()
/*
 * So you want music...
 */
export async function do_play_instrument(instr) {
    let c = 'y';

    if (Underwater()) {
        await You_cant("play music underwater!");
        return ECMD_OK;
    } else if ((instr.otyp === O.WOODEN_FLUTE || instr.otyp === O.MAGIC_FLUTE
                || instr.otyp === O.TOOLED_HORN || instr.otyp === O.FROST_HORN
                || instr.otyp === O.FIRE_HORN || instr.otyp === O.BUGLE)
               && !can_blow(game.youmonst)) {
        await You(`are incapable of playing ${thesimpleoname(instr)}.`);
        return ECMD_OK;
    }
    if (instr.otyp !== O.LEATHER_DRUM && instr.otyp !== O.DRUM_OF_EARTHQUAKE
        && !(Stunned() || Confusion() || Hallucination())) {
        c = await tty_yn_function("Improvise?", "ynq", 'q'); /* ynq() */
        if (c === 'q') {
            /* goto nevermind; */
            await pline(Never_mind);
            return ECMD_OK;
        }
    }

    if (c !== 'n')
        return (await do_improvisation(instr)) ? ECMD_TIME : ECMD_OK;

    return await play_tune(instr);
}

// C ref: music.c put_monsters_to_sleep()
/* Make monsters fall asleep.  Note that they may resist the spell. */
async function put_monsters_to_sleep(distance) {
    let mtmp;

    for (mtmp = game.fmon; mtmp; mtmp = mtmp.nmon) {
        if (mtmp.mhp < 1) /* DEADMONSTER(mtmp) */
            continue;
        if (mdistu(mtmp) < distance
            && await sleep_monst_mu(mtmp, d_mu(10, 10), TOOL_CLASS)) {
            mtmp.msleeping = 1; /* 10d10 turns + wake_nearby to rouse */
            await slept_monst_mu(mtmp);
        }
    }
}

// C ref: music.c charm_monsters()
/* Charm monsters in range.  Note that they may resist the spell. */
async function charm_monsters(distance) {
    let mtmp, mtmp2;

    if (game.u.uswallow)
        distance = 0; /* only u.ustuck will be affected (u.usteed is Null
                       * since hero gets forcibly dismounted when engulfed) */

    for (mtmp = game.fmon; mtmp; mtmp = mtmp2) {
        mtmp2 = mtmp.nmon;
        if (mtmp.mhp < 1) /* DEADMONSTER(mtmp) */
            continue;

        if (mdistu(mtmp) <= distance) {
            /* a shopkeeper can't be tamed but tamedog() pacifies an angry
               one; do that even if mtmp resists in order to behave the same
               as a non-cursed scroll of taming or spell of charm monster */
            if (!resist(mtmp, TOOL_CLASS, 0, NOTELL_MU) || mtmp.isshk)
                await tamedog_mu(mtmp, null, true);
        }
    }
}

// C ref: music.c do_play_instrument(), the part after "Improvise?" 'n':
/* playing a tune: the passtune, or Mastermind at the Castle drawbridge */
async function play_tune(instr) {
    const g = game, u = g.u;
    const nevermind = async () => {
        await pline(Never_mind);
        return ECMD_OK;
    };
    let c = 'n', buf;

    if (u.uevent.uheard_tune === 2)
        c = await tty_yn_function("Play the passtune?", "ynq", 'q');
    if (c === 'q') {
        return await nevermind();
    } else if (c === 'y') {
        buf = g.tune;
    } else {
        buf = await tty_getlin("What tune are you playing? [5 notes, A-G]");
        if (buf === null || buf[0] === '\x1b')
            return await nevermind();

        /* convert to uppercase and change any "H" to the expected "B" */
        buf = mungspaces(buf).toUpperCase().replaceAll('H', 'B');
    }

    await You(`${!Deaf() ? "extract a strange sound from " : "can feel "}${
        the(xname(instr))}${!Deaf() ? "!" : " emitting vibrations."}`);

    /* Check if there was the Stronghold drawbridge near
     * and if the tune conforms to what we're waiting for. */
    if (!Is_stronghold(u.uz))
        return ECMD_TIME;

    exercise(A_WIS, true); /* just for trying */
    const near = [];
    for (let y = u.uy - 1; y <= u.uy + 1; y++)
        for (let x = u.ux - 1; x <= u.ux + 1; x++)
            if (isok(x, y))
                near.push({ x, y });

    if (buf === g.tune) {
        /* Search for the drawbridge */
        for (const { x, y } of near) {
            const span = find_drawbridge(x, y);
            if (span) {
                /* tune now fully known */
                u.uevent.uheard_tune = 2;
                record_achievement(ACH_TUNE);
                if (g.level.at(span.x, span.y).typ === DRAWBRIDGE_DOWN)
                    await close_drawbridge(span.x, span.y);
                else
                    await open_drawbridge(span.x, span.y);
                return ECMD_TIME;
            }
        }
    } else if (!Deaf()) {
        if (!(u.uevent.uheard_tune >= 1))
            u.uevent.uheard_tune = 1;
        /* Okay, it wasn't the right tune, but perhaps
         * we can give the player some hints like in the
         * Mastermind game */
        if (near.some(({ x, y }) => find_drawbridge(x, y)))
            await mastermind_hint(buf);
    }
    return ECMD_TIME;
}

/* hear the drawbridge's tumblers and gears react to a wrong tune */
async function mastermind_hint(buf) {
    const tune = game.tune;
    const matched = [false, false, false, false, false];
    let tumblers = 0, gears = 0;

    for (let x = 0; x < buf.length && x < 5; x++) {
        if (buf[x] === tune[x]) {
            gears++;
            matched[x] = true;
        } else {
            for (let y = 0; y < 5; y++)
                if (!matched[y] && buf[x] === tune[y] && buf[y] !== tune[y]) {
                    tumblers++;
                    matched[y] = true;
                    break;
                }
        }
    }
    const clicks = `${tumblers} tumbler${plur(tumblers)} click`,
        turns = `${gears} gear${plur(gears)} turn`;
    if (tumblers) {
        await You_hear(gears ? `${clicks} and ${turns}.` : `${clicks}.`);
    } else if (gears) {
        await You_hear(`${turns}.`);
        /* could only get `gears == 5' by playing five
           correct notes followed by excess; otherwise,
           tune would have matched above */
        if (gears === 5) {
            game.u.uevent.uheard_tune = 2;
            record_achievement(ACH_TUNE);
        }
    }
}

// C ref: music.c charm_snakes()
async function charm_snakes(distance) {
    for (let mtmp = game.fmon; mtmp; mtmp = mtmp.nmon) {
        if (DEADMONSTER(mtmp) || mtmp.data.mlet !== S_SNAKE || !mtmp.mcanmove
            || mdistu(mtmp) >= distance)
            continue;
        const was_peaceful = mtmp.mpeaceful;
        mtmp.mpeaceful = 1;
        mtmp.mavenge = 0;
        mtmp.mstrategy &= ~STRAT_WAITMASK;
        const could_see_mon = canseemon(mtmp);
        mtmp.mundetected = 0;
        newsym(mtmp.mx, mtmp.my);
        if (canseemon(mtmp)) {
            if (!could_see_mon)
                await You(`notice ${
                    a_monnam(mtmp)}, swaying with the music.`);
            else
                await pline(`${Monnam(mtmp)
                    } freezes, then sways with the music${
                    was_peaceful ? "" : ", and now seems quieter"}.`);
        }
    }
}

// C ref: music.c calm_nymphs()
/* Calm nymphs in range. */
async function calm_nymphs(distance) {
    for (let mtmp = game.fmon; mtmp; mtmp = mtmp.nmon) {
        if (DEADMONSTER(mtmp) || mtmp.data.mlet !== S_NYMPH || !mtmp.mcanmove
            || mdistu(mtmp) >= distance)
            continue;
        mtmp.msleeping = 0;
        mtmp.mpeaceful = 1;
        mtmp.mavenge = 0;
        mtmp.mstrategy &= ~STRAT_WAITMASK;
        if (canseemon(mtmp))
            await pline(`${Monnam(mtmp)
                } listens cheerfully to the music, then seems quieter.`);
    }
}

// C ref: music.c awaken_soldiers()
/* Awake soldiers anywhere the level (and any nearby monster). */
export async function awaken_soldiers(bugler) { /* monster that played instrument */
    const by_hero = (bugler === game.youmonst);
    /* distance of affected non-soldier monsters to bugler */
    const distance = (by_hero ? game.u.ulevel : bugler.data.mlevel) * 30;

    for (let mtmp = game.fmon; mtmp; mtmp = mtmp.nmon) {
        if (DEADMONSTER(mtmp))
            continue;
        if (is_mercenary(mtmp.data) && mtmp.data !== mons[PM_GUARD]) {
            if (!mtmp.mtame)
                mtmp.mpeaceful = 0;
            mtmp.msleeping = mtmp.mfrozen = 0;
            mtmp.mcanmove = 1;
            mtmp.mstrategy &= ~STRAT_WAITMASK;
            if (canseemon(mtmp))
                await pline(`${Monnam(mtmp)} is now ready for battle!`);
            else if (!Deaf())
                await Norep(
                    "You hear the rattle of battle gear being readied.");
        } else {
            const distm = by_hero ? mdistu(mtmp)
                          : dist2(bugler.mx, bugler.my, mtmp.mx, mtmp.my);
            if (distm < distance)
                await awaken_scare(mtmp, distm < Math.trunc(distance / 3));
        }
    }
}

// C ref: music.c do_pit()
/* Try to make a pit. */
async function do_pit(x, y, tu_pit) {
    const g = game, u = g.u;
    let chasm = maketrap(x, y, PIT);
    if (!chasm)
        return; /* no pit if portal at that location */
    chasm.tseen = 1;

    const mtmp = m_at(x, y);
    const otmp = sobj_at(BOULDER, x, y);
    if (otmp) {
        if (cansee(x, y))
            await pline(`KADOOM!  The boulder falls into a chasm${
                u_at(x, y) ? " below you" : ""}!`);
        if (mtmp)
            mtmp.mtrapped = 0;
        obj_extract_self(otmp);
        await flooreffects(otmp, x, y, "");
        return;
    }

    /* Let liquid flow into the newly created chasm. */
    const filltype = fillholetyp(x, y, false);
    if (filltype !== ROOM) {
        set_levltyp(x, y, filltype);
        await liquid_flow(x, y, filltype, chasm, null);
        /* liquid_flow() deletes trap, might kill mtmp */
        if (!(chasm = t_at(x, y)))
            return;
    }

    /* We have to check whether monsters or hero falls into a
       new pit....  Note: if we get here, chasm is non-Null. */
    if (mtmp) {
        if (is_flyer(mtmp.data) || is_clinger(mtmp.data))
            return;
        const m_already_trapped = mtmp.mtrapped;

        mtmp.mtrapped = 1;
        if (!m_already_trapped) { /* suppress messages */
            if (cansee(x, y))
                await pline(`${Monnam(mtmp)} falls into a chasm!`);
            else if (humanoid(mtmp.data))
                await You_hear("a scream!");
        }
        /* Falling is okay for falling down
           within a pit from jostling too */
        await mselftouch(mtmp, "Falling, ", true);
        if (DEADMONSTER(mtmp))
            return;
        mtmp.mhp -= rnd(m_already_trapped ? 4 : 6);
        if (DEADMONSTER(mtmp)) {
            if (!cansee(x, y))
                await pline("It is destroyed!");
            else
                await You(`destroy ${mtmp.mtame
                    ? x_monnam(mtmp, ARTICLE_THE, "poor",
                               has_mgivenname(mtmp) ? SUPPRESS_SADDLE : 0,
                               false)
                    : mon_nam(mtmp)}!`);
            await xkilled(mtmp, XKILL_NOMSG);
        }
    } else if (u_at(x, y)) {
        if (u.utrap && u.utraptype === TT_BURIEDBALL) {
            /* Note:  the chain should break if a pit gets
               created at the buried ball's location, which
               is not necessarily here.  But if we don't do
               things this way, entering the new pit below
               will override current trap anyway, but too
               late to get Lev and Fly handling. */
            await Your("chain breaks!");
            await reset_utrap(true);
        }
        if (Levitation() || Flying() || is_clinger(g.youmonst.data)) {
            if (!tu_pit) { /* no pit here previously */
                await pline("A chasm opens up under you!");
                await You("don't fall in!");
            }
        } else if (!tu_pit || !u.utrap || u.utraptype !== TT_PIT) {
            /* no pit here previously, or you were
               not in it even if there was */
            await You("fall into a chasm!");
            set_utrap(rn1(6, 2), TT_PIT);
            await losehp(Maybe_Half_Phys(rnd(6)),
                         "fell into a chasm", NO_KILLER_PREFIX);
            await selftouch("Falling, you");
        } else {
            const ptr = g.youmonst.data;
            const keepfooting =
                !(Fumbling() && rn2(5))
                && (!rnl(Role_if(PM_ARCHEOLOGIST) ? 3 : 9)
                    || (ACURR(A_DEX) > 7 && !!rn2(5)));

            await You("are jostled around violently!");
            set_utrap(rn1(6, 2), TT_PIT);
            await losehp(Maybe_Half_Phys(rnd(keepfooting ? 2 : 4)),
                         "hurt in a chasm", NO_KILLER_PREFIX);
            if (keepfooting)
                exercise(A_DEX, true);
            else
                await selftouch((Upolyd() && (slithy(ptr) || nolimbs(ptr)))
                                ? "Shaken, you" : "Falling down, you");
        }
    } else {
        newsym(x, y);
    }
}

// C ref: music.c do_earthquake()
/* Generate earthquake :-) of desired force.
 * That is:  create random chasms (pits). */
async function do_earthquake(force) {
    const g = game, u = g.u;
    const trap_at_u = t_at(u.ux, u.uy);
    const tu_pit = !!trap_at_u && is_pit(trap_at_u.ttyp);
    const start_x = Math.max(u.ux - force * 2, 1),
        start_y = Math.max(u.uy - force * 2, 0),
        end_x = Math.min(u.ux + force * 2, COLNO - 1),
        end_y = Math.min(u.uy + force * 2, ROWNO - 1);

    for (let x = start_x; x <= end_x; x++)
        for (let y = start_y; y <= end_y; y++) {
            const mtmp = m_at(x, y);
            if (mtmp) {
                await wakeup(mtmp, true); /* peaceful monster will become hostile */
                if (mtmp.mundetected) {
                    mtmp.mundetected = 0;
                    newsym(x, y);
                    if (ceiling_hider(mtmp.data)) {
                        if (cansee(x, y))
                            await pline(`${Amonnam(mtmp)
                                } is shaken loose from the ceiling!`);
                        else if (!is_flyer(mtmp.data))
                            await You_hear("a thump.");
                    }
                }
                if (M_AP_TYPE(mtmp) !== M_AP_NOTHING
                    && M_AP_TYPE(mtmp) !== M_AP_MONSTER)
                    seemimic(mtmp);
            }
            if (!rn2(14 - force))
                await quake_spot(x, y, tu_pit);
        }
}

/* the earthquake hits <x,y>: do_earthquake()'s switch on the terrain */
async function quake_spot(x, y, tu_pit) {
    const loc = game.level.at(x, y);
    const falls = async (what, verb = "falls") => {
        if (cansee(x, y))
            await pline_The(`${what} ${verb} into a chasm.`);
    };

    switch (loc.typ) {
    case FOUNTAIN: /* make the fountain disappear */
        await falls("fountain");
        break;
    case SINK:
        await falls("kitchen sink");
        break;
    case ALTAR: {
        const amsk = altarmask_at(x, y);
        /* always preserve the high altars */
        if (amsk & AM_SANCTUM)
            return;
        const algn = Amask2align(amsk & AM_MASK);
        await falls(`${align_str(algn)} altar`);
        await desecrate_altar(false, algn);
        break;
    }
    case GRAVE:
        await falls("headstone", "topples");
        break;
    case THRONE:
        await falls("throne");
        break;
    case SCORR:
        loc.typ = CORR;
        unblock_point(x, y);
        if (cansee(x, y))
            await pline("A secret corridor is revealed.");
        break;
    case CORR:
    case ROOM:
        break;
    case SDOOR:
        cvt_sdoor_to_door(loc); /* .typ = DOOR */
        if (cansee(x, y))
            await pline("A secret door is revealed.");
        /*FALLTHRU*/
    case DOOR: /* make the door collapse */
        /* if already doorless, treat like room or corridor */
        if (loc.doormask === D_NODOOR)
            break;
        /* wasn't doorless, now it will be */
        loc.doormask = D_NODOOR;
        recalc_block_point(x, y);
        newsym(x, y); /* before pline */
        if (cansee(x, y))
            await pline_The("door collapses.");
        if (in_rooms(x, y, SHOPBASE)[0])
            add_damage(x, y, 0);
        return;
    default:
        return;
    }
    await do_pit(x, y, tu_pit);
}

// C ref: music.c generic_lvl_desc()
function generic_lvl_desc() {
    const uz = game.u.uz;

    return Is_astralevel(uz) ? "astral plane"
           : In_endgame(uz) ? "plane"
           : Is_sanctum(uz) ? "sanctum"
           : In_sokoban(uz) ? "puzzle"
           : In_V_tower(uz) ? "tower"
           : "dungeon";
}
