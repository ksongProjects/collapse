import { MAX_NETWORK_DELAY_MS, MOVE_LOCK_MS, verifyRun } from "@/lib/runs";

// Clearing the bottom row drops the 1s together.
const board = [
  [1, 1, 1],
  [0, 0, 0],
];
const moves = [
  { row: 1, col: 0, time: 400 },
  { row: 1, col: 2, time: 900 },
];

describe("verifyRun", () => {
  it("locks input for the 50 ms animation", () => {
    expect(MOVE_LOCK_MS).toBe(50);
  });

  it("derives the result from the replayed moves", () => {
    expect(verifyRun(board, moves, 1000)).toEqual({
      ok: true,
      result: { completionTimeMs: 900, clickCount: 2 },
      moves,
    });
  });

  it.each([
    ["no moves", []],
    ["not a list", "moves"],
    ["an unfinished board", moves.slice(0, 1)],
    ["a move on an empty cell", [moves[0], { row: 0, col: 0, time: 900 }]],
    ["a move outside the board", [{ row: 9, col: 9, time: 400 }]],
    ["malformed moves", [{ row: 1, col: 0 }, moves[1]]],
    ["fractional times", [{ ...moves[0], time: 0.5 }, moves[1]]],
    ["moves faster than the animation", [moves[0], { ...moves[1], time: 400 + MOVE_LOCK_MS - 1 }]],
    ["moves going back in time", [moves[0], { ...moves[1], time: 100 }]],
  ])("rejects %s", (_name, invalidMoves) => {
    expect(verifyRun(board, invalidMoves, 1000).ok).toBe(false);
  });

  it("rejects a time that disagrees with the server clock", () => {
    expect(verifyRun(board, moves, 900 + MAX_NETWORK_DELAY_MS).ok).toBe(true);
    expect(verifyRun(board, moves, 901 + MAX_NETWORK_DELAY_MS).ok).toBe(false);
    expect(verifyRun(board, moves, 500).ok).toBe(false);
  });
});
