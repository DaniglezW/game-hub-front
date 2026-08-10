import type { Metadata } from "next";
import { Geist, Geist_Mono, Orbitron, Press_Start_2P } from "next/font/google";
import { ArcadeAudioGlobal } from "@/components/ArcadeAudioGlobal";
import { BackendWakeLoader } from "@/components/BackendWakeLoader";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const pressStart = Press_Start_2P({
  weight: "400",
  variable: "--font-press-start",
  subsets: ["latin"],
});

const orbitron = Orbitron({
  variable: "--font-orbitron",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Game Hub · Arcade",
  description: "Salón arcade con Blackjack, Pac-Man, clásicos retro y más juegos",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es">
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${pressStart.variable} ${orbitron.variable} antialiased`}
      >
        {children}
        <BackendWakeLoader />
        <ArcadeAudioGlobal />
      </body>
    </html>
  );
}
