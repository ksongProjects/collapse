import { getStatus, playGroup, type Board, type BoardMetrics } from "@/lib/game";

export const REMOVAL_ANIMATION_MS = 17;
export const MOVEMENT_ANIMATION_MS = 33;
/** A move is only accepted once the previous move's animation time has passed. */
export const MOVE_LOCK_MS = REMOVAL_ANIMATION_MS + MOVEMENT_ANIMATION_MS;

/**
 * The server clock also covers sending the board and receiving the result, so it
 * always reads longer than the player's. A bigger gap than this is rejected.
 */
export const MAX_NETWORK_DELAY_MS = 3000;
/** Allows for clock differences between server instances. */
const CLOCK_SKEW_MS = 250;

export interface RunMove {
  row: number;
  col: number;
  /** Whole milliseconds since the board appeared. */
  time: number;
}

export interface RunResult {
  completionTimeMs: number;
  clickCount: number;
}

/** Fewer clicks win. Time only breaks ties. */
export function isBetterResult(result: RunResult, other: RunResult): boolean {
  return result.clickCount === other.clickCount
    ? result.completionTimeMs < other.completionTimeMs
    : result.clickCount < other.clickCount;
}

export type RunVerification = { ok: true; result: RunResult; moves: RunMove[] } | { ok: false; error: string };

const INVALID_RUN: RunVerification = { ok: false, error: "This run could not be verified." };

function isRunMove(value: unknown): value is RunMove {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const { row, col, time } = value as Record<string, unknown>;

  return [row, col, time].every((part) => Number.isSafeInteger(part) && (part as number) >= 0);
}

/** Replays a run on the board the server issued and checks its timing. */
export function verifyRun(board: Board, moves: unknown, serverElapsedMs: number): RunVerification {
  const maxMoves = (board.length * (board[0]?.length ?? 0)) / 2;

  if (!Array.isArray(moves) || moves.length === 0 || moves.length > maxMoves) {
    return INVALID_RUN;
  }

  let currentBoard = board;
  let metrics: BoardMetrics | null = null;
  let previousTime: number | null = null;
  const validMoves: RunMove[] = [];

  for (const move of moves) {
    if (
      !isRunMove(move) ||
      (previousTime !== null && move.time - previousTime < MOVE_LOCK_MS)
    ) {
      return INVALID_RUN;
    }

    const result = playGroup(currentBoard, move.row, move.col);

    if (!result) {
      return INVALID_RUN;
    }

    currentBoard = result.board;
    metrics = result.metrics;
    previousTime = move.time;
    validMoves.push({ row: move.row, col: move.col, time: move.time });
  }

  if (!metrics || !previousTime || getStatus(metrics).status !== "board-cleared") {
    return INVALID_RUN;
  }

  if (previousTime > serverElapsedMs + CLOCK_SKEW_MS) {
    return INVALID_RUN;
  }

  if (serverElapsedMs - previousTime > MAX_NETWORK_DELAY_MS) {
    return {
      ok: false,
      error: "This run could not be verified because the connection was too slow.",
    };
  }

  return {
    ok: true,
    result: { completionTimeMs: previousTime, clickCount: moves.length },
    moves: validMoves,
  };
}
