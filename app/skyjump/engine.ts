import type { Platform, SkyJumpState } from "./types";

export const WORLD_W = 360;

const PLAYER_W = 34;
const PLAYER_H = 34;
const PLATFORM_H = 14;
const GRAVITY = 1280;
const JUMP_V = 760;
const SPRING_JUMP_V = 1120;
const MOVE_SPEED = 260;
const READY_MS = 900;

interface DifficultyParams {
    minGap: number;
    maxGap: number;
    minW: number;
    maxW: number;
    movingChance: number;
    movingSpeed: number;
    springChance: number;
}

/** Dificultad moderada por fase de fondo (0 = inicio … 5 = zona cósmica) */
const DIFFICULTY_BY_TIER: DifficultyParams[] = [
    { minGap: 52, maxGap: 84, minW: 48, maxW: 68, movingChance: 0.22, movingSpeed: 52, springChance: 0.14 },
    { minGap: 56, maxGap: 88, minW: 46, maxW: 64, movingChance: 0.26, movingSpeed: 58, springChance: 0.12 },
    { minGap: 60, maxGap: 92, minW: 44, maxW: 62, movingChance: 0.30, movingSpeed: 64, springChance: 0.11 },
    { minGap: 64, maxGap: 96, minW: 42, maxW: 58, movingChance: 0.34, movingSpeed: 68, springChance: 0.10 },
    { minGap: 68, maxGap: 100, minW: 40, maxW: 54, movingChance: 0.36, movingSpeed: 72, springChance: 0.09 },
    { minGap: 72, maxGap: 104, minW: 38, maxW: 50, movingChance: 0.38, movingSpeed: 76, springChance: 0.08 },
];

/** Unidades físicas → metros mostrados (más bajo = subida más lenta) */
const METERS_PER_UNIT = 0.038;

/** Transición de fondo por altitud en metros mostrados */
const ALT_SKY = 350;
const ALT_DUSK = 750;
const ALT_STARS = 1200;
const ALT_PLANETS = 1900;
const ALT_FINAL = 2600;

function toDisplayMeters(worldAlt: number): number {
    return Math.max(0, Math.floor(worldAlt * METERS_PER_UNIT));
}

function getDifficultyTier(displayMeters: number): number {
    if (displayMeters >= ALT_FINAL) return 5;
    if (displayMeters >= ALT_PLANETS) return 4;
    if (displayMeters >= ALT_STARS) return 3;
    if (displayMeters >= ALT_DUSK) return 2;
    if (displayMeters >= ALT_SKY) return 1;
    return 0;
}

function difficultyAtWorldAlt(worldAlt: number): DifficultyParams {
    return DIFFICULTY_BY_TIER[getDifficultyTier(toDisplayMeters(worldAlt))];
}

function pushSound(state: SkyJumpState, event: string) {
    state.soundEvents.push(event);
}

function rand(min: number, max: number) {
    return min + Math.random() * (max - min);
}

function platformTop(plat: Platform) {
    return plat.alt + PLATFORM_H;
}

function spawnPlatformAtTop(top: number, tier: number, allowSpring = true): Platform {
    const d = DIFFICULTY_BY_TIER[Math.min(tier, DIFFICULTY_BY_TIER.length - 1)];
    const w = rand(d.minW, d.maxW);
    const x = rand(8, WORLD_W - w - 8);
    const moving = Math.random() < d.movingChance;

    if (moving) {
        return {
            x,
            alt: top - PLATFORM_H,
            w,
            kind: "moving",
            vx: Math.random() < 0.5 ? -d.movingSpeed : d.movingSpeed,
        };
    }

    const spring = allowSpring && Math.random() < d.springChance;
    return {
        x,
        alt: top - PLATFORM_H,
        w,
        kind: spring ? "spring" : "normal",
        vx: 0,
    };
}

function ensurePlatforms(state: SkyJumpState) {
    const tier = getDifficultyTier(toDisplayMeters(state.player.alt));
    const d = DIFFICULTY_BY_TIER[tier];
    const targetTop = state.cameraAlt + state.height * 0.75;
    let highestTop = Math.max(...state.platforms.map(platformTop));

    while (highestTop < targetTop) {
        highestTop += rand(d.minGap, d.maxGap);
        state.platforms.push(spawnPlatformAtTop(highestTop, tier));
    }

    const minAlt = state.cameraAlt - 100;
    state.platforms = state.platforms.filter((p) => platformTop(p) >= minAlt);
}

