export type AsteroidSize = "large" | "medium" | "small";

export type GamePhase = "ready" | "playing" | "dying" | "gameover";

export interface Ship {
    x: number;
    y: number;
    vx: number;
    vy: number;
    angle: number;
    invulnTimer: number;
}

export interface Asteroid {
    id: number;
    x: number;
    y: number;
    vx: number;
    vy: number;
    radius: number;
    size: AsteroidSize;
    seed: number;
}

export interface Bullet {
    x: number;
    y: number;
    vx: number;
    vy: number;
    life: number;
}

export interface GameInput {
    rotateLeft: boolean;
    rotateRight: boolean;
    thrust: boolean;
    shoot: boolean;
}

export interface AsteroidsState {
    width: number;
    height: number;
    ship: Ship;
    asteroids: Asteroid[];
    bullets: Bullet[];
    score: number;
    lives: number;
    wave: number;
    phase: GamePhase;
    phaseTimer: number;
    asteroidsDestroyed: number;
    nextAsteroidId: number;
    shootCooldown: number;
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
