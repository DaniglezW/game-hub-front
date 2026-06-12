"use client";

import { useEffect, useRef } from "react";
import { bindSwipeSurface, type SwipeDirection, type SwipeHandlers } from "@/lib/swipe-input";

export type GameSwipeHandlers = SwipeHandlers;

export function useGameSwipe(
    targetRef: React.RefObject<HTMLElement | null>,
    enabled: boolean,
    handlers: GameSwipeHandlers,
) {
    const handlersRef = useRef(handlers);
    handlersRef.current = handlers;

    useEffect(() => {
        const el = targetRef.current;
        if (!el || !enabled) return;

        el.style.touchAction = "none";

        return bindSwipeSurface(
            el,
            {
                onSwipe: (dir: SwipeDirection) => handlersRef.current.onSwipe(dir),
                onTap: () => handlersRef.current.onTap?.(),
            },
            () => enabled,
        );
    }, [targetRef, enabled]);
}
