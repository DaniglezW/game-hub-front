# Game Hub — Frontend

Cliente web del salón arcade. Next.js 16 + React 19 + TypeScript + Tailwind CSS.

Documentación completa del proyecto (juegos, API, despliegue): **[../README.md](../README.md)**

## Inicio rápido

```bash
npm install
npm run dev
```

Abrir [http://localhost:3000](http://localhost:3000).

El backend debe estar en **http://localhost:8082** para guardar sesiones y puntuaciones (si no, los juegos funcionan en modo local).

## Estructura

| Ruta | Juego |
|------|-------|
| `/` | Menú arcade |
| `/blackjack` | Blackjack |
| `/pacman` | Pac-Man |
| `/asteroids` | Asteroids |
| `/pong` | Pong |
| `/tron` | Tron Light Cycles |
| `/tanks` | Tank Battle |
| `/invaders` | Space Invaders |
| `/2048` | 2048 |
| `/snake` | Snake |
| `/skyjump` | Sky Jump |

Cada juego: `app/<nombre>/page.tsx`, `engine.ts`, `types.ts`.

**Sky Jump** (`/skyjump`): salto vertical en plataformas; puntuación por altura. High score en `localStorage` (`skyjumpHighScore`).

**2048** (`/2048`): puzzle en cuadrícula 4×4; objetivo fusionar casillas hasta 2048. High score en `localStorage` (`game2048HighScore`).

**Snake** (`/snake`): serpiente en cuadrícula 24×18; come comida, crece y acelera. High score en `localStorage` (`snakeHighScore`).

## Audio

- `lib/arcade-audio.ts` — efectos y música procedural
- `components/ArcadeAudioPanel.tsx` — controles de volumen
- Botón 🔊 fijo abajo a la derecha en **todas** las pantallas (menú y juegos)

## Scripts

```bash
npm run dev      # Desarrollo
npm run build    # Build producción
npm run start    # Servir build
npm run lint     # ESLint
```
