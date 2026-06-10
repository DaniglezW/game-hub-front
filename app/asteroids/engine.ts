import type { Asteroid, AsteroidSize, AsteroidsState, GameInput, Ship } from "./types";

export const READY_TIME = 1200;
export const DEATH_TIME = 1800;

const ROT_SPEED = 4.8;
const THRUST = 280;
const MAX_SPEED = 420;
const FRICTION = 0.992;
const BULLET_SPEED = 520;
const BULLET_LIFE = 900;
const SHOOT_COOLDOWN = 220;

const SIZE_RADIUS: Record<AsteroidSize, number> = {
    large: 42,
    medium: 26,
    small: 14,
};

const SIZE_SCORE: Record<AsteroidSize, number> = {
    large: 20,
    medium: 50,
    small: 100,
};

const WAVE_ASTEROIDS = (wave: number) => 3 + Math.min(wave, 8);

function pushSound(state: AsteroidsState, event: string) {
    state.soundEvents.push(event);
}

function rand(min: number, max: number) {
    return min + Math.random() * (max - min);
}

function wrap(value: number, max: number) {
    if (value < 0) return value + max;
    if (value >= max) return value - max;
    return value;
}

function wrapEntity(x: number, y: number, w: number, h: number) {
    return { x: wrap(x, w), y: wrap(y, h) };
}

function distSq(ax: number, ay: number, bx: number, by: number) {
    return (ax - bx) ** 2 + (ay - by) ** 2;
}

function createShip(w: number, h: number): Ship {
    return {
        x: w / 2,
        y: h / 2,
        vx: 0,
        vy: 0,
        angle: -Math.PI / 2,
        invulnTimer: 0,
    };
}

function spawnAsteroid(
    id: number,
    w: number,
    h: number,
    size: AsteroidSize,
    x?: number,
    y?: number
): Asteroid {
    const edge = Math.floor(Math.random() * 4);
    let ax = x ?? rand(0, w);
    let ay = y ?? rand(0, h);

    if (x == null || y == null) {
        if (edge === 0) {
            ax = rand(0, w);
            ay = -SIZE_RADIUS[size];
        } else if (edge === 1) {
            ax = w + SIZE_RADIUS[size];
            ay = rand(0, h);
        } else if (edge === 2) {
            ax = rand(0, w);
            ay = h + SIZE_RADIUS[size];
        } else {
            ax = -SIZE_RADIUS[size];
            ay = rand(0, h);
        }
    }

    const speed = size === "large" ? rand(40, 90) : size === "medium" ? rand(55, 110) : rand(70, 130);
    const dir = rand(0, Math.PI * 2);

    return {
        id,
        x: ax,
        y: ay,
        vx: Math.cos(dir) * speed,
        vy: Math.sin(dir) * speed,
        radius: SIZE_RADIUS[size],
        size,
        seed: Math.random() * 1000,
    };
}

function splitAsteroid(asteroid: Asteroid, nextId: number): { pieces: Asteroid[]; nextId: number } {
    if (asteroid.size === "small") return { pieces: [], nextId };

    const nextSize: AsteroidSize = asteroid.size === "large" ? "medium" : "small";
    const pieces: Asteroid[] = [];
    let id = nextId;

    for (let i = 0; i < 2; i++) {
        const angle = Math.atan2(asteroid.vy, asteroid.vx) + (i === 0 ? -0.6 : 0.6);
        const speed = Math.hypot(asteroid.vx, asteroid.vy) * 1.1 + 20;
        pieces.push({
            id: id++,
            x: asteroid.x + Math.cos(angle) * 4,
            y: asteroid.y + Math.sin(angle) * 4,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            radius: SIZE_RADIUS[nextSize],
            size: nextSize,
            seed: Math.random() * 1000,
        });
    }

    return { pieces, nextId: id };
}

