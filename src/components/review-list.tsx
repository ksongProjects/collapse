"use client";

import Link from "next/link";
import { useState } from "react";

import { getDifficultyLabel } from "@/lib/difficulty";
import {
  formatClickCount,
  formatPreciseDuration,
  type LeaderboardEntry,
} from "@/lib/leaderboard";

interface FlaggedRun extends LeaderboardEntry {
  reasons: string[];
}

export function ReviewList({ initialRuns }: { initialRuns: FlaggedRun[] }) {
  const [runs, setRuns] = useState(initialRuns);
  const [error, setError] = useState<string | null>(null);

  async function decide(id: string, status: "approved" | "rejected") {
    setError(null);

    try {
      const response = await fetch("/api/admin/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });

      if (!response.ok) {
        throw new Error();
      }

      setRuns((current) => current.filter((run) => run.id !== id));
    } catch {
      setError("Could not save the decision. Try again.");
    }
  }

  return (
    <section className="panel review-page">
      <div className="leaderboard-page-header">
        <div>
          <p className="eyebrow">Admin</p>
          <h1 className="leaderboard-page-title">Review runs</h1>
          <p className="note-text">
            Approved runs join the leaderboard. Rejected runs stay hidden but are not deleted.
          </p>
        </div>
        <Link className="button leaderboard-link" href="/">
          Back to game
        </Link>
      </div>

      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      {runs.length === 0 ? <p className="leaderboard-empty">No runs to review.</p> : null}

      <ul className="review-runs">
        {runs.map((run) => (
          <li key={run.id} className="leaderboard-item review-run">
            <div className="leaderboard-copy">
              <p className="leaderboard-rank">
                {run.playerName} | {getDifficultyLabel(run.difficulty)} |{" "}
                {formatPreciseDuration(run.completionTimeMs)} | {formatClickCount(run.clickCount)}
              </p>
              <p className="leaderboard-meta">{run.reasons.join(" ")}</p>
            </div>
            <div className="review-actions">
              {run.hasReplay ? (
                <Link className="button leaderboard-link" href={`/replay/${run.id}`}>
                  Watch
                </Link>
              ) : null}
              <button className="button" type="button" onClick={() => decide(run.id, "rejected")}>
                Reject
              </button>
              <button
                className="button button-primary"
                type="button"
                onClick={() => decide(run.id, "approved")}
              >
                Approve
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
