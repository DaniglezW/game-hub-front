export type AmbientTrack = "lobby" | "space" | "battle" | "void" | "casino" | "pacman" | "neon";

export type PewVariant = "player" | "enemy";

const STORAGE_MUSIC_VOL = "arcadeMusicVolume";
const STORAGE_SFX_VOL = "arcadeSfxVolume";
const STORAGE_MUSIC_MUTED = "arcadeMusicMuted";

export type AudioSettings = {
    musicVolume: number;
    sfxVolume: number;
    musicMuted: boolean;
};

type SettingsListener = (settings: AudioSettings) => void;

function readNumber(key: string, fallback: number) {
    try {
        const v = localStorage.getItem(key);
        if (v == null) return fallback;
        const n = parseFloat(v);
        return Number.isFinite(n) ? n : fallback;
    } catch {
        return fallback;
    }
}

function readBool(key: string, fallback: boolean) {
    try {
        const v = localStorage.getItem(key);
        if (v == null) return fallback;
        return v === "true";
    } catch {
        return fallback;
    }
}

class ArcadeAudioManager {
    private ctx: AudioContext | null = null;
    private masterGain: GainNode | null = null;
    private musicGain: GainNode | null = null;
    private sfxGain: GainNode | null = null;
    private ambientNodes: AudioScheduledSourceNode[] = [];
    private ambientTimers: ReturnType<typeof setInterval>[] = [];
    private currentAmbient: AmbientTrack | null = null;
    private wakaToggle = false;
    private listeners = new Set<SettingsListener>();

    getSettings(): AudioSettings {
        return {
            musicVolume: readNumber(STORAGE_MUSIC_VOL, 0.32),
            sfxVolume: readNumber(STORAGE_SFX_VOL, 0.55),
            musicMuted: readBool(STORAGE_MUSIC_MUTED, false),
        };
    }

    private persist(partial: Partial<AudioSettings>) {
        try {
            if (partial.musicVolume != null) {
                localStorage.setItem(STORAGE_MUSIC_VOL, String(partial.musicVolume));
            }
            if (partial.sfxVolume != null) {
                localStorage.setItem(STORAGE_SFX_VOL, String(partial.sfxVolume));
            }
            if (partial.musicMuted != null) {
                localStorage.setItem(STORAGE_MUSIC_MUTED, String(partial.musicMuted));
            }
        } catch {
            /* ignore */
        }
        this.applyGainLevels();
        this.notify();
    }

    setMusicVolume(volume: number) {
        this.persist({ musicVolume: Math.max(0, Math.min(1, volume)) });
    }

    setSfxVolume(volume: number) {
        this.persist({ sfxVolume: Math.max(0, Math.min(1, volume)) });
    }

    setMusicMuted(muted: boolean) {
        this.persist({ musicMuted: muted });
    }

    subscribe(listener: SettingsListener) {
        this.listeners.add(listener);
        listener(this.getSettings());
        return () => {
            this.listeners.delete(listener);
        };
    }

    private notify() {
        const settings = this.getSettings();
        this.listeners.forEach((l) => l(settings));
    }

    private ensureContext() {
        if (typeof window === "undefined") return null;
        if (!this.ctx) {
            const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
            if (!Ctx) return null;
            this.ctx = new Ctx();
            this.masterGain = this.ctx.createGain();
            this.musicGain = this.ctx.createGain();
            this.sfxGain = this.ctx.createGain();
            this.musicGain.connect(this.masterGain);
            this.sfxGain.connect(this.masterGain);
            this.masterGain.connect(this.ctx.destination);
            this.applyGainLevels();
        }
        if (this.ctx.state === "suspended") {
            void this.ctx.resume();
        }
        return this.ctx;
    }

    unlock() {
        this.ensureContext();
    }

    private applyGainLevels() {
        const { musicVolume, sfxVolume, musicMuted } = this.getSettings();
        if (this.musicGain) {
            this.musicGain.gain.value = musicMuted ? 0 : musicVolume;
        }
        if (this.sfxGain) {
            this.sfxGain.gain.value = sfxVolume;
        }
    }

    private sfxLevel(scale = 1) {
        return this.getSettings().sfxVolume * scale;
    }

