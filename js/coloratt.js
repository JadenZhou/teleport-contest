// C ref: coloratt.c -- color and attribute names, the menus to pick them,
// and menu colorings (gm.menu_colorings: game.menu_colorings, a list of
// { origstr, color, attr }, newest first)
import { game } from './gstate.js';
import { NHW_MENU, PICK_ONE, PICK_ANY, MENU_BEHAVE_STANDARD, MENU_ITEMFLAGS_NONE,
    MENU_ITEMFLAGS_SELECTED } from './const.js';
import { CLR_BLACK, CLR_RED, CLR_GREEN, CLR_BROWN, CLR_BLUE, CLR_MAGENTA, CLR_CYAN, CLR_GRAY, NO_COLOR, CLR_ORANGE,
    CLR_BRIGHT_GREEN, CLR_YELLOW, CLR_BRIGHT_BLUE, CLR_BRIGHT_MAGENTA, CLR_BRIGHT_CYAN, CLR_WHITE, ATR_NONE, ATR_BOLD,
    ATR_UNDERLINE, ATR_INVERSE } from './terminal.js';
import { tty_create_nhwindow, tty_start_menu, tty_add_menu, tty_end_menu, tty_select_menu,
    tty_destroy_nhwindow } from './wintty.js';
import { regex_match } from './posixregex.js';
import { strncmpi, fuzzymatch, mungspaces } from './hacklib.js';
import { config_error_add } from './cfgfiles.js';
import { test_regex_pattern } from './options.js';

/* the attributes that terminal.js has no bit for; the screen capture
   doesn't show them */
export const ATR_DIM = 256, ATR_ITALIC = 64, ATR_BLINK = 128;
export const CLR_MAX = 16;

const colornames = [
    ["black", CLR_BLACK], ["red", CLR_RED], ["green", CLR_GREEN],
    ["brown", CLR_BROWN], ["blue", CLR_BLUE], ["magenta", CLR_MAGENTA],
    ["cyan", CLR_CYAN], ["gray", CLR_GRAY], ["orange", CLR_ORANGE],
    ["light green", CLR_BRIGHT_GREEN], ["yellow", CLR_YELLOW],
    ["light blue", CLR_BRIGHT_BLUE], ["light magenta", CLR_BRIGHT_MAGENTA],
    ["light cyan", CLR_BRIGHT_CYAN], ["white", CLR_WHITE],
    ["no color", NO_COLOR],
];
const attrnames = [
    ["none", ATR_NONE], ["bold", ATR_BOLD], ["dim", ATR_DIM],
    ["italic", ATR_ITALIC], ["underline", ATR_UNDERLINE],
    ["blink", ATR_BLINK], ["inverse", ATR_INVERSE],
];
/* names that are understood but not shown */
const color_aliases = [
    ["transparent", NO_COLOR], ["purple", CLR_MAGENTA], ["light purple", CLR_BRIGHT_MAGENTA],
    ["bright purple", CLR_BRIGHT_MAGENTA], ["grey", CLR_GRAY], ["bright red", CLR_ORANGE],
    ["bright green", CLR_BRIGHT_GREEN], ["bright blue", CLR_BRIGHT_BLUE],
    ["bright magenta", CLR_BRIGHT_MAGENTA], ["bright cyan", CLR_BRIGHT_CYAN],
];
const attr_aliases = [["normal", ATR_NONE], ["uline", ATR_UNDERLINE], ["reverse", ATR_INVERSE]];

/* the value that goes with a name, however it is spaced or capitalized */
const find_name = (str, names) => names.find(([name]) => fuzzymatch(str, name, " -_", true))?.[1];

// C ref: coloratt.c match_str2clr() -- CLR_MAX if there is no such color
export function match_str2clr(str) {
    const color = find_name(str, [...colornames, ...color_aliases])
                  ?? (/^[0-9]/.test(str) ? parseInt(str, 10) : CLR_MAX);
    if (color < CLR_MAX)
        return color;
    config_error_add(`Unknown color '${str.slice(0, 60)}'`);
    return CLR_MAX;
}

// C ref: coloratt.c match_str2attr() -- -1 if there is no such attribute
export function match_str2attr(str, complain) {
    const attr = find_name(str, [...attrnames, ...attr_aliases]);
    if (attr === undefined && complain)
        config_error_add(`Unknown text attribute '${str.slice(0, 50)}'`);
    return attr ?? -1;
}

// C ref: coloratt.c color_attr_parse_str() -- "color", "attribute", or both
// with & between them in either order; null if it isn't valid
export function color_attr_parse_str(str) {
    const [first, ...rest] = str.split('&');

    if (!rest.length) {
        const attr = match_str2attr(first, false);
        if (attr !== -1)
            return { color: NO_COLOR, attr };
        const color = match_str2clr(first);
        return color < CLR_MAX ? { color, attr: ATR_NONE } : null;
    }
    const second = rest.join('&');
    let color = match_str2clr(first), attr = match_str2attr(second, true);
    if (color >= CLR_MAX && attr === -1) {
        color = match_str2clr(second);
        attr = match_str2attr(first, true);
    }
    return (color < CLR_MAX && attr !== -1) ? { color, attr } : null;
}

