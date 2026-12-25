/** The daily board changes at midnight UTC for every player at once. */
export function getDailyDate(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}
