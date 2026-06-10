import type { Bullet, Dir, GameMode, PowerUp, PowerUpType, Tank, TankInput, TankState, Tile } from "./types";

export const MAP_LAYOUT = [
    "#################",
    "#...............#",
    "#.BB...###...BB.#",
    "#.....#...#.....#",
    "#...............#",
    "#.###.......###.#",
    "#...............#",
    "#.###.......###.#",
    "#...............#",
    "#.....#...#.....#",
    "#.BB...###...BB.#",
    "#...............#",
    "#################",
];

export const WIN_TARGET = 5;
export const ROUND_DELAY = 1300;
export const READY_TIME = 900;
export const TANK_SPEED = 118;
export const BULLET_SPEED = 240;
export const SHOOT_COOLDOWN = 420;
export const TANK_RADIUS = 11;
export const BULLET_RADIUS = 4;
export const MAX_BOUNCES = 1;
export const POWERUP_DURATION = 8000;
export const POWERUP_RESPAWN = 12000;
export const POWERUP_COUNT = 3;

const POWERUP_TYPES: PowerUpType[] = ["speed", "rapid", "shield"];

/** Zonas de spawn de tanques — los power-ups no aparecen cerca */
const SPAWN_ZONES = [
    { col: 3, row: 1 },
    { col: 13, row: 11 },
];

const DIR_VEC: readonly [number, number][] = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
];

function pushSound(state: TankState, event: string) {
    state.soundEvents.push(event);
}

function parseMap(): { cols: number; rows: number; tiles: Uint8Array } {
    const cols = MAP_LAYOUT[0].length;
    const rows = MAP_LAYOUT.length;
    const tiles = new Uint8Array(cols * rows);
    for (let y = 0; y < rows; y++) {
        const row = MAP_LAYOUT[y];
        for (let x = 0; x < cols; x++) {
            const ch = x < row.length ? row[x] : "#";
            let tile: Tile = 0;
            if (ch === "#") tile = 2;
            else if (ch === "B") tile = 1;
            tiles[y * cols + x] = tile;
        }
    }
    return { cols, rows, tiles };
}

function randomPowerUpType(): PowerUpType {
    return POWERUP_TYPES[Math.floor(Math.random() * POWERUP_TYPES.length)];
}

function isNearSpawn(col: number, row: number) {
    return SPAWN_ZONES.some((s) => Math.abs(s.col - col) <= 2 && Math.abs(s.row - row) <= 2);
}

function isCellBlockedForPowerUp(state: TankState, col: number, row: number, occupied: { col: number; row: number }[]) {
    if (getTile(state, col, row) !== 0) return true;
    if (isNearSpawn(col, row)) return true;
    return occupied.some((o) => o.col === col && o.row === row);
}

function pickRandomPowerUpCells(
    state: TankState,
    count: number,
    occupied: { col: number; row: number }[]
): { col: number; row: number }[] {
    const candidates: { col: number; row: number }[] = [];
    for (let r = 1; r < state.rows - 1; r++) {
        for (let c = 1; c < state.cols - 1; c++) {
            if (isCellBlockedForPowerUp(state, c, r, occupied)) continue;
            candidates.push({ col: c, row: r });
        }
    }

    for (let i = candidates.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }

    const picked: { col: number; row: number }[] = [];
    for (const cell of candidates) {
        const tooClose = picked.some(
            (p) => Math.abs(p.col - cell.col) + Math.abs(p.row - cell.row) < 4
        );
        if (tooClose) continue;
        picked.push(cell);
        if (picked.length >= count) break;
    }
    return picked;
}

function createPowerUps(state: TankState): PowerUp[] {
    const positions = pickRandomPowerUpCells(state, POWERUP_COUNT, []);
    return positions.map((pos) => ({
        col: pos.col,
        row: pos.row,
        type: randomPowerUpType(),
        active: true,
        respawnTimer: 0,
    }));
}

