"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { COLS, ROWS, createGameState, drawGame, resetGameState, updateGame } from "./engine";
import type { Direction, SessionState, SnakeState } from "./types";
import { arcadeAudio, drainSoundEvents, processSoundEvents } from "@/lib/arcade-audio";
import { ArcadeAudioPanel } from "@/components/ArcadeAudioPanel";
import { gameApiBase } from "@/lib/api-config";

const API_BASE = gameApiBase("/api/snake/v1");
const USER_ID = 2;
const HIGH_SCORE_KEY = "snakeHighScore";

const KEY_TO_DIR: Record<string, Direction> = {
    ArrowUp: "up",
    ArrowDown: "down",
    ArrowLeft: "left",
    ArrowRight: "right",
    KeyW: "up",
    KeyS: "down",
    KeyA: "left",
    KeyD: "right",
};

type ApiResponse<T> = {
    success: boolean;
    message?: string;
    data?: T;
};

function readLocalHighScore() {
    try {
        const v = localStorage.getItem(HIGH_SCORE_KEY);
        return v ? parseInt(v, 10) : 0;
    } catch {
        return 0;
    }
}

function saveLocalHighScore(score: number) {
    try {
        localStorage.setItem(HIGH_SCORE_KEY, String(score));
    } catch {
        /* ignore */
    }
}

