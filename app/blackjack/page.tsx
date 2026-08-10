"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import Link from "next/link";
import { motion, AnimatePresence, animate, useMotionValue } from "framer-motion";
import { arcadeAudio } from "@/lib/arcade-audio";
import { gameApiBase } from "@/lib/api-config";
import { ColdStartHint } from "@/components/ColdStartHint";

type Chip = {
    id: number;
    value: number;
    img: string;
};

type Card = {
    rank: string | null;
    suit: string | null;
};

type Hand = {
    cards: Card[];
    score: number;
    blackjack: boolean;
    bust: boolean;
    active: boolean;
    bet: number;
    result: string;
};

type BlackjackGameState = {
    playerHands: Hand[];
    dealerHand: Hand;
    availableActions: string[];
    sessionId: number | null;
    currentHandIndex: number;
    bet: number;
    totalWagered: number;
    finished: boolean;
    playerWon: boolean;
    playerLost: boolean;
    amountWonOrLost: number;
    totalReturn: number;
    endReason: string | null;
};

const API_BASE = gameApiBase("/api/blackjack/v1");
const MAX_VISIBLE_CHIPS = 7;
const DEAL_FLIGHT_MS = 380;
const DEAL_FLIP_MS = 320;
const END_SCREEN_BASE_DELAY = 3200;
const END_SCREEN_PER_DEALER_CARD = 450;
const DEALER_HOLE_DELAY_MS = 650;
const DEALER_HIT_DELAY_MS = 750;
const INITIAL_DEAL_STEP_MS = 520;
const INITIAL_DEAL_FINISH_MS = DEAL_FLIGHT_MS + DEAL_FLIP_MS + 80;
const STARTING_BALANCE = 100;

const CARD_SIZE = "w-28 h-40";
const CARD_RADIUS = "rounded-[10px]";
const CARD_BACK_IMG = "h-full w-full object-cover object-center scale-[1.12] select-none";

function cardShell(extra = "") {
    return `${CARD_SIZE} ${CARD_RADIUS} shadow-xl overflow-hidden ${extra}`.trim();
}

const CARD_CARTOON_BORDER = "border-[3px] border-black";

function CardBackFace({
    cardBack,
    className = CARD_SIZE,
    shadow = true,
    cartoonBorder = false,
    cartoonShadow = false,
}: {
    cardBack: string;
    className?: string;
    shadow?: boolean;
    cartoonBorder?: boolean;
    cartoonShadow?: boolean;
}) {
    const outline = cartoonBorder ? CARD_CARTOON_BORDER : "";
    const hardShadow = cartoonShadow ? "shadow-[3px_4px_0_0_#000]" : "";
    const softShadow = !cartoonShadow && shadow ? "shadow-xl" : "";

    return (
        <div className={`${className} ${CARD_RADIUS} overflow-hidden ${outline} ${hardShadow} ${softShadow}`}>
            <img src={cardBack} alt="Reverso" className={CARD_BACK_IMG} draggable={false} />
        </div>
    );
}

function readStoredBalance(): number {
    try {
        const saved = localStorage.getItem("playerBalance");
        if (saved === null) return STARTING_BALANCE;
        const parsed = parseInt(saved, 10);
        if (!Number.isFinite(parsed) || parsed <= 0) return STARTING_BALANCE;
        return parsed;
    } catch {
        return STARTING_BALANCE;
    }
}

const chipConfig = [
    { value: 10, img: "/images/chips/chip-10.png" },
    { value: 50, img: "/images/chips/chip-50.png" },
    { value: 100, img: "/images/chips/chip-100.png" },
    { value: 1000, img: "/images/chips/chip-1000.png" },
];

const rankMap: Record<string, string> = {
    TWO: "2", THREE: "3", FOUR: "4", FIVE: "5", SIX: "6",
    SEVEN: "7", EIGHT: "8", NINE: "9", TEN: "10",
    JACK: "J", QUEEN: "Q", KING: "K", ACE: "A",
};

const suitImageMap: Record<string, string> = {
    CLUBS: "/images/suits/Clubs.png",
    DIAMONDS: "/images/suits/Diamonds.png",
    HEARTS: "/images/suits/Hearts.png",
    SPADES: "/images/suits/Spades.png",
};

const redSuits = new Set(["HEARTS", "DIAMONDS"]);

const resultLabels: Record<string, { text: string; color: string }> = {
    WIN: { text: "Ganas", color: "text-green-300" },
    LOSE: { text: "Pierdes", color: "text-red-300" },
    PUSH: { text: "Empate", color: "text-yellow-300" },
    NONE: { text: "", color: "" },
};

const actionLabels: Record<string, string> = {
    HIT: "Pedir",
    STAND: "Plantarse",
    DOUBLE: "Doblar",
    SPLIT: "Dividir",
};

const actionStyles: Record<string, { bg: string; ring: string; icon: string }> = {
    HIT: { bg: "from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500", ring: "ring-sky-300/40", icon: "+" },
    STAND: { bg: "from-slate-500 to-slate-700 hover:from-slate-400 hover:to-slate-600", ring: "ring-slate-300/40", icon: "✋" },
    DOUBLE: { bg: "from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500", ring: "ring-amber-300/40", icon: "×2" },
    SPLIT: { bg: "from-violet-500 to-purple-700 hover:from-violet-400 hover:to-purple-600", ring: "ring-violet-300/40", icon: "⑂" },
};

function cardSlotKey(owner: "D" | "P", handIndex: number, cardIndex: number) {
    return `${owner}-${handIndex}-${cardIndex}`;
}

/** Orden profesional: 1.ª a jugador(es), 1.ª crupier, 2.ª a jugador(es), 2.ª crupier */
function buildInitialDealOrder(state: BlackjackGameState): string[] {
    const steps: string[] = [];
    const handCount = state.playerHands.length;

    for (let round = 0; round < 2; round++) {
        for (let hi = 0; hi < handCount; hi++) {
            if (state.playerHands[hi].cards.length > round) {
                steps.push(cardSlotKey("P", hi, round));
            }
        }
        if (state.dealerHand.cards.length > round) {
            steps.push(cardSlotKey("D", 0, round));
        }
    }
    return steps;
}

function normalizeActions(actions: unknown): string[] {
    if (!actions) return [];
    if (Array.isArray(actions)) {
        return actions.map((a) => String(a).toUpperCase());
    }
    return Object.values(actions as Record<string, unknown>).map((a) => String(a).toUpperCase());
}

function isActionDisabled(action: string, isPlaying: boolean, balance: number, handBet: number): boolean {
    if (isPlaying) return true;
    return getActionCost(action, handBet) > balance;
}

