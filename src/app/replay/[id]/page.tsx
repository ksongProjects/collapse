import type { Metadata } from "next";
import { ObjectId } from "mongodb";
import { notFound } from "next/navigation";

import { ReplayPlayer } from "@/components/replay-player";
import {
  getLeaderboardCollection,
  getReplaysCollection,
  isMongoConfigured,
  mapLeaderboardDocument,
} from "@/lib/mongodb";
import { getSessionPlayer } from "@/lib/players";
import { isReplayAvailable } from "@/lib/replays";

export const metadata: Metadata = { title: "Replay | Collapse Game" };

export default async function ReplayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  if (!ObjectId.isValid(id) || !isMongoConfigured()) {
    notFound();
  }

  const _id = new ObjectId(id);
  const [document, replay] = await Promise.all([
    (await getLeaderboardCollection()).findOne({ _id }),
    (await getReplaysCollection()).findOne({ _id }),
  ]);

  if (!document || !replay) {
    notFound();
  }

  const isListed = !document.review || document.review.status === "approved";

  // Admins need to see runs that are hidden from everyone else.
  if ((!isListed || !isReplayAvailable(document)) && !(await getSessionPlayer())?.isAdmin) {
    notFound();
  }

  return (
    <ReplayPlayer
      record={mapLeaderboardDocument(document)}
      board={replay.board}
      moves={replay.moves}
    />
  );
}