export default function SnakePage() {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const gameRef = useRef<SnakeState | null>(null);
    const inputDirRef = useRef<Direction | null>(null);
    const rafRef = useRef<number>(0);
    const lastTimeRef = useRef<number>(0);
    const lastHudUpdateRef = useRef<number>(0);
    const tileSizeRef = useRef(24);
    const finishingRef = useRef(false);
    const loopRunningRef = useRef(false);
    const pausedRef = useRef(false);

    const [session, setSession] = useState<SessionState>({
        sessionId: null,
        highScore: 0,
        score: 0,
        length: 3,
        finished: false,
    });
    const [gameStarted, setGameStarted] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [toast, setToast] = useState<string | null>(null);
    const [hud, setHud] = useState({ score: 0, length: 3, food: 0, phase: "ready" as string });
    const [showGameOver, setShowGameOver] = useState(false);
    const [isPaused, setIsPaused] = useState(false);
    const [finalStats, setFinalStats] = useState({ score: 0, length: 3, food: 0 });

    const resizeCanvas = useCallback(() => {
        const canvas = canvasRef.current;
        const container = containerRef.current;
        if (!canvas || !container) return tileSizeRef.current;

        const rect = container.getBoundingClientRect();
        const tileW = Math.floor(rect.width / COLS);
        const tileH = Math.floor(rect.height / ROWS);
        const tileSize = Math.max(14, Math.min(tileW, tileH, 32));
        tileSizeRef.current = tileSize;
        canvas.width = COLS * tileSize;
        canvas.height = ROWS * tileSize;
        return tileSize;
    }, []);

    const syncLayout = useCallback(() => {
        resizeCanvas();
    }, [resizeCanvas]);

    const finishGame = useCallback(
        async (state: SnakeState) => {
            if (finishingRef.current) return;
            finishingRef.current = true;
            loopRunningRef.current = false;

            const score = state.score;
            const length = state.snake.length;
            const food = state.foodEaten;
            const high = Math.max(session.highScore, readLocalHighScore(), score);
            saveLocalHighScore(high);

            setFinalStats({ score, length, food });
            setShowGameOver(true);
            setSession((s) => ({ ...s, finished: true, highScore: high, score, length }));

            if (!session.sessionId) return;

            try {
                await fetch(`${API_BASE}/finish`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        sessionId: session.sessionId,
                        score,
                        length,
                        foodEaten: food,
                        reason: "GAME_OVER",
                    }),
                });
            } catch {
                setToast("No se pudo guardar la puntuación en el servidor");
            }
        },
        [session.sessionId, session.highScore]
    );

    const gameLoop = useCallback(
        (time: number) => {
            if (!loopRunningRef.current) return;

            const canvas = canvasRef.current;
            const ctx = canvas?.getContext("2d");
            const state = gameRef.current;

            if (!canvas || !ctx || !state) {
                rafRef.current = requestAnimationFrame(gameLoop);
                return;
            }

            if (lastTimeRef.current === 0) lastTimeRef.current = time;

            const elapsed = time - lastTimeRef.current;
            if (elapsed < 8) {
                rafRef.current = requestAnimationFrame(gameLoop);
                return;
            }

            const dt = Math.min(33, elapsed);
            lastTimeRef.current = time;

            if (!pausedRef.current) {
                gameRef.current = updateGame(state, dt, inputDirRef.current);
                inputDirRef.current = null;
                processSoundEvents(drainSoundEvents(gameRef.current));
            } else {
                inputDirRef.current = null;
            }

            const current = gameRef.current ?? state;
            drawGame(ctx, current, tileSizeRef.current, canvas.width, canvas.height);

            if (time - lastHudUpdateRef.current > 120) {
                lastHudUpdateRef.current = time;
                setHud({
                    score: current.score,
                    length: current.snake.length,
                    food: current.foodEaten,
                    phase: current.phase,
                });
            }

            if (current.phase === "gameover") {
                loopRunningRef.current = false;
                finishGame(current);
                return;
            }

            rafRef.current = requestAnimationFrame(gameLoop);
        },
        [finishGame]
    );

    const startLoop = useCallback(() => {
        loopRunningRef.current = true;
        lastTimeRef.current = 0;
        lastHudUpdateRef.current = 0;
        cancelAnimationFrame(rafRef.current);
        rafRef.current = requestAnimationFrame(gameLoop);
    }, [gameLoop]);

    const bootGame = useCallback(() => {
        syncLayout();
        gameRef.current = createGameState();
        inputDirRef.current = null;
        pausedRef.current = false;
        setIsPaused(false);
        setGameStarted(true);
        requestAnimationFrame(() => {
            syncLayout();
            canvasRef.current?.focus();
            startLoop();
        });
    }, [syncLayout, startLoop]);

    const startGameApi = async () => {
        setIsLoading(true);
        setToast(null);
        finishingRef.current = false;
        setShowGameOver(false);
        loopRunningRef.current = false;
        cancelAnimationFrame(rafRef.current);

        try {
            const res = await fetch(`${API_BASE}/start?userId=${USER_ID}`, { method: "POST" });
            const data: ApiResponse<SessionState & { sessionId: number }> = await res.json();

            if (!data.success || !data.data) {
                setToast(data.message ?? "No se pudo iniciar la partida");
                return;
            }

            const localHigh = readLocalHighScore();
            const highScore = Math.max(data.data.highScore ?? 0, localHigh);

            setSession({
                sessionId: data.data.sessionId,
                highScore,
                score: 0,
                length: 3,
                finished: false,
            });

            bootGame();
        } catch {
            setToast("Modo local — servidor no disponible");
            setSession({
                sessionId: null,
                highScore: readLocalHighScore(),
                score: 0,
                length: 3,
                finished: false,
            });
            bootGame();
        } finally {
            setIsLoading(false);
        }
    };

    const restartLocal = () => {
        finishingRef.current = false;
        setShowGameOver(false);
        pausedRef.current = false;
        setIsPaused(false);
        loopRunningRef.current = false;
        cancelAnimationFrame(rafRef.current);
        setSession((s) => ({ ...s, finished: false, score: 0, length: 3 }));
        if (gameRef.current) resetGameState(gameRef.current);
        else gameRef.current = createGameState();
        startLoop();
    };

    const togglePause = useCallback(() => {
        if (!gameStarted || showGameOver) return;
        pausedRef.current = !pausedRef.current;
        setIsPaused(pausedRef.current);
        if (!pausedRef.current) {
            lastTimeRef.current = 0;
            canvasRef.current?.focus();
        }
    }, [gameStarted, showGameOver]);

    const resumeGame = () => {
        if (!isPaused) return;
        pausedRef.current = false;
        setIsPaused(false);
        lastTimeRef.current = 0;
        canvasRef.current?.focus();
    };

    const quitToMenu = () => {
        pausedRef.current = false;
        setIsPaused(false);
        loopRunningRef.current = false;
        cancelAnimationFrame(rafRef.current);
        arcadeAudio.stopAmbient();
        gameRef.current = null;
        setGameStarted(false);
    };

    useEffect(() => {
        if (!gameStarted) return;
        const onResize = () => syncLayout();
        window.addEventListener("resize", onResize);
        return () => window.removeEventListener("resize", onResize);
    }, [gameStarted, syncLayout]);

    useEffect(() => {
        document.documentElement.style.overflow = "hidden";
        document.body.style.overflow = "hidden";
        return () => {
            document.documentElement.style.overflow = "";
            document.body.style.overflow = "";
            loopRunningRef.current = false;
            cancelAnimationFrame(rafRef.current);
            arcadeAudio.stopAmbient();
        };
    }, []);

    useEffect(() => {
        if (gameStarted && !showGameOver) {
            arcadeAudio.startAmbient("void");
        }
    }, [gameStarted, showGameOver]);

    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.code === "Escape" || e.code === "KeyQ") {
                if (gameStarted && !showGameOver) {
                    e.preventDefault();
                    togglePause();
                }
                return;
            }
            if (pausedRef.current) return;
            const dir = KEY_TO_DIR[e.code];
            if (!dir) return;
            e.preventDefault();
            inputDirRef.current = dir;
        };
        window.addEventListener("keydown", onKeyDown, { capture: true });
        return () => window.removeEventListener("keydown", onKeyDown, { capture: true });
    }, [gameStarted, showGameOver, togglePause]);

    const setDirection = (dir: Direction) => {
        if (pausedRef.current) return;
        inputDirRef.current = dir;
        canvasRef.current?.focus();
    };

    return (
        <div className="h-dvh w-full flex flex-col bg-[#050a04] text-white relative overflow-hidden">
            <div className="absolute inset-0 opacity-20 pointer-events-none arcade-stars" />
            <div className="absolute inset-0 opacity-15 pointer-events-none arcade-scanlines" />

            <header className="shrink-0 z-40 flex items-center justify-between gap-3 px-4 py-3 border-b border-lime-500/20 bg-black/40 backdrop-blur-md">
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                    <Link
                        href="/"
                        className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-xl border border-lime-500/35 text-lime-300 hover:bg-black/50 transition"
                    >
                        <span aria-hidden>←</span>
                        <span className="text-[10px] sm:text-xs font-bold uppercase tracking-widest hidden sm:inline">Menú</span>
                    </Link>
                    <div className="hidden md:block">
                        <p className="arcade-title text-[0.55rem] text-lime-300">SNAKE</p>
                    </div>
                </div>

                <div className="flex items-center gap-2 sm:gap-4 text-xs sm:text-sm tabular-nums">
                    <div className="text-center px-2">
                        <p className="text-[9px] text-white/40 uppercase tracking-widest">Score</p>
                        <p className="text-lime-300 font-bold">{hud.score.toLocaleString()}</p>
                    </div>
                    <div className="text-center px-2">
                        <p className="text-[9px] text-white/40 uppercase tracking-widest">High</p>
                        <p className="text-yellow-300 font-bold">{Math.max(session.highScore, hud.score).toLocaleString()}</p>
                    </div>
                    <div className="text-center px-2">
                        <p className="text-[9px] text-white/40 uppercase tracking-widest">Long</p>
                        <p className="text-emerald-300 font-bold">{hud.length}</p>
                    </div>
                    <div className="text-center px-2 hidden sm:block">
                        <p className="text-[9px] text-white/40 uppercase tracking-widest">Comida</p>
                        <p className="text-red-300 font-bold">{hud.food}</p>
                    </div>
                </div>
            </header>

            <main className="flex-1 min-h-0 flex flex-col items-center justify-center p-2 gap-1">
                <div ref={containerRef} className="flex-1 w-full max-w-3xl flex items-center justify-center min-h-[200px]">
                    <canvas
                        ref={canvasRef}
                        tabIndex={0}
                        aria-label="Snake"
                        onPointerDown={() => canvasRef.current?.focus()}
                        className="rounded-lg border-2 border-lime-600/50 shadow-[0_0_24px_rgba(132,204,22,0.25)] max-h-full max-w-full outline-none focus:ring-2 focus:ring-lime-400/50"
                        style={{ imageRendering: "pixelated" }}
                    />
                </div>

                {gameStarted && (
                    <p className="shrink-0 text-[10px] sm:text-xs text-white/50 text-center pb-1">
                        {isPaused ? "PAUSA · " : hud.phase === "ready" ? "READY… " : ""}
                        Mover: <span className="text-lime-300">↑↓←→</span> / <span className="text-lime-300">WASD</span>
                        {" · "}
                        Pausa: <span className="text-lime-300">Esc</span> / <span className="text-lime-300">Q</span>
                    </p>
                )}

                {gameStarted && (
                    <div className="shrink-0 grid grid-cols-3 gap-1 max-w-[180px] sm:hidden pb-2">
                        <div />
                        <DirButton dir="up" onPress={setDirection} label="▲" />
                        <div />
                        <DirButton dir="left" onPress={setDirection} label="◀" />
                        <DirButton dir="down" onPress={setDirection} label="▼" />
                        <DirButton dir="right" onPress={setDirection} label="▶" />
                    </div>
                )}
            </main>

            <AnimatePresence>
                {!gameStarted && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
                    >
                        <motion.div
                            initial={{ scale: 0.9, y: 20 }}
                            animate={{ scale: 1, y: 0 }}
                            className="max-w-md w-full rounded-2xl border-2 border-lime-400/40 bg-gradient-to-b from-[#0a1a08] to-black p-8 text-center shadow-[0_0_40px_rgba(132,204,22,0.15)]"
                        >
                            <p className="arcade-title text-lime-300 text-sm sm:text-base mb-2">SNAKE</p>
                            <h1 className="text-2xl font-bold text-white mb-2">¿Listo para crecer?</h1>
                            <p className="text-sm text-white/55 mb-4 leading-relaxed">
                                Come la comida roja, alarga la serpiente y evita chocar con los muros o contigo mismo.
                            </p>
                            <p className="text-xs text-lime-300/70 mb-6">
                                Teclado: flechas o W · A · S · D
                            </p>
                            {toast && <p className="text-amber-300 text-sm mb-4">{toast}</p>}
                            <button
                                type="button"
                                onClick={startGameApi}
                                disabled={isLoading}
                                className="w-full py-4 rounded-xl bg-lime-400 text-black font-bold text-lg hover:bg-lime-300 transition disabled:opacity-50 shadow-[0_4px_0_#3f6212]"
                            >
                                {isLoading ? "Cargando..." : "INSERT COIN / JUGAR"}
                            </button>
                            <p className="mt-4 text-[10px] text-white/30 uppercase tracking-widest">
                                Record local: {readLocalHighScore().toLocaleString()}
                            </p>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            <AnimatePresence>
                {isPaused && gameStarted && !showGameOver && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
                    >
                        <motion.div
                            initial={{ scale: 0.92, y: 12 }}
                            animate={{ scale: 1, y: 0 }}
                            className="max-w-sm w-full rounded-2xl border-2 border-lime-400/35 bg-gradient-to-b from-[#0a1808] to-black p-8 text-center shadow-[0_0_32px_rgba(132,204,22,0.12)]"
                        >
                            <p className="arcade-title text-lime-300 text-xs mb-1">PAUSA</p>
                            <p className="text-white/50 text-sm mb-4">Esc o Q para reanudar</p>
                            <ArcadeAudioPanel className="mb-6" />
                            <div className="flex flex-col gap-3">
                                <button
                                    type="button"
                                    onClick={resumeGame}
                                    className="py-3 rounded-xl bg-lime-400 text-black font-bold hover:bg-lime-300 transition"
                                >
                                    Reanudar
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        resumeGame();
                                        restartLocal();
                                    }}
                                    className="py-3 rounded-xl border border-white/25 text-white font-bold hover:bg-white/5 transition"
                                >
                                    Reiniciar partida
                                </button>
                                <Link
                                    href="/"
                                    onClick={quitToMenu}
                                    className="py-3 rounded-xl border border-lime-500/35 text-lime-300 font-bold hover:bg-lime-500/10 transition"
                                >
                                    Volver al menú
                                </Link>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            <AnimatePresence>
                {showGameOver && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
                    >
                        <motion.div
                            initial={{ scale: 0.85 }}
                            animate={{ scale: 1 }}
                            className="max-w-md w-full rounded-2xl border border-red-500/40 bg-gradient-to-b from-[#1a0a08] to-black p-8 text-center"
                        >
                            <p className="arcade-title text-red-400 text-xs mb-2">GAME OVER</p>
                            <p className="text-4xl font-bold text-lime-300 tabular-nums mb-1">{finalStats.score.toLocaleString()}</p>
                            <p className="text-sm text-white/50 mb-6">
                                Longitud {finalStats.length} · {finalStats.food} comidas
                            </p>
                            <div className="flex flex-col gap-3">
                                <button
                                    type="button"
                                    onClick={startGameApi}
                                    className="py-3 rounded-xl bg-lime-400 text-black font-bold hover:bg-lime-300 transition"
                                >
                                    Jugar de nuevo
                                </button>
                                <button
                                    type="button"
                                    onClick={restartLocal}
                                    className="py-3 rounded-xl border border-white/20 text-white/80 font-bold hover:bg-white/5 transition"
                                >
                                    Reintentar local
                                </button>
                                <Link href="/" className="py-3 rounded-xl border border-lime-500/30 text-lime-300 font-bold hover:bg-lime-500/10 transition">
                                    Volver al salón
                                </Link>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}

function DirButton({ dir, label, onPress }: { dir: Direction; label: string; onPress: (d: Direction) => void }) {
    return (
        <button
            type="button"
            onPointerDown={(e) => {
                e.preventDefault();
                onPress(dir);
            }}
            className="h-12 rounded-xl bg-lime-600/30 border border-lime-500/50 text-white font-bold active:bg-lime-600/60"
        >
            {label}
        </button>
    );
}
