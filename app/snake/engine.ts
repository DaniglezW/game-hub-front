import type { Direction, Point, SnakeState } from "./types";

export const COLS = 24;
export const ROWS = 18;

const BASE_MOVE_MS = 145;
const MIN_MOVE_MS = 68;
const READY_MS = 900;
const SCORE_PER_FOOD = 10;

const DIR_VEC: Record<Direction, Point> = {
    up: { x: 0, y: -1 },
    down: { x: 0, y: 1 },
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 },
};

const OPPOSITE: Record<Direction, Direction> = {
    up: "down",
    down: "up",
    left: "right",
    right: "left",
};

function pushSound(state: SnakeState, event: string) {
    state.soundEvents.push(event);
}

function occupied(state: SnakeState, x: number, y: number) {
    return state.snake.some((seg) => seg.x === x && seg.y === y);
}

function randomEmptyCell(state: SnakeState): Point {
    const free: Point[] = [];
    for (let y = 0; y < state.rows; y++) {
        for (let x = 0; x < state.cols; x++) {
            if (!occupied(state, x, y)) free.push({ x, y });
        }
    }
    if (free.length === 0) return { x: 0, y: 0 };
    return free[Math.floor(Math.random() * free.length)];
}

function spawnFood(state: SnakeState) {
    state.food = randomEmptyCell(state);
}

function moveIntervalForFood(foodEaten: number) {
    return Math.max(MIN_MOVE_MS, BASE_MOVE_MS - foodEaten * 3);
}

export function createGameState(): SnakeState {
    const midX = Math.floor(COLS / 2);
    const midY = Math.floor(ROWS / 2);
    const state: SnakeState = {
        cols: COLS,
        rows: ROWS,
        snake: [
            { x: midX, y: midY },
            { x: midX - 1, y: midY },
            { x: midX - 2, y: midY },
        ],
        direction: "right",
        nextDirection: "right",
        food: { x: midX + 3, y: midY },
        score: 0,
        foodEaten: 0,
        moveInterval: BASE_MOVE_MS,
        moveAccumulator: 0,
        phase: "ready",
        phaseTimer: READY_MS,
        soundEvents: [],
    };
    spawnFood(state);
    return state;
}

export function resetGameState(state: SnakeState) {
    const fresh = createGameState();
    state.cols = fresh.cols;
    state.rows = fresh.rows;
    state.snake = fresh.snake;
    state.direction = fresh.direction;
    state.nextDirection = fresh.nextDirection;
    state.food = fresh.food;
    state.score = 0;
    state.foodEaten = 0;
    state.moveInterval = BASE_MOVE_MS;
    state.moveAccumulator = 0;
    state.phase = "ready";
    state.phaseTimer = READY_MS;
    state.soundEvents = [];
}

function setDirection(state: SnakeState, dir: Direction | null) {
    if (!dir || state.phase !== "playing") return;
    if (dir === OPPOSITE[state.direction]) return;
    state.nextDirection = dir;
}

function stepSnake(state: SnakeState) {
    state.direction = state.nextDirection;
    const head = state.snake[0];
    const vec = DIR_VEC[state.direction];
    const newHead = { x: head.x + vec.x, y: head.y + vec.y };

    if (newHead.x < 0 || newHead.x >= state.cols || newHead.y < 0 || newHead.y >= state.rows) {
        state.phase = "gameover";
        pushSound(state, "explosion");
        return;
    }

    const ate = newHead.x === state.food.x && newHead.y === state.food.y;
    const bodyToCheck = ate ? state.snake : state.snake.slice(0, -1);
    if (bodyToCheck.some((seg) => seg.x === newHead.x && seg.y === newHead.y)) {
        state.phase = "gameover";
        pushSound(state, "explosion");
        return;
    }

    state.snake.unshift(newHead);

    if (ate) {
        state.foodEaten += 1;
        state.score += SCORE_PER_FOOD;
        state.moveInterval = moveIntervalForFood(state.foodEaten);
        spawnFood(state);
        pushSound(state, "merge");
    } else {
        state.snake.pop();
    }
}

export function updateGame(state: SnakeState, dt: number, inputDir: Direction | null): SnakeState {
    setDirection(state, inputDir);

    if (state.phase === "ready") {
        state.phaseTimer -= dt;
        if (state.phaseTimer <= 0) {
            state.phase = "playing";
            state.phaseTimer = 0;
        }
        return state;
    }

    if (state.phase !== "playing") return state;

    state.moveAccumulator += dt;
    while (state.moveAccumulator >= state.moveInterval && state.phase === "playing") {
        state.moveAccumulator -= state.moveInterval;
        stepSnake(state);
    }

    return state;
}

export function drawGame(
    ctx: CanvasRenderingContext2D,
    state: SnakeState,
    tileSize: number,
    width: number,
    height: number
) {
    ctx.fillStyle = "#0a1408";
    ctx.fillRect(0, 0, width, height);

    for (let y = 0; y < state.rows; y++) {
        for (let x = 0; x < state.cols; x++) {
            const px = x * tileSize;
            const py = y * tileSize;
            ctx.fillStyle = (x + y) % 2 === 0 ? "#0f1f0c" : "#122412";
            ctx.fillRect(px, py, tileSize, tileSize);
        }
    }

    const fx = state.food.x * tileSize;
    const fy = state.food.y * tileSize;
    const pad = Math.max(2, tileSize * 0.12);
    ctx.fillStyle = "#ef4444";
    ctx.beginPath();
    ctx.arc(fx + tileSize / 2, fy + tileSize / 2, tileSize / 2 - pad, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#22c55e";
    ctx.fillRect(fx + tileSize / 2 - 1, fy + pad, 3, pad + 2);

    state.snake.forEach((seg, i) => {
        const sx = seg.x * tileSize;
        const sy = seg.y * tileSize;
        const inset = Math.max(1, tileSize * 0.08);
        const isHead = i === 0;
        ctx.fillStyle = isHead ? "#84cc16" : i % 2 === 0 ? "#65a30d" : "#4d7c0f";
        ctx.fillRect(sx + inset, sy + inset, tileSize - inset * 2, tileSize - inset * 2);

        if (isHead) {
            ctx.fillStyle = "#052e16";
            const eye = Math.max(2, tileSize * 0.12);
            if (state.direction === "left" || state.direction === "right") {
                ctx.fillRect(sx + tileSize / 2 - eye / 2, sy + inset + 2, eye, eye);
                ctx.fillRect(sx + tileSize / 2 - eye / 2, sy + tileSize - inset - eye - 2, eye, eye);
            } else {
                ctx.fillRect(sx + inset + 2, sy + tileSize / 2 - eye / 2, eye, eye);
                ctx.fillRect(sx + tileSize - inset - eye - 2, sy + tileSize / 2 - eye / 2, eye, eye);
            }
        }
    });

    if (state.phase === "ready") {
        ctx.fillStyle = "rgba(0,0,0,0.55)";
        ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = "#84cc16";
        ctx.font = `bold ${Math.max(14, tileSize * 0.9)}px monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("READY", width / 2, height / 2);
    }

    if (state.phase === "gameover") {
        ctx.fillStyle = "rgba(0,0,0,0.65)";
        ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = "#ef4444";
        ctx.font = `bold ${Math.max(16, tileSize)}px monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("GAME OVER", width / 2, height / 2 - tileSize * 0.4);
        ctx.fillStyle = "#fde047";
        ctx.font = `${Math.max(12, tileSize * 0.55)}px monospace`;
        ctx.fillText(`Score ${state.score}`, width / 2, height / 2 + tileSize * 0.5);
    }
}
