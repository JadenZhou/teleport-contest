#!/usr/bin/env node
// first-miss.mjs -- the first screen of a recording that differs from C, rows side by side.
//   node tools/phase2/first-miss.mjs <recorded session.json ...>
import { readFileSync } from 'node:fs';
import { runSegment } from '../../js/jsmain.js';
import { InMemoryStorage } from '../../js/storage.js';
import { decodeScreen, renderCell } from '../../frozen/screen-decode.mjs';
import { screensVisuallyEqual, cursorsEqual } from '../rule/screens.mjs';
const rows = s => decodeScreen(s).map(r => r.map(renderCell).join('').trimEnd());
for (const f of process.argv.slice(2)) {
    const storage = new InMemoryStorage(); let shown = false;
    for (const [n, seg] of JSON.parse(readFileSync(f)).segments.entries()) {
        const g = await runSegment({ ...seg, storage });
        const js = g.getScreens(), cur = g.getCursors();
        const k = seg.steps.findIndex((st, i) => !screensVisuallyEqual(js[i] || '', st.screen) || !cursorsEqual(st.cursor, cur[i]));
        if (k < 0) continue;
        console.log(`== ${f.split('/').pop()} seg ${n} step ${k}/${seg.steps.length} keys ${JSON.stringify(seg.moves.slice(Math.max(0, k - 12), k))} cursor js ${cur[k]} c ${seg.steps[k].cursor} ${g.stopError ? 'STOP ' + g.stopError.message : ''}`);
        const a = rows(js[k] || ''), b = rows(seg.steps[k].screen); let m = 0;
        a.forEach((l, y) => { if (l !== b[y] && m++ < 5) console.log(`  js|${l}\n  c |${b[y]}`); });
        shown = true; break;
    }
    if (!shown) console.log(`== ${f.split('/').pop()} all match`);
}
