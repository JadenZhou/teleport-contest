// livesnap_objects.js -- the object fields whose meaning depends on the
// object's type (FIELDS.md 7).
//
// C uses obj->spe, corpsenm and a few bits for different things: spe is a
// ring's enchantment, a tin's preparation, a box's special contents.  For each
// object type the registry gives a `stateKind`, which says what spe and
// corpsenm stand for, and `conditionSemantics`, which says it of the bits for
// damage, locks and traps.  FIELDS_BY_STATE_KIND below has the codecs of each stateKind.
//
// A value with no meaning for its type (a leftover, or a wizard-mode wish) is
// kept as it is in `unmodeledState`.

import { ENUMS, keyed, labels, objectInfo, speciesOrNull, species } from './livesnap_fields.js';

const NON_PM = -1;

const candy = keyed(ENUMS.candyWrapper.map(e => [e.cIndex, e.key]));
const tinPreparation = ENUMS.tinPreparation.map(e => e.key);
// corpse, statue and figurine: spe & CORPSTAT_GENDER
const CORPSTAT_HISTORIC = 4;
const statueGender = labels('unspecified', 'female', 'male', 'neuter');
const boxContents = labels('ordinary', "Schrodinger's cat", 'royal coffers');
const mailOrigin = labels('normal', 'bones or wish', 'written');
const pickupState = labels('untouched', 'picked up');

// The parts of a kind each have put(object, wire, unmodeled), where
// `unmodeled` is the unmodeledState, and get(wire, object).
//
// A number kept whole by its field when it lies in lo..hi; anything else is
// written as `lo` and the true value goes to unmodeledState.
const numberField = (field, key, lo, hi, codec) => ({
    put(o, w, unmodeled) {
        const v = o[key] || 0, fits = v >= lo && v <= hi;
        w[field] = codec ? codec.put(fits ? v : lo) : fits ? v : lo;
        if (!fits) unmodeled[key] = v;
    },
    get(w, o) { o[key] = codec ? codec.get(w[field]) : w[field] ?? 0; },
});
const yes = { put: v => !!v, get: v => (v ? 1 : 0) }, no = { put: v => !v, get: v => (v ? 0 : 1) };
// The species in corpsenm
const speciesField = (field, codec = species) => ({
    put(o, w) { w[field] = codec.put(o.corpsenm ?? NON_PM); },
    get(w, o) { o.corpsenm = codec.get(w[field]); },
});
// A body's gender, in the low two bits of spe, and whether a statue is historic
const genderField = (extra = {}) => ({
    put(o, w, unmodeled) {
        const spe = o.spe || 0, rest = spe & ~(3 | (extra.historic || 0));
        w.gender = statueGender.put(spe & 3);
        if (extra.historic) w.historic = !!(spe & extra.historic);
        if (rest) unmodeled.spe = spe;
    },
    get(w, o) { o.spe = statueGender.get(w.gender) | (w.historic ? CORPSTAT_HISTORIC : 0); },
});
const INT = 2 ** 31;
const spe = (field, lo, hi, codec) => numberField(field, 'spe', lo, hi, codec);
const studied = numberField('studyCount', 'spestudied', 0, INT);
const FIELDS_BY_STATE_KIND = {
    none: [],
    enchantment: [spe('enchantment', -INT, INT)],
    charges: [spe('charges', -INT, INT)],
    corpse: [speciesField('species'), genderField()],
    statue: [speciesField('species'), genderField({ historic: CORPSTAT_HISTORIC })],
    figurine: [speciesField('species'), genderField()],
    egg: [speciesField('species', speciesOrNull), {
        put(o, w, unmodeled) {
            w.laidByHero = o.spe === 1;
            w.royalJellyUpgraded = o.spe === 2;
            if (o.spe && o.spe !== 1 && o.spe !== 2) unmodeled.spe = o.spe;
        },
        get(w, o) { o.spe = w.laidByHero ? 1 : w.royalJellyUpgraded ? 2 : 0; },
    }],
    tin: [speciesField('species', speciesOrNull), {
        put(o, w, unmodeled) {
            const v = o.spe || 0, filled = o.corpsenm >= 0;
            w.tinContents = v === 1 ? 'spinach' : filled ? 'monster' : 'empty';
            w.preparation = (v < 0 && filled && tinPreparation[-v - 1]) || null;
            if (v && v !== 1 && !w.preparation) unmodeled.spe = v;
        },
        get(w, o) {
            o.spe = w.tinContents === 'spinach' ? 1
                : w.preparation ? -tinPreparation.indexOf(w.preparation) - 1 : 0;
        },
    }],
    fruit: [spe('fruit', -INT, INT, { put: n => `fruit:${n}`, get: id => Number(id.slice(6)) })],
    'candy wrapper': [spe('wrapper', 1, candyLast(), candy)],
    towel: [spe('wetness', 0, 7)],
    candelabrum: [spe('attachedCandles', 0, 7)],
    'magic lamp': [spe('djinniPresent', 0, 1, yes)],
    'special container': [spe('specialContents', 0, 2, boxContents)],
    leash: [],                      // a reference: see leashedMonster in the callers
    'potion origin': [numberField('fromSink', 'fromsink', 0, 1, yes)],
    'spellbook study': [studied],
    novel: [numberField('novelIndex', 'corpsenm', -INT, INT), studied],
    'scare monster scroll': [spe('pickupState', 0, 1, pickupState)],
    'mail scroll': [spe('provenance', 0, 2, mailOrigin)],
    venom: [spe('createdByHero', 0, 1, yes)],
    'light origin': [spe('transformedFromSpecialLight', 0, 1, no)],
    'stack variant': [spe('stackVariant', 0, 7)],
};
function candyLast() { return ENUMS.candyWrapper.at(-1).cIndex; }
// The kinds whose parts take care of obj->spe
const usesSpe = kind => !['none', 'potion origin', 'spellbook study', 'novel', 'leash'].includes(kind);

