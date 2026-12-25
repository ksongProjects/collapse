import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ReviewList } from "@/components/review-list";
import { REVIEW_REASONS } from "@/lib/bot-checks";
import { getLeaderboardCollection, isMongoConfigured, mapLeaderboardDocument } from "@/lib/mongodb";
import { getSessionPlayer } from "@/lib/players";

const MAX_LISTED_RUNS = 100;

export const metadata: Metadata = {
  title: "Review runs | Collapse Game",
  robots: { index: false },
};

export default async function ReviewPage() {
  if (!isMongoConfigured() || !(await getSessionPlayer())?.isAdmin) {
    notFound();
  }

  const documents = await (await getLeaderboardCollection())
    .find({ "review.status": "pending" })
    .sort({ createdAt: -1 })
    .limit(MAX_LISTED_RUNS)
    .toArray();

  return (
    <ReviewList
      initialRuns={documents.map((document) => ({
        ...mapLeaderboardDocument(document),
        // Admins can also watch replays of today's daily board.
        hasReplay: document.hasReplay === true,
        reasons: (document.review?.reasons ?? []).map((reason) => REVIEW_REASONS[reason]),
      }))}
    />
  );
}
