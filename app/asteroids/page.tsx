"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { createGameState, drawGame, updateGame } from "./engine";
import type { AsteroidsState, GameInput, SessionState } from "./types";
import { arcadeAudio, drainSoundEvents, processSoundEvents } from "@/lib/arcade-audio";
import { ArcadeAudioPanel } from "@/components/ArcadeAudioPanel";
import { gameApiBase } from "@/lib/api-config";
import { ColdStartHint } from "@/components/ColdStartHint";
import { useGameSwipe } from "@/hooks/useGameSwipe";
import { applyStickySwipe, clearVerticalKeys } from "@/lib/swipe-input";

const API_BASE = gameApiBase("/api/asteroids/v1");
const USER_ID = 2;
const HIGH_SCORE_KEY = "asteroidsHighScore";

type ApiResponse<T> = {
    success: boolean;
    message?: string;
    data?: T;
};

const EMPTY_INPUT: GameInput = {
    rotateLeft: false,
    rotateRight: false,
    thrust: false,
    shoot: false,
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

function buildInput(keys: Set<string>, shootOnce: boolean): GameInput {
    return {
        rotateLeft: keys.has("ArrowLeft") || keys.has("KeyA"),
        rotateRight: keys.has("ArrowRight") || keys.has("KeyD"),
        thrust: keys.has("ArrowUp") || keys.has("KeyW"),
        shoot: shootOnce || keys.has("Space"),
    };
}

export default function AsteroidsPage() {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const gameRef = useRef<AsteroidsState | null>(null);
    const keysRef = useRef<Set<string>>(new Set());
    const shootOnceRef = useRef(false);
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
        wave: 1,
        lives: 3,
        finished: false,
    });
    const [gameStarted, setGameStarted] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [toast, setToast] = useState<string | null>(null);
    const [hud, setHud] = useState({ score: 0, lives: 3, wave: 1, phase: "ready" as string });
    const [showGameOver, setShowGameOver] = useState(false);
    const [isPaused, setIsPaused] = useState(false);
    const [finalStats, setFinalStats] = useState({ score: 0, wave: 1, destroyed: 0 });

    const resizeCanvas = useCallback(() => {
        const canvas = canvasRef.current;
        const container = containerRef.current;
        if (!canvas || !container) return { w: 800, h: 600 };

        const rect = container.getBoundingClientRect();
        const w = Math.max(320, Math.floor(rect.width));
        const h = Math.max(240, Math.floor(rect.height));
        canvas.width = w;
        canvas.height = h;
        return { w, h };
    }, []);

    const finishGame = useCallback(async (state: AsteroidsState) => {
        if (finishingRef.current) return;
        finishingRef.current = true;
        loopRunningRef.current = false;

        const score = state.score;
        const wave = state.wave;
        const destroyed = state.asteroidsDestroyed;
        const high = Math.max(session.highScore, readLocalHighScore(), score);
        saveLocalHighScore(high);

        setFinalStats({ score, wave, destroyed });
        setShowGameOver(true);
        setSession((s) => ({ ...s, finished: true, highScore: high, score, wave }));

        if (!session.sessionId) return;

        try {
            await fetch(`${API_BASE}/finish`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    sessionId: session.sessionId,
                    score,
                    wave,
                    asteroidsDestroyed: destroyed,
                    reason: "GAME_OVER",
                }),
            });
        } catch {
            setToast("No se pudo guardar la puntuacion en el servidor");
        }
    }, [session.sessionId, session.highScore]);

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
                const input = buildInput(keysRef.current, shootOnceRef.current);
                shootOnceRef.current = false;
                gameRef.current = updateGame(state, dt, input);
            }

            const current = gameRef.current ?? state;
            processSoundEvents(drainSoundEvents(current));
            drawGame(ctx, current);

            if (time - lastHudUpdateRef.current > 120) {
                lastHudUpdateRef.current = time;
                setHud({
                    score: current.score,
                    lives: current.lives,
                    wave: current.wave,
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

    const bootGame = useCallback(
        (wave: number, lives: number) => {
            const { w, h } = resizeCanvas();
            gameRef.current = createGameState(w, h, wave, lives);
            keysRef.current.clear();
            shootOnceRef.current = false;
            pausedRef.current = false;
            setIsPaused(false);
            setGameStarted(true);
            requestAnimationFrame(() => {
                const size = resizeCanvas();
                if (gameRef.current) {
                    gameRef.current.width = size.w;
                    gameRef.current.height = size.h;
                    gameRef.current.ship.x = size.w / 2;
                    gameRef.current.ship.y = size.h / 2;
                }
                canvasRef.current?.focus();
                startLoop();
            });
        },
        [resizeCanvas, startLoop]
    );

    const startGameApi = async () => {
        arcadeAudio.unlock();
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
                wave: 1,
                lives: data.data.lives ?? 3,
                finished: false,
            });

            bootGame(1, data.data.lives ?? 3);
        } catch {
            setToast("Modo local — servidor no disponible");
            setSession({
                sessionId: null,
                highScore: readLocalHighScore(),
                score: 0,
                wave: 1,
                lives: 3,
                finished: false,
            });
            bootGame(1, 3);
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
        setSession((s) => ({ ...s, finished: false, score: 0, wave: 1, lives: 3 }));
        bootGame(1, 3);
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
        gameRef.current = null;
        setGameStarted(false);
    };

    useEffect(() => {
        if (!gameStarted) {
            arcadeAudio.stopAmbient();
            return;
        }
        arcadeAudio.unlock();
        arcadeAudio.startAmbient("void");
        return () => arcadeAudio.stopAmbient();
    }, [gameStarted]);

    useEffect(() => {
        if (!gameStarted) return;
        const onResize = () => {
            const size = resizeCanvas();
            if (gameRef.current) {
                gameRef.current.width = size.w;
                gameRef.current.height = size.h;
            }
        };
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
            if (pausedRef.current) return;
            if (e.code === "Space") {
                e.preventDefault();
                shootOnceRef.current = true;
            }
            keysRef.current.add(e.code);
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

    useGameSwipe(containerRef, gameStarted && !showGameOver && !isPaused, {
        onSwipe: (dir) => {
            if (dir === "left" || dir === "right") {
                applyStickySwipe(keysRef.current, dir, "arrows");
            } else if (dir === "up") {
                applyStickySwipe(keysRef.current, dir, "arrows");
            } else if (dir === "down") {
                clearVerticalKeys(keysRef.current);
            }
        },
        onTap: () => {
            shootOnceRef.current = true;
        },
    });

    return (
        <div className="h-dvh w-full flex flex-col bg-[#020617] text-white relative overflow-hidden">
            <div className="absolute inset-0 opacity-20 pointer-events-none arcade-stars" />
            <div className="absolute inset-0 opacity-10 pointer-events-none arcade-scanlines" />

            <header className="shrink-0 z-40 flex items-center justify-between gap-3 px-4 py-3 border-b border-cyan-500/20 bg-black/40 backdrop-blur-md">
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                    <Link
                        href="/"
                        className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-xl border border-cyan-500/35 text-cyan-300 hover:bg-black/50 transition"
                    >
                        <span aria-hidden>←</span>
                        <span className="text-[10px] sm:text-xs font-bold uppercase tracking-widest hidden sm:inline">Menu</span>
                    </Link>
                    <div className="hidden md:block">
                        <p className="arcade-title text-[0.55rem] text-cyan-300 arcade-neon-cyan">ASTEROIDS</p>
                    </div>
                </div>

                <div className="flex items-center gap-2 sm:gap-4 text-xs sm:text-sm tabular-nums">
                    <div className="text-center px-2">
                        <p className="text-[9px] text-white/40 uppercase tracking-widest">Score</p>
                        <p className="text-yellow-300 font-bold">{hud.score.toLocaleString()}</p>
                    </div>
                    <div className="text-center px-2">
                        <p className="text-[9px] text-white/40 uppercase tracking-widest">High</p>
                        <p className="text-fuchsia-300 font-bold">{Math.max(session.highScore, hud.score).toLocaleString()}</p>
                    </div>
                    <div className="text-center px-2">
                        <p className="text-[9px] text-white/40 uppercase tracking-widest">Wave</p>
                        <p className="text-cyan-300 font-bold">{hud.wave}</p>
                    </div>
                    <div className="text-center px-2">
                        <p className="text-[9px] text-white/40 uppercase tracking-widest">Vidas</p>
                        <p className="text-red-300 font-bold">{"❤".repeat(Math.max(0, hud.lives)) || "—"}</p>
                    </div>
                </div>
            </header>

            <main className="flex-1 min-h-0 flex flex-col items-center justify-center p-2 gap-1">
                <div ref={containerRef} className="flex-1 w-full max-w-4xl min-h-[200px] touch-none select-none">
                    <canvas
                        ref={canvasRef}
                        tabIndex={0}
                        aria-label="Asteroids"
                        onPointerDown={() => canvasRef.current?.focus()}
                        className="w-full h-full rounded-lg border-2 border-cyan-500/40 shadow-[0_0_24px_rgba(56,189,248,0.2)] outline-none focus:ring-2 focus:ring-cyan-400/50"
                    />
                </div>

                {gameStarted && (
                    <p className="shrink-0 text-[10px] sm:text-xs text-white/50 text-center pb-1">
                        {isPaused ? "PAUSA · " : hud.phase === "ready" ? "READY… " : ""}
                        <span className="sm:hidden">Desliza ← → girar · ↑ impulso · Toca disparar</span>
                        <span className="hidden sm:inline">
                            Girar <span className="text-cyan-300">← →</span> / <span className="text-cyan-300">A D</span>
                            {" · "}
                            Impulso <span className="text-cyan-300">↑</span> / <span className="text-cyan-300">W</span>
                            {" · "}
                            Disparo <span className="text-cyan-300">Espacio</span>
                        </span>
                    </p>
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
                            className="max-w-md w-full rounded-2xl border-2 border-cyan-400/40 bg-gradient-to-b from-[#0a1838] to-black p-8 text-center shadow-[0_0_40px_rgba(56,189,248,0.15)]"
                        >
                            <p className="arcade-title text-cyan-300 text-sm sm:text-base mb-2 arcade-neon-cyan">ASTEROIDS</p>
                            <h1 className="text-2xl font-bold text-white mb-2">Destruye los asteroides</h1>
                            <p className="text-sm text-white/55 mb-4 leading-relaxed">
                                Nave triangular, disparos rapidos y oleadas infinitas. Sobrevive en el vacio.
                            </p>
                            <p className="text-xs text-cyan-300/70 mb-6">
                                Girar: A/D o flechas · Impulso: W/↑ · Disparo: Espacio
                            </p>
                            {toast && <p className="text-amber-300 text-sm mb-4">{toast}</p>}
                            <button
                                type="button"
                                onClick={startGameApi}
                                disabled={isLoading}
                                className="w-full py-4 rounded-xl bg-cyan-400 text-black font-bold text-lg hover:bg-cyan-300 transition disabled:opacity-50 shadow-[0_4px_0_#0e7490]"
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
                        <motion.div
                            initial={{ scale: 0.92 }}
                            animate={{ scale: 1 }}
                            className="max-w-sm w-full rounded-2xl border-2 border-cyan-400/35 bg-gradient-to-b from-[#0a1838] to-black p-8 text-center"
                        >
                            <p className="arcade-title text-cyan-300 text-xs mb-4">PAUSA</p>
                            <ArcadeAudioPanel compact className="mb-5 text-left" />
                            <div className="flex flex-col gap-3">
                                <button type="button" onClick={resumeGame} className="py-3 rounded-xl bg-cyan-400 text-black font-bold hover:bg-cyan-300 transition">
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
                                <Link href="/" onClick={quitToMenu} className="py-3 rounded-xl border border-cyan-500/35 text-cyan-300 font-bold hover:bg-cyan-500/10 transition">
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
                        <motion.div
                            initial={{ scale: 0.85 }}
                            animate={{ scale: 1 }}
                            className="max-w-md w-full rounded-2xl border border-fuchsia-500/40 bg-gradient-to-b from-[#2a0838] to-black p-8 text-center"
                        >
                            <p className="arcade-title text-fuchsia-300 text-xs mb-2">GAME OVER</p>
                            <p className="text-4xl font-bold text-yellow-300 tabular-nums mb-1">{finalStats.score.toLocaleString()}</p>
                            <p className="text-sm text-white/50 mb-6">
                                Wave {finalStats.wave} · {finalStats.destroyed} asteroides destruidos
                            </p>
                            <div className="flex flex-col gap-3">
                                <button type="button" onClick={startGameApi} className="py-3 rounded-xl bg-cyan-400 text-black font-bold hover:bg-cyan-300 transition">
                                    Jugar de nuevo
                                </button>
                                <button type="button" onClick={restartLocal} className="py-3 rounded-xl border border-white/20 text-white/80 font-bold hover:bg-white/5 transition">
                                    Reintentar local
                                </button>
                                <Link href="/" className="py-3 rounded-xl border border-cyan-500/35 text-cyan-300 font-bold hover:bg-cyan-500/10 transition">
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
