import type { Bullet, GameInput, InvadersState, Player, PowerUp, PowerUpType, Shield } from "./types";

export const READY_TIME = 1200;
export const DEATH_TIME = 1600;
export const WAVE_CLEAR_TIME = 1400;

export const INVADER_ROWS = 5;
export const INVADER_COLS = 11;
export const INVADER_W = 26;
export const INVADER_H = 20;
export const INVADER_GAP = 10;

const ROW_POINTS = [30, 20, 20, 10, 10];
const ROW_COLORS = ["#e879f9", "#22d3ee", "#4ade80", "#fde047", "#fde047"];

const PLAYER_SPEED = 300;
const PLAYER_W = 42;
const PLAYER_H = 18;
const BULLET_SPEED = 420;
const ENEMY_BULLET_SPEED = 260;
const SHOOT_COOLDOWN = 380;
const SHIELD_CELL = 4;
const SHIELD_COLS = 14;
const SHIELD_ROWS = 8;

const POWERUP_FALL = 95;
const POWERUP_DROP_CHANCE = 0.14;
const RAPID_DURATION = 9000;
const SPREAD_DURATION = 10000;

const POWERUP_COLORS: Record<PowerUpType, string> = {
    rapid: "#38bdf8",
    spread: "#facc15",
    shield: "#4ade80",
    life: "#fb7185",
};

const POWERUP_LABELS: Record<PowerUpType, string> = {
    rapid: "R",
    spread: "S",
    shield: "D",
    life: "+",
};

function pushSound(state: InvadersState, event: string) {
    state.soundEvents.push(event);
}

function clamp(v: number, min: number, max: number) {
    return Math.max(min, Math.min(max, v));
}

function createAliveGrid(): boolean[][] {
    return Array.from({ length: INVADER_ROWS }, () => Array(INVADER_COLS).fill(true));
}

function createShield(x: number, y: number): Shield {
    const cells = Array.from({ length: SHIELD_ROWS }, () => Array(SHIELD_COLS).fill(true));
    return { x, y, cells };
}

function createShields(width: number, height: number): Shield[] {
    const y = height - 120;
    const spacing = width / 5;
    return [0, 1, 2, 3].map((i) => createShield(spacing * (i + 0.65) - (SHIELD_COLS * SHIELD_CELL) / 2, y));
}

function countAlive(alive: boolean[][]) {
    let n = 0;
    for (let r = 0; r < INVADER_ROWS; r++) {
        for (let c = 0; c < INVADER_COLS; c++) {
            if (alive[r][c]) n++;
        }
    }
    return n;
}

function invaderPos(state: InvadersState, row: number, col: number) {
    return {
        x: state.formationX + col * (INVADER_W + INVADER_GAP),
        y: state.formationY + row * (INVADER_H + INVADER_GAP),
    };
}

function formationBounds(state: InvadersState) {
    let minCol = INVADER_COLS;
    let maxCol = -1;
    let maxRow = -1;

    for (let r = 0; r < INVADER_ROWS; r++) {
        for (let c = 0; c < INVADER_COLS; c++) {
            if (!state.alive[r][c]) continue;
            minCol = Math.min(minCol, c);
            maxCol = Math.max(maxCol, c);
            maxRow = Math.max(maxRow, r);
        }
    }

    if (maxCol < 0) return null;

    const left = state.formationX + minCol * (INVADER_W + INVADER_GAP);
    const right = state.formationX + maxCol * (INVADER_W + INVADER_GAP) + INVADER_W;
    const bottom = state.formationY + maxRow * (INVADER_H + INVADER_GAP) + INVADER_H;
    return { left, right, bottom, minCol, maxCol, maxRow };
}

function resetFormation(state: InvadersState) {
    state.alive = createAliveGrid();
    state.formationX = Math.max(24, (state.width - INVADER_COLS * (INVADER_W + INVADER_GAP)) / 2);
    state.formationY = 48 + Math.min(state.wave * 4, 40);
    state.formationDir = 1;
    state.moveTimer = 0;
    state.enemyShootTimer = 800;
    state.bullets = [];
    state.powerUps = [];
    state.shields = createShields(state.width, state.height);
}

