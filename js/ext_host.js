// ext_host.js -- installing extension modules (phase2/extensions/API.md,
// "Module identity and loading" and section 2): list every configured module
// from its module.json, let the player choose, then load the chosen ones and
// add their object, monster and artifact types to NetHack's tables.
//
// In the order of a new game:
//   list_modules()       checks config.jsModules; no module code runs
//   init_extensions()    makes game.ext and game.extension_host, and chooses
//                        by the `mods` option or each module's default
//   select_extensions()  the ? page during character selection may change it
//   load_extensions()    imports the chosen modules, registers their levels,
//                        runs install(api), then builds their types
// A saved game goes through restore_extensions() instead, which loads the
// modules it was played with and puts its saved state over what they set.
//
// The tables are rebuilt from scratch at the start of every game (early_init),
// so nothing a module adds outlives its game.

import * as M from './monsters.js';
import * as O from './objects.js';
import { config_error_add } from './cfgfiles.js';
import { game } from './gstate.js';
import { materialnm } from './nhlobj.js';
import { mstrength } from './mondata.js';
import { artilist, SPFX_NOGEN, SPFX_RESTR } from './artifact.js';
import { make_api, find_otyp } from './ext_api.js';
import { color_by_name } from './ext_map.js';
import { A_NONE, NON_PM, NHW_MENU, PICK_ANY, MENU_ITEMFLAGS_SELECTED } from './const.js';
import { NO_COLOR, ATR_NONE } from './terminal.js';
import { tty_create_nhwindow, tty_clear_nhwindow, tty_destroy_nhwindow, tty_start_menu, tty_add_menu, tty_end_menu,
    tty_select_menu, add_menu_str } from './wintty.js';
import { branch_state, ext_level } from './ext_events.js';

// --- Checks: a broken rule refuses the module, naming both ---

function refuse(id, rule) {
    throw new TypeError(`extension '${id}': ${rule}`);
}
const is_int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const is_text = (v, lo, hi) => typeof v === 'string' && v.length >= lo
    && v.length <= hi && /^[ -~]*$/.test(v);
const is_record = v => v !== null && typeof v === 'object' && !Array.isArray(v);

// Every field of `record` must be known and pass its test; a test's `need`
// marks a required one.
const need = test => Object.assign(v => test(v), { need: true });
function check_fields(id, what, record, tests) {
    if (!is_record(record))
        refuse(id, `${what} is not an object`);
    for (const key of Object.keys(record))
        if (!tests[key] || (record[key] !== undefined && !tests[key](record[key])))
            refuse(id, `${what} has a bad or unknown field '${key}'`);
    for (const key of Object.keys(tests))
        if (tests[key].need && record[key] === undefined)
            refuse(id, `${what} lacks '${key}'`);
}

const is_path = p => /^[A-Za-z0-9._\-/]+\.mjs$/.test(p) && p[0] !== '/'
    && !p.split('/').includes('..');
const BRANCHES = ['sokoban', 'mines', 'quest', 'ludios', 'gehennom', 'vlad',
                  'planes', 'tutorial'];
const IDENTITY = {
    id: need(v => /^[a-z][a-z0-9_-]{1,31}$/.test(v)),
    version: need(v => is_int(v, 1, Number.MAX_SAFE_INTEGER)),
    name: need(v => is_text(v, 1, 60)),
    description: need(v => is_text(v, 0, 160)),
    defaultEnabled: need(v => typeof v === 'boolean'),
    entry: need(is_path),
    replaces: v => BRANCHES.includes(v),
    adds: v => v === 'unconnected',
};

// The listing: config.jsModules checked, each with its module.json identity.
export function list_modules(configured = []) {
    const listed = configured.map(({ id, entry, files, ...others }) => {
        if (Object.keys(others).length || !is_record(files))
            refuse(id, 'its record must be { id, entry, files }');
        for (const path of Object.keys(files))
            if (path !== 'module.json' && !is_path(path))
                refuse(id, `bad file path '${path}'`);
        let identity;
        try {
            identity = JSON.parse(files['module.json']);
        } catch {
            refuse(id, 'module.json is not JSON');
        }
        check_fields(id, 'module.json', identity, IDENTITY);
        if (identity.id !== id || identity.entry !== entry)
            refuse(id, 'module.json disagrees with the configured id or entry');
        if (!Object.hasOwn(files, entry))
            refuse(id, `its files lack the entry '${entry}'`);
        if (identity.adds || (identity.replaces && identity.replaces !== 'sokoban'))
            refuse(id, `the '${identity.adds ?? identity.replaces}' branch is not supported`);
        return { ...identity, files };
    });
    if (new Set(listed.map(m => m.id)).size !== listed.length)
        refuse(listed.map(m => m.id).join(', '), 'configured twice');
    return listed;
}

