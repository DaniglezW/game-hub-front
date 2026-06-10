"use client";

import Link from "next/link";
import { useEffect } from "react";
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
        image: "/images/pacman.svg",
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

function ArcadeCabinet({ game, index }: { game: GameEntry; index: number }) {
    const content = (
        <motion.article
            initial={{ opacity: 0, y: 48, rotateX: 12 }}
            animate={{ opacity: 1, y: 0, rotateX: 0 }}
            transition={{ delay: 0.15 + index * 0.12, type: "spring", stiffness: 120, damping: 16 }}
            whileHover={game.available ? { y: -10, scale: 1.02 } : {}}
            className={`group relative flex flex-col rounded-t-[2rem] rounded-b-2xl border-4 border-black bg-gradient-to-b from-zinc-800 via-zinc-900 to-black p-3 pt-4
                ${game.available ? "cursor-pointer" : "cursor-not-allowed opacity-75"}
                ${game.available ? game.glow : ""}
                shadow-[inset_0_2px_0_rgba(255,255,255,0.12),0_12px_0_#000,0_18px_28px_rgba(0,0,0,0.55)]`}
        >
            {/* Marquesina */}
            <div className={`rounded-xl border-2 border-black px-3 py-2 text-center bg-gradient-to-r ${game.accent}`}>
                <h2 className="arcade-title text-[0.65rem] sm:text-xs text-black drop-shadow-[0_1px_0_rgba(255,255,255,0.35)]">
                    {game.title}
                </h2>
            </div>

            {/* Pantalla CRT */}
            <div className="relative mt-3 rounded-xl border-4 border-zinc-950 bg-black overflow-hidden aspect-[4/3] arcade-screen">
                <img
                    src={game.image}
                    alt={game.title}
                    className={`h-full w-full object-cover transition duration-500 ${game.available ? "group-hover:scale-105" : "grayscale saturate-50"}`}
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-cyan-400/10" />
                {!game.available && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/55 backdrop-blur-[1px]">
                        <span className="arcade-title text-[0.55rem] sm:text-[0.65rem] text-fuchsia-300 arcade-neon-pink px-3 py-2 border-2 border-fuchsia-400/60 rounded-lg bg-black/70">
                            PRÓXIMAMENTE
                        </span>
                    </div>
                )}
            </div>

            {/* Panel inferior */}
            <div className="mt-3 flex items-center justify-between gap-2 px-1">
                <span className="text-[10px] uppercase tracking-[0.25em] text-zinc-500 font-bold">{game.genre}</span>
                {game.available ? (
                    <span className="arcade-blink text-[0.6rem] sm:text-xs font-bold text-lime-300 uppercase tracking-widest">
                        ▶ Jugar
                    </span>
                ) : (
                    <span className="text-[10px] text-zinc-600 uppercase tracking-widest">Off</span>
                )}
            </div>
            <p className="text-center text-[11px] text-zinc-400 mt-1 italic">{game.tagline}</p>

            {/* Joystick decorativo */}
            <div className="mt-3 flex justify-center gap-3 pb-1">
                <div className="w-8 h-8 rounded-full bg-red-600 border-2 border-black shadow-[0_3px_0_#7f1d1d,inset_0_2px_4px_rgba(255,255,255,0.25)]" />
                <div className="w-5 h-5 self-end rounded bg-zinc-700 border border-black rotate-45" />
            </div>
        </motion.article>
    );

    if (game.available && game.href) {
        return <Link href={game.href} className="block outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded-2xl">{content}</Link>;
    }

    return content;
}

export default function Home() {
    useEffect(() => {
        arcadeAudio.unlock();
        arcadeAudio.startAmbient("lobby");
        return () => arcadeAudio.stopAmbient();
    }, []);

    return (
        <div className="arcade-bg min-h-dvh w-full overflow-x-hidden text-white relative">
            <div className="arcade-stars pointer-events-none" />
            <div className="arcade-grid-floor pointer-events-none" />
            <div className="arcade-scanlines pointer-events-none" />

            <div className="relative z-10 mx-auto flex min-h-dvh max-w-6xl flex-col px-4 py-8 sm:px-8 sm:py-12">
                {/* Cabecera */}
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
                        Elige tu máquina. Cartas, naves y clásicos retro en un solo sitio.
                    </p>
                    <motion.div
                        animate={{ opacity: [0.4, 1, 0.4] }}
                        transition={{ repeat: Infinity, duration: 2.2 }}
                        className="mt-6 inline-block rounded-full border border-yellow-400/40 bg-yellow-400/10 px-5 py-2"
                    >
                        <span className="text-xs sm:text-sm font-bold text-yellow-300 tracking-[0.2em] uppercase">
                            Insert coin — free play
                        </span>
                    </motion.div>
                </motion.header>

                {/* Máquinas */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-8 sm:gap-10 flex-1 items-start justify-items-center w-full max-w-6xl mx-auto">
                    {GAMES.map((game, i) => (
                        <div key={game.id} className="w-full max-w-sm">
                            <ArcadeCabinet game={game} index={i} />
                        </div>
                    ))}

                    {/* Placeholder futuros juegos */}
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ delay: 0.5 }}
                        className="w-full max-w-sm flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-violet-500/25 bg-violet-950/20 min-h-[280px] p-6 text-center"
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
