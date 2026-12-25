"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

import { DIFFICULTY_PRESETS, getDifficultyLabel } from "@/lib/difficulty";
import { getGroupAt, getPalette, playGroup, type Board } from "@/lib/game";
import {
  formatClickCount,
  formatPreciseDuration,
  type LeaderboardEntry,
} from "@/lib/leaderboard";
import { type RunMove } from "@/lib/runs";

const CELL_SIZE = 32;
const SPEEDS = [0.25, 0.5, 1, 2];
/** How long the next group is outlined before it is removed. */
const HIGHLIGHT_MS = 150;

interface ReplayPlayerProps {
  record: LeaderboardEntry;
  board: Board;
  moves: RunMove[];
}

export function ReplayPlayer({ record, board, moves }: ReplayPlayerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [palette] = useState(() => getPalette(DIFFICULTY_PRESETS[record.difficulty].colorCount));
  const [time, setTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const duration = record.completionTimeMs;
  const isAtEnd = time >= duration;
  const playedMoves = moves.filter((move) => move.time <= time).length;

  // boards[n] is the board after n moves.
  const boards = useMemo(() => {
    const result = [board];

    for (const { row, col } of moves) {
      const current = result[result.length - 1];
      result.push(playGroup(current, row, col)?.board ?? current);
    }

    return result;
  }, [board, moves]);

  useEffect(() => {
    if (!isPlaying || isAtEnd) {
      return;
    }

    let previous = performance.now();
    let frame = window.requestAnimationFrame(function tick(now) {
      const step = Math.max(0, now - previous) * speed;
      previous = now;
      setTime((current) => Math.min(duration, current + step));
      frame = window.requestAnimationFrame(tick);
    });

    return () => window.cancelAnimationFrame(frame);
  }, [duration, isAtEnd, isPlaying, speed]);

  const nextMove = moves[playedMoves];
  const showsNextMove = nextMove !== undefined && nextMove.time - time <= HIGHLIGHT_MS;

  useEffect(() => {
    const context = canvasRef.current?.getContext("2d");

    if (!context) {
      return;
    }

    const current = boards[playedMoves];
    context.clearRect(0, 0, context.canvas.width, context.canvas.height);

    current.forEach((cells, row) =>
      cells.forEach((color, col) => {
        if (color !== null) {
          context.fillStyle = palette[color].hex;
          context.fillRect(col * CELL_SIZE + 1, row * CELL_SIZE + 1, CELL_SIZE - 2, CELL_SIZE - 2);
        }
      }),
    );

    if (showsNextMove) {
      context.strokeStyle = "#ffffff";
      context.lineWidth = 3;

      for (const { row, col } of getGroupAt(current, nextMove.row, nextMove.col)?.cells ?? []) {
        context.strokeRect(col * CELL_SIZE + 3, row * CELL_SIZE + 3, CELL_SIZE - 6, CELL_SIZE - 6);
      }
    }
  }, [boards, nextMove, palette, playedMoves, showsNextMove]);

  function togglePlay() {
    if (isAtEnd) {
      setTime(0);
      setIsPlaying(true);
    } else {
      setIsPlaying(!isPlaying);
    }
  }

  return (
    <section className="panel replay-page">
      <div className="leaderboard-page-header">
        <div>
          <p className="eyebrow">Replay | {getDifficultyLabel(record.difficulty)}</p>
          <h1 className="leaderboard-page-title">{record.playerName}</h1>
          <p className="note-text">
            {formatPreciseDuration(duration)} | {formatClickCount(record.clickCount)}
          </p>
        </div>
        <Link className="button leaderboard-link" href="/leaderboard">
          Leaderboard
        </Link>
      </div>

      <canvas
        ref={canvasRef}
        className="replay-canvas"
        role="img"
        aria-label="Replay board"
        width={board[0].length * CELL_SIZE}
        height={board.length * CELL_SIZE}
      />

      <div className="replay-status">
        <span>{formatPreciseDuration(time)}</span>
        <span>
          {playedMoves} / {formatClickCount(moves.length)}
        </span>
      </div>
      <input
        className="replay-slider"
        type="range"
        aria-label="Replay position"
        min={0}
        max={duration}
        value={Math.floor(time)}
        onChange={(event) => {
          setIsPlaying(false);
          setTime(Number(event.target.value));
        }}
      />

      <div className="replay-controls">
        <button className="button button-primary" type="button" onClick={togglePlay}>
          {isAtEnd ? "Play again" : isPlaying ? "Pause" : "Play"}
        </button>
        <div className="leaderboard-tabs" role="group" aria-label="Speed">
          {SPEEDS.map((option) => (
            <button
              key={option}
              className="button leaderboard-tab"
              type="button"
              aria-pressed={option === speed}
              onClick={() => setSpeed(option)}
            >
              {option}x
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
