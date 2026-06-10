import type { Dir, GameMode, Rider, TronInput, TronState } from "./types";

export const GRID_COLS = 48;
export const GRID_ROWS = 32;
export const MOVE_INTERVAL = 95;
export const ROUND_DELAY = 1400;
export const WIN_TARGET = 3;

const DIR_VECTORS: readonly [number, number][] = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
];

function oppositeDir(dir: Dir): Dir {
    return ((dir + 2) % 4) as Dir;
}

function turnLeft(dir: Dir): Dir {
    return ((dir + 3) % 4) as Dir;
}

function turnRight(dir: Dir): Dir {
    return ((dir + 1) % 4) as Dir;
}

function nextCell(x: number, y: number, dir: Dir): { x: number; y: number } {
    const [dx, dy] = DIR_VECTORS[dir];
    return { x: x + dx, y: y + dy };
}

function trailIndex(cols: number, x: number, y: number): number {
    return y * cols + x;
}

function isOpposite(a: Dir, b: Dir): boolean {
    return oppositeDir(a) === b;
}

function pushSound(state: TronState, event: string) {
    state.soundEvents.push(event);
}

function createRider(x: number, y: number, dir: Dir): Rider {
    return { x, y, dir, pendingDir: null, alive: true };
}

function resetRound(state: TronState): void {
    state.trail.fill(0);
    state.p1 = createRider(8, Math.floor(state.rows / 2), 1);
    state.p2 = createRider(state.cols - 9, Math.floor(state.rows / 2), 3);
    state.roundWinner = null;
    state.moveTimer = 0;
    state.phase = "ready";
    state.phaseTimer = 900;
}

export function createGameState(width: number, height: number, mode: GameMode, winTarget = WIN_TARGET): TronState {
    const cell = Math.max(8, Math.min(Math.floor(width / GRID_COLS), Math.floor(height / GRID_ROWS)));
    const cols = GRID_COLS;
    const rows = GRID_ROWS;

    const state: TronState = {
        width,
        height,
        cols,
        rows,
        cell,
        p1: createRider(8, Math.floor(rows / 2), 1),
        p2: createRider(cols - 9, Math.floor(rows / 2), 3),
        trail: new Uint8Array(cols * rows),
        scoreLeft: 0,
        scoreRight: 0,
        mode,
        phase: "ready",
        phaseTimer: 900,
        moveTimer: 0,
        winTarget,
        roundWinner: null,
        soundEvents: [],
    };

    return state;
}

function applyTurn(rider: Rider, dir: Dir): void {
    if (!rider.alive) return;
    if (isOpposite(rider.dir, dir)) return;
    rider.pendingDir = dir;
}

function resolvePending(state: TronState, rider: Rider): void {
    if (rider.pendingDir !== null && !isOpposite(rider.dir, rider.pendingDir)) {
        if (rider.dir !== rider.pendingDir) {
            pushSound(state, "tron:turn");
        }
        rider.dir = rider.pendingDir;
    }
    rider.pendingDir = null;
}

function isBlocked(state: TronState, x: number, y: number): boolean {
    if (x < 0 || y < 0 || x >= state.cols || y >= state.rows) return true;
    return state.trail[trailIndex(state.cols, x, y)] !== 0;
}

function simulateSteps(state: TronState, start: Rider, maxSteps: number): number {
    const trail = state.trail.slice();
    let x = start.x;
    let y = start.y;
    let dir = start.dir;
    let steps = 0;

    for (let i = 0; i < maxSteps; i++) {
        const next = nextCell(x, y, dir);
        if (next.x < 0 || next.y < 0 || next.x >= state.cols || next.y >= state.rows) break;
        const idx = trailIndex(state.cols, next.x, next.y);
        if (trail[idx] !== 0) break;
        trail[idx] = 9;
        trail[trailIndex(state.cols, x, y)] = 9;
        x = next.x;
        y = next.y;
        steps++;
    }

    return steps;
}

