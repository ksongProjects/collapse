import { type DifficultyId } from "@/lib/difficulty";
import { formatPreciseDuration } from "@/lib/leaderboard";
import { CURRENT_SEASON } from "@/lib/seasons";

export function describePersonalBest(timeMs: number, previousBestMs: number | null): string {
  if (previousBestMs === null) {
    return "First win here. This is your time to beat.";
  }

  const difference = `${(Math.abs(timeMs - previousBestMs) / 1000).toFixed(3)} s`;

  if (timeMs < previousBestMs) {
    return `New personal best, ${difference} faster than before.`;
  }

  return timeMs === previousBestMs
    ? "You matched your personal best exactly."
    : `${difference} off your best of ${formatPreciseDuration(previousBestMs)}.`;
}

function getStorageKey(difficulty: DifficultyId, dailyDate: string | null): string {
  return `collapse-best:season-${CURRENT_SEASON}:${dailyDate ?? "random"}:${difficulty}`;
}

/** Guests have no account, so their best is kept in this browser. */
export function updateGuestBest(
  difficulty: DifficultyId,
  dailyDate: string | null,
  timeMs: number,
): number | null {
  try {
    const key = getStorageKey(difficulty, dailyDate);
    const stored = Number(window.localStorage.getItem(key));
    const previousBestMs = stored > 0 ? stored : null;

    if (previousBestMs === null || timeMs < previousBestMs) {
      window.localStorage.setItem(key, String(timeMs));
    }

    return previousBestMs;
  } catch {
    // Storage can be blocked. The win still counts.
    return null;
  }
}
