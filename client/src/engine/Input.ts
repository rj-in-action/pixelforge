/**
 * Input Manager
 * Tracks keyboard state, mouse movement (pointer-lock), and mouse click events.
 * Provides per-frame delta tracking with explicit resetFrame() for one-shot events.
 */
export class Input {
  private keys = new Set<string>();
  private mouseDX = 0;
  private mouseDY = 0;
  private clickedButtons = new Set<number>();

  constructor() {
    document.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
    });

    document.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    document.addEventListener('mousemove', (e) => {
      // movementX/Y only meaningful under pointer lock
      if (document.pointerLockElement) {
        this.mouseDX += e.movementX;
        this.mouseDY += e.movementY;
      }
    });

    document.addEventListener('mousedown', (e) => {
      if (document.pointerLockElement) {
        this.clickedButtons.add(e.button);
      }
    });
  }

  /** Returns true while the key is held down */
  isKeyDown(code: string): boolean {
    return this.keys.has(code);
  }

  /** Returns accumulated mouse movement since last resetFrame() */
  getMouseDelta(): { x: number; y: number } {
    return { x: this.mouseDX, y: this.mouseDY };
  }

  /** Returns true only on the frame the button was pressed (one-shot) */
  isMouseClicked(button: number): boolean {
    return this.clickedButtons.has(button);
  }

  /** Call once per frame after all input has been consumed */
  resetFrame(): void {
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.clickedButtons.clear();
  }
}
