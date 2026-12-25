import type { Metadata } from "next";

import { LeaderboardBrowser } from "@/components/leaderboard-browser";
import { isDifficultyId } from "@/lib/difficulty";

export const metadata: Metadata = {
  title: "Leaderboard | Collapse Game",
  description: "Every winning Collapse Game run, ranked for each difficulty.",
};

export default async function LeaderboardPage({
  searchParams,
}: {
  searchParams: Promise<{ difficulty?: string | string[] }>;
}) {
  const { difficulty } = await searchParams;

  return (
    <LeaderboardBrowser
      initialDifficulty={
        typeof difficulty === "string" && isDifficultyId(difficulty) ? difficulty : "easy"
      }
    />
  );
}
