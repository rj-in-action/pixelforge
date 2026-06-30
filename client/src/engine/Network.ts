/**
 * WebSocket Network Client
 * Handles connection to the PixelForge game server, sending player state,
 * and dispatching received events via callbacks.
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface PlayerData {
  id: string;
  position: Vec3;
  rotation: { x: number; y: number };
  color: string;
}

export interface BlockData {
  x: number;
  y: number;
  z: number;
  color: string;
}

export interface WelcomeData {
  id: string;
  color: string;
  players: PlayerData[];
  blocks: BlockData[];
}

export class Network {
  private ws: WebSocket | null = null;
  playerId = '';
  playerColor = '';

  // ── Event callbacks ──
  onWelcome: ((data: WelcomeData) => void) | null = null;
  onPlayerJoined: ((player: PlayerData) => void) | null = null;
  onPlayerLeft: ((id: string) => void) | null = null;
  onPlayerMoved: ((id: string, pos: Vec3, rot: { x: number; y: number }) => void) | null = null;
  onBlockPlaced: ((pos: Vec3, color: string) => void) | null = null;
  onBlockRemoved: ((pos: Vec3) => void) | null = null;
  onConnectionChange: ((status: 'connecting' | 'connected' | 'disconnected') => void) | null = null;

  connect(url: string): void {
    this.onConnectionChange?.('connecting');

    this.ws = new WebSocket(url);

    this.ws.onopen = () => {
      console.log('[Network] Connected to server');
      this.onConnectionChange?.('connected');
    };

    this.ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data as string);
        this.handleMessage(msg);
      } catch (e) {
        console.error('[Network] Invalid message:', e);
      }
    };

    this.ws.onclose = () => {
      console.log('[Network] Disconnected');
      this.onConnectionChange?.('disconnected');

      // Auto-reconnect after 3 seconds
      setTimeout(() => {
        console.log('[Network] Attempting reconnect...');
        this.connect(url);
      }, 3000);
    };

    this.ws.onerror = (err) => {
      console.error('[Network] Error:', err);
    };
  }

  private handleMessage(msg: any): void {
    switch (msg.type) {
      case 'welcome':
        this.playerId = msg.id;
        this.playerColor = msg.color;
        this.onWelcome?.(msg as WelcomeData);
        break;
      case 'player_joined':
        this.onPlayerJoined?.(msg.player as PlayerData);
        break;
      case 'player_left':
        this.onPlayerLeft?.(msg.id);
        break;
      case 'player_moved':
        this.onPlayerMoved?.(msg.id, msg.position, msg.rotation);
        break;
      case 'block_placed':
        this.onBlockPlaced?.(msg.position, msg.color);
        break;
      case 'block_removed':
        this.onBlockRemoved?.(msg.position);
        break;
    }
  }

  isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  sendPosition(position: Vec3, rotation: { x: number; y: number }): void {
    this.send({ type: 'player_move', position, rotation });
  }

  sendPlaceBlock(position: Vec3, color: string): void {
    this.send({ type: 'place_block', position, color });
  }

  sendRemoveBlock(position: Vec3): void {
    this.send({ type: 'remove_block', position });
  }

  private send(msg: object): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }
}