export function createGameState(width: number, height: number): SkyJumpState {
    const startTop = 48;
    const startPlat: Platform = {
        x: WORLD_W / 2 - 55,
        alt: startTop - PLATFORM_H,
        w: 110,
        kind: "normal",
        vx: 0,
    };

    const platforms: Platform[] = [startPlat];
    let top = startTop;
    const startDiff = difficultyAtWorldAlt(startTop);
    for (let i = 0; i < 5; i++) {
        top += rand(startDiff.minGap, startDiff.maxGap);
        platforms.push(spawnPlatformAtTop(top, 0, false));
    }

    const state: SkyJumpState = {
        width,
        height,
        worldW: WORLD_W,
        player: {
            x: WORLD_W / 2 - PLAYER_W / 2,
            alt: startTop,
            vx: 0,
            vy: 0,
            w: PLAYER_W,
            h: PLAYER_H,
        },
        platforms,
        cameraAlt: 0,
        score: 0,
        maxHeight: 0,
        platformsJumped: 0,
        nextSpawnAlt: top,
        phase: "ready",
        phaseTimer: READY_MS,
        moveInput: 0,
        soundEvents: [],
    };

    return state;
}

export function resetGameState(state: SkyJumpState) {
    const fresh = createGameState(state.width, state.height);
    Object.assign(state, fresh);
}

function wrapX(state: SkyJumpState) {
    const p = state.player;
    if (p.x + p.w < 0) p.x = state.worldW - p.w;
    if (p.x > state.worldW) p.x = 0;
}

function updateCamera(state: SkyJumpState) {
    const target = state.player.alt - state.height * 0.52;
    if (target > state.cameraAlt) {
        state.cameraAlt = target;
    }
}

function tryLand(state: SkyJumpState, sec: number) {
    const p = state.player;
    if (p.vy > 55) return;

    const feet = p.alt;
    const prevFeet = feet - p.vy * sec;
    const minFeet = Math.min(feet, prevFeet);
    const maxFeet = Math.max(feet, prevFeet);
    const playerLeft = p.x + 2;
    const playerRight = p.x + p.w - 2;

    let bestPlat: Platform | null = null;
    let bestTop = -Infinity;

    for (const plat of state.platforms) {
        const top = platformTop(plat);
        if (playerRight <= plat.x + 1 || playerLeft >= plat.x + plat.w - 1) continue;

        const crossed = top >= minFeet - 12 && top <= maxFeet + 8;
        const snap = p.vy <= 40 && feet >= top - 16 && feet <= top + 8;

        if (!crossed && !snap) continue;
        if (top > bestTop) {
            bestTop = top;
            bestPlat = plat;
        }
    }

    if (!bestPlat) return;

    p.alt = bestTop;
    p.vy = bestPlat.kind === "spring" ? SPRING_JUMP_V : JUMP_V;
    if (bestPlat.kind === "moving") {
        p.vx += bestPlat.vx * 0.45;
    }
    state.platformsJumped += 1;
    const meters = toDisplayMeters(state.player.alt);
    state.score = meters;
    state.maxHeight = Math.max(state.maxHeight, meters);
    pushSound(state, bestPlat.kind === "spring" ? "spring" : "bounce");
}

export function updateGame(state: SkyJumpState, dt: number, moveInput: number): SkyJumpState {
    state.moveInput = moveInput;

    if (state.phase === "ready") {
        state.phaseTimer -= dt;
        if (state.phaseTimer <= 0) {
            state.phase = "playing";
            state.player.vy = JUMP_V;
            pushSound(state, "bounce");
        }
        return state;
    }

    if (state.phase !== "playing") return state;

    const p = state.player;
    const sec = dt / 1000;

    p.vx = moveInput * MOVE_SPEED;
    p.vy -= GRAVITY * sec;
    p.x += p.vx * sec;
    p.alt += p.vy * sec;

    wrapX(state);

    for (const plat of state.platforms) {
        if (plat.kind === "moving") {
            plat.x += plat.vx * sec;
            if (plat.x <= 4 || plat.x + plat.w >= state.worldW - 4) {
                plat.vx *= -1;
                plat.x = Math.max(4, Math.min(plat.x, state.worldW - plat.w - 4));
            }
        }
    }

    tryLand(state, sec);
    updateCamera(state);
    ensurePlatforms(state);

    const meters = toDisplayMeters(p.alt);
    state.score = Math.max(state.score, meters);
    state.maxHeight = Math.max(state.maxHeight, meters);

    const fallLine = state.cameraAlt - 60;
    if (p.alt < fallLine) {
        state.phase = "gameover";
        pushSound(state, "explosion");
    }

    return state;
}