    playPew(variant: PewVariant = "player") {
        const ctx = this.ensureContext();
        if (!ctx || !this.sfxGain) return;

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "square";
        const start = variant === "enemy" ? 220 : 380;
        const end = variant === "enemy" ? 90 : 120;
        osc.frequency.setValueAtTime(start, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(Math.max(end, 40), ctx.currentTime + 0.1);
        gain.gain.setValueAtTime(this.sfxLevel(0.12), ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.11);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start();
        osc.stop(ctx.currentTime + 0.12);
    }

    playExplosion() {
        const ctx = this.ensureContext();
        if (!ctx || !this.sfxGain) return;

        const bufferSize = ctx.sampleRate * 0.25;
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
        }

        const src = ctx.createBufferSource();
        src.buffer = buffer;
        const filter = ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = 900;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(this.sfxLevel(0.2), ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.28);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.sfxGain);
        src.start();
    }

    playHit() {
        const ctx = this.ensureContext();
        if (!ctx || !this.sfxGain) return;

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(160, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(40, ctx.currentTime + 0.18);
        gain.gain.setValueAtTime(this.sfxLevel(0.16), ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.2);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start();
        osc.stop(ctx.currentTime + 0.21);
    }

    playPowerUp() {
        const ctx = this.ensureContext();
        if (!ctx || !this.sfxGain) return;

        [440, 660, 880].forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            const t = ctx.currentTime + i * 0.06;
            osc.type = "sine";
            osc.frequency.setValueAtTime(freq, t);
            gain.gain.setValueAtTime(this.sfxLevel(0.1), t);
            gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
            osc.connect(gain);
            gain.connect(this.sfxGain!);
            osc.start(t);
            osc.stop(t + 0.13);
        });
    }

    playBounce() {
        const ctx = this.ensureContext();
        if (!ctx || !this.sfxGain) return;

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(520, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(280, ctx.currentTime + 0.06);
        gain.gain.setValueAtTime(this.sfxLevel(0.08), ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.07);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start();
        osc.stop(ctx.currentTime + 0.08);
    }

    playCoinInsert() {
        const ctx = this.ensureContext();
        if (!ctx || !this.sfxGain) return;
        const t = ctx.currentTime;

        const ping = ctx.createOscillator();
        const pingGain = ctx.createGain();
        ping.type = "sine";
        ping.frequency.setValueAtTime(2400, t);
        ping.frequency.exponentialRampToValueAtTime(900, t + 0.07);
        pingGain.gain.setValueAtTime(this.sfxLevel(0.1), t);
        pingGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
        ping.connect(pingGain);
        pingGain.connect(this.sfxGain);
        ping.start(t);
        ping.stop(t + 0.1);

        const slot = ctx.createOscillator();
        const slotGain = ctx.createGain();
        slot.type = "triangle";
        slot.frequency.setValueAtTime(320, t + 0.05);
        slot.frequency.exponentialRampToValueAtTime(90, t + 0.14);
        slotGain.gain.setValueAtTime(this.sfxLevel(0.14), t + 0.05);
        slotGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
        slot.connect(slotGain);
        slotGain.connect(this.sfxGain);
        slot.start(t + 0.05);
        slot.stop(t + 0.17);

        [523, 659, 784].forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            const at = t + 0.12 + i * 0.055;
            osc.type = "square";
            osc.frequency.setValueAtTime(freq, at);
            gain.gain.setValueAtTime(this.sfxLevel(0.055), at);
            gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.09);
            osc.connect(gain);
            gain.connect(this.sfxGain!);
            osc.start(at);
            osc.stop(at + 0.1);
        });
    }

    playChipPlace() {
        const ctx = this.ensureContext();
        if (!ctx || !this.sfxGain) return;
        const t = ctx.currentTime;

        const thud = ctx.createOscillator();
        const thudGain = ctx.createGain();
        thud.type = "sine";
        thud.frequency.setValueAtTime(420, t);
        thud.frequency.exponentialRampToValueAtTime(180, t + 0.05);
        thudGain.gain.setValueAtTime(this.sfxLevel(0.14), t);
        thudGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
        thud.connect(thudGain);
        thudGain.connect(this.sfxGain);
        thud.start(t);
        thud.stop(t + 0.07);

        const click = ctx.createOscillator();
        const clickGain = ctx.createGain();
        click.type = "triangle";
        click.frequency.setValueAtTime(880, t + 0.01);
        clickGain.gain.setValueAtTime(this.sfxLevel(0.06), t + 0.01);
        clickGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
        click.connect(clickGain);
        clickGain.connect(this.sfxGain);
        click.start(t + 0.01);
        click.stop(t + 0.05);
    }

    playChipRemove() {
        const ctx = this.ensureContext();
        if (!ctx || !this.sfxGain) return;
        const t = ctx.currentTime;

        const slide = ctx.createOscillator();
        const slideGain = ctx.createGain();
        slide.type = "sine";
        slide.frequency.setValueAtTime(620, t);
        slide.frequency.exponentialRampToValueAtTime(340, t + 0.08);
        slideGain.gain.setValueAtTime(this.sfxLevel(0.09), t);
        slideGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
        slide.connect(slideGain);
        slideGain.connect(this.sfxGain);
        slide.start(t);
        slide.stop(t + 0.1);
    }

    playCardDeal() {
        const ctx = this.ensureContext();
        if (!ctx || !this.sfxGain) return;
        const t = ctx.currentTime;

        const whoosh = ctx.createOscillator();
        const whooshGain = ctx.createGain();
        whoosh.type = "sine";
        whoosh.frequency.setValueAtTime(320, t);
        whoosh.frequency.exponentialRampToValueAtTime(110, t + 0.1);
        whooshGain.gain.setValueAtTime(this.sfxLevel(0.09), t);
        whooshGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
        whoosh.connect(whooshGain);
        whooshGain.connect(this.sfxGain);
        whoosh.start(t);
        whoosh.stop(t + 0.12);

        const snap = ctx.createOscillator();
        const snapGain = ctx.createGain();
        snap.type = "triangle";
        snap.frequency.setValueAtTime(220, t + 0.08);
        snapGain.gain.setValueAtTime(this.sfxLevel(0.16), t + 0.08);
        snapGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
        snap.connect(snapGain);
        snapGain.connect(this.sfxGain);
        snap.start(t + 0.08);
        snap.stop(t + 0.16);

        const bufferSize = Math.floor(ctx.sampleRate * 0.025);
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize) * 0.25;
        }
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        const rustle = ctx.createGain();
        rustle.gain.setValueAtTime(this.sfxLevel(0.07), t + 0.06);
        rustle.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
        src.connect(rustle);
        rustle.connect(this.sfxGain);
        src.start(t + 0.06);
    }

    playCardFlip() {
        const ctx = this.ensureContext();
        if (!ctx || !this.sfxGain) return;
        const t = ctx.currentTime;

        const bufferSize = Math.floor(ctx.sampleRate * 0.04);
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize) * 0.4;
        }

        const src = ctx.createBufferSource();
        src.buffer = buffer;
        const filter = ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.value = 1200;
        filter.Q.value = 0.8;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(this.sfxLevel(0.12), t);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.sfxGain);
        src.start(t);
    }

    playCasinoWin() {
        const ctx = this.ensureContext();
        if (!ctx || !this.sfxGain) return;
        [523, 659, 784, 1047].forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            const t = ctx.currentTime + i * 0.1;
            osc.type = "sine";
            osc.frequency.setValueAtTime(freq, t);
            gain.gain.setValueAtTime(this.sfxLevel(0.11), t);
            gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
            osc.connect(gain);
            gain.connect(this.sfxGain!);
            osc.start(t);
            osc.stop(t + 0.24);
        });
    }

    playCasinoLose() {
        const ctx = this.ensureContext();
        if (!ctx || !this.sfxGain) return;
        [330, 262, 196].forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            const t = ctx.currentTime + i * 0.14;
            osc.type = "triangle";
            osc.frequency.setValueAtTime(freq, t);
            gain.gain.setValueAtTime(this.sfxLevel(0.1), t);
            gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
            osc.connect(gain);
            gain.connect(this.sfxGain!);
            osc.start(t);
            osc.stop(t + 0.3);
        });
    }

    playCasinoPush() {
        const ctx = this.ensureContext();
        if (!ctx || !this.sfxGain) return;
        [392, 392].forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            const t = ctx.currentTime + i * 0.12;
            osc.type = "sine";
            osc.frequency.setValueAtTime(freq, t);
            gain.gain.setValueAtTime(this.sfxLevel(0.08), t);
            gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
            osc.connect(gain);
            gain.connect(this.sfxGain!);
            osc.start(t);
            osc.stop(t + 0.16);
        });
    }

    playWaka() {
        const ctx = this.ensureContext();
        if (!ctx || !this.sfxGain) return;
        this.wakaToggle = !this.wakaToggle;
        const freq = this.wakaToggle ? 420 : 310;

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "square";
        osc.frequency.setValueAtTime(freq, ctx.currentTime);
        gain.gain.setValueAtTime(this.sfxLevel(0.045), ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.05);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start();
        osc.stop(ctx.currentTime + 0.06);
    }

    playPacPower() {
        const ctx = this.ensureContext();
        if (!ctx || !this.sfxGain) return;
        [220, 330, 440, 550].forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            const t = ctx.currentTime + i * 0.04;
            osc.type = "square";
            osc.frequency.setValueAtTime(freq, t);
            gain.gain.setValueAtTime(this.sfxLevel(0.07), t);
            gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
            osc.connect(gain);
            gain.connect(this.sfxGain!);
            osc.start(t);
            osc.stop(t + 0.09);
        });
    }

    playPacDeath() {
        const ctx = this.ensureContext();
        if (!ctx || !this.sfxGain) return;
        [400, 320, 260, 180, 120].forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            const t = ctx.currentTime + i * 0.09;
            osc.type = "triangle";
            osc.frequency.setValueAtTime(freq, t);
            gain.gain.setValueAtTime(this.sfxLevel(0.09), t);
            gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
            osc.connect(gain);
            gain.connect(this.sfxGain!);
            osc.start(t);
            osc.stop(t + 0.13);
        });
    }

    playPacGhost() {
        const ctx = this.ensureContext();
        if (!ctx || !this.sfxGain) return;
        [880, 1100, 1320].forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            const t = ctx.currentTime + i * 0.05;
            osc.type = "square";
            osc.frequency.setValueAtTime(freq, t);
            gain.gain.setValueAtTime(this.sfxLevel(0.06), t);
            gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
            osc.connect(gain);
            gain.connect(this.sfxGain!);
            osc.start(t);
            osc.stop(t + 0.08);
        });
    }

    playPacLevelClear() {
        const ctx = this.ensureContext();
        if (!ctx || !this.sfxGain) return;
        [523, 659, 784, 988, 784].forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            const t = ctx.currentTime + i * 0.08;
            osc.type = "square";
            osc.frequency.setValueAtTime(freq, t);
            gain.gain.setValueAtTime(this.sfxLevel(0.07), t);
            gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
            osc.connect(gain);
            gain.connect(this.sfxGain!);
            osc.start(t);
            osc.stop(t + 0.11);
        });
    }

    playTronTurn() {
        const ctx = this.ensureContext();
        if (!ctx || !this.sfxGain) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(680, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(920, ctx.currentTime + 0.04);
        gain.gain.setValueAtTime(this.sfxLevel(0.04), ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.05);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start();
        osc.stop(ctx.currentTime + 0.06);
    }

    playTronCrash() {
        const ctx = this.ensureContext();
        if (!ctx || !this.sfxGain) return;
        const t = ctx.currentTime;

        const bufferSize = Math.floor(ctx.sampleRate * 0.18);
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
        }
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        const filter = ctx.createBiquadFilter();
        filter.type = "highpass";
        filter.frequency.value = 400;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(this.sfxLevel(0.14), t);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.sfxGain);
        src.start(t);

        const zap = ctx.createOscillator();
        const zapGain = ctx.createGain();
        zap.type = "sawtooth";
        zap.frequency.setValueAtTime(180, t);
        zap.frequency.exponentialRampToValueAtTime(40, t + 0.15);
        zapGain.gain.setValueAtTime(this.sfxLevel(0.08), t);
        zapGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
        zap.connect(zapGain);
        zapGain.connect(this.sfxGain);
        zap.start(t);
        zap.stop(t + 0.17);
    }

    playTronPoint() {
        const ctx = this.ensureContext();
        if (!ctx || !this.sfxGain) return;
        [660, 880, 1100].forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            const t = ctx.currentTime + i * 0.06;
            osc.type = "sine";
            osc.frequency.setValueAtTime(freq, t);
            gain.gain.setValueAtTime(this.sfxLevel(0.09), t);
            gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
            osc.connect(gain);
            gain.connect(this.sfxGain!);
            osc.start(t);
            osc.stop(t + 0.11);
        });
    }

    stopAmbient() {
        this.ambientTimers.forEach(clearInterval);
        this.ambientTimers = [];
        this.ambientNodes.forEach((node) => {
            try {
                node.stop();
            } catch {
                /* ignore */
            }
        });
        this.ambientNodes = [];
        this.currentAmbient = null;
    }

    startAmbient(track: AmbientTrack) {
        if (this.currentAmbient === track) return;
        this.stopAmbient();
        this.currentAmbient = track;

        const ctx = this.ensureContext();
        if (!ctx || !this.musicGain) return;

        if (track === "lobby") {
            this.startLobbyAmbient(ctx);
        } else if (track === "space") {
            this.startSpaceAmbient(ctx);
        } else if (track === "battle") {
            this.startBattleAmbient(ctx);
        } else if (track === "casino") {
            this.startCasinoAmbient(ctx);
        } else if (track === "pacman") {
            this.startPacmanAmbient(ctx);
        } else if (track === "neon") {
            this.startNeonAmbient(ctx);
        } else {
            this.startVoidAmbient(ctx);
        }
    }

    private playTone(
        ctx: AudioContext,
        freq: number,
        duration: number,
        volume: number,
        type: OscillatorType = "triangle",
        when = ctx.currentTime
    ) {
        if (!this.musicGain) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, when);
        gain.gain.setValueAtTime(0.0001, when);
        gain.gain.linearRampToValueAtTime(volume, when + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
        osc.connect(gain);
        gain.connect(this.musicGain);
        osc.start(when);
        osc.stop(when + duration + 0.02);
        this.ambientNodes.push(osc);
    }

    private startLobbyAmbient(ctx: AudioContext) {
        const seq = [196, 247, 294, 247, 220, 262, 330, 262];
        let i = 0;
        const tick = () => {
            if (this.currentAmbient !== "lobby") return;
            this.playTone(ctx, seq[i % seq.length], 0.35, 0.045, "sine");
            i++;
        };
        tick();
        this.ambientTimers.push(setInterval(tick, 520));
    }

    private startSpaceAmbient(ctx: AudioContext) {
        const bass = ctx.createOscillator();
        const bassGain = ctx.createGain();
        bass.type = "sawtooth";
        bass.frequency.value = 55;
        bassGain.gain.value = 0.018;
        bass.connect(bassGain);
        bassGain.connect(this.musicGain!);
        bass.start();
        this.ambientNodes.push(bass);

        const seq = [392, 330, 294, 262, 294, 330];
        let i = 0;
        const tick = () => {
            if (this.currentAmbient !== "space") return;
            this.playTone(ctx, seq[i % seq.length], 0.22, 0.035, "square");
            i++;
        };
        tick();
        this.ambientTimers.push(setInterval(tick, 680));
    }

    private startBattleAmbient(ctx: AudioContext) {
        const seq = [110, 110, 130, 110, 98, 110];
        let i = 0;
        const tick = () => {
            if (this.currentAmbient !== "battle") return;
            this.playTone(ctx, seq[i % seq.length], 0.28, 0.04, "triangle");
            i++;
        };
        tick();
        this.ambientTimers.push(setInterval(tick, 440));
    }

    private startVoidAmbient(ctx: AudioContext) {
        const drone = ctx.createOscillator();
        const droneGain = ctx.createGain();
        drone.type = "sine";
        drone.frequency.value = 73;
        droneGain.gain.value = 0.025;
        drone.connect(droneGain);
        droneGain.connect(this.musicGain!);
        drone.start();
        this.ambientNodes.push(drone);

        let i = 0;
        const tick = () => {
            if (this.currentAmbient !== "void") return;
            this.playTone(ctx, 130 + (i % 4) * 20, 0.18, 0.028, "sine");
            i++;
        };
        this.ambientTimers.push(setInterval(tick, 900));
    }

    private startCasinoAmbient(ctx: AudioContext) {
        const bass = ctx.createOscillator();
        const bassGain = ctx.createGain();
        bass.type = "sine";
        bass.frequency.value = 98;
        bassGain.gain.value = 0.022;
        bass.connect(bassGain);
        bassGain.connect(this.musicGain!);
        bass.start();
        this.ambientNodes.push(bass);

        const seq = [262, 330, 392, 330, 294, 262];
        let i = 0;
        const tick = () => {
            if (this.currentAmbient !== "casino") return;
            this.playTone(ctx, seq[i % seq.length], 0.42, 0.032, "triangle");
            i++;
        };
        tick();
        this.ambientTimers.push(setInterval(tick, 780));
    }

    private startPacmanAmbient(ctx: AudioContext) {
        const bass = ctx.createOscillator();
        const bassGain = ctx.createGain();
        bass.type = "square";
        bass.frequency.value = 110;
        bassGain.gain.value = 0.012;
        bass.connect(bassGain);
        bassGain.connect(this.musicGain!);
        bass.start();
        this.ambientNodes.push(bass);

        const melody = [494, 587, 659, 587, 523, 494, 440, 494];
        let i = 0;
        const tick = () => {
            if (this.currentAmbient !== "pacman") return;
            this.playTone(ctx, melody[i % melody.length], 0.16, 0.038, "square");
            i++;
        };
        tick();
        this.ambientTimers.push(setInterval(tick, 240));
    }

    private startNeonAmbient(ctx: AudioContext) {
        const drone = ctx.createOscillator();
        const droneGain = ctx.createGain();
        drone.type = "sawtooth";
        drone.frequency.value = 55;
        droneGain.gain.value = 0.014;
        drone.connect(droneGain);
        droneGain.connect(this.musicGain!);
        drone.start();
        this.ambientNodes.push(drone);

        const seq = [220, 277, 330, 277];
        let i = 0;
        const tick = () => {
            if (this.currentAmbient !== "neon") return;
            this.playTone(ctx, seq[i % seq.length], 0.24, 0.034, "sine");
            i++;
        };
        tick();
        this.ambientTimers.push(setInterval(tick, 560));
    }
}