function respawnPowerUp(state: TankState, powerUp: PowerUp) {
    const occupied = state.powerUps
        .filter((p) => p !== powerUp && p.active)
        .map((p) => ({ col: p.col, row: p.row }));
    const positions = pickRandomPowerUpCells(state, 1, occupied);
    if (positions.length === 0) {
        powerUp.respawnTimer = 600;
        return;
    }
    powerUp.col = positions[0].col;
    powerUp.row = positions[0].row;
    powerUp.type = randomPowerUpType();
    powerUp.active = true;
    powerUp.respawnTimer = 0;
}

function cellCenter(state: TankState, col: number, row: number) {
    return {
        x: state.offsetX + (col + 0.5) * state.cell,
        y: state.offsetY + (row + 0.5) * state.cell,
    };
}

function getTile(state: TankState, col: number, row: number): Tile {
    if (col < 0 || row < 0 || col >= state.cols || row >= state.rows) return 2;
    return state.tiles[row * state.cols + col] as Tile;
}

function setTile(state: TankState, col: number, row: number, tile: Tile) {
    if (col < 0 || row < 0 || col >= state.cols || row >= state.rows) return;
    state.tiles[row * state.cols + col] = tile;
}

function rectHitsTiles(state: TankState, cx: number, cy: number, half: number): boolean {
    const left = cx - half;
    const right = cx + half;
    const top = cy - half;
    const bottom = cy + half;
    const c0 = Math.floor((left - state.offsetX) / state.cell);
    const c1 = Math.floor((right - state.offsetX) / state.cell);
    const r0 = Math.floor((top - state.offsetY) / state.cell);
    const r1 = Math.floor((bottom - state.offsetY) / state.cell);

    for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
            if (getTile(state, c, r) !== 0) return true;
        }
    }
    return false;
}

function createTank(state: TankState, col: number, row: number, dir: Dir): Tank {
    const { x, y } = cellCenter(state, col, row);
    return {
        x,
        y,
        dir,
        alive: true,
        shootCooldown: 0,
        speedBoostTimer: 0,
        rapidFireTimer: 0,
        shieldTimer: 0,
    };
}

function tankSpeed(tank: Tank) {
    return TANK_SPEED * (tank.speedBoostTimer > 0 ? 1.5 : 1);
}

function shootCooldownFor(tank: Tank) {
    return SHOOT_COOLDOWN * (tank.rapidFireTimer > 0 ? 0.42 : 1);
}

function applyPowerUp(tank: Tank, type: PowerUpType) {
    if (type === "speed") tank.speedBoostTimer = POWERUP_DURATION;
    else if (type === "rapid") tank.rapidFireTimer = POWERUP_DURATION;
    else tank.shieldTimer = POWERUP_DURATION;
}

function resetMap(state: TankState) {
    state.tiles.set(state.baseTiles);
    state.bullets = [];
    state.powerUps = createPowerUps(state);
}

function resetRound(state: TankState) {
    resetMap(state);
    state.p1 = createTank(state, SPAWN_ZONES[0].col, SPAWN_ZONES[0].row, 1);
    state.p2 = createTank(state, SPAWN_ZONES[1].col, SPAWN_ZONES[1].row, 3);
    state.roundWinner = null;
    state.aiThinkTimer = 0;
    state.aiMoveDir = null;
}

