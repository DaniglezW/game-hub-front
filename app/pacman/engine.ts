import {
    buildMaze,
    COLS,
    GHOST_DOOR,
    GHOST_HOUSE,
    GHOST_SPAWNS,
    inGhostPen,
    isWall,
    PACMAN_START,
    posToTile,
    ROWS,
    tileCenter,
    TUNNEL_ROW,
    type MazeEntity,
} from "./maze";
import type { Direction, Ghost, GhostMode, Movable, PacmanState } from "./types";

const DIR_VEC: Record<Direction, { dc: number; dr: number }> = {
    up: { dc: 0, dr: -1 },
    down: { dc: 0, dr: 1 },
    left: { dc: -1, dr: 0 },
    right: { dc: 1, dr: 0 },
};

const OPPOSITE: Record<Direction, Direction> = {
    up: "down",
    down: "up",
    left: "right",
    right: "left",
};

const GHOST_META = [
    { name: "Blinky", color: "#FF0000", eyesColor: "#FFB8AE", scatter: { x: COLS - 2, y: 1 } },
    { name: "Pinky", color: "#FFB8FF", eyesColor: "#FFDEFF", scatter: { x: 1, y: 1 } },
    { name: "Inky", color: "#00FFFF", eyesColor: "#CCFFFF", scatter: { x: COLS - 2, y: ROWS - 2 } },
    { name: "Clyde", color: "#FFB852", eyesColor: "#FFE0B0", scatter: { x: 1, y: ROWS - 2 } },
];

const SCATTER_TIME = 7000;
const CHASE_TIME = 20000;
const FRIGHT_TIME = 6000;
const READY_TIME = 1200;
const DEATH_TIME = 2000;
const LEVEL_CLEAR_TIME = 2500;

function pushSound(state: PacmanState, event: string) {
    state.soundEvents.push(event);
}

export function layoutEntities(state: PacmanState, tileSize: number) {
    const pc = tileCenter(PACMAN_START.x, PACMAN_START.y, tileSize);
    state.pacman.x = pc.x;
    state.pacman.y = pc.y;

    state.ghosts.forEach((ghost, id) => {
        const spawn = GHOST_SPAWNS[id] ?? GHOST_SPAWNS[1];
        const c = tileCenter(spawn.x, spawn.y, tileSize);
        ghost.x = c.x;
        ghost.y = c.y;
        ghost.inHouse = spawn.inHouse;
    });
}

export function createGameState(level = 1, lives = 3, tileSize = 24): PacmanState {
    const { maze, dots } = buildMaze();
    let dotsRemaining = 0;
    for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
            if (dots[r][c]) dotsRemaining++;
        }
    }

    const state: PacmanState = {
        maze,
        dots,
        pacman: { x: 0, y: 0, dir: "left", nextDir: "left", speed: 0, active: false },
        ghosts: GHOST_META.map((meta, id) => {
            const spawn = GHOST_SPAWNS[id];
            return {
                id,
                name: meta.name,
                color: meta.color,
                eyesColor: meta.eyesColor,
                x: 0,
                y: 0,
                dir: spawn.inHouse ? "up" : "left",
                nextDir: spawn.inHouse ? "up" : "left",
                speed: 0,
                active: true,
                mode: "scatter" as GhostMode,
                scatterTarget: meta.scatter,
                inHouse: spawn.inHouse,
                releaseTimer: spawn.inHouse ? id * 2000 + 1000 : 0,
            };
        }),
        score: 0,
        lives,
        level,
        phase: "ready",
        powerTimer: 0,
        frightTimer: 0,
        globalMode: "scatter",
        globalModeTimer: SCATTER_TIME,
        dotsRemaining,
        phaseTimer: READY_TIME,
        mouthAngle: 0.2,
        dotsEaten: 0,
        ghostsEatenChain: 0,
        soundEvents: [],
    };

    layoutEntities(state, tileSize);

    if (isWall(state.maze, PACMAN_START.x, PACMAN_START.y)) {
        throw new Error(`Spawn inválido en (${PACMAN_START.x}, ${PACMAN_START.y})`);
    }

    return state;
}