// --- Choosing: module.json defaults, the `mods` option, the ? selector ---

// At most one module may replace a branch: keep the first of `ids` for it.
function keep_first_of_each_branch(ids, on_rival = () => {}) {
    const listed = game.extension_host.listed, kept = [];
    for (const id of ids) {
        const { replaces } = listed.find(m => m.id === id);
        const first = replaces && kept.find(k => listed.find(m => m.id === k).replaces === replaces);
        if (first)
            on_rival(id, first);
        else
            kept.push(id);
    }
    return kept;
}

function set_enabled(ids) {
    game.ext.enabled = game.extension_host.listed.map(m => m.id).filter(id => ids.includes(id));
}

// Start a game's extension state, with the modules that are on by default.
export function init_extensions(listed) {
    Object.defineProperty(game, 'extension_host', {  /* see ext_events.js */
        value: { listed, listeners: {}, builders: new Map(), apis: {},
                 artifacts: [], branch: null, notices: [] },
    });
    game.ext = { enabled: [], modules: [], state: {}, descriptions: {},
                 reflections: [], transfer: null };
    enable_defaults();
}

function enable_defaults() {
    const { listed } = game.extension_host;
    set_enabled(keep_first_of_each_branch(listed.filter(m => m.defaultEnabled).map(m => m.id)));
}

// OPTIONS=mods:name+name -- which modules to use instead: none of them for
// "none", the usual ones for no name at all
export function choose_extensions(mods) {
    const { listed } = game.extension_host;
    const names = mods.toLowerCase().split(/[ +]+/).filter(Boolean);
    if (!names.length)
        return enable_defaults();
    if (names.every(n => n === "none"))
        return set_enabled([]);
    const known = names.filter(n => {
        const found = listed.some(m => m.id === n);
        if (!found)
            config_error_add(`mods: no extension named '${n}'`);
        return found;
    });
    set_enabled(keep_first_of_each_branch([...new Set(known)], (rival, first) =>
        config_error_add(`mods: '${rival}' replaces the same branch as '${first}'`)));
}


// A description line of the selector, wrapped at 72 columns
function wrap_text(text, width = 72) {
    const lines = [];
    while (text.length > width) {
        const at = text.lastIndexOf(' ', width);
        lines.push(text.slice(0, at > 0 ? at : width));
        text = text.slice(at > 0 ? at + 1 : width);
    }
    return text ? [...lines, text] : lines;
}

// The "Game extensions" page, opened by ? before the character is complete.
// False when there is nothing to choose from, so ? keeps its usual meaning.
export async function select_extensions() {
    const { listed } = game.extension_host;
    if (!listed.length)
        return false;
    const restore_screen = remember_screen();
    tty_clear_nhwindow(game.BASE_WINDOW);
    const win = tty_create_nhwindow(NHW_MENU);
    tty_start_menu(win, 0);
    add_menu_str(win, 'Selected extensions are enabled for this game.');
    add_menu_str(win, '');
    listed.forEach((m, i) => {
        tty_add_menu(win, null, i + 1, i < 26 ? String.fromCharCode(97 + i) : 0, 0,
                     ATR_NONE, NO_COLOR, m.name,
                     game.ext.enabled.includes(m.id) ? MENU_ITEMFLAGS_SELECTED : 0);
        for (const line of wrap_text(m.description))
            add_menu_str(win, `    ${line}`);
    });
    tty_end_menu(win, 'Enable which game extensions?');
    const { n, selected } = await tty_select_menu(win, PICK_ANY);
    await tty_destroy_nhwindow(win);
    if (n >= 0) {
        /* a newly chosen module wins over the one it replaces */
        const chosen = (selected ?? []).map(s => listed[s.item - 1].id);
        const before = game.ext.enabled;
        set_enabled(keep_first_of_each_branch([...chosen.filter(id => !before.includes(id)),
                            ...chosen.filter(id => before.includes(id))]));
    }
    restore_screen();
    return true;
}

