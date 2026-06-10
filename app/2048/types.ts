export type Direction = "up" | "down" | "left" | "right";

export type GamePhase = "ready" | "playing" | "won" | "gameover";

export interface Game2048State {
    width: number;
    height: number;
    grid: number[][];
    score: number;
    bestTile: number;
    moves: number;
    phase: GamePhase;
    keepPlaying: boolean;
    soundEvents: string[];
}

export interface SessionState {
    sessionId: number | null;
    highScore: number;
    score: number;
    bestTile: number;
    finished: boolean;
}
