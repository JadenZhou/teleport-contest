// tribute.js -- the Terry Pratchett tribute: Death's quotes and reading novels.
// C ref: files.c choose_passage(), read_tribute(), Death_quote(); dat/tribute

import { game } from './gstate.js';
import { rn2 } from './rng.js';

const death_quotes = [
    "WHERE THE FIRST PRIMAL CELL WAS, THERE WAS I ALSO.  WHERE MAN IS, THERE AM I.  WHEN THE LAST LIFE CRAWLS UNDER FREEZING STARS, THERE WILL I BE.",
    "I AM DEATH, NOT TAXES.  /I/ TURN UP ONLY ONCE.",
    "THINK OF IT MORE AS BEING ... DIMENSIONALLY DISADVANTAGED.",
    "I MAY HAVE ALLOWED MYSELF SOME FLICKER OF EMOTION IN THE RECENT PAST, BUT I CAN GIVE IT UP ANY TIME I LIKE.",
    "HAVE YOU SPOKEN TO RONNIE LATELY?",
    "PLEASE DO NOT PANIC.  YOU ARE MERELY DEAD.",
    "THERE IS A LITTLE CONFUSION AT FIRST.  IT IS ONLY TO BE EXPECTED.",
    "THERE IS ALWAYS TIME FOR ANOTHER LAST MINUTE.",
    "MUSTARD IS ALWAYS TRICKY.",
    "PICKLES OF ALL SORTS DON'T SEEM TO MAKE IT.  I'M SORRY.",
    "IT WON'T HURT A BIT.",
    "SHALL WE GO?",
    "I HAVE COME FOR THEE.",
    "DARK IN HERE, ISN'T IT?",
    "THERE IS NO GOING BACK.  THERE IS NO GOING BACK.",
    "I HAVEN'T GOT ALL DAY, YOU KNOW.",
    "LIFE IS FOR THE LIVING.",
    "NO-ONE EVER WANTED TO TALK TO ME BEFORE.",
    "I HAVEN'T GOT A SINGLE FRIEND.  EVEN CATS FIND ME AMUSING.",
    "YOU'RE ONLY PUTTING OFF THE INEVITABLE.",
    "I SAID WAS.  IT'S CALLED THE PAST TENSE.  YOU'LL SOON GET USED TO IT.",
    "DON'T LET IT UPSET YOU.",
    "I CAN SEE THAT YOU HAVE GOT A LOT TO THINK ABOUT.",
    "PERHAPS IT'S TIME TO CALL IT A DAY.",
    "I KNOW WHEN EVERYONE'S HAD ENOUGH.",
    "I HAVE ALWAYS DONE MY DUTY AS I SAW FIT.",
    "I AM NOT KNOWN FOR MY SENSE OF FUN.",
    "I MEAN THAT THERE IS A TIME FOR EVERYONE TO DIE.",
    "JUST BECAUSE SOMETHING IS A METAPHOR DOESN'T MEAN IT CAN'T BE REAL.",
    "I AM ALWAYS ALONE.  BUT JUST NOW I WANT TO BE ALONE BY MYSELF.",
    "I HAD AN APPOINTMENT WITH YOU TONIGHT.",
];

/* how many passages dat/tribute has for each novel; their text (380 KB) is
   not included */
const passage_counts = {
    "The Colour of Magic": 14,
    "The Light Fantastic": 12,
    "Equal Rites": 10,
    "Mort": 11,
    "Sourcery": 11,
    "Wyrd Sisters": 15,
    "Pyramids": 11,
    "Guards! Guards!": 14,
    "Eric": 9,
    "Moving Pictures": 16,
    "Reaper Man": 15,
    "Witches Abroad": 14,
    "Small Gods": 15,
    "Lords and Ladies": 13,
    "Men at Arms": 14,
    "Soul Music": 13,
    "Interesting Times": 13,
    "Maskerade": 13,
    "Feet of Clay": 14,
    "Hogfather": 13,
    "Jingo": 14,
    "The Last Continent": 14,
    "Carpe Jugulum": 12,
    "The Fifth Elephant": 12,
    "The Truth": 13,
    "Thief of Time": 14,
    "The Last Hero": 13,
    "The Amazing Maurice and His Educated Rodents": 14,
    "Night Watch": 12,
    "The Wee Free Men": 13,
    "Monstrous Regiment": 12,
    "A Hat Full of Sky": 13,
    "Going Postal": 13,
    "Thud!": 7,
    "Wintersmith": 16,
    "Making Money": 17,
    "Unseen Academicals": 12,
    "I Shall Wear Midnight": 13,
    "Snuff": 16,
    "Raising Steam": 13,
    "The Shepherd's Crown": 7,
};

const MAXPASSAGES = 30;

// C ref: files.c choose_passage()
function choose_passage(passagecnt, oid) {
    const novel = game.context.novel ??= {};

    if (passagecnt < 1)
        return 0;
    /* if a different book or we've used up all the passages already,
       reset in order to have all 'passagecnt' passages available */
    if (oid !== novel.id || !novel.count) {
        let range = passagecnt, limit = MAXPASSAGES;

        novel.id = oid;
        novel.count = Math.min(range, limit);
        novel.pasg = [];
        for (let i = 0; i < passagecnt; ++i, --range)
            if (passagecnt <= MAXPASSAGES)
                novel.pasg.push(i + 1);
            else if (rn2(range) < limit) {
                novel.pasg.push(i + 1);
                --limit;
            }
        while (novel.pasg.length < MAXPASSAGES)
            novel.pasg.push(0);
    }
    const idx = rn2(novel.count), res = novel.pasg[idx];

    /* move the last slot's passage index into the slot just used
       and reduce the number of passages available */
    novel.pasg[idx] = novel.pasg[--novel.count];
    return res;
}

// C ref: files.c Death_quote()
export function Death_quote() {
    /* chance of oid #1 being a novel is negligible */
    return death_quotes[choose_passage(death_quotes.length, 1) - 1];
}

// C ref: files.c read_tribute() -- picks the passage as C does, but can only
// say which one it is
export function tribute_passage(title, oid) {
    return `[${title}, by Terry Pratchett; passage #${choose_passage(passage_counts[title], oid)}]`;
}
