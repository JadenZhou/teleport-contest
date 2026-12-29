// undo.js -- which moves can be undone and redone (phase2/UNDO.md).
//
// This file only keeps the list of moves and decides where to go.
// phase2_session.js files the moves and does the going; checkpoint.js copies
// the game state.
//
// The game is a pure function of its state and the keys typed.  Undo puts
// back the nearest checkpoint at or before the position wanted and types the
// remaining keys again, so the PRNG, levels, message history and everything
// else come out exactly as they were.
//
// Terms:
//   boundary  a moment when the game waits for a new command
//   move      all keys typed between two boundaries
//   branch    a move played while undone moves were waiting to be redone; it
//             discards them and raises the hero's undo conduct by one
//   checkpoint  a boundary whose whole game state is kept (checkpoint.js)
//
// Checkpoints are taken at the first boundary, at every 25th move after one,
// and at each place undo or redo had to replay moves to reach.  They go when
// their boundary does: when a new move discards the waiting ones, or when
// the boundary falls behind what the limit still needs.

const DEFAULT_HISTORY_LIMIT = 100;      // moves that can be undone
const CHECKPOINT_EVERY = 25;    // so that undo replays fewer moves than this
const COUNT_IF_OMITTED = 1;             // a bare ^Z, #undo or #redo means one move

// What a typed extended command asks of the history: "undo" and "redo", alone
// or followed by one space and a number worth at least 1.
export function parseHistoryCommand(line) {
    const m = /^(undo|redo)(?: (0*[1-9]\d*))?$/i.exec(line);
    return m && { kind: m[1].toLowerCase(), counted: m[2] !== undefined,
                  count: m[2] === undefined ? COUNT_IF_OMITTED : Number(m[2]) };
}

// The count typed before the undo key: 1 if there is none, null if the keys
// typed so far aren't a bare count (so the undo key is an ordinary key).
export function countBeforeUndoKey(keys, numberPad) {
    const m = (numberPad ? /^(?:n(\d*))?$/ : /^(\d*)$/).exec(keys);
    if (!m)
        return null;
    return m[1] ? Number(m[1]) : COUNT_IF_OMITTED;
}

// The boundaries of one session, oldest first, and where the game now is.
//
//   boundaries:   [base] ... [oldestReachable] .. [position] ....... [last]
//                 replay only | can be undone |  | can be redone
export class UndoHistory {
    constructor(historyLimit = DEFAULT_HISTORY_LIMIT) {
        this.historyLimit = historyLimit;
        // Boundaries in order, each { keys, branch, observation, checkpoint }:
        // the move that led there, what was shown on arrival, and for some of
        // them the state.  boundaries[0] always has a checkpoint.
        this.boundaries = [];
        this.position = -1;               // where the game is now
        this.oldestReachable = 0;            // the furthest undo can reach: `limit` back
    }

    get current() { return this.boundaries[this.position]; }
    get canRedo() { return this.position < this.boundaries.length - 1; }

    // A completed move: it replaces any moves waiting to be redone.
    addMove(keys, discardedRedo, observation) {
        this.boundaries.length = this.position + 1;
        this.boundaries.push({ keys, branch: discardedRedo, observation, checkpoint: null });
        this.position++;
        this.oldestReachable = Math.max(this.oldestReachable, this.position - this.historyLimit);
        this._forgetUnreachable();
    }

    // Drop the boundaries before the checkpoint that `oldest` is replayed from.
    _forgetUnreachable() {
        const base = this._lastCheckpointUpTo(this.oldestReachable);
        if (base > 0) {
            this.boundaries.splice(0, base);
            this.position -= base;
            this.oldestReachable -= base;
        }
    }

    // The last boundary up to i that has a checkpoint.
    _lastCheckpointUpTo(i) {
        while (i > 0 && !this.boundaries[i].checkpoint)
            i--;
        return i;
    }

    // Is a checkpoint due at the current boundary?
    get needsCheckpoint() {
        return this.position - this._lastCheckpointUpTo(this.position) >= CHECKPOINT_EVERY
            || !this.boundaries[0].checkpoint;
    }

    // Keys that changed only the screen (a cancelled # prompt) belong to the
    // move before them, so that redoing it ends on the same screen.
    extendCurrent(keys, observation) {
        const { current } = this;
        current.keys += keys;
        current.observation = observation;
    }

    // Move `count` boundaries back (negative) or forward, as far as possible.
    moveBy(count) {
        const last = this.boundaries.length - 1;
        this.position = Math.min(Math.max(this.position + count, this.oldestReachable), last);
        return this.current;
    }

    // How to reach the current boundary: a checkpoint, then these moves.
    replayPlan() {
        const from = this._lastCheckpointUpTo(this.position);
        return { checkpoint: this.boundaries[from].checkpoint,
                 moves: this.boundaries.slice(from + 1, this.position + 1) };
    }
}
