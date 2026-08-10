"use client";

import { motion, AnimatePresence } from "framer-motion";
import { useDelayedFlag } from "@/hooks/useDelayedFlag";

type Props = {
    active: boolean;
    /** ms antes de mostrar el aviso de cold start */
    delayMs?: number;
    className?: string;
};

/** Aviso bajo el botón de carga cuando el backend tarda en responder. */
export function ColdStartHint({ active, delayMs = 4000, className = "" }: Props) {
    const show = useDelayedFlag(active, delayMs);

    return (
        <AnimatePresence>
            {show && (
                <motion.p
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className={
                        className ||
                        "mt-4 text-xs sm:text-sm text-amber-200/90 leading-relaxed"
                    }
                >
                    El servidor puede estar despertando. Esto puede tardar unos minutos…
                </motion.p>
            )}
        </AnimatePresence>
    );
}
