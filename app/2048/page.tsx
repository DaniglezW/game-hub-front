"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { createGameState, drawGame, moveGame, resetGameState } from "./engine";
import type { Direction, Game2048State, SessionState } from "./types";
import { arcadeAudio, drainSoundEvents, processSoundEvents } from "@/lib/arcade-audio";
import { ArcadeAudioPanel } from "@/components/ArcadeAudioPanel";
import { gameApiBase } from "@/lib/api-config";
import { ColdStartHint } from "@/components/ColdStartHint";
import { useGameSwipe } from "@/hooks/useGameSwipe";

const API_BASE = gameApiBase("/api/game2048/v1");
const USER_ID = 2;
const HIGH_SCORE_KEY = "game2048HighScore";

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

function directionFromKey(code: string): Direction | null {
    if (code === "ArrowLeft" || code === "KeyA") return "left";
    if (code === "ArrowRight" || code === "KeyD") return "right";
    if (code === "ArrowUp" || code === "KeyW") return "up";
    if (code === "ArrowDown" || code === "KeyS") return "down";
    return null;
}

export default function Game2048Page() {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const gameRef = useRef<Game2048State | null>(null);
    const finishingRef = useRef(false);
    const pausedRef = useRef(false);

    const [session, setSession] = useState<SessionState>({
        sessionId: null,
        highScore: 0,
        score: 0,
        bestTile: 0,
        finished: false,
    });
    const [gameStarted, setGameStarted] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [toast, setToast] = useState<string | null>(null);
    const [hud, setHud] = useState({ score: 0, bestTile: 0, moves: 0, phase: "ready" as string });
    const [showStartOverlay, setShowStartOverlay] = useState(true);
    const [showGameOver, setShowGameOver] = useState(false);
    const [showWinOverlay, setShowWinOverlay] = useState(false);
    const [isPaused, setIsPaused] = useState(false);
    const [finalStats, setFinalStats] = useState({ score: 0, bestTile: 0, moves: 0 });
    const [, forceRender] = useState(0);

    const resizeCanvas = useCallback(() => {
        const canvas = canvasRef.current;
        const container = containerRef.current;
        if (!canvas || !container) return { w: 480, h: 560 };

        const rect = container.getBoundingClientRect();
        const w = Math.max(320, Math.floor(rect.width));
        const h = Math.max(400, Math.floor(rect.height));
        canvas.width = w;
        canvas.height = h;
        return { w, h };
    }, []);

    const redraw = useCallback(() => {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext("2d");
        const state = gameRef.current;
        if (!canvas || !ctx || !state) return;
        drawGame(ctx, state);
    }, []);

    const syncHud = useCallback((state: Game2048State) => {
        setHud({ score: state.score, bestTile: state.bestTile, moves: state.moves, phase: state.phase });
    }, []);

    const finishGame = useCallback(
        async (state: Game2048State) => {
            if (finishingRef.current) return;
            finishingRef.current = true;

            const score = state.score;
            const bestTile = state.bestTile;
            const moves = state.moves;
            const high = Math.max(session.highScore, readLocalHighScore(), score);
            saveLocalHighScore(high);

            setFinalStats({ score, bestTile, moves });
            setShowGameOver(true);
            setSession((s) => ({ ...s, finished: true, highScore: high, score, bestTile }));

            if (!session.sessionId) return;

            try {
                await fetch(`${API_BASE}/finish`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        sessionId: session.sessionId,
                        score,
                        bestTile,
                        moves,
                        reason: bestTile >= 2048 ? "WIN" : "GAME_OVER",
                    }),
                });
            } catch {
                setToast("No se pudo guardar la puntuacion en el servidor");
            }
        },
        [session.sessionId, session.highScore]
    );

    const handleMove = useCallback(
        (dir: Direction) => {
            const state = gameRef.current;
            if (!state || pausedRef.current) return;

            const before = state.phase;
            moveGame(state, dir);
            processSoundEvents(drainSoundEvents(state));
            syncHud(state);
            redraw();
            forceRender((n) => n + 1);

            if (state.phase === "won" && before !== "won" && !state.keepPlaying) {
                setShowWinOverlay(true);
            }
            if (state.phase === "gameover" && before !== "gameover") {
                finishGame(state);
            }
        },
        [finishGame, redraw, syncHud]
    );

    const bootGame = useCallback(() => {
        const { w, h } = resizeCanvas();
        gameRef.current = createGameState(w, h);
        gameRef.current.phase = "playing";
        pausedRef.current = false;
        setIsPaused(false);
        setShowStartOverlay(false);
        setShowGameOver(false);
        setShowWinOverlay(false);
        finishingRef.current = false;
        setGameStarted(true);
        syncHud(gameRef.current);
        requestAnimationFrame(() => {
            canvasRef.current?.focus();
            redraw();
        });
    }, [redraw, resizeCanvas, syncHud]);

    const startGameApi = async () => {
        arcadeAudio.unlock();
        setIsLoading(true);
        setToast(null);
        finishingRef.current = false;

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
                bestTile: 0,
                finished: false,
            });

            bootGame();
        } catch {
            setToast("Modo local — servidor no disponible");
            setSession({
                sessionId: null,
                highScore: readLocalHighScore(),
                score: 0,
                bestTile: 0,
                finished: false,
            });
            bootGame();
        } finally {
            setIsLoading(false);
        }
    };

    const restartLocal = () => {
        if (!gameRef.current) return;
        finishingRef.current = false;
        setShowGameOver(false);
        setShowWinOverlay(false);
        resetGameState(gameRef.current);
        syncHud(gameRef.current);
        redraw();
    };

    const continueAfterWin = () => {
        if (!gameRef.current) return;
        gameRef.current.keepPlaying = true;
        gameRef.current.phase = "playing";
        setShowWinOverlay(false);
        syncHud(gameRef.current);
        redraw();
        canvasRef.current?.focus();
    };

    const togglePause = useCallback(() => {
        if (!gameStarted || showGameOver) return;
        pausedRef.current = !pausedRef.current;
        setIsPaused(pausedRef.current);
        if (!pausedRef.current) canvasRef.current?.focus();
    }, [gameStarted, showGameOver]);

    const quitToMenu = () => {
        gameRef.current = null;
        setGameStarted(false);
        setShowStartOverlay(true);
        pausedRef.current = false;
        setIsPaused(false);
    };

    useEffect(() => {
        if (!gameStarted) {
            arcadeAudio.stopAmbient();
            return;
        }
        arcadeAudio.unlock();
        arcadeAudio.startAmbient("lobby");
        return () => arcadeAudio.stopAmbient();
    }, [gameStarted]);

    useEffect(() => {
        if (!gameStarted) return;
        const onResize = () => {
            const size = resizeCanvas();
            if (gameRef.current) {
                gameRef.current.width = size.w;
                gameRef.current.height = size.h;
                redraw();
            }
        };
        window.addEventListener("resize", onResize);
        return () => window.removeEventListener("resize", onResize);
    }, [gameStarted, redraw, resizeCanvas]);

    useEffect(() => {
        document.documentElement.style.overflow = "hidden";
        document.body.style.overflow = "hidden";
        return () => {
            document.documentElement.style.overflow = "";
            document.body.style.overflow = "";
        };
    }, []);

    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.code === "Escape" || e.code === "KeyQ") {
                if (gameStarted && !showGameOver) {
                    e.preventDefault();
                    togglePause();
                }
                return;
            }
            if (!gameStarted || pausedRef.current || showGameOver) return;

            const dir = directionFromKey(e.code);
            if (dir) {
                e.preventDefault();
                handleMove(dir);
            }
        };
        window.addEventListener("keydown", onKeyDown, { capture: true });
        return () => window.removeEventListener("keydown", onKeyDown, { capture: true });
    }, [gameStarted, handleMove, showGameOver, togglePause]);

    useGameSwipe(containerRef, gameStarted && !showGameOver && !showStartOverlay && !isPaused, {
        onSwipe: (dir) => handleMove(dir),
    });

    return (
        <div className="h-dvh w-full flex flex-col bg-[#1a1025] text-white relative overflow-hidden">
            <div className="absolute inset-0 opacity-20 pointer-events-none arcade-stars" />
            <div className="absolute inset-0 opacity-10 pointer-events-none arcade-scanlines" />

            <header className="shrink-0 z-40 flex items-center justify-between gap-3 px-4 py-3 border-b border-amber-500/20 bg-black/40 backdrop-blur-md">
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                    <Link
                        href="/"
                        className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-500/35 text-amber-300 hover:bg-black/50 transition"
                    >
                        <span aria-hidden>←</span>
                        <span className="text-[10px] sm:text-xs font-bold uppercase tracking-widest hidden sm:inline">Menu</span>
                    </Link>
                    <div className="hidden md:block">
                        <p className="arcade-title text-[0.55rem] text-amber-300">2048</p>
                    </div>
                </div>

                <div className="flex items-center gap-2 sm:gap-4 text-xs sm:text-sm tabular-nums">
                    <div className="text-center px-2">
                        <p className="text-[9px] text-white/40 uppercase tracking-widest">Score</p>
                        <p className="text-amber-300 font-bold">{hud.score.toLocaleString()}</p>
                    </div>
                    <div className="text-center px-2 hidden sm:block">
                        <p className="text-[9px] text-white/40 uppercase tracking-widest">High</p>
                        <p className="text-yellow-300 font-bold">{Math.max(session.highScore, hud.score).toLocaleString()}</p>
                    </div>
                    <div className="text-center px-2">
                        <p className="text-[9px] text-white/40 uppercase tracking-widest">Max</p>
                        <p className="text-fuchsia-300 font-bold">{hud.bestTile || "—"}</p>
                    </div>
                    <div className="text-center px-2 hidden sm:block">
                        <p className="text-[9px] text-white/40 uppercase tracking-widest">Mov.</p>
                        <p className="text-white/80 font-bold">{hud.moves}</p>
                    </div>
                </div>
            </header>

            <main className="flex-1 min-h-0 flex flex-col items-center justify-center p-2 gap-1">
                <div ref={containerRef} className="flex-1 w-full max-w-lg min-h-[320px] touch-none select-none">
                    <canvas
                        ref={canvasRef}
                        tabIndex={0}
                        aria-label="2048"
                        onPointerDown={() => canvasRef.current?.focus()}
                        className="w-full h-full rounded-lg border-2 border-amber-500/35 shadow-[0_0_24px_rgba(251,191,36,0.15)] outline-none focus:ring-2 focus:ring-amber-400/50"
                    />
                </div>

                {gameStarted && (
                    <p className="shrink-0 text-[10px] sm:text-xs text-white/50 text-center pb-1">
                        {isPaused ? "PAUSA · " : ""}
                        <span className="sm:hidden">Desliza para mover casillas</span>
                        <span className="hidden sm:inline">
                            Mover: <span className="text-amber-300">flechas</span> o <span className="text-amber-300">W A S D</span>
                        </span>
                    </p>
                )}
            </main>

            <AnimatePresence>
                {showStartOverlay && !gameStarted && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
                    >
                        <motion.div
                            initial={{ scale: 0.9, y: 20 }}
                            animate={{ scale: 1, y: 0 }}
                            className="max-w-md w-full rounded-2xl border-2 border-amber-400/40 bg-gradient-to-b from-[#2a1838] to-black p-8 text-center shadow-[0_0_40px_rgba(251,191,36,0.15)]"
                        >
                            <p className="arcade-title text-amber-300 text-sm sm:text-base mb-2">2048</p>
                            <h1 className="text-2xl font-bold text-white mb-2">Une las casillas</h1>
                            <p className="text-sm text-white/55 mb-5 leading-relaxed">
                                Combina numeros iguales hasta llegar a 2048. Cada movimiento aparece una nueva casilla.
                            </p>
                            <p className="text-xs text-amber-300/70 mb-6">Flechas o WASD</p>
                            {toast && <p className="text-amber-200 text-sm mb-4">{toast}</p>}
                            <button
                                type="button"
                                onClick={startGameApi}
                                disabled={isLoading}
                                className="w-full py-4 rounded-xl bg-amber-400 text-black font-bold text-lg hover:bg-amber-300 transition disabled:opacity-50 shadow-[0_4px_0_#b45309]"
                            >
                                {isLoading ? "Cargando..." : "INSERT COIN / JUGAR"}
                            </button>
                            <ColdStartHint active={isLoading} />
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
                        <motion.div className="max-w-sm w-full rounded-2xl border-2 border-amber-400/35 bg-gradient-to-b from-[#2a1838] to-black p-8 text-center">
                            <p className="arcade-title text-amber-300 text-xs mb-4">PAUSA</p>
                            <ArcadeAudioPanel compact className="mb-5 text-left" />
                            <div className="flex flex-col gap-3">
                                <button
                                    type="button"
                                    onClick={() => {
                                        pausedRef.current = false;
                                        setIsPaused(false);
                                        canvasRef.current?.focus();
                                    }}
                                    className="py-3 rounded-xl bg-amber-400 text-black font-bold hover:bg-amber-300 transition"
                                >
                                    Reanudar
                                </button>
                                <button type="button" onClick={restartLocal} className="py-3 rounded-xl border border-white/25 text-white font-bold hover:bg-white/5 transition">
                                    Reiniciar partida
                                </button>
                                <Link href="/" onClick={quitToMenu} className="py-3 rounded-xl border border-amber-500/35 text-amber-300 font-bold hover:bg-amber-500/10 transition">
                                    Volver al menu
                                </Link>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            <AnimatePresence>
                {showWinOverlay && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
                    >
                        <motion.div className="max-w-sm w-full rounded-2xl border border-amber-400/50 bg-gradient-to-b from-[#3a2810] to-black p-8 text-center">
                            <p className="arcade-title text-amber-300 text-xs mb-2">¡2048!</p>
                            <p className="text-2xl font-bold text-white mb-6">Has ganado la partida</p>
                            <div className="flex flex-col gap-3">
                                <button type="button" onClick={continueAfterWin} className="py-3 rounded-xl bg-amber-400 text-black font-bold hover:bg-amber-300 transition">
                                    Seguir jugando
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setShowWinOverlay(false);
                                        if (gameRef.current) finishGame(gameRef.current);
                                    }}
                                    className="py-3 rounded-xl border border-white/25 text-white font-bold hover:bg-white/5 transition"
                                >
                                    Terminar y guardar
                                </button>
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
                        <motion.div className="max-w-md w-full rounded-2xl border border-fuchsia-500/40 bg-gradient-to-b from-[#2a0838] to-black p-8 text-center">
                            <p className="arcade-title text-fuchsia-300 text-xs mb-2">GAME OVER</p>
                            <p className="text-4xl font-bold text-amber-300 tabular-nums mb-1">{finalStats.score.toLocaleString()}</p>
                            <p className="text-sm text-white/50 mb-6">
                                Casilla maxima: {finalStats.bestTile} · Movimientos: {finalStats.moves}
                            </p>
                            <div className="flex flex-col gap-3">
                                <button type="button" onClick={startGameApi} className="py-3 rounded-xl bg-amber-400 text-black font-bold hover:bg-amber-300 transition">
                                    Jugar de nuevo
                                </button>
                                <button type="button" onClick={restartLocal} className="py-3 rounded-xl border border-white/20 text-white/80 font-bold hover:bg-white/5 transition">
                                    Reintentar local
                                </button>
                                <Link href="/" className="py-3 rounded-xl border border-amber-500/35 text-amber-300 font-bold hover:bg-amber-500/10 transition">
                                    Volver al salon
                                </Link>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
