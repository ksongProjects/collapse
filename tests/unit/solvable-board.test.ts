import { DIFFICULTY_ORDER, DIFFICULTY_PRESETS } from "@/lib/difficulty";
import { playGroup } from "@/lib/game";
import { createSolvableBoard } from "@/lib/solvable-board";

describe("createSolvableBoard", () => {
  it.each(DIFFICULTY_ORDER)("creates full %s boards that the solution clears", (difficulty) => {
    const { size, colorCount } = DIFFICULTY_PRESETS[difficulty];

    for (let sample = 0; sample < 5; sample += 1) {
      const { board, solution } = createSolvableBoard(size, colorCount);

      expect(board).toHaveLength(size.rows);
      expect(
        board.every(
          (row) =>
            row.length === size.columns &&
            row.every((cell) => cell !== null && cell >= 0 && cell < colorCount),
        ),
      ).toBe(true);

      const cleared = solution.reduce(
        (current, { row, col }) => playGroup(current, row, col)!.board,
        board,
      );
      expect(cleared.flat().every((cell) => cell === null)).toBe(true);
    }
  });
});
