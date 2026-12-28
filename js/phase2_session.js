// phase2_session.js -- interactive sessions for the Phase II judge.
//
// A session is one running game that is suspended whenever it waits for a
// key.  step(key) hands the waiting game one key, lets it run until it waits
// again (or ends), and reports what changed as an `observation`.

import { game } from './gstate.js';
import { NethackGame } from './jsmain.js';
import { GameDisplay } from './game_display.js';
import { moveloop_core } from './allmain.js';
import { getRngLog } from './rng.js';
import { resetInputState } from './input.js';

const NO_COLOR = 8;                 // the terminal grid's "default" color
const VISIBLE_ON_BLANK = 1 | 4;     // inverse and underline show on a space

// One grid cell in the judge's closed { ch, color, attr } form.
function observedCell({ ch, color, attr }) {
    if (ch === ' ' && !(attr & VISIBLE_ON_BLANK))
        return { ch, color: 'default', attr: 0 };
    const isDefault = color === NO_COLOR || color < 0 || color > 15;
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
        this._parseSeen = 0;
        this.stopError = null;      // unported C or a panic: the game is stuck
    }

    // C ref: nh_delay_output() -- one animation frame
    async animationFrame() {
        this._frames.push(observedScreen(this.display));
    }

    // nhgetch() calls this before each key it reads.
    _installCaptureHook() {
        game._animationFrame = () => this.animationFrame();
        game._preNhgetchHook = () => {
            // parse() counts its calls, so the first key it reads is the
            // start of a command and any other key belongs to a prompt.
            const parsing = game.iflags.in_parse && game.parse_calls !== this._parseSeen;
            if (parsing)
                this._parseSeen = game.parse_calls;
            this._settle(parsing ? 'command' : 'prompt');
        };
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
        const first = this._nextObservation();
        this._play().then(() => this._settle('terminal'), (e) => {
            this.stopError = e;
            this._settle('prompt');
        });
        return first;
    }

    async _play() {
        await this.start();
        while (!game.program_state.gameover && !game.program_state.exiting)
            await moveloop_core();
    }

    // Give the waiting game one key; resolves at its next wait.
    feed(key) {
        const next = this._nextObservation();
        this.display.pushKey(key.charCodeAt(0));
        return next;
    }
}

class Session {
    constructor(config, storage) {
        this.engine = new InteractiveGame(config, storage);
    }

    async launch() {
        this.current = await this.engine.launch();
        return this.current;
    }

    async step(key) {
        // An ended or stuck game reads no more keys; its screen stays.
        if (this.current.phase === 'terminal' || this.engine.stopError)
            this.current = { ...this.current, rng: [], animationFrames: [] };
        else
            this.current = await this.engine.feed(key);
        return this.current;
    }

    // Why the game is stuck, for development tools; null while it runs.
    get stopError() { return this.engine?.stopError ?? null; }

    async exportLivesnap() {
        throw new Error('exportLivesnap() not ported yet');
    }

    async close() {
        this.engine = null;
        resetInputState();
    }
}

export async function createSession(config, context = {}) {
    const session = new Session(config, context.storage);
    return { observation: await session.launch(), session };
}

export async function importLivesnap() {
    throw new Error('importLivesnap() not ported yet');
}