function createPlayer(width: number, height: number): Player {
    return {
        x: width / 2,
        y: height - 44,
        width: PLAYER_W,
        height: PLAYER_H,
        invulnTimer: 0,
        rapidTimer: 0,
        spreadTimer: 0,
    };
}

function randomPowerUpType(): PowerUpType {
    const roll = Math.random();
    if (roll < 0.05) return "life";
    if (roll < 0.35) return "rapid";
    if (roll < 0.65) return "spread";
    return "shield";
}

function spawnPowerUp(state: InvadersState, x: number, y: number) {
    state.powerUps.push({
        x,
        y,
        vy: POWERUP_FALL,
        type: randomPowerUpType(),
        active: true,
    });
}

function repairShields(shields: Shield[]) {
    for (const shield of shields) {
        for (let r = 0; r < SHIELD_ROWS; r++) {
            for (let c = 0; c < SHIELD_COLS; c++) {
                if (Math.random() < 0.55) shield.cells[r][c] = true;
            }
        }
    }
}

function applyPowerUp(state: InvadersState, type: PowerUpType) {
    switch (type) {
        case "rapid":
            state.player.rapidTimer = RAPID_DURATION;
            break;
        case "spread":
            state.player.spreadTimer = SPREAD_DURATION;
            break;
        case "shield":
            repairShields(state.shields);
            break;
        case "life":
            state.lives++;
            break;
    }
    pushSound(state, "powerup");
}

function pickupPowerUps(state: InvadersState) {
    const p = state.player;
    for (const powerUp of state.powerUps) {
        if (!powerUp.active) continue;
        if (
            powerUp.x >= p.x - p.width / 2 - 10 &&
            powerUp.x <= p.x + p.width / 2 + 10 &&
            powerUp.y >= p.y - p.height / 2 - 8 &&
            powerUp.y <= p.y + p.height / 2 + 8
        ) {
            powerUp.active = false;
            applyPowerUp(state, powerUp.type);
        }
    }
    state.powerUps = state.powerUps.filter((pu) => pu.active);
}

function updatePowerUps(state: InvadersState, dt: number) {
    for (const powerUp of state.powerUps) {
        if (!powerUp.active) continue;
        powerUp.y += powerUp.vy * (dt / 1000);
        if (powerUp.y > state.height + 20) powerUp.active = false;
    }
    state.powerUps = state.powerUps.filter((pu) => pu.active);
}

export function createGameState(width: number, height: number, wave = 1, lives = 3): InvadersState {
    const state: InvadersState = {
        width,
        height,
        player: createPlayer(width, height),
        alive: createAliveGrid(),
        formationX: 40,
        formationY: 48,
        formationDir: 1,
        moveTimer: 0,
        enemyShootTimer: 800,
        bullets: [],
        shields: createShields(width, height),
        score: 0,
        lives,
        wave,
        phase: "ready",
        phaseTimer: READY_TIME,
        invadersDestroyed: 0,
        playerShootCooldown: 0,
        powerUps: [],
        soundEvents: [],
    };
    resetFormation(state);
    return state;
}

function moveInterval(state: InvadersState) {
    const alive = countAlive(state.alive);
    const base = 620 - state.wave * 25;
    const speedup = ((INVADER_ROWS * INVADER_COLS - alive) / (INVADER_ROWS * INVADER_COLS)) * 380;
    return Math.max(80, base - speedup);
}

function updateFormation(state: InvadersState, dt: number) {
    state.moveTimer += dt;
    const interval = moveInterval(state);
    if (state.moveTimer < interval) return;
    state.moveTimer -= interval;

    const bounds = formationBounds(state);
    if (!bounds) return;

    const step = 6;
    const margin = 16;
    let nextX = state.formationX + state.formationDir * step;

    if (bounds.left + state.formationDir * step < margin || bounds.right + state.formationDir * step > state.width - margin) {
        state.formationDir = state.formationDir === 1 ? -1 : 1;
        state.formationY += 14;
    } else {
        state.formationX = nextX;
    }

    const after = formationBounds(state);
    if (after && after.bottom >= state.player.y - 8) {
        state.phase = "gameover";
    }
}

