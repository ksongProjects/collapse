import { analyzeBoard, type Board, type BoardSize, type Position } from "@/lib/game";

const MAX_FAILED_INSERTS = 400;
const MAX_ATTEMPTS = 50;
/** More options per step leave fewer single tiles, closer to a normal board. */
const OPTIONS_PER_STEP = 8;

export interface SolvableBoard {
  board: Board;
  /** One way to clear the board. Never send this to the client. */
  solution: Position[];
}

/** Columns from left to right, each listing its colors from the bottom up. */
type Stacks = number[][];

interface Insert {
  stacks: Stacks;
  move: Position;
}

/**
 * Plays the game backwards: starting from an empty board, it keeps inserting
 * groups that a single click would remove again. The finished board can always
 * be cleared, which is not true of a random one.
 */
export function createSolvableBoard(size: BoardSize, colorCount: number): SolvableBoard {
  const minRemovableGroups = Math.max(10, Math.floor((size.columns * size.rows) / 20));

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const candidate = tryCreateBoard(size, colorCount);

    if (candidate) {
      const metrics = analyzeBoard(candidate.board);

      if (metrics.removableGroups >= minRemovableGroups && metrics.largestGroup >= 5) {
        return candidate;
      }
    }
  }

  throw new Error("Could not create a solvable board.");
}

function tryCreateBoard(size: BoardSize, colorCount: number): SolvableBoard | null {
  const solution: Position[] = [];
  let stacks: Stacks = [];
  let failedInserts = 0;

  while (stacks.length < size.columns || stacks.some((stack) => stack.length < size.rows)) {
    const insert = pickInsert(stacks, size, colorCount);

    if (insert) {
      stacks = insert.stacks;
      solution.unshift(insert.move);
      failedInserts = 0;
    } else {
      failedInserts += 1;

      if (failedInserts > MAX_FAILED_INSERTS) {
        return null;
      }
    }
  }

  return { board: toBoard(stacks, size), solution };
}

function toBoard(stacks: Stacks, size: BoardSize): Board {
  return Array.from({ length: size.rows }, (_, row) =>
    stacks.map((stack) => stack[size.rows - 1 - row] ?? null),
  );
}

function pickInsert(stacks: Stacks, size: BoardSize, colorCount: number): Insert | null {
  let best: Insert | null = null;
  let fewestSingles = Infinity;

  for (let option = 0; option < OPTIONS_PER_STEP; option += 1) {
    const insert = tryInsertGroup(stacks, size, colorCount);

    if (!insert) {
      continue;
    }

    const singles = analyzeBoard(toBoard(insert.stacks, size)).solitaryCells;

    if (singles < fewestSingles) {
      best = insert;
      fewestSingles = singles;
    }
  }

  return best;
}

function tryInsertGroup(stacks: Stacks, size: BoardSize, colorCount: number): Insert | null {
  const addsColumn =
    stacks.length === 0 || (stacks.length < size.columns && Math.random() < 0.35);
  const nextStacks = stacks.map((stack) => [...stack]);
  // How many cells each column receives, all starting at the same height.
  const added = new Map<number, number>();
  let height = 0;

  if (addsColumn) {
    const col = randomInt(stacks.length + 1);
    nextStacks.splice(col, 0, []);
    added.set(col, 2 + randomInt(3));
  } else {
    const col = pickLowColumn(stacks, size.rows);
    height = randomInt(stacks[col].length + 1);

    const canJoin = (index: number) =>
      stacks[index] !== undefined &&
      stacks[index].length < size.rows &&
      stacks[index].length >= height;
    const width = 1 + randomInt(4);
    let first = col;
    let last = col;

    while (last - first + 1 < width && (canJoin(first - 1) || canJoin(last + 1))) {
      if (canJoin(first - 1) && (!canJoin(last + 1) || Math.random() < 0.5)) {
        first -= 1;
      } else {
        last += 1;
      }
    }

    for (let current = first; current <= last; current += 1) {
      const room = size.rows - stacks[current].length;
      const count = Math.min(room, 1 + randomInt(first === last ? 4 : 2));
      // A single free cell at the top of a column can be impossible to fill.
      added.set(current, room - count === 1 ? room : count);
    }
  }

  const cellCount = [...added.values()].reduce((sum, count) => sum + count, 0);

  if (cellCount < 2) {
    return null;
  }

  const blockedColors = new Set<number>();

  for (const [col, count] of added) {
    blockedColors.add(nextStacks[col][height - 1]);
    blockedColors.add(nextStacks[col][height]);
    nextStacks[col].splice(height, 0, ...Array<number>(count).fill(-1));
  }

  for (const [col, count] of added) {
    for (let level = height; level < height + count; level += 1) {
      blockedColors.add(nextStacks[col - 1]?.[level]);
      blockedColors.add(nextStacks[col + 1]?.[level]);
    }
  }

  // Touching another tile of the same color would merge the two groups.
  const colors = Array.from({ length: colorCount }, (_, color) => color).filter(
    (color) => !blockedColors.has(color),
  );

  if (colors.length === 0) {
    return null;
  }

  const color = colors[randomInt(colors.length)];
  const [firstCol] = added.keys();

  return {
    stacks: nextStacks.map((stack) => stack.map((cell) => (cell === -1 ? color : cell))),
    move: { row: size.rows - 1 - height, col: firstCol },
  };
}

/** Prefers short columns, so that the board fills evenly. */
function pickLowColumn(stacks: Stacks, rows: number): number {
  const candidates = stacks.flatMap((stack, col) => (stack.length < rows ? [col] : []));

  if (candidates.length === 0) {
    return randomInt(stacks.length);
  }

  const first = candidates[randomInt(candidates.length)];
  const second = candidates[randomInt(candidates.length)];

  return stacks[first].length <= stacks[second].length ? first : second;
}

function randomInt(limit: number): number {
  return Math.floor(Math.random() * limit);
}
