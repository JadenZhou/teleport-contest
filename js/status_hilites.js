// status_hilites.js -- the status highlight rules (HILITE_STATUS=, or
// OPTIONS=hilite_status:) and which color and attribute each status field gets.
// C ref: botl.c
import { game } from './gstate.js';
import { NO_COLOR, ATR_NONE, ATR_BOLD, ATR_UNDERLINE, ATR_INVERSE } from './terminal.js';
import { fuzzymatch, strcmpi, strncmpi } from './hacklib.js';
import { attr2attrname, clr2colorname, match_str2attr, match_str2clr, ATR_DIM, ATR_ITALIC, ATR_BLINK,
    CLR_MAX } from './coloratt.js';
import { config_error_add } from './cfgfiles.js';
import { STAT_CONDITIONS } from './display.js';
import { condtests } from './botl.js';
import { critically_low_hp } from './pray.js';
import { newuexp } from './exper.js';

/* C ref: botl.c initblstats[] -- type of value (text, int or long), and the
   field that a percentage is taken of */
const TEXT = 'text', INT = 'int', LONG = 'long';
const fields = {
    title: { type: TEXT }, strength: { type: INT }, dexterity: { type: INT }, constitution: { type: INT },
    intelligence: { type: INT }, wisdom: { type: INT }, charisma: { type: INT }, alignment: { type: TEXT },
    score: { type: LONG }, "carrying-capacity": { type: INT }, gold: { type: LONG },
    power: { type: INT, max: "power-max" }, "power-max": { type: INT },
    "experience-level": { type: INT, max: "experience-level" }, "armor-class": { type: INT },
    HD: { type: INT }, time: { type: LONG }, hunger: { type: INT },
    hitpoints: { type: INT, max: "hitpoints-max" }, "hitpoints-max": { type: INT },
    "dungeon-level": { type: TEXT }, experience: { type: LONG, max: "experience" }, condition: {},
    weapon: { type: TEXT }, armor: { type: TEXT }, terrain: { type: TEXT }, version: { type: TEXT },
};
const field_names = Object.keys(fields);
/* C ref: botl.c fieldids_alias[] */
const field_aliases = {
    characteristics: "characteristics", encumbrance: "carrying-capacity", "experience-points": "experience",
    dx: "dexterity", co: "constitution", con: "constitution", points: "score", cap: "carrying-capacity",
    pw: "power", "pw-max": "power-max", xl: "experience-level", xplvl: "experience-level",
    ac: "armor-class", "hit-dice": "HD", turns: "time", hp: "hitpoints", "hp-max": "hitpoints-max",
    dgn: "dungeon-level", xp: "experience", exp: "experience", flags: "condition",
};
/* C ref: botl.c condition_aliases[] -- as indices into conditions[] */
const all_conditions = () => condtests.map((_, i) => i);
const condition_aliases = () => [
    ["strangled", [21]], ["all", all_conditions()],
    ["major_troubles", [7, 9, 13, 18, 20, 21, 24]], ["minor_troubles", [1, 3, 4, 10, 15, 23, 22]],
    ["movement", [14, 6, 16]],
    ["opt_in", all_conditions().filter(i => condtests[i].opt)],
];

const same_name = (a, b) => fuzzymatch(a, b, " -_", true);

// C ref: botl.c fldname_to_bl_indx() -- the field's name, or null
function find_field(name) {
    let found = field_names.filter(f => name && same_name(f, name));
    if (!found.length)
        found = Object.keys(field_aliases).filter(a => name && same_name(a, name)).map(a => field_aliases[a]);
    if (!found.length)
        found = field_names.filter(f => name && !strncmpi(name, f, name.length));
    return found.length === 1 ? found[0] : null;
}

/* game.status_hilites: { field name: [rule...], condition: { color and
   attributes by condition } }.  A rule is { behavior, rel, value, text,
   color, attr }; attr is the list of attributes, or null if none is given */
