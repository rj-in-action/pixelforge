import { Game } from './engine/Game';
import './style.css';

const game = new Game();

const container = document.getElementById('game-container')!;
const startOverlay = document.getElementById('start-overlay')!;
const hud = document.getElementById('hud')!;
const playBtn = document.getElementById('play-btn')!;

// ── Prevent right-click context menu ──
document.addEventListener('contextmenu', (e) => e.preventDefault());

// ── Init ──
async function init() {
  await game.init(container);
  setupPointerLock();
  setupPalette();
  setupKeyboardShortcuts();
}

// ── Pointer Lock ──
function setupPointerLock() {
  playBtn.addEventListener('click', () => {
    container.requestPointerLock();
  });

  // Also allow clicking the canvas itself
  container.addEventListener('click', () => {
    if (!document.pointerLockElement) {
      container.requestPointerLock();
    }
  });

  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === container;
    startOverlay.style.display = locked ? 'none' : 'flex';
    hud.style.display = locked ? 'block' : 'none';
  });
}

// ── Block Palette ──
function setupPalette() {
  const palette = document.getElementById('block-palette')!;
  const colors = game.getBlockColors();

  colors.forEach((color, index) => {
    const btn = document.createElement('div');
    btn.className = `palette-block${index === 0 ? ' selected' : ''}`;
    btn.style.background = color.hex;
    btn.title = color.name;
    btn.dataset.index = String(index);
    btn.dataset.key = index === 9 ? '0' : String(index + 1);

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      selectColor(index);
    });

    palette.appendChild(btn);
  });
}

function setupKeyboardShortcuts() {
  document.addEventListener('keydown', (e) => {
    // Number keys 1-9 and 0 for block selection
    if (e.key >= '1' && e.key <= '9') {
      selectColor(parseInt(e.key) - 1);
    } else if (e.key === '0') {
      selectColor(9);
    }
  });
}

function selectColor(index: number) {
  const colors = game.getBlockColors();
  if (index < 0 || index >= colors.length) return;

  document.querySelectorAll('.palette-block').forEach((el, i) => {
    el.classList.toggle('selected', i === index);
  });
  game.selectedColorIndex = index;
}

// ── Start ──
init().catch(console.error);