export function createGameState(width: number, height: number, mode: GameMode, winTarget = WIN_TARGET): TankState {
    const { cols, rows, tiles } = parseMap();
    const cell = Math.max(20, Math.min(Math.floor((width - 40) / cols), Math.floor((height - 40) / rows)));
    const mapW = cols * cell;
    const mapH = rows * cell;
    const offsetX = Math.floor((width - mapW) / 2);
    const offsetY = Math.floor((height - mapH) / 2);

    const state: TankState = {
        width,
        height,
        cols,
        rows,
        cell,
        offsetX,
        offsetY,
        tiles: tiles.slice(),
        baseTiles: tiles.slice(),
        p1: { x: 0, y: 0, dir: 1, alive: true, shootCooldown: 0, speedBoostTimer: 0, rapidFireTimer: 0, shieldTimer: 0 },
        p2: { x: 0, y: 0, dir: 3, alive: true, shootCooldown: 0, speedBoostTimer: 0, rapidFireTimer: 0, shieldTimer: 0 },
        bullets: [],
        powerUps: [],
        scoreLeft: 0,
        scoreRight: 0,
        mode,
        phase: "ready",
        phaseTimer: READY_TIME,
        winTarget,
        roundWinner: null,
        aiThinkTimer: 0,
        aiMoveDir: null,
        soundEvents: [],
    };

    resetRound(state);
    return state;
}

function tryMoveTank(tank: Tank, dir: Dir, dt: number, state: TankState) {
    if (!tank.alive) return;
    tank.dir = dir;
    const [dx, dy] = DIR_VEC[dir];
    const step = tankSpeed(tank) * (dt / 1000);
    const nx = tank.x + dx * step;
    const ny = tank.y + dy * step;

    if (!rectHitsTiles(state, nx, tank.y, TANK_RADIUS)) tank.x = nx;
    if (!rectHitsTiles(state, tank.x, ny, TANK_RADIUS)) tank.y = ny;
}

function applyMovement(
    tank: Tank,
    input: { up: boolean; down: boolean; left: boolean; right: boolean },
    dt: number,
    state: TankState
) {
    if (input.up) tryMoveTank(tank, 0, dt, state);
    else if (input.right) tryMoveTank(tank, 1, dt, state);
    else if (input.down) tryMoveTank(tank, 2, dt, state);
    else if (input.left) tryMoveTank(tank, 3, dt, state);
}

function spawnBullet(state: TankState, tank: Tank, owner: 1 | 2) {
    if (!tank.alive || tank.shootCooldown > 0) return;
    const [dx, dy] = DIR_VEC[tank.dir];
    const muzzle = TANK_RADIUS + BULLET_RADIUS + 4;
    state.bullets.push({
        x: tank.x + dx * muzzle,
        y: tank.y + dy * muzzle,
        vx: dx * BULLET_SPEED,
        vy: dy * BULLET_SPEED,
        owner,
        bounces: MAX_BOUNCES,
        active: true,
        safeOwner: true,
    });
    tank.shootCooldown = shootCooldownFor(tank);
    pushSound(state, owner === 1 ? "pew:1" : "pew:2");
}

function bulletTileCol(state: TankState, x: number) {
    return Math.floor((x - state.offsetX) / state.cell);
}

function bulletTileRow(state: TankState, y: number) {
    return Math.floor((y - state.offsetY) / state.cell);
}

function destroyBrickAt(state: TankState, col: number, row: number) {
    if (getTile(state, col, row) === 1) setTile(state, col, row, 0);
}

function bulletHitsTank(b: Bullet, tank: Tank): boolean {
    if (!tank.alive) return false;
    const dx = b.x - tank.x;
    const dy = b.y - tank.y;
    return dx * dx + dy * dy < (TANK_RADIUS + BULLET_RADIUS) ** 2;
}

function damageTank(state: TankState, tank: Tank): boolean {
    if (tank.shieldTimer > 0) {
        tank.shieldTimer = 0;
        pushSound(state, "bounce");
        return false;
    }
    tank.alive = false;
    return true;
}

