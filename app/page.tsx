"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { arcadeAudio } from "@/lib/arcade-audio";

type GameEntry = {
    id: string;
    title: string;
    tagline: string;
    image: string;
    href?: string;
    accent: string;
    glow: string;
    available: boolean;
    genre: string;
};

const GAMES: GameEntry[] = [
    {
        id: "blackjack",
        title: "BLACKJACK",
        tagline: "21 o nada",
        image: "/images/blackjack.jpg",
        href: "/blackjack",
        accent: "from-emerald-400 to-green-600",
        glow: "shadow-[0_0_30px_rgba(52,211,153,0.45)]",
        available: true,
        genre: "Cartas",
    },
    {
        id: "pacman",
        title: "PAC-MAN",
        tagline: "Come y escapa",
        image: "/images/pacman-card.png",
        href: "/pacman",
        accent: "from-yellow-300 to-amber-500",
        glow: "shadow-[0_0_30px_rgba(250,204,21,0.45)]",
        available: true,
        genre: "Arcade",
    },
    {
        id: "asteroids",
        title: "ASTEROIDS",
        tagline: "Dispara o muere",
        image: "/images/asteroids.svg",
        href: "/asteroids",
        accent: "from-cyan-400 to-blue-600",
        glow: "shadow-[0_0_30px_rgba(34,211,238,0.45)]",
        available: true,
        genre: "Arcade",
    },
    {
        id: "pong",
        title: "PONG",
        tagline: "Pala y pelota",
        image: "/images/pong.svg",
        href: "/pong",
        accent: "from-emerald-400 to-green-600",
        glow: "shadow-[0_0_30px_rgba(52,211,153,0.45)]",
        available: true,
        genre: "Arcade",
    },
    {
        id: "tron",
        title: "TRON",
        tagline: "Light cycles",
        image: "/images/tron.svg",
        href: "/tron",
        accent: "from-cyan-400 to-orange-500",
        glow: "shadow-[0_0_30px_rgba(34,211,238,0.45)]",
        available: true,
        genre: "Arcade",
    },
    {
        id: "tanks",
        title: "TANK BATTLE",
        tagline: "Dispara y cubrete",
        image: "/images/tanks.svg",
        href: "/tanks",
        accent: "from-lime-400 to-rose-600",
        glow: "shadow-[0_0_30px_rgba(132,204,22,0.45)]",
        available: true,
        genre: "Arcade",
    },
    {
        id: "invaders",
        title: "SPACE INVADERS",
        tagline: "Defiende la Tierra",
        image: "/images/invaders.svg",
        href: "/invaders",
        accent: "from-fuchsia-400 to-violet-600",
        glow: "shadow-[0_0_30px_rgba(232,121,249,0.45)]",
        available: true,
        genre: "Arcade",
    },
    {
        id: "2048",
        title: "2048",
        tagline: "Une las casillas",
        image: "/images/2048.svg",
        href: "/2048",
        accent: "from-amber-300 to-orange-500",
        glow: "shadow-[0_0_30px_rgba(251,191,36,0.45)]",
        available: true,
        genre: "Puzzle",
    },
    {
        id: "snake",
        title: "Snake",
        tagline: "Crece sin chocar",
        image: "/images/snake.svg",
        href: "/snake",
        accent: "from-lime-400 to-green-600",
        glow: "shadow-[0_0_30px_rgba(132,204,22,0.45)]",
        available: true,
        genre: "Arcade",
    },
    {
        id: "skyjump",
        title: "SKY JUMP",
        tagline: "Salta al cielo",
        image: "/images/skyjump.svg",
        href: "/skyjump",
        accent: "from-sky-400 to-blue-600",
        glow: "shadow-[0_0_30px_rgba(56,189,248,0.45)]",
        available: true,
        genre: "Arcade",
    },
];

const COIN_SIZE = 58;
const FALL_DURATION = 0.92;
const FREE_PLAY_MS = 5000;

type FallingCoinState = {
    key: number;
    startX: number;
    startY: number;
    endX: number;
    endY: number;
};