export function createGameState(width: number, height: number, wave = 1, lives = 3): AsteroidsState {
    let nextId = 1;
    const asteroids: Asteroid[] = [];
    const count = WAVE_ASTEROIDS(wave);

    for (let i = 0; i < count; i++) {
        let ax: number;
        let ay: number;
        do {
            ax = rand(width * 0.15, width * 0.85);
            ay = rand(height * 0.15, height * 0.85);
        } while (Math.hypot(ax - width / 2, ay - height / 2) < 120);

        asteroids.push(spawnAsteroid(nextId++, width, height, "large", ax, ay));
    }

    return {
        width,
        height,
        ship: createShip(width, height),
        asteroids,
        bullets: [],
        score: 0,
        lives,
        wave,
        phase: "ready",
        phaseTimer: READY_TIME,
        asteroidsDestroyed: 0,
        nextAsteroidId: nextId,
        shootCooldown: 0,
        soundEvents: [],
    };
}

function spawnWave(state: AsteroidsState) {
    const count = WAVE_ASTEROIDS(state.wave);
    for (let i = 0; i < count; i++) {
        state.asteroids.push(spawnAsteroid(state.nextAsteroidId++, state.width, state.height, "large"));
    }
}

function resetShip(state: AsteroidsState) {
    state.ship = createShip(state.width, state.height);
    state.ship.invulnTimer = 2000;
    state.bullets = [];
}

function shipForwardAngle(angle: number) {
    return angle - Math.PI / 2;
}

function shoot(state: AsteroidsState) {
    if (state.shootCooldown > 0) return;
    const { ship } = state;
    const dir = shipForwardAngle(ship.angle);
    state.bullets.push({
        x: ship.x + Math.cos(dir) * 18,
        y: ship.y + Math.sin(dir) * 18,
        vx: ship.vx + Math.cos(dir) * BULLET_SPEED,
        vy: ship.vy + Math.sin(dir) * BULLET_SPEED,
        life: BULLET_LIFE,
    });
    state.shootCooldown = SHOOT_COOLDOWN;
    pushSound(state, "pew:1");
}

export function updateGame(state: AsteroidsState, dt: number, input: GameInput): AsteroidsState {
    state.phaseTimer -= dt;
    state.shootCooldown = Math.max(0, state.shootCooldown - dt);

    if (state.phase === "ready") {
        if (state.phaseTimer <= 0) state.phase = "playing";
        return state;
    }

    if (state.phase === "dying") {
        if (state.phaseTimer <= 0) {
            state.lives--;
            if (state.lives <= 0) {
                state.phase = "gameover";
            } else {
                resetShip(state);
                state.phase = "ready";
                state.phaseTimer = READY_TIME;
            }
        }
        return state;
    }

    if (state.phase !== "playing") return state;

    const { ship, width, height } = state;

    if (input.rotateLeft) ship.angle -= ROT_SPEED * (dt / 1000);
    if (input.rotateRight) ship.angle += ROT_SPEED * (dt / 1000);

    const dir = shipForwardAngle(ship.angle);
    if (input.thrust) {
        ship.vx += Math.cos(dir) * THRUST * (dt / 1000);
        ship.vy += Math.sin(dir) * THRUST * (dt / 1000);
    }

    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > MAX_SPEED) {
        ship.vx = (ship.vx / speed) * MAX_SPEED;
        ship.vy = (ship.vy / speed) * MAX_SPEED;
    }

    ship.vx *= FRICTION;
    ship.vy *= FRICTION;
    ship.x += ship.vx * (dt / 1000);
    ship.y += ship.vy * (dt / 1000);
    const wrappedShip = wrapEntity(ship.x, ship.y, width, height);
    ship.x = wrappedShip.x;
    ship.y = wrappedShip.y;

    if (input.shoot) shoot(state);

    if (ship.invulnTimer > 0) ship.invulnTimer -= dt;

    state.bullets = state.bullets.filter((b) => {
        b.life -= dt;
        b.x += b.vx * (dt / 1000);
        b.y += b.vy * (dt / 1000);
        const w = wrapEntity(b.x, b.y, width, height);
        b.x = w.x;
        b.y = w.y;
        return b.life > 0;
    });

    for (const asteroid of state.asteroids) {
        asteroid.x += asteroid.vx * (dt / 1000);
        asteroid.y += asteroid.vy * (dt / 1000);
        const w = wrapEntity(asteroid.x, asteroid.y, width, height);
        asteroid.x = w.x;
        asteroid.y = w.y;
    }

    const hitBullets = new Set<number>();
    const hitAsteroids = new Set<number>();

    state.bullets.forEach((bullet, bi) => {
        state.asteroids.forEach((asteroid) => {
            if (hitAsteroids.has(asteroid.id)) return;
            const r = asteroid.radius + 4;
            if (distSq(bullet.x, bullet.y, asteroid.x, asteroid.y) <= r * r) {
                hitBullets.add(bi);
                hitAsteroids.add(asteroid.id);
            }
        });
    });

    if (hitAsteroids.size > 0) {
        const remaining: Asteroid[] = [];
        for (const asteroid of state.asteroids) {
            if (!hitAsteroids.has(asteroid.id)) {
                remaining.push(asteroid);
                continue;
            }
            state.score += SIZE_SCORE[asteroid.size];
            state.asteroidsDestroyed++;
            const split = splitAsteroid(asteroid, state.nextAsteroidId);
            state.nextAsteroidId = split.nextId;
            remaining.push(...split.pieces);
        }
        state.asteroids = remaining;
        state.bullets = state.bullets.filter((_, i) => !hitBullets.has(i));
        pushSound(state, "explosion");
    }

    if (ship.invulnTimer <= 0) {
        for (const asteroid of state.asteroids) {
            const r = asteroid.radius + 12;
            if (distSq(ship.x, ship.y, asteroid.x, asteroid.y) <= r * r) {
                state.phase = "dying";
                state.phaseTimer = DEATH_TIME;
                pushSound(state, "hit");
                return state;
            }
        }
    }

    if (state.asteroids.length === 0) {
        state.wave++;
        state.phase = "ready";
        state.phaseTimer = READY_TIME;
        spawnWave(state);
        resetShip(state);
    }

    return state;
}