function resetPositions(state: PacmanState, tileSize: number) {
    state.pacman.dir = "left";
    state.pacman.nextDir = "left";
    state.pacman.active = false;
    state.pacman.speed = pacmanSpeed(state.level);
    state.ghosts = GHOST_META.map((meta, id) => {
        const spawn = GHOST_SPAWNS[id];
        return {
            id,
            name: meta.name,
            color: meta.color,
            eyesColor: meta.eyesColor,
            x: 0,
            y: 0,
            dir: spawn.inHouse ? "up" : "left",
            nextDir: spawn.inHouse ? "up" : "left",
            speed: ghostSpeed(state.level, "scatter"),
            active: true,
            mode: state.globalMode,
            scatterTarget: meta.scatter,
            inHouse: spawn.inHouse,
            releaseTimer: spawn.inHouse ? id * 2000 + 1000 : 0,
        };
    });
    layoutEntities(state, tileSize);
}

function pacmanSpeed(level: number) {
    return 95 + level * 5;
}

function ghostSpeed(level: number, mode: GhostMode) {
    if (mode === "frightened") return 60;
    if (mode === "eaten") return 140;
    return 80 + level * 3;
}

function canMove(
    maze: PacmanState["maze"],
    col: number,
    row: number,
    dir: Direction,
    entity: MazeEntity = "pacman"
): boolean {
    const { dc, dr } = DIR_VEC[dir];
    return !isWall(maze, col + dc, row + dr, entity);
}

function atTileCenter(x: number, y: number, tileSize: number, threshold = 4): boolean {
    const { col, row } = posToTile(x, y, tileSize);
    const center = tileCenter(col, row, tileSize);
    return Math.abs(x - center.x) <= threshold && Math.abs(y - center.y) <= threshold;
}

function isAlignedToGrid(x: number, y: number, tileSize: number, threshold = 3): boolean {
    const { col, row } = posToTile(x, y, tileSize);
    const center = tileCenter(col, row, tileSize);
    return Math.abs(x - center.x) <= threshold && Math.abs(y - center.y) <= threshold;
}

function snapToCenter(entity: Movable, tileSize: number) {
    const { col, row } = posToTile(entity.x, entity.y, tileSize);
    const center = tileCenter(col, row, tileSize);
    entity.x = center.x;
    entity.y = center.y;
}

function movePacman(maze: PacmanState["maze"], pacman: Movable, dt: number, tileSize: number) {
    if (pacman.speed <= 0 || !pacman.active) return;

    let { col, row } = posToTile(pacman.x, pacman.y, tileSize);
    const alignThreshold = Math.max(2, tileSize * 0.08);

    if (isAlignedToGrid(pacman.x, pacman.y, tileSize, alignThreshold)) {
        ({ col, row } = posToTile(pacman.x, pacman.y, tileSize));

        const desired = pacman.nextDir;
        const canTurn =
            desired !== OPPOSITE[pacman.dir] &&
            canMove(maze, col, row, desired, "pacman");

        if (canTurn && desired !== pacman.dir) {
            snapToCenter(pacman, tileSize);
            pacman.dir = desired;
            ({ col, row } = posToTile(pacman.x, pacman.y, tileSize));
        }
    }

    const { dc, dr } = DIR_VEC[pacman.dir];
    const step = pacman.speed * (dt / 1000);

    if (!canMove(maze, col, row, pacman.dir, "pacman")) {
        snapToCenter(pacman, tileSize);
        return;
    }

    pacman.x += dc * step;
    pacman.y += dr * step;

    ({ col, row } = posToTile(pacman.x, pacman.y, tileSize));
    if (row === TUNNEL_ROW) {
        if (pacman.x < 0) pacman.x += COLS * tileSize;
        if (pacman.x >= COLS * tileSize) pacman.x -= COLS * tileSize;
    }

    const center = tileCenter(col, row, tileSize);
    const aheadCol = col + dc;
    const aheadRow = row + dr;
    if (isWall(maze, aheadCol, aheadRow, "pacman")) {
        const distToCenter = Math.abs(pacman.x - center.x) + Math.abs(pacman.y - center.y);
        if (distToCenter < step + 2) {
            pacman.x = center.x;
            pacman.y = center.y;
        }
    }
}