// JS keeps C's aliases of one bit-field under their own names.
const COUNTED = ['recharged', 'on_ice'], DAMAGE1 = ['oeroded', 'odiluted', 'orotten'],
    DAMAGE2 = ['oeroded2', 'norevive'], TRAPPED = ['otrapped'], BROKEN = ['obroken', 'degraded_horn'];
// The value of a bit-field, whichever of its names was used
const either = (o, names) => names.reduce((v, k) => v || Number(o[k]) || 0, 0);

// Adds to w the fields of o's kind, its condition and its unmodeledState.
export function type_fields_to_wire(o, w) {
    const { stateKind, conditionSemantics: sem } = objectInfo(o.otyp);
    const unmodeled = {};
    for (const part of FIELDS_BY_STATE_KIND[stateKind]) part.put(o, w, unmodeled);
    if (!usesSpe(stateKind) && o.spe) unmodeled.spe = o.spe;
    if (!['spellbook study', 'novel'].includes(stateKind) && o.usecount) unmodeled.usecount = o.usecount;
    if (o.wishedfor && !unmodeled.usecount) unmodeled.usecount = o.wishedfor;
    if (o.bypass) unmodeled.bypass = 1;
    const trapped = either(o, TRAPPED), broken = either(o, BROKEN), count = either(o, COUNTED);
    if (trapped && sem.hazard === 'none') unmodeled.otrapped = 1;
    if (broken && sem.broken === 'none') unmodeled.obroken = 1;
    if (o.olocked && sem.broken !== 'broken lock') unmodeled.olocked = 1;
    w.condition = {
        primaryDamage: either(o, DAMAGE1), secondaryDamage: either(o, DAMAGE2), damageProof: !!o.oerodeproof,
        rechargeCount: count, onIce: sem.recharge === 'on ice' && !!count,
        locked: !!o.olocked && !unmodeled.olocked, broken: !!broken && !unmodeled.obroken,
        hazardActive: !!trapped && !unmodeled.otrapped,
    };
    w.unmodeledState = unmodeled;
}

export function type_fields_from_wire(w, o) {
    const { stateKind, conditionSemantics: sem } = objectInfo(o.otyp);
    const c = w.condition, bit = v => (v ? 1 : 0);
    o.spe = 0;
    for (const part of FIELDS_BY_STATE_KIND[stateKind]) part.get(w, o);
    o[{ dilution: 'odiluted', rot: 'orotten' }[sem.primaryDamage] ?? 'oeroded'] = c.primaryDamage;
    o[sem.secondaryDamage === 'revival prevented' ? 'norevive' : 'oeroded2'] = c.secondaryDamage;
    o[sem.recharge === 'on ice' ? 'on_ice' : 'recharged'] = c.rechargeCount;
    o.otrapped = bit(c.hazardActive);
    o[sem.broken === 'degraded horn' ? 'degraded_horn' : 'obroken'] = bit(c.broken);
    o.oerodeproof = bit(c.damageProof);
    o.olocked = bit(c.locked);
    Object.assign(o, w.unmodeledState);
}