function FallingCoin({ coin, onLanded }: { coin: FallingCoinState; onLanded: () => void }) {
    const landedRef = useRef(false);
    const half = COIN_SIZE / 2;

    const handleComplete = useCallback(() => {
        if (landedRef.current) return;
        landedRef.current = true;
        onLanded();
    }, [onLanded]);

    if (typeof document === "undefined") return null;

    const fixedOrigin = { position: "fixed" as const, top: 0, left: 0, margin: 0 };

    return createPortal(
        <>
            <motion.span
                aria-hidden
                className="arcade-coin-trail pointer-events-none"
                style={{ ...fixedOrigin, width: COIN_SIZE, height: COIN_SIZE, zIndex: 199 }}
                initial={{
                    x: coin.startX - half,
                    y: coin.startY - half,
                    opacity: 0.7,
                    scale: 1.2,
                }}
                animate={{
                    x: coin.endX - half,
                    y: coin.endY - half,
                    opacity: [0.7, 0.7, 0.7, 0.45, 0],
                    scale: [1.2, 1.1, 1.05, 0.75, 0.35],
                }}
                transition={{
                    duration: FALL_DURATION,
                    ease: [0.33, 0.02, 0.52, 1],
                    times: [0, 0.55, 0.82, 0.93, 1],
                }}
            />
            <motion.span
                aria-hidden
                className="pointer-events-none"
                style={{ ...fixedOrigin, width: COIN_SIZE, height: COIN_SIZE, zIndex: 200 }}
                initial={{
                    x: coin.startX - half,
                    y: coin.startY - half,
                }}
                animate={{
                    x: coin.endX - half,
                    y: coin.endY - half,
                }}
                transition={{ duration: FALL_DURATION, ease: [0.36, 0.05, 0.52, 1] }}
                onAnimationComplete={handleComplete}
            >
                <motion.span
                    className="arcade-coin-mario block h-full w-full overflow-hidden"
                    initial={{ scaleX: 1, scaleY: 1.1, opacity: 1 }}
                    animate={{
                        scaleX: [1, 0.14, 1, 0.14, 1, 0.14, 1, 0.85, 0.6],
                        scaleY: [1.1, 1.05, 1.05, 1, 1, 0.95, 0.9, 0.45, 0.08],
                        opacity: [1, 1, 1, 1, 1, 1, 1, 0.55, 0],
                        clipPath: [
                            "inset(0% 0% 0% 0%)",
                            "inset(0% 0% 0% 0%)",
                            "inset(0% 0% 0% 0%)",
                            "inset(0% 0% 0% 0%)",
                            "inset(0% 0% 0% 0%)",
                            "inset(0% 0% 0% 0%)",
                            "inset(0% 0% 0% 0%)",
                            "inset(0% 0% 38% 0%)",
                            "inset(0% 0% 100% 0%)",
                        ],
                    }}
                    transition={{
                        duration: FALL_DURATION,
                        ease: "linear",
                        times: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.86, 1],
                    }}
                    style={{ transformOrigin: "center top" }}
                />
            </motion.span>
        </>,
        document.body,
    );
}

function InsertCoinBadge({
    powered,
    onCoinInserted,
}: {
    powered: boolean;
    onCoinInserted: () => void;
}) {
    const slotRef = useRef<HTMLButtonElement>(null);
    const slotHoleRef = useRef<HTMLSpanElement>(null);
    const [freePlay, setFreePlay] = useState(false);
    const [animating, setAnimating] = useState(false);
    const [fallingCoin, setFallingCoin] = useState<FallingCoinState | null>(null);
    const coinKeyRef = useRef(0);
    const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        return () => {
            if (resetTimer.current) clearTimeout(resetTimer.current);
        };
    }, []);

    const handleInsert = useCallback(() => {
        if (animating || !slotHoleRef.current) return;
        arcadeAudio.unlock();

        const launch = () => {
            const hole = slotHoleRef.current?.getBoundingClientRect();
            if (!hole) return;

            const endX = hole.left + hole.width / 2;
            const endY = hole.top + hole.height * 0.65 + 8;

            coinKeyRef.current += 1;
            setAnimating(true);
            setFallingCoin({
                key: coinKeyRef.current,
                startX: endX,
                startY: -COIN_SIZE - 32,
                endX,
                endY,
            });
        };

        requestAnimationFrame(() => requestAnimationFrame(launch));
    }, [animating]);

    const handleCoinLanded = useCallback(() => {
        arcadeAudio.playCoinInsert();
        onCoinInserted();
        setFallingCoin(null);
        setAnimating(false);
        setFreePlay(true);

        if (resetTimer.current) clearTimeout(resetTimer.current);
        resetTimer.current = setTimeout(() => setFreePlay(false), FREE_PLAY_MS);
    }, [onCoinInserted]);

    const label = freePlay
        ? "★ FREE PLAY ★"
        : animating
          ? "Moneda en camino…"
          : powered
            ? "Insert coin — free play"
            : "Insert coin — enciende el salón";

    return (
        <>
            {fallingCoin && <FallingCoin coin={fallingCoin} onLanded={handleCoinLanded} />}

            <div className="mt-8 flex flex-col items-center gap-5">
                <div className={`arcade-coin-slot-assembly ${animating ? "arcade-coin-slot-active" : ""}`}>
                    <span className="arcade-slot-arrow" aria-hidden />
                    <div className="arcade-coin-slot-bezel">
                        <span ref={slotHoleRef} className="arcade-coin-slot-hole pointer-events-none" aria-hidden />
                    </div>
                </div>

                <button
                    ref={slotRef}
                    type="button"
                    onClick={handleInsert}
                    disabled={animating}
                    aria-label={powered ? "Insertar moneda" : "Insertar moneda para encender las máquinas"}
                    className={`arcade-coin-slot inline-flex min-h-[2.85rem] min-w-[16rem] items-center justify-center rounded-full border px-6 py-2.5 transition
                        focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400
                        ${animating ? "cursor-wait" : "cursor-pointer hover:scale-[1.04] active:scale-[0.98]"}
                        ${freePlay
                            ? "border-lime-400/70 bg-lime-400/15 shadow-[0_0_28px_rgba(163,230,53,0.4)]"
                            : powered
                              ? "border-yellow-400/40 bg-yellow-400/10 hover:border-yellow-300/60 hover:bg-yellow-400/15"
                              : "border-yellow-400/55 bg-yellow-400/12 shadow-[0_0_32px_rgba(250,204,21,0.2)] hover:border-yellow-300/70"
                        }`}
                >
                    <span
                        className={`text-xs sm:text-sm font-bold tracking-[0.18em] uppercase transition-colors
                            ${freePlay ? "text-lime-300" : animating ? "text-yellow-100" : "text-yellow-300 arcade-blink"}`}
                    >
                        {label}
                    </span>
                </button>
            </div>
        </>
    );
}

