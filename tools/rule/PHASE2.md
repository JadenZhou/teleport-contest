# Phase II plan (written 2026-12-22, deadline 2026-12-31 19:00 ET = 2027-01-01 00:00 UTC)

Read `phase2/README.md` in full first. It is the contract. METHOD.md's porting rules and
decisions A–H still apply to all porting work.

## Scoring, and what it means for us
`Total = Correctness (Base + Extension + Livesnap + Undo, 25 points each) × (Delta Efficiency + Diff Readability) / 100`.
- **Delta Efficiency:** the first 256 KiB of added bytes (comments stripped, whitespace
  normalized) in `js/` + `phase2-adapter.mjs` since Phase I commit `96ceafc` earns all 50
  points. Check it with `node phase2/score-diff.mjs 96ceafcb1a01ecd73f26e31d67e55da5bbe10070`
  before every push. `package.json` declares `"phase2": {"sources": ["js"]}`, so tools/,
  sessions*/ and nethack-c/ don't count. Deletions are free.
- **Diff Readability:** Haiku answers questions about how the Livesnap, Undo and Extension
  changes work. Keep those changes in clearly named files and functions with short
  "what/why" comments. Don't churn existing code.
- **The adapter is the gate to any score.** A revision that can't load scores nothing.
- **Every scored session is private.** Build ground truth with the Phase II recorder.

## Order of work (points per day)
1. **Adapter (do first, push as soon as `node phase2/run-example.mjs` loads):**
   `phase2-adapter.mjs` at the repo root exports `createSession(config, context)` and
   `importLivesnap(record, config, context)`, each returning `{ session, observation }`.
   The engine already supports interactive input:
   - `js/input.js` `nhgetch()` fires `game._preNhgetchHook` before each key read.
   - The frozen `js/terminal.js` `readKey()` waits on a promise when the queue is empty
     (`isWaitingForInput`, `waitEpoch`).
   - The terminal grid holds `{ch, color, attr}`. Map color 8, <0 or >15 to `'default'`
     like `serialize()`. Cursor comes from `cursorRow`/`cursorCol`.
   - `parse()` in `js/cmd.js` sets `game.iflags.in_parse` while reading a top-level command:
     phase `'command'`, but `'prompt'` once a count is partly typed. The game ending gives
     `'terminal'`.
   - `rng`: canonical calls since the last observation (strip `@` caller tags).
   - `animationFrames`: frames captured by `animationFrame()` since the last observation.
   - Honor `config.tzOffset`, `configfile_path` (default `/home/rodney/.nethackrc`; this
     **replaces decision H's hard-coded path**), `unix_username` and `historyLimit`.
   - No module-level state may leak between sessions in the same process (the judge reuses
     the module graph).

   `exportLivesnap`/`importLivesnap` may throw "not ported yet" at first. Undo can start as
   below.
2. **Undo by deterministic replay (fast 15 correctness points):** the engine is deterministic
   given config plus keys. Keep the list of keys per completed move. `#undo N` / `^Z` means:
   rebuild a fresh engine and replay the keys of the kept moves. That's correct by
   construction, including PRNG rewind. Then add the conduct counter, the redo tail and the
   `!undo` option per `phase2/UNDO.md`. Optimize later (checkpoints, then state snapshots)
   for the 10 performance points.
3. **Recorder and ground truth:** `bash nethack-c/build-recorder.sh` now builds the Phase II
   C checkpoint (`f08b2abe`). It installs sysconf itself, but check `WIZARDS=*`. Re-record
   public recipes (`sessions/`), the dev recipes and some probe recipes into new
   Phase II sets under `~/code/teleport-research/p2-sessions-*`. Keep a few private recipes
   coordinator-only. Base gate: `progress.mjs --sessions <p2 set> --gate <p2 baseline>`.
   Re-record the baseline first; Phase I recordings are obsolete.
4. **Base (upstream C changes):** port the C diff `16ff59115..f08b2abe` (see
   `phase2/BUGFIXES.md`) function by function, faithfully. Rank by screens blocked on the
   Phase II sets.
5. **Extension host:** implement `phase2/extensions/API.md`'s host side so
   `phase2/extensions/quendor/` runs. It loads modules from `config.jsModules` via
   `data:` URL imports. Don't hard-code Quendor.
6. **Livesnap:** `phase2/state/FIELDS.md`. Export first (12.5 points: semantic
   comparison), then import (12.5 points). Use the schema and derivations table.

## Gates for every merge
`node phase2/run-example.mjs` must load and not regress; there must be no Base regression on
the Phase II public/dev sets; `score-diff` must stay ≤ 256 KiB (or note the cost); and no
module-level state may leak between sessions. Push each passing merge to `main`. The judge
checks every 8 hours.

## Owner-only items (not for agents)
- The participant form (private): name, email, mailing address.
- `REFLECTION.md`: the owner writes it in their own words. The organizers warn that a high
  AI-detection score could be a disadvantage. Agents can collect numbers and timelines in
  `~/code/teleport-research/notes/reflection-facts.md`.
