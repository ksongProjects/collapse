import { type WithId } from "mongodb";

import { type DifficultyId } from "@/lib/difficulty";
import { type LeaderboardEntry } from "@/lib/leaderboard";
import { type LeaderboardDocument } from "@/lib/mongodb";
import { buildViewFilter, type LeaderboardView } from "@/lib/seasons";

export const LEADERBOARD_RECORDS_PAGE_SIZE = 50;

export interface RecordsScope {
  difficulty: DifficultyId;
  view: LeaderboardView;
}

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

export function buildRecordsFilter({ difficulty, view }: RecordsScope, query = "") {
  return {
    difficulty,
    clickCount: { $gte: 1 },
    "review.status": { $nin: ["pending", "rejected"] },
    ...buildViewFilter(view),
    ...buildNameMatch(query),
  };
}

/** `_id` makes the order stable across pages. */
export const RECORDS_SORT = { completionTimeMs: 1, clickCount: 1, createdAt: 1, _id: 1 } as const;

/** Matches every record that places ahead of the given one under RECORDS_SORT. */
export function buildRecordsAheadFilter(
  scope: RecordsScope,
  { _id, completionTimeMs, clickCount, createdAt }: WithId<LeaderboardDocument>,
) {
  return {
    ...buildRecordsFilter(scope),
    $or: [
      { completionTimeMs: { $lt: completionTimeMs } },
      { completionTimeMs, clickCount: { $gte: 1, $lt: clickCount } },
      { completionTimeMs, clickCount, createdAt: { $lt: createdAt } },
      { completionTimeMs, clickCount, createdAt, _id: { $lt: _id } },
    ],
  };
}