function spawnPlayerBullet(state: InvadersState) {
    const cooldown = state.player.rapidTimer > 0 ? SHOOT_COOLDOWN * 0.38 : SHOOT_COOLDOWN;
    if (state.playerShootCooldown > 0) return;
    const friendlyCount = state.bullets.filter((b) => b.active && b.friendly).length;
    const maxFriendly = state.player.spreadTimer > 0 ? 3 : 1;
    if (friendlyCount >= maxFriendly) return;

    const baseY = state.player.y - state.player.height / 2 - 4;
    const baseX = state.player.x;

    if (state.player.spreadTimer > 0) {
        const spreads = [-18, 0, 18];
        for (const offset of spreads) {
            state.bullets.push({
                x: baseX + offset,
                y: baseY,
                vy: -BULLET_SPEED,
                vx: offset * 2.2,
                friendly: true,
                active: true,
            });
        }
    } else {
        state.bullets.push({
            x: baseX,
            y: baseY,
            vy: -BULLET_SPEED,
            vx: 0,
            friendly: true,
            active: true,
        });
    }

    state.playerShootCooldown = cooldown;
    pushSound(state, "pew:1");
}

function spawnEnemyBullet(state: InvadersState) {
    const colsWithInvaders: number[] = [];
    for (let c = 0; c < INVADER_COLS; c++) {
        for (let r = INVADER_ROWS - 1; r >= 0; r--) {
            if (state.alive[r][c]) {
                colsWithInvaders.push(c);
                break;
            }
        }
    }
    if (colsWithInvaders.length === 0) return;

    const col = colsWithInvaders[Math.floor(Math.random() * colsWithInvaders.length)];
    let row = INVADER_ROWS - 1;
    for (; row >= 0; row--) {
        if (state.alive[row][col]) break;
    }

    const pos = invaderPos(state, row, col);
    state.bullets.push({
        x: pos.x + INVADER_W / 2,
        y: pos.y + INVADER_H,
        vy: ENEMY_BULLET_SPEED + state.wave * 12,
        friendly: false,
        active: true,
    });
    pushSound(state, "pew:2");
}

function hitShield(shields: Shield[], x: number, y: number): boolean {
    for (const shield of shields) {
        const col = Math.floor((x - shield.x) / SHIELD_CELL);
        const row = Math.floor((y - shield.y) / SHIELD_CELL);
        if (row < 0 || col < 0 || row >= SHIELD_ROWS || col >= SHIELD_COLS) continue;
        if (!shield.cells[row][col]) continue;
        shield.cells[row][col] = false;
        return true;
    }
    return false;
}

function bulletHitsInvader(state: InvadersState, b: Bullet): boolean {
    for (let r = 0; r < INVADER_ROWS; r++) {
        for (let c = 0; c < INVADER_COLS; c++) {
            if (!state.alive[r][c]) continue;
            const pos = invaderPos(state, r, c);
            if (b.x >= pos.x && b.x <= pos.x + INVADER_W && b.y >= pos.y && b.y <= pos.y + INVADER_H) {
                state.alive[r][c] = false;
                state.score += ROW_POINTS[r];
                state.invadersDestroyed++;
                pushSound(state, "explosion");
                if (Math.random() < POWERUP_DROP_CHANCE) {
                    spawnPowerUp(state, pos.x + INVADER_W / 2, pos.y + INVADER_H / 2);
                }
                return true;
            }
        }
    }
    return false;
}

function bulletHitsPlayer(state: InvadersState, b: Bullet): boolean {
    if (state.player.invulnTimer > 0) return false;
    const p = state.player;
    return b.x >= p.x - p.width / 2 && b.x <= p.x + p.width / 2 && b.y >= p.y - p.height / 2 && b.y <= p.y + p.height / 2;
}

function updateBullets(state: InvadersState, dt: number) {
    for (const b of state.bullets) {
        if (!b.active) continue;
        b.y += b.vy * (dt / 1000);
        if (b.vx) b.x += b.vx * (dt / 1000);

        if (b.y < -10 || b.y > state.height + 10) {
            b.active = false;
            continue;
        }

        if (hitShield(state.shields, b.x, b.y)) {
            b.active = false;
            continue;
        }

        if (b.friendly) {
            if (bulletHitsInvader(state, b)) {
                b.active = false;
            }
        } else if (bulletHitsPlayer(state, b)) {
            b.active = false;
            killPlayer(state);
        }
    }

    state.bullets = state.bullets.filter((b) => b.active);

    if (countAlive(state.alive) === 0 && state.phase === "playing") {
        state.phase = "waveclear";
        state.phaseTimer = WAVE_CLEAR_TIME;
        state.bullets = [];
    }
}