function moveEntity(
    maze: PacmanState["maze"],
    entity: Movable,
    dt: number,
    tileSize: number,
    entityKind: MazeEntity,
    allowReverse = false
) {
    if (entity.speed <= 0) return;

    let { col, row } = posToTile(entity.x, entity.y, tileSize);
    const alignThreshold = Math.max(2, tileSize * 0.08);

    if (isAlignedToGrid(entity.x, entity.y, tileSize, alignThreshold)) {
        ({ col, row } = posToTile(entity.x, entity.y, tileSize));

        const desired = entity.nextDir;
        const canTurn =
            canMove(maze, col, row, desired, entityKind) &&
            (allowReverse || desired !== OPPOSITE[entity.dir]);

        if (canTurn && desired !== entity.dir) {
            snapToCenter(entity, tileSize);
            entity.dir = desired;
            ({ col, row } = posToTile(entity.x, entity.y, tileSize));
        } else if (!canMove(maze, col, row, entity.dir, entityKind)) {
            snapToCenter(entity, tileSize);
            ({ col, row } = posToTile(entity.x, entity.y, tileSize));
            for (const d of ["up", "down", "left", "right"] as Direction[]) {
                if (canMove(maze, col, row, d, entityKind)) {
                    entity.dir = d;
                    break;
                }
            }
        }
    }

    const { dc, dr } = DIR_VEC[entity.dir];
    const step = entity.speed * (dt / 1000);

    if (!canMove(maze, col, row, entity.dir, entityKind)) {
        snapToCenter(entity, tileSize);
        return;
    }

    entity.x += dc * step;
    entity.y += dr * step;

    ({ col, row } = posToTile(entity.x, entity.y, tileSize));
    if (row === TUNNEL_ROW) {
        if (entity.x < 0) entity.x += COLS * tileSize;
        if (entity.x >= COLS * tileSize) entity.x -= COLS * tileSize;
    }

    const center = tileCenter(col, row, tileSize);
    const aheadCol = col + dc;
    const aheadRow = row + dr;
    if (isWall(maze, aheadCol, aheadRow, entityKind)) {
        const distToCenter = Math.abs(entity.x - center.x) + Math.abs(entity.y - center.y);
        if (distToCenter < step + 2) {
            entity.x = center.x;
            entity.y = center.y;
        }
    }
}

function dirTowardTarget(
    maze: PacmanState["maze"],
    col: number,
    row: number,
    targetCol: number,
    targetRow: number,
    ghost: Ghost,
    allowReverse: boolean
): Direction {
    const allDirs: Direction[] = ["up", "down", "left", "right"];
    let options = allDirs.filter((d) => {
        if (!allowReverse && d === OPPOSITE[ghost.dir]) return false;
        return canMove(maze, col, row, d, "ghost");
    });

    if (options.length === 0) {
        options = allDirs.filter((d) => canMove(maze, col, row, d, "ghost"));
    }
    if (options.length === 0) return ghost.dir;

    let best = options[0];
    let bestDist = Infinity;
    for (const d of options) {
        const { dc, dr } = DIR_VEC[d];
        const dist = (col + dc - targetCol) ** 2 + (row + dr - targetRow) ** 2;
        if (dist < bestDist) {
            bestDist = dist;
            best = d;
        }
    }
    return best;
}

function chooseEatenGhostDir(state: PacmanState, ghost: Ghost, tileSize: number): Direction {
    const { col, row } = posToTile(ghost.x, ghost.y, tileSize);

    if (inGhostPen(col, row)) {
        const spawn = GHOST_SPAWNS[ghost.id] ?? GHOST_SPAWNS[1];
        return dirTowardTarget(state.maze, col, row, spawn.x, spawn.y, ghost, true);
    }

    if (col !== GHOST_DOOR.x) {
        return dirTowardTarget(state.maze, col, row, GHOST_DOOR.x, row, ghost, true);
    }

    if (row < GHOST_DOOR.y) {
        return canMove(state.maze, col, row, "down", "ghost") ? "down" : ghost.dir;
    }
    if (row === GHOST_DOOR.y) {
        return canMove(state.maze, col, row, "down", "ghost") ? "down" : "up";
    }

    return canMove(state.maze, col, row, "up", "ghost")
        ? "up"
        : dirTowardTarget(state.maze, col, row, GHOST_DOOR.x, GHOST_DOOR.y, ghost, true);
}

