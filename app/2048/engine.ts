import type { Direction, Game2048State } from "./types";

export const GRID_SIZE = 4;
export const WIN_TILE = 2048;
export const PADDING = 14;
export const GAP = 12;

const TILE_COLORS: Record<number, { bg: string; text: string }> = {
    0: { bg: "#3d3350", text: "#ffffff" },
    2: { bg: "#eee4da", text: "#776e65" },
    4: { bg: "#ede0c8", text: "#776e65" },
    8: { bg: "#f2b179", text: "#f9f6f2" },
    16: { bg: "#f59563", text: "#f9f6f2" },
    32: { bg: "#f67c5f", text: "#f9f6f2" },
    64: { bg: "#f65e3b", text: "#f9f6f2" },
    128: { bg: "#edcf72", text: "#f9f6f2" },
    256: { bg: "#edcc61", text: "#f9f6f2" },
    512: { bg: "#edc850", text: "#f9f6f2" },
    1024: { bg: "#edc53f", text: "#f9f6f2" },
    2048: { bg: "#edc22e", text: "#f9f6f2" },
};

function pushSound(state: Game2048State, event: string) {
    state.soundEvents.push(event);
}

function emptyGrid(): number[][] {
    return Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(0));
}

function cloneGrid(grid: number[][]) {
    return grid.map((row) => row.slice());
}

function randomEmptyCell(grid: number[][]) {
    const cells: { r: number; c: number }[] = [];
    for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
            if (grid[r][c] === 0) cells.push({ r, c });
        }
    }
    if (cells.length === 0) return null;
    return cells[Math.floor(Math.random() * cells.length)];
}

function addRandomTile(grid: number[][]) {
    const cell = randomEmptyCell(grid);
    if (!cell) return;
    grid[cell.r][cell.c] = Math.random() < 0.9 ? 2 : 4;
}

function updateBestTile(state: Game2048State) {
    for (const row of state.grid) {
        for (const v of row) {
            if (v > state.bestTile) state.bestTile = v;
        }
    }
}

function slideLine(line: number[]): { line: number[]; score: number; changed: boolean; merged: boolean } {
    const filtered = line.filter((v) => v !== 0);
    const mergedLine: number[] = [];
    let score = 0;
    let merged = false;
    let i = 0;

    while (i < filtered.length) {
        if (i + 1 < filtered.length && filtered[i] === filtered[i + 1]) {
            const v = filtered[i] * 2;
            mergedLine.push(v);
            score += v;
            merged = true;
            i += 2;
        } else {
            mergedLine.push(filtered[i]);
            i++;
        }
    }

    while (mergedLine.length < GRID_SIZE) mergedLine.push(0);

    const changed =
        merged ||
        line.some((v, idx) => v !== mergedLine[idx]) ||
        filtered.length !== mergedLine.filter((v) => v !== 0).length;

    return { line: mergedLine, score, changed, merged };
}

function moveLeft(state: Game2048State) {
    let totalScore = 0;
    let changed = false;
    let anyMerge = false;
    const grid = cloneGrid(state.grid);

    for (let r = 0; r < GRID_SIZE; r++) {
        const result = slideLine(grid[r]);
        grid[r] = result.line;
        totalScore += result.score;
        changed = changed || result.changed;
        anyMerge = anyMerge || result.merged;
    }

    return { grid, totalScore, changed, anyMerge };
}

function moveRight(state: Game2048State) {
    let totalScore = 0;
    let changed = false;
    let anyMerge = false;
    const grid = cloneGrid(state.grid);

    for (let r = 0; r < GRID_SIZE; r++) {
        const reversed = [...grid[r]].reverse();
        const result = slideLine(reversed);
        grid[r] = result.line.reverse();
        totalScore += result.score;
        changed = changed || result.changed;
        anyMerge = anyMerge || result.merged;
    }

    return { grid, totalScore, changed, anyMerge };
}

function moveUp(state: Game2048State) {
    let totalScore = 0;
    let changed = false;
    let anyMerge = false;
    const grid = cloneGrid(state.grid);

    for (let c = 0; c < GRID_SIZE; c++) {
        const col = [grid[0][c], grid[1][c], grid[2][c], grid[3][c]];
        const result = slideLine(col);
        for (let r = 0; r < GRID_SIZE; r++) grid[r][c] = result.line[r];
        totalScore += result.score;
        changed = changed || result.changed;
        anyMerge = anyMerge || result.merged;
    }

    return { grid, totalScore, changed, anyMerge };
}

function moveDown(state: Game2048State) {
    let totalScore = 0;
    let changed = false;
    let anyMerge = false;
    const grid = cloneGrid(state.grid);

    for (let c = 0; c < GRID_SIZE; c++) {
        const col = [grid[0][c], grid[1][c], grid[2][c], grid[3][c]].reverse();
        const result = slideLine(col);
        const fixed = result.line.reverse();
        for (let r = 0; r < GRID_SIZE; r++) grid[r][c] = fixed[r];
        totalScore += result.score;
        changed = changed || result.changed;
        anyMerge = anyMerge || result.merged;
    }

    return { grid, totalScore, changed, anyMerge };
}