/** Doblar y dividir requieren apostar de nuevo lo mismo (apuesta ×2 en total). */
function getActionCost(action: string, handBet: number): number {
    const normalized = action.toUpperCase();
    if (normalized === "SPLIT" || normalized === "DOUBLE") return handBet;
    return 0;
}

function getActionCostLabel(action: string, handBet: number): string | null {
    const cost = getActionCost(action, handBet);
    if (cost <= 0) return null;
    return `+${cost} · apuesta ×2`;
}

function sumHandBets(state: BlackjackGameState): number {
    return state.playerHands.reduce((sum, hand) => sum + (hand.bet ?? 0), 0);
}

function getEffectiveWagered(state: BlackjackGameState): number {
    return Math.max(state.totalWagered ?? 0, sumHandBets(state));
}

/** Fichas totales devueltas al saldo (lo apostado + premio). */
function getTotalPayout(state: BlackjackGameState): number {
    if (state.totalReturn > 0) return state.totalReturn;
    return getEffectiveWagered(state) + (state.amountWonOrLost ?? 0);
}

function computeEndScreenDelay(state: BlackjackGameState) {
    const extraDealerCards = Math.max(0, state.dealerHand.cards.length - 2);
    return END_SCREEN_BASE_DELAY + extraDealerCards * END_SCREEN_PER_DEALER_CARD;
}

type CardFaceProps = {
    card: Card;
    hidden?: boolean;
    cardBack: string;
};

function CardFace({ card, hidden = false, cardBack }: CardFaceProps) {
    if (hidden) {
        return <CardBackFace cardBack={cardBack} />;
    }

    if (!card.rank || !card.suit) return null;

    const value = rankMap[card.rank];
    const suitImg = suitImageMap[card.suit];
    const isRed = redSuits.has(card.suit);

    return (
        <div className={cardShell("relative bg-white border-2 border-gray-300")}>
            <div className={`absolute top-2 left-2 font-bold text-lg leading-none ${isRed ? "text-red-600" : "text-gray-900"}`}>
                <div>{value}</div>
                <img src={suitImg} alt={card.suit} className="w-4 h-4 mt-0.5" />
            </div>
            <div className="w-full h-full flex items-center justify-center">
                <img src={suitImg} alt={card.suit} className="w-14 h-14 opacity-90" />
            </div>
            <div className={`absolute bottom-2 right-2 font-bold text-lg leading-none rotate-180 ${isRed ? "text-red-600" : "text-gray-900"}`}>
                <div>{value}</div>
                <img src={suitImg} alt={card.suit} className="w-4 h-4 mt-0.5" />
            </div>
        </div>
    );
}

type PlayingCardProps = CardFaceProps & {
    animateDeal: boolean;
    flipReveal?: boolean;
    deckRef?: RefObject<HTMLDivElement | null>;
};

type DealStage = "settled" | "fly" | "flip";

function computeDealOffset(deckEl: HTMLElement, cardEl: HTMLElement) {
    const deck = deckEl.getBoundingClientRect();
    const card = cardEl.getBoundingClientRect();
    return {
        x: deck.left + deck.width / 2 - (card.left + card.width / 2),
        y: deck.top + deck.height / 2 - (card.top + card.height / 2),
    };
}

function PlayingCard({ card, hidden = false, cardBack, animateDeal, flipReveal = false, deckRef }: PlayingCardProps) {
    const placeholderRef = useRef<HTMLDivElement>(null);
    const x = useMotionValue(0);
    const y = useMotionValue(0);
    const scale = useMotionValue(1);
    const rotate = useMotionValue(0);
    const [stage, setStage] = useState<DealStage>(() => (animateDeal ? "fly" : "settled"));
    const [flight, setFlight] = useState<{ left: number; top: number } | null>(null);

    useLayoutEffect(() => {
        if (!animateDeal) {
            setStage("settled");
            return;
        }

        setStage("fly");
        setFlight(null);

        const placeholder = placeholderRef.current;
        const deckEl = deckRef?.current;
        if (!placeholder || !deckEl) {
            arcadeAudio.playCardDeal();
            setStage("settled");
            return;
        }

        const cardRect = placeholder.getBoundingClientRect();
        const { x: fromX, y: fromY } = computeDealOffset(deckEl, placeholder);

        x.set(fromX);
        y.set(fromY);
        scale.set(0.92);
        rotate.set(8);
        setFlight({ left: cardRect.left, top: cardRect.top });

        const ease = [0.15, 0.85, 0.25, 1] as const;
        const duration = DEAL_FLIGHT_MS / 1000;
        const controls = [
            animate(x, 0, { duration, ease }),
            animate(y, 0, { duration, ease }),
            animate(scale, 1, { duration, ease }),
            animate(rotate, 0, { duration, ease }),
        ];

        void Promise.all(controls).then(() => {
            setStage(hidden ? "settled" : "flip");
        });

        return () => {
            controls.forEach((control) => control.stop());
        };
    }, [animateDeal, deckRef, hidden, rotate, scale, x, y]);

    useEffect(() => {
        if (stage !== "flip") return;
        arcadeAudio.playCardFlip();
        const timer = window.setTimeout(() => setStage("settled"), DEAL_FLIP_MS);
        return () => clearTimeout(timer);
    }, [stage]);

    if (flipReveal && !hidden && stage === "settled") {
        return (
            <motion.div
                initial={{ rotateY: 90, opacity: 0.6 }}
                animate={{ rotateY: 0, opacity: 1 }}
                transition={{ duration: 0.45, ease: "easeOut" }}
                style={{ transformPerspective: 800 }}
            >
                <CardFace card={card} hidden={false} cardBack={cardBack} />
            </motion.div>
        );
    }

    if (stage === "settled" || !animateDeal) {
        return <CardFace card={card} hidden={hidden} cardBack={cardBack} />;
    }

    const placeholder = (
        <div ref={placeholderRef} className="invisible pointer-events-none" aria-hidden>
            <CardFace card={card} hidden cardBack={cardBack} />
        </div>
    );

    if (stage === "flip") {
        return (
            <>
                {placeholder}
                <motion.div
                    initial={{ rotateY: 90, opacity: 0.85 }}
                    animate={{ rotateY: 0, opacity: 1 }}
                    transition={{ duration: DEAL_FLIP_MS / 1000, ease: "easeOut" }}
                    style={{ transformPerspective: 900 }}
                >
                    <CardFace card={card} hidden={false} cardBack={cardBack} />
                </motion.div>
            </>
        );
    }

    return (
        <>
            {placeholder}
            {flight && (
                <motion.div
                    style={{
                        position: "fixed",
                        left: flight.left,
                        top: flight.top,
                        x,
                        y,
                        scale,
                        rotate,
                        zIndex: 60,
                        pointerEvents: "none",
                    }}
                >
                    <CardFace card={card} hidden cardBack={cardBack} />
                </motion.div>
            )}
        </>
    );
}

