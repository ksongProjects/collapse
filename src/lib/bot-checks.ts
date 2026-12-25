import { type RunMove } from "@/lib/runs";

/** The fastest verified human runs so far average about 215 ms per move. */
const MIN_AVERAGE_GAP_MS = 120;
const BURST_GAPS = 10;
const MIN_BURST_AVERAGE_GAP_MS = 100;
/** People vary their rhythm by far more than this share of the average gap. */
const MIN_RHYTHM_VARIATION = 0.08;
const MIN_GAPS = 10;

export const REVIEW_REASONS = {
  "too-fast": "Moves were faster than people normally play.",
  burst: "A long streak of moves was faster than people normally play.",
  "even-rhythm": "Moves were spaced too evenly.",
} as const;
export type ReviewReason = keyof typeof REVIEW_REASONS;

function average(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** Lists why a verified run looks automated. An empty list means it looks fine. */
export function findReviewReasons(moves: readonly RunMove[]): ReviewReason[] {
  const gaps = moves.slice(1).map((move, index) => move.time - moves[index].time);

  if (gaps.length < MIN_GAPS) {
    return [];
  }

  const reasons: ReviewReason[] = [];
  const averageGap = average(gaps);

  if (averageGap < MIN_AVERAGE_GAP_MS) {
    reasons.push("too-fast");
  } else if (
    gaps.some(
      (_, start) =>
        start + BURST_GAPS <= gaps.length &&
        average(gaps.slice(start, start + BURST_GAPS)) < MIN_BURST_AVERAGE_GAP_MS,
    )
  ) {
    reasons.push("burst");
  }

  const deviation = Math.sqrt(average(gaps.map((gap) => (gap - averageGap) ** 2)));

  if (deviation / averageGap < MIN_RHYTHM_VARIATION) {
    reasons.push("even-rhythm");
  }

  return reasons;
}