function killPlayer(state: InvadersState) {
    state.lives--;
    pushSound(state, "hit");
    state.phase = "dying";
    state.phaseTimer = DEATH_TIME;
    state.bullets = state.bullets.filter((b) => !b.friendly);
    if (state.lives <= 0) {
        state.phase = "gameover";
    }
}

function updateEnemyShooting(state: InvadersState, dt: number) {
    state.enemyShootTimer -= dt;
    if (state.enemyShootTimer > 0) return;

    const alive = countAlive(state.alive);
    if (alive === 0) return;

    const maxEnemyBullets = 3;
    const enemyBullets = state.bullets.filter((b) => b.active && !b.friendly).length;
    if (enemyBullets < maxEnemyBullets) {
        spawnEnemyBullet(state);
    }

    state.enemyShootTimer = 900 - Math.min(500, state.wave * 40 + (INVADER_ROWS * INVADER_COLS - alive) * 6);
}

function tickPlaying(state: InvadersState, dt: number, input: GameInput) {
    state.playerShootCooldown = Math.max(0, state.playerShootCooldown - dt);
    state.player.invulnTimer = Math.max(0, state.player.invulnTimer - dt);
    state.player.rapidTimer = Math.max(0, state.player.rapidTimer - dt);
    state.player.spreadTimer = Math.max(0, state.player.spreadTimer - dt);

    let vx = 0;
    if (input.left) vx -= PLAYER_SPEED;
    if (input.right) vx += PLAYER_SPEED;
    state.player.x += vx * (dt / 1000);
    state.player.x = clamp(state.player.x, PLAYER_W / 2 + 8, state.width - PLAYER_W / 2 - 8);

    if (input.shoot) spawnPlayerBullet(state);

    updateFormation(state, dt);
    updateEnemyShooting(state, dt);
    updatePowerUps(state, dt);
    pickupPowerUps(state);
    updateBullets(state, dt);
}

export function updateGame(state: InvadersState, dt: number, input: GameInput): InvadersState {
    if (state.phase === "gameover") return state;

    if (state.phase === "ready") {
        state.phaseTimer -= dt;
        if (state.phaseTimer <= 0) state.phase = "playing";
        return state;
    }

    if (state.phase === "dying") {
        state.phaseTimer -= dt;
        if (state.phaseTimer <= 0 && state.lives > 0) {
            state.player = createPlayer(state.width, state.height);
            state.player.invulnTimer = 2200;
            state.phase = "playing";
            state.bullets = state.bullets.filter((b) => b.friendly);
        }
        return state;
    }

    if (state.phase === "waveclear") {
        state.phaseTimer -= dt;
        if (state.phaseTimer <= 0) {
            state.wave++;
            resetFormation(state);
            state.player.x = state.width / 2;
            state.phase = "ready";
            state.phaseTimer = READY_TIME;
        }
        return state;
    }

    tickPlaying(state, dt, input);
    return state;
}

function drawInvader(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, tick: number) {
    const wobble = Math.sin(tick * 0.008 + x * 0.01) > 0 ? 1 : -1;
    ctx.fillStyle = color;
    ctx.fillRect(x + 4, y + 6, INVADER_W - 8, INVADER_H - 10);
    ctx.fillRect(x + 2, y + 2, 6, 4);
    ctx.fillRect(x + INVADER_W - 8, y + 2, 6, 4);
    ctx.fillRect(x + (wobble > 0 ? 2 : 6), y + INVADER_H - 6, 6, 4);
    ctx.fillRect(x + (wobble > 0 ? INVADER_W - 8 : INVADER_W - 12), y + INVADER_H - 6, 6, 4);
}

function drawShield(ctx: CanvasRenderingContext2D, shield: Shield) {
    ctx.fillStyle = "#4ade80";
    for (let r = 0; r < SHIELD_ROWS; r++) {
        for (let c = 0; c < SHIELD_COLS; c++) {
            if (!shield.cells[r][c]) continue;
            ctx.fillRect(shield.x + c * SHIELD_CELL, shield.y + r * SHIELD_CELL, SHIELD_CELL - 1, SHIELD_CELL - 1);
        }
    }
}

