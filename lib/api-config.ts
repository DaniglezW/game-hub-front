const DEFAULT_API_ORIGIN = "http://localhost:8082";

export function getApiOrigin(): string {
    const configured = process.env.NEXT_PUBLIC_API_URL?.trim();
    if (!configured) return DEFAULT_API_ORIGIN;
    return configured.replace(/\/$/, "");
}

export function gameApiBase(path: string): string {
    const suffix = path.startsWith("/") ? path : `/${path}`;
    return `${getApiOrigin()}${suffix}`;
}
