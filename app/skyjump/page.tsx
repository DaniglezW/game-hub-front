"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { createGameState, drawGame, resetGameState, updateGame } from "./engine";
import type { SessionState, SkyJumpState } from "./types";
import { arcadeAudio, drainSoundEvents, processSoundEvents } from "@/lib/arcade-audio";
import { ArcadeAudioPanel } from "@/components/ArcadeAudioPanel";
import { gameApiBase } from "@/lib/api-config";

const API_BASE = gameApiBase("/api/skyjump/v1");
const USER_ID = 2;
const HIGH_SCORE_KEY = "skyjumpHighScore";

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

function moveFromKeys(keys: Set<string>) {
    let m = 0;
    if (keys.has("ArrowLeft") || keys.has("KeyA")) m -= 1;
    if (keys.has("ArrowRight") || keys.has("KeyD")) m += 1;
    return m;
}

export default function SkyJumpPage() {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const gameRef = useRef<SkyJumpState | null>(null);
    const keysRef = useRef<Set<string>>(new Set());
    const rafRef = useRef(0);
    const lastTimeRef = useRef(0);
    const lastHudUpdateRef = useRef(0);
    const finishingRef = useRef(false);
    const loopRunningRef = useRef(false);
    const pausedRef = useRef(false);

    const [session, setSession] = useState<SessionState>({
        sessionId: null,
        highScore: 0,
        score: 0,
        maxHeight: 0,
        finished: false,
    });
    const [gameStarted, setGameStarted] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [toast, setToast] = useState<string | null>(null);
    const [hud, setHud] = useState({ score: 0, height: 0, jumps: 0, phase: "ready" as string });
    const [showGameOver, setShowGameOver] = useState(false);
    const [isPaused, setIsPaused] = useState(false);
    const [finalStats, setFinalStats] = useState({ score: 0, height: 0, jumps: 0 });

    const resizeCanvas = useCallback(() => {
        const canvas = canvasRef.current;
        const container = containerRef.current;
        if (!canvas || !container) return { w: 360, h: 640 };

        const rect = container.getBoundingClientRect();
        const w = Math.max(280, Math.floor(rect.width));
        const h = Math.max(400, Math.floor(rect.height));
        canvas.width = w;
        canvas.height = h;
        if (gameRef.current) {
            gameRef.current.width = w;
            gameRef.current.height = h;
        }
        return { w, h };
    }, []);

    const finishGame = useCallback(
        async (state: SkyJumpState) => {
            if (finishingRef.current) return;
            finishingRef.current = true;
            loopRunningRef.current = false;

            const score = state.score;
            const maxHeight = state.maxHeight;
            const jumps = state.platformsJumped;
            const high = Math.max(session.highScore, readLocalHighScore(), score);
            saveLocalHighScore(high);

            setFinalStats({ score, height: maxHeight, jumps });
            setShowGameOver(true);
            setSession((s) => ({ ...s, finished: true, highScore: high, score, maxHeight }));

            if (!session.sessionId) return;

            try {
                await fetch(`${API_BASE}/finish`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        sessionId: session.sessionId,
                        score,
                        maxHeight,
                        platformsJumped: jumps,
                        reason: "GAME_OVER",
                    }),
                });
            } catch {
                setToast("No se pudo guardar la puntuacion en el servidor");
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
                const move = moveFromKeys(keysRef.current);
                gameRef.current = updateGame(state, dt, move);
                processSoundEvents(drainSoundEvents(gameRef.current));
            }

            const current = gameRef.current ?? state;
            drawGame(ctx, current);

            if (time - lastHudUpdateRef.current > 120) {
                lastHudUpdateRef.current = time;
                setHud({
                    score: current.score,
                    height: current.maxHeight,
                    jumps: current.platformsJumped,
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
        const { w, h } = resizeCanvas();
        gameRef.current = createGameState(w, h);
        keysRef.current.clear();
        pausedRef.current = false;
        setIsPaused(false);
        setGameStarted(true);
        requestAnimationFrame(() => {
            canvasRef.current?.focus();
            startLoop();
        });
    }, [resizeCanvas, startLoop]);

    const startGameApi = async () => {
        setIsLoading(true);
        setToast(null);
        finishingRef.current = false;
        setShowGameOver(false);
        loopRunningRef.current = false;
        cancelAnimationFrame(rafRef.current);
        arcadeAudio.unlock();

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
                maxHeight: 0,
                finished: false,
            });

            bootGame();
        } catch {
            setToast("Modo local — servidor no disponible");
            setSession({
                sessionId: null,
                highScore: readLocalHighScore(),
                score: 0,
                maxHeight: 0,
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
        setSession((s) => ({ ...s, finished: false, score: 0, maxHeight: 0 }));
        if (gameRef.current) resetGameState(gameRef.current);
        else {
            const { w, h } = resizeCanvas();
            gameRef.current = createGameState(w, h);
        }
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
        const onResize = () => resizeCanvas();
        window.addEventListener("resize", onResize);
        return () => window.removeEventListener("resize", onResize);
    }, [gameStarted, resizeCanvas]);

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
            if (["ArrowLeft", "ArrowRight", "KeyA", "KeyD"].includes(e.code)) {
                e.preventDefault();
                keysRef.current.add(e.code);
            }
        };
        const onKeyUp = (e: KeyboardEvent) => {
            keysRef.current.delete(e.code);
        };
        window.addEventListener("keydown", onKeyDown, { capture: true });
        window.addEventListener("keyup", onKeyUp, { capture: true });
        return () => {
            window.removeEventListener("keydown", onKeyDown, { capture: true });
            window.removeEventListener("keyup", onKeyUp, { capture: true });
        };
    }, [gameStarted, showGameOver, togglePause]);

    const setMove = (dir: -1 | 0 | 1) => {
        if (pausedRef.current) return;
        keysRef.current.clear();
        if (dir === -1) {
            keysRef.current.add("ArrowLeft");
        } else if (dir === 1) {
            keysRef.current.add("ArrowRight");
        }
        canvasRef.current?.focus();
    };

    const clearMove = () => {
        keysRef.current.delete("ArrowLeft");
        keysRef.current.delete("ArrowRight");
        keysRef.current.delete("KeyA");
        keysRef.current.delete("KeyD");
    };

    return (
        <div className="h-dvh w-full flex flex-col bg-[#0c1929] text-white relative overflow-hidden">
            <div className="absolute inset-0 opacity-25 pointer-events-none arcade-stars" />

            <header className="shrink-0 z-40 flex items-center justify-between gap-3 px-4 py-3 border-b border-sky-500/20 bg-black/40 backdrop-blur-md">
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                    <Link
                        href="/"
                        className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-xl border border-sky-500/35 text-sky-300 hover:bg-black/50 transition"
                    >
                        <span aria-hidden>←</span>
                        <span className="text-[10px] sm:text-xs font-bold uppercase tracking-widest hidden sm:inline">Menu</span>
                    </Link>
                    <div className="hidden md:block">
                        <p className="arcade-title text-[0.55rem] text-sky-300">SKY JUMP</p>
                    </div>
                </div>

                <div className="flex items-center gap-2 sm:gap-4 text-xs sm:text-sm tabular-nums">
                    <div className="text-center px-2">
                        <p className="text-[9px] text-white/40 uppercase tracking-widest">Score</p>
                        <p className="text-sky-300 font-bold">{hud.score}</p>
                    </div>
                    <div className="text-center px-2">
                        <p className="text-[9px] text-white/40 uppercase tracking-widest">High</p>
                        <p className="text-yellow-300 font-bold">{Math.max(session.highScore, hud.score)}</p>
                    </div>
                    <div className="text-center px-2">
                        <p className="text-[9px] text-white/40 uppercase tracking-widest">Altura</p>
                        <p className="text-cyan-300 font-bold">{hud.height}m</p>
                    </div>
                </div>
            </header>

            <main className="flex-1 min-h-0 flex flex-col items-center justify-center p-2 gap-1">
                <div ref={containerRef} className="flex-1 w-full max-w-md flex items-center justify-center min-h-[200px]">
                    <canvas
                        ref={canvasRef}
                        tabIndex={0}
                        aria-label="Sky Jump"
                        onPointerDown={() => canvasRef.current?.focus()}
                        className="rounded-lg border-2 border-sky-500/40 shadow-[0_0_24px_rgba(56,189,248,0.2)] max-h-full max-w-full outline-none focus:ring-2 focus:ring-sky-400/50"
                    />
                </div>

                {gameStarted && (
                    <p className="shrink-0 text-[10px] sm:text-xs text-white/50 text-center pb-1">
                        {isPaused ? "PAUSA · " : hud.phase === "ready" ? "LISTO… " : ""}
                        Mover: <span className="text-sky-300">← →</span> / <span className="text-sky-300">A D</span>
                        {" · "}
                        Pausa: <span className="text-sky-300">Esc</span> / <span className="text-sky-300">Q</span>
                    </p>
                )}

                {gameStarted && (
                    <div className="shrink-0 flex gap-3 pb-2 sm:hidden">
                        <button
                            type="button"
                            onPointerDown={(e) => {
                                e.preventDefault();
                                setMove(-1);
                            }}
                            onPointerUp={clearMove}
                            onPointerLeave={clearMove}
                            className="h-14 w-20 rounded-xl bg-sky-600/40 border border-sky-400/50 text-white font-bold text-xl active:bg-sky-600/70"
                        >
                            ◀
                        </button>
                        <button
                            type="button"
                            onPointerDown={(e) => {
                                e.preventDefault();
                                setMove(1);
                            }}
                            onPointerUp={clearMove}
                            onPointerLeave={clearMove}
                            className="h-14 w-20 rounded-xl bg-sky-600/40 border border-sky-400/50 text-white font-bold text-xl active:bg-sky-600/70"
                        >
                            ▶
                        </button>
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
                            className="max-w-md w-full rounded-2xl border-2 border-sky-400/40 bg-gradient-to-b from-[#0c2a4a] to-black p-8 text-center shadow-[0_0_40px_rgba(56,189,248,0.15)]"
                        >
                            <p className="arcade-title text-sky-300 text-sm sm:text-base mb-2">SKY JUMP</p>
                            <h1 className="text-2xl font-bold text-white mb-2">Salta hacia el cielo</h1>
                            <p className="text-sm text-white/55 mb-4 leading-relaxed">
                                Salta de plataforma en plataforma hacia arriba. Las amarillas se mueven. Si caes, game over.
                            </p>
                            {toast && <p className="text-amber-300 text-sm mb-4">{toast}</p>}
                            <button
                                type="button"
                                onClick={startGameApi}
                                disabled={isLoading}
                                className="w-full py-4 rounded-xl bg-sky-400 text-black font-bold text-lg hover:bg-sky-300 transition disabled:opacity-50 shadow-[0_4px_0_#0369a1]"
                            >
                                {isLoading ? "Cargando..." : "INSERT COIN / JUGAR"}
                            </button>
                            <p className="mt-4 text-[10px] text-white/30 uppercase tracking-widest">
                                Record local: {readLocalHighScore()}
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
                        <motion.div className="max-w-sm w-full rounded-2xl border-2 border-sky-400/35 bg-gradient-to-b from-[#0a2040] to-black p-8 text-center">
                            <p className="arcade-title text-sky-300 text-xs mb-2">PAUSA</p>
                            <ArcadeAudioPanel className="mb-6" />
                            <div className="flex flex-col gap-3">
                                <button type="button" onClick={resumeGame} className="py-3 rounded-xl bg-sky-400 text-black font-bold hover:bg-sky-300 transition">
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
                                <Link href="/" onClick={quitToMenu} className="py-3 rounded-xl border border-sky-500/35 text-sky-300 font-bold hover:bg-sky-500/10 transition">
                                    Volver al menu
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
                        <motion.div className="max-w-md w-full rounded-2xl border border-red-500/40 bg-gradient-to-b from-[#0a1830] to-black p-8 text-center">
                            <p className="arcade-title text-red-400 text-xs mb-2">GAME OVER</p>
                            <p className="text-4xl font-bold text-sky-300 tabular-nums mb-1">{finalStats.score}</p>
                            <p className="text-sm text-white/50 mb-6">
                                Altura {finalStats.height} m · {finalStats.jumps} saltos
                            </p>
                            <div className="flex flex-col gap-3">
                                <button type="button" onClick={startGameApi} className="py-3 rounded-xl bg-sky-400 text-black font-bold hover:bg-sky-300 transition">
                                    Jugar de nuevo
                                </button>
                                <button type="button" onClick={restartLocal} className="py-3 rounded-xl border border-white/20 text-white/80 font-bold hover:bg-white/5 transition">
                                    Reintentar local
                                </button>
                                <Link href="/" className="py-3 rounded-xl border border-sky-500/30 text-sky-300 font-bold hover:bg-sky-500/10 transition">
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
