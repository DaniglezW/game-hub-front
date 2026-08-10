"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { createGameState, drawGame, updateGame } from "./engine";
import type { GameMode, TankInput, TankState, SessionState } from "./types";
import { arcadeAudio, drainSoundEvents, processSoundEvents } from "@/lib/arcade-audio";
import { ArcadeAudioPanel } from "@/components/ArcadeAudioPanel";
import { gameApiBase } from "@/lib/api-config";
import { ColdStartHint } from "@/components/ColdStartHint";
import { useGameSwipe } from "@/hooks/useGameSwipe";
import { applyStickySwipe, pulseKey } from "@/lib/swipe-input";

const API_BASE = gameApiBase("/api/tanks/v1");
const USER_ID = 2;
const HIGH_SCORE_KEY = "tanksHighScore";

type ApiResponse<T> = {
    success: boolean;
    message?: string;
    data?: T;
};

const EMPTY_INPUT: TankInput = {
    p1Up: false,
    p1Down: false,
    p1Left: false,
    p1Right: false,
    p1Shoot: false,
    p2Up: false,
    p2Down: false,
    p2Left: false,
    p2Right: false,
    p2Shoot: false,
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

function buildInput(keys: Set<string>): TankInput {
    return {
        p1Up: keys.has("KeyW"),
        p1Down: keys.has("KeyS"),
        p1Left: keys.has("KeyA"),
        p1Right: keys.has("KeyD"),
        p1Shoot: keys.has("Space"),
        p2Up: keys.has("ArrowUp"),
        p2Down: keys.has("ArrowDown"),
        p2Left: keys.has("ArrowLeft"),
        p2Right: keys.has("ArrowRight"),
        p2Shoot: keys.has("Enter"),
    };
}

export default function TanksPage() {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const gameRef = useRef<TankState | null>(null);
    const keysRef = useRef<Set<string>>(new Set());
    const rafRef = useRef(0);
    const lastTimeRef = useRef(0);
    const lastHudUpdateRef = useRef(0);
    const finishingRef = useRef(false);
    const loopRunningRef = useRef(false);
    const pausedRef = useRef(false);
    const selectedModeRef = useRef<GameMode>("ai");

    const [session, setSession] = useState<SessionState>({
        sessionId: null,
        highScore: 0,
        score: 0,
        opponentScore: 0,
        gameMode: "VS_AI",
        finished: false,
    });
    const [gameStarted, setGameStarted] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [toast, setToast] = useState<string | null>(null);
    const [selectedMode, setSelectedMode] = useState<GameMode>("ai");
    const [hud, setHud] = useState({ left: 0, right: 0, phase: "ready" as string });
    const [showGameOver, setShowGameOver] = useState(false);
    const [isPaused, setIsPaused] = useState(false);
    const [finalStats, setFinalStats] = useState({ left: 0, right: 0, mode: "VS_AI" as string });

    const resizeCanvas = useCallback(() => {
        const canvas = canvasRef.current;
        const container = containerRef.current;
        if (!canvas || !container) return { w: 800, h: 520 };

        const rect = container.getBoundingClientRect();
        const w = Math.max(480, Math.floor(rect.width));
        const h = Math.max(320, Math.floor(rect.height));
        canvas.width = w;
        canvas.height = h;
        return { w, h };
    }, []);

    const finishGame = useCallback(
        async (state: TankState) => {
            if (finishingRef.current) return;
            finishingRef.current = true;
            loopRunningRef.current = false;

            const left = state.scoreLeft;
            const right = state.scoreRight;
            const mode = state.mode === "two" ? "TWO_PLAYER" : "VS_AI";
            const high = Math.max(session.highScore, readLocalHighScore(), left);
            saveLocalHighScore(high);

            setFinalStats({ left, right, mode });
            setShowGameOver(true);
            setSession((s) => ({ ...s, finished: true, highScore: high, score: left, opponentScore: right, gameMode: mode }));

            if (!session.sessionId) return;

            try {
                await fetch(`${API_BASE}/finish`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        sessionId: session.sessionId,
                        score: left,
                        opponentScore: right,
                        gameMode: mode,
                        reason: left > right ? "WIN" : "LOSE",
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
                gameRef.current = updateGame(state, dt, buildInput(keysRef.current));
            }

            const current = gameRef.current ?? state;
            processSoundEvents(drainSoundEvents(current));
            drawGame(ctx, current, time);

            if (time - lastHudUpdateRef.current > 120) {
                lastHudUpdateRef.current = time;
                setHud({ left: current.scoreLeft, right: current.scoreRight, phase: current.phase });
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
        (mode: GameMode, winTarget: number) => {
            const { w, h } = resizeCanvas();
            gameRef.current = createGameState(w, h, mode, winTarget);
            keysRef.current.clear();
            pausedRef.current = false;
            setIsPaused(false);
            setGameStarted(true);
            requestAnimationFrame(() => {
                canvasRef.current?.focus();
                startLoop();
            });
        },
        [resizeCanvas, startLoop]
    );

    const startGameApi = async () => {
        arcadeAudio.unlock();
        const mode = selectedModeRef.current;
        const apiMode = mode === "two" ? "TWO_PLAYER" : "VS_AI";

        setIsLoading(true);
        setToast(null);
        finishingRef.current = false;
        setShowGameOver(false);
        loopRunningRef.current = false;
        cancelAnimationFrame(rafRef.current);

        try {
            const res = await fetch(`${API_BASE}/start?userId=${USER_ID}&gameMode=${apiMode}`, { method: "POST" });
            const data: ApiResponse<SessionState & { sessionId: number; winTarget?: number }> = await res.json();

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
                opponentScore: 0,
                gameMode: apiMode,
                finished: false,
            });

            bootGame(mode, data.data.winTarget ?? 5);
        } catch {
            setToast("Modo local — servidor no disponible");
            setSession({
                sessionId: null,
                highScore: readLocalHighScore(),
                score: 0,
                opponentScore: 0,
                gameMode: apiMode,
                finished: false,
            });
            bootGame(mode, 5);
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
        bootGame(selectedModeRef.current, 5);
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
        arcadeAudio.startAmbient("battle");
        return () => arcadeAudio.stopAmbient();
    }, [gameStarted]);

    useEffect(() => {
        selectedModeRef.current = selectedMode;
    }, [selectedMode]);

    useEffect(() => {
        if (!gameStarted) return;
        const onResize = () => {
            const size = resizeCanvas();
            if (gameRef.current) {
                gameRef.current.width = size.w;
                gameRef.current.height = size.h;
                const cols = gameRef.current.cols;
                const rows = gameRef.current.rows;
                gameRef.current.cell = Math.max(
                    22,
                    Math.min(Math.floor((size.w - 40) / cols), Math.floor((size.h - 40) / rows))
                );
                const mapW = cols * gameRef.current.cell;
                const mapH = rows * gameRef.current.cell;
                gameRef.current.offsetX = Math.floor((size.w - mapW) / 2);
                gameRef.current.offsetY = Math.floor((size.h - mapH) / 2);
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
        const controlKeys = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyW", "KeyA", "KeyS", "KeyD", "Space", "Enter"];
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.code === "Escape" || e.code === "KeyQ") {
                if (gameStarted && !showGameOver) {
                    e.preventDefault();
                    togglePause();
                }
                return;
            }
            if (pausedRef.current) return;
            if (controlKeys.includes(e.code)) e.preventDefault();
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
        onSwipe: (dir) => applyStickySwipe(keysRef.current, dir, "wasd"),
        onTap: () => pulseKey(keysRef.current, "Space"),
    });

    return (
        <div className="h-dvh w-full flex flex-col bg-[#1a1408] text-white relative overflow-hidden">
            <div className="absolute inset-0 opacity-20 pointer-events-none arcade-stars" />
            <div className="absolute inset-0 opacity-10 pointer-events-none arcade-scanlines" />

            <header className="shrink-0 z-40 flex items-center justify-between gap-3 px-4 py-3 border-b border-lime-500/20 bg-black/40 backdrop-blur-md">
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                    <Link
                        href="/"
                        className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-xl border border-lime-500/35 text-lime-300 hover:bg-black/50 transition"
                    >
                        <span aria-hidden>←</span>
                        <span className="text-[10px] sm:text-xs font-bold uppercase tracking-widest hidden sm:inline">Menu</span>
                    </Link>
                    <div className="hidden md:block">
                        <p className="arcade-title text-[0.55rem] text-lime-300">TANK BATTLE</p>
                    </div>
                </div>

                <div className="flex items-center gap-2 sm:gap-4 text-xs sm:text-sm tabular-nums">
                    <div className="text-center px-2">
                        <p className="text-[9px] text-white/40 uppercase tracking-widest">Verde</p>
                        <p className="text-lime-300 font-bold">{hud.left}</p>
                    </div>
                    <div className="text-center px-2 text-white/30">:</div>
                    <div className="text-center px-2">
                        <p className="text-[9px] text-white/40 uppercase tracking-widest">
                            {selectedMode === "ai" ? "CPU" : "Rojo"}
                        </p>
                        <p className="text-rose-300 font-bold">{hud.right}</p>
                    </div>
                    <div className="text-center px-2 hidden sm:block">
                        <p className="text-[9px] text-white/40 uppercase tracking-widest">High</p>
                        <p className="text-yellow-300 font-bold">{Math.max(session.highScore, hud.left).toLocaleString()}</p>
                    </div>
                </div>
            </header>

            <main className="flex-1 min-h-0 flex flex-col items-center justify-center p-2 gap-1">
                <div ref={containerRef} className="flex-1 w-full max-w-5xl min-h-[240px] touch-none select-none">
                    <canvas
                        ref={canvasRef}
                        tabIndex={0}
                        aria-label="Tank Battle"
                        onPointerDown={() => canvasRef.current?.focus()}
                        className="w-full h-full rounded-lg border-2 border-lime-500/35 shadow-[0_0_24px_rgba(132,204,22,0.15)] outline-none focus:ring-2 focus:ring-lime-400/50"
                    />
                </div>

                {gameStarted && (
                    <p className="shrink-0 text-[10px] sm:text-xs text-white/50 text-center pb-1">
                        {isPaused ? "PAUSA · " : ""}
                        <span className="sm:hidden">Desliza para mover · Toca para disparar</span>
                        <span className="hidden sm:inline">
                            J1: <span className="text-lime-300">W A S D</span> + <span className="text-lime-300">Espacio</span>
                            {selectedMode === "two" ? (
                                <>
                                    {" · "}
                                    J2: <span className="text-rose-300">flechas</span> + <span className="text-rose-300">Enter</span>
                                </>
                            ) : (
                                <> · vs IA</>
                            )}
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
                            className="max-w-md w-full rounded-2xl border-2 border-lime-400/40 bg-gradient-to-b from-[#1a2810] to-black p-8 text-center shadow-[0_0_40px_rgba(132,204,22,0.15)]"
                        >
                            <p className="arcade-title text-lime-300 text-sm sm:text-base mb-2">TANK BATTLE</p>
                            <h1 className="text-2xl font-bold text-white mb-2">Estilo Wii Play Tanks</h1>
                            <p className="text-sm text-white/55 mb-5 leading-relaxed">
                                Muevete, dispara y recoge power-ups en el mapa. Primero a 5 impactos gana.
                            </p>

                            <div className="grid grid-cols-2 gap-2 mb-5">
                                <button
                                    type="button"
                                    onClick={() => setSelectedMode("ai")}
                                    className={`py-3 px-2 rounded-xl border font-bold text-sm transition ${
                                        selectedMode === "ai"
                                            ? "bg-lime-400 text-black border-lime-300"
                                            : "border-white/20 text-white/70 hover:bg-white/5"
                                    }`}
                                >
                                    vs IA
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setSelectedMode("two")}
                                    className={`py-3 px-2 rounded-xl border font-bold text-sm transition ${
                                        selectedMode === "two"
                                            ? "bg-rose-400 text-black border-rose-300"
                                            : "border-white/20 text-white/70 hover:bg-white/5"
                                    }`}
                                >
                                    2 jugadores
                                </button>
                            </div>

                            <p className="text-xs text-lime-300/70 mb-4">
                                J1: W A S D + Espacio · J2: flechas + Enter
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
                        <motion.div className="max-w-sm w-full rounded-2xl border-2 border-lime-400/35 bg-gradient-to-b from-[#1a2810] to-black p-8 text-center">
                            <p className="arcade-title text-lime-300 text-xs mb-4">PAUSA</p>
                            <ArcadeAudioPanel compact className="mb-5 text-left" />
                            <div className="flex flex-col gap-3">
                                <button type="button" onClick={resumeGame} className="py-3 rounded-xl bg-lime-400 text-black font-bold hover:bg-lime-300 transition">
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
                                <Link href="/" onClick={quitToMenu} className="py-3 rounded-xl border border-lime-500/35 text-lime-300 font-bold hover:bg-lime-500/10 transition">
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
                        <motion.div className="max-w-md w-full rounded-2xl border border-rose-500/40 bg-gradient-to-b from-[#2a1010] to-black p-8 text-center">
                            <p className="arcade-title text-rose-300 text-xs mb-2">
                                {finalStats.left > finalStats.right ? "GANASTE" : finalStats.left < finalStats.right ? "PERDISTE" : "EMPATE"}
                            </p>
                            <p className="text-4xl font-bold text-white tabular-nums mb-1">
                                {finalStats.left} - {finalStats.right}
                            </p>
                            <p className="text-sm text-white/50 mb-6">
                                {finalStats.mode === "TWO_PLAYER" ? "2 jugadores" : "vs IA"}
                            </p>
                            <div className="flex flex-col gap-3">
                                <button type="button" onClick={startGameApi} className="py-3 rounded-xl bg-lime-400 text-black font-bold hover:bg-lime-300 transition">
                                    Jugar de nuevo
                                </button>
                                <Link href="/" className="py-3 rounded-xl border border-lime-500/35 text-lime-300 font-bold hover:bg-lime-500/10 transition">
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
