"use client";

import { useEffect, useState } from "react";
import { arcadeAudio, type AudioSettings } from "@/lib/arcade-audio";

type Props = {
    compact?: boolean;
    className?: string;
};

export function ArcadeAudioPanel({ compact = false, className = "" }: Props) {
    const [settings, setSettings] = useState<AudioSettings>(() => arcadeAudio.getSettings());

    useEffect(() => arcadeAudio.subscribe(setSettings), []);

    return (
        <div
            className={`rounded-xl border border-white/15 bg-black/50 backdrop-blur-sm ${
                compact ? "p-3 space-y-2" : "p-4 space-y-3"
            } ${className}`}
        >
            <div className="flex items-center justify-between gap-2">
                <p className={`font-bold uppercase tracking-widest text-white/70 ${compact ? "text-[9px]" : "text-[10px]"}`}>
                    Audio
                </p>
                <button
                    type="button"
                    onClick={() => arcadeAudio.setMusicMuted(!settings.musicMuted)}
                    className={`px-2 py-1 rounded-lg border text-[10px] font-bold transition ${
                        settings.musicMuted
                            ? "border-amber-400/50 text-amber-300 bg-amber-400/10"
                            : "border-white/20 text-white/60 hover:bg-white/5"
                    }`}
                >
                    {settings.musicMuted ? "Musica off" : "Musica on"}
                </button>
            </div>

            <label className="block space-y-1">
                <div className="flex justify-between text-[10px] text-white/50">
                    <span>Musica</span>
                    <span>{Math.round(settings.musicVolume * 100)}%</span>
                </div>
                <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(settings.musicVolume * 100)}
                    onChange={(e) => arcadeAudio.setMusicVolume(Number(e.target.value) / 100)}
                    className="w-full accent-fuchsia-400"
                />
            </label>

            <label className="block space-y-1">
                <div className="flex justify-between text-[10px] text-white/50">
                    <span>Efectos</span>
                    <span>{Math.round(settings.sfxVolume * 100)}%</span>
                </div>
                <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(settings.sfxVolume * 100)}
                    onChange={(e) => arcadeAudio.setSfxVolume(Number(e.target.value) / 100)}
                    className="w-full accent-cyan-400"
                />
            </label>
        </div>
    );
}

export function ArcadeAudioCorner() {
    const [open, setOpen] = useState(false);

    return (
        <div className="fixed bottom-4 right-4 z-[9999] flex flex-col items-end gap-2">
            {open && <ArcadeAudioPanel compact className="w-56 shadow-lg" />}
            <button
                type="button"
                onClick={() => {
                    arcadeAudio.unlock();
                    setOpen((v) => !v);
                }}
                aria-label="Ajustes de audio"
                aria-expanded={open}
                className="w-11 h-11 rounded-full border border-white/25 bg-black/70 backdrop-blur-md text-lg hover:bg-black/90 hover:border-cyan-400/40 transition shadow-lg"
            >
                {open ? "✕" : "🔊"}
            </button>
        </div>
    );
}