function drawAsteroid(ctx: CanvasRenderingContext2D, a: Asteroid) {
    const verts = 10;
    ctx.beginPath();
    for (let i = 0; i < verts; i++) {
        const angle = (i / verts) * Math.PI * 2;
        const wobble = 0.78 + Math.sin(a.seed + i * 1.7) * 0.22;
        const r = a.radius * wobble;
        const x = a.x + Math.cos(angle) * r;
        const y = a.y + Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 2;
    ctx.stroke();
}

function drawShip(ctx: CanvasRenderingContext2D, ship: Ship, blink: boolean) {
    if (!blink) return;

    ctx.save();
    ctx.translate(ship.x, ship.y);
    ctx.rotate(ship.angle);
    ctx.beginPath();
    ctx.moveTo(0, -16);
    ctx.lineTo(-11, 12);
    ctx.lineTo(0, 8);
    ctx.lineTo(11, 12);
    ctx.closePath();
    ctx.strokeStyle = "#fff";
    ctx.fillStyle = "#94a3b8";
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
}

export function drawGame(ctx: CanvasRenderingContext2D, state: AsteroidsState) {
    const { width, height, ship } = state;

    ctx.fillStyle = "#020617";
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = "rgba(56,189,248,0.08)";
    ctx.lineWidth = 1;
    for (let x = 0; x < width; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
    }
    for (let y = 0; y < height; y += 40) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
    }

    for (const a of state.asteroids) drawAsteroid(ctx, a);

    ctx.fillStyle = "#fef08a";
    for (const b of state.bullets) {
        ctx.beginPath();
        ctx.arc(b.x, b.y, 2.5, 0, Math.PI * 2);
        ctx.fill();
    }

    const blink = ship.invulnTimer <= 0 || Math.floor(Date.now() / 120) % 2 === 0;
    drawShip(ctx, ship, blink);

    if (state.phase === "ready" && state.phaseTimer > 0) {
        ctx.fillStyle = "#38bdf8";
        ctx.font = "bold 28px monospace";
        ctx.textAlign = "center";
        ctx.fillText(state.wave > 1 ? `WAVE ${state.wave}` : "READY!", width / 2, height / 2);
    }
}
