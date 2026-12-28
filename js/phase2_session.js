// phase2_session.js -- interactive sessions for the Phase II judge.
//
// A session is one running game that is suspended whenever it waits for a
// key.  step(key) hands the waiting game one key, lets it run until it waits
// again (or ends), and reports what changed as an `observation`.

import { game } from './gstate.js';
import { NethackGame } from './jsmain.js';
import { GameDisplay } from './game_display.js';
import { moveloop_core, resume_at_command } from './allmain.js';
import { getRngLog } from './rng.js';
import { resetInputState } from './input.js';
import { InMemoryStorage } from './storage.js';
import { takeCheckpoint, restoreCheckpoint } from './checkpoint.js';
import { export_livesnap, recordConfig } from './livesnap_export.js';
import { MODULES, check_bundle, requirements } from './livesnap_schema.js';
import { restore_from_record } from './livesnap_import.js';
import { History, parseHistoryCommand, countBeforeUndoKey } from './undo.js';
import { ATTR_DARK_GRAY } from './display.js';

const NO_COLOR = 8;                 // the terminal grid's "default" color
const VISIBLE_ON_BLANK = 1 | 4;     // inverse and underline show on a space

// One grid cell in the judge's closed { ch, color, attr } form.
function observedCell({ ch, color, attr }) {
    if (ch === ' ' && !(attr & VISIBLE_ON_BLANK))
        return { ch, color: 'default', attr: 0 };
    const isDefault = color === NO_COLOR || color < 0 || color > 15;
    if (attr & ATTR_DARK_GRAY)
        return { ch, color: 8, attr: attr & 7 };
    return { ch, color: isDefault ? 'default' : color, attr: attr & 7 };
}

// The terminal as the judge compares it.
function observedScreen(display) {
    return {
        cells: display.grid.map(row => row.map(observedCell)),
        cursor: {
            row: Math.min(Math.max(display.cursorRow, 0), 23),
            col: Math.min(Math.max(display.cursorCol, 0), 79),
            visible: true,
        },
    };
}

// A game that reports each wait for a key instead of collecting a replay.
class InteractiveGame extends NethackGame {
    constructor(config, storage) {
        super({ ...config, storage });
        this.display = new GameDisplay(null);
        this._pendingDisplay = this.display;
        this._frames = [];
        this._rngSeen = 0;
        this._commandsSeen = 0;
        this.stopError = null;      // unported C or a panic: the game is stuck
        this.historyRequest = null; // #undo or #redo was entered
        this.extcmdCancelled = false; // the last # prompt was left empty
    }

    // C ref: nh_delay_output() -- one animation frame
    async animationFrame() {
        this._frames.push(observedScreen(this.display));
    }

    // nhgetch() calls this before each key it reads.  The game stays parked
    // here until feed() wakes it, so one that is closed or abandoned (undo)
    // never runs again and can't disturb the game that replaced it.
    _installCaptureHook() {
        game._animationFrame = () => this.animationFrame();
        game._preNhgetchHook = () => {
            // rhack() counts the commands it asks parse() for, so the first
            // key read there starts a command; any other answers a prompt.
            const atBoundary = game.iflags.in_parse && game.commands_read !== this._commandsSeen;
            if (atBoundary)
                this._commandsSeen = game.commands_read;
            this._settle(atBoundary ? 'command' : 'prompt');
            return new Promise(wake => { this._wake = wake; });
        };
        game._extcmdHook = line => this._onExtendedCommand(line);
    }

    // tty_get_ext_cmd() passes each entered # line here first.  #undo and
    // #redo abandon this game where it stands: the session rebuilds the
    // position asked for.  With the undo option off the bare forms do
    // nothing and the counted ones are unknown commands.
    async _onExtendedCommand(line) {
        this.extcmdCancelled = line === '' || line[0] === '\x1b';
        const request = parseHistoryCommand(line);
        if (!request || (request.counted && !undoEnabled()))
            return;
        this.historyRequest = undoEnabled() ? request : { ...request, count: 0 };
        this._settle('prompt');
        await new Promise(() => {}); // this game never resumes
    }

    // Report the state the game stopped in to whoever is awaiting it.
    _settle(phase) {
        const log = getRngLog();
        this._resolve({
            phase,
            turn: game.moves || 0,
            screen: observedScreen(this.display),
            rng: log.slice(this._rngSeen).map(call => call.replace(/ @ .*$/, '')),
            animationFrames: this._frames,
        });
        this._rngSeen = log.length;
        this._frames = [];
    }

    _nextObservation() {
        return new Promise(resolve => { this._resolve = resolve; });
    }