function respawnGhostFromEaten(ghost: Ghost, state: PacmanState, tileSize: number) {
    const spawn = GHOST_SPAWNS[ghost.id] ?? GHOST_SPAWNS[1];
    const c = tileCenter(spawn.x, spawn.y, tileSize);
    ghost.x = c.x;
    ghost.y = c.y;
    ghost.mode = state.globalMode;
    ghost.inHouse = spawn.inHouse;
    ghost.releaseTimer = spawn.inHouse ? ghost.id * 2000 + 1000 : 0;
    ghost.dir = spawn.inHouse ? "up" : "left";
    ghost.nextDir = ghost.dir;
    ghost.speed = ghostSpeed(state.level, ghost.mode);
}

function tryCompleteEatenReturn(ghost: Ghost, state: PacmanState, tileSize: number) {
    if (ghost.mode !== "eaten") return;

    const { col, row } = posToTile(ghost.x, ghost.y, tileSize);
    if (!inGhostPen(col, row)) return;

    const spawn = GHOST_SPAWNS[ghost.id] ?? GHOST_SPAWNS[1];
    const atSpawn = col === spawn.x && row === spawn.y;
    const nearSpawn =
        Math.abs(col - spawn.x) + Math.abs(row - spawn.y) <= 1 &&
        isAlignedToGrid(ghost.x, ghost.y, tileSize, Math.max(3, tileSize * 0.15));

    if (atSpawn || nearSpawn) {
        respawnGhostFromEaten(ghost, state, tileSize);
    }
}

function moveEatenGhost(maze: PacmanState["maze"], ghost: Ghost, dt: number, tileSize: number, state: PacmanState) {
    if (ghost.speed <= 0) return;

    let { col, row } = posToTile(ghost.x, ghost.y, tileSize);
    const alignThreshold = Math.max(2, tileSize * 0.08);

    if (isAlignedToGrid(ghost.x, ghost.y, tileSize, alignThreshold)) {
        snapToCenter(ghost, tileSize);
        ({ col, row } = posToTile(ghost.x, ghost.y, tileSize));
        ghost.dir = chooseEatenGhostDir(state, ghost, tileSize);
        ghost.nextDir = ghost.dir;
    }

    const { dc, dr } = DIR_VEC[ghost.dir];
    const step = ghost.speed * (dt / 1000);

    if (!canMove(maze, col, row, ghost.dir, "ghost")) {
        snapToCenter(ghost, tileSize);
        ghost.dir = chooseEatenGhostDir(state, ghost, tileSize);
        ghost.nextDir = ghost.dir;
        return;
    }

    ghost.x += dc * step;
    ghost.y += dr * step;

    ({ col, row } = posToTile(ghost.x, ghost.y, tileSize));
    if (row === TUNNEL_ROW) {
        if (ghost.x < 0) ghost.x += COLS * tileSize;
        if (ghost.x >= COLS * tileSize) ghost.x -= COLS * tileSize;
    }

    const center = tileCenter(col, row, tileSize);
    const aheadCol = col + dc;
    const aheadRow = row + dr;
    if (isWall(maze, aheadCol, aheadRow, "ghost")) {
        const distToCenter = Math.abs(ghost.x - center.x) + Math.abs(ghost.y - center.y);
        if (distToCenter < step + 2) {
            ghost.x = center.x;
            ghost.y = center.y;
        }
    }

    tryCompleteEatenReturn(ghost, state, tileSize);
}

function chooseGhostDir(state: PacmanState, ghost: Ghost, tileSize: number): Direction {
    const { col, row } = posToTile(ghost.x, ghost.y, tileSize);
    const options: Direction[] = (["up", "down", "left", "right"] as Direction[]).filter(
        (d) => d !== OPPOSITE[ghost.dir] && canMove(state.maze, col, row, d, "ghost")
    );

    if (options.length === 0) {
        return (
            (["up", "down", "left", "right"] as Direction[]).find((d) =>
                canMove(state.maze, col, row, d, "ghost")
            ) ?? ghost.dir
        );
    }

    if (ghost.mode === "frightened") {
        return options[Math.floor(Math.random() * options.length)];
    }

    const target = ghostTarget(state, ghost, tileSize);
    let best = options[0];
    let bestDist = Infinity;
    for (const d of options) {
        const { dc, dr } = DIR_VEC[d];
        const dist = (col + dc - target.x) ** 2 + (row + dr - target.y) ** 2;
        if (dist < bestDist) {
            bestDist = dist;
            best = d;
        }
    }
    return best;
}