function drawPowerUp(ctx: CanvasRenderingContext2D, powerUp: PowerUp, tick: number) {
    const pulse = 1 + Math.sin(tick * 0.012) * 0.12;
    const size = 14 * pulse;
    ctx.fillStyle = POWERUP_COLORS[powerUp.type];
    ctx.beginPath();
    ctx.arc(powerUp.x, powerUp.y, size / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 9px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(POWERUP_LABELS[powerUp.type], powerUp.x, powerUp.y + 0.5);
}

function drawActivePowerUps(ctx: CanvasRenderingContext2D, state: InvadersState) {
    const p = state.player;
    let x = 12;
    const y = state.height - 14;
    ctx.font = "10px monospace";
    ctx.textAlign = "left";

    if (p.rapidTimer > 0) {
        ctx.fillStyle = POWERUP_COLORS.rapid;
        ctx.fillText(`RAPIDO ${Math.ceil(p.rapidTimer / 1000)}s`, x, y);
        x += 78;
    }
    if (p.spreadTimer > 0) {
        ctx.fillStyle = POWERUP_COLORS.spread;
        ctx.fillText(`TRIPLE ${Math.ceil(p.spreadTimer / 1000)}s`, x, y);
    }
}

export function drawGame(ctx: CanvasRenderingContext2D, state: InvadersState, tick = 0) {
    ctx.fillStyle = "#020617";
    ctx.fillRect(0, 0, state.width, state.height);

    for (let i = 0; i < 40; i++) {
        ctx.fillStyle = `rgba(255,255,255,${0.08 + (i % 5) * 0.03})`;
        ctx.fillRect((i * 97) % state.width, (i * 53) % state.height, 2, 2);
    }

    for (const shield of state.shields) drawShield(ctx, shield);

    for (const powerUp of state.powerUps) {
        if (powerUp.active) drawPowerUp(ctx, powerUp, tick);
    }

    for (let r = 0; r < INVADER_ROWS; r++) {
        for (let c = 0; c < INVADER_COLS; c++) {
            if (!state.alive[r][c]) continue;
            const pos = invaderPos(state, r, c);
            drawInvader(ctx, pos.x, pos.y, ROW_COLORS[r], tick + c * 20);
        }
    }

    for (const b of state.bullets) {
        if (!b.active) continue;
        ctx.fillStyle = b.friendly ? "#facc15" : "#f87171";
        ctx.fillRect(b.x - 2, b.y - 6, 4, 10);
    }

    if (state.phase !== "dying" || Math.floor(tick / 120) % 2 === 0) {
        const p = state.player;
        const blink = state.player.invulnTimer > 0 && Math.floor(tick / 80) % 2 === 0;
        if (!blink) {
            ctx.fillStyle = p.spreadTimer > 0 ? "#fde047" : p.rapidTimer > 0 ? "#67e8f9" : "#38bdf8";
            ctx.fillRect(p.x - p.width / 2, p.y - p.height / 2, p.width, p.height);
            ctx.fillRect(p.x - 4, p.y - p.height / 2 - 8, 8, 8);
        }
    }

    if (state.phase === "playing") drawActivePowerUps(ctx, state);

    if (state.phase === "ready" || state.phase === "waveclear") {
        ctx.fillStyle = "rgba(0,0,0,0.45)";
        ctx.fillRect(0, 0, state.width, state.height);
        ctx.textAlign = "center";
        ctx.font = "bold 22px monospace";
        ctx.fillStyle = "#e879f9";
        if (state.phase === "waveclear") {
            ctx.fillText(`OLEADA ${state.wave} COMPLETA`, state.width / 2, state.height / 2);
        } else {
            ctx.fillText(`OLEADA ${state.wave}`, state.width / 2, state.height / 2 - 8);
            ctx.fillStyle = "rgba(255,255,255,0.55)";
            ctx.font = "12px monospace";
            ctx.fillText("← → mover · Espacio disparar", state.width / 2, state.height / 2 + 16);
            ctx.fillText("Power-ups: R rapido · S triple · D escudo · + vida", state.width / 2, state.height / 2 + 34);
        }
    }
}
