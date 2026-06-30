/**
 * Game — Main Orchestrator
 *
 * Wires together Renderer, Player, BlockWorld, Network, and Input.
 * Runs the game loop with fixed-timestep physics and variable-rate rendering.
 * Manages remote players and HUD updates.
 */
import * as THREE from 'three';
import { Renderer } from './Renderer';
import { Player } from './Player';
import { BlockWorld, BLOCK_COLORS, type BlockColor } from './BlockWorld';
import { Network, type Vec3, type PlayerData } from './Network';
import { Input } from './Input';

// ── Remote Player Visual ──
class RemotePlayer {
  group: THREE.Group;
  targetPosition = new THREE.Vector3(0, 3, 0);
  targetRotationY = 0;

  constructor(color: string, scene: THREE.Scene) {
    this.group = new THREE.Group();

    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.6 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.8 });

    // Body
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.8, 0.3), mat);
    body.position.y = 1.1;
    body.castShadow = true;
    this.group.add(body);

    // Head
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), mat);
    head.position.y = 1.72;
    head.castShadow = true;
    this.group.add(head);

    // Legs
    const legGeo = new THREE.BoxGeometry(0.22, 0.6, 0.25);
    const leftLeg = new THREE.Mesh(legGeo, darkMat);
    leftLeg.position.set(-0.14, 0.3, 0);
    leftLeg.castShadow = true;
    this.group.add(leftLeg);

    const rightLeg = new THREE.Mesh(legGeo, darkMat);
    rightLeg.position.set(0.14, 0.3, 0);
    rightLeg.castShadow = true;
    this.group.add(rightLeg);

    // Arms
    const armGeo = new THREE.BoxGeometry(0.18, 0.6, 0.22);
    const leftArm = new THREE.Mesh(armGeo, mat);
    leftArm.position.set(-0.38, 1.1, 0);
    leftArm.castShadow = true;
    this.group.add(leftArm);

    const rightArm = new THREE.Mesh(armGeo, mat);
    rightArm.position.set(0.38, 1.1, 0);
    rightArm.castShadow = true;
    this.group.add(rightArm);

    // Eyes
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const eyeGeo = new THREE.BoxGeometry(0.08, 0.08, 0.04);

    const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
    leftEye.position.set(-0.09, 1.76, 0.22);
    this.group.add(leftEye);

    const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
    rightEye.position.set(0.09, 1.76, 0.22);
    this.group.add(rightEye);

    // Pupils
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x111111 });
    const pupilGeo = new THREE.BoxGeometry(0.04, 0.04, 0.02);

    const leftPupil = new THREE.Mesh(pupilGeo, pupilMat);
    leftPupil.position.set(-0.09, 1.76, 0.24);
    this.group.add(leftPupil);

    const rightPupil = new THREE.Mesh(pupilGeo, pupilMat);
    rightPupil.position.set(0.09, 1.76, 0.24);
    this.group.add(rightPupil);

    // Nametag placeholder (floating above head)
    // Could add a sprite text here later

    scene.add(this.group);
  }

  setTarget(pos: Vec3, rotY: number): void {
    this.targetPosition.set(pos.x, pos.y, pos.z);
    this.targetRotationY = rotY;
  }

  update(dt: number): void {
    // Smooth interpolation toward target
    const lerpFactor = Math.min(1, dt * 12);
    this.group.position.lerp(this.targetPosition, lerpFactor);

    // Smooth rotation
    const currentY = this.group.rotation.y;
    let diff = this.targetRotationY - currentY;
    // Wrap around for shortest path
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.group.rotation.y += diff * lerpFactor;
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.group);
    this.group.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        if (child.material instanceof THREE.Material) {
          child.material.dispose();
        }
      }
    });
  }
}

// ══════════════════════════════════════════════
// Game
// ══════════════════════════════════════════════

export class Game {
  renderer!: Renderer;
  player!: Player;
  blockWorld!: BlockWorld;
  network!: Network;
  input!: Input;

  selectedColorIndex = 0;

  private remotePlayers = new Map<string, RemotePlayer>();
  private clock = new THREE.Clock();
  private accumulator = 0;
  private networkTimer = 0;

  private readonly PHYSICS_DT = 1 / 60;
  private readonly NETWORK_RATE = 1 / 20; // 20 Hz send rate

  async init(container: HTMLElement): Promise<void> {
    this.input = new Input();
    this.renderer = new Renderer(container);
    this.blockWorld = new BlockWorld(this.renderer.scene);
    this.player = new Player(this.renderer.camera, this.blockWorld, this.input);
    this.network = new Network();

    this.setupNetworkHandlers();
    this.network.connect(`ws://${window.location.hostname || 'localhost'}:3001`);

    // Start game loop
    this.clock.start();
    this.loop();
  }

  getBlockColors(): BlockColor[] {
    return BLOCK_COLORS;
  }

  getSelectedColor(): string {
    return BLOCK_COLORS[this.selectedColorIndex]?.hex ?? '#4CAF50';
  }

  // ── Network Handlers ──

