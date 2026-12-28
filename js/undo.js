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

const DEFAULT_LIMIT = 100;      // moves that can be undone
const CHECKPOINT_EVERY = 25;    // so that undo replays fewer moves than this
const NO_COUNT = 1;             // a bare ^Z, #undo or #redo means one move

// What a typed extended command asks of the history: "undo" and "redo", alone
// or followed by one space and a number worth at least 1.
export function parseHistoryCommand(line) {
    const m = /^(undo|redo)(?: (0*[1-9]\d*))?$/i.exec(line);
    return m && { kind: m[1].toLowerCase(), counted: m[2] !== undefined,
                  count: m[2] === undefined ? NO_COUNT : Number(m[2]) };
}

// The count typed before the undo key: 1 if there is none, null if the keys
// typed so far aren't a bare count (so the undo key is an ordinary key).
export function countBeforeUndoKey(keys, numberPad) {
    const m = (numberPad ? /^(?:n(\d*))?$/ : /^(\d*)$/).exec(keys);
    if (!m)
        return null;
    return m[1] ? Number(m[1]) : NO_COUNT;
}

// The boundaries of one session, oldest first, and where the game now is.
//
//   boundaries:   [base] ... [oldest] ........ [at] ....... [last]
//                 replay only | can be undone |  | can be redone
export class History {
    constructor(limit = DEFAULT_LIMIT) {
        this.limit = limit;
        // Boundaries in order, each { keys, branch, observation, checkpoint }:
        // the move that led there, what was shown on arrival, and for some of
        // them the state.  boundaries[0] always has a checkpoint.
        this.boundaries = [];
        this.at = -1;               // where the game is now
        this.oldest = 0;            // the furthest undo can reach: `limit` back
    }

    get current() { return this.boundaries[this.at]; }
    get canRedo() { return this.at < this.boundaries.length - 1; }

    // A completed move: it replaces any moves waiting to be redone.
    record(keys, branch, observation) {
        this.boundaries.length = this.at + 1;
        this.boundaries.push({ keys, branch, observation, checkpoint: null });
        this.at++;
        this.oldest = Math.max(this.oldest, this.at - this.limit);
        this._forgetUnreachable();
    }

    // Drop the boundaries before the checkpoint that `oldest` is replayed from.
    _forgetUnreachable() {
        const base = this._lastCheckpointUpTo(this.oldest);
        if (base > 0) {
            this.boundaries.splice(0, base);
            this.at -= base;
            this.oldest -= base;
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
        return this.at - this._lastCheckpointUpTo(this.at) >= CHECKPOINT_EVERY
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
    go(count) {
        const last = this.boundaries.length - 1;
        this.at = Math.min(Math.max(this.at + count, this.oldest), last);
        return this.current;
    }

    // How to reach the current boundary: a checkpoint, then these moves.
    replayPlan() {
        const from = this._lastCheckpointUpTo(this.at);
        return { checkpoint: this.boundaries[from].checkpoint,
                 moves: this.boundaries.slice(from + 1, this.at + 1) };
    }
}