function pickAiDir(state: TronState): Dir {
    const rider = state.p2;
    if (!rider.alive) return rider.dir;

    const options: Dir[] = [turnLeft(rider.dir), rider.dir, turnRight(rider.dir)];
    let bestDir = rider.dir;
    let bestScore = -1;

    for (const dir of options) {
        if (isOpposite(rider.dir, dir)) continue;
        const score = simulateSteps(state, { ...rider, dir }, 14);
        const noise = Math.random() < 0.22 ? -3 : 0;
        if (score + noise > bestScore) {
            bestScore = score + noise;
            bestDir = dir;
        }
    }

    return bestDir;
}

function applyInput(state: TronState, input: TronInput): void {
    if (input.p1Up) applyTurn(state.p1, 0);
    if (input.p1Right) applyTurn(state.p1, 1);
    if (input.p1Down) applyTurn(state.p1, 2);
    if (input.p1Left) applyTurn(state.p1, 3);

    if (state.mode === "two") {
        if (input.p2Up) applyTurn(state.p2, 0);
        if (input.p2Right) applyTurn(state.p2, 1);
        if (input.p2Down) applyTurn(state.p2, 2);
        if (input.p2Left) applyTurn(state.p2, 3);
    }
}

function moveRiders(state: TronState): void {
    resolvePending(state, state.p1);
    if (state.mode === "ai") {
        state.p2.pendingDir = pickAiDir(state);
    }
    resolvePending(state, state.p2);

    const n1 = nextCell(state.p1.x, state.p1.y, state.p1.dir);
    const n2 = nextCell(state.p2.x, state.p2.y, state.p2.dir);

    state.trail[trailIndex(state.cols, state.p1.x, state.p1.y)] = 1;
    state.trail[trailIndex(state.cols, state.p2.x, state.p2.y)] = 2;

    const headOn = n1.x === n2.x && n1.y === n2.y;
    const swap =
        n1.x === state.p2.x && n1.y === state.p2.y && n2.x === state.p1.x && n2.y === state.p1.y;

    let p1Crash = !state.p1.alive || headOn || swap || isBlocked(state, n1.x, n1.y);
    let p2Crash = !state.p2.alive || headOn || swap || isBlocked(state, n2.x, n2.y);

    if (!p1Crash) {
        state.p1.x = n1.x;
        state.p1.y = n1.y;
    } else {
        state.p1.alive = false;
    }

    if (!p2Crash) {
        state.p2.x = n2.x;
        state.p2.y = n2.y;
    } else {
        state.p2.alive = false;
    }

    if (!state.p1.alive && !state.p2.alive) {
        state.roundWinner = "draw";
    } else if (!state.p1.alive) {
        state.roundWinner = "right";
        state.scoreRight++;
    } else if (!state.p2.alive) {
        state.roundWinner = "left";
        state.scoreLeft++;
    }

    if (state.roundWinner !== null) {
        pushSound(state, "tron:crash");
        if (state.roundWinner !== "draw") {
            pushSound(state, "tron:point");
        }
    }
}

function checkWin(state: TronState): void {
    if (state.scoreLeft >= state.winTarget || state.scoreRight >= state.winTarget) {
        state.phase = "gameover";
        pushSound(state, "win");
    } else {
        state.phase = "roundend";
        state.phaseTimer = ROUND_DELAY;
    }
}

function tickPlaying(state: TronState, dt: number, input: TronInput): TronState {
    applyInput(state, input);
    state.moveTimer += dt;

    while (state.moveTimer >= MOVE_INTERVAL) {
        state.moveTimer -= MOVE_INTERVAL;
        moveRiders(state);

        if (state.roundWinner !== null) {
            checkWin(state);
            break;
        }
    }

    return state;
}