    // Start the game; resolves at its first wait for a key.
    launch() {
        resetInputState();
        return this._run(() => this.start());
    }

    // Run again a game whose state was put back at a command boundary.  The
    // interrupted one stays parked forever.
    // Starts from a Livesnap record.
    launchFrom(record) {
        resetInputState();
        return this._run(async () => {
            await this._start(() => restore_from_record(record));
            await this.resume_play();
        });
    }
    resume_play() {
        this._commandsSeen = -1;
        this._rngSeen = getRngLog().length;
        this._frames = [];
        return resume_at_command();
    }

    resume() {
        this.historyRequest = null;
        this._commandsSeen = -1;
        this._rngSeen = getRngLog().length;
        this._frames = [];
        return this._run(resume_at_command);
    }

    // Play from `begin` to the end of the game; resolves at the first wait.
    _run(begin) {
        const first = this._nextObservation();
        this._play(begin).then(() => this._settle('terminal'), (e) => {
            this.stopError = e;
            this._settle('prompt');
        });
        return first;
    }

    async _play(begin) {
        await begin();
        while (!game.program_state.gameover && !game.program_state.exiting)
            await moveloop_core();
    }

    // Give the waiting game one key; resolves at its next wait.
    feed(key) {
        const next = this._nextObservation();
        this.display.pushKey(key.charCodeAt(0));
        this._wake();
        return next;
    }
}

// What undo and redo report: the boundary as first shown, with no gameplay.
function atRest(observation) {
    return { ...observation, rng: [], animationFrames: [] };
}

// Everything in a storage, and putting it back: undo also takes back what the
// undone moves did to the game's files.
function readStorage(storage) {
    return Array.from({ length: storage.length }, (_, i) => storage.key(i))
        .map(key => [key, storage.getItem(key)]);
}
function writeStorage(storage, files) {
    for (const [key] of readStorage(storage))
        storage.removeItem(key);
    for (const [key, value] of files)
        storage.setItem(key, value);
}

class Session {
    constructor(config, storage = new InMemoryStorage()) {
        this.config = config;
        this.storage = storage;
        this.history = new History(config.historyLimit);
        this.typed = '';            // keys of the move being entered
        this.branching = false;     // that move discards waiting redo moves
    }

    async launch() {
        this.engine = new InteractiveGame(this.config, this.storage);
        return this._arrive(await this.engine.launch());
    }

    async launchFrom(record) {
        this.engine = new InteractiveGame(this.config, this.storage);
        const first = atRest(await this.engine.launchFrom(record));
        if (this.engine.stopError)
            throw this.engine.stopError;
        return this._arrive(first);
    }

    // Why the game is stuck, for development tools; null while it runs.
    get stopError() { return this.engine?.stopError ?? null; }

    async step(key) {
        // An ended or stuck game reads no more keys; its screen stays.
        if (this.current.phase === 'terminal' || this.engine.stopError)
            return (this.current = atRest(this.current));
        const undoCount = this._undoKeyCount(key);
        if (undoCount)
            return this._travel(-undoCount);

        // The first key of a move played after an undo marks the branch.
        if (!this.typed && this.history.canRedo) {
            this.branching = true;
            markBranch();
        }
        this.typed += key;
        const observation = await this.engine.feed(key);

        const request = this.engine.historyRequest;
        if (request)
            return this._travel(request.kind === 'undo' ? -request.count : request.count);
        return this._arrive(observation);
    }

    // How many moves the undo key takes back here; 0 if it is an ordinary key.
    _undoKeyCount(key) {
        const undoKey = game.Cmd?.swap_yz ? '\x19' : '\x1a';
        if (key !== undoKey || !undoEnabled() || this.history.at < 0
            || (this.typed && !game.iflags.in_parse))
            return 0;
        return countBeforeUndoKey(this.typed, game.Cmd.num_pad) ?? 0;
    }

    // The game waits again after a key; file the move if that finished one.
    _arrive(observation) {
        this.current = observation;
        if (observation.phase !== 'command')
            return observation;
        const { history, typed, branching } = this;
        const cancelled = history.at >= 0 && this.engine.extcmdCancelled;
        if (cancelled && history.canRedo)
            return this._travel(0);     // as if # had never been typed
        if (cancelled)
            history.extendCurrent(typed, observation);
        else
            history.record(typed, branching, observation);
        if (history.needsCheckpoint || history.current.checkpoint)
            this._keepCheckpoint();
        this._beginMove();
        return observation;
    }

    _beginMove() {
        this.typed = '';
        this.branching = false;
        this.engine.extcmdCancelled = false;
    }

