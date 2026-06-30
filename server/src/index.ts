/**
 * PixelForge — Game Server
 *
 * Authoritative WebSocket server that manages:
 * - Player connections, positions, and colors
 * - Block state (placement / removal)
 * - Broadcasting state changes to all clients
 * - Initial terrain generation
 */
import { WebSocketServer, WebSocket } from 'ws';
import { randomUUID } from 'crypto';

// ═══════════════════════════════════════════
// Protocol Types
// ═══════════════════════════════════════════

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

// Client → Server
type ClientMessage =
  | { type: 'player_move'; position: Vec3; rotation: { x: number; y: number } }
  | { type: 'place_block'; position: Vec3; color: string }
  | { type: 'remove_block'; position: Vec3 };

// Server → Client
type ServerMessage =
  | { type: 'welcome'; id: string; color: string; players: PlayerState[]; blocks: BlockState[] }
  | { type: 'player_joined'; player: PlayerState }
  | { type: 'player_left'; id: string }
  | { type: 'player_moved'; id: string; position: Vec3; rotation: { x: number; y: number } }
  | { type: 'block_placed'; position: Vec3; color: string }
  | { type: 'block_removed'; position: Vec3 };

interface PlayerState {
  id: string;
  position: Vec3;
  rotation: { x: number; y: number };
  color: string;
}

interface BlockState {
  x: number;
  y: number;
  z: number;
  color: string;
}

// ═══════════════════════════════════════════
// Server State
// ═══════════════════════════════════════════

const PORT = parseInt(process.env.PORT || '3001', 10);

const players = new Map<string, { ws: WebSocket; state: PlayerState }>();
const blocks = new Map<string, BlockState>();

// Player colors (assigned round-robin)
const PLAYER_COLORS = [
  '#e74c3c', '#3498db', '#2ecc71', '#f39c12',
  '#9b59b6', '#1abc9c', '#e67e22', '#00bcd4',
  '#ff6b6b', '#48dbfb', '#feca57', '#ff9ff3',
];
let colorIndex = 0;

// ═══════════════════════════════════════════
// Terrain Generation
// ═══════════════════════════════════════════

function generateTerrain(): void {
  // ── Ground platform (checkerboard pattern) ──
  for (let x = -10; x <= 10; x++) {
    for (let z = -10; z <= 10; z++) {
      const isLight = (Math.abs(x) + Math.abs(z)) % 2 === 0;
      const color = isLight ? '#4CAF50' : '#388E3C';
      blocks.set(`${x},0,${z}`, { x, y: 0, z, color });
    }
  }

  // ── Staircase ──
  for (let i = 0; i < 5; i++) {
    const sx = 6 + i;
    blocks.set(`${sx},${i + 1},0`, { x: sx, y: i + 1, z: 0, color: '#9E9E9E' });
    blocks.set(`${sx},${i + 1},1`, { x: sx, y: i + 1, z: 1, color: '#9E9E9E' });
  }

  // ── Small tower ──
  for (let y = 1; y <= 5; y++) {
    blocks.set(`-7,${y},-7`, { x: -7, y, z: -7, color: '#795548' });
    blocks.set(`-6,${y},-7`, { x: -6, y, z: -7, color: '#795548' });
    blocks.set(`-7,${y},-6`, { x: -7, y, z: -6, color: '#795548' });
    blocks.set(`-6,${y},-6`, { x: -6, y, z: -6, color: '#795548' });
  }
  // Tower cap
  for (let x = -8; x <= -5; x++) {
    for (let z = -8; z <= -5; z++) {
      blocks.set(`${x},6,${z}`, { x, y: 6, z, color: '#FFD600' });
    }
  }

  // ── Decorative wall ──
  for (let x = -4; x <= 4; x++) {
    for (let y = 1; y <= 3; y++) {
      blocks.set(`${x},${y},-8`, { x, y, z: -8, color: '#E53935' });
    }
  }

  // ── Arch ──
  blocks.set(`3,1,5`, { x: 3, y: 1, z: 5, color: '#AB47BC' });
  blocks.set(`3,2,5`, { x: 3, y: 2, z: 5, color: '#AB47BC' });
  blocks.set(`3,3,5`, { x: 3, y: 3, z: 5, color: '#AB47BC' });
  blocks.set(`4,3,5`, { x: 4, y: 3, z: 5, color: '#AB47BC' });
  blocks.set(`5,3,5`, { x: 5, y: 3, z: 5, color: '#AB47BC' });
  blocks.set(`5,2,5`, { x: 5, y: 2, z: 5, color: '#AB47BC' });
  blocks.set(`5,1,5`, { x: 5, y: 1, z: 5, color: '#AB47BC' });

  console.log(`[Terrain] Generated ${blocks.size} blocks`);
}

