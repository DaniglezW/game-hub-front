import type { Ball, GameMode, Paddle, PongInput, PongState } from "./types";

export const READY_TIME = 900;
export const SCORED_TIME = 1200;
export const WIN_TARGET = 7;

const PADDLE_W = 12;
const PADDLE_H = 90;
const PADDLE_SPEED = 380;
const BALL_RADIUS = 8;
const BALL_SPEED = 300;
const MAX_BALL_SPEED = 560;
const SPEED_RAMP = 0.045;
const MAX_SPEED_FACTOR = 1.75;
const AI_MAX_SPEED = 215;
const AI_DEAD_ZONE = 14;
const AI_ERROR_AMP = 42;

function clamp(v: number, min: number, max: number) {
    return Math.max(min, Math.min(max, v));
}

function createPaddle(x: number, height: number): Paddle {
    return { x, y: height / 2, vy: 0, width: PADDLE_W, height: PADDLE_H };
}

function createBall(width: number, height: number, toward: "left" | "right" = "right", speedFactor = 1): Ball {
    const dir = toward === "right" ? 1 : -1;
    const angle = (Math.random() * 0.6 - 0.3) * Math.PI;
    const speed = BALL_SPEED * speedFactor;
    return {
        x: width / 2,
        y: height / 2,
        vx: Math.cos(angle) * speed * dir,
        vy: Math.sin(angle) * speed,
        radius: BALL_RADIUS,
    };
}

export function createGameState(width: number, height: number, mode: GameMode, winTarget = WIN_TARGET): PongState {
    return {
        width,
        height,
        left: createPaddle(28, height),
        right: createPaddle(width - 28, height),
        ball: createBall(width, height),
        scoreLeft: 0,
        scoreRight: 0,
        mode,
        phase: "ready",
        phaseTimer: READY_TIME,
        winTarget,
        lastScorer: null,
        speedFactor: 1,
    };
}

function movePaddle(paddle: Paddle, up: boolean, down: boolean, dt: number, height: number) {
    let vy = 0;
    if (up) vy -= PADDLE_SPEED;
    if (down) vy += PADDLE_SPEED;
    paddle.vy = vy;
    paddle.y += vy * (dt / 1000);
    const half = paddle.height / 2;
    paddle.y = clamp(paddle.y, half + 8, height - half - 8);
}

function updateAi(paddle: Paddle, ball: Ball, dt: number, height: number) {
    const half = paddle.height / 2;
    const maxStep = AI_MAX_SPEED * (dt / 1000);

    if (ball.vx <= 20) {
        const center = height / 2;
        const diff = center - paddle.y;
        if (Math.abs(diff) > 24) {
            paddle.y += clamp(diff, -maxStep * 0.5, maxStep * 0.5);
        }
        paddle.y = clamp(paddle.y, half + 8, height - half - 8);
        paddle.vy = 0;
        return;
    }

    const distX = paddle.x - ball.x - paddle.width / 2;
    const timeToReach = Math.max(0.05, distX / ball.vx);
    let targetY = ball.y + ball.vy * timeToReach;

    for (let i = 0; i < 3; i++) {
        if (targetY < half + 8) targetY = (half + 8) + ((half + 8) - targetY);
        else if (targetY > height - half - 8) targetY = (height - half - 8) - (targetY - (height - half - 8));
        else break;
    }

    targetY += Math.sin(ball.x * 0.02 + Date.now() * 0.0025) * AI_ERROR_AMP;

    const diff = targetY - paddle.y;
    if (Math.abs(diff) > AI_DEAD_ZONE) {
        paddle.y += clamp(diff, -maxStep, maxStep);
    }
    paddle.y = clamp(paddle.y, half + 8, height - half - 8);
    paddle.vy = 0;
}

function serveBall(state: PongState) {
    const toward = state.lastScorer === "left" ? "right" : state.lastScorer === "right" ? "left" : Math.random() > 0.5 ? "right" : "left";
    state.ball = createBall(state.width, state.height, toward, state.speedFactor);
}

function checkWin(state: PongState): boolean {
    if (state.scoreLeft >= state.winTarget || state.scoreRight >= state.winTarget) {
        state.phase = "gameover";
        return true;
    }
    state.phase = "scored";
    state.phaseTimer = SCORED_TIME;
    state.speedFactor = 1;
    serveBall(state);
    return false;
}