function ghostTarget(state: PacmanState, ghost: Ghost, tileSize: number) {
    const pTile = posToTile(state.pacman.x, state.pacman.y, tileSize);

    if (ghost.mode === "eaten") return GHOST_HOUSE;
    if (ghost.mode === "scatter" || ghost.mode === "frightened") return ghost.scatterTarget;

    if (ghost.id === 0) return { x: pTile.col, y: pTile.row };
    if (ghost.id === 1) {
        const { dc, dr } = DIR_VEC[state.pacman.dir];
        return { x: pTile.col + dc * 4, y: pTile.row + dr * 4 };
    }
    if (ghost.id === 2) {
        return { x: Math.floor((pTile.col + GHOST_HOUSE.x) / 2), y: Math.floor((pTile.row + GHOST_HOUSE.y) / 2) };
    }
    const dist = Math.hypot(pTile.col - ghost.scatterTarget.x, pTile.row - ghost.scatterTarget.y);
    return dist > 8 ? { x: pTile.col, y: pTile.row } : ghost.scatterTarget;
}

function eatDot(state: PacmanState, tileSize: number) {
    const { col, row } = posToTile(state.pacman.x, state.pacman.y, tileSize);
    if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return;
    if (!state.dots[row][col]) return;

    state.dots[row][col] = false;
    state.dotsRemaining--;
    state.dotsEaten++;

    if (state.maze[row][col] === 2) {
        state.score += 50;
        state.frightTimer = FRIGHT_TIME;
        state.powerTimer = FRIGHT_TIME;
        state.ghostsEatenChain = 0;
        state.ghosts.forEach((g) => {
            if (g.mode !== "eaten") g.mode = "frightened";
        });
        pushSound(state, "pac:power");
    } else {
        state.score += 10;
        pushSound(state, "waka");
    }
}

function updateGhostModes(state: PacmanState, dt: number) {
    if (state.frightTimer > 0) {
        state.frightTimer -= dt;
        state.powerTimer = state.frightTimer;
        if (state.frightTimer <= 0) {
            state.ghosts.forEach((g) => {
                if (g.mode === "frightened") g.mode = state.globalMode;
            });
        }
    } else {
        state.globalModeTimer -= dt;
        if (state.globalModeTimer <= 0) {
            state.globalMode = state.globalMode === "scatter" ? "chase" : "scatter";
            state.globalModeTimer = state.globalMode === "scatter" ? SCATTER_TIME : CHASE_TIME;
            state.ghosts.forEach((g) => {
                if (g.mode !== "frightened" && g.mode !== "eaten") g.mode = state.globalMode;
            });
        }
    }
}

function checkCollisions(state: PacmanState, tileSize: number): "none" | "death" | "eatGhost" {
    for (const ghost of state.ghosts) {
        const dist = Math.hypot(state.pacman.x - ghost.x, state.pacman.y - ghost.y);
        if (dist > tileSize * 0.55) continue;

        if (ghost.mode === "frightened") {
            ghost.mode = "eaten";
            ghost.inHouse = false;
            state.ghostsEatenChain++;
            state.score += [200, 400, 800, 1600][Math.min(state.ghostsEatenChain - 1, 3)];
            const returnDir = chooseEatenGhostDir(state, ghost, tileSize);
            ghost.dir = returnDir;
            ghost.nextDir = returnDir;
            pushSound(state, "pac:ghost");
            return "eatGhost";
        }
        if (ghost.mode !== "eaten") return "death";
    }
    return "none";
}

