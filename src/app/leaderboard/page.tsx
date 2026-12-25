import type { Metadata } from "next";

import { LeaderboardBrowser } from "@/components/leaderboard-browser";
import { isDifficultyId } from "@/lib/difficulty";
import { isLeaderboardView } from "@/lib/seasons";

export const metadata: Metadata = {
  title: "Leaderboard | Collapse Game",
  description: "Every winning Collapse Game run, ranked for each difficulty.",
};

export default async function LeaderboardPage({
  searchParams,
}: {
  searchParams: Promise<{ difficulty?: string | string[]; view?: string | string[] }>;
}) {
  const { difficulty, view } = await searchParams;

  return (
    <LeaderboardBrowser
      initialDifficulty={
        typeof difficulty === "string" && isDifficultyId(difficulty) ? difficulty : "easy"
      }
      initialView={isLeaderboardView(view) ? view : "season"}
    />
  );
}
