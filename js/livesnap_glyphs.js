// livesnap_glyphs.js -- the picture remembered or drawn on a map square, as
// Livesnap names it (FIELDS.md 8.2 RememberedGlyph, DrawnGlyph) and as
// display.js keeps it ({ ch, color, decgfx, ... }).
//
// C keeps one glyph number per square, and Livesnap says what it stands for.
// The port keeps the character and color that were drawn, plus what was drawn
// there: `mndx` for a monster, `otyp` for an object, `ttyp` for a trap,
// `cmapidx` (defsym.h's S_xxx) for terrain.  glyph_to_wire() goes by those;
// glyph_from_wire() finds the character and color again.

import { game } from './gstate.js';
import { AM_SANCTUM, def_warnsyms } from './const.js';
import { mons } from './monsters.js';
import { objects, FIRST_OBJECT, STATUE, CORPSE } from './objects.js';
import { NO_COLOR, CLR_BRIGHT_BLUE } from './terminal.js';
import { def_oc_syms } from './drawing.js';
import { def_monsyms, trap_to_glyph, altar_color, dec_symset, darkroom_glyph, room_cmap_glyph,
    swallow_glyph } from './display.js';
import { align, alignToMask, maskToAlign, mapSymbol, objectType, objectRow, objectClass, species,
    trapType } from './livesnap_fields.js';

const WALL_SETS = ['main', 'Mines', 'Gehennom', 'Fort Ludios', 'Sokoban'];
const WALL_COLORS = [NO_COLOR, 3, 1, 11, 4];    // as dec_wall_color()
// The branches whose walls have a color of their own under DECgraphics
export const wall_set = (uz) => {
    const t = game.dungeon_topology;
    return WALL_SETS[uz.dnum === t.d_mines_dnum ? 1 : game.dungeons[uz.dnum].flags?.hellish ? 2
        : (uz.dnum === t.d_knox_level.dnum && uz.dlevel === t.d_knox_level.dlevel) ? 3
            : uz.dnum === t.d_sokoban_dnum ? 4 : 0];
};
// defsym.h symbols: engravings, an altar, and the first of the eight that
// surround a swallowed hero
const S_engroom = 21, S_engrcorr = 24, S_altar = 33;
const S_sw_tl = mapSymbol.get('swallow top left');

// defsym.h symbols 0..48 as display.js draws them: "<DECgraphics character>
// <plain character> <color>", where one character serves both when the DEC
// set has none of its own.  '-' is no color.
const CMAP = [
    '  -', 'x|-', 'q--', 'l--', 'k--', 'm--', 'j--', 'n--', 'v--', 'w--', 'u|-', 't|-',
    '~.7', 'a-3', 'a|3', '++3', '++3', '|#6', 'g#2', '~.-', '~.-', '``-', '##7', '##f', '##-',
    '<<7', '>>7', 'y<3', 'z>3', '<<b', '>>b', 'y<b', 'z>b', '{_7', '||f', '\\\\b', '{{f', '{{c',
    '`}4', '~.6', '`}1', '`}9', '~#3', '~#3', '##3', '##3', '  6', '##7', '`}c',
];
CMAP[86] = '##a';   // S_poisoncloud
const isWall = i => i >= 1 && i <= 11;

// the symbols display.js knows by name
const NAMED = { 0: 'S_stone', 19: 'S_room', 20: 'S_darkroom', 22: 'S_corr', 23: 'S_litcorr' };

// The picture of map symbol i; `altar` is an altar's alignment mask.
function terrain_picture(i, wallSet, altar) {
    if (i === 20)
        return darkroom_glyph(room_cmap_glyph(19));
    const s = CMAP[i];
    if (!s)
        throw new Error(`Livesnap: a remembered map symbol ${i} is not ported yet`);
    const dec = s[0] !== s[1] && dec_symset();
    const color = isWall(i) ? (dec ? WALL_COLORS[Math.max(0, WALL_SETS.indexOf(wallSet))] : NO_COLOR)
        : i === S_altar ? altar_color(altar) : s[2] === '-' ? NO_COLOR : parseInt(s[2], 16);
    return { ch: dec ? s[0] : s[1], color, decgfx: dec, cmapidx: i,
             ...(i === S_altar && { altar }), ...(NAMED[i] && { cmap: NAMED[i] }) };
}

