import {
  MongoClient,
  ServerApiVersion,
  type Collection,
  type ObjectId,
  type WithId,
} from "mongodb";

import { type ReviewReason } from "@/lib/bot-checks";
import { type DifficultyId } from "@/lib/difficulty";
import { type Board } from "@/lib/game";
import { isReplayAvailable } from "@/lib/replays";
import { type RunMove, type RunResult } from "@/lib/runs";

export const DUPLICATE_KEY_CODE = 11000;
const RUN_LIFETIME_SECONDS = 24 * 60 * 60;

export interface LeaderboardDocument {
  playerName: string;
  difficulty: DifficultyId;
  clickCount: number;
  completionTimeMs: number;
  createdAt: Date;
  /** Set for wins on a daily board, as YYYY-MM-DD in UTC. */
  dailyDate?: string;
  /** Set when the player was signed in. */
  playerId?: string;
  hasReplay?: boolean;
  /** Set when the run looked automated. Only approved ones are listed. */
  review?: { status: "pending" | "approved" | "rejected"; reasons: ReviewReason[] };
}

/** A board issued by the server. Its id becomes the leaderboard record's id. */
export interface RunDocument {
  _id: ObjectId;
  difficulty: DifficultyId;
  board: Board;
  issuedAt: Date;
  dailyDate?: string;
  /** Set once the finished run has been verified. */
  result?: RunResult;
  moves?: RunMove[];
  reviewReasons?: ReviewReason[];
}

export interface DailyBoardDocument {
  /** The date and difficulty, such as 2026-12-25:easy. */
  _id: string;
  board: Board;
}

/** Shares its id with the leaderboard record. */
export interface ReplayDocument {
  _id: ObjectId;
  board: Board;
  moves: RunMove[];
}

export interface PlayerDocument {
  /** The name's key from getPlayerKey, which keeps names unique. */
  _id: string;
  name: string;
  salt: string;
  passwordHash: string;
  createdAt: Date;
}

export interface SessionDocument {
  /** SHA-256 of the session cookie. */
  _id: string;
  playerId: string;
  expiresAt: Date;
}

export interface AttemptDocument {
  _id: string;
  count: number;
  expiresAt: Date;
}

interface GlobalMongoCache {
  client: MongoClient | null;
  promise: Promise<MongoClient> | null;
  indexesReady: Promise<void> | null;
  runIndexesReady?: Promise<void>;
  sessionIndexReady?: Promise<string>;
  attemptIndexReady?: Promise<string>;
}

declare global {
  var __mongoCache__: GlobalMongoCache | undefined;
}

const uri = process.env.MONGODB_URI;
const dbName = process.env.MONGODB_DB;

const cache =
  global.__mongoCache__ ??
  (global.__mongoCache__ = {
    client: null,
    promise: null,
    indexesReady: null,
  });

export function isMongoConfigured(): boolean {
  return Boolean(uri && dbName);
}

export async function getMongoClient(): Promise<MongoClient> {
  if (!uri) {
    throw new Error("Missing MONGODB_URI.");
  }

  if (cache.client) {
    return cache.client;
  }

  if (!cache.promise) {
    cache.promise = new MongoClient(uri, {
      serverApi: {
        version: ServerApiVersion.v1,
        strict: true,
        deprecationErrors: true,
      },
    }).connect();
  }

  cache.client = await cache.promise;
  return cache.client;
}

export async function getLeaderboardCollection(): Promise<Collection<LeaderboardDocument>> {
  if (!dbName) {
    throw new Error("Missing MONGODB_DB.");
  }

  const client = await getMongoClient();
  const collection = client.db(dbName).collection<LeaderboardDocument>("leaderboard_entries");

  if (!cache.indexesReady) {
    cache.indexesReady = collection
      .createIndexes([
        {
          key: {
            difficulty: 1,
            clickCount: 1,
            completionTimeMs: 1,
            createdAt: 1,
          },
          name: "difficulty_clicks_time_createdAt",
        },
        {
          key: { dailyDate: 1, difficulty: 1, clickCount: 1, completionTimeMs: 1 },
          name: "dailyDate_difficulty_clicks_time",
          partialFilterExpression: { dailyDate: { $exists: true } },
        },
        {
          key: { playerId: 1, difficulty: 1, clickCount: 1, completionTimeMs: 1 },
          name: "playerId_difficulty_clicks_time",
          partialFilterExpression: { playerId: { $exists: true } },
        },
      ])
      .then(() => undefined);
  }

  await cache.indexesReady;

  return collection;
}

export async function getDailyBoardsCollection(): Promise<Collection<DailyBoardDocument>> {
  if (!dbName) {
    throw new Error("Missing MONGODB_DB.");
  }

  return (await getMongoClient()).db(dbName).collection<DailyBoardDocument>("daily_boards");
}

export async function getReplaysCollection(): Promise<Collection<ReplayDocument>> {
  if (!dbName) {
    throw new Error("Missing MONGODB_DB.");
  }

  return (await getMongoClient()).db(dbName).collection<ReplayDocument>("replays");
}

export async function getPlayersCollection(): Promise<Collection<PlayerDocument>> {
  if (!dbName) {
    throw new Error("Missing MONGODB_DB.");
  }

  return (await getMongoClient()).db(dbName).collection<PlayerDocument>("players");
}

export async function getSessionsCollection(): Promise<Collection<SessionDocument>> {
  if (!dbName) {
    throw new Error("Missing MONGODB_DB.");
  }

  const collection = (await getMongoClient()).db(dbName).collection<SessionDocument>("sessions");
  cache.sessionIndexReady ??= collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await cache.sessionIndexReady;

  return collection;
}

export async function getAttemptsCollection(): Promise<Collection<AttemptDocument>> {
  if (!dbName) {
    throw new Error("Missing MONGODB_DB.");
  }

  const collection = (await getMongoClient())
    .db(dbName)
    .collection<AttemptDocument>("account_attempts");
  cache.attemptIndexReady ??= collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await cache.attemptIndexReady;

  return collection;
}

export async function getRunsCollection(): Promise<Collection<RunDocument>> {
  if (!dbName) {
    throw new Error("Missing MONGODB_DB.");
  }

  const client = await getMongoClient();
  const collection = client.db(dbName).collection<RunDocument>("game_runs");

  // Runs are temporary: MongoDB removes them a day after they were issued.
  cache.runIndexesReady ??= collection
    .createIndexes([
      { key: { issuedAt: 1 }, name: "issuedAt_ttl", expireAfterSeconds: RUN_LIFETIME_SECONDS },
    ])
    .then(() => undefined);

  await cache.runIndexesReady;

  return collection;
}

export function mapLeaderboardDocument(document: WithId<LeaderboardDocument>) {
  return {
    id: document._id.toString(),
    playerName: document.playerName,
    difficulty: document.difficulty,
    clickCount:
      typeof document.clickCount === "number" && Number.isFinite(document.clickCount)
        ? document.clickCount
        : Number.MAX_SAFE_INTEGER,
    completionTimeMs: document.completionTimeMs,
    createdAt: document.createdAt.toISOString(),
    hasReplay: isReplayAvailable(document),
  };
}