export default function BlackjackPage() {
    const [bet, setBet] = useState(0);
    const [chipId, setChipId] = useState(0);
    const [isPlaying, setIsPlaying] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [bonusChips, setBonusChips] = useState(false);
    const [balance, setBalance] = useState(STARTING_BALANCE);
    const skipBalanceSaveRef = useRef(true);
    const [reviewMode, setReviewMode] = useState(false);
    const [gameStarted, setGameStarted] = useState(false);
    const [showEndScreen, setShowEndScreen] = useState(false);
    const [chipsOnTable, setChipsOnTable] = useState<Chip[]>([]);
    const [cardBack, setCardBack] = useState("/images/Card1.png");
    const [gameState, setGameState] = useState<BlackjackGameState | null>(null);
    const [toast, setToast] = useState<{ text: string; type: "info" | "error" | "success" } | null>(null);
    const [bottomMessage, setBottomMessage] = useState<{ text: string; type: "info" | "error" | "success" } | null>(null);
    const animatedCardsRef = useRef<Set<string>>(new Set());
    const toastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const endScreenTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const dealerRevealTimersRef = useRef<number[]>([]);
    const dealerRevealStartedRef = useRef(false);
    const initialDealTimersRef = useRef<number[]>([]);
    const initialDealSessionRef = useRef<number | null>(null);
    const payoutAppliedRef = useRef(false);
    const deckRef = useRef<HTMLDivElement>(null);

    const [dealerPhase, setDealerPhase] = useState<"playing" | "revealing" | "done">("playing");
    const [dealerShowCount, setDealerShowCount] = useState(2);
    const [holeRevealed, setHoleRevealed] = useState(false);
    const [flipHole, setFlipHole] = useState(false);
    const [initialDealPhase, setInitialDealPhase] = useState<"idle" | "dealing" | "done">("idle");
    const [visibleDealSlots, setVisibleDealSlots] = useState<Set<string>>(() => new Set());

    const clearInitialDealTimers = useCallback(() => {
        initialDealTimersRef.current.forEach(clearTimeout);
        initialDealTimersRef.current = [];
    }, []);

    const resetInitialDeal = useCallback(() => {
        clearInitialDealTimers();
        initialDealSessionRef.current = null;
        setInitialDealPhase("idle");
        setVisibleDealSlots(new Set());
    }, [clearInitialDealTimers]);

    const startInitialDeal = useCallback((state: BlackjackGameState) => {
        clearInitialDealTimers();
        const steps = buildInitialDealOrder(state);
        setInitialDealPhase("dealing");
        setVisibleDealSlots(new Set());
        setBottomMessage({ text: "Repartiendo cartas...", type: "info" });

        steps.forEach((slotKey, index) => {
            const timer = window.setTimeout(() => {
                setVisibleDealSlots((prev) => new Set([...prev, slotKey]));
                arcadeAudio.unlock();
                arcadeAudio.playCardDeal();
                if (index === steps.length - 1) {
                    const doneTimer = window.setTimeout(() => {
                        setInitialDealPhase("done");
                    }, INITIAL_DEAL_FINISH_MS);
                    initialDealTimersRef.current.push(doneTimer);
                }
            }, INITIAL_DEAL_STEP_MS * (index + 1));
            initialDealTimersRef.current.push(timer);
        });
    }, [clearInitialDealTimers]);

    const clearDealerRevealTimers = useCallback(() => {
        dealerRevealTimersRef.current.forEach(clearTimeout);
        dealerRevealTimersRef.current = [];
    }, []);

    const resetDealerReveal = useCallback(() => {
        clearDealerRevealTimers();
        dealerRevealStartedRef.current = false;
        setDealerPhase("playing");
        setDealerShowCount(2);
        setHoleRevealed(false);
        setFlipHole(false);
    }, [clearDealerRevealTimers]);

    const isCardOnTable = useCallback(
        (slotKey: string) => {
            if (initialDealPhase === "idle") return false;
            if (initialDealPhase === "done") return true;
            return visibleDealSlots.has(slotKey);
        },
        [initialDealPhase, visibleDealSlots]
    );

    const shouldAnimateCard = useCallback((slotKey: string) => {
        if (animatedCardsRef.current.has(slotKey)) return false;
        animatedCardsRef.current.add(slotKey);
        return true;
    }, []);

    const startDealerReveal = useCallback((state: BlackjackGameState) => {
        clearDealerRevealTimers();
        setDealerPhase("revealing");
        setDealerShowCount(Math.min(2, state.dealerHand.cards.length));
        setHoleRevealed(false);
        setFlipHole(false);
        setBottomMessage({ text: "El crupier juega...", type: "info" });

        const total = state.dealerHand.cards.length;
        let delay = DEALER_HOLE_DELAY_MS;

        if (total >= 2) {
            const holeTimer = window.setTimeout(() => {
                setHoleRevealed(true);
                setFlipHole(true);
                arcadeAudio.playCardFlip();
                window.setTimeout(() => setFlipHole(false), 500);
            }, delay);
            dealerRevealTimersRef.current.push(holeTimer);
        }

        for (let i = 2; i < total; i++) {
            delay += DEALER_HIT_DELAY_MS;
            const count = i + 1;
            const hitTimer = window.setTimeout(() => {
                setDealerShowCount(count);
                arcadeAudio.playCardDeal();
            }, delay);
            dealerRevealTimersRef.current.push(hitTimer);
        }

        delay += total >= 2 ? DEALER_HIT_DELAY_MS : DEALER_HOLE_DELAY_MS;
        const doneTimer = window.setTimeout(() => {
            setDealerPhase("done");
        }, delay);
        dealerRevealTimersRef.current.push(doneTimer);
    }, [clearDealerRevealTimers]);

    const showToast = useCallback((text: string, type: "info" | "error" | "success" = "info") => {
        if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
        setToast({ text, type });
        toastTimeoutRef.current = setTimeout(() => setToast(null), 3500);
    }, []);

    const migrateSplitAnimations = useCallback((handIndex: number) => {
        animatedCardsRef.current.add(cardSlotKey("P", handIndex, 0));
        animatedCardsRef.current.add(cardSlotKey("P", handIndex + 1, 0));
    }, []);

    const scheduleEndScreen = useCallback((state: BlackjackGameState) => {
        if (endScreenTimeoutRef.current) clearTimeout(endScreenTimeoutRef.current);
        const delay = computeEndScreenDelay(state);
        endScreenTimeoutRef.current = setTimeout(() => {
            if (payoutAppliedRef.current) return;
            payoutAppliedRef.current = true;

            const payout = getTotalPayout(state);
            setBalance((prev) => {
                let updated = prev + payout;
                if (updated <= 0) {
                    updated = STARTING_BALANCE;
                    setBonusChips(true);
                }
                return updated;
            });
            if (state.playerWon) arcadeAudio.playCasinoWin();
            else if (state.playerLost) arcadeAudio.playCasinoLose();
            else arcadeAudio.playCasinoPush();
            setShowEndScreen(true);
            setBottomMessage(null);
        }, delay);
    }, []);

    useEffect(() => {
        const stored = readStoredBalance();
        setBalance(stored);
        localStorage.setItem("playerBalance", String(stored));
        skipBalanceSaveRef.current = true;

        const savedBack = localStorage.getItem("cardBack");
        if (savedBack) setCardBack(savedBack);
    }, []);

    useEffect(() => {
        document.documentElement.style.overflow = "hidden";
        document.body.style.overflow = "hidden";
        arcadeAudio.unlock();
        arcadeAudio.startAmbient("casino");
        return () => {
            document.documentElement.style.overflow = "";
            document.body.style.overflow = "";
            arcadeAudio.stopAmbient();
        };
    }, []);

    useEffect(() => {
        if (skipBalanceSaveRef.current) {
            skipBalanceSaveRef.current = false;
            return;
        }
        localStorage.setItem("playerBalance", balance.toString());
    }, [balance]);

    const setFinishedBottomMessage = useCallback((state: BlackjackGameState) => {
        const net = state.amountWonOrLost;
        const wagered = getEffectiveWagered(state);
        const totalBack = getTotalPayout(state);
        const text =
            net > 0
                ? `Recibes ${totalBack} fichas (+${net} de ganancia) · apostado ${wagered}`
                : net < 0
                    ? `Has perdido ${Math.abs(net)} fichas`
                    : `Empate — recuperas ${totalBack} fichas`;
        const type = net > 0 ? "success" : net < 0 ? "error" : "info";
        setBottomMessage({ text, type });
    }, []);

    useEffect(() => {
        return () => {
            clearDealerRevealTimers();
            clearInitialDealTimers();
        };
    }, [clearDealerRevealTimers, clearInitialDealTimers]);

    useEffect(() => {
        if (!gameState?.sessionId) return;
        if (initialDealSessionRef.current === gameState.sessionId) return;
        initialDealSessionRef.current = gameState.sessionId;
        animatedCardsRef.current = new Set();
        startInitialDeal(gameState);
    }, [gameState?.sessionId, startInitialDeal]);

    useEffect(() => {
        if (!gameState?.finished) {
            resetDealerReveal();
            return;
        }
        if (initialDealPhase !== "done") return;
        if (dealerRevealStartedRef.current) return;
        dealerRevealStartedRef.current = true;
        startDealerReveal(gameState);
    }, [gameState, initialDealPhase, resetDealerReveal, startDealerReveal]);

    useEffect(() => {
        if (dealerPhase !== "done" || !gameState?.finished) return;
        setFinishedBottomMessage(gameState);
        scheduleEndScreen(gameState);
        return () => {
            if (endScreenTimeoutRef.current) clearTimeout(endScreenTimeoutRef.current);
        };
    }, [dealerPhase, gameState, scheduleEndScreen, setFinishedBottomMessage]);

    useEffect(() => {
        if (initialDealPhase !== "done" || !gameState || gameState.finished) return;
        const actions = normalizeActions(gameState.availableActions);
        const handBet = gameState.playerHands[gameState.currentHandIndex]?.bet ?? 0;
        const splitBlocked = actions.includes("SPLIT") && getActionCost("SPLIT", handBet) > balance;
        if (splitBlocked) {
            setBottomMessage({
                text: `Pedir o plantarse — necesitas ${handBet} fichas más para dividir (apuesta ×2)`,
                type: "info",
            });
        } else {
            setBottomMessage({ text: "Tu turno — elige una acción", type: "info" });
        }
    }, [initialDealPhase, gameState, balance]);

    const startNewGame = () => {
        const back = "/images/Card1.png";
        localStorage.setItem("cardBack", back);
        setCardBack(back);
    };

    const startGameApi = async () => {
        if (bet === 0) {
            showToast("Coloca una apuesta antes de unirte a la mesa", "error");
            return;
        }
        if (bet > balance) {
            showToast("Saldo insuficiente para esa apuesta", "error");
            return;
        }
        if (isLoading) return;

        arcadeAudio.unlock();
        setIsLoading(true);

        try {
            const userId = 2;
            const response = await fetch(`${API_BASE}/start?userId=${userId}&bet=${bet}`, {
                method: "POST",
            });
            const data = await response.json();

            if (data.success) {
                resetInitialDeal();
                resetDealerReveal();
                payoutAppliedRef.current = false;
                setGameState(data.data);
                setGameStarted(true);
                setShowEndScreen(false);
                setIsPlaying(false);
                setBalance((prev) => prev - bet);
                arcadeAudio.playChipPlace();
                startNewGame();
            } else {
                showToast(data.message ?? "No se pudo iniciar la partida", "error");
            }
        } catch {
            showToast("No se pudo conectar con el servidor", "error");
        } finally {
            setIsLoading(false);
        }
    };

    const playApi = async (action: "HIT" | "STAND" | "DOUBLE" | "SPLIT") => {
        if (!gameState || !gameState.sessionId || isPlaying) return;

        const currentHand = gameState.playerHands[gameState.currentHandIndex];
        const extraBet = getActionCost(action, currentHand.bet);

        if (extraBet > balance) {
            setBottomMessage({
                text: `Saldo insuficiente — ${actionLabels[action]?.toLowerCase()} cuesta +${extraBet} (apuesta ×2)`,
                type: "error",
            });
            return;
        }

        setIsPlaying(true);
        arcadeAudio.unlock();

        try {
            const response = await fetch(`${API_BASE}/play`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ sessionId: gameState.sessionId, action }),
            });
            const data = await response.json();

            if (data.success) {
                if (extraBet > 0) {
                    setBalance((prev) => prev - extraBet);
                    arcadeAudio.playChipPlace();
                }

                if (action === "SPLIT") {
                    migrateSplitAnimations(gameState.currentHandIndex);
                    arcadeAudio.playCardDeal();
                }

                if (action === "HIT" || action === "DOUBLE") {
                    arcadeAudio.playCardDeal();
                }

                setGameState(data.data);

                const actions = normalizeActions(data.data.availableActions);
                const handBet = data.data.playerHands?.[data.data.currentHandIndex]?.bet ?? 0;
                const canSplit = actions.includes("SPLIT");
                const splitBlocked = canSplit && getActionCost("SPLIT", handBet) > balance;

                if (data.data.finished) {
                    // Resultado y popup tras animación del crupier
                } else if (action === "SPLIT") {
                    setBottomMessage({ text: "Manos divididas — juega cada mano", type: "info" });
                } else if (splitBlocked) {
                    setBottomMessage({
                        text: `Pedir o plantarse — necesitas ${handBet} fichas más para dividir (apuesta ×2)`,
                        type: "info",
                    });
                } else {
                    setBottomMessage({ text: "Tu turno — elige una acción", type: "info" });
                }
            } else {
                setBottomMessage({ text: data.message ?? "Acción no permitida", type: "error" });
                if (data.data) setGameState(data.data);
            }
        } catch {
            setBottomMessage({ text: "Error de conexión al realizar la jugada", type: "error" });
        } finally {
            setIsPlaying(false);
        }
    };

    const addChip = (chip: { value: number; img: string }) => {
        if (bet + chip.value > balance) {
            showToast("No tienes suficiente saldo", "error");
            return;
        }
        arcadeAudio.unlock();
        arcadeAudio.playChipPlace();
        setChipsOnTable((prev) => [...prev, { id: chipId, value: chip.value, img: chip.img }]);
        setChipId((id) => id + 1);
        setBet((prev) => prev + chip.value);
    };

    const removeLastChip = () => {
        if (chipsOnTable.length === 0 || gameStarted) return;
        arcadeAudio.playChipRemove();
        const newChips = chipsOnTable.slice(0, -1);
        setBet(newChips.reduce((sum, chip) => sum + chip.value, 0));
        setChipsOnTable(newChips);
    };

    const HandResultBadge = ({ result }: { result: string }) => {
        const info = resultLabels[result];
        if (!info?.text) return null;
        return (
            <motion.span
                initial={{ scale: 0, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className={`text-sm font-bold px-3 py-1 rounded-full bg-black/40 ${info.color}`}
            >
                {info.text}
            </motion.span>
        );
    };

    const availableActions = normalizeActions(gameState?.availableActions);
    const dealComplete = initialDealPhase === "done";
    const showActionBar = gameStarted && gameState && dealComplete && !gameState.finished && availableActions.length > 0;
    const showReviewBar = reviewMode && !!gameState;
    const showBottomDock = gameStarted && !showReviewBar && (showActionBar || bottomMessage || isPlaying || dealerPhase === "revealing" || initialDealPhase === "dealing");
    const showHandResults = dealerPhase === "done" || reviewMode;
    const currentHandBet = gameState?.playerHands?.[gameState.currentHandIndex]?.bet ?? 0;

    const visibleBetChips = chipsOnTable.slice(-MAX_VISIBLE_CHIPS);

    return (
        <div className="h-dvh w-full flex flex-col bg-gradient-to-b from-green-800 to-green-950 text-white relative overflow-hidden">

            <div className="absolute inset-0 opacity-10 pointer-events-none"
                style={{ backgroundImage: "radial-gradient(circle, #fff 1px, transparent 1px)", backgroundSize: "24px 24px" }}
            />

            {/* Barra superior */}
            <header className="shrink-0 z-40 flex items-center justify-between gap-3 px-5 py-3">
                <div className="flex items-center gap-3 min-w-0">
                    <Link
                        href="/"
                        className="shrink-0 flex items-center gap-1.5 bg-black/50 backdrop-blur-md px-3 py-2.5 rounded-xl border border-yellow-500/35 text-yellow-300 hover:bg-black/70 hover:border-yellow-400/55 transition shadow-lg"
                        title="Volver al menú principal"
                    >
                        <span className="text-lg leading-none" aria-hidden>←</span>
                        <span className="text-[10px] sm:text-xs font-bold uppercase tracking-widest hidden sm:inline">Menú</span>
                    </Link>
                    <div className="bg-black/50 backdrop-blur-md px-4 py-2.5 rounded-2xl border border-white/10 shadow-lg min-w-[7rem]">
                        <div className="text-[10px] text-white/50 uppercase tracking-widest">Saldo</div>
                        <div className="text-yellow-400 font-bold text-xl tabular-nums leading-tight">{balance}</div>
                    </div>
                </div>

                {!gameStarted && bet > 0 && (
                    <div className="bg-black/50 backdrop-blur-md px-4 py-2.5 rounded-2xl border border-yellow-500/20 shadow-lg min-w-[7rem] text-right">
                        <div className="text-[10px] text-white/50 uppercase tracking-widest">Apuesta</div>
                        <div className="text-yellow-400 font-bold text-xl tabular-nums leading-tight">{bet}</div>
                    </div>
                )}
            </header>

            {/* Mazo */}
            <div ref={deckRef} className="absolute top-14 right-5 z-30 pointer-events-none">
                <div className="relative w-[7.25rem] h-[10.75rem]">
                    {[0, 1, 2, 3].map((i) => (
                        <div
                            key={i}
                            className="absolute inset-0"
                            style={{ transform: `translate(${i * 2.5}px, ${i * 2.5}px)`, zIndex: i }}
                        >
                            <CardBackFace
                                cardBack={cardBack}
                                className="h-full w-full"
                                shadow={false}
                                cartoonBorder
                                cartoonShadow={i === 3}
                            />
                        </div>
                    ))}
                </div>
            </div>

            {/* Toast superior solo pre-juego / errores */}
            <AnimatePresence>
                {toast && !gameStarted && (
                    <motion.div
                        initial={{ opacity: 0, y: -16 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -16 }}
                        className={`absolute top-4 left-1/2 -translate-x-1/2 z-50 px-6 py-3 rounded-xl shadow-2xl font-semibold text-sm
                            ${toast.type === "error" ? "bg-red-600/95" : toast.type === "success" ? "bg-green-600/95" : "bg-blue-600/95"}`}
                    >
                        {toast.text}
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Área principal de mesa */}
            <main className="flex-1 min-h-0 relative z-10 flex flex-col overflow-hidden">

            {/* Mesa */}
            {gameState && (
                <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-2 sm:gap-4 px-4 py-1 overflow-hidden">
                    <div className="text-center">
                        <div className="flex items-center justify-center gap-3 mb-3">
                            <h2 className="text-lg font-bold text-white/80 uppercase tracking-widest">Crupier</h2>
                            {(dealerPhase === "done" || reviewMode) && gameState.finished && (
                                <span className="text-sm bg-black/30 px-3 py-1 rounded-full">
                                    {gameState.dealerHand.score} pts
                                    {gameState.dealerHand.blackjack && " · BJ"}
                                </span>
                            )}
                        </div>
                        <div className="flex gap-3 justify-center min-h-[9rem] sm:min-h-[10rem]">
                            {(() => {
                                const dealerCards = gameState.dealerHand.cards;
                                const showAllDealer = reviewMode || dealerPhase === "done";
                                const inReveal = gameState.finished && dealerPhase === "revealing";
                                const playing = !gameState.finished;

                                return dealerCards.map((card, i) => {
                                    const slotKey = cardSlotKey("D", 0, i);
                                    if (!isCardOnTable(slotKey)) return null;

                                    if (initialDealPhase === "done") {
                                        if (showAllDealer) {
                                            // mostrar todas
                                        } else if (inReveal) {
                                            if (i >= dealerShowCount) return null;
                                        } else if (playing && i >= 2) {
                                            return null;
                                        }
                                    }

                                    const hideCard =
                                        i === 1 &&
                                        !holeRevealed &&
                                        !showAllDealer &&
                                        (playing || inReveal);
                                    const animateDeal =
                                        shouldAnimateCard(slotKey) &&
                                        !(i === 1 && holeRevealed) &&
                                        (inReveal ? i >= 2 : true);

                                    return (
                                        <div key={slotKey}>
                                            <PlayingCard
                                                card={card}
                                                hidden={hideCard}
                                                cardBack={cardBack}
                                                animateDeal={animateDeal}
                                                flipReveal={i === 1 && flipHole}
                                                deckRef={deckRef}
                                            />
                                        </div>
                                    );
                                });
                            })()}
                        </div>
                    </div>

                    <div className="w-2/3 max-w-xl border-t border-yellow-500/30 relative">
                        <span className="absolute left-1/2 -translate-x-1/2 -top-3 bg-green-900 px-4 text-yellow-500/60 text-xs tracking-widest">
                            BLACKJACK PAGA 3:2
                        </span>
                    </div>

                    <div className="text-center w-full px-4">
                        <div className="flex items-center justify-center gap-3 mb-4">
                            <h2 className="text-lg font-bold text-white/80 uppercase tracking-widest">Tu mano</h2>
                            {gameState.totalWagered > 0 && (
                                <span className="text-xs bg-black/30 px-3 py-1 rounded-full text-yellow-300">
                                    Apostado: {gameState.totalWagered}
                                </span>
                            )}
                        </div>

                        <div className="flex gap-8 justify-center items-start flex-wrap">
                            {gameState.playerHands.map((hand, hi) => {
                                const isActive = !gameState.finished && gameState.currentHandIndex === hi;
                                return (
                                    <motion.div
                                        key={hi}
                                        layout
                                        animate={{
                                            scale: isActive ? 1.05 : 0.95,
                                            opacity: gameState.finished || isActive ? 1 : 0.55,
                                        }}
                                        transition={{ type: "spring", stiffness: 200, damping: 22 }}
                                        className={`relative rounded-2xl p-4 sm:p-5 transition-shadow mb-1
                                            ${isActive ? "ring-2 ring-yellow-400 shadow-yellow-400/20 shadow-xl bg-black/20" : "bg-black/10"}
                                            ${gameState.playerHands.length > 1 ? "min-w-[200px]" : ""}`}
                                    >
                                        {gameState.playerHands.length > 1 && (
                                            <p className="text-xs text-white/50 mb-2 font-semibold">Mano {hi + 1}</p>
                                        )}

                                        <div className="relative flex justify-center mx-auto" style={{ minWidth: hand.cards.length * 35 + 80, height: 160 }}>
                                            {hand.cards.map((card, i) => {
                                                const slotKey = cardSlotKey("P", hi, i);
                                                if (!isCardOnTable(slotKey)) return null;

                                                return (
                                                    <div
                                                        key={slotKey}
                                                        className="absolute"
                                                        style={{
                                                            left: i * 35,
                                                            top: i * -5,
                                                            transform: `rotate(${i * 3 - 4}deg)`,
                                                            zIndex: i,
                                                        }}
                                                    >
                                                        <PlayingCard
                                                            card={card}
                                                            cardBack={cardBack}
                                                            animateDeal={shouldAnimateCard(slotKey)}
                                                            deckRef={deckRef}
                                                        />
                                                    </div>
                                                );
                                            })}
                                        </div>

                                        <div className="flex items-center justify-center gap-2 mt-2 flex-wrap pb-1">
                                            {dealComplete && (
                                                <>
                                                    <span className="text-sm font-bold bg-black/30 px-3 py-1 rounded-full">
                                                        {hand.score} pts
                                                    </span>
                                                    {hand.bet > 0 && (
                                                        <span className="text-xs text-yellow-300 bg-black/30 px-2 py-1 rounded-full">
                                                            Apuesta: {hand.bet}
                                                        </span>
                                                    )}
                                                    {hand.blackjack && <span className="text-xs font-bold text-yellow-300">BJ</span>}
                                                    {hand.bust && <span className="text-xs font-bold text-red-400">PASADO</span>}
                                                    {gameState.finished && showHandResults && <HandResultBadge result={hand.result} />}
                                                </>
                                            )}
                                        </div>
                                    </motion.div>
                                );
                            })}
                        </div>
                    </div>
                </div>
            )}
            </main>

            {/* Barra de acciones en partida — integrada en el layout, no fixed */}
            <AnimatePresence>
                {showBottomDock && (
                    <motion.footer
                        initial={{ y: 40, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ y: 40, opacity: 0 }}
                        className="shrink-0 z-30 px-4 pb-4 pt-2 border-t border-white/10 bg-green-950/85 backdrop-blur-md"
                    >
                        <div className="max-w-3xl mx-auto flex flex-col gap-2">
                            <AnimatePresence mode="wait">
                                {bottomMessage && (
                                    <motion.p
                                        key={bottomMessage.text}
                                        initial={{ opacity: 0, y: 6 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: 4 }}
                                        className={`text-center py-2 px-4 rounded-xl text-sm font-medium tracking-wide
                                            ${bottomMessage.type === "success"
                                                ? "text-green-300"
                                                : bottomMessage.type === "error"
                                                    ? "text-red-300"
                                                    : "text-white/80"
                                            }`}
                                    >
                                        {bottomMessage.text}
                                    </motion.p>
                                )}
                                {isPlaying && !bottomMessage && (
                                    <motion.p
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: [0.5, 1, 0.5] }}
                                        transition={{ repeat: Infinity, duration: 1.2 }}
                                        className="text-center py-1 text-sm text-white/50"
                                    >
                                        Procesando jugada...
                                    </motion.p>
                                )}
                            </AnimatePresence>

                            {showActionBar && gameState && (
                                <div className="flex justify-center gap-2 sm:gap-3 flex-wrap">
                                    {availableActions.map((action) => {
                                        const disabled = isActionDisabled(action, isPlaying, balance, currentHandBet);
                                        const style = actionStyles[action];
                                        const label = actionLabels[action] ?? action;
                                        const costLabel = getActionCostLabel(action, currentHandBet);

                                        return (
                                            <motion.button
                                                key={action}
                                                type="button"
                                                whileHover={disabled ? {} : { scale: 1.04, y: -2 }}
                                                whileTap={disabled ? {} : { scale: 0.97 }}
                                                disabled={disabled}
                                                onClick={() => playApi(action as "HIT" | "STAND" | "DOUBLE" | "SPLIT")}
                                                className={`relative min-w-[6.5rem] sm:min-w-[7.5rem] px-4 sm:px-5 py-3 rounded-2xl font-bold text-white shadow-lg text-sm
                                                    bg-gradient-to-b ${style?.bg ?? "from-gray-500 to-gray-700"}
                                                    ring-1 ${style?.ring ?? "ring-white/20"}
                                                    border border-white/10
                                                    ${disabled ? "opacity-45 cursor-not-allowed" : "cursor-pointer"}
                                                    ${disabled && (action === "SPLIT" || action === "DOUBLE") ? "grayscale" : ""}
                                                `}
                                            >
                                                <span className="flex items-center justify-center gap-2">
                                                    <span className="text-base opacity-80">{style?.icon}</span>
                                                    <span>{label}</span>
                                                </span>
                                                {costLabel && (
                                                    <span className="block text-[10px] font-normal opacity-80 mt-0.5">
                                                        {costLabel}
                                                    </span>
                                                )}
                                            </motion.button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    </motion.footer>
                )}
            </AnimatePresence>

            {/* Barra al revisar cartas del crupier */}
            <AnimatePresence>
                {showReviewBar && (
                    <motion.footer
                        initial={{ y: 40, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ y: 40, opacity: 0 }}
                        className="shrink-0 z-30 px-4 pb-4 pt-2 border-t border-white/10 bg-green-950/90 backdrop-blur-md"
                    >
                        <div className="max-w-3xl mx-auto flex flex-col items-center gap-2">
                            <p className="text-center text-sm text-white/60">Revisando la mano del crupier</p>
                            <button
                                type="button"
                                onClick={() => { setReviewMode(false); setShowEndScreen(true); }}
                                className="min-w-[12rem] bg-gradient-to-b from-slate-500 to-slate-700 hover:from-slate-400 hover:to-slate-600 text-white py-3 px-8 rounded-2xl font-bold shadow-lg ring-1 ring-white/15 border border-white/10 transition"
                            >
                                Volver al resultado
                            </button>
                        </div>
                    </motion.footer>
                )}
            </AnimatePresence>

            {/* Modal unirse — fixed para no recortar esquinas */}
            {!gameStarted && (
                <div className="fixed inset-x-0 top-[3.5rem] bottom-44 z-20 flex items-start justify-center pointer-events-none px-4 pt-2 sm:pt-6">
                    <motion.div
                        initial={{ scale: 0.92, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        className="pointer-events-auto max-w-md w-full rounded-[1.75rem] overflow-hidden shadow-2xl ring-1 ring-white/15 bg-gradient-to-b from-green-900/90 to-black/80 backdrop-blur-xl border border-white/10 p-10 sm:p-12 flex flex-col items-center"
                    >
                        <h1 className="text-3xl font-extrabold mb-2 tracking-wide">BLACKJACK</h1>
                        <p className="text-yellow-400/90 mb-1 text-base font-semibold tabular-nums">
                            Saldo disponible: {balance} fichas
                        </p>
                        <p className="text-white/55 mb-6 text-sm text-center leading-relaxed">
                            Elige fichas abajo y colócalas en el círculo de apuesta
                        </p>
                        <button
                            onClick={startGameApi}
                            disabled={bet === 0 || isLoading}
                            className="bg-yellow-500 text-black px-14 py-4 rounded-2xl font-bold shadow-lg hover:bg-yellow-400 hover:scale-[1.02] transition disabled:opacity-50 disabled:hover:scale-100 text-xl w-full sm:w-auto"
                        >
                            {isLoading ? "Cargando..." : "UNIRSE"}
                        </button>
                        <ColdStartHint active={isLoading} className="mt-4 text-center text-xs sm:text-sm text-amber-200/90 leading-relaxed" />
                    </motion.div>
                </div>
            )}

            {/* Zona de apuestas pre-juego */}
            {!gameStarted && (
                <footer className="shrink-0 z-20 px-4 pb-5 pt-2">
                    <div className="max-w-2xl mx-auto flex flex-col items-center gap-4">
                        {/* Círculo de apuesta */}
                        <div className="flex flex-col items-center">
                            <motion.button
                                type="button"
                                onClick={removeLastChip}
                                disabled={chipsOnTable.length === 0}
                                whileTap={chipsOnTable.length > 0 ? { scale: 0.97 } : {}}
                                className={`relative w-36 h-36 rounded-full flex items-center justify-center transition-all
                                    border-2 border-dashed shadow-inner
                                    ${chipsOnTable.length > 0
                                        ? "border-yellow-400/60 bg-yellow-500/10 ring-4 ring-yellow-400/15 cursor-pointer hover:bg-yellow-500/15"
                                        : "border-white/20 bg-black/20 cursor-default"
                                    }`}
                                title={chipsOnTable.length > 0 ? "Clic para quitar la última ficha" : undefined}
                            >
                                <div className="absolute inset-3 rounded-full border border-white/5 bg-green-950/30" />

                                <div className="relative w-full h-full flex items-center justify-center">
                                    <AnimatePresence mode="popLayout">
                                        {visibleBetChips.length === 0 ? (
                                            <motion.span
                                                key="empty"
                                                initial={{ opacity: 0 }}
                                                animate={{ opacity: 1 }}
                                                exit={{ opacity: 0 }}
                                                className="text-white/30 text-xs font-semibold uppercase tracking-widest px-4 text-center"
                                            >
                                                Tu apuesta
                                            </motion.span>
                                        ) : (
                                            visibleBetChips.map((chip, index) => (
                                                <motion.div
                                                    key={chip.id}
                                                    initial={{ y: 60, opacity: 0, scale: 0.6 }}
                                                    animate={{
                                                        y: -index * 5,
                                                        x: (index % 2 === 0 ? -1 : 1) * (index * 2),
                                                        opacity: 1,
                                                        scale: 1,
                                                        rotate: (index % 2 === 0 ? -1 : 1) * (4 + index),
                                                    }}
                                                    exit={{ y: 20, opacity: 0, scale: 0.5 }}
                                                    transition={{ type: "spring", stiffness: 320, damping: 22 }}
                                                    className="absolute"
                                                    style={{ zIndex: index }}
                                                >
                                                    <img
                                                        src={chip.img}
                                                        alt={`Ficha ${chip.value}`}
                                                        className="w-[4.5rem] h-[4.5rem] drop-shadow-2xl"
                                                    />
                                                </motion.div>
                                            ))
                                        )}
                                    </AnimatePresence>

                                    {bet > 0 && (
                                        <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 bg-black/70 backdrop-blur-sm px-3 py-1 rounded-full border border-yellow-500/30">
                                            <span className="text-yellow-300 font-bold text-sm tabular-nums">{bet}</span>
                                        </div>
                                    )}
                                </div>
                            </motion.button>
                            <p className="text-[11px] text-white/35 mt-2 h-4">
                                {chipsOnTable.length > 0 ? "Clic en el círculo para deshacer" : " "}
                            </p>
                        </div>

                        {/* Bandeja de fichas */}
                        <div className="w-full bg-gradient-to-b from-amber-950/50 to-black/50 backdrop-blur-md rounded-2xl border border-amber-700/25 shadow-2xl px-4 py-4 sm:px-8">
                            <p className="text-center text-[10px] text-amber-200/50 uppercase tracking-[0.2em] mb-3 font-semibold">
                                Fichas de casino
                            </p>
                            <div className="flex justify-center items-end gap-3 sm:gap-6 flex-wrap">
                                {chipConfig.map((chip) => (
                                    <motion.button
                                        key={chip.value}
                                        type="button"
                                        whileHover={{ scale: 1.1, y: -6 }}
                                        whileTap={{ scale: 0.92 }}
                                        onClick={() => addChip(chip)}
                                        className="flex flex-col items-center gap-1.5 group"
                                    >
                                        <div className="relative p-1 rounded-full ring-1 ring-white/10 group-hover:ring-yellow-400/40 transition-shadow shadow-lg">
                                            <img
                                                src={chip.img}
                                                alt={`Ficha ${chip.value}`}
                                                className="w-14 h-14 sm:w-16 sm:h-16 drop-shadow-xl"
                                            />
                                        </div>
                                        <span className="text-[11px] font-bold text-amber-100/80 tabular-nums">{chip.value}</span>
                                    </motion.button>
                                ))}
                            </div>
                        </div>
                    </div>
                </footer>
            )}
            {/* Popup resultados (tarde) */}
            <AnimatePresence>
                {showEndScreen && gameState && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center"
                    >
                        <motion.div
                            initial={{ scale: 0.75, opacity: 0, y: 30 }}
                            animate={{ scale: 1, opacity: 1, y: 0 }}
                            exit={{ scale: 0.75, opacity: 0 }}
                            className="bg-gradient-to-b from-green-800 to-green-950 rounded-2xl p-10 w-[440px] shadow-2xl text-center border border-white/10"
                        >
                            <h2 className="text-4xl font-extrabold mb-2">
                                {gameState.playerWon && "Victoria"}
                                {gameState.playerLost && "Derrota"}
                                {!gameState.playerWon && !gameState.playerLost && "Empate"}
                            </h2>

                            <p className="text-white/60 text-sm mb-4 capitalize">
                                {gameState.endReason?.replace(/_/g, " ")}
                            </p>

                            <div className="bg-black/30 rounded-xl p-4 mb-4">
                                <p className="text-sm text-white/60">Recibes en tu saldo</p>
                                <p className={`text-3xl font-bold tabular-nums ${gameState.playerWon
                                    ? "text-green-400"
                                    : !gameState.playerWon && !gameState.playerLost
                                        ? "text-yellow-300"
                                        : "text-red-400"
                                    }`}>
                                    {getTotalPayout(gameState)}
                                </p>
                                {gameState.amountWonOrLost !== 0 && (
                                    <p className={`text-sm tabular-nums mt-1 ${gameState.amountWonOrLost > 0
                                        ? "text-green-300"
                                        : "text-red-300"
                                        }`}>
                                        Ganancia neta: {gameState.amountWonOrLost > 0 && "+"}
                                        {gameState.amountWonOrLost}
                                    </p>
                                )}
                                <p className="text-xs text-white/40 mt-1">
                                    Total apostado: {getEffectiveWagered(gameState)}
                                </p>
                            </div>

                            {gameState.playerHands.length > 1 && (
                                <div className="flex flex-wrap gap-2 justify-center mb-4">
                                    {gameState.playerHands.map((hand, i) => (
                                        <span key={i} className={`text-xs px-3 py-1 rounded-full bg-black/30 ${resultLabels[hand.result]?.color}`}>
                                            Mano {i + 1}: {resultLabels[hand.result]?.text || hand.result}
                                        </span>
                                    ))}
                                </div>
                            )}

                            {bonusChips && (
                                <motion.div
                                    initial={{ opacity: 0, y: 10 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    className="bg-yellow-400/20 border border-yellow-300 text-yellow-200 rounded-xl p-4 mb-4"
                                >
                                    <p className="font-bold">Te regalamos 100 fichas para seguir jugando</p>
                                </motion.div>
                            )}

                            <div className="flex flex-col gap-3">
                                <button
                                    onClick={() => { setShowEndScreen(false); setReviewMode(true); }}
                                    className="bg-blue-500 hover:bg-blue-400 text-white py-3 rounded-xl font-bold transition"
                                >
                                    Ver cartas del crupier
                                </button>
                                <button
                                    onClick={() => {
                                        setShowEndScreen(false);
                                        setReviewMode(false);
                                        setGameStarted(false);
                                        setGameState(null);
                                        payoutAppliedRef.current = false;
                                        setBet(0);
                                        setChipsOnTable([]);
                                        setBottomMessage(null);
                                        resetInitialDeal();
                                        resetDealerReveal();
                                        animatedCardsRef.current = new Set();
                                        if (endScreenTimeoutRef.current) clearTimeout(endScreenTimeoutRef.current);
                                        startNewGame();
                                        setBonusChips(false);
                                    }}
                                    className="bg-yellow-500 hover:bg-yellow-400 text-black py-3 rounded-xl font-bold transition"
                                >
                                    Nueva partida
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
