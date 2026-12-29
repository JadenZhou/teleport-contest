// phase2_session.js -- interactive sessions for the Phase II judge: play a key
// at a time, undo and redo, and save to or start from a Livesnap record.
//
// THE LIFE OF A SESSION
//
// 1. Start.  createSession(config) starts a new game; importLivesnap(record)
//    first checks the record (livesnap_schema.js), then rebuilds its game
//    (livesnap_import.js).  Both return the first observation: what the screen
//    shows when the game first waits for a key.
// 2. Play.  The game is ordinary async code that stops at every key it reads.
//    step(key) hands the waiting game one key, lets it run until it waits again
//    (or ends) and returns an observation: phase, turn, screen, and the PRNG
//    calls and animation frames since the last one.
// 3. History.  Whenever the game waits for a new command, the keys typed since
//    the previous such moment are filed as one move (undo.js), and now and then
//    the whole game state is kept with it as a checkpoint (checkpoint.js).
// 4. Undo and redo.  The undo key, #undo and #redo never reach the game's own
//    code.  The session picks the boundary to go to, puts back the nearest
//    checkpoint before it and types the moves in between again.  The PRNG is
//    part of the state put back, so everything comes out as it first did.
// 5. Export.  exportLivesnap() writes the running game as a record
//    (livesnap_export.js) and leaves the game as it was.
// 6. End.  close() drops the game.
//
// WHERE THINGS ARE KEPT
//
//   the game          `game` (gstate.js) and the few tables checkpoint.js lists
//   the PRNG          game.coreCtx and game.dispCtx, so also in checkpoints
//   the undo history  Session.history: a History (undo.js), which knows the
//                     current boundary, the oldest one and the limit
//   the undo option   game.iflags.undo: undoing a change of it takes it back
//   the game's files  the session's storage; checkpoints hold a copy
//
// Only one game exists at a time.  Starting one replaces `game`, refills the
// object and monster tables (early_init()) and empties the key queue, so no
// session sees anything of an earlier one.  Nothing about a session is kept at
// module level here.

import { game } from './gstate.js';
import { NethackGame } from './jsmain.js';
import { GameDisplay } from './game_display.js';
import { moveloop_core, resume_at_command } from './allmain.js';
import { getRngLog } from './rng.js';
import { resetInputState } from './input.js';
import { InMemoryStorage } from './storage.js';
import { takeCheckpoint, restoreCheckpoint } from './checkpoint.js';
import { export_livesnap } from './livesnap_export.js';
import { validate_record, check_config_against_record } from './livesnap_schema.js';
import { restore_from_record } from './livesnap_import.js';
import { UndoHistory, parseHistoryCommand, countBeforeUndoKey } from './undo.js';
import { ATTR_DARK_GRAY } from './display.js';

const NO_COLOR = 8;                 // the terminal grid's "default" color
const VISIBLE_ON_BLANK = 1 | 4;     // inverse and underline show on a space

// One grid cell in the judge's { ch, color, attr } form.  A blank keeps its
// attributes only if they show on a space.
function observedCell({ ch, color, attr }) {
    if (ch === ' ' && !(attr & VISIBLE_ON_BLANK))
        return { ch, color: 'default', attr: 0 };
    const isDefault = color === NO_COLOR || color < 0 || color > 15;
    if (attr & ATTR_DARK_GRAY || color === 0 /* CLR_BLACK */)
        return { ch, color: 8, attr: attr & 7 };
    return { ch, color: isDefault ? 'default' : color, attr: attr & 7 };
}

// The terminal as the judge compares it.  History keeps many screens, so equal
// cells are one object: `seen` holds each different one.
function observedScreen(display, seen) {
    const shared = cell => {
        const key = cell.ch + cell.color + ' ' + cell.attr;
        if (!seen.has(key))
            seen.set(key, observedCell(cell));
        return seen.get(key);
    };
    return {
        cells: display.grid.map(row => row.map(shared)),
        cursor: {
            row: Math.min(Math.max(display.cursorRow, 0), 23),
            col: Math.min(Math.max(display.cursorCol, 0), 79),
            visible: true,
        },
    };
}

// The running game.  It differs from the replaying NethackGame in what happens
// when a key is read: it reports an observation and waits for feed().
//
// Each run of the game is one promise chain.  A game left waiting is never
// woken again, so undo and close() simply abandon it: it can't disturb the
// game that takes its place.
class InteractiveGame extends NethackGame {
    constructor(config, storage) {
        super({ ...config, storage });
        this.display = new GameDisplay(null);
        this._pendingDisplay = this.display;
        this._cells = new Map();    // see observedScreen()
        this._frames = [];
        this._rngSeen = 0;          // PRNG calls already reported
        this.replaying = false;     // undo is typing old moves again
        this._commandsSeen = 0;     // game.commands_read at the last boundary
        this.stopError = null;      // unported C or a panic: the game is stuck
        this.historyRequest = null; // #undo or #redo was entered
        this.extcmdCancelled = false; // the last # prompt was left empty
    }

