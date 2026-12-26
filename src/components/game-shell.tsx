"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";

import Link from "next/link";

import { AccountPanel } from "@/components/account-panel";
import { DifficultySelect } from "@/components/difficulty-select";
import {
  DIFFICULTY_ORDER,
  DIFFICULTY_PRESETS,
  getDifficultyDescription,
  getDifficultyLabel,
  isDifficultyId,
  type DifficultyId,
} from "@/lib/difficulty";
import {
  analyzeBoard,
  createBoardData,
  getPalette,
  getStatus,
  playGroup,
  type Board,
  type BoardSize,
  type GameStatus,
  type PaletteColor,
} from "@/lib/game";
import {
  formatClickCount,
  formatDuration,
  formatPreciseDuration,
  MAX_PLAYER_NAME_LENGTH,
  sanitizePlayerNameInput,
  type LeaderboardEntry,
} from "@/lib/leaderboard";
import { type Player } from "@/lib/player";
import { describePersonalBest, updateGuestBest } from "@/lib/personal-best";
import { finishRun, requestRun, waitUntilVisible, type FinishedRun } from "@/lib/run-client";
import {
  MOVE_LOCK_MS,
  MOVEMENT_ANIMATION_MS,
  REMOVAL_ANIMATION_MS,
  type RunMove,
  type RunResult,
} from "@/lib/runs";
import { CURRENT_SEASON } from "@/lib/seasons";

const DEFAULT_DIFFICULTY: DifficultyId = "easy";
const DEFAULT_PRESET = DIFFICULTY_PRESETS[DEFAULT_DIFFICULTY];
const LEADERBOARD_PAGE_SIZE = 5;
const BOARD_MAX_VIEWPORT_RATIO = 0.75;

interface BoardAnimation {
  baseBoard: Board;
  nextBoard: Board;
  removed: Array<{
    color: number;
    row: number;
    col: number;
  }>;
  moved: Array<{
    color: number;
    from: {
      row: number;
      col: number;
    };
    to: {
      row: number;
      col: number;
    };
  }>;
  startedAt: number;
  nextStatus: GameStatus;
}

interface ActiveRun {
  /** Null when the server could not issue the board, so the run is unranked. */
  id: string | null;
  dailyDate: string | null;
  board: Board;
  moves: RunMove[];
  /** Null until the board has been shown. */
  startedAt: number | null;
  isOver: boolean;
  /** Set once the win has been sent to the server. */
  verification: Promise<FinishedRun> | null;
}

interface Press {
  clientX: number;
  clientY: number;
  time: number;
  handled: boolean;
}

/** When the input happened, rather than when the browser got around to handling it. */
function getEventTime(event: { timeStamp: number }): number {
  const now = performance.now();

  return event.timeStamp > 0 && event.timeStamp <= now ? event.timeStamp : now;
}

function createEmptyBoard(size: BoardSize): Board {
  return Array.from({ length: size.rows }, () => Array<number | null>(size.columns).fill(null));
}

function getApiError(payload: unknown, fallbackMessage: string): string {
  if (
    typeof payload === "object" &&
    payload !== null &&
    "error" in payload &&
    typeof payload.error === "string"
  ) {
    return payload.error;
  }

  return fallbackMessage;
}

function clamp01(value: number): number {
  return Math.min(Math.max(value, 0), 1);
}

function easeInCubic(value: number): number {
  return value * value * value;
}

function easeOutCubic(value: number): number {
  return 1 - (1 - value) ** 3;
}

function toCellKey(row: number, col: number, columns: number): number {
  return row * columns + col;
}