    // Undo (count < 0), redo (count > 0), or drop a half-typed command (0).
    async _travel(count) {
        const from = this.history.at;
        const target = this.history.go(count);
        if (this.typed || this.history.at !== from)
            await this._restore();
        this._beginMove();
        return (this.current = atRest(target.observation));
    }

    // Bring the game to the history's current boundary.  It then keeps a
    // checkpoint there, since players tend to return to the same place.
    async _restore() {
        const { checkpoint, moves } = this.history.route();
        restoreCheckpoint(checkpoint.state);
        writeStorage(this.storage, checkpoint.files);
        await this.engine.resume();
        for (const { keys, branch } of moves) {
            if (branch)
                markBranch();
            for (const key of keys)
                await this.engine.feed(key);
        }
        if (moves.length)
            this._keepCheckpoint();
    }

    _keepCheckpoint() {
        this.history.current.checkpoint =
            { state: takeCheckpoint(), files: readStorage(this.storage) };
    }

    async exportLivesnap() {
        if (this.current.phase !== 'command' || this.typed)
            throw new Error('exportLivesnap() works only when the game waits for a command');
        return export_livesnap(this.config, undoEnabled());
    }

    async close() {
        this.engine = null;
        resetInputState();
    }
}

// OPTIONS=undo, on unless turned off
function undoEnabled() {
    return game.iflags?.undo !== false;
}

// Count one more resumption of play after an undo (conduct.reserved1).
function markBranch() {
    game.u.uconduct.reserved1 = (game.u.uconduct.reserved1 || 0) + 1;
}

export async function createSession(config, context = {}) {
    const session = new Session(config, context.storage);
    return { observation: await session.launch(), session };
}

export async function importLivesnap(record, config, context = {}) {
    const game = readRecord(record);
    const session = new Session(launchConfig(record, config), context.storage);
    return { observation: await session.launchFrom({ ...record, game }), session };
}

// The record's game with its defaults written out, once the record has been
// found well formed.
const SIZE_LIMIT = 32 * 1024 * 1024;
function readRecord(record) {
    const refuse = why => { throw new Error(`importLivesnap: ${why}`); };
    if (record?.format !== 'mazes-phase2-session-3')
        refuse('not a mazes-phase2-session-3 record');
    if (!record.config || !record.game || typeof record.settings?.historyEnabled !== 'boolean')
        refuse('the record lacks config, settings or game');
    if (JSON.stringify(record).length > SIZE_LIMIT)
        refuse('the record is over 32 MiB');
    const [problems, game] = check_bundle(record.game);
    if (problems.length)
        refuse(`malformed game: ${problems.slice(0, 3).join('; ')}`);
    const { levels, currentLevel } = game.manifest;
    if (levels.some(l => game.parts[l.part.partId]?.levelId !== l.levelId) || !levels.some(l => l.levelId === currentLevel))
        refuse('the manifest names a level the record lacks');
    if (String(game.manifest.requirements) !== String(requirements(game.parts)))
        refuse("the manifest's requirements are not the extensions the record carries");
    const { modules = [], moduleState = {} } = game.parts.global.extensions[MODULES] ?? {};
    const ids = String(modules.map(m => m.id));
    if ((game.parts.global.extensions[MODULES] && !ids) || ids !== String((record.config.jsModules ?? []).map(m => m.id)))
        refuse('its configuration and its game name different modules');
    if (String(Object.keys(moduleState).sort()) !== String(modules.map(m => m.id).sort())
        || Object.values(moduleState).some(s => s.__host_enabled !== true))
        refuse("its modules' state is not of those modules");
    return game;
}

// The configuration to run a record with: its own, plus the host's history
// limit.  A configuration that differs in anything else is refused.
function launchConfig(record, config) {
    if (!config)
        return record.config;
    const ours = recordConfig(config), theirs = recordConfig(record.config);
    for (const k of new Set([...Object.keys(ours), ...Object.keys(theirs)]))
        if (k !== 'jsModules' && ours[k] !== theirs[k])
            throw new Error(`importLivesnap: config.${k} differs from the record's`);
    // the modules the game was played with, in the same order and unchanged;
    // others may stand among them
    let from = 0;
    for (const { id, entry, files } of theirs.jsModules ?? []) {
        const at = (config.jsModules ?? []).findIndex((m, i) => i >= from && m.id === id);
        const mine = config.jsModules?.[at];
        if (at < 0 || mine.entry !== entry || !same_files(mine.files, files))
            throw new Error(`importLivesnap: module '${id}' is missing, out of order or different in config.jsModules`);
        from = at + 1;
    }
    return config;
}
function same_files(a, b) {
    const names = Object.keys(a);
    return names.length === Object.keys(b).length && names.every(k => a[k] === b[k]);
}