// The wire form of glyph g; `wallSet` names the branch's walls.
export function glyph_to_wire(g, wallSet) {
    if (!g || g.unexplored) return { kind: 'unexplored' };
    if (g.nothing) return { kind: 'nothing' };
    if (g.kind === 'invisible' || g.invisible) return { kind: 'invisible monster' };
    if (g.kind === 'warning') return { kind: 'warning', level: Number(g.ch) };
    if (g.swallower !== undefined)
        return { kind: 'swallow', species: species.put(g.swallower), symbol: mapSymbol.put(S_sw_tl + g.part) };
    if (g.ttyp !== undefined) return { kind: 'trap', trap: trapType.put(g.ttyp) };
    if (g.kind === 'engr' || g.engr)
        return { kind: 'terrain', symbol: mapSymbol.put(g.ch === '#' ? S_engrcorr : S_engroom) };
    if (g.otyp !== undefined && g.otyp !== null)
        return { kind: 'object', detail: object_detail(g), pileTop: !!g.piletop };
    if (g.mndx !== undefined && g.mndx !== null)
        return { kind: 'monster', species: species.put(g.mndx), gender: g.female ? 'female' : 'male',
                 presentation: g.form ?? 'normal' };
    if (g.cmapidx === undefined || g.cmapidx === null)
        return { kind: 'unexplored' };
    const w = { kind: 'terrain', symbol: mapSymbol.put(g.cmapidx) };
    if (isWall(g.cmapidx)) w.wallSet = wallSet;
    if (g.cmapidx === S_altar)
        w.altarAlignment = (g.altar & AM_SANCTUM) === AM_SANCTUM ? null : align.put(maskToAlign(g.altar));
    return w;
}
// Which object, without telling more than the hero has seen: an unidentified
// type goes by its class or by an appearance.
function object_detail(g) {
    if (g.otyp === CORPSE) return { kind: 'corpse', species: species.put(g.corpsenm) };
    if (g.otyp === STATUE)
        return { kind: 'statue', species: species.put(g.corpsenm), gender: g.female ? 'female' : 'male' };
    if (g.otyp > 0 && g.otyp < FIRST_OBJECT) // the class's generic glyph
        return { kind: 'object class', objectClass: objectClass.put(g.otyp) };
    const key = objectRow.put(g.otyp);
    return key.includes(' appearance: ') ? { kind: 'appearance', appearance: key } : { kind: 'object', object: key };
}

// display.js's glyph for a wire form, in the shape of loc.remembered_glyph
// plus the `kind` that show_glyph() takes.
export function glyph_from_wire(w) {
    switch (w.kind) {
    case 'unexplored': return undefined;
    case 'nothing': return { ch: ' ', color: NO_COLOR, decgfx: false, nothing: true };
    case 'invisible monster': return { ch: 'I', color: NO_COLOR, decgfx: false, invisible: true };
    case 'warning':
        return { ch: game.warnsyms?.[w.level] ?? def_warnsyms[w.level].ch, color: def_warnsyms[w.level].color,
                 decgfx: false, kind: 'warning' };
    case 'trap': return trap_to_glyph({ ttyp: trapType.get(w.trap) });
    case 'terrain': {
        const i = mapSymbol.get(w.symbol);
        if (i === S_engroom || i === S_engrcorr)
            return { ch: i === S_engrcorr ? '#' : '`', color: CLR_BRIGHT_BLUE, decgfx: false, engr: true };
        return terrain_picture(i, w.wallSet, w.altarAlignment ? alignToMask(align.get(w.altarAlignment)) : AM_SANCTUM);
    }
    case 'object': {
        const d = w.detail;
        const g = { decgfx: false, obj: true, piletop: !!w.pileTop };
        if (d.kind === 'corpse' || d.kind === 'statue') {
            const corpsenm = species.get(d.species), mon = mons[corpsenm], stone = d.kind === 'statue';
            return { ...g, ch: stone ? def_monsyms[mon.mlet] : def_oc_syms[objects[CORPSE].oc_class],
                     color: (stone ? objects[STATUE].oc_color : mon.mcolor) ?? NO_COLOR,
                     otyp: stone ? STATUE : CORPSE, corpsenm, ...(stone && { female: d.gender === 'female' }) };
        }
        const otyp = d.kind === 'object class' ? objectClass.get(d.objectClass)
            : d.kind === 'appearance' ? objectRow.get(d.appearance) : objectType.get(d.object);
        return { ...g, ch: def_oc_syms[objects[otyp].oc_class], color: objects[otyp].oc_color,
                 generic: otyp > 0 && otyp < FIRST_OBJECT - 1, otyp };
    }
    case 'monster': {
        const mndx = species.get(w.species);
        return { ch: def_monsyms[mons[mndx].mlet], color: mons[mndx].mcolor ?? NO_COLOR, decgfx: false,
                 kind: 'mon', mndx, female: w.gender === 'female',
                 ...(w.presentation !== 'normal' && { form: w.presentation }) };
    }
    case 'swallow': return swallow_glyph(species.get(w.species), mapSymbol.get(w.symbol) - S_sw_tl);
    default: throw new Error(`Livesnap: a drawn "${w.kind}" glyph is not ported yet`);
    }
}