function hilites() {
    return game.status_hilites ??= {};
}

// C ref: botl.c clear_status_hilites() -- the conditions keep theirs
export function clear_status_hilites() {
    const { condition } = hilites();
    game.status_hilites = condition ? { condition } : {};
}

// C ref: botl.c parse_status_hl1() -- one or more "field/behavior/color"
// separated by spaces; a title can hold spaces itself
export function parse_status_hl1(op) {
    let parts = [''];

    op = op.toLowerCase();
    for (let i = 0; i <= op.length; i++) {
        const c = op[i];
        if (c === '/') {
            parts.push('');
        } else if (c === ' ' && parts.length === 2 && parts[0] === "title") {
            parts[1] += c;
        } else if (c === ' ' || c === undefined) {
            if (parts.length > 1 && !add_rules(parts))
                return false;
            parts = [''];
        } else {
            parts[parts.length - 1] += c;
        }
    }
    game.iflags.hilite_delta ||= 3;
    return true;
}

// C ref: botl.c splitsubfields() -- "bold&red", or null if there are too many
function split_list(str, max = 16) {
    const list = str.split(/[&+]/);
    if (list.length > 1 && list.at(-1) === '')
        list.pop();
    return (list.length > 1 && list.length >= max) ? null : list;
}

/* the color and attributes that "bold&red" stands for */
function parse_look(str, one_color) {
    let color = -1, attr = null;

    for (const word of split_list(str) ?? []) {
        const a = match_str2attr(word, false);
        if (a === ATR_NONE) {
            attr = [];
        } else if (a !== -1) {
            attr = [...(attr ?? []), a];
        } else {
            const c = match_str2clr(word);
            if (c >= CLR_MAX || (one_color && color !== -1)) {
                config_error_add(one_color ? `bad color '${c} ${color}'` : `bad color ${c}`);
                return null;
            }
            color = c;
        }
    }
    return { color: color === -1 ? NO_COLOR : color, attr };
}

// C ref: botl.c parse_status_hl2() -- field, then pairs of behavior and
// color; with only a color it always applies
function add_rules([name, ...rest]) {
    const field = find_field(name);

    if (field === "characteristics")
        return field_names.slice(1, 7).every(f => add_rules([f, ...rest]));
    if (!field) {
        config_error_add(`Unknown status field '${name}'`);
        return false;
    }
    if (field === "condition")
        return add_condition_rules(rest);
    let count = 0;
    for (let i = 0; rest[i]; i += 2) {
        const rule = parse_behavior(field, rest[i], !rest[i + 1]);
        if (!rule)
            return false;
        if (!rest[i + 1])
            i--; /* only a color */
        const look = parse_look(rest[i + 1], true);
        if (!look)
            return false;
        (hilites()[field] ??= []).push({ ...rule, ...look });
        count++;
    }
    return count > 0;
}

/* text values that the fields with a fixed set of them can match */
const field_words = {
    "carrying-capacity": ["Burdened", "Stressed", "Strained", "Overtaxed", "Overloaded"],
    alignment: ["chaotic", "neutral", "lawful"],
    hunger: ["Satiated", "", "Hungry", "Weak", "Fainting", "Fainted", "Starved"],
};

