"use client";

import { useEffect, useState } from "react";

/** Pasa a true si `active` sigue siendo true tras `delayMs`. */
export function useDelayedFlag(active: boolean, delayMs = 4000): boolean {
    const [delayed, setDelayed] = useState(false);

    useEffect(() => {
        if (!active) {
            setDelayed(false);
            return;
        }

        const id = window.setTimeout(() => setDelayed(true), delayMs);
        return () => window.clearTimeout(id);
    }, [active, delayMs]);

    return delayed;
}
