export type Direction = "up" | "down" | "left" | "right";

export type GhostMode = "scatter" | "chase" | "frightened" | "eaten";

export type GamePhase = "idle" | "ready" | "playing" | "dying" | "levelclear" | "gameover" | "paused";

export type Tile = 0 | 1 | 2 | 3 | 4;

export interface Vec2 {
    x: number;
    y: number;
}

export interface Movable {
    x: number;
    y: number;
    dir: Direction;
    nextDir: Direction;
    speed: number;
    /** false hasta la primera pulsación de tecla */
    active: boolean;
}

export interface Ghost extends Movable {
    id: number;
    name: string;
    color: string;
    eyesColor: string;
    mode: GhostMode;
    scatterTarget: Vec2;
    inHouse: boolean;
    releaseTimer: number;
}

export interface PacmanState {
    maze: Tile[][];
    dots: boolean[][];
    pacman: Movable;
    ghosts: Ghost[];
    score: number;
    lives: number;
    level: number;
    phase: GamePhase;
    powerTimer: number;
    frightTimer: number;
    globalMode: "scatter" | "chase";
    globalModeTimer: number;
    dotsRemaining: number;
    phaseTimer: number;
    mouthAngle: number;
    dotsEaten: number;
    ghostsEatenChain: number;
    soundEvents: string[];
}

export interface SessionState {
    sessionId: number | null;
    highScore: number;
    score: number;
    level: number;
    lives: number;
    finished: boolean;
}
