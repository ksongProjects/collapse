import { type DifficultyId } from "@/lib/difficulty";
import { type LeaderboardEntry } from "@/lib/leaderboard";

export const LEADERBOARD_RECORDS_PAGE_SIZE = 50;

export interface RankedLeaderboardEntry extends LeaderboardEntry {
  rank: number;
}

export interface LeaderboardRecordsPage {
  records: RankedLeaderboardEntry[];
  total: number;
  /** Offset of the next page, or null when there are no more records. */
  nextOffset: number | null;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildNameMatch(query: string) {
  return query ? { playerName: { $regex: escapeRegExp(query), $options: "i" } } : {};
}

export function buildRecordsFilter(difficulty: DifficultyId, query: string) {
  return { difficulty, clickCount: { $gte: 1 }, ...buildNameMatch(query) };
}

/**
 * Ranks are assigned before the name filter, so a filtered record keeps its
 * position on the full leaderboard. `_id` makes the order stable across pages.
 */
export function buildRecordsPipeline(difficulty: DifficultyId, query: string, offset: number) {
  return [
    { $match: buildRecordsFilter(difficulty, "") },
    {
      $setWindowFields: {
        sortBy: { completionTimeMs: 1, clickCount: 1, createdAt: 1, _id: 1 },
        output: { rank: { $documentNumber: {} } },
      },
    },
    { $match: buildNameMatch(query) },
    { $sort: { rank: 1 } },
    { $skip: offset },
    { $limit: LEADERBOARD_RECORDS_PAGE_SIZE },
  ];
}
