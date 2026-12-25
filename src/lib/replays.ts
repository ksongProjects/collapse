import { getDailyDate } from "@/lib/daily";
import { type LeaderboardDocument } from "@/lib/mongodb";

/** A replay of today's daily board would give away how to clear it. */
export function isReplayAvailable({
  hasReplay,
  dailyDate,
}: Pick<LeaderboardDocument, "hasReplay" | "dailyDate">): boolean {
  return hasReplay === true && (dailyDate === undefined || dailyDate < getDailyDate());
}