function updateBullets(state: TankState, dt: number) {
    let p1Hit = false;
    let p2Hit = false;

    for (const b of state.bullets) {
        if (!b.active) continue;

        const prevX = b.x;
        const prevY = b.y;
        b.x += b.vx * (dt / 1000);
        b.y += b.vy * (dt / 1000);

        const col = bulletTileCol(state, b.x);
        const row = bulletTileRow(state, b.y);
        const tile = getTile(state, col, row);

        if (tile === 1) {
            destroyBrickAt(state, col, row);
            b.active = false;
            continue;
        }

        if (tile === 2) {
            if (b.bounces > 0) {
                b.bounces--;
                b.safeOwner = false;
                pushSound(state, "bounce");
                const prevCol = bulletTileCol(state, prevX);
                const prevRow = bulletTileRow(state, prevY);
                const hitVertical = prevCol !== col;
                const hitHorizontal = prevRow !== row;
                if (hitVertical) b.vx *= -1;
                if (hitHorizontal) b.vy *= -1;
                if (!hitVertical && !hitHorizontal) {
                    if (Math.abs(b.vx) > Math.abs(b.vy)) b.vx *= -1;
                    else b.vy *= -1;
                }
                b.x = prevX;
                b.y = prevY;
            } else {
                b.active = false;
            }
            continue;
        }

        const shooter = b.owner === 1 ? state.p1 : state.p2;
        const enemy = b.owner === 1 ? state.p2 : state.p1;

        if (bulletHitsTank(b, enemy)) {
            b.active = false;
            if (enemy === state.p1 && damageTank(state, state.p1)) p1Hit = true;
            else if (enemy === state.p2 && damageTank(state, state.p2)) p2Hit = true;
            continue;
        }

        if (!b.safeOwner && bulletHitsTank(b, shooter)) {
            b.active = false;
            if (shooter === state.p1 && damageTank(state, state.p1)) p1Hit = true;
            else if (shooter === state.p2 && damageTank(state, state.p2)) p2Hit = true;
        }
    }

    state.bullets = state.bullets.filter((bullet) => bullet.active);

    if (!p1Hit && !p2Hit) return;

    pushSound(state, "hit");

    if (p1Hit && p2Hit) state.roundWinner = "draw";
    else if (p1Hit) state.roundWinner = "right";
    else state.roundWinner = "left";
}

function pickupPowerUps(state: TankState, tank: Tank) {
    if (!tank.alive) return;
    for (const powerUp of state.powerUps) {
        if (!powerUp.active) continue;
        const pos = cellCenter(state, powerUp.col, powerUp.row);
        const dx = tank.x - pos.x;
        const dy = tank.y - pos.y;
        if (dx * dx + dy * dy > (state.cell * 0.55) ** 2) continue;
        applyPowerUp(tank, powerUp.type);
        powerUp.active = false;
        powerUp.respawnTimer = POWERUP_RESPAWN;
        pushSound(state, "powerup");
    }
}

function updatePowerUps(state: TankState, dt: number) {
    for (const powerUp of state.powerUps) {
        if (powerUp.active) continue;
        powerUp.respawnTimer -= dt;
        if (powerUp.respawnTimer <= 0) {
            respawnPowerUp(state, powerUp);
        }
    }
}

function tickBuffs(tank: Tank, dt: number) {
    tank.speedBoostTimer = Math.max(0, tank.speedBoostTimer - dt);
    tank.rapidFireTimer = Math.max(0, tank.rapidFireTimer - dt);
    if (tank.shieldTimer > 0 && tank.alive) {
        /* shield stays until consumed */
    }
}

function hasLineOfSight(state: TankState, from: Tank, to: Tank): boolean {
    const fc = Math.floor((from.x - state.offsetX) / state.cell);
    const fr = Math.floor((from.y - state.offsetY) / state.cell);
    const tc = Math.floor((to.x - state.offsetX) / state.cell);
    const tr = Math.floor((to.y - state.offsetY) / state.cell);

    if (fc === tc) {
        const minR = Math.min(fr, tr);
        const maxR = Math.max(fr, tr);
        for (let r = minR + 1; r < maxR; r++) {
            if (getTile(state, fc, r) !== 0) return false;
        }
        return true;
    }

    if (fr === tr) {
        const minC = Math.min(fc, tc);
        const maxC = Math.max(fc, tc);
        for (let c = minC + 1; c < maxC; c++) {
            if (getTile(state, c, fr) !== 0) return false;
        }
        return true;
    }

    return false;
}

