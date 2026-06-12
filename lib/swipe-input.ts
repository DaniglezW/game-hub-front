export type SwipeDirection = "up" | "down" | "left" | "right";

const SWIPE_MIN_PX = 28;
const TAP_MAX_PX = 14;
const TAP_MAX_MS = 280;

export function getSwipeDirection(dx: number, dy: number, minDistance = SWIPE_MIN_PX): SwipeDirection | null {
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    if (Math.max(absX, absY) < minDistance) return null;
    if (absX > absY * 1.15) return dx > 0 ? "right" : "left";
    if (absY > absX * 1.15) return dy > 0 ? "down" : "up";
    return null;
}

export type KeyProfile = "arrows" | "wasd";

export function keyForDirection(dir: SwipeDirection, profile: KeyProfile): string {
    if (profile === "wasd") {
        if (dir === "up") return "KeyW";
        if (dir === "down") return "KeyS";
        if (dir === "left") return "KeyA";
        return "KeyD";
    }
    if (dir === "up") return "ArrowUp";
    if (dir === "down") return "ArrowDown";
    if (dir === "left") return "ArrowLeft";
    return "ArrowRight";
}

const HORIZONTAL_KEYS = ["ArrowLeft", "ArrowRight", "KeyA", "KeyD"] as const;
const VERTICAL_KEYS = ["ArrowUp", "ArrowDown", "KeyW", "KeyS"] as const;

export function clearHorizontalKeys(keys: Set<string>) {
    for (const code of HORIZONTAL_KEYS) keys.delete(code);
}

export function clearVerticalKeys(keys: Set<string>) {
    for (const code of VERTICAL_KEYS) keys.delete(code);
}

/** Mantiene pulsada una dirección horizontal o vertical hasta el siguiente swipe en ese eje. */
export function applyStickySwipe(keys: Set<string>, dir: SwipeDirection, profile: KeyProfile) {
    if (dir === "left" || dir === "right") {
        clearHorizontalKeys(keys);
    } else {
        clearVerticalKeys(keys);
    }
    keys.add(keyForDirection(dir, profile));
}

/** Simula una pulsación de tecla durante un frame de juego. */
export function pulseKey(keys: Set<string>, code: string) {
    keys.add(code);
    requestAnimationFrame(() => keys.delete(code));
}

export function pulseDirection(keys: Set<string>, dir: SwipeDirection, profile: KeyProfile) {
    pulseKey(keys, keyForDirection(dir, profile));
}

export type SwipeHandlers = {
    onSwipe: (dir: SwipeDirection) => void;
    onTap?: () => void;
};

export function bindSwipeSurface(
    element: HTMLElement,
    handlers: SwipeHandlers,
    isActive: () => boolean = () => true,
): () => void {
    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let tracking = false;

    const finish = (clientX: number, clientY: number, preventDefault: boolean) => {
        if (!tracking) return;
        tracking = false;

        const dx = clientX - startX;
        const dy = clientY - startY;
        const elapsed = Date.now() - startTime;
        const dir = getSwipeDirection(dx, dy);

        if (dir) {
            if (preventDefault) {
                handlers.onSwipe(dir);
            } else if (isActive()) {
                handlers.onSwipe(dir);
            }
            return;
        }

        if (Math.hypot(dx, dy) < TAP_MAX_PX && elapsed < TAP_MAX_MS && handlers.onTap && isActive()) {
            handlers.onTap();
        }
    };

    const onPointerDown = (e: PointerEvent) => {
        if (!isActive()) return;
        if (e.button !== 0) return;
        tracking = true;
        startX = e.clientX;
        startY = e.clientY;
        startTime = Date.now();
    };

    const onPointerUp = (e: PointerEvent) => {
        if (!tracking) return;
        finish(e.clientX, e.clientY, false);
    };

    const onPointerCancel = (e: PointerEvent) => {
        if (!tracking) return;
        finish(e.clientX, e.clientY, false);
    };

    element.addEventListener("pointerdown", onPointerDown, { passive: true });
    element.addEventListener("pointerup", onPointerUp);
    element.addEventListener("pointercancel", onPointerCancel);

    return () => {
        element.removeEventListener("pointerdown", onPointerDown);
        element.removeEventListener("pointerup", onPointerUp);
        element.removeEventListener("pointercancel", onPointerCancel);
    };
}
