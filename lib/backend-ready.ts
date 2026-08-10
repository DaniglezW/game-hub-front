import { getApiOrigin } from "@/lib/api-config";

const HEALTH_PATH = "/health";
const PING_TIMEOUT_MS = 12_000;
const RETRY_DELAY_MS = 2_000;
const MAX_ATTEMPTS = 40;

function sleep(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

async function pingOnce(signal?: AbortSignal): Promise<boolean> {
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    signal?.addEventListener("abort", onAbort, { once: true });

    const timeout = setTimeout(() => controller.abort(), PING_TIMEOUT_MS);

    try {
        const res = await fetch(`${getApiOrigin()}${HEALTH_PATH}`, {
            method: "GET",
            cache: "no-store",
            signal: controller.signal,
        });
        return res.ok;
    } catch {
        return false;
    } finally {
        clearTimeout(timeout);
        signal?.removeEventListener("abort", onAbort);
    }
}

/** Espera a que el backend responda en /health (útil con free-tier dormido). */
export async function waitForBackend(signal?: AbortSignal): Promise<boolean> {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
        if (signal?.aborted) return false;
        const ok = await pingOnce(signal);
        if (ok) return true;
        if (signal?.aborted) return false;
        await sleep(RETRY_DELAY_MS);
    }
    return false;
}