export const arcadeAudio = new ArcadeAudioManager();

export function drainSoundEvents(state: { soundEvents?: string[] }): string[] {
    if (!state.soundEvents?.length) return [];
    const events = state.soundEvents.slice();
    state.soundEvents = [];
    return events;
}

export function processSoundEvents(events: string[]) {
    for (const event of events) {
        if (event === "pew:1" || event === "pew:player") arcadeAudio.playPew("player");
        else if (event === "pew:2" || event === "pew:enemy") arcadeAudio.playPew("enemy");
        else if (event === "explode" || event === "hit") arcadeAudio.playHit();
        else if (event === "explosion") arcadeAudio.playExplosion();
        else if (event === "bounce" || event === "slide") arcadeAudio.playBounce();
        else if (event === "coin:insert") arcadeAudio.playCoinInsert();
        else if (event === "spring") arcadeAudio.playPowerUp();
        else if (event === "powerup" || event === "merge" || event === "win") arcadeAudio.playPowerUp();
        else if (event === "waka") arcadeAudio.playWaka();
        else if (event === "pac:power") arcadeAudio.playPacPower();
        else if (event === "pac:death") arcadeAudio.playPacDeath();
        else if (event === "pac:ghost") arcadeAudio.playPacGhost();
        else if (event === "pac:level") arcadeAudio.playPacLevelClear();
        else if (event === "tron:crash") arcadeAudio.playTronCrash();
        else if (event === "tron:point") arcadeAudio.playTronPoint();
        else if (event === "tron:turn") arcadeAudio.playTronTurn();
        else if (event === "chip:place") arcadeAudio.playChipPlace();
        else if (event === "chip:remove") arcadeAudio.playChipRemove();
        else if (event === "card:deal") arcadeAudio.playCardDeal();
        else if (event === "card:flip") arcadeAudio.playCardFlip();
        else if (event === "casino:win") arcadeAudio.playCasinoWin();
        else if (event === "casino:lose") arcadeAudio.playCasinoLose();
        else if (event === "casino:push") arcadeAudio.playCasinoPush();
    }
}
