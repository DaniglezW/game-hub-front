export type Direction = "up" | "down" | "left" | "right";

export type GamePhase = "ready" | "playing" | "gameover";

export interface Point {
    x: number;
    y: number;
}

export interface SnakeState {
    cols: number;
    rows: number;
    snake: Point[];
    direction: Direction;
    nextDirection: Direction;
    food: Point;
    score: number;
    foodEaten: number;
    moveInterval: number;
    moveAccumulator: number;
    phase: GamePhase;
    phaseTimer: number;
    soundEvents: string[];
}

export interface SessionState {
    sessionId: number | null;
    highScore: number;
    score: number;
    length: number;
    finished: boolean;
}