export function updateGame(state: PongState, dt: number, input: PongInput): PongState {
    state.phaseTimer -= dt;

    if (state.phase === "ready") {
        if (state.phaseTimer <= 0) state.phase = "playing";
        return state;
    }

    if (state.phase === "scored") {
        if (state.phaseTimer <= 0) state.phase = "playing";
        return state;
    }

    if (state.phase !== "playing") return state;

    state.speedFactor = Math.min(MAX_SPEED_FACTOR, state.speedFactor + SPEED_RAMP * (dt / 1000));

    movePaddle(state.left, input.p1Up, input.p1Down, dt, state.height);

    if (state.mode === "two") {
        movePaddle(state.right, input.p2Up, input.p2Down, dt, state.height);
    } else {
        updateAi(state.right, state.ball, dt, state.height);
    }

    const { ball, width, height } = state;
    ball.x += ball.vx * (dt / 1000);
    ball.y += ball.vy * (dt / 1000);

    if (ball.y - ball.radius <= 0) {
        ball.y = ball.radius;
        ball.vy = Math.abs(ball.vy);
    } else if (ball.y + ball.radius >= height) {
        ball.y = height - ball.radius;
        ball.vy = -Math.abs(ball.vy);
    }

    const hitPaddle = (paddle: Paddle, fromLeft: boolean) => {
        const halfH = paddle.height / 2;
        const inY = ball.y + ball.radius >= paddle.y - halfH && ball.y - ball.radius <= paddle.y + halfH;
        if (!inY) return false;

        if (fromLeft) {
            if (ball.x - ball.radius > paddle.x + paddle.width / 2) return false;
            if (ball.vx >= 0) return false;
            ball.x = paddle.x + paddle.width / 2 + ball.radius;
        } else {
            if (ball.x + ball.radius < paddle.x - paddle.width / 2) return false;
            if (ball.vx <= 0) return false;
            ball.x = paddle.x - paddle.width / 2 - ball.radius;
        }

        const relative = (ball.y - paddle.y) / halfH;
        const bounceAngle = relative * 0.75;
        const cap = MAX_BALL_SPEED * state.speedFactor;
        const speed = Math.min(cap, Math.hypot(ball.vx, ball.vy) * 1.035);
        ball.vx = Math.cos(bounceAngle) * speed * (fromLeft ? 1 : -1);
        ball.vy = Math.sin(bounceAngle) * speed;
        return true;
    };

    hitPaddle(state.left, true);
    hitPaddle(state.right, false);

    if (ball.x < -ball.radius) {
        state.scoreRight++;
        state.lastScorer = "right";
        checkWin(state);
    } else if (ball.x > width + ball.radius) {
        state.scoreLeft++;
        state.lastScorer = "left";
        checkWin(state);
    }

    return state;
}

export function drawGame(ctx: CanvasRenderingContext2D, state: PongState) {
    const { width, height, left, right, ball } = state;

    ctx.fillStyle = "#050010";
    ctx.fillRect(0, 0, width, height);

    ctx.setLineDash([6, 10]);
    ctx.strokeStyle = "rgba(255,255,255,0.2)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(width / 2, 0);
    ctx.lineTo(width / 2, height);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.font = "bold 64px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(state.scoreLeft), width * 0.25, height * 0.22);
    ctx.fillText(String(state.scoreRight), width * 0.75, height * 0.22);

    const drawPaddle = (p: Paddle, color: string) => {
        ctx.fillStyle = color;
        ctx.fillRect(p.x - p.width / 2, p.y - p.height / 2, p.width, p.height);
    };

    drawPaddle(left, "#34d399");
    drawPaddle(right, state.mode === "two" ? "#f472b6" : "#818cf8");

    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
    ctx.fill();

    if (state.phase === "ready" && state.phaseTimer > 0) {
        ctx.fillStyle = "#a7f3d0";
        ctx.font = "bold 24px monospace";
        ctx.fillText("READY", width / 2, height / 2);
    } else if (state.phase === "scored" && state.phaseTimer > 400) {
        ctx.fillStyle = "#fde68a";
        ctx.font = "bold 22px monospace";
        ctx.fillText("PUNTO", width / 2, height / 2);
    }
}
