export type GamePhase = "ready" | "playing" | "gameover";

export type PlatformKind = "normal" | "moving" | "spring";

export interface Platform {
    x: number;
    alt: number;
    w: number;
    kind: PlatformKind;
    vx: number;
}

export interface SkyJumpState {
    width: number;
    height: number;
    worldW: number;
    player: {
        x: number;
        alt: number;
        vx: number;
        vy: number;
        w: number;
        h: number;
    };
    platforms: Platform[];
    cameraAlt: number;
    score: number;
    maxHeight: number;
    platformsJumped: number;
    nextSpawnAlt: number;
    phase: GamePhase;
    phaseTimer: number;
    moveInput: number;
    soundEvents: string[];
}

export interface SessionState {
    sessionId: number | null;
    highScore: number;
    score: number;
    maxHeight: number;
    finished: boolean;
}