  private setupNetworkHandlers(): void {
    this.network.onWelcome = (data) => {
      console.log(`[Game] Welcome! You are ${data.id} (${data.color})`);

      // Load initial blocks
      for (const block of data.blocks) {
        this.blockWorld.addBlock(block.x, block.y, block.z, block.color);
      }

      // Add existing players
      for (const p of data.players) {
        this.addRemotePlayer(p);
      }

      this.updatePlayerCount();
    };

    this.network.onPlayerJoined = (player) => {
      console.log(`[Game] Player joined: ${player.id}`);
      this.addRemotePlayer(player);
      this.updatePlayerCount();
    };

    this.network.onPlayerLeft = (id) => {
      console.log(`[Game] Player left: ${id}`);
      this.removeRemotePlayer(id);
      this.updatePlayerCount();
    };

    this.network.onPlayerMoved = (id, pos, rot) => {
      const rp = this.remotePlayers.get(id);
      if (rp) {
        rp.setTarget(pos, rot.y);
      }
    };

    this.network.onBlockPlaced = (pos, color) => {
      this.blockWorld.addBlock(pos.x, pos.y, pos.z, color);
    };

    this.network.onBlockRemoved = (pos) => {
      this.blockWorld.removeBlock(pos.x, pos.y, pos.z);
    };

    this.network.onConnectionChange = (status) => {
      const dot = document.querySelector('.status-dot');
      const text = document.querySelector('.status-text');
      if (!dot || !text) return;

      dot.className = 'status-dot';
      switch (status) {
        case 'connecting':
          text.textContent = 'Connecting...';
          break;
        case 'connected':
          dot.classList.add('connected');
          text.textContent = 'Connected';
          break;
        case 'disconnected':
          dot.classList.add('disconnected');
          text.textContent = 'Reconnecting...';
          break;
      }
    };
  }

  private addRemotePlayer(data: PlayerData): void {
    if (this.remotePlayers.has(data.id)) return;
    const rp = new RemotePlayer(data.color, this.renderer.scene);
    rp.setTarget(data.position, data.rotation.y);
    this.remotePlayers.set(data.id, rp);
  }

  private removeRemotePlayer(id: string): void {
    const rp = this.remotePlayers.get(id);
    if (rp) {
      rp.dispose(this.renderer.scene);
      this.remotePlayers.delete(id);
    }
  }

  private updatePlayerCount(): void {
    const el = document.getElementById('player-count');
    if (el) {
      el.textContent = `👥 ${this.remotePlayers.size + 1}`;
    }
  }

  // ── Game Loop ──

  private loop = (): void => {
    requestAnimationFrame(this.loop);

    const dt = Math.min(this.clock.getDelta(), 0.25); // Cap to prevent spiral of death
    this.accumulator += dt;

    // ── Fixed timestep physics ──
    while (this.accumulator >= this.PHYSICS_DT) {
      this.player.update(this.PHYSICS_DT);
      this.accumulator -= this.PHYSICS_DT;
    }

    // ── Block interactions (frame-rate independent, one-shot) ──
    if (document.pointerLockElement) {
      this.handleBlockInteraction();
    }

    // ── Update remote players (smooth interpolation) ──
    for (const rp of this.remotePlayers.values()) {
      rp.update(dt);
    }

    // ── Preview block ──
    if (document.pointerLockElement) {
      this.blockWorld.updatePreview(this.renderer.camera, this.getSelectedColor());
    } else {
      this.blockWorld.hidePreview();
    }

    // ── Network send (rate-limited) ──
    this.networkTimer += dt;
    if (this.networkTimer >= this.NETWORK_RATE && this.network.isConnected()) {
      this.network.sendPosition(
        this.player.getPosition(),
        this.player.getRotation()
      );
      this.networkTimer = 0;
    }

    // ── HUD ──
    this.updateHUD();

    // ── Reset per-frame input ──
    this.input.resetFrame();

    // ── Render ──
    this.renderer.render();
  };

  private handleBlockInteraction(): void {
    // Left click → Place block
    if (this.input.isMouseClicked(0)) {
      const pos = this.blockWorld.raycastForPlacement(this.renderer.camera);
      if (pos && pos.y >= 0 && !this.player.wouldOverlap(pos.x, pos.y, pos.z)) {
        const color = this.getSelectedColor();
        this.blockWorld.addBlock(pos.x, pos.y, pos.z, color);
        this.network.sendPlaceBlock(pos, color);
      }
    }

    // Right click → Remove block
    if (this.input.isMouseClicked(2)) {
      const pos = this.blockWorld.raycastForRemoval(this.renderer.camera);
      if (pos) {
        this.blockWorld.removeBlock(pos.x, pos.y, pos.z);
        this.network.sendRemoveBlock(pos);
      }
    }
  }

  private updateHUD(): void {
    const pos = this.player.getPosition();
    const el = document.getElementById('position-display');
    if (el) {
      el.textContent = `X: ${pos.x.toFixed(1)}  Y: ${pos.y.toFixed(1)}  Z: ${pos.z.toFixed(1)}`;
    }
  }
}