function parse_behavior(field, str, only_color) {
    const { type, max } = fields[field], lower = str.toLowerCase();

    if (only_color || lower === "always")
        return { behavior: "always" };
    if (lower === "up" || lower === "down" || lower === "changed")
        return { behavior: "updown", rel: (type === TEXT || lower === "changed") ? '=' : lower === "up" ? '>' : '<' };
    const word = field_words[field]?.find(w => !strcmpi(w, str));
    if (word !== undefined)
        return { behavior: "text", text: word };
    if (field === "hitpoints" && lower === "criticalhp")
        return { behavior: "criticalhp" };
    const number = /^([<>]?=?)([-+]?\d+)(%?)$/.exec(str);
    if (!number) {
        if (type === TEXT)
            return { behavior: "text", text: str.trim() };
        config_error_add(/^[<>=\-+0-9%]*$/.test(str)
            ? `Wrong format '${str}', expected a threshold number or percent`
            : `Unknown behavior '${str}'`);
        return null;
    }
    const rel = number[1] || '=', percent = number[3];
    const value = (type === TEXT && !percent) ? 0 : parseInt(number[2].replace('+', ''), 10);
    const lowest = (field === "armor-class" && !percent) ? -128 : rel === '>' ? -1 : rel === '<' ? 1 : 0;
    if (value < lowest || (percent && value > (rel === '<' ? 101 : 100))
        || (type === INT && value > 32767)) {
        config_error_add(`hilite_status threshold '${rel}${value}${percent}' is out of range`);
        return null;
    }
    if (type === TEXT) {
        config_error_add(`Field '${field}' does not support numeric values`);
        return null;
    }
    if (percent && !max) {
        config_error_add(`Cannot use percent with '${field}'`);
        return null;
    }
    if (percent && ((value === -1) || (value === 0 && rel === '<') || (value === 100 && rel === '>')
                    || value === 101)) {
        config_error_add(`hilite_status: invalid percentage value '${rel}${value}%'`);
        return null;
    }
    return { behavior: percent ? "percent" : "value", rel, value };
}

// C ref: botl.c str2conditionbitmask() -- list of conditions, or null
function find_conditions(str) {
    const found = new Set();

    for (const word of split_list(str, 16) ?? []) {
        let match = all_conditions().filter(i => word && same_name(STAT_CONDITIONS[i][1][0], word));
        if (!match.length && word) {
            const aliases = condition_aliases().filter(([alias]) => same_name(alias, word));
            match = (aliases.length ? aliases : condition_aliases().filter(
                ([alias]) => !strncmpi(word, alias, word.length))).flatMap(([, list]) => list);
        }
        if (!match.length) {
            config_error_add(`Unknown condition '${word}'`);
            return null;
        }
        match.forEach(i => found.add(i));
    }
    return found.size ? [...found] : null;
}

// C ref: botl.c parse_condition() -- gc.cond_hilites[]: a condition can be
// given more than one color, and the lowest is used
function add_condition_rules(parts) {
    if (!parts[0]) {
        config_error_add("Missing condition(s)");
        return false;
    }
    const looks = hilites().condition ??= {};
    let color = NO_COLOR; /* stays for the pairs after it */
    for (let i = 0; parts[i]; i += 2) {
        const conditions = find_conditions(parts[i]);
        if (!conditions)
            return false;
        if (!parts[i + 1]) {
            config_error_add("Missing color+attribute");
            return false;
        }
        const look = parse_look(parts[i + 1], false);
        if (!look)
            return false;
        if (look.color !== NO_COLOR)
            color = look.color;
        for (const c of conditions) {
            const old = looks[c] ?? { color, attr: [] };
            looks[c] = { color: Math.min(color, old.color),
                         attr: !look.attr ? old.attr : look.attr.length
                             ? [...new Set([...old.attr, ...look.attr])] : [] };
        }
    }
    return true;
}

// --- Choosing a field's color ---

const relations = {
    '=': (a, b) => a === b, '<': (a, b) => a < b, '<=': (a, b) => a <= b,
    '>': (a, b) => a > b, '>=': (a, b) => a >= b,
};

