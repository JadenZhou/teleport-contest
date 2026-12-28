// undo.js -- undo and redo by deterministic replay (phase2/UNDO.md).
//
// The game is a pure function of its config and the keys typed, so a past
// position is never patched back together: undo builds a fresh engine and
// types the keys of the moves that are kept.  That rewinds the PRNG, levels,
// message history and everything else by construction.
//
// Terms:
//   boundary  a moment when the game waits for a new command
//   move      all keys typed between two boundaries
//   branch    a move played while undone moves were waiting to be redone; it
//             discards them and raises the hero's undo conduct by one

const DEFAULT_LIMIT = 100;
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

export class History {
    constructor(limit = DEFAULT_LIMIT) {
        this.limit = limit;
        // Moves older than the retained window: replayed, never undone.
        this.prefix = [];
        // boundaries[0] is the oldest position undo can reach.  Each one is
        // { keys, branch, observation }: the move that led there and what
        // was shown on arrival.  Those after `at` are waiting to be redone.
        this.boundaries = [];
        this.at = -1;
    }

    get current() { return this.boundaries[this.at]; }
    get canRedo() { return this.at < this.boundaries.length - 1; }

    // A completed move: it replaces any moves waiting to be redone.
    record(keys, branch, observation) {
        this.boundaries.length = this.at + 1;
        this.boundaries.push({ keys, branch, observation });
        this.at++;
        if (this.at > this.limit) {
            this.prefix.push(this.boundaries.shift());
            this.at--;
        }
    }

    // Keys that changed only the screen (a cancelled # prompt) belong to the
    // move before them, so that redoing it ends on the same screen.
    extendCurrent(keys, observation) {
        const { current } = this;
        this.boundaries[this.at] = { ...current, keys: current.keys + keys, observation };
    }

    // Move `count` boundaries back (negative) or forward, as far as possible.
    go(count) {
        this.at = Math.min(Math.max(this.at + count, 0), this.boundaries.length - 1);
        return this.current;
    }

    // The moves that lead from the start of the game to the current boundary.
    path() {
        return [...this.prefix, ...this.boundaries.slice(0, this.at + 1)];
    }
}