export function updateGame(state: TronState, dt: number, input: TronInput): TronState {
    if (state.phase === "gameover") return state;

    if (state.phase === "roundend") {
        state.phaseTimer -= dt;
        if (state.phaseTimer <= 0) {
            resetRound(state);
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
            state.moveTimer = 0;
        }
        return state;
    }

    return tickPlaying(state, dt, input);
}

export function drawGame(ctx: CanvasRenderingContext2D, state: TronState): void {
    const { width, height, cols, rows, cell } = state;
    const offsetX = Math.floor((width - cols * cell) / 2);
    const offsetY = Math.floor((height - rows * cell) / 2);

    ctx.fillStyle = "#030014";
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = "rgba(56, 189, 248, 0.08)";
    ctx.lineWidth = 1;
    for (let x = 0; x <= cols; x++) {
        const px = offsetX + x * cell;
        ctx.beginPath();
        ctx.moveTo(px, offsetY);
        ctx.lineTo(px, offsetY + rows * cell);
        ctx.stroke();
    }
    for (let y = 0; y <= rows; y++) {
        const py = offsetY + y * cell;
        ctx.beginPath();
        ctx.moveTo(offsetX, py);
        ctx.lineTo(offsetX + cols * cell, py);
        ctx.stroke();
    }

    ctx.strokeStyle = "rgba(34, 211, 238, 0.45)";
    ctx.lineWidth = 2;
    ctx.strokeRect(offsetX + 1, offsetY + 1, cols * cell - 2, rows * cell - 2);

    for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
            const v = state.trail[trailIndex(cols, x, y)];
            if (v === 0) continue;
            const pad = Math.max(1, Math.floor(cell * 0.08));
            if (v === 1) {
                ctx.fillStyle = "rgba(34, 211, 238, 0.85)";
                ctx.shadowColor = "#22d3ee";
            } else {
                ctx.fillStyle = "rgba(251, 146, 60, 0.85)";
                ctx.shadowColor = "#fb923c";
            }
            ctx.shadowBlur = 8;
            ctx.fillRect(offsetX + x * cell + pad, offsetY + y * cell + pad, cell - pad * 2, cell - pad * 2);
        }
    }
    ctx.shadowBlur = 0;

    const drawHead = (rider: Rider, color: string, glow: string) => {
        if (!rider.alive) return;
        const cx = offsetX + rider.x * cell + cell / 2;
        const cy = offsetY + rider.y * cell + cell / 2;
        const r = Math.max(3, cell * 0.35);
        ctx.fillStyle = color;
        ctx.shadowColor = glow;
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
    };

    drawHead(state.p1, "#67e8f9", "#22d3ee");
    drawHead(state.p2, "#fdba74", "#fb923c");

    if (state.phase === "ready" || state.phase === "roundend") {
        ctx.fillStyle = "rgba(0,0,0,0.55)";
        ctx.fillRect(offsetX, offsetY, cols * cell, rows * cell);
        ctx.textAlign = "center";
        ctx.fillStyle = "#67e8f9";
        ctx.font = "bold 22px monospace";
        if (state.phase === "ready" && state.scoreLeft === 0 && state.scoreRight === 0) {
            ctx.fillText("LISTO", width / 2, height / 2 - 8);
            ctx.fillStyle = "rgba(255,255,255,0.55)";
            ctx.font = "12px monospace";
            ctx.fillText("No puedes girar 180 grados", width / 2, height / 2 + 16);
        } else if (state.roundWinner === "left") {
            ctx.fillText("PUNTO CYAN", width / 2, height / 2);
        } else if (state.roundWinner === "right") {
            ctx.fillStyle = "#fdba74";
            ctx.fillText(state.mode === "ai" ? "PUNTO CPU" : "PUNTO NARANJA", width / 2, height / 2);
        } else if (state.roundWinner === "draw") {
            ctx.fillStyle = "#fff";
            ctx.fillText("EMPATE", width / 2, height / 2);
        } else {
            ctx.fillText("SIGUIENTE RONDA", width / 2, height / 2);
        }
    }
}
