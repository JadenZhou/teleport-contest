// cmd.c's two command queues: CQ_CANNED (game.cmdq) holds keys and commands
// the game queues for itself; CQ_REPEAT (game.cmdq_repeat) remembers the
// last command and its answers, for ^A (#repeat) to run again.
// An entry is { typ: 'ec', fn } | { typ: 'key', key } | { typ: 'dir', ... }
// | { typ: 'int', intval }.
import { game } from './gstate.js';

// C ref: cmd.c cmdq_pop() -- while ^A runs, input comes from CQ_REPEAT
export function cmdq_pop() {
    return (game.in_doagain ? game.cmdq_repeat : game.cmdq)?.shift() ?? null;
}

// C ref: cmd.c cmdq_add_ec(), cmdq_add_key(), cmdq_add_int() for CQ_REPEAT
export function cmdq_remember(entry) {
    (game.cmdq_repeat ??= []).push(entry);
}

// C ref: cmd.c cmdq_clear(CQ_CANNED); cmdq_clear(CQ_REPEAT)
export function cmdq_clear_both() {
    game.cmdq = [];
    game.cmdq_repeat = [];
}