function worldToScreen(state: SkyJumpState, alt: number, canvasH: number) {
    return canvasH - (alt - state.cameraAlt);
}

function clamp01(v: number) {
    return Math.max(0, Math.min(1, v));
}

function lerp(a: number, b: number, t: number) {
    return a + (b - a) * t;
}

function lerpColor(c1: string, c2: string, t: number) {
    const parse = (hex: string) => {
        const n = parseInt(hex.slice(1), 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    };
    const [r1, g1, b1] = parse(c1);
    const [r2, g2, b2] = parse(c2);
    const r = Math.round(lerp(r1, r2, t));
    const g = Math.round(lerp(g1, g2, t));
    const b = Math.round(lerp(b1, b2, t));
    return `rgb(${r},${g},${b})`;
}

function starHash(seed: number): number {
    let n = (seed ^ 0x9e3779b9) >>> 0;
    n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
    n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
    n ^= n >>> 16;
    return (n >>> 0) / 4294967296;
}

function drawStarField(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    alpha: number,
    count: number
) {
    if (alpha <= 0.02) return;

    for (let i = 0; i < count; i++) {
        const r1 = starHash(i * 3 + 1);
        const r2 = starHash(i * 3 + 2);
        const r3 = starHash(i * 3 + 3);
        const r4 = starHash(i * 997 + 17);
        const r5 = starHash(i * 131 + 41);

        const sx = r1 * width;
        const sy = r2 * height;
        const roll = r3;

        let radius = 0.55;
        let glow = false;
        if (roll > 0.94) {
            radius = 1.8;
            glow = true;
        } else if (roll > 0.86) {
            radius = 1.15;
        } else if (roll > 0.72) {
            radius = 0.85;
        }

        const lum = 0.18 + r4 * 0.72;
        let red = 255;
        let green = 255;
        let blue = 255;
        if (r5 > 0.93) {
            red = 186;
            green = 214;
            blue = 255;
        } else if (r5 > 0.88) {
            red = 255;
            green = 244;
            blue = 214;
        } else if (r5 > 0.84) {
            red = 214;
            green = 226;
            blue = 255;
        }

        const a = alpha * lum;
        if (glow) {
            const grd = ctx.createRadialGradient(sx, sy, 0, sx, sy, radius * 3.2);
            grd.addColorStop(0, `rgba(${red},${green},${blue},${a})`);
            grd.addColorStop(0.35, `rgba(${red},${green},${blue},${a * 0.35})`);
            grd.addColorStop(1, `rgba(${red},${green},${blue},0)`);
            ctx.fillStyle = grd;
            ctx.beginPath();
            ctx.arc(sx, sy, radius * 3.2, 0, Math.PI * 2);
            ctx.fill();
        }

        ctx.fillStyle = `rgba(${red},${green},${blue},${Math.min(1, a * 1.15)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, radius, 0, Math.PI * 2);
        ctx.fill();
    }
}

function drawBoostPlatform(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    scale: number
) {
    ctx.fillStyle = "#166534";
    ctx.strokeStyle = "#14532d";
    ctx.lineWidth = 2;
    roundRect(ctx, sx, sy, sw, sh, 6 * scale);
    ctx.fill();
    ctx.stroke();

    const padX = sw * 0.12;
    const matX = sx + padX;
    const matW = sw - padX * 2;
    const matY = sy + sh * 0.22;
    const matH = sh * 0.58;

    const matGrad = ctx.createLinearGradient(matX, matY, matX, matY + matH);
    matGrad.addColorStop(0, "#86efac");
    matGrad.addColorStop(0.5, "#4ade80");
    matGrad.addColorStop(1, "#22c55e");
    ctx.fillStyle = matGrad;
    roundRect(ctx, matX, matY, matW, matH, 4 * scale);
    ctx.fill();

    ctx.strokeStyle = "rgba(21,128,61,0.55)";
    ctx.lineWidth = 1.2 * scale;
    for (let i = 0; i < 4; i++) {
        const lx = matX + (matW / 4) * i + matW / 8;
        ctx.beginPath();
        ctx.moveTo(lx, matY + matH * 0.15);
        ctx.quadraticCurveTo(lx + matW * 0.06, matY + matH * 0.5, lx, matY + matH * 0.85);
        ctx.stroke();
    }

    const cx = sx + sw / 2;
    const arrowBaseY = sy - sh * 0.15;
    const arrowH = sh * 1.35;
    const arrowW = sw * 0.22;

    ctx.fillStyle = "rgba(74,222,128,0.25)";
    ctx.beginPath();
    ctx.ellipse(cx, sy + sh * 0.5, sw * 0.34, sh * 1.1, 0, 0, Math.PI * 2);
    ctx.fill();

    const drawChevron = (y: number, size: number, opacity: number) => {
        ctx.strokeStyle = `rgba(34,197,94,${opacity})`;
        ctx.fillStyle = `rgba(187,247,208,${opacity * 0.85})`;
        ctx.lineWidth = 2.2 * scale;
        ctx.beginPath();
        ctx.moveTo(cx, y - size);
        ctx.lineTo(cx - arrowW * 0.55, y + size * 0.15);
        ctx.lineTo(cx - arrowW * 0.18, y + size * 0.15);
        ctx.lineTo(cx - arrowW * 0.18, y + size * 0.55);
        ctx.lineTo(cx + arrowW * 0.18, y + size * 0.55);
        ctx.lineTo(cx + arrowW * 0.18, y + size * 0.15);
        ctx.lineTo(cx + arrowW * 0.55, y + size * 0.15);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
    };

    drawChevron(arrowBaseY - arrowH * 0.45, arrowH * 0.22, 0.55);
    drawChevron(arrowBaseY - arrowH * 0.05, arrowH * 0.28, 0.95);
}

function drawFinalBackground(ctx: CanvasRenderingContext2D, width: number, height: number) {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, "#1e0a3c");
    grad.addColorStop(0.55, "#312e81");
    grad.addColorStop(1, "#0f172a");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    drawStarField(ctx, width, height, 1, 140);

    const planets = [
        { x: 0.18, y: 0.22, r: 38, color: "#f97316", ring: false },
        { x: 0.78, y: 0.35, r: 28, color: "#60a5fa", ring: true },
        { x: 0.52, y: 0.72, r: 52, color: "#a855f7", ring: false },
        { x: 0.32, y: 0.55, r: 18, color: "#94a3b8", ring: false },
    ];
    for (const p of planets) {
        const px = width * p.x;
        const py = height * p.y;
        const r = p.r * (width / 360);

        const pg = ctx.createRadialGradient(px - r * 0.3, py - r * 0.3, r * 0.1, px, py, r);
        pg.addColorStop(0, "#fff");
        pg.addColorStop(0.35, p.color);
        pg.addColorStop(1, "#0f172a");
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();

        if (p.ring) {
            ctx.strokeStyle = "rgba(250,204,21,0.55)";
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.ellipse(px, py, r * 1.55, r * 0.45, 0.25, 0, Math.PI * 2);
            ctx.stroke();
        }
    }

    const ng = ctx.createRadialGradient(width * 0.7, height * 0.3, 20, width * 0.7, height * 0.3, width * 0.55);
    ng.addColorStop(0, "rgba(168,85,247,0.35)");
    ng.addColorStop(0.5, "rgba(59,130,246,0.18)");
    ng.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = ng;
    ctx.fillRect(0, 0, width, height);

    const ng2 = ctx.createRadialGradient(width * 0.2, height * 0.65, 10, width * 0.2, height * 0.65, width * 0.45);
    ng2.addColorStop(0, "rgba(236,72,153,0.22)");
    ng2.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = ng2;
    ctx.fillRect(0, 0, width, height);
}

function drawBackground(ctx: CanvasRenderingContext2D, state: SkyJumpState) {
    const { width, height } = state;
    const displayAlt = toDisplayMeters(state.player.alt);
    const inFinal = displayAlt >= ALT_FINAL;

    if (inFinal) {
        drawFinalBackground(ctx, width, height);
        return;
    }

    const alt = Math.min(displayAlt, ALT_FINAL - 1);

    let topColor = "#38bdf8";
    let midColor = "#7dd3fc";
    let botColor = "#bae6fd";

    if (alt < ALT_SKY) {
        const t = alt / ALT_SKY;
        topColor = lerpColor("#0284c7", "#38bdf8", t);
        midColor = lerpColor("#38bdf8", "#7dd3fc", t);
        botColor = lerpColor("#7dd3fc", "#bae6fd", t);
    } else if (alt < ALT_DUSK) {
        const t = clamp01((alt - ALT_SKY) / (ALT_DUSK - ALT_SKY));
        topColor = lerpColor("#38bdf8", "#7c3aed", t);
        midColor = lerpColor("#7dd3fc", "#c026d3", t);
        botColor = lerpColor("#bae6fd", "#fda4af", t);
    } else if (alt < ALT_STARS) {
        const t = clamp01((alt - ALT_DUSK) / (ALT_STARS - ALT_DUSK));
        topColor = lerpColor("#7c3aed", "#1e1b4b", t);
        midColor = lerpColor("#c026d3", "#312e81", t);
        botColor = lerpColor("#fda4af", "#0f172a", t);
    } else if (alt < ALT_PLANETS) {
        topColor = "#0f172a";
        midColor = "#1e1b4b";
        botColor = "#312e81";
    } else {
        const t = clamp01((alt - ALT_PLANETS) / (ALT_FINAL - ALT_PLANETS));
        topColor = lerpColor("#0f172a", "#1e0a3c", t);
        midColor = lerpColor("#1e1b4b", "#312e81", t);
        botColor = lerpColor("#312e81", "#0f172a", t);
    }

    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, topColor);
    grad.addColorStop(0.55, midColor);
    grad.addColorStop(1, botColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    const cloudAlpha = clamp01(1 - alt / ALT_DUSK);
    if (cloudAlpha > 0.05) {
        ctx.fillStyle = `rgba(255,255,255,${0.35 * cloudAlpha})`;
        for (let i = 0; i < 5; i++) {
            const cx = ((i * 113 + state.cameraAlt * 0.04) % (width + 80)) - 20;
            const cy = height * (0.12 + (i % 3) * 0.18);
            ctx.beginPath();
            ctx.ellipse(cx, cy, 28 + i * 6, 14 + i * 2, 0, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    const starAlpha = clamp01((alt - ALT_DUSK * 0.7) / (ALT_STARS - ALT_DUSK * 0.7));
    const starCount = alt >= ALT_STARS ? 120 : 85;
    drawStarField(ctx, width, height, starAlpha, starCount);

    const planetAlpha = clamp01((alt - ALT_PLANETS * 0.85) / (ALT_FINAL - ALT_PLANETS * 0.85));
    if (planetAlpha > 0.02) {
        const planets = [
            { x: 0.18, y: 0.22, r: 38, color: "#f97316", ring: false },
            { x: 0.78, y: 0.35, r: 28, color: "#60a5fa", ring: true },
            { x: 0.52, y: 0.72, r: 52, color: "#a855f7", ring: false },
            { x: 0.32, y: 0.55, r: 18, color: "#94a3b8", ring: false },
        ];
        for (const p of planets) {
            const px = width * p.x;
            const py = height * p.y;
            const r = p.r * (width / 360);

            ctx.globalAlpha = planetAlpha * 0.85;
            const pg = ctx.createRadialGradient(px - r * 0.3, py - r * 0.3, r * 0.1, px, py, r);
            pg.addColorStop(0, "#fff");
            pg.addColorStop(0.35, p.color);
            pg.addColorStop(1, "#0f172a");
            ctx.fillStyle = pg;
            ctx.beginPath();
            ctx.arc(px, py, r, 0, Math.PI * 2);
            ctx.fill();

            if (p.ring) {
                ctx.strokeStyle = `rgba(250,204,21,${0.55 * planetAlpha})`;
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.ellipse(px, py, r * 1.55, r * 0.45, 0.25, 0, Math.PI * 2);
                ctx.stroke();
            }
            ctx.globalAlpha = 1;
        }
    }

    if (alt > ALT_PLANETS * 0.9) {
        const nebAlpha = clamp01((alt - ALT_PLANETS) / 400) * 0.25;
        const ng = ctx.createRadialGradient(width * 0.7, height * 0.3, 20, width * 0.7, height * 0.3, width * 0.55);
        ng.addColorStop(0, `rgba(168,85,247,${nebAlpha})`);
        ng.addColorStop(0.5, `rgba(59,130,246,${nebAlpha * 0.5})`);
        ng.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = ng;
        ctx.fillRect(0, 0, width, height);

        const ng2 = ctx.createRadialGradient(width * 0.2, height * 0.65, 10, width * 0.2, height * 0.65, width * 0.45);
        ng2.addColorStop(0, `rgba(236,72,153,${nebAlpha * 0.6})`);
        ng2.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = ng2;
        ctx.fillRect(0, 0, width, height);
    }
}

function drawHeightHud(ctx: CanvasRenderingContext2D, state: SkyJumpState) {
    if (state.phase !== "playing" && state.phase !== "ready") return;

    const { width } = state;
    const current = toDisplayMeters(state.player.alt);
    const label = `${current} m`;

    ctx.font = `bold ${Math.max(14, width * 0.042)}px monospace`;
    const tw = ctx.measureText(label).width;

    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.strokeStyle = "rgba(56,189,248,0.6)";
    ctx.lineWidth = 2;
    roundRect(ctx, width / 2 - tw / 2 - 16, 12, tw + 32, 36, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#e0f2fe";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, width / 2, 30);

    if (current >= ALT_FINAL) {
        ctx.font = `${Math.max(9, width * 0.024)}px sans-serif`;
        ctx.fillStyle = "rgba(250,204,21,0.85)";
        ctx.fillText("ZONA COSMICA", width / 2, 52);
    } else if (current >= ALT_STARS) {
        ctx.font = `${Math.max(9, width * 0.024)}px sans-serif`;
        ctx.fillStyle = "rgba(255,255,255,0.55)";
        ctx.fillText("ESPACIO PROFUNDO", width / 2, 52);
    }
}

export function drawGame(ctx: CanvasRenderingContext2D, state: SkyJumpState) {
    const { width, height, worldW } = state;
    const scale = width / worldW;

    drawBackground(ctx, state);

    const toY = (alt: number) => worldToScreen(state, alt, height);

    for (const plat of state.platforms) {
        const sx = plat.x * scale;
        const sy = toY(plat.alt + PLATFORM_H) - PLATFORM_H * scale;
        const sw = plat.w * scale;
        const sh = PLATFORM_H * scale;

        if (plat.kind === "spring") {
            drawBoostPlatform(ctx, sx, sy, sw, sh, scale);
            continue;
        } else if (plat.kind === "moving") {
            ctx.fillStyle = "#fbbf24";
            ctx.strokeStyle = "#b45309";
        } else {
            ctx.fillStyle = "#22c55e";
            ctx.strokeStyle = "#15803d";
        }
        ctx.lineWidth = 2;
        roundRect(ctx, sx, sy, sw, sh, 6 * scale);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "rgba(255,255,255,0.25)";
        ctx.fillRect(sx + 4, sy + 2, sw - 8, sh * 0.35);
    }

    const px = state.player.x * scale;
    const py = toY(state.player.alt) - state.player.h * scale;
    const pw = state.player.w * scale;
    const ph = state.player.h * scale;

    ctx.fillStyle = "#a3e635";
    ctx.strokeStyle = "#3f6212";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(px + pw / 2, py + ph / 2, pw / 2, ph / 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(px + pw * 0.35, py + ph * 0.38, pw * 0.11, 0, Math.PI * 2);
    ctx.arc(px + pw * 0.65, py + ph * 0.38, pw * 0.11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#111";
    ctx.beginPath();
    ctx.arc(px + pw * 0.35, py + ph * 0.38, pw * 0.05, 0, Math.PI * 2);
    ctx.arc(px + pw * 0.65, py + ph * 0.38, pw * 0.05, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#3f6212";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px + pw / 2, py + ph * 0.62, pw * 0.14, 0.1, Math.PI - 0.1);
    ctx.stroke();

    drawHeightHud(ctx, state);

    if (state.phase === "ready") {
        ctx.fillStyle = "rgba(0,0,0,0.45)";
        ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = "#fff";
        ctx.font = `bold ${Math.max(16, width * 0.05)}px sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText("LISTO", width / 2, height / 2);
    }

    if (state.phase === "gameover") {
        ctx.fillStyle = "rgba(0,0,0,0.5)";
        ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = "#f87171";
        ctx.font = `bold ${Math.max(18, width * 0.055)}px monospace`;
        ctx.textAlign = "center";
        ctx.fillText("GAME OVER", width / 2, height / 2 - 12);
        ctx.fillStyle = "#fef08a";
        ctx.font = `${Math.max(13, width * 0.035)}px monospace`;
        ctx.fillText(`Altura ${state.maxHeight} m`, width / 2, height / 2 + 18);
    }
}

function roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
}
