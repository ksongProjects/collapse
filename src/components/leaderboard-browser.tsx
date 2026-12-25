"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";

import { VirtualLeaderboard } from "@/components/virtual-leaderboard";
import { DIFFICULTY_ORDER, getDifficultyLabel, type DifficultyId } from "@/lib/difficulty";
import { MAX_PLAYER_NAME_LENGTH } from "@/lib/leaderboard";
import { LEADERBOARD_VIEW_LABELS, LEADERBOARD_VIEWS, type LeaderboardView } from "@/lib/seasons";

const FILTER_DELAY_MS = 250;

const VIEW_NOTES: Record<LeaderboardView, string> = {
  season: "Faster time ranks higher. Fewer clicks break ties.",
  daily: "Everyone plays the same board. Replays unlock at midnight UTC, when a new one starts.",
  archive: "Wins from before Season 2, when moves had a longer animation.",
};

export function LeaderboardBrowser({
  initialDifficulty,
  initialView,
}: {
  initialDifficulty: DifficultyId;
  initialView: LeaderboardView;
}) {
  const [view, setView] = useState<LeaderboardView>(initialView);
  const [difficulty, setDifficulty] = useState<DifficultyId>(initialDifficulty);
  const [filterText, setFilterText] = useState("");
  const [query, setQuery] = useState("");
  const tabRefs = useRef<Partial<Record<DifficultyId, HTMLButtonElement | null>>>({});

  useEffect(() => {
    const handle = window.setTimeout(() => setQuery(filterText.trim()), FILTER_DELAY_MS);

    return () => window.clearTimeout(handle);
  }, [filterText]);

  function show(nextView: LeaderboardView, nextDifficulty: DifficultyId) {
    setView(nextView);
    setDifficulty(nextDifficulty);
    window.history.replaceState(
      null,
      "",
      `/leaderboard?view=${nextView}&difficulty=${nextDifficulty}`,
    );
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const lastIndex = DIFFICULTY_ORDER.length - 1;
    const index = DIFFICULTY_ORDER.indexOf(difficulty);
    const nextIndex = {
      ArrowRight: index === lastIndex ? 0 : index + 1,
      ArrowLeft: index === 0 ? lastIndex : index - 1,
      Home: 0,
      End: lastIndex,
    }[event.key];

    if (nextIndex === undefined) {
      return;
    }

    event.preventDefault();
    const nextDifficulty = DIFFICULTY_ORDER[nextIndex];
    show(view, nextDifficulty);
    tabRefs.current[nextDifficulty]?.focus();
  }

  return (
    <section className="panel leaderboard-page">
      <div className="leaderboard-page-header">
        <div>
          <p className="eyebrow">Collapse Game</p>
          <h1 className="leaderboard-page-title">Leaderboard</h1>
          <p className="note-text">{VIEW_NOTES[view]}</p>
        </div>
        <Link className="button leaderboard-link" href="/">
          Back to game
        </Link>
      </div>

      <div className="leaderboard-controls">
        <div className="leaderboard-tabs" role="tablist" aria-label="Difficulty">
          {DIFFICULTY_ORDER.map((id) => (
            <button
              key={id}
              ref={(element) => {
                tabRefs.current[id] = element;
              }}
              className="button leaderboard-tab"
              type="button"
              role="tab"
              id={`leaderboard-tab-${id}`}
              aria-selected={id === difficulty}
              aria-controls="leaderboard-tabpanel"
              tabIndex={id === difficulty ? 0 : -1}
              onClick={() => show(view, id)}
              onKeyDown={handleTabKeyDown}
            >
              {getDifficultyLabel(id)}
            </button>
          ))}
        </div>
        <div className="leaderboard-views" role="group" aria-label="Leaderboard">
          {LEADERBOARD_VIEWS.map((id) => (
            <button
              key={id}
              className="button leaderboard-tab"
              type="button"
              aria-pressed={id === view}
              onClick={() => show(id, difficulty)}
            >
              {LEADERBOARD_VIEW_LABELS[id]}
            </button>
          ))}
        </div>
        <input
          className="winner-input leaderboard-filter"
          type="search"
          aria-label="Filter by player name"
          placeholder="Filter by player name"
          autoComplete="off"
          maxLength={MAX_PLAYER_NAME_LENGTH}
          value={filterText}
          onChange={(event) => setFilterText(event.target.value)}
        />
      </div>

      <div
        className="leaderboard-tabpanel"
        role="tabpanel"
        id="leaderboard-tabpanel"
        aria-labelledby={`leaderboard-tab-${difficulty}`}
      >
        {/* The key starts a fresh list, scrolled to the top, for each tab and filter. */}
        <VirtualLeaderboard
          key={`${view}:${difficulty}:${query}`}
          view={view}
          difficulty={difficulty}
          query={query}
        />
      </div>
    </section>
  );
}
