import { type DifficultyId } from "@/lib/difficulty";
import { type Board } from "@/lib/game";
import { type RunMove, type RunResult } from "@/lib/runs";

const START_TIMEOUT_MS = 8000;
const FINISH_ATTEMPTS = 2;

export interface IssuedRun {
  runId: string;
  board: Board;
  dailyDate: string | null;
}

export interface FinishedRun {
  /** Why the run was not verified, or null when it was. */
  error: string | null;
  /** Null when the comparison is unavailable. */
  best: { isGuest: boolean; previousBest: RunResult | null } | null;
}

/** Resolves once the tab is visible, so the clock never runs on an unseen board. */
export function waitUntilVisible(signal: AbortSignal): Promise<void> {
  if (!document.hidden) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    document.addEventListener(
      "visibilitychange",
      function handleChange() {
        if (!document.hidden) {
          document.removeEventListener("visibilitychange", handleChange);
          resolve();
        }
      },
      { signal },
    );
  });
}

/** Returns null when the server cannot issue a run. The game is then unranked. */
export async function requestRun(
  difficulty: DifficultyId,
  daily: boolean,
  signal: AbortSignal,
): Promise<IssuedRun | null> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timeout = window.setTimeout(abort, START_TIMEOUT_MS);
  signal.addEventListener("abort", abort);

  try {
    const response = await fetch("/api/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ difficulty, daily }),
      signal: controller.signal,
    });
    const payload = (await response.json()) as Partial<IssuedRun>;

    return response.ok && typeof payload.runId === "string" && Array.isArray(payload.board)
      ? { runId: payload.runId, board: payload.board, dailyDate: payload.dailyDate ?? null }
      : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeout);
    signal.removeEventListener("abort", abort);
  }
}

/** Sends the finished run right away. Never rejects. */
export async function finishRun(runId: string, moves: RunMove[]): Promise<FinishedRun> {
  for (let attempt = 1; attempt <= FINISH_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch("/api/runs/finish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ runId, moves }),
      });

      if (response.ok) {
        const payload = (await response.json()) as Partial<FinishedRun>;
        return { error: null, best: payload.best ?? null };
      }

      if (response.status < 500) {
        const payload = (await response.json()) as { error?: string };
        return { error: payload.error ?? "This run could not be verified.", best: null };
      }
    } catch {
      // Network error: try again.
    }
  }

  return { error: "Could not reach the server to verify this run.", best: null };
}