function aiCanMove(state: TankState, tank: Tank, dir: Dir): boolean {
    const [dx, dy] = DIR_VEC[dir];
    const nx = tank.x + dx * state.cell * 0.45;
    const ny = tank.y + dy * state.cell * 0.45;
    return !rectHitsTiles(state, nx, ny, TANK_RADIUS);
}

function nearestActivePowerUp(state: TankState, tank: Tank): PowerUp | null {
    let best: PowerUp | null = null;
    let bestDist = Infinity;
    for (const powerUp of state.powerUps) {
        if (!powerUp.active) continue;
        const pos = cellCenter(state, powerUp.col, powerUp.row);
        const d = (tank.x - pos.x) ** 2 + (tank.y - pos.y) ** 2;
        if (d < bestDist) {
            bestDist = d;
            best = powerUp;
        }
    }
    return best;
}

function updateAi(state: TankState, dt: number) {
    const ai = state.p2;
    const player = state.p1;
    if (!ai.alive || !player.alive) return;

    state.aiThinkTimer -= dt;
    if (state.aiThinkTimer <= 0) {
        state.aiThinkTimer = 280 + Math.random() * 220;

        const dirs: Dir[] = [0, 1, 2, 3];
        const options = dirs.filter((d) => aiCanMove(state, ai, d));
        if (options.length === 0) {
            state.aiMoveDir = null;
        } else {
            const aligned = hasLineOfSight(state, ai, player);
            const toward: Dir[] = [];
            const dx = player.x - ai.x;
            const dy = player.y - ai.y;

            const powerUp = Math.random() < 0.35 ? nearestActivePowerUp(state, ai) : null;
            if (powerUp) {
                const pos = cellCenter(state, powerUp.col, powerUp.row);
                const pdx = pos.x - ai.x;
                const pdy = pos.y - ai.y;
                if (Math.abs(pdx) > Math.abs(pdy)) toward.push(pdx > 0 ? 1 : 3);
                else toward.push(pdy > 0 ? 2 : 0);
            } else if (Math.abs(dx) > Math.abs(dy)) {
                toward.push(dx > 0 ? 1 : 3);
            } else {
                toward.push(dy > 0 ? 2 : 0);
            }

            if (Math.random() < 0.15) {
                state.aiMoveDir = options[Math.floor(Math.random() * options.length)];
            } else {
                const preferred = toward.find((d) => options.includes(d));
                state.aiMoveDir = preferred ?? options[Math.floor(Math.random() * options.length)];
            }

            if (aligned && Math.random() < 0.72) {
                if (Math.abs(player.x - ai.x) > Math.abs(player.y - ai.y)) {
                    ai.dir = player.x > ai.x ? 1 : 3;
                } else {
                    ai.dir = player.y > ai.y ? 2 : 0;
                }
                spawnBullet(state, ai, 2);
            }
        }
    }

    if (state.aiMoveDir !== null) {
        tryMoveTank(ai, state.aiMoveDir, dt, state);
    }
    pickupPowerUps(state, ai);
}

function tickCooldowns(state: TankState, dt: number) {
    state.p1.shootCooldown = Math.max(0, state.p1.shootCooldown - dt);
    state.p2.shootCooldown = Math.max(0, state.p2.shootCooldown - dt);
    tickBuffs(state.p1, dt);
    tickBuffs(state.p2, dt);
}

function checkWin(state: TankState) {
    if (state.roundWinner === "left") state.scoreLeft++;
    else if (state.roundWinner === "right") state.scoreRight++;

    if (state.scoreLeft >= state.winTarget || state.scoreRight >= state.winTarget) {
        state.phase = "gameover";
    } else {
        state.phase = "roundend";
        state.phaseTimer = ROUND_DELAY;
    }
}

