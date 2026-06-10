export type GameMode = "ai" | "two";

export type GamePhase = "ready" | "playing" | "scored" | "gameover";

export interface Paddle {
    x: number;
    y: number;
    vy: number;
    width: number;
    height: number;
}

export interface Ball {
    x: number;
    y: number;
    vx: number;
    vy: number;
    radius: number;
}

export interface PongInput {
    p1Up: boolean;
    p1Down: boolean;
    p2Up: boolean;
    p2Down: boolean;
}

export interface PongState {
    width: number;
    height: number;
    left: Paddle;
    right: Paddle;
    ball: Ball;
    scoreLeft: number;
    scoreRight: number;
    mode: GameMode;
    phase: GamePhase;
    phaseTimer: number;
    winTarget: number;
    lastScorer: "left" | "right" | null;
    /** 1.0 al inicio; sube poco a poco durante la partida */
    speedFactor: number;
}

export interface SessionState {
    sessionId: number | null;
    highScore: number;
    score: number;
    opponentScore: number;
    gameMode: string;
    finished: boolean;
}