function ArcadeCabinet({
    game,
    index,
    powered,
    poweringOn,
}: {
    game: GameEntry;
    index: number;
    powered: boolean;
    poweringOn: boolean;
}) {
    const content = (
        <motion.article
            initial={{ opacity: 0, y: 48, rotateX: 12 }}
            animate={{ opacity: 1, y: 0, rotateX: 0 }}
            transition={{ delay: 0.15 + index * 0.12, type: "spring", stiffness: 120, damping: 16 }}
            whileHover={game.available && powered ? { y: -10, scale: 1.02 } : {}}
            style={{ "--boot-delay": `${index * 85}ms` } as CSSProperties}
            className={`arcade-cabinet group relative flex flex-col rounded-t-[2rem] rounded-b-2xl border-4 border-black bg-gradient-to-b from-zinc-800 via-zinc-900 to-black p-3 pt-4
                ${poweringOn ? "arcade-cabinet-power-on" : ""}
                ${game.available && powered ? "cursor-pointer" : game.available ? "cursor-default" : "cursor-not-allowed opacity-75"}
                ${game.available && powered ? game.glow : ""}
                shadow-[inset_0_2px_0_rgba(255,255,255,0.12),0_12px_0_#000,0_18px_28px_rgba(0,0,0,0.55)]`}
        >
            <div className={`rounded-xl border-2 border-black px-3 py-2 text-center bg-gradient-to-r arcade-marquee ${game.accent}`}>
                <h2 className="arcade-title text-[0.65rem] sm:text-xs text-black drop-shadow-[0_1px_0_rgba(255,255,255,0.35)]">
                    {game.title}
                </h2>
            </div>

            <div className="relative mt-3 rounded-xl border-4 border-zinc-950 bg-black overflow-hidden aspect-[4/3] arcade-screen">
                <img
                    src={game.image}
                    alt={game.title}
                    className={`arcade-screen-img h-full w-full object-contain bg-black transition duration-500
                        ${powered && game.available ? "group-hover:scale-105" : "opacity-0"}
                        ${!game.available ? "grayscale saturate-50" : ""}`}
                />
                {!powered && game.available && (
                    <div className="arcade-screen-off-overlay">
                        <span className="arcade-screen-off-label">STANDBY</span>
                        <span className="arcade-screen-off-cursor" />
                    </div>
                )}
                {powered && (
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-cyan-400/10" />
                )}
                {!game.available && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/55 backdrop-blur-[1px]">
                        <span className="arcade-title text-[0.55rem] sm:text-[0.65rem] text-fuchsia-300 arcade-neon-pink px-3 py-2 border-2 border-fuchsia-400/60 rounded-lg bg-black/70">
                            PRÓXIMAMENTE
                        </span>
                    </div>
                )}
            </div>

            <div className="mt-3 flex items-center justify-between gap-2 px-1">
                <span className="text-[10px] uppercase tracking-[0.25em] text-zinc-500 font-bold">{game.genre}</span>
                {game.available ? (
                    powered ? (
                        <span className="arcade-blink text-[0.6rem] sm:text-xs font-bold text-lime-300 uppercase tracking-widest">
                            ▶ Jugar
                        </span>
                    ) : (
                        <span className="text-[0.55rem] sm:text-[10px] font-bold text-zinc-600 uppercase tracking-widest">
                            Sin crédito
                        </span>
                    )
                ) : (
                    <span className="text-[10px] text-zinc-600 uppercase tracking-widest">Off</span>
                )}
            </div>
            <p className="text-center text-[11px] text-zinc-400 mt-1 italic">{game.tagline}</p>

            <div className="mt-3 flex justify-center gap-3 pb-1">
                <div
                    className={`w-8 h-8 rounded-full border-2 border-black shadow-[0_3px_0_#7f1d1d,inset_0_2px_4px_rgba(255,255,255,0.25)]
                        ${powered ? "bg-red-600" : "bg-red-950"}`}
                />
                <div className={`w-5 h-5 self-end rounded border border-black rotate-45 ${powered ? "bg-zinc-700" : "bg-zinc-900"}`} />
            </div>
        </motion.article>
    );

    if (game.available && game.href && powered) {
        return <Link href={game.href} className="block outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded-2xl">{content}</Link>;
    }

    return content;
}

