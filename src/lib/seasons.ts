import { getDailyDate } from "@/lib/daily";

export const CURRENT_SEASON = 2;

/**
 * When the 50 ms animation and server-verified runs went live. Wins from before
 * then had about 250 ms more forced waiting per move, so they are archived.
 */
export const CURRENT_SEASON_START = new Date("2026-12-25T05:20:46.000Z");

export const LEADERBOARD_VIEWS = ["season", "daily", "archive"] as const;
export type LeaderboardView = (typeof LEADERBOARD_VIEWS)[number];

export const LEADERBOARD_VIEW_LABELS: Record<LeaderboardView, string> = {
  season: `Season ${CURRENT_SEASON}`,
  daily: "Daily",
  archive: "Archive",
};

export function isLeaderboardView(value: unknown): value is LeaderboardView {
  return LEADERBOARD_VIEWS.some((view) => view === value);
}

export function buildViewFilter(view: LeaderboardView) {
  switch (view) {
    case "season":
      return { createdAt: { $gte: CURRENT_SEASON_START }, dailyDate: { $exists: false } };
    case "daily":
      return { dailyDate: getDailyDate() };
    case "archive":
      return { createdAt: { $lt: CURRENT_SEASON_START } };
  }
}
