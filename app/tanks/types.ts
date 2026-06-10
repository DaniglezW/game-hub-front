export type GameMode = "ai" | "two";

export type GamePhase = "ready" | "playing" | "roundend" | "gameover";

export type Dir = 0 | 1 | 2 | 3;

export type Tile = 0 | 1 | 2;

export type PowerUpType = "speed" | "rapid" | "shield";

export interface TankInput {
    p1Up: boolean;
    p1Down: boolean;
    p1Left: boolean;
    p1Right: boolean;
    p1Shoot: boolean;
    p2Up: boolean;
    p2Down: boolean;
    p2Left: boolean;
    p2Right: boolean;
    p2Shoot: boolean;
}

export interface Tank {
    x: number;
    y: number;
    dir: Dir;
    alive: boolean;
    shootCooldown: number;
    speedBoostTimer: number;
    rapidFireTimer: number;
    shieldTimer: number;
}

export interface Bullet {
    x: number;
    y: number;
    vx: number;
    vy: number;
    owner: 1 | 2;
    bounces: number;
    active: boolean;
    safeOwner: boolean;
}

export interface PowerUp {
    col: number;
    row: number;
    type: PowerUpType;
    active: boolean;
    respawnTimer: number;
}

export interface TankState {
    width: number;
    height: number;
    cols: number;
    rows: number;
    cell: number;
    offsetX: number;
    offsetY: number;
    tiles: Uint8Array;
    baseTiles: Uint8Array;
    p1: Tank;
    p2: Tank;
    bullets: Bullet[];
    powerUps: PowerUp[];
    scoreLeft: number;
    scoreRight: number;
    mode: GameMode;
    phase: GamePhase;
    phaseTimer: number;
    winTarget: number;
    roundWinner: "left" | "right" | "draw" | null;
    aiThinkTimer: number;
    aiMoveDir: Dir | null;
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