export function updateGame(
    state: PacmanState,
    dt: number,
    tileSize: number,
    inputDir: Direction | null
): PacmanState {
    if (inputDir) {
        state.pacman.nextDir = inputDir;
        if (!state.pacman.active) {
            state.pacman.active = true;
            state.pacman.dir = inputDir;
        }
    }

    state.phaseTimer -= dt;

    if (state.phase === "ready") {
        if (state.phaseTimer <= 0) {
            state.phase = "playing";
            state.pacman.speed = pacmanSpeed(state.level);
            state.ghosts.forEach((g) => {
                g.speed = ghostSpeed(state.level, g.mode);
            });
        }
        state.mouthAngle = 0.15 + Math.abs(Math.sin(Date.now() / 120)) * 0.45;
        return state;
    }

    if (state.phase === "dying") {
        state.mouthAngle = 0.05;
        if (state.phaseTimer <= 0) {
            state.lives--;
            if (state.lives <= 0) {
                state.phase = "gameover";
            } else {
                resetPositions(state, tileSize);
                state.phase = "ready";
                state.phaseTimer = READY_TIME;
                state.pacman.speed = 0;
                state.ghosts.forEach((g) => { g.speed = 0; });
            }
        }
        return state;
    }

    if (state.phase === "levelclear") {
        if (state.phaseTimer <= 0) {
            const score = state.score;
            const dotsEaten = state.dotsEaten;
            const lives = state.lives;
            const nextLevel = state.level + 1;
            Object.assign(state, createGameState(nextLevel, lives, tileSize));
            state.score = score + 1000;
            state.dotsEaten = dotsEaten;
            state.phase = "ready";
            state.phaseTimer = READY_TIME;
        }
        return state;
    }

    if (state.phase !== "playing") return state;

    state.pacman.speed = pacmanSpeed(state.level);
    movePacman(state.maze, state.pacman, dt, tileSize);

    updateGhostModes(state, dt);

    state.ghosts.forEach((ghost) => {
        if (ghost.mode === "eaten") {
            ghost.speed = ghostSpeed(state.level, "eaten");
            moveEatenGhost(state.maze, ghost, dt, tileSize, state);
            return;
        }

        if (ghost.inHouse) {
            ghost.releaseTimer -= dt;
            if (ghost.releaseTimer <= 0) {
                ghost.inHouse = false;
                ghost.nextDir = "up";
                ghost.dir = "up";
                ghost.speed = ghostSpeed(state.level, ghost.mode);
            } else {
                ghost.speed = ghostSpeed(state.level, ghost.mode) * 0.45;
                const tile = posToTile(ghost.x, ghost.y, tileSize);
                const bounce = ghost.dir === "up" ? "down" : "up";
                if (canMove(state.maze, tile.col, tile.row, bounce, "ghost")) {
                    ghost.dir = bounce;
                    ghost.nextDir = bounce;
                }
                moveEntity(state.maze, ghost, dt, tileSize, "ghost", true);
                return;
            }
        }

        ghost.speed = ghostSpeed(state.level, ghost.mode);
        if (atTileCenter(ghost.x, ghost.y, tileSize, Math.max(3, tileSize * 0.15))) {
            ghost.nextDir = chooseGhostDir(state, ghost, tileSize);
        }
        moveEntity(
            state.maze,
            ghost,
            dt,
            tileSize,
            "ghost",
            ghost.mode === "frightened"
        );
    });

    if (atTileCenter(state.pacman.x, state.pacman.y, tileSize)) {
        eatDot(state, tileSize);
    }

    state.mouthAngle = 0.12 + Math.abs(Math.sin(Date.now() / 80)) * 0.55;

    if (checkCollisions(state, tileSize) === "death") {
        state.phase = "dying";
        state.phaseTimer = DEATH_TIME;
        state.pacman.speed = 0;
        pushSound(state, "pac:death");
        return state;
    }

    if (state.dotsRemaining <= 0) {
        state.phase = "levelclear";
        state.phaseTimer = LEVEL_CLEAR_TIME;
        pushSound(state, "pac:level");
    }

    return state;
}

