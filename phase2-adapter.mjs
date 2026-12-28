// phase2-adapter.mjs -- the Phase II judge's entry point (phase2/README.md).
// The interactive session itself is js/phase2_session.js, whose header is an
// overview of sessions, undo and Livesnap.
//
// The published tables are read first: the modules imported below build their
// own tables from them as they load.
import { readFileSync } from 'node:fs';
import { format } from './js/livesnap_format.js';

const published = name => JSON.parse(readFileSync(new URL(`./phase2/state/${name}`, import.meta.url), 'utf8'));
format.registry = published('nethack-5.0.0.json');
format.schema = published('livesnap.schema.json');

export const { createSession, importLivesnap } = await import('./js/phase2_session.js');