generateTerrain();

// ═══════════════════════════════════════════
// WebSocket Server
// ═══════════════════════════════════════════

const wss = new WebSocketServer({ port: PORT });

wss.on('connection', (ws: WebSocket) => {
  const playerId = randomUUID().slice(0, 8);
  const color = PLAYER_COLORS[colorIndex % PLAYER_COLORS.length];
  colorIndex++;

  const playerState: PlayerState = {
    id: playerId,
    position: { x: 0, y: 3, z: 8 },
    rotation: { x: 0, y: 0 },
    color,
  };

  players.set(playerId, { ws, state: playerState });

  // Send welcome with full world state
  send(ws, {
    type: 'welcome',
    id: playerId,
    color,
    players: Array.from(players.values())
      .filter((p) => p.state.id !== playerId)
      .map((p) => p.state),
    blocks: Array.from(blocks.values()),
  });

  // Notify others
  broadcast({ type: 'player_joined', player: playerState }, playerId);

  console.log(`⚡ Player ${playerId} joined (${color}) — ${players.size} online`);

  // ── Message handling ──
  ws.on('message', (data: Buffer) => {
    try {
      const msg: ClientMessage = JSON.parse(data.toString());
      handleMessage(playerId, msg);
    } catch (e) {
      // Ignore malformed messages
    }
  });

  // ── Disconnect ──
  ws.on('close', () => {
    players.delete(playerId);
    broadcast({ type: 'player_left', id: playerId });
    console.log(`💨 Player ${playerId} left — ${players.size} online`);
  });

  ws.on('error', () => {
    players.delete(playerId);
  });
});

// ═══════════════════════════════════════════
// Message Handlers
// ═══════════════════════════════════════════

function handleMessage(playerId: string, msg: ClientMessage): void {
  const player = players.get(playerId);
  if (!player) return;

  switch (msg.type) {
    case 'player_move': {
      // Basic server-side validation
      const pos = msg.position;
      if (!isFinite(pos.x) || !isFinite(pos.y) || !isFinite(pos.z)) return;
      if (Math.abs(pos.x) > 500 || pos.y < -10 || pos.y > 200 || Math.abs(pos.z) > 500) return;

      player.state.position = pos;
      player.state.rotation = msg.rotation;
      broadcast(
        { type: 'player_moved', id: playerId, position: pos, rotation: msg.rotation },
        playerId
      );
      break;
    }

    case 'place_block': {
      const { position, color } = msg;
      // Validate block position
      if (!Number.isInteger(position.x) || !Number.isInteger(position.y) || !Number.isInteger(position.z)) return;
      if (position.y < 0 || position.y > 100) return;
      if (Math.abs(position.x) > 200 || Math.abs(position.z) > 200) return;

      const key = `${position.x},${position.y},${position.z}`;
      if (blocks.has(key)) return; // Don't overwrite

      // Limit total blocks (prevent abuse)
      if (blocks.size > 50000) return;

      blocks.set(key, { x: position.x, y: position.y, z: position.z, color });
      broadcast({ type: 'block_placed', position, color });
      break;
    }

    case 'remove_block': {
      const { position } = msg;
      if (!Number.isInteger(position.x) || !Number.isInteger(position.y) || !Number.isInteger(position.z)) return;

      const key = `${position.x},${position.y},${position.z}`;
      if (!blocks.has(key)) return;

      blocks.delete(key);
      broadcast({ type: 'block_removed', position });
      break;
    }
  }
}

// ═══════════════════════════════════════════
// Utilities
// ═══════════════════════════════════════════

function send(ws: WebSocket, msg: ServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function broadcast(msg: ServerMessage, excludeId?: string): void {
  for (const [id, player] of players) {
    if (id !== excludeId) {
      send(player.ws, msg);
    }
  }
}

// ═══════════════════════════════════════════
// Startup Banner
// ═══════════════════════════════════════════

console.log(`
╔══════════════════════════════════════════╗
║   ⚒️  PixelForge Game Server             ║
║                                          ║
║   WebSocket:  ws://localhost:${PORT}        ║
║   Status:     ✅ Running                  ║
║   Blocks:     ${String(blocks.size).padEnd(6)} loaded             ║
╚══════════════════════════════════════════╝
`);
