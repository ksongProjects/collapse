import { sanitizePlayerNameInput } from "@/lib/leaderboard";

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 200;

export interface Player {
  id: string;
  name: string;
  isAdmin: boolean;
}

/** Names that look the same, ignoring case and invisible characters, share a key. */
export function getPlayerKey(name: string): string {
  return sanitizePlayerNameInput(name.normalize("NFKC").replace(/\p{C}/gu, "")).toLowerCase();
}