function tickPlaying(state: TankState, dt: number, input: TankInput) {
    tickCooldowns(state, dt);
    updatePowerUps(state, dt);

    applyMovement(
        state.p1,
        { up: input.p1Up, down: input.p1Down, left: input.p1Left, right: input.p1Right },
        dt,
        state
    );
    pickupPowerUps(state, state.p1);

    if (state.mode === "two") {
        applyMovement(
            state.p2,
            { up: input.p2Up, down: input.p2Down, left: input.p2Left, right: input.p2Right },
            dt,
            state
        );
        pickupPowerUps(state, state.p2);
    } else {
        updateAi(state, dt);
    }

    if (input.p1Shoot) spawnBullet(state, state.p1, 1);
    if (state.mode === "two" && input.p2Shoot) spawnBullet(state, state.p2, 2);

    updateBullets(state, dt);

    if (state.roundWinner && state.phase === "playing") {
        checkWin(state);
    }
}

export function updateGame(state: TankState, dt: number, input: TankInput): TankState {
    if (state.phase === "gameover") return state;

    if (state.phase === "roundend") {
        state.phaseTimer -= dt;
        if (state.phaseTimer <= 0) {
            resetRound(state);
            state.phase = "ready";
            state.phaseTimer = READY_TIME;
        }
        return state;
    }

    if (state.phase === "ready") {
        state.phaseTimer -= dt;
        if (state.phaseTimer <= 0) {
            state.phase = "playing";
            state.p1.alive = true;
            state.p2.alive = true;
            state.roundWinner = null;
        }
        return state;
    }

    tickPlaying(state, dt, input);
    return state;
}

function drawTile(ctx: CanvasRenderingContext2D, state: TankState, col: number, row: number, tile: Tile) {
    const x = state.offsetX + col * state.cell;
    const y = state.offsetY + row * state.cell;
    const pad = 2;

    if (tile === 1) {
        ctx.fillStyle = "#c2783a";
        ctx.fillRect(x + pad, y + pad, state.cell - pad * 2, state.cell - pad * 2);
        ctx.fillStyle = "#8b4513";
        ctx.fillRect(x + pad + 3, y + pad + 3, state.cell - pad * 2 - 6, state.cell - pad * 2 - 6);
    } else if (tile === 2) {
        ctx.fillStyle = "#52525b";
        ctx.fillRect(x + pad, y + pad, state.cell - pad * 2, state.cell - pad * 2);
        ctx.fillStyle = "#a1a1aa";
        ctx.fillRect(x + pad + 3, y + pad + 3, state.cell - pad * 2 - 6, 4);
        ctx.fillRect(x + pad + 3, y + state.cell - pad - 7, state.cell - pad * 2 - 6, 4);
        ctx.fillRect(x + pad + 3, y + pad + 3, 4, state.cell - pad * 2 - 6);
        ctx.fillRect(x + state.cell - pad - 7, y + pad + 3, 4, state.cell - pad * 2 - 6);
    }
}

const POWERUP_COLORS: Record<PowerUpType, string> = {
    speed: "#38bdf8",
    rapid: "#facc15",
    shield: "#a78bfa",
};

function drawPowerUp(ctx: CanvasRenderingContext2D, state: TankState, powerUp: PowerUp, tick: number) {
    if (!powerUp.active) return;
    const pos = cellCenter(state, powerUp.col, powerUp.row);
    const pulse = 0.85 + Math.sin(tick * 0.008 + powerUp.col) * 0.15;
    const size = state.cell * 0.28 * pulse;
    ctx.fillStyle = POWERUP_COLORS[powerUp.type];
    ctx.shadowColor = POWERUP_COLORS[powerUp.type];
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, size, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#000";
    ctx.font = "bold 9px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const label = powerUp.type === "speed" ? "S" : powerUp.type === "rapid" ? "R" : "D";
    ctx.fillText(label, pos.x, pos.y + 1);
}