// Everything on the terminal, and the call that puts it back
function remember_screen() {
    const { grid, cursorCol, cursorRow } = game.nhDisplay, tty = { ...game.ttyDisplay };
    const cells = grid.map(row => row.map(cell => ({ ...cell })));
    const windows = game.tty_wins.map(w => w && { ...w });
    return () => {
        cells.forEach((row, y) => row.forEach((c, x) =>
            game.nhDisplay.setCell(x, y, c.ch, c.color, c.attr)));
        windows.forEach((w, i) => { if (w) Object.assign(game.tty_wins[i], w); });
        Object.assign(game.ttyDisplay, tty);
        game.nhDisplay.setCursor(cursorCol, cursorRow);
    };
}

// --- Loading ---

// The modules made from strings so far.  They are code, not game state:
// importing one URL again gives the same module.
const loaded_modules = globalThis.nethackExtensionModules = [];

const js_url = source => `data:text/javascript,${encodeURIComponent(source)}`;

// A one-line module that exports again what a loaded module exports.
function stub_url(module) {
    let n = loaded_modules.indexOf(module);
    if (n < 0)
        n = loaded_modules.push(module) - 1;
    return js_url(`const m = nethackExtensionModules[${n}];`
        + Object.keys(module).map(name => name === 'default' ? 'export default m.default;'
            : `export const ${name} = m.${name};`).join(''));
}

