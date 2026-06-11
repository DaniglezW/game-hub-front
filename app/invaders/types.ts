export type GamePhase = "ready" | "playing" | "dying" | "waveclear" | "gameover";

export type PowerUpType = "rapid" | "spread" | "shield" | "life";

export interface PowerUp {
    x: number;
    y: number;
    vy: number;
    type: PowerUpType;
    active: boolean;
}

export interface Player {
    x: number;
    y: number;
    width: number;
    height: number;
    invulnTimer: number;
    rapidTimer: number;
    spreadTimer: number;
}

export interface Bullet {
    x: number;
    y: number;
    vy: number;
    vx?: number;
    friendly: boolean;
    active: boolean;
}

export interface Shield {
    x: number;
    y: number;
    cells: boolean[][];
}

export interface GameInput {
    left: boolean;
    right: boolean;
    shoot: boolean;
}

export interface InvadersState {
    width: number;
    height: number;
    player: Player;
    alive: boolean[][];
    formationX: number;
    formationY: number;
    formationDir: 1 | -1;
    moveTimer: number;
    enemyShootTimer: number;
    bullets: Bullet[];
    shields: Shield[];
    score: number;
    lives: number;
    wave: number;
    phase: GamePhase;
    phaseTimer: number;
    invadersDestroyed: number;
    playerShootCooldown: number;
    powerUps: PowerUp[];
    soundEvents: string[];
}

export interface SessionState {
    sessionId: number | null;
    highScore: number;
    score: number;
    wave: number;
    lives: number;
    finished: boolean;
}