function drawTankBody(ctx: CanvasRenderingContext2D, tank: Tank, body: string, accent: string, tick: number) {
    if (!tank.alive) return;

    if (tank.shieldTimer > 0) {
        ctx.strokeStyle = "rgba(167,139,250,0.85)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(tank.x, tank.y, TANK_RADIUS + 6 + Math.sin(tick * 0.01) * 2, 0, Math.PI * 2);
        ctx.stroke();
    }

    ctx.save();
    ctx.translate(tank.x, tank.y);
    ctx.rotate((tank.dir * Math.PI) / 2);

    ctx.fillStyle = body;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") {
        ctx.roundRect(-12, -10, 24, 20, 4);
    } else {
        ctx.rect(-12, -10, 24, 20);
    }
    ctx.fill();
    ctx.stroke();

    if (tank.speedBoostTimer > 0) {
        ctx.fillStyle = "rgba(56,189,248,0.5)";
        ctx.fillRect(-10, -8, 20, 16);
    }
    if (tank.rapidFireTimer > 0) {
        ctx.fillStyle = "rgba(250,204,21,0.45)";
        ctx.fillRect(-8, -6, 16, 4);
    }

    ctx.fillStyle = accent;
    ctx.fillRect(-3, -16, 6, 10);
    ctx.fillRect(-8, -6, 16, 8);

    ctx.restore();
}

export function drawGame(ctx: CanvasRenderingContext2D, state: TankState, tick = 0) {
    ctx.fillStyle = "#1a1408";
    ctx.fillRect(0, 0, state.width, state.height);

    ctx.fillStyle = "#2d2416";
    ctx.fillRect(state.offsetX, state.offsetY, state.cols * state.cell, state.rows * state.cell);

    for (let r = 0; r < state.rows; r++) {
        for (let c = 0; c < state.cols; c++) {
            const tile = getTile(state, c, r);
            if (tile !== 0) drawTile(ctx, state, c, r, tile);
        }
    }

    for (const powerUp of state.powerUps) drawPowerUp(ctx, state, powerUp, tick);

    for (const b of state.bullets) {
        if (!b.active) continue;
        ctx.fillStyle = "#fde047";
        ctx.shadowColor = "#facc15";
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(b.x, b.y, BULLET_RADIUS, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.shadowBlur = 0;

    drawTankBody(ctx, state.p1, "#3d7c2a", "#86efac", tick);
    drawTankBody(ctx, state.p2, "#9f1239", "#fda4af", tick);

    if (state.phase === "ready" || state.phase === "roundend") {
        ctx.fillStyle = "rgba(0,0,0,0.5)";
        ctx.fillRect(state.offsetX, state.offsetY, state.cols * state.cell, state.rows * state.cell);
        ctx.textAlign = "center";
        ctx.font = "bold 20px monospace";
        if (state.phase === "ready" && state.scoreLeft === 0 && state.scoreRight === 0) {
            ctx.fillStyle = "#86efac";
            ctx.fillText("TANK BATTLE", state.width / 2, state.height / 2 - 8);
            ctx.fillStyle = "rgba(255,255,255,0.55)";
            ctx.font = "12px monospace";
            ctx.fillText("Power-ups: S velocidad · R disparo · D escudo", state.width / 2, state.height / 2 + 16);
        } else if (state.roundWinner === "draw") {
            ctx.fillStyle = "#fff";
            ctx.fillText("EMPATE", state.width / 2, state.height / 2);
        } else if (state.roundWinner === "left") {
            ctx.fillStyle = "#86efac";
            ctx.fillText("IMPACTO VERDE", state.width / 2, state.height / 2);
        } else if (state.roundWinner === "right") {
            ctx.fillStyle = "#fda4af";
            ctx.fillText(state.mode === "ai" ? "IMPACTO CPU" : "IMPACTO ROJO", state.width / 2, state.height / 2);
        } else {
            ctx.fillStyle = "#fff";
            ctx.fillText("SIGUIENTE RONDA", state.width / 2, state.height / 2);
        }
    }
}
