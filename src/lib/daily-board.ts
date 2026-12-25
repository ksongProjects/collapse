import { MongoServerError } from "mongodb";

import { DIFFICULTY_PRESETS, type DifficultyId } from "@/lib/difficulty";
import { type Board } from "@/lib/game";
import { DUPLICATE_KEY_CODE, getDailyBoardsCollection } from "@/lib/mongodb";
import { createSolvableBoard } from "@/lib/solvable-board";

/** The first request of the day creates the board that everyone then plays. */
export async function getDailyBoard(date: string, difficulty: DifficultyId): Promise<Board> {
  const collection = await getDailyBoardsCollection();
  const _id = `${date}:${difficulty}`;
  const existing = await collection.findOne({ _id });

  if (existing) {
    return existing.board;
  }

  const { size, colorCount } = DIFFICULTY_PRESETS[difficulty];
  const { board } = createSolvableBoard(size, colorCount);

  try {
    await collection.insertOne({ _id, board });
    return board;
  } catch (error) {
    if (!(error instanceof MongoServerError) || error.code !== DUPLICATE_KEY_CODE) {
      throw error;
    }
  }

  // Another player's request created today's board first.
  const winner = await collection.findOne({ _id });

  if (!winner) {
    throw new Error("The daily board is missing.");
  }

  return winner.board;
}