// C ref: botl.c get_hilite() -- the rule that applies to a field; the
// closest threshold wins, and among equals the last one given
function get_hilite(field, { value, text }, change, percent) {
    const now = { percent, value };
    const limit = { percent: { '<': Infinity, '>': -Infinity }, value: { '<': Infinity, '>': -Infinity } };
    let rule = null, exact = false, only = null, numeric = false;

    for (const hl of game.status_hilites?.[field] ?? []) {
        const { behavior, rel } = hl;
        if ((only && behavior !== only) || (numeric && behavior === "always"))
            continue;
        if (behavior === "percent" || behavior === "value") {
            const limits = limit[behavior], side = rel[0];
            if (!relations[rel](now[behavior], hl.value))
                continue;
            if (rel !== '=' && (exact || (side === '<' ? hl.value > limits[side] : hl.value < limits[side])))
                continue;
            rule = hl;
            numeric = true;
            exact ||= rel === '=';
            limits[side] = hl.value;
        } else if (behavior === "updown") {
            if ((rel === '<' && change < 0) || (rel === '>' && change > 0)
                || (rel === '=' && change && (only !== "updown" || rule.rel === '='))) {
                rule = hl;
                only = "updown";
            }
        } else if (behavior === "text") {
            const words = field === "title" ? text.slice(game.plname.length + " the ".length) : text;
            if (hl.text && fuzzymatch(hl.text, words, "\" -_", true))
                rule = hl, exact = true;
            else if (!exact && field === "title" && game.u.umonnum !== game.u.umonster
                     && ["none of the above", "(polymorphed)", "none of the above (polymorphed)"].some(
                         other => fuzzymatch(hl.text, other, "\" -_()", true)))
                rule = hl;
        } else if (behavior === "always") {
            rule = hl;
        } else if (critically_low_hp(false)) {
            rule = hl;
            only = "criticalhp";
        }
    }
    return rule;
}

// C ref: botl.c percentage(), exp_percentage()
function percentage(field, now) {
    const { max } = fields[field];
    let part = now[field].value, whole = now[max].value;

    if (field === "experience") {
        const { ulevel, uexp } = game.u;
        if (ulevel >= 30)
            return 0;
        part = uexp - newuexp(ulevel - 1);
        whole = newuexp(ulevel) - newuexp(ulevel - 1);
        if (part === whole - 1)
            return 100;
    }
    return !whole ? 0 : Math.trunc(100 * part / whole) || (part ? 1 : 0);
}

const is_temporary = rule => rule?.behavior === "updown";

// C ref: botl.c exp_percent_changing() -- whether the experience level would
// look different now
export function exp_percent_changing() {
    if (game.disp_botl || !game.status_hilites?.["experience-level"] || !game.status_looks)
        return false;
    const look = game.status_looks["experience-level"], value = game.u.ulevel;
    const percent = percentage("experience-level", { "experience-level": { value } });
    return percent !== look?.percents[game.status_copy]
           && get_hilite("experience-level", { value }, 0, percent) !== look?.rule;
}

// C ref: botl.c evaluate_and_notify_windowport(), eval_notify_windowport_field()
// -- compare the fields with what they were at the last update, and choose
// how those that have changed look.  now: { field name: { value, text } }
export function update_status_hilites(now) {
    const last = game.status_values ?? {};
    const looks = game.status_looks ??= {}; /* { field: { rule, until, changed, percents } } */

    /* gn.now_or_before_idx: C keeps two copies of the values in turn, and a
       percentage that wasn't needed last time stays an older one */
    if (Object.keys(now).length > 1)
        game.status_copy = 1 - (game.status_copy ?? 0);
    const copy = game.status_copy ?? 0;
    for (const [field, curr] of Object.entries(now)) {
        const prev = last[field], { type, max } = fields[field];
        const look = looks[field] ??= { rule: null, until: 0, percents: [0, 0] };
        const update_all = game.status_update_all || !prev;
        const compared = !prev ? 0 : (type === TEXT) ? +(curr.text !== prev.text)
                                                      : Math.sign(curr.value - prev.value);
        let change = update_all ? 0 : compared, percent = 0, expired = false;
        if ((change || update_all || field === "experience-level") && max && game.status_hilites?.[field]) {
            percent = percentage(field, now);
            if (percent !== look.percents[1 - copy])
                change = percent < look.percents[1 - copy] ? -1 : 1;
            look.percents[copy] = percent;
        }
        if (update_all) {
            change = look.until = 0;
        } else if (!change && look.until) {
            expired = !game.multi && is_temporary(look.rule) && look.until < game.hilite_moves;
            if (expired)
                look.until = 0;
        }
        if (!update_all && !change && !expired)
            continue;
        if (change || curr.text !== '')
            look.rule = get_hilite(field, curr, (field === "experience-level" && change === 1) ? compared : change,
                                   percent);
        look.changed = true;
    }
    game.status_values = { ...last, ...now };
    game.status_update_all = false;
}