    // C ref: nh_delay_output() -- one animation frame
    async animationFrame() {
        if (!this.replaying)
            this._frames.push(observedScreen(this.display, this._cells));
    }

    // nhgetch() awaits the first hook before each key it reads: the game stays
    // parked there until feed() wakes it.
    _installCaptureHook() {
        game._animationFrame = () => this.animationFrame();
        game._preNhgetchHook = () => {
            // rhack() counts the commands it asks parse() for, so the first
            // key read there starts a command; any other answers a prompt.
            const atBoundary = game.iflags.in_parse && game.commands_read !== this._commandsSeen;
            if (atBoundary)
                this._commandsSeen = game.commands_read;
            this._giveObservation(atBoundary ? 'command' : 'prompt');
            return new Promise(wake => { this._wake = wake; });
        };
        game._extcmdHook = line => this._onExtendedCommand(line);
    }

    // tty_get_ext_cmd() passes each entered # line here first.  #undo and
    // #redo abandon this game where it stands: the session sees the request in
    // historyRequest and puts back the position asked for.  With the undo option off the bare forms do
    // nothing and the counted ones are unknown commands.
    async _onExtendedCommand(line) {
        this.extcmdCancelled = line === '' || line[0] === '\x1b';
        const request = parseHistoryCommand(line);
        if (!request || (request.counted && !undoEnabled()))
            return;
        this.historyRequest = undoEnabled() ? request : { ...request, count: 0 };
        this._giveObservation('prompt');
        await new Promise(() => {}); // never resolves
    }

    // Report the state the game stopped in to whoever is awaiting it.  The
    // PRNG log's notes on who rolled (" @ ...") are for development only.
    _giveObservation(phase) {
        if (this.replaying)         // nobody looks
            return this._resolve(null);
        const log = getRngLog();
        this._resolve({
            phase,
            turn: game.moves || 0,
            screen: observedScreen(this.display, this._cells),
            rng: log.slice(this._rngSeen).map(call => call.replace(/ @ .*$/, '')),
            animationFrames: this._frames,
        });
        this._rngSeen = log.length;
        this._frames = [];
    }

    ignoreRngSoFar() { this._rngSeen = getRngLog().length; }

    _nextObservation() {
        return new Promise(resolve => { this._resolve = resolve; });
    }

    // The next three start the game in different ways; each resolves at its
    // first wait for a key.
    launch() {
        resetInputState();
        return this._run(() => this.start());
    }

    launchFrom(record) {
        resetInputState();
        return this._run(async () => {
            await this._start(() => restore_from_record(record));
            await this._continueAtCommand();
        });
    }

    // after restoreCheckpoint()
    resume() {
        return this._run(() => this._continueAtCommand());
    }

    // The state was put back at a command boundary: go on from the point in
    // the turn where the game reads a command, reporting only what is new.
    _continueAtCommand() {
        this.historyRequest = null;
        this._commandsSeen = -1;    // so that this wait counts as a boundary
        this.ignoreRngSoFar();
        this._frames = [];
        return resume_at_command();
    }

