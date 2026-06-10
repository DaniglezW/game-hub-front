export type GameMode = "ai" | "two";

export type GamePhase = "ready" | "playing" | "roundend" | "gameover";

export type Dir = 0 | 1 | 2 | 3;

export interface TronInput {
    p1Left: boolean;
    p1Right: boolean;
    p1Up: boolean;
    p1Down: boolean;
    p2Left: boolean;
    p2Right: boolean;
    p2Up: boolean;
    p2Down: boolean;
}

export interface Rider {
    x: number;
    y: number;
    dir: Dir;
    pendingDir: Dir | null;
    alive: boolean;
}

export interface TronState {
    width: number;
    height: number;
    cols: number;
    rows: number;
    cell: number;
    p1: Rider;
    p2: Rider;
    trail: Uint8Array;
    scoreLeft: number;
    scoreRight: number;
    mode: GameMode;
    phase: GamePhase;
    phaseTimer: number;
    moveTimer: number;
    winTarget: number;
    roundWinner: "left" | "right" | "draw" | null;
    soundEvents: string[];
}

export interface SessionState {
    sessionId: number | null;
    highScore: number;
    score: number;
    opponentScore: number;
    gameMode: string;
    finished: boolean;
}