// Load a module tree from memory, each file after the files it imports.  A
// file becomes a data: URL, where paths mean nothing, so its relative imports
// are pointed at stubs of the files they name.  (Putting those files' own
// URLs there would copy a file into every URL that needs it, 100 MB in all.)
async function import_from_strings(id, files, entry) {
    const stubs = new Map();            // path -> URL of the stub, null while loading
    const load = async path => {
        if (!Object.hasOwn(files, path) || stubs.has(path))
            refuse(id, `cannot import '${path}'`);
        stubs.set(path, null);
        const parts = files[path].split(
            /((?:^|[\s;}])(?:import|export)\b[^'";]*?['"]|\bimport\s*\(\s*['"])(\.\.?\/[^'"\n]+)(?=['"])/);
        for (let i = 2; i < parts.length; i += 3) {
            const target = new URL(parts[i], `file:///${path}`).pathname.slice(1);
            if (!stubs.get(target))
                await load(target);
            parts[i] = stubs.get(target);
        }
        const module = await import(js_url(parts.join('')));
        stubs.set(path, stub_url(module));
        return module;
    };
    return load(entry);
}

const STATE_KEY = v => typeof v === 'string' && /^[a-z][a-z0-9_]{1,31}$/.test(v);
const LEVEL_ID = v => typeof v === 'string' && /^[a-z][a-z0-9-]{1,31}$/.test(v);
const list_of = (test, max = Infinity) =>
    v => Array.isArray(v) && v.length <= max && v.every(test);
const has_fields = tests => v => {
    check_fields('declaration', JSON.stringify(v), v, tests);
    return true;
};
const LEVEL = {
    id: need(LEVEL_ID), displayName: v => is_text(v, 1, 40),
    completionState: need(STATE_KEY), stashState: STATE_KEY, floatState: STATE_KEY,
    reflectionState: STATE_KEY, build: need(v => typeof v === 'function'),
    waterNames: list_of(has_fields({
        name: need(v => /^[a-z][a-z ]{0,29}$/.test(v)),
        area: v => list_of(Number.isInteger)(v) && v.length === 4,
    })),
};
const DEFINITION = {
    id: need(LEVEL_ID), nativeRole: need(v => v === 'sokoban'),
    displayName: need(v => is_text(v, 1, 40)), rulesName: v => is_text(v, 1, 40),
    direction: need(v => v === 'up'),
    conducts: list_of(has_fields({ state: need(STATE_KEY), text: need(v => is_text(v, 1, 60)) }), 4),
    levels: need(v => list_of(has_fields(LEVEL), 5)(v) && v.length > 0),
};

function check_definition(id, definition, replaces) {
    check_fields(id, 'definition', definition, DEFINITION);
    if (replaces && replaces !== definition.nativeRole)
        refuse(id, `replaces '${replaces}' but its definition says '${definition.nativeRole}'`);
    for (const key of ['id', 'completionState', 'stashState', 'floatState', 'reflectionState']) {
        const values = definition.levels.map(l => l[key]).filter(Boolean);
        if (new Set(values).size !== values.length)
            refuse(id, `two levels share one ${key}`);
    }
}

function check_notice(id, { title, text }) {
    if (!is_text(title, 1, 60) || typeof text !== 'string'
        || !text.split('\n').every(line => is_text(line, 0, 79)))
        refuse(id, 'a notice breaks the limits');
}

// Load the enabled modules, once the choice is final, and build their types.
export async function load_extensions() {
    const host = game.extension_host, loaded = [];
    for (const { id, version, name, entry, replaces, files } of host.listed) {
        if (!game.ext.enabled.includes(id))
            continue;
        const module = await import_from_strings(id, files, entry);
        const { content, definition, levels, notices = [], install } = module;
        if (typeof install !== 'function')
            refuse(id, 'its entry does not export install(api)');
        if (definition) {
            check_definition(id, definition, replaces);
            if (host.branch)
                refuse(id, `'${host.branch.id}' already replaces that branch`);
            host.branch = { id, definition };
            for (const level of definition.levels)
                host.builders.set(level.id, { id, build: level.build });
        }
        for (const [level, build] of Object.entries(levels ?? {})) {
            if (!/^[A-Za-z0-9_-]{1,31}$/.test(level) || typeof build !== 'function')
                refuse(id, `bad level builder '${level}'`);
            host.builders.set(level, { id, build });
        }
        const record = { id, version, name, namespace: content?.namespace ?? null };
        game.ext.modules.push(record);
        game.ext.state[id] = { __host_enabled: true };
        host.apis[id] = make_api(id);
        install(host.apis[id]);
        notices.forEach(n => check_notice(id, n));
        host.notices.push(...notices);
        loaded.push([id, content]);
    }
    for (const [id, content] of loaded)
        if (content)
            add_content_types(id, content);
}

// Resume a saved game with the modules it was played with, before anything of
// their types is read.
export async function restore_extensions(saved) {
    game.ext.enabled = saved.enabled;
    for (const { id, version } of saved.modules)
        if (!game.extension_host.listed.some(m => m.id === id && m.version === version))
            refuse(id, `the saved game needs version ${version} of it`);
    for (const { id, version } of saved.modules) {
        const { schema_version: made = version } = saved.state[id];
        if (made !== version)
            refuse(id, `its saved state is of version ${made}, not ${version}`);
    }
    await load_extensions();
    game.ext = { ...saved, modules: game.ext.modules }; /* over what install() has just set */
    game.artilist = null; /* made again with the modules' artifacts */
    artilist();
}

// The current level's mirror images, from what its module saved
export function rebuild_reflections() {
    game.ext.reflections = (branch_state(ext_level()?.reflectionState) ?? [])
        .map(([sx, sy, tx, ty]) => ({ from: [sx, sy], to: [tx, ty], painted: false }));
}

// --- Types: a copy of a native type, then the module's own fields ---

const own_name = (spec) => spec.name ?? spec.id.split(':')[1].replaceAll('_', ' ');

function add_content_types(id, { namespace, objects = [], monsters = [], artifacts = [] }) {
    for (const spec of [...objects, ...monsters, ...artifacts])
        if (typeof spec.id !== 'string' || !spec.id.startsWith(`${namespace}:`))
            refuse(id, `type id '${spec.id}' is outside its namespace`);
    const known = [...M.mons, ...O.objects, ...game.extension_host.artifacts].map(t => t.mod_id);
    const is_new = spec => !known.includes(spec.id);
    objects.filter(is_new).forEach(spec => add_object_type(id, spec));
    monsters.filter(is_new).forEach(spec => add_monster_type(id, spec));
    artifacts.filter(is_new).forEach(spec => add_artifact(id, spec));
}

const type_name = v => is_text(v, 1, 40) && !v.includes(':');
const flag = v => typeof v === 'boolean';
const OBJECT = {
    id: need(type_name_id), like: need(v => typeof v === 'string'), name: type_name,
    weight: v => is_int(v, 0, 30000), cost: v => is_int(v, 0, 30000),
    material: v => materialnm.includes(v), invokable: flag, holds: flag,
    fixed: v => is_text(v, 1, 80),
};
function type_name_id(v) { return /^[a-z][\w-]*:[\w-]+$/.test(v); }

function native_object(id, like) {
    const otyp = find_otyp(like, O.NUM_OBJECTS);
    const barred = [O.COIN_CLASS, O.BALL_CLASS, O.CHAIN_CLASS, O.VENOM_CLASS, O.SPBOOK_CLASS];
    if (otyp < 0 || (otyp !== O.SPE_NOVEL && barred.includes(O.objects[otyp].oc_class)))
        refuse(id, `no type may be like '${like}'`);
    return otyp;
}

function add_object_type(id, spec) {
    check_fields(id, spec.id, spec, OBJECT);
    const like = native_object(id, spec.like), otyp = O.objects.length;
    const is_box = like === O.LARGE_BOX || like === O.CHEST;
    if (spec.holds !== undefined && !is_box)
        refuse(id, `${spec.id}: only a box may declare 'holds'`);
    const name = own_name(spec);
    if (!type_name(name) || O.obj_descr.some(d => d.oc_name === name))
        refuse(id, `the object name '${name}' is taken`);
    O.obj_descr.push({ oc_name: name, oc_descr: null });
    const type = Object.assign(new O.objclass(), O.objects[like], {
        oc_name_idx: otyp, oc_descr_idx: otyp, oc_uname: null, oc_name_known: 1,
        oc_encountered: 1, oc_prob: 0, oc_unique: 0,
        mod_id: spec.id, mod_owner: id, mod_like: like, mod_invokable: !!spec.invokable,
        mod_fixed: spec.fixed ?? null, mod_box: is_box, mod_holds: is_box && spec.holds !== false,
    });
    if (type.oc_class === O.WAND_CLASS)
        type.oc_dir = O.NODIR;
    if (spec.weight !== undefined) type.oc_weight = spec.weight;
    if (spec.cost !== undefined) type.oc_cost = spec.cost;
    if (spec.material !== undefined) type.oc_material = materialnm.indexOf(spec.material);
    O.objects.push(type);
}

// The words an attack, resistance, sound or diet is declared with
const ATTACKS = { claw: M.AT_CLAW, bite: M.AT_BITE, kick: M.AT_KICK, butt: M.AT_BUTT,
    touch: M.AT_TUCH, sting: M.AT_STNG, hug: M.AT_HUGS, spit: M.AT_SPIT, breath: M.AT_BREA,
    gaze: M.AT_GAZE, tentacle: M.AT_TENT, weapon: M.AT_WEAP };
const DAMAGES = { physical: M.AD_PHYS, magic_missile: M.AD_MAGM, fire: M.AD_FIRE,
    cold: M.AD_COLD, sleep: M.AD_SLEE, shock: M.AD_ELEC, poison: M.AD_DRST, acid: M.AD_ACID,
    blind: M.AD_BLND, stun: M.AD_STUN, slow: M.AD_SLOW, paralyze: M.AD_PLYS,
    drain_life: M.AD_DRLI, drain_energy: M.AD_DREN, wound_legs: M.AD_LEGS, stick: M.AD_STCK,
    rust: M.AD_RUST, confuse: M.AD_CONF, drain_dexterity: M.AD_DRDX,
    drain_constitution: M.AD_DRCO, disease: M.AD_DISE, decay: M.AD_DCAY,
    hallucinate: M.AD_HALU, corrode: M.AD_CORR };
const RESISTANCES = { fire: M.MR_FIRE, cold: M.MR_COLD, sleep: M.MR_SLEEP,
    disintegration: M.MR_DISINT, shock: M.MR_ELEC, poison: M.MR_POISON, acid: M.MR_ACID,
    stone: M.MR_STONE };
const SOUNDS = { silent: M.MS_SILENT, bark: M.MS_BARK, mew: M.MS_MEW, roar: M.MS_ROAR,
    growl: M.MS_GROWL, squeak: M.MS_SQEEK, squawk: M.MS_SQAWK, chirp: M.MS_CHIRP,
    hiss: M.MS_HISS, buzz: M.MS_BUZZ, grunt: M.MS_GRUNT, neigh: M.MS_NEIGH, moo: M.MS_MOO,
    wail: M.MS_WAIL };
const DIETS = { none: 0, carnivore: M.M1_CARNIVORE, herbivore: M.M1_HERBIVORE,
    omnivore: M.M1_OMNIVORE, metal: M.M1_METALLIVORE };
const MONSTER = {
    id: need(type_name_id), like: need(v => typeof v === 'string'), name: type_name,
    level: v => is_int(v, 0, 49), speed: v => is_int(v, 0, 60), ac: v => is_int(v, -40, 10),
    magic_resistance: v => is_int(v, 0, 100), alignment: v => is_int(v, -20, 20),
    weight: v => is_int(v, 0, 30000), nutrition: v => is_int(v, 0, 30000),
    flying: flag, breathless: flag, no_corpse: flag, killer: type_name,
    diet: v => Object.hasOwn(DIETS, v), sound: v => Object.hasOwn(SOUNDS, v),
    color: v => color_by_name(v) !== undefined,
    resistances: v => list_of(r => Object.hasOwn(RESISTANCES, r))(v)
        && new Set(v).size === v.length,
    attacks: list_of(has_fields({
        type: need(v => Object.hasOwn(ATTACKS, v)), damage: v => Object.hasOwn(DAMAGES, v),
        dice: need(v => is_int(v, 0, 100)), sides: need(v => is_int(v, 0, 100)),
    }), M.NATTK),
};
// The permonst field each plain number replaces
const MONSTER_FIELDS = { level: 'mlevel', speed: 'mmove', ac: 'ac', magic_resistance: 'mr',
    alignment: 'maligntyp', weight: 'cwt', nutrition: 'cnutrit' };

const with_bit = (bits, bit, on) => on === undefined ? bits : on ? bits | bit : bits & ~bit;

function add_monster_type(id, spec) {
    check_fields(id, spec.id, spec, MONSTER);
    const is_named = name => pm => pm.pmnames.includes(name);
    const like = M.mons.slice(0, M.NUMMONS).find(is_named(spec.like));
    if (!like || (like.geno & M.G_UNIQ))
        refuse(id, `no type may be like '${spec.like}'`);
    const name = own_name(spec);
    if (!type_name(name) || M.mons.some(is_named(name)))
        refuse(id, `the monster name '${name}' is taken`);
    const type = { ...like, pmnames: [null, null, name], pmidx: M.mons.length,
                   mattk: like.mattk.map(a => ({ ...a })),
                   mod_id: spec.id, mod_owner: id, mod_like: like.pmidx,
                   mod_killer: spec.killer ?? null };
    for (const [field, to] of Object.entries(MONSTER_FIELDS))
        if (spec[field] !== undefined)
            type[to] = spec[field];
    type.geno = with_bit((like.geno & ~M.G_GENO) | M.G_NOGEN, M.G_NOCORPSE, spec.no_corpse);
    type.mflags1 = with_bit(with_bit(like.mflags1, M.M1_FLY, spec.flying),
                            M.M1_BREATHLESS, spec.breathless);
    if (spec.diet !== undefined)
        type.mflags1 = (type.mflags1 & ~(M.M1_OMNIVORE | M.M1_METALLIVORE)) | DIETS[spec.diet];
    if (spec.sound !== undefined) type.msound = SOUNDS[spec.sound];
    if (spec.color !== undefined) type.mcolor = color_by_name(spec.color);
    if (spec.resistances)
        type.mresists = spec.resistances.reduce((bits, r) => bits | RESISTANCES[r], 0);
    if (spec.attacks)
        type.mattk = Array.from({ length: M.NATTK }, (_, i) => {
            const { type: how, damage = 'physical', dice, sides } = spec.attacks[i] ?? {};
            return { aatyp: how ? ATTACKS[how] : M.AT_NONE, adtyp: DAMAGES[damage],
                     damn: dice ?? 0, damd: sides ?? 0 };
        });
    type.difficulty = mstrength(type);
    M.mons.push(type);
}

function add_artifact(id, spec) {
    check_fields(id, spec.id, spec, {
        id: need(type_name_id), object: need(v => typeof v === 'string'),
        name: need(type_name), cost: v => is_int(v, 0, 100000), identified: flag,
    });
    const otyp = O.objects.findIndex(o => o.mod_id === spec.object && o.mod_owner === id);
    if (otyp < 0)
        refuse(id, `${spec.id}: '${spec.object}' is not one of its object types`);
    if ([...artilist(), ...game.extension_host.artifacts].some(a => a.name?.toLowerCase() === spec.name.toLowerCase()))
        refuse(id, `the artifact name '${spec.name}' is taken`);
    const none = { aatyp: 0, adtyp: 0, damn: 0, damd: 0 };
    game.extension_host.artifacts.push({
        name: spec.name, otyp, spfx: SPFX_NOGEN | SPFX_RESTR, cspfx: 0, mtype: 0,
        attk: none, defn: { ...none }, cary: { ...none }, inv_prop: 0, alignment: A_NONE,
        role: NON_PM, race: NON_PM, gen_spe: 0, gift_value: 0,
        cost: spec.cost ?? O.objects[otyp].oc_cost, acolor: NO_COLOR,
        mod_id: spec.id, mod_owner: id, mod_identified: !!spec.identified,
    });
}
