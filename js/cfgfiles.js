// cfgfiles.js -- reading the options file: sections, statements and the page
// of mistakes shown before the game starts.
// C ref: cfgfiles.c
//
// C prints each mistake as it finds it and waits for a key once the file is
// read.  Reading can't wait here, so what C would print is listed in
// game.config_output and show_config_output() shows it.
import { pline } from './display.js';
import { game } from './gstate.js';
import { rn2 } from './rng.js';
import { PRIMARYSET, ROGUESET, ROLE_NONE, PL_NSIZ, PL_PSIZ, SYM_BOULDER, WARNCOUNT } from './const.js';
import { mungspaces, trimspaces, plur } from './hacklib.js';
import { str2role } from './role.js';
import { tty_raw_print, early_wait_synch } from './wintty.js';
import { SYM_OFF_X, parsesymbols } from './symbols.js';
import { add_menu_coloring } from './coloratt.js';
import { parseautocomplete } from './cmd.js';
import { parse_status_hl1 } from './status_hilites.js';
import { parseoptions_from_file, match_optname, parsebindings, msgtype_parse_add,
    add_autopickup_exception } from './options.js';

// --- Mistakes ---

// C ref: cfgfiles.c config_error_init() -- start collecting mistakes
function config_error_init(source) {
    game.config_error_data = { line_num: 0, num_errors: 0, origline: '', origline_shown: false,
                               source, next: game.config_error_data ?? null };
}

// C ref: cfgfiles.c config_error_nextline()
function config_error_nextline(line) {
    const ced = game.config_error_data;
    ced.line_num++;
    ced.origline = line;
    ced.origline_shown = false;
}

// C ref: pline.c config_error_add(), cfgfiles.c config_erradd() -- report a
// mistake: to the script that is setting options, on the page shown at
// startup, or (a value typed in the options menus) as a message, which the
// menus show with show_option_mistakes()
export function config_error_add(text) {
    const ced = game.config_error_data, punct = /[.!?]$/.test(text) ? '' : '.';

    if (!ced) {
        (game.option_mistakes ||= []).push(text + punct);
    } else if (game.iflags.in_lua) {
        game.config_error_msg = { next: game.config_error_msg ?? null,
                                  line_num: ced.line_num, errormsg: text };
    } else {
        ced.num_errors++;
        if (!ced.origline_shown)
            config_print(`\n${ced.origline}`);
        ced.origline_shown = true;
        config_print(` * ${ced.line_num ? `Line ${ced.line_num}: ` : ''}${text}${punct}`);
    }
}

// C ref: cfgfiles.c config_error_done()
function config_error_done() {
    const { num_errors: n, source, next } = game.config_error_data;
    if (n)
        config_print(`\n${n} error${plur(n)} in ${source}.\n`, true);
    game.config_error_data = next;
}

/* raw_print(), then wait_synch() if a key is waited for */
function config_print(text, wait = false) {
    (game.config_output ||= []).push({ text, wait });
}

export async function show_config_output() {
    for (const { text, wait } of game.config_output ?? []) {
        tty_raw_print(text);
        if (wait)
            await early_wait_synch();
    }
    game.config_output = null;
    game.nomux_raw = null; /* the windows start with a clear screen */
}

// --- Lines and sections ---

// C ref: cfgfiles.c read_config_file(), parse_conf_file()
export function read_config_file() {
    game.duplicate_options = new Set(); /* reset_duplicate_opt_detection() */
    parse_conf_lines(game.config_text, game.configfile, parse_config_line);
    game.duplicate_options = new Set();
}

// C ref: cfgfiles.c rcfile_only_this_option(opt_mention_decor) -- read the
// options file again, heeding only its mention_decor option.  Mistakes with
// sections are found again, and now come as messages.
export async function rcfile_mention_decor() {
    game.options_heeded = "mention_decor";
    read_config_file();
    game.options_heeded = null;
    for (const { text } of game.config_output ?? [])
        await pline(text);
    game.config_output = null;
}

// C ref: cfgfiles.c parse_conf_str() -- for nh.parse_config()
export function parse_conf_str(str, proc) {
    parse_conf_lines(str, "parse_conf_str", proc);
}

// C ref: cfgfiles.c parse_conf_buf() -- hand each statement to proc(). A line
// ending in \ continues on the next one. After "CHOOSE=a,b" only one of the
// sections "[a]" and "[b]" is heeded, up to "[]".
function parse_conf_lines(text, source, proc) {
    let statement = null, chosen = null, section = null;

    config_error_init(source);
    for (const physical of text.replace(/\n$/, '').split('\n')) {
        const more = physical.endsWith('\\');
        const line = physical.replace(/\\$/, '').replace(/[ \t\r]+$/, '');
        config_error_nextline(line);
        const part = line.replace(/^[ \t]+/, ''), ignored = !part || part[0] === '#';
        if (ignored && (more || statement === null))
            continue;
        if (!ignored)
            statement = statement === null ? part : `${statement} ${part}`;
        if (more)
            continue;
        const buf = statement;
        statement = null;

        const heading = /^\s*\[\s*([^\]]*?)\s*\]\s*(#.*)?$/.exec(buf);
        if (heading) { /* handle_config_section() */
            if (chosen === null)
                config_error_add(`Section "[${heading[1]}]" without CHOOSE`);
            else if (heading[1])
                section = heading[1];
            else
                section = chosen = null;
        } else if (section !== null && section !== chosen) {
            continue;
        } else if (match_optname(buf, "CHOOSE", 6, true)) {
            /* choose_random_part() */
            const parts = buf.slice(buf.search(/[=:]/) + 1).split(',');
            chosen = parts[rn2(parts.length)] || null;
            if (chosen === null)
                config_error_add("No config section to choose");
        } else {
            proc(buf);
        }
    }
    config_error_done();
}