// C ref: coloratt.c add_menu_coloring() -- MENUCOLOR="pattern"=color&attribute
export function add_menu_coloring(str) {
    const equals = str.indexOf('=');

    if (equals < 0) {
        config_error_add("Malformed MENUCOLOR");
        return;
    }
    const look = mungspaces(str.slice(equals + 1)), amp = look.indexOf('&');
    const color = match_str2clr(amp < 0 ? look : look.slice(0, amp));
    if (color >= CLR_MAX)
        return;
    const attr = amp < 0 ? ATR_NONE : match_str2attr(look.slice(amp + 1), true);
    if (attr === -1)
        return;
    const pattern = str.slice(0, equals);
    const quoted = /^(["'])(.*)\1\s*$/.exec(pattern)?.[2] ?? pattern;
    if (test_regex_pattern(quoted, "Menucolor regex error"))
        add_menu_coloring_parsed(quoted, color, attr);
}

// C ref: coloratt.c clr2colorname(), attr2attrname()
export function clr2colorname(clr) {
    return colornames.find(c => c[1] === clr)?.[0] ?? null;
}
export function attr2attrname(attr) {
    return attrnames.find(a => a[1] === attr)?.[0] ?? null;
}

/* one line per name, with dflt preselected; returns select_menu()'s result */
async function names_menu(names, dflt, prompt, how, attr_of) {
    const tmpwin = tty_create_nhwindow(NHW_MENU);
    tty_start_menu(tmpwin, MENU_BEHAVE_STANDARD);
    names.forEach(([name, value], i) =>
        add_menu(tmpwin, i + 1, attr_of(value), name,
                 (value === dflt) ? MENU_ITEMFLAGS_SELECTED : MENU_ITEMFLAGS_NONE));
    tty_end_menu(tmpwin, prompt);
    const picked = await tty_select_menu(tmpwin, how);
    await tty_destroy_nhwindow(tmpwin);
    return { n: picked.n, values: picked.selected.map(s => names[s.item - 1][1]) };
}
function add_menu(win, id, attr, str, itemflags) {
    tty_add_menu(win, null, id, 0, 0, attr, NO_COLOR, str, itemflags);
}

// C ref: coloratt.c query_attr() -- returns -1 when cancelled; for a
// "Choose" prompt several can be picked and their bits are combined
export async function query_attr(prompt, dflt_attr) {
    const allow_many = !!prompt && !strncmpi(prompt, "Choose", 6);
    const { n, values } = await names_menu(attrnames, dflt_attr,
                                           prompt || "Pick an attribute",
                                           allow_many ? PICK_ANY : PICK_ONE,
                                           attr => attr);
    if (n > 0) {
        if (allow_many)
            return values.reduce((bits, attr) => bits | attr, ATR_NONE);
        /* n==2: explicitly picked something other than the preselected entry */
        return (n === 2 && values[0] === dflt_attr) ? values[1] : values[0];
    }
    /* PICK_ONE, preselected entry explicitly chosen; or ESC, or PICK_ANY
       with the preselected entry toggled off and nothing chosen */
    return (n === 0 && !allow_many) ? dflt_attr : -1;
}

// C ref: coloratt.c query_color()
export async function query_color(prompt, dflt_color) {
    const restore = basic_menu_colors();
    const { n, values } = await names_menu(colornames, dflt_color,
                                           prompt || "Pick a color", PICK_ONE,
                                           () => ATR_NONE);
    restore();
    if (n > 0)
        return (n === 2 && values[0] === NO_COLOR) ? values[1] : values[0];
    return (n === 0) ? dflt_color : -1;
}

// C ref: coloratt.c query_color_attr() -- returns { color, attr } or null
export async function query_color_attr(ca, prompt) {
    const color = await query_color(prompt, ca.color);
    if (color === -1)
        return null;
    const attr = await query_attr(prompt, ca.attr);
    return (attr === -1) ? null : { color, attr };
}

// C ref: coloratt.c basic_menu_colors() -- temporarily replace the user's
// menu colors with ones that match the color names; returns the undoing
function basic_menu_colors() {
    const { menu_colorings, iflags } = game, { use_menu_color } = iflags;

    game.menu_colorings = null;
    for (const [name, color] of colornames)
        if (color !== CLR_BLACK && color !== CLR_WHITE && color !== NO_COLOR)
            add_menu_coloring_parsed(name, color, ATR_NONE);
    return () => {
        game.menu_colorings = menu_colorings;
        iflags.use_menu_color = use_menu_color;
    };
}

// C ref: coloratt.c add_menu_coloring_parsed() -- for a pattern that
// test_regex_pattern() has accepted
export function add_menu_coloring_parsed(origstr, color, attr) {
    game.menu_colorings = [{ origstr, color, attr }, ...(game.menu_colorings || [])];
    game.iflags.use_menu_color = true;
}

// C ref: windows.c get_menu_coloring() -- the first match's color and
// attribute, or undefined
export function get_menu_coloring(str) {
    return game.menu_colorings?.find(mc => regex_match(str, mc.origstr));
}
