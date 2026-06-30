/**
 * First-Person Player Controller
 *
 * Handles: WASD movement, mouse look (pointer-lock), jumping, gravity,
 * and AABB collision against blocks + ground floor.
 *
 * Uses a fixed-timestep update for deterministic physics.
 */
import * as THREE from 'three';
import { Input } from './Input';
import { BlockWorld } from './BlockWorld';

export class Player {
  // ── Spatial state ──
  position = new THREE.Vector3(0, 3, 8); // Feet position
  velocity = new THREE.Vector3(0, 0, 0);
  yaw = 0;     // Horizontal rotation (radians)
  pitch = 0;   // Vertical look angle (radians)
  onGround = false;

  // ── Config ──
  private readonly SPEED = 6;
  private readonly JUMP_VELOCITY = 9;
  private readonly GRAVITY = 25;
  private readonly EYE_HEIGHT = 1.6;
  private readonly PLAYER_HEIGHT = 1.8;
  private readonly PLAYER_HALF_WIDTH = 0.28;
  private readonly MOUSE_SENSITIVITY = 0.002;

  private camera: THREE.PerspectiveCamera;
  private blockWorld: BlockWorld;
  private input: Input;

  constructor(camera: THREE.PerspectiveCamera, blockWorld: BlockWorld, input: Input) {
    this.camera = camera;
    this.blockWorld = blockWorld;
    this.input = input;
  }

  /** Called at fixed timestep (1/60s) */
  update(dt: number): void {
    this.handleMouseLook();
    this.handleMovement(dt);
    this.applyPhysics(dt);
    this.updateCamera();
  }

  private handleMouseLook(): void {
    if (!document.pointerLockElement) return;

    const delta = this.input.getMouseDelta();
    this.yaw -= delta.x * this.MOUSE_SENSITIVITY;
    this.pitch -= delta.y * this.MOUSE_SENSITIVITY;

    // Clamp pitch to prevent camera flip
    this.pitch = Math.max(-Math.PI * 0.49, Math.min(Math.PI * 0.49, this.pitch));
  }

  private handleMovement(dt: number): void {
    if (!document.pointerLockElement) {
      this.velocity.x = 0;
      this.velocity.z = 0;
      return;
    }

    // Movement directions based on yaw (horizontal only)
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    const moveDir = new THREE.Vector3(0, 0, 0);

    if (this.input.isKeyDown('KeyW')) moveDir.add(forward);
    if (this.input.isKeyDown('KeyS')) moveDir.sub(forward);
    if (this.input.isKeyDown('KeyD')) moveDir.add(right);
    if (this.input.isKeyDown('KeyA')) moveDir.sub(right);

    if (moveDir.lengthSq() > 0) {
      moveDir.normalize();
    }

    // Sprint
    const speed = this.input.isKeyDown('ShiftLeft') ? this.SPEED * 1.6 : this.SPEED;

    this.velocity.x = moveDir.x * speed;
    this.velocity.z = moveDir.z * speed;

    // Jump
    if (this.input.isKeyDown('Space') && this.onGround) {
      this.velocity.y = this.JUMP_VELOCITY;
      this.onGround = false;
    }
  }

  private applyPhysics(dt: number): void {
    // Gravity
    this.velocity.y -= this.GRAVITY * dt;

    // Clamp fall velocity
    if (this.velocity.y < -40) this.velocity.y = -40;

    // Move + collide per axis (separating axes prevents corner glitches)
    this.onGround = false;

    // X axis
    this.position.x += this.velocity.x * dt;
    this.collideAxis('x');

    // Y axis
    this.position.y += this.velocity.y * dt;
    this.collideAxis('y');

    // Z axis
    this.position.z += this.velocity.z * dt;
    this.collideAxis('z');

    // Safety floor — can't fall below y=0
    if (this.position.y < 0) {
      this.position.y = 0;
      this.velocity.y = 0;
      this.onGround = true;
    }
  }

  /**
   * AABB collision resolution against blocks for a single axis.
   * Checks all blocks that overlap with the player's bounding box
   * and resolves by pushing the player out of the first collision found.
   */
  private collideAxis(axis: 'x' | 'y' | 'z'): void {
    const hw = this.PLAYER_HALF_WIDTH;
    const h = this.PLAYER_HEIGHT;

    // Player AABB (from feet position)
    const pMinX = this.position.x - hw;
    const pMaxX = this.position.x + hw;
    const pMinY = this.position.y;
    const pMaxY = this.position.y + h;
    const pMinZ = this.position.z - hw;
    const pMaxZ = this.position.z + hw;

    // Block range to check
    const bx0 = Math.floor(pMinX);
    const bx1 = Math.floor(pMaxX);
    const by0 = Math.floor(pMinY);
    const by1 = Math.floor(pMaxY);
    const bz0 = Math.floor(pMinZ);
    const bz1 = Math.floor(pMaxZ);

    for (let bx = bx0; bx <= bx1; bx++) {
      for (let by = by0; by <= by1; by++) {
        for (let bz = bz0; bz <= bz1; bz++) {
          if (!this.blockWorld.hasBlock(bx, by, bz)) continue;

          // Block AABB: [bx, bx+1] × [by, by+1] × [bz, bz+1]
          // Check overlap
          if (
            pMaxX > bx && pMinX < bx + 1 &&
            pMaxY > by && pMinY < by + 1 &&
            pMaxZ > bz && pMinZ < bz + 1
          ) {
            // Resolve along the current axis
            if (axis === 'x') {
              if (this.velocity.x > 0) {
                this.position.x = bx - hw;
              } else {
                this.position.x = bx + 1 + hw;
              }
              this.velocity.x = 0;
              return;
            } else if (axis === 'y') {
              if (this.velocity.y < 0) {
                // Landing on top of block
                this.position.y = by + 1;
                this.velocity.y = 0;
                this.onGround = true;
              } else {
                // Hit ceiling
                this.position.y = by - h;
                this.velocity.y = 0;
              }
              return;
            } else {
              if (this.velocity.z > 0) {
                this.position.z = bz - hw;
              } else {
                this.position.z = bz + 1 + hw;
              }
              this.velocity.z = 0;
              return;
            }
          }
        }
      }
    }
  }

  private updateCamera(): void {
    this.camera.position.set(
      this.position.x,
      this.position.y + this.EYE_HEIGHT,
      this.position.z
    );
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  /** Check if a block at (bx, by, bz) would overlap the player's AABB */
  wouldOverlap(bx: number, by: number, bz: number): boolean {
    const hw = this.PLAYER_HALF_WIDTH;
    const h = this.PLAYER_HEIGHT;
    return (
      this.position.x + hw > bx && this.position.x - hw < bx + 1 &&
      this.position.y + h > by && this.position.y < by + 1 &&
      this.position.z + hw > bz && this.position.z - hw < bz + 1
    );
  }

  getPosition(): { x: number; y: number; z: number } {
    return { x: this.position.x, y: this.position.y, z: this.position.z };
  }

  getRotation(): { x: number; y: number } {
    return { x: this.pitch, y: this.yaw };
  }
}