export function GameShell() {
  const shellRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boardScrollRef = useRef<HTMLDivElement>(null);
  const timerHandleRef = useRef<number | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const resizeFrameRef = useRef<number | null>(null);
  const animationRef = useRef<BoardAnimation | null>(null);
  const drawBoardRef = useRef<(() => void) | null>(null);
  const runRef = useRef<ActiveRun | null>(null);
  const pressRef = useRef<Press | null>(null);
  const nameInputId = useId();

  const [difficulty, setDifficulty] = useState<DifficultyId>(DEFAULT_DIFFICULTY);
  const [selectedDifficulty, setSelectedDifficulty] = useState<DifficultyId>(DEFAULT_DIFFICULTY);
  const [isDaily, setIsDaily] = useState(false);
  const [boardSeed, setBoardSeed] = useState(0);
  const [board, setBoard] = useState<Board>(createEmptyBoard(DEFAULT_PRESET.size));
  const [palette, setPalette] = useState<readonly PaletteColor[]>([]);
  const [status, setStatus] = useState<GameStatus>("playing");
  const [boardReady, setBoardReady] = useState(false);
  const [isRanked, setIsRanked] = useState(true);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [bestNote, setBestNote] = useState<string | null>(null);
  const [clickCount, setClickCount] = useState(0);

  const [leaderboardRecords, setLeaderboardRecords] = useState<LeaderboardEntry[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(true);
  const [leaderboardError, setLeaderboardError] = useState<string | null>(null);
  const [leaderboardReloadToken, setLeaderboardReloadToken] = useState(0);
  const [leaderboardPage, setLeaderboardPage] = useState(0);

  const [player, setPlayer] = useState<Player | null>(null);
  const [playerName, setPlayerName] = useState("");
  const [submitPending, setSubmitPending] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [hasSubmittedWin, setHasSubmittedWin] = useState(false);

  const activePreset = DIFFICULTY_PRESETS[difficulty];

  useEffect(() => {
    const controller = new AbortController();

    if (animationFrameRef.current !== null) {
      window.cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }

    animationRef.current = null;

    runRef.current = null;
    pressRef.current = null;

    setBoard(createEmptyBoard(activePreset.size));
    setPalette(getPalette(activePreset.colorCount));
    setStatus("playing");
    setBoardReady(false);
    setIsRanked(true);
    setElapsedMs(0);
    setClickCount(0);
    setBestNote(null);
    setPlayerName("");
    setSubmitError(null);
    setSubmitSuccess(null);
    setHasSubmittedWin(false);

    async function loadRun() {
      await waitUntilVisible(controller.signal);
      const issuedRun = await requestRun(difficulty, isDaily, controller.signal);

      if (controller.signal.aborted) {
        return;
      }

      const nextBoard =
        issuedRun?.board ?? createBoardData(activePreset.size, activePreset.colorCount).board;
      const nextStatus = getStatus(analyzeBoard(nextBoard)).status;

      runRef.current = {
        id: issuedRun?.runId ?? null,
        dailyDate: issuedRun?.dailyDate ?? null,
        board: nextBoard,
        moves: [],
        startedAt: null,
        isOver: nextStatus !== "playing",
        verification: null,
      };
      setBoard(nextBoard);
      setStatus(nextStatus);
      setIsRanked(issuedRun !== null);
      setBoardReady(true);
    }

    void loadRun();

    return () => controller.abort();
  }, [activePreset.colorCount, activePreset.size, boardSeed, difficulty, isDaily]);

  useEffect(() => {
    return () => {
      if (animationFrameRef.current !== null) {
        window.cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }

      if (resizeFrameRef.current !== null) {
        window.cancelAnimationFrame(resizeFrameRef.current);
        resizeFrameRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function loadPlayer() {
      try {
        const response = await fetch("/api/account", { signal: controller.signal });
        const payload = (await response.json()) as { player?: Player | null };
        setPlayer(payload.player ?? null);
      } catch {
        // Play continues as a guest.
      }
    }

    void loadPlayer();

    return () => controller.abort();
  }, []);

  useEffect(() => {
    let isActive = true;

    async function loadLeaderboard() {
      setLeaderboardLoading(true);
      setLeaderboardError(null);

      try {
        const response = await fetch(`/api/leaderboard?difficulty=${difficulty}${isDaily ? "&view=daily" : ""}`, {
          cache: "no-store",
        });
        const payload = (await response.json().catch(() => null)) as unknown;

        if (!response.ok) {
          throw new Error(getApiError(payload, "Could not load the leaderboard."));
        }

        if (!isActive) {
          return;
        }

        const records =
          typeof payload === "object" &&
          payload !== null &&
          "records" in payload &&
          Array.isArray(payload.records)
            ? (payload.records as LeaderboardEntry[])
            : [];

        setLeaderboardRecords(records);
        setLeaderboardLoading(false);
      } catch (error) {
        if (!isActive) {
          return;
        }

        setLeaderboardRecords([]);
        setLeaderboardError(
          error instanceof Error ? error.message : "Could not load the leaderboard.",
        );
        setLeaderboardLoading(false);
      }
    }

    void loadLeaderboard();

    return () => {
      isActive = false;
    };
  }, [difficulty, isDaily, leaderboardReloadToken]);

  useEffect(() => {
    setLeaderboardPage(0);
  }, [difficulty, isDaily]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const boardScroll = boardScrollRef.current;

    if (!canvas || !boardScroll || palette.length === 0) {
      return;
    }

    const context = canvas.getContext("2d");

    if (!context) {
      return;
    }

    const canvasElement = canvas;
    const shellElement = shellRef.current;
    const boardScrollElement = boardScroll;
    const boardPanelElement = boardScrollElement.closest(".board-panel");
    const drawingContext = context;

    function drawBoard() {
      const boardScrollStyles = window.getComputedStyle(boardScrollElement);
      const horizontalPadding =
        Number.parseFloat(boardScrollStyles.paddingLeft) +
        Number.parseFloat(boardScrollStyles.paddingRight);
      const verticalPadding =
        Number.parseFloat(boardScrollStyles.paddingTop) +
        Number.parseFloat(boardScrollStyles.paddingBottom);
      const viewportHeight = Math.floor(document.documentElement.clientHeight || window.innerHeight);
      const boardMaxHeight = Math.max(
        activePreset.size.rows,
        Math.floor(viewportHeight * BOARD_MAX_VIEWPORT_RATIO),
      );
      const availableWidth = Math.max(
        activePreset.size.columns,
        Math.floor(boardScrollElement.clientWidth - horizontalPadding),
      );
      const availableHeight = Math.max(
        activePreset.size.rows,
        Math.floor(boardMaxHeight - verticalPadding),
      );
      const cellSize = Math.max(
        1,
        Math.floor(
          Math.min(
            availableWidth / activePreset.size.columns,
            availableHeight / activePreset.size.rows,
          ),
        ),
      );
      const boardWidth = activePreset.size.columns * cellSize;
      const boardHeight = activePreset.size.rows * cellSize;
      const dpr = window.devicePixelRatio || 1;

      canvasElement.width = boardWidth * dpr;
      canvasElement.height = boardHeight * dpr;
      canvasElement.style.width = `${boardWidth}px`;
      canvasElement.style.height = `${boardHeight}px`;
      drawingContext.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawingContext.imageSmoothingEnabled = false;

      const backdrop = drawingContext.createLinearGradient(0, 0, boardWidth, boardHeight);
      backdrop.addColorStop(0, "#0f172a");
      backdrop.addColorStop(1, "#020617");
      drawingContext.fillStyle = backdrop;
      drawingContext.fillRect(0, 0, boardWidth, boardHeight);

      for (let row = 0; row < activePreset.size.rows; row += 1) {
        for (let col = 0; col < activePreset.size.columns; col += 1) {
          drawingContext.fillStyle = "#111827";
          drawingContext.fillRect(col * cellSize, row * cellSize, cellSize, cellSize);
        }
      }

      function drawTile(
        row: number,
        col: number,
        colorIndex: number,
        options?: {
          offsetX?: number;
          offsetY?: number;
          alpha?: number;
          scale?: number;
        },
      ) {
        const color = palette[colorIndex];

        if (!color) {
          return;
        }

        const offsetX = options?.offsetX ?? 0;
        const offsetY = options?.offsetY ?? 0;
        const alpha = options?.alpha ?? 1;
        const scale = options?.scale ?? 1;
        const inset = Math.min(1, Math.max(cellSize / 6, 1));
        const tileSize = Math.max(1, cellSize - inset * 2);
        const scaledSize = Math.max(1, tileSize * scale);
        const x = col * cellSize + inset + offsetX + (tileSize - scaledSize) / 2;
        const y = row * cellSize + inset + offsetY + (tileSize - scaledSize) / 2;

        drawingContext.save();
        drawingContext.globalAlpha = alpha;
        drawingContext.fillStyle = color.hex;
        drawingContext.fillRect(x, y, scaledSize, scaledSize);
        drawingContext.restore();
      }

      function drawStaticBoard(currentBoard: Board, omittedKeys?: Set<number>) {
        for (let row = 0; row < activePreset.size.rows; row += 1) {
          for (let col = 0; col < activePreset.size.columns; col += 1) {
            if (omittedKeys?.has(toCellKey(row, col, activePreset.size.columns))) {
              continue;
            }

            const cell = currentBoard[row]?.[col] ?? null;

            if (cell === null) {
              continue;
            }

            drawTile(row, col, cell);
          }
        }
      }

      const animation = animationRef.current;

      if (!animation) {
        drawStaticBoard(board);
        return;
      }

      const elapsed = performance.now() - animation.startedAt;

      if (elapsed < REMOVAL_ANIMATION_MS) {
        const removalProgress = clamp01(elapsed / REMOVAL_ANIMATION_MS);
        const removedKeys = new Set(
          animation.removed.map((cell) => toCellKey(cell.row, cell.col, activePreset.size.columns)),
        );

        drawStaticBoard(animation.baseBoard, removedKeys);

        for (const cell of animation.removed) {
          drawTile(cell.row, cell.col, cell.color, {
            alpha: 1 - easeOutCubic(removalProgress),
            scale: 1 - 0.28 * easeInCubic(removalProgress),
          });
        }

        return;
      }

      const movementProgress = clamp01(
        (elapsed - REMOVAL_ANIMATION_MS) / MOVEMENT_ANIMATION_MS,
      );
      const settledBoard = animation.nextBoard;
      const movingDestinationKeys = new Set(
        animation.moved.map((cell) => toCellKey(cell.to.row, cell.to.col, activePreset.size.columns)),
      );

      drawStaticBoard(settledBoard, movingDestinationKeys);

      for (const cell of animation.moved) {
        const easedProgress = easeOutCubic(movementProgress);
        const travelX = (cell.to.col - cell.from.col) * cellSize * easedProgress;
        const travelY = (cell.to.row - cell.from.row) * cellSize * easedProgress;

        drawTile(cell.from.row, cell.from.col, cell.color, {
          offsetX: travelX,
          offsetY: travelY,
        });
      }

    }

    function scheduleBoardDraw() {
      if (resizeFrameRef.current !== null) {
        window.cancelAnimationFrame(resizeFrameRef.current);
      }

      resizeFrameRef.current = window.requestAnimationFrame(() => {
        resizeFrameRef.current = null;
        drawBoard();
      });
    }

    drawBoardRef.current = drawBoard;
    scheduleBoardDraw();

    const resizeObserver = new ResizeObserver(scheduleBoardDraw);
    resizeObserver.observe(boardScrollElement);

    if (shellElement instanceof HTMLElement) {
      resizeObserver.observe(shellElement);
    }

    if (boardPanelElement instanceof HTMLElement) {
      resizeObserver.observe(boardPanelElement);
    }

    window.addEventListener("resize", scheduleBoardDraw);

    return () => {
      resizeObserver.disconnect();
      window.removeEventListener("resize", scheduleBoardDraw);

      if (resizeFrameRef.current !== null) {
        window.cancelAnimationFrame(resizeFrameRef.current);
        resizeFrameRef.current = null;
      }
    };
  }, [activePreset.size.columns, activePreset.size.rows, board, palette]);

  // Declared after the drawing effect: the first frame draws the board, and the
  // clock starts on the next one, once the player can see it.
  useEffect(() => {
    const run = runRef.current;

    if (!boardReady || !run || run.isOver) {
      return;
    }

    let frame = window.requestAnimationFrame(() => {
      frame = window.requestAnimationFrame(() => {
        const startedAt = performance.now();
        run.startedAt = startedAt;
        timerHandleRef.current = window.setInterval(() => {
          setElapsedMs(Math.floor(performance.now() - startedAt));
        }, 250);
      });
    });

    return () => {
      window.cancelAnimationFrame(frame);

      if (timerHandleRef.current !== null) {
        window.clearInterval(timerHandleRef.current);
        timerHandleRef.current = null;
      }
    };
  }, [boardReady]);

  function stopTimerAt(finalElapsedMs: number) {
    if (timerHandleRef.current !== null) {
      window.clearInterval(timerHandleRef.current);
      timerHandleRef.current = null;
    }

    setElapsedMs(finalElapsedMs);
  }

  function startBoardAnimation(nextAnimation: BoardAnimation) {
    const totalDuration = REMOVAL_ANIMATION_MS + MOVEMENT_ANIMATION_MS;

    if (animationFrameRef.current !== null) {
      window.cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }

    animationRef.current = nextAnimation;
    drawBoardRef.current?.();

    const tick = () => {
      const activeAnimation = animationRef.current;

      if (!activeAnimation) {
        animationFrameRef.current = null;
        drawBoardRef.current?.();
        return;
      }

      drawBoardRef.current?.();

      if (performance.now() - activeAnimation.startedAt >= totalDuration) {
        animationRef.current = null;
        animationFrameRef.current = null;
        drawBoardRef.current?.();
        setStatus(activeAnimation.nextStatus);
        return;
      }

      animationFrameRef.current = window.requestAnimationFrame(tick);
    };

    animationFrameRef.current = window.requestAnimationFrame(tick);
  }

  function handleApplyDifficulty() {
    if (selectedDifficulty === difficulty) {
      return;
    }

    setDifficulty(selectedDifficulty);
  }

  function handleNewBoard() {
    setBoardSeed((current) => current + 1);
  }

  function handleBoardPointerDown(event: PointerEvent<HTMLCanvasElement>) {
    if (!event.isPrimary || event.button !== 0) {
      return;
    }

    // A mouse press plays at once. A touch may turn into a scroll, so it waits for
    // the click that confirms a tap but still counts from when it was pressed.
    const press = {
      clientX: event.clientX,
      clientY: event.clientY,
      time: getEventTime(event),
      handled: event.pointerType === "mouse",
    };
    pressRef.current = press;

    if (press.handled) {
      playAt(event.currentTarget, press.clientX, press.clientY, press.time);
    }
  }

  function handleBoardClick(event: MouseEvent<HTMLCanvasElement>) {
    const press = pressRef.current;
    pressRef.current = null;

    if (press?.handled) {
      return;
    }

    const { clientX, clientY, time } = press ?? {
      clientX: event.clientX,
      clientY: event.clientY,
      time: getEventTime(event),
    };
    playAt(event.currentTarget, clientX, clientY, time);
  }

  function playAt(canvas: HTMLCanvasElement, clientX: number, clientY: number, pressedAt: number) {
    const run = runRef.current;

    if (!run || run.startedAt === null || run.isOver) {
      return;
    }

    const time = Math.floor(pressedAt - run.startedAt);
    const previousMove = run.moves.at(-1);

    if (time < 0 || (previousMove && time - previousMove.time < MOVE_LOCK_MS)) {
      return;
    }

    const rect = canvas.getBoundingClientRect();

    if (rect.width === 0 || rect.height === 0) {
      return;
    }

    const relativeX = (clientX - rect.left) / rect.width;
    const relativeY = (clientY - rect.top) / rect.height;

    if (relativeX < 0 || relativeX > 1 || relativeY < 0 || relativeY > 1) {
      return;
    }

    const col = Math.floor(relativeX * activePreset.size.columns);
    const row = Math.floor(relativeY * activePreset.size.rows);

    if (
      col < 0 ||
      col >= activePreset.size.columns ||
      row < 0 ||
      row >= activePreset.size.rows
    ) {
      return;
    }

    const move = playGroup(run.board, row, col);

    if (!move) {
      return;
    }

    const nextStatus = getStatus(move.metrics).status;

    const previousBoard = run.board;
    run.board = move.board;
    run.moves.push({ row, col, time });
    setBoard(move.board);
    setClickCount((current) => current + 1);

    if (nextStatus !== "playing") {
      run.isOver = true;
      stopTimerAt(time);

      if (nextStatus === "board-cleared" && run.id !== null) {
        run.verification = finishRun(run.id, run.moves);
        void showPersonalBest(run, run.verification, {
          clickCount: run.moves.length,
          completionTimeMs: time,
        });
      }

      setSubmitError(null);
      setSubmitSuccess(null);
    }

    startBoardAnimation({
      baseBoard: previousBoard,
      nextBoard: move.board,
      removed: move.transition.removed,
      moved: move.transition.moved,
      startedAt: performance.now(),
      nextStatus,
    });
  }

  async function showPersonalBest(
    run: ActiveRun,
    verification: Promise<FinishedRun>,
    result: RunResult,
  ) {
    const { best } = await verification;

    if (!best) {
      return;
    }

    const previousBest = best.isGuest
      ? updateGuestBest(difficulty, run.dailyDate, result)
      : best.previousBest;

    // The player may already have started another game.
    if (runRef.current === run) {
      setBestNote(describePersonalBest(result, previousBest));
    }
  }

  async function handleSubmitWin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const run = runRef.current;

    if (status !== "board-cleared" || !run?.verification || submitPending || hasSubmittedWin) {
      return;
    }

    const sanitizedName = player?.name ?? sanitizePlayerNameInput(playerName);

    if (!sanitizedName) {
      setSubmitError("Enter a name up to 10 characters long.");
      return;
    }

    setSubmitPending(true);
    setSubmitError(null);
    setSubmitSuccess(null);

    try {
      const { error: verificationError } = await run.verification;

      if (verificationError) {
        throw new Error(verificationError);
      }

      const response = await fetch("/api/leaderboard", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          runId: run.id,
          playerName: sanitizedName,
        }),
      });
      const payload = (await response.json().catch(() => null)) as unknown;

      if (!response.ok) {
        throw new Error(getApiError(payload, "Could not save your win."));
      }

      setPlayerName(sanitizedName);
      setHasSubmittedWin(true);
      const underReview =
        typeof payload === "object" &&
        payload !== null &&
        "underReview" in payload &&
        payload.underReview === true;
      setSubmitSuccess(
        underReview
          ? "Saved. This run was unusually fast or even, so it will be reviewed before it is listed."
          : `Saved ${sanitizedName} to the ${boardLabel} leaderboard.`,
      );
      setLeaderboardReloadToken((current) => current + 1);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Could not save your win.");
    } finally {
      setSubmitPending(false);
    }
  }

  function handlePlayerNameChange(event: ChangeEvent<HTMLInputElement>) {
    setPlayerName(sanitizePlayerNameInput(event.target.value));
  }

  function handleDifficultyValueChange(value: string) {
    if (!isDifficultyId(value)) {
      return;
    }

    setSelectedDifficulty(value);
  }

  function getStatusLabel(nextStatus: GameStatus): string {
    if (!boardReady) {
      return "Loading";
    }

    switch (nextStatus) {
      case "board-cleared":
        return "Cleared";
      case "stuck":
        return "Stuck";
      default:
        return "In Play";
    }
  }

  const visibleLeaderboardRecords = leaderboardRecords.slice(
    leaderboardPage * LEADERBOARD_PAGE_SIZE,
    (leaderboardPage + 1) * LEADERBOARD_PAGE_SIZE,
  );
  const hasLeaderboardSecondPage = leaderboardRecords.length > LEADERBOARD_PAGE_SIZE;
  const leaderboardStartRank = leaderboardPage * LEADERBOARD_PAGE_SIZE;

  const boardLabel = `${isDaily ? "Daily " : ""}${getDifficultyLabel(difficulty)}`;

  return (
    <div ref={shellRef} className="page-stack">
      <section className="panel hero-panel">
        <div className="hero-copy">
          <p className="eyebrow">Puzzle Game</p>
          <h2>Collapse Game</h2>
          <p className="intro">
            Clear the board in as few clicks as you can. Plan ahead: time only breaks ties.
          </p>
        </div>
        <AccountPanel player={player} onPlayerChange={setPlayer} />
      </section>

      <div className="game-layout">
        <section className="panel board-panel">
          <div className="section-top">
            <div className="section-top-copy">
              <p className="eyebrow">Board</p>
              <h2>
                {boardLabel} | {activePreset.size.columns} x{" "}
                {activePreset.size.rows} | {activePreset.colorCount} colors
              </h2>
            </div>
            <div className="status-cluster">
              <button className="button button-primary" type="button" onClick={handleNewBoard}>
                New Game
              </button>
              <div className="status-chip" data-status={status}>
                {getStatusLabel(status)}
              </div>
              <div className="board-stat">{formatClickCount(clickCount)}</div>
              <div className="board-timer">{formatDuration(elapsedMs)}</div>
            </div>
          </div>

          {boardReady && !isRanked ? (
            <p className="note-text unranked-note">
              Could not reach the server. You can play this random board, but the win cannot be saved.
            </p>
          ) : null}

          <div className="board-stage">
            <div ref={boardScrollRef} className="board-scroll">
              <div className="board-scroll-inner">
                <canvas
                  ref={canvasRef}
                  className="board-canvas"
                  aria-label="Puzzle board"
                  onPointerDown={handleBoardPointerDown}
                  onClick={handleBoardClick}
                />
              </div>
            </div>

            {status !== "playing" ? (
              <div className="board-overlay">
                <div className="board-overlay-card">
                  {status === "board-cleared" ? (
                    <>
                      <p className="overlay-kicker">Board Complete</p>
                      <h3 className="overlay-title">You Win</h3>
                      <p className="overlay-text">
                        Difficulty: {getDifficultyLabel(difficulty)}. Final score:{" "}
                        {formatClickCount(clickCount)} in {formatPreciseDuration(elapsedMs)}.
                      </p>
                      {bestNote ? (
                        <p className="best-note" role="status">
                          {bestNote}
                        </p>
                      ) : null}

                      {isRanked ? (
                        <form className="winner-form" onSubmit={handleSubmitWin}>
                          <label className="field-label" htmlFor={nameInputId}>
                            Submit your win
                          </label>
                          <div className="winner-row">
                            <input
                              id={nameInputId}
                              className="winner-input"
                              type="text"
                              maxLength={MAX_PLAYER_NAME_LENGTH}
                              placeholder="Your name"
                              value={player?.name ?? playerName}
                            readOnly={player !== null}
                              onChange={handlePlayerNameChange}
                              disabled={submitPending || hasSubmittedWin}
                            />
                            <button
                              className="button button-primary winner-submit"
                              type="submit"
                              disabled={submitPending || hasSubmittedWin}
                            >
                              {submitPending ? "Saving..." : "Save Win"}
                            </button>
                          </div>
                          <p className="winner-note">{player
                              ? "You are signed in, so this win is saved to your name."
                              : "Names are limited to 10 characters. Sign in to claim yours."}</p>
                          {submitError ? <p className="form-error">{submitError}</p> : null}
                          {submitSuccess ? <p className="form-success">{submitSuccess}</p> : null}
                        </form>
                      ) : null}
                    </>
                  ) : (
                    <>
                      <p className="overlay-kicker">No Moves Left</p>
                      <h3 className="overlay-title">Game Over</h3>
                      <p className="overlay-text">
                        Difficulty: {getDifficultyLabel(difficulty)}. Final time:{" "}
                        {formatDuration(elapsedMs)}. No connected group of 2 or more remains.
                      </p>
                    </>
                  )}

                  <div className="overlay-actions">
                    <button
                      className="button button-primary"
                      type="button"
                      onClick={handleNewBoard}
                    >
                      New Game
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </section>

        <aside className="sidebar">
          <section className="panel setup-panel">
            <p className="eyebrow">Setup</p>
            <h2>Choose your board</h2>
            <div className="board-modes" role="group" aria-label="Board type">
              <button
                className="button leaderboard-tab"
                type="button"
                aria-pressed={!isDaily}
                onClick={() => setIsDaily(false)}
              >
                Random
              </button>
              <button
                className="button leaderboard-tab"
                type="button"
                aria-pressed={isDaily}
                onClick={() => setIsDaily(true)}
              >
                Daily
              </button>
            </div>
            <p className="note-text">
              {isDaily
                ? "Everyone plays the same board, and it can always be cleared. A new one starts at midnight UTC."
                : "Every game is a new board."}
            </p>

            <DifficultySelect
              label="Difficulty"
              value={selectedDifficulty}
              summary={getDifficultyDescription(selectedDifficulty)}
              options={DIFFICULTY_ORDER.map((nextDifficulty) => ({
                value: nextDifficulty,
                label: getDifficultyLabel(nextDifficulty),
              }))}
              onValueChange={handleDifficultyValueChange}
              onApply={handleApplyDifficulty}
              applyDisabled={selectedDifficulty === difficulty}
            />
          </section>

          <section className="panel leaderboard-panel">
            <p className="eyebrow">Leaderboard | {isDaily ? "Today" : `Season ${CURRENT_SEASON}`}</p>
            <h2>{boardLabel} wins</h2>
            <p className="note-text">Fewer clicks rank higher. Faster time breaks ties.</p>

            <div className="leaderboard-body">
              {leaderboardLoading ? <p className="leaderboard-empty">Loading leaderboard...</p> : null}
              {!leaderboardLoading && leaderboardError ? (
                <p className="leaderboard-empty">{leaderboardError}</p>
              ) : null}
              {!leaderboardLoading && !leaderboardError && leaderboardRecords.length === 0 ? (
                <p className="leaderboard-empty">{isDaily
                    ? "No one has cleared today's board yet."
                    : "No wins saved for this difficulty yet."}</p>
              ) : null}

              {!leaderboardLoading && !leaderboardError && leaderboardRecords.length > 0 ? (
                <>
                  <div className="leaderboard-list">
                    {visibleLeaderboardRecords.map((entry, index) => (
                      <article className="leaderboard-item" key={entry.id}>
                        <div className="leaderboard-copy">
                          <p className="leaderboard-rank">
                            #{leaderboardStartRank + index + 1} {entry.playerName}
                          </p>
                          <p className="leaderboard-meta">
                            {formatPreciseDuration(entry.completionTimeMs)} |{" "}
                            {new Date(entry.createdAt).toLocaleDateString()}
                          </p>
                        </div>
                        <p className="leaderboard-score">{formatClickCount(entry.clickCount)}</p>
                      </article>
                    ))}
                  </div>

                  {hasLeaderboardSecondPage ? (
                    <button
                      className="button leaderboard-page-button"
                      type="button"
                      onClick={() => setLeaderboardPage((current) => (current === 0 ? 1 : 0))}
                    >
                      {leaderboardPage === 0 ? "Show next 5" : "Show first 5"}
                    </button>
                  ) : null}
                </>
              ) : null}
            </div>

            <Link
              className="button leaderboard-link leaderboard-page-button"
              href={`/leaderboard?view=${isDaily ? "daily" : "season"}&difficulty=${difficulty}`}
            >
              View full leaderboard
            </Link>
          </section>
        </aside>
      </div>
    </div>
  );
}