// --- Statements ---

const accepted_without_effect = () => {};
/* C ref: cfgfiles.c config_line_stmt[] -- name, how much of it is needed,
   and what the statement does with its value */
const statements = [
    ["OPTIONS", 4, (value, untouched) => parseoptions_from_file(untouched)],
    ["AUTOPICKUP_EXCEPTION", 5, add_autopickup_exception],
    ["BINDINGS", 4, parsebindings],
    ["AUTOCOMPLETE", 5, value => {
        for (const name of parseautocomplete(value))
            config_print(`Bad autocomplete: invalid extended command '${name}'.`, true);
    }],
    ["MSGTYPE", 7, msgtype_parse_add],
    ...["HACKDIR", "LEVELDIR", "LEVELS", "SAVEDIR", "BONESDIR", "DATADIR", "SCOREDIR", "LOCKDIR",
        "CONFIGDIR", "TROUBLEDIR"].map(name => [name, name === "BONESDIR" ? 5 : 4, accepted_without_effect]),
    ["NAME", 4, value => { game.plname = value.slice(0, PL_NSIZ - 1); }],
    ["ROLE", 4, set_role],
    ["CHARACTER", 4, set_role],
    ["dogname", 3, value => { game.dogname = value.slice(0, PL_PSIZ - 1); }],
    ["catname", 3, value => { game.catname = value.slice(0, PL_PSIZ - 1); }],
    ["BOULDER", 3, value => {
        const [code] = get_uchars(value, 1, "BOULDER");
        if (code)
            game.ov_primary_syms[SYM_BOULDER + SYM_OFF_X] = code;
    }],
    ["MENUCOLOR", 9, add_menu_coloring],
    ["HILITE_STATUS", 6, parse_status_hl1],
    ["WARNINGS", 5, value => assign_warnings(get_uchars(value, WARNCOUNT, "WARNINGS"))],
    ["ROGUESYMBOLS", 4, value => set_symbols(value, ROGUESET, "ROGUESYMBOLS")],
    ["SYMBOLS", 4, value => set_symbols(value, PRIMARYSET, "SYMBOLS")],
    ["WIZKIT", 6, accepted_without_effect],
    ["QT_TILEWIDTH", 12, accepted_without_effect],
    ["QT_TILEHEIGHT", 13, accepted_without_effect],
    ["QT_FONTSIZE", 11, accepted_without_effect],
    ["QT_COMPACT", 10, accepted_without_effect],
];

// C ref: cfgfiles.c parse_config_line()
export function parse_config_line(origbuf) {
    const buf = mungspaces(origbuf), equals = buf.search(/[=:]/);
    const only_options = game.options_heeded === "mention_decor";

    if (equals < 0) {
        if (!only_options)
            config_error_add("Not a config statement, missing '='");
        return;
    }
    const statement = statements.find(([name, needed]) => match_optname(buf, name, needed, true));
    if (only_options && statement?.[0] !== "OPTIONS")
        return;
    if (statement)
        statement[2](buf.slice(equals + 1).replace(/^ /, ''),
                     origbuf.slice(origbuf.search(/[=:]/) + 1));
    else
        config_error_add("Unknown config statement");
}

function set_role(value) {
    const role = str2role(value);
    if (role !== ROLE_NONE)
        game.flags.initrole = role;
}

function set_symbols(value, which_set, statement) {
    if (!parsesymbols(value, which_set))
        config_error_add(`Error in ${statement} definition '${first_symbol_name(value)}'`);
}

/* what is left of "S_name:x,S_other:y" for a message once parsesymbols() has
   split it: the first name */
export function first_symbol_name(value) {
    const [first] = value.split(',');
    return first.split(first.includes(':') ? ':' : '=')[0];
}

// C ref: cfgfiles.c get_uchars() -- a list of up to size character codes
function get_uchars(value, size, name) {
    const codes = /^[0-9 \t]*/.exec(value)[0];
    const list = trimspaces(codes).split(/[ \t]+/).filter(Boolean).slice(0, size).map(Number);
    if (codes.length < value.length && list.length < size) {
        if (/[0-9]$/.test(codes))
            list.pop(); /* the number the bad character is part of */
        config_print(`Syntax error in ${name}`, true);
    }
    return list;
}

// C ref: options.c assign_warnings() -- 0 keeps a level's symbol
export function assign_warnings(codes) {
    game.warnsyms ||= [];
    codes.forEach((code, level) => {
        if (code)
            game.warnsyms[level] = String.fromCharCode(code);
    });
}
