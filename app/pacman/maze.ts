import type { Tile } from "./types";

export const COLS = 19;
export const ROWS = 19;

/** # pared · punto · o power · espacio (sin punto) · = puerta fantasmas */
const RAW = [
    "###################",
    "#........#........#",
    "#.##.###.#.###.##.#",
    "#o#    #.# #    #o#",
    "#.# ##.#.# # ## #.#",
    "#  .  .....  .    #",
    "#.#####.#####.#####",
    "#.....  ...  .....#",
    "#..... ##=## .....#",
    "#..... #   # .....#",
    "#..... #   # .....#",
    "#..... #   # .....#",
    "#..... ##### .....#",
    "#  .     .     .  #",
    "#. ###.#.#.#. ### #",
    "# ..  .  #  .  .. #",
    "#o ### # ### # ##o#",
    "#.................#",
    "###################",
];

function parseChar(c: string): Tile {
    if (c === "#") return 0;
    if (c === ".") return 1;
    if (c === "o") return 2;
    if (c === "=") return 4;
    return 3;
}

export function buildMaze(): { maze: Tile[][]; dots: boolean[][] } {
    const maze: Tile[][] = [];
    const dots: boolean[][] = [];

    for (let r = 0; r < ROWS; r++) {
        const row = RAW[r] ?? "#".repeat(COLS);
        if (row.length !== COLS) {
            throw new Error(`Fila ${r} del laberinto tiene ${row.length} columnas, se esperaban ${COLS}`);
        }
        const mazeRow: Tile[] = [];
        const dotRow: boolean[] = [];
        for (let c = 0; c < COLS; c++) {
            const tile = parseChar(row[c] ?? "#");
            mazeRow.push(tile);
            dotRow.push(tile === 1 || tile === 2);
        }
        maze.push(mazeRow);
        dots.push(dotRow);
    }

    return { maze, dots };
}

export const PACMAN_START = { x: 9, y: 17 };
export const GHOST_HOUSE = { x: 9, y: 10 };
export const GHOST_DOOR = { x: 9, y: 8 };
export const TUNNEL_ROW = 13;

/** Zona interior de la cárcel (solo fantasmas) */
export const GHOST_PEN = { left: 8, right: 10, top: 9, bottom: 11 };

export const GHOST_SPAWNS = [
    { x: 9, y: 7, inHouse: false },
    { x: 9, y: 10, inHouse: true },
    { x: 8, y: 10, inHouse: true },
    { x: 10, y: 10, inHouse: true },
] as const;

export type MazeEntity = "pacman" | "ghost";

export function inGhostPen(col: number, row: number): boolean {
    return col >= GHOST_PEN.left && col <= GHOST_PEN.right && row >= GHOST_PEN.top && row <= GHOST_PEN.bottom;
}

export function isWall(maze: Tile[][], col: number, row: number, entity: MazeEntity = "pacman"): boolean {
    if (row < 0 || row >= ROWS) return true;
    if (col < 0 || col >= COLS) return row !== TUNNEL_ROW;
    if (col >= COLS) return row !== TUNNEL_ROW;

    const tile = maze[row][col];
    if (tile === 0) return true;

    if (entity === "pacman") {
        if (inGhostPen(col, row)) return true;
        if (tile === 4) return true;
    }

    return false;
}

export function tileCenter(col: number, row: number, tileSize: number) {
    return {
        x: col * tileSize + tileSize / 2,
        y: row * tileSize + tileSize / 2,
    };
}

export function posToTile(x: number, y: number, tileSize: number) {
    return {
        col: Math.floor(x / tileSize),
        row: Math.floor(y / tileSize),
    };
}
