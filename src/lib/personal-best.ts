import { type DifficultyId } from "@/lib/difficulty";
import { formatClickCount } from "@/lib/leaderboard";
import { isBetterResult, type RunResult } from "@/lib/runs";
import { CURRENT_SEASON } from "@/lib/seasons";

export function describePersonalBest(result: RunResult, previousBest: RunResult | null): string {
  if (previousBest === null) {
    return "First win here. This is your score to beat.";
  }

  const extraClicks = result.clickCount - previousBest.clickCount;
  const extraMs = result.completionTimeMs - previousBest.completionTimeMs;
  const seconds = `${(Math.abs(extraMs) / 1000).toFixed(3)} s`;

  if (extraClicks < 0) {
    return `New personal best, ${formatClickCount(-extraClicks)} fewer than before.`;
  }

  if (extraClicks > 0) {
    return `${formatClickCount(extraClicks)} more than your best of ${previousBest.clickCount}.`;
  }

  if (extraMs === 0) {
    return "You matched your personal best exactly.";
  }

  return extraMs < 0
    ? `New personal best, the same clicks but ${seconds} faster.`
    : `The same clicks as your best, but ${seconds} slower.`;
}

function getStorageKey(difficulty: DifficultyId, dailyDate: string | null): string {
  return `collapse-best:season-${CURRENT_SEASON}:${dailyDate ?? "random"}:${difficulty}`;
}

function parseResult(stored: string | null): RunResult | null {
  const value = JSON.parse(stored ?? "null") as Partial<RunResult> | null;

  // Bests saved before clicks decided the ranking are plain times, so they are ignored.
  return typeof value?.clickCount === "number" && typeof value.completionTimeMs === "number"
    ? { clickCount: value.clickCount, completionTimeMs: value.completionTimeMs }
    : null;
}

/** Guests have no account, so their best is kept in this browser. */
export function updateGuestBest(
  difficulty: DifficultyId,
  dailyDate: string | null,
  result: RunResult,
): RunResult | null {
  try {
    const key = getStorageKey(difficulty, dailyDate);
    const previousBest = parseResult(window.localStorage.getItem(key));

    if (previousBest === null || isBetterResult(result, previousBest)) {
      window.localStorage.setItem(key, JSON.stringify(result));
    }

    return previousBest;
  } catch {
    // Storage can be blocked. The win still counts.
    return null;
  }
}