    // Play from `begin` to the end of the game; resolves at the first wait.
    // An error (C code not ported, or a panic) leaves the game stuck.
    _run(begin) {
        const first = this._nextObservation();
        this._play(begin).then(() => this._giveObservation('terminal'), (e) => {
            this.stopError = e;
            this._giveObservation('prompt');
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
function withoutRngOrFrames(observation) {
    return { ...observation, rng: [], animationFrames: [] };
}

// Everything in a storage, and putting it back.  The save, bones and score
// files live there, and undo takes back what the undone moves did to them too.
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

// What createSession() and importLivesnap() hand to the judge: the game plus
// its undo history.
class Session {
    constructor(config, storage = new InMemoryStorage()) {
        this.config = config;
        this.storage = storage;
        this.undoHistory = new UndoHistory(config.historyLimit);
        this.typed = '';            // keys of the move being entered
        this.discardsRedo = false;     // that move discards waiting redo moves
        this.checkpointDue = false; // undo or redo just arrived here by replay
        // this.current, set below: the last observation reported
    }

    async launch() {
        this.engine = new InteractiveGame(this.config, this.storage);
        return this._finishStep(await this.engine.launch());
    }

    // A record's first screen comes with no PRNG calls: loading rolls nothing.
    async launchFrom(record) {
        this.engine = new InteractiveGame(this.config, this.storage);
        const first = withoutRngOrFrames(await this.engine.launchFrom(record));
        if (this.engine.stopError)
            throw this.engine.stopError;
        return this._finishStep(first);
    }

    // Why the game is stuck, for development tools; null while it runs.
    get stopError() { return this.engine?.stopError ?? null; }

    // One key.  In order: an ended game ignores it; the undo key travels
    // through the history; any other key goes to the game, and may turn out to
    // complete #undo or #redo or to finish a move.
    async step(key) {
        // An ended or stuck game reads no more keys; its screen stays.
        if (this.current.phase === 'terminal' || this.engine.stopError)
            return (this.current = withoutRngOrFrames(this.current));
        const undoCount = this._undoCountForKey(key);
        if (undoCount)
            return this._undoOrRedo(-undoCount);
        if (this.checkpointDue)
            this._keepCheckpoint();

        // The first key of a move played after an undo marks the branch: the
        // hero's undo conduct goes up before the key is played.  (If the keys
        // turn out to spell #undo or #redo, _replayFromCheckpoint() takes the mark back.)
        if (!this.typed && this.undoHistory.canRedo) {
            this.discardsRedo = true;
            countUndoConduct();
        }
        this.typed += key;
        const observation = await this.engine.feed(key);

        const request = this.engine.historyRequest;
        if (request)
            return this._undoOrRedo(request.kind === 'undo' ? -request.count : request.count);
        return this._finishStep(observation);
    }

    // How many moves `key` takes back; 0 if it is an ordinary key here, as it
    // is in a prompt, before the first command, or with the undo option off.
    _undoCountForKey(key) {
        const undoKey = game.Cmd?.swap_yz ? '\x19' : '\x1a';
        if (key !== undoKey || !undoEnabled() || this.undoHistory.position < 0
            || (this.typed && !game.iflags.in_parse))
            return 0;
        return countBeforeUndoKey(this.typed, game.Cmd.num_pad) ?? 0;
    }

    // The game waits again after a key.  If it waits for a command, a move is
    // finished: file it, keep a checkpoint if one is due, and begin the next.
    // A cancelled # prompt is not a move (UNDO.md, "Cancelling"): it is undone
    // if moves wait to be redone, and otherwise joins the move before it.
    _finishStep(observation) {
        this.current = observation;
        if (observation.phase !== 'command')
            return observation;
        const { undoHistory, typed, discardsRedo } = this;
        const cancelled = undoHistory.position >= 0 && this.engine.extcmdCancelled;
        if (cancelled && undoHistory.canRedo)
            return this._undoOrRedo(0);     // as if # had never been typed
        if (cancelled)
            undoHistory.extendCurrent(typed, observation);
        else
            undoHistory.addMove(typed, discardsRedo, observation);
        // (a boundary that had a checkpoint needs a new one after joining keys)
        if (undoHistory.needsCheckpoint || undoHistory.current.checkpoint)
            this._keepCheckpoint();
        this._beginMove();
        return observation;
    }

    _beginMove() {
        this.typed = '';
        this.discardsRedo = false;
        this.engine.extcmdCancelled = false;
    }

    // Undo (count < 0), redo (count > 0), or drop a half-typed command (0).
    // The game is left alone when it already stands at the boundary reached.
    async _undoOrRedo(count) {
        const from = this.undoHistory.position;
        const target = this.undoHistory.moveBy(count);
        if (this.typed || this.undoHistory.position !== from)
            await this._replayFromCheckpoint();
        this._beginMove();
        return (this.current = withoutRngOrFrames(target.observation));
    }

    // Bring the game to the history's current boundary: put back a checkpoint,
    // then type the moves after it again.  Players tend to return to the
    // same place, so a checkpoint is due there; the next key takes it, which
    // keeps undo itself quick.
    async _replayFromCheckpoint() {
        const { checkpoint, moves } = this.undoHistory.replayPlan();
        restoreCheckpoint(checkpoint.state);
        writeStorage(this.storage, checkpoint.files);
        this.engine.replaying = true;
        await this.engine.resume();
        for (const { keys, discardedRedo } of moves) {
            if (discardedRedo)
                countUndoConduct();
            for (const key of keys)
                await this.engine.feed(key);
        }
        this.engine.replaying = false;
        this.engine.ignoreRngSoFar();
        this.checkpointDue = moves.length > 0;
    }

    _keepCheckpoint() {
        this.checkpointDue = false;
        this.undoHistory.current.checkpoint =
            { state: takeCheckpoint(), files: readStorage(this.storage) };
    }

    // The running game as a record.  Only a command boundary can be saved.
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

// Count one more resumption of play after an undo (C: conduct.reserved1).  It is
// part of the game state, so undoing that move takes the mark back, and
// _replayFromCheckpoint() makes it again when it retypes the move.
function countUndoConduct() {
    game.u.uconduct.undos_used = (game.u.uconduct.undos_used || 0) + 1;
}

export async function createSession(config, context = {}) {
    const session = new Session(config, context.storage);
    return { observation: await session.launch(), session };
}

// Refuses by throwing, before any game is started, a record that is malformed
// or that `config` contradicts.
export async function importLivesnap(record, config, context = {}) {
    const complete = validate_record(record);
    const session = new Session(check_config_against_record(record, config), context.storage);
    return { observation: await session.launchFrom(complete), session };
}
