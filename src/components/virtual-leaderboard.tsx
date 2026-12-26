"use client";

import { PlayIcon } from "@radix-ui/react-icons";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { type DifficultyId } from "@/lib/difficulty";
import { formatClickCount, formatPreciseDuration } from "@/lib/leaderboard";
import { type LeaderboardRecordsPage, type RankedLeaderboardEntry } from "@/lib/leaderboard-records";
import { type LeaderboardView } from "@/lib/seasons";

/** Must match the height of .leaderboard-row in globals.css. */
const ROW_HEIGHT = 40;
const OVERSCAN_ROWS = 8;
const LOAD_AHEAD_ROWS = 20;
const FALLBACK_VIEWPORT_HEIGHT = 600;

const EMPTY_MESSAGES: Record<LeaderboardView, string> = {
  season: "No wins saved for this difficulty yet.",
  daily: "No one has cleared today's board yet.",
  archive: "No archived wins for this difficulty.",
};

export function VirtualLeaderboard({
  view,
  difficulty,
  query,
}: {
  view: LeaderboardView;
  difficulty: DifficultyId;
  query: string;
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(FALLBACK_VIEWPORT_HEIGHT);
  const [records, setRecords] = useState<RankedLeaderboardEntry[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [nextOffset, setNextOffset] = useState<number | null>(0);
  const [error, setError] = useState<string | null>(null);

  const firstRow = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN_ROWS);
  const lastVisibleRow = Math.ceil((scrollTop + viewportHeight) / ROW_HEIGHT);
  const visibleRecords = records.slice(firstRow, lastVisibleRow + OVERSCAN_ROWS);
  const shouldLoad =
    nextOffset !== null && error === null && lastVisibleRow + LOAD_AHEAD_ROWS >= records.length;

  useEffect(() => {
    const element = scrollRef.current;

    if (!element) {
      return;
    }

    const observer = new ResizeObserver(() => {
      setViewportHeight(element.clientHeight || FALLBACK_VIEWPORT_HEIGHT);
    });
    observer.observe(element);

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!shouldLoad || nextOffset === null) {
      return;
    }

    const controller = new AbortController();
    const params = new URLSearchParams({ view, difficulty, offset: String(nextOffset) });

    if (query) {
      params.set("q", query);
    }

    async function loadPage() {
      try {
        const response = await fetch(`/api/leaderboard/records?${params}`, {
          cache: "no-store",
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error("Could not load the leaderboard.");
        }

        const page = (await response.json()) as LeaderboardRecordsPage;

        if (controller.signal.aborted) {
          return;
        }

        // A win saved while scrolling shifts later pages, which can repeat a record.
        setRecords((current) => {
          const knownIds = new Set(current.map((record) => record.id));
          return [...current, ...page.records.filter((record) => !knownIds.has(record.id))];
        });
        setTotal(page.total);
        setNextOffset(page.nextOffset);
      } catch {
        if (!controller.signal.aborted) {
          setError("Could not load the leaderboard.");
        }
      }
    }

    void loadPage();

    return () => controller.abort();
  }, [difficulty, nextOffset, query, shouldLoad, view]);

  return (
    <>
      <p className="leaderboard-count" role="status">
        {total === null ? "" : `${total.toLocaleString()} ${total === 1 ? "win" : "wins"}`}
      </p>
      <div
        ref={scrollRef}
        className="leaderboard-scroll"
        role="region"
        aria-label="Leaderboard records"
        tabIndex={0}
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
      >
        <ol className="leaderboard-rows" style={{ height: records.length * ROW_HEIGHT }}>
          {visibleRecords.map((record, index) => (
            <li
              key={record.id}
              className="leaderboard-row"
              aria-setsize={total ?? -1}
              aria-posinset={firstRow + index + 1}
              style={{ transform: `translateY(${(firstRow + index) * ROW_HEIGHT}px)` }}
            >
              <span className="leaderboard-row-rank">#{record.rank}</span>
              <span className="leaderboard-row-name">{record.playerName}</span>
              <span className="leaderboard-row-clicks">{formatClickCount(record.clickCount)}</span>
              <span className="leaderboard-row-time">
                {record.hasReplay ? (
                  <Link
                    className="replay-link"
                    href={`/replay/${record.id}`}
                    prefetch={false}
                    aria-label={`Watch ${record.playerName}, ${formatPreciseDuration(record.completionTimeMs)}`}
                  >
                    <PlayIcon aria-hidden />
                    {formatPreciseDuration(record.completionTimeMs)}
                  </Link>
                ) : (
                  formatPreciseDuration(record.completionTimeMs)
                )}
              </span>
              <span className="leaderboard-row-date">
                {new Date(record.createdAt).toLocaleDateString()}
              </span>
            </li>
          ))}
        </ol>

        {error ? (
          <div className="leaderboard-message">
            <p>{error}</p>
            <button className="button" type="button" onClick={() => setError(null)}>
              Try again
            </button>
          </div>
        ) : null}
        {!error && nextOffset !== null ? <p className="leaderboard-message">Loading...</p> : null}
        {!error && nextOffset === null && records.length === 0 ? (
          <p className="leaderboard-message">
            {query ? `No players match "${query}".` : EMPTY_MESSAGES[view]}
          </p>
        ) : null}
      </div>
    </>
  );
}
