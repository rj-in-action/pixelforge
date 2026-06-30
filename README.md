# ⚒️ PixelForge

A multiplayer 3D block-building game platform — inspired by Roblox, built from scratch.

![Status](https://img.shields.io/badge/status-prototype-blue)
![License](https://img.shields.io/badge/license-MIT-green)

## 🎮 Features

- **First-Person 3D** — Explore and build in a Three.js-powered 3D world
- **Block Building** — Place and remove colored blocks on a grid
- **Multiplayer** — See other players in real-time via WebSocket
- **Physics** — Gravity, jumping, and AABB collision against blocks
- **No Glitches** — Fixed-timestep physics loop, server-authoritative networking

## 🚀 Quick Start

### Prerequisites
- [Node.js](https://nodejs.org/) v18+
- npm v9+

### Install & Run

```bash
# Install all dependencies
npm run install:all

# Start both server and client
npm run dev
```

This starts:
- **Game Server** on `ws://localhost:3001`
- **Game Client** on `http://localhost:5173` (opens automatically)

### Controls

| Key | Action |
|---|---|
| `W` `A` `S` `D` | Move |
| `Space` | Jump |
| `Shift` | Sprint |
| `Mouse` | Look around |
| `Left Click` | Place block |
| `Right Click` | Remove block |
| `1` – `0` | Select block color |
| `Esc` | Release mouse |

## 🏗️ Project Structure

```
pixelforge/
├── client/                # Vite + Three.js game client
│   └── src/
│       ├── engine/
│       │   ├── Game.ts         # Main game loop orchestrator
│       │   ├── Renderer.ts     # Three.js scene, camera, lights
│       │   ├── Player.ts       # First-person controller + physics
│       │   ├── BlockWorld.ts   # Block management + raycasting
│       │   ├── Network.ts      # WebSocket client
│       │   └── Input.ts        # Keyboard + mouse tracking
│       ├── main.ts             # Entry point
│       └── style.css           # HUD + overlay styles
├── server/                # Node.js WebSocket game server
│   └── src/
│       └── index.ts            # Server + terrain generation
└── package.json           # Root scripts
```

## 🛠️ Tech Stack

| Component | Technology |
|---|---|
| 3D Rendering | Three.js |
| Dev Server | Vite |
| Game Server | Node.js + ws |
| Language | TypeScript |
| Physics | Custom AABB (fixed timestep) |
| Networking | WebSocket (20Hz tick rate) |

## 📋 Roadmap

- [x] Core 3D engine
- [x] First-person controller
- [x] Block placement + removal
- [x] Multiplayer sync
- [ ] Avatar customization
- [ ] Visual scripting (ForgeBuilder)
- [ ] Chat system
- [ ] World saving/loading
- [ ] Asset marketplace

## 📄 License

MIT — Built from scratch, no third-party game engine dependencies.