// C ref: botl.c reset_status_hilites(), status_initialize() -- every field is
// new at the next update
export function reset_status_hilites() {
    game.status_update_all = true;
    game.disp_botlx = true;
}

// C ref: botl.c status_eval_next_unhilite() -- once a turn, set when the
// highlights for a change end; status lines are updated when one does
export function status_eval_next_unhilite() {
    const now = game.hilite_moves = game.moves;

    for (const look of Object.values(game.status_looks ?? {})) {
        if (look.changed) {
            look.until = is_temporary(look.rule) ? now + game.iflags.hilite_delta : 0;
            look.changed = false;
            game.disp_botl = true;
        } else if (look.until && look.until < now && !game.multi && is_temporary(look.rule)) {
            game.disp_botl = true;
        }
    }
}

/* the attributes the screen capture shows; the terminal has no others */
const shown = new Set([ATR_BOLD, ATR_UNDERLINE, ATR_INVERSE]);
const plain = { color: NO_COLOR, attr: 0 };

/* the color and attributes to draw a field, or a condition, with */
export function field_look(field) {
    return drawn(game.status_looks?.[field]?.rule);
}
export function condition_look(which) {
    return drawn(game.status_hilites?.condition?.[which]);
}
function drawn(look) {
    if (!look || !game.iflags.hilite_delta)
        return plain;
    return { color: look.color, attr: (look.attr ?? []).filter(a => shown.has(a)).reduce((a, b) => a | b, 0) };
}

// --- Listing the rules ---

// C ref: botl.c hlattr2attrname()
function look_name({ color, attr }) {
    const order = [ATR_BOLD, ATR_DIM, ATR_ITALIC, ATR_UNDERLINE, ATR_BLINK, ATR_INVERSE];
    const names = !attr ? null : attr.length ? order.filter(a => attr.includes(a)).map(attr2attrname).join('+')
                                             : "normal";
    return clr2colorname(color).replaceAll(' ', '-') + (names ? `&${names}` : '');
}

// C ref: botl.c status_hilite_linestr_gather(), status_hilite2str() -- each
// rule as [field, text]
export function status_hilite_lines() {
    const lines = [], same_look = new Map();

    for (const field of field_names) {
        if (field === "condition")
            continue;
        for (const hl of game.status_hilites?.[field] ?? []) {
            const { behavior, rel, value, text } = hl;
            const when = behavior === "percent" ? `${rel}${value}%` : behavior === "value" ? `${rel}${value}`
                : behavior === "updown" ? { '<': "down", '>': "up", '=': "changed" }[rel]
                  : behavior === "text" ? text : behavior;
            lines.push([field, `${field}/${when}/${look_name(hl)}`]);
        }
    }
    /* conditions that look the same share a line */
    for (const i of all_conditions()) {
        const look = game.status_hilites?.condition?.[i];
        if (look && (look.color !== NO_COLOR || look.attr.length))
            same_look.set(look_name(look), [...(same_look.get(look_name(look)) ?? []), i]);
    }
    for (const [look, list] of same_look) {
        const alias = condition_aliases().slice(1).find(
            ([, members]) => members.length === list.length && members.every(i => list.includes(i)));
        const names = alias ? alias[0] : list.map(i => STAT_CONDITIONS[i][1][0]).join('+');
        lines.push(["condition", `condition/${names}/${look}`]);
    }
    return lines;
}