export function drawGame(
    ctx: CanvasRenderingContext2D,
    state: PacmanState,
    tileSize: number,
    width: number,
    height: number
) {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, width, height);

    for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
            const tile = state.maze[r][c];
            if (tile === 0) {
                ctx.fillStyle = "#1a2bff";
                ctx.strokeStyle = "#5c7cff";
                ctx.lineWidth = 1.5;
                roundRect(ctx, c * tileSize + 1, r * tileSize + 1, tileSize - 2, tileSize - 2, 3);
                ctx.fill();
                ctx.stroke();
            } else if (inGhostPen(c, r) || tile === 4) {
                ctx.fillStyle = "#2a1428";
                ctx.fillRect(c * tileSize + 1, r * tileSize + 1, tileSize - 2, tileSize - 2);
            }
        }
    }

    for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
            if (state.maze[r][c] === 4) {
                ctx.fillStyle = "#ffb8cb";
                ctx.fillRect(c * tileSize + 4, r * tileSize + tileSize * 0.35, tileSize - 8, tileSize * 0.3);
            }
        }
    }

    for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
            if (!state.dots[r][c]) continue;
            const cx = c * tileSize + tileSize / 2;
            const cy = r * tileSize + tileSize / 2;
            if (state.maze[r][c] === 2) {
                ctx.fillStyle = state.frightTimer > 0 && Math.floor(Date.now() / 200) % 2 === 0 ? "#fff" : "#ffb897";
                ctx.beginPath();
                ctx.arc(cx, cy, tileSize * 0.22, 0, Math.PI * 2);
                ctx.fill();
            } else {
                ctx.fillStyle = "#ffb897";
                ctx.beginPath();
                ctx.arc(cx, cy, tileSize * 0.09, 0, Math.PI * 2);
                ctx.fill();
            }
        }
    }

    state.ghosts.forEach((ghost) => drawGhost(ctx, ghost, tileSize, state.frightTimer));

    if (state.phase !== "dying" || Math.floor(Date.now() / 200) % 2 === 0) {
        drawPacman(ctx, state.pacman, tileSize, state.mouthAngle);
    }

    if (state.phase === "ready" && state.phaseTimer > 0) {
        ctx.fillStyle = "#FFFF00";
        ctx.font = `bold ${Math.max(12, tileSize * 0.85)}px monospace`;
        ctx.textAlign = "center";
        ctx.fillText("READY!", (COLS * tileSize) / 2, (ROWS * tileSize) / 2 + tileSize * 0.3);
    }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

function drawPacman(ctx: CanvasRenderingContext2D, pac: Movable, tileSize: number, mouth: number) {
    const rot = { up: -Math.PI / 2, down: Math.PI / 2, left: Math.PI, right: 0 }[pac.dir];
    ctx.save();
    ctx.translate(pac.x, pac.y);
    ctx.rotate(rot);
    ctx.fillStyle = "#FFFF00";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, tileSize * 0.42, mouth * Math.PI, (2 - mouth) * Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
}

function drawGhost(ctx: CanvasRenderingContext2D, ghost: Ghost, tileSize: number, frightTimer: number) {
    const r = tileSize * 0.42;
    if (ghost.mode === "eaten") {
        drawGhostEyes(ctx, ghost, tileSize);
        return;
    }

    let bodyColor = ghost.color;
    if (ghost.mode === "frightened") {
        bodyColor = frightTimer < 2000 && Math.floor(Date.now() / 180) % 2 === 0 ? "#fff" : "#2121ff";
    }

    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.arc(ghost.x, ghost.y - 2, r, Math.PI, 0);
    ctx.lineTo(ghost.x + r, ghost.y + r);
    for (let i = 0; i < 3; i++) {
        const sx = ghost.x + r - ((2 * r) / 2.5) * i;
        ctx.lineTo(sx, ghost.y + r - (i % 2 === 0 ? 4 : 0));
    }
    ctx.lineTo(ghost.x - r, ghost.y + r);
    ctx.closePath();
    ctx.fill();

    drawGhostEyes(ctx, ghost, tileSize, ghost.mode === "frightened");
}

function drawGhostEyes(ctx: CanvasRenderingContext2D, ghost: Ghost, tileSize: number, frightened = false) {
    const eyeOff = { up: { x: 0, y: -2 }, down: { x: 0, y: 2 }, left: { x: -2, y: 0 }, right: { x: 2, y: 0 } }[ghost.dir];
    const ex = tileSize * 0.14;
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(ghost.x - ex, ghost.y - 4, tileSize * 0.12, 0, Math.PI * 2);
    ctx.arc(ghost.x + ex, ghost.y - 4, tileSize * 0.12, 0, Math.PI * 2);
    ctx.fill();
    if (!frightened) {
        ctx.fillStyle = "#00f";
        ctx.beginPath();
        ctx.arc(ghost.x - ex + eyeOff.x, ghost.y - 4 + eyeOff.y, tileSize * 0.06, 0, Math.PI * 2);
        ctx.arc(ghost.x + ex + eyeOff.x, ghost.y - 4 + eyeOff.y, tileSize * 0.06, 0, Math.PI * 2);
        ctx.fill();
    }
}

export { READY_TIME };