export function canMove(grid: number[][]): boolean {
    for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
            const v = grid[r][c];
            if (v === 0) return true;
            if (c + 1 < GRID_SIZE && grid[r][c + 1] === v) return true;
            if (r + 1 < GRID_SIZE && grid[r + 1][c] === v) return true;
        }
    }
    return false;
}

export function createGameState(width: number, height: number): Game2048State {
    const state: Game2048State = {
        width,
        height,
        grid: emptyGrid(),
        score: 0,
        bestTile: 0,
        moves: 0,
        phase: "ready",
        keepPlaying: false,
        soundEvents: [],
    };
    addRandomTile(state.grid);
    addRandomTile(state.grid);
    updateBestTile(state);
    return state;
}

export function resetGameState(state: Game2048State) {
    state.grid = emptyGrid();
    state.score = 0;
    state.bestTile = 0;
    state.moves = 0;
    state.phase = "playing";
    state.keepPlaying = false;
    state.soundEvents = [];
    addRandomTile(state.grid);
    addRandomTile(state.grid);
    updateBestTile(state);
}

export function moveGame(state: Game2048State, direction: Direction): Game2048State {
    if (state.phase === "gameover") return state;
    if (state.phase === "won" && !state.keepPlaying) return state;
    if (state.phase === "ready") state.phase = "playing";

    const movers = {
        left: moveLeft,
        right: moveRight,
        up: moveUp,
        down: moveDown,
    };

    const result = movers[direction](state);
    if (!result.changed) return state;

    state.grid = result.grid;
    state.score += result.totalScore;
    state.moves++;
    addRandomTile(state.grid);
    updateBestTile(state);

    pushSound(state, result.anyMerge ? "merge" : "slide");

    if (state.bestTile >= WIN_TILE && !state.keepPlaying && state.phase !== "won") {
        state.phase = "won";
        pushSound(state, "win");
    } else if (!canMove(state.grid)) {
        state.phase = "gameover";
        pushSound(state, "hit");
    }

    return state;
}

function tileStyle(value: number) {
    return TILE_COLORS[value] ?? { bg: "#3c3a32", text: "#f9f6f2" };
}

export function drawGame(ctx: CanvasRenderingContext2D, state: Game2048State) {
    const { width, height } = state;
    ctx.fillStyle = "#1a1025";
    ctx.fillRect(0, 0, width, height);

    const boardSize = Math.min(width - 40, height - 120, 420);
    const originX = (width - boardSize) / 2;
    const originY = (height - boardSize) / 2 + 10;
    const cell = (boardSize - PADDING * 2 - GAP * (GRID_SIZE - 1)) / GRID_SIZE;

    ctx.fillStyle = "#2a2038";
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") {
        ctx.roundRect(originX, originY, boardSize, boardSize, 12);
    } else {
        ctx.rect(originX, originY, boardSize, boardSize);
    }
    ctx.fill();

    for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
            const x = originX + PADDING + c * (cell + GAP);
            const y = originY + PADDING + r * (cell + GAP);
            const value = state.grid[r][c];
            const style = tileStyle(value);

            ctx.fillStyle = value === 0 ? "#3d3350" : style.bg;
            ctx.beginPath();
            if (typeof ctx.roundRect === "function") {
                ctx.roundRect(x, y, cell, cell, 8);
            } else {
                ctx.rect(x, y, cell, cell);
            }
            ctx.fill();

            if (value > 0) {
                ctx.fillStyle = style.text;
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.font = value >= 1000 ? `bold ${cell * 0.28}px sans-serif` : `bold ${cell * 0.38}px sans-serif`;
                ctx.fillText(String(value), x + cell / 2, y + cell / 2);
            }
        }
    }

    if (state.phase === "ready") {
        ctx.fillStyle = "rgba(0,0,0,0.45)";
        ctx.fillRect(originX, originY, boardSize, boardSize);
        ctx.textAlign = "center";
        ctx.fillStyle = "#fbbf24";
        ctx.font = "bold 24px sans-serif";
        ctx.fillText("2048", width / 2, height / 2 - 8);
        ctx.fillStyle = "rgba(255,255,255,0.6)";
        ctx.font = "13px sans-serif";
        ctx.fillText("Flechas o WASD para mover", width / 2, height / 2 + 18);
    }

    if (state.phase === "won" && !state.keepPlaying) {
        ctx.fillStyle = "rgba(237,194,46,0.82)";
        ctx.fillRect(originX, originY, boardSize, boardSize);
        ctx.textAlign = "center";
        ctx.fillStyle = "#fff";
        ctx.font = "bold 28px sans-serif";
        ctx.fillText("¡Has llegado a 2048!", width / 2, height / 2 - 8);
        ctx.font = "14px sans-serif";
        ctx.fillText("Pulsa Seguir para continuar", width / 2, height / 2 + 18);
    }

    if (state.phase === "gameover") {
        ctx.fillStyle = "rgba(0,0,0,0.65)";
        ctx.fillRect(originX, originY, boardSize, boardSize);
        ctx.textAlign = "center";
        ctx.fillStyle = "#fda4af";
        ctx.font = "bold 26px sans-serif";
        ctx.fillText("GAME OVER", width / 2, height / 2);
    }
}
