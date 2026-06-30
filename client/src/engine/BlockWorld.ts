/**
 * BlockWorld
 * Manages all blocks in the world: adding, removing, raycasting for placement/removal,
 * and rendering the ghost preview block.
 */
import * as THREE from 'three';

export interface BlockColor {
  name: string;
  hex: string;
}

interface BlockEntry {
  mesh: THREE.Mesh;
  edges: THREE.LineSegments;
  color: string;
}

export const BLOCK_COLORS: BlockColor[] = [
  { name: 'Grass', hex: '#4CAF50' },
  { name: 'Dirt', hex: '#795548' },
  { name: 'Stone', hex: '#9E9E9E' },
  { name: 'Wood', hex: '#8D6E63' },
  { name: 'Sand', hex: '#FFE082' },
  { name: 'Water', hex: '#42A5F5' },
  { name: 'Brick', hex: '#E53935' },
  { name: 'Gold', hex: '#FFD600' },
  { name: 'Purple', hex: '#AB47BC' },
  { name: 'Ice', hex: '#B3E5FC' },
];

export class BlockWorld {
  readonly COLORS = BLOCK_COLORS;

  private scene: THREE.Scene;
  private blocks = new Map<string, BlockEntry>();
  private blockGeometry: THREE.BoxGeometry;
  private edgeGeometry: THREE.EdgesGeometry;
  private materialCache = new Map<string, THREE.MeshStandardMaterial>();
  private edgeMaterial: THREE.LineBasicMaterial;

  // Preview ghost block
  private previewMesh: THREE.Mesh;
  private previewEdges: THREE.LineSegments;

  // Invisible ground plane for raycast (allows placing on flat ground)
  private groundRaycastPlane: THREE.Mesh;

  // Raycaster (reused each frame)
  private raycaster = new THREE.Raycaster();
  private screenCenter = new THREE.Vector2(0, 0);

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    // Shared geometries
    this.blockGeometry = new THREE.BoxGeometry(1, 1, 1);
    this.edgeGeometry = new THREE.EdgesGeometry(this.blockGeometry);
    this.edgeMaterial = new THREE.LineBasicMaterial({
      color: 0x000000,
      opacity: 0.12,
      transparent: true,
    });

    // Preview block (translucent)
    const previewMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    });
    this.previewMesh = new THREE.Mesh(this.blockGeometry, previewMat);
    this.previewMesh.visible = false;
    this.previewMesh.renderOrder = 999;
    scene.add(this.previewMesh);

    const previewEdgeMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      opacity: 0.6,
      transparent: true,
    });
    this.previewEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.005, 1.005, 1.005)),
      previewEdgeMat
    );
    this.previewEdges.visible = false;
    this.previewEdges.renderOrder = 1000;
    scene.add(this.previewEdges);

    // Invisible ground raycast plane at y=0 (top of ground level)
    this.groundRaycastPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(200, 200),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.groundRaycastPlane.rotation.x = -Math.PI / 2;
    this.groundRaycastPlane.position.y = 0;
    scene.add(this.groundRaycastPlane);
  }

  // ── Block Management ──

  addBlock(x: number, y: number, z: number, color: string): void {
    const key = `${x},${y},${z}`;
    if (this.blocks.has(key)) return;

    // Get or create material for this color
    let material = this.materialCache.get(color);
    if (!material) {
      material = new THREE.MeshStandardMaterial({
        color,
        roughness: 0.75,
        metalness: 0.05,
      });
      this.materialCache.set(color, material);
    }

    // Create mesh (centered at block center)
    const mesh = new THREE.Mesh(this.blockGeometry, material);
    mesh.position.set(x + 0.5, y + 0.5, z + 0.5);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { gridX: x, gridY: y, gridZ: z };
    this.scene.add(mesh);

    // Subtle edge lines
    const edges = new THREE.LineSegments(this.edgeGeometry, this.edgeMaterial);
    edges.position.copy(mesh.position);
    this.scene.add(edges);

    this.blocks.set(key, { mesh, edges, color });
  }

  removeBlock(x: number, y: number, z: number): void {
    const key = `${x},${y},${z}`;
    const entry = this.blocks.get(key);
    if (!entry) return;

    this.scene.remove(entry.mesh);
    this.scene.remove(entry.edges);
    this.blocks.delete(key);
  }

  hasBlock(x: number, y: number, z: number): boolean {
    return this.blocks.has(`${x},${y},${z}`);
  }

  // ── Raycasting ──

  /** Returns the grid position where a new block should be placed */
  raycastForPlacement(camera: THREE.PerspectiveCamera): { x: number; y: number; z: number } | null {
    this.raycaster.setFromCamera(this.screenCenter, camera);
    this.raycaster.far = 8;

    // Check block meshes first
    const meshes = Array.from(this.blocks.values()).map((b) => b.mesh);
    const blockHits = this.raycaster.intersectObjects(meshes);

    if (blockHits.length > 0) {
      const hit = blockHits[0];
      if (!hit.face) return null;

      const normal = hit.face.normal.clone().round();
      const blockPos = new THREE.Vector3(
        hit.object.userData.gridX,
        hit.object.userData.gridY,
        hit.object.userData.gridZ
      );
      const newPos = blockPos.add(normal);
      return { x: newPos.x, y: newPos.y, z: newPos.z };
    }

    // Fall back to ground plane
    const groundHits = this.raycaster.intersectObject(this.groundRaycastPlane);
    if (groundHits.length > 0) {
      const pt = groundHits[0].point;
      return {
        x: Math.floor(pt.x),
        y: 0,
        z: Math.floor(pt.z),
      };
    }

    return null;
  }

  /** Returns the grid position of the block to remove */
  raycastForRemoval(camera: THREE.PerspectiveCamera): { x: number; y: number; z: number } | null {
    this.raycaster.setFromCamera(this.screenCenter, camera);
    this.raycaster.far = 8;

    const meshes = Array.from(this.blocks.values()).map((b) => b.mesh);
    const hits = this.raycaster.intersectObjects(meshes);

    if (hits.length > 0) {
      const hit = hits[0];
      return {
        x: hit.object.userData.gridX,
        y: hit.object.userData.gridY,
        z: hit.object.userData.gridZ,
      };
    }

    return null;
  }

  /** Returns the grid position the player is looking at (for highlight) */
  raycastTarget(camera: THREE.PerspectiveCamera): { x: number; y: number; z: number } | null {
    return this.raycastForRemoval(camera);
  }

  // ── Preview ──

  updatePreview(camera: THREE.PerspectiveCamera, color: string): void {
    const pos = this.raycastForPlacement(camera);
    if (pos && pos.y >= 0) {
      this.previewMesh.position.set(pos.x + 0.5, pos.y + 0.5, pos.z + 0.5);
      this.previewMesh.visible = true;
      (this.previewMesh.material as THREE.MeshStandardMaterial).color.set(color);

      this.previewEdges.position.copy(this.previewMesh.position);
      this.previewEdges.visible = true;
    } else {
      this.hidePreview();
    }
  }

  hidePreview(): void {
    this.previewMesh.visible = false;
    this.previewEdges.visible = false;
  }

  /** Get all block meshes (for external collision checks if needed) */
  getAllBlockPositions(): Array<{ x: number; y: number; z: number }> {
    const positions: Array<{ x: number; y: number; z: number }> = [];
    for (const key of this.blocks.keys()) {
      const [x, y, z] = key.split(',').map(Number);
      positions.push({ x, y, z });
    }
    return positions;
  }
}