export default function Home() {
    const [salonPowered, setSalonPowered] = useState(false);
    const [poweringOn, setPoweringOn] = useState(false);

    useEffect(() => {
        arcadeAudio.unlock();
        if (salonPowered) {
            arcadeAudio.startAmbient("lobby");
        }
        return () => arcadeAudio.stopAmbient();
    }, [salonPowered]);

    const handleCoinInserted = useCallback(() => {
        if (!salonPowered) {
            setSalonPowered(true);
            setPoweringOn(true);
            window.setTimeout(() => setPoweringOn(false), 1600);
        }
    }, [salonPowered]);

    return (
        <div
            className={`arcade-bg min-h-dvh w-full overflow-x-hidden text-white relative
                ${salonPowered ? "arcade-salon-powered" : "arcade-salon-off"}`}
        >
            <div className="arcade-stars pointer-events-none" />
            <div className="arcade-grid-floor pointer-events-none" />
            <div className={`arcade-scanlines pointer-events-none ${salonPowered ? "" : "opacity-15"}`} />

            <div className="relative z-10 mx-auto flex min-h-dvh max-w-6xl flex-col px-4 py-8 sm:px-8 sm:py-12">
                <motion.header
                    initial={{ opacity: 0, y: -24 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="text-center mb-10 sm:mb-14"
                >
                    <p className="arcade-blink text-xs sm:text-sm tracking-[0.35em] text-fuchsia-300 uppercase mb-4 arcade-neon-pink">
                        ★ Bienvenido al salón ★
                    </p>
                    <h1 className="arcade-title text-2xl sm:text-4xl md:text-5xl arcade-neon-cyan leading-relaxed">
                        GAME HUB
                    </h1>
                    <p className="mt-4 text-sm sm:text-base text-cyan-100/70 max-w-lg mx-auto arcade-display tracking-wide">
                        {salonPowered
                            ? "Elige tu máquina. Cartas, naves y clásicos retro en un solo sitio."
                            : "El salón está a oscuras. Inserta una moneda para encender las pantallas."}
                    </p>
                    <InsertCoinBadge powered={salonPowered} onCoinInserted={handleCoinInserted} />
                </motion.header>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-8 sm:gap-10 flex-1 items-start justify-items-center w-full max-w-6xl mx-auto">
                    {GAMES.map((game, i) => (
                        <div key={game.id} className="w-full max-w-sm">
                            <ArcadeCabinet game={game} index={i} powered={salonPowered} poweringOn={poweringOn} />
                        </div>
                    ))}

                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ delay: 0.5 }}
                        className={`w-full max-w-sm flex flex-col items-center justify-center rounded-2xl border-2 border-dashed min-h-[280px] p-6 text-center
                            ${salonPowered ? "border-violet-500/25 bg-violet-950/20" : "border-zinc-700/30 bg-black/30 opacity-60"}`}
                    >
                        <span className="text-3xl mb-3 opacity-40">🕹️</span>
                        <p className="arcade-title text-[0.6rem] text-violet-300/80 mb-2">MÁS JUEGOS</p>
                        <p className="text-xs text-zinc-500 leading-relaxed">
                            Próximamente: Pinball, Tetris y más clásicos arcade.
                        </p>
                    </motion.div>
                </div>

                <footer className="mt-12 text-center text-[10px] text-zinc-600 uppercase tracking-[0.3em]">
                    Game Hub · Arcade Edition
                </footer>
            </div>
        </div>
    );
}
