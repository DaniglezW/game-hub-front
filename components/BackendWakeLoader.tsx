"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { waitForBackend } from "@/lib/backend-ready";
import { useDelayedFlag } from "@/hooks/useDelayedFlag";

const SESSION_KEY = "game-hub-backend-ready";

/**
 * Al abrir la app, despierta el backend (free-tier) y muestra un loader
 * hasta que /health responda. Si tarda, avisa de que puede demorar unos minutos.
 */
export function BackendWakeLoader() {
    const [mounted, setMounted] = useState(false);
    const [waiting, setWaiting] = useState(false);
    const showSlowMessage = useDelayedFlag(waiting, 4500);

    useEffect(() => {
        setMounted(true);

        if (typeof window === "undefined") return;
        if (sessionStorage.getItem(SESSION_KEY) === "1") return;

        const controller = new AbortController();
        setWaiting(true);

        waitForBackend(controller.signal).then((ok) => {
            if (controller.signal.aborted) return;
            if (ok) sessionStorage.setItem(SESSION_KEY, "1");
            setWaiting(false);
        });

        return () => controller.abort();
    }, []);

    if (!mounted) return null;

    return createPortal(
        <AnimatePresence>
            {waiting && (
                <motion.div
                    key="backend-wake"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.25 }}
                    className="fixed inset-0 z-[200] flex items-center justify-center bg-black/85 backdrop-blur-md p-6"
                    role="status"
                    aria-live="polite"
                    aria-busy="true"
                >
                    <div className="max-w-md w-full text-center rounded-2xl border border-cyan-400/30 bg-gradient-to-b from-[#120028] to-black px-8 py-10 shadow-[0_0_50px_rgba(34,211,238,0.12)]">
                        <div
                            className="mx-auto mb-6 h-12 w-12 rounded-full border-2 border-cyan-300/30 border-t-cyan-300 animate-spin"
                            aria-hidden
                        />
                        <p className="arcade-title text-cyan-300 text-xs sm:text-sm mb-3">
                            GAME HUB
                        </p>
                        <h2 className="text-xl sm:text-2xl font-bold text-white mb-3">
                            Conectando con el servidor…
                        </h2>
                        <p className="text-sm text-white/60 leading-relaxed">
                            Cargando datos del backend. Un momento, por favor.
                        </p>
                        <AnimatePresence>
                            {showSlowMessage && (
                                <motion.p
                                    initial={{ opacity: 0, y: 8 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0 }}
                                    className="mt-5 text-sm text-amber-200/90 leading-relaxed"
                                >
                                    El servidor puede estar despertando. Esto puede tardar
                                    unos minutos la primera vez; enseguida verás el salón
                                    arcade.
                                </motion.p>
                            )}
                        </AnimatePresence>
                    </div>
                </motion.div>
            )}
        </AnimatePresence>,
        document.body,
    );
}
