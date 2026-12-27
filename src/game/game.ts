import * as THREE from 'three';
import { AudioEngine } from '../audio/audioEngine';
import { BlockId, getBlockDef, isBlockReplaceable } from '../blocks/blockRegistry';
import { getItemDef } from '../blocks/items';
import {
  AUTOSAVE_INTERVAL_MS,
  CREATIVE_BREAK_COOLDOWN,
  DAY_LENGTH_SECONDS,
  FOV_BASE,
  FOV_SPRINT,
  LOGIC_DT,
  MAX_FRAME_DT,
  MAX_REACH,
  PHYSICS_DT,
  PLACE_COOLDOWN,
  SELECTION_BOX_SCALE,
  chunkCoord,
} from '../constants';
import { InputManager } from '../controls/inputManager';
import { AtlasAssets, createAtlas } from '../engine/atlas';
import { ChunkMaterials, createChunkMaterials } from '../engine/mesher';
import { ParticleSystem } from '../engine/particles';
import { raycastVoxel } from '../engine/raycaster';
import { SkySystem } from '../engine/sky';
import {
  PhysicsState,
  blockIntersectsPlayer,
  stepPhysics,
} from '../player/physics';
import { WorldStorage } from '../storage/worldStorage';
import {
  DEFAULT_SETTINGS,
  DroppedItemEntity,
  FurnaceState,
  GameMode,
  GameSettings,
  InventorySlot,
  PlayerSaveState,
  RaycastHit,
  UIMode,
  WorldMetadata,
} from '../types';
import { WorldManager } from '../world/worldManager';
import {
  addItemToInventory,
  createEmptyInventory,
  damageSelectedTool,
  tickFurnace,
} from './inventory';

export interface HudSnapshot {
  fps: number;
  x: number;
  y: number;
  z: number;
  biome: string;
  chunksLoaded: number;
  dayTime: number;
  skyLight: number;
  blockLight: number;
  health: number;
  hunger: number;
  flying: boolean;
  sneaking: boolean;
  sprinting: boolean;
  mode: GameMode;
  selectedHotbar: number;
  inventory: (InventorySlot | null)[];
  target: RaycastHit;
  breakProgress: number;
  breakRing: { active: boolean; x: number; y: number };
  hurtFlash: number;
}

export interface GameUIHooks {
  onHudUpdate(snap: HudSnapshot): void;
  onModeChange(mode: UIMode): void;
  onOpenFurnace(state: FurnaceState): void;
  onToast(msg: string): void;
  onWorldListReady(worlds: WorldMetadata[]): void;
  onSettingsLoaded(settings: GameSettings): void;
}

export class VoxelCraftGame {
  readonly atlas: AtlasAssets;
  readonly storage = new WorldStorage();
  readonly audio = new AudioEngine();
  readonly input: InputManager;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private materials: ChunkMaterials;
  private sky: SkySystem;
  private particles: ParticleSystem;

  private selectionBox: THREE.LineSegments;
  private crackMesh: THREE.Mesh;
  private crackMat: THREE.MeshBasicMaterial;
  private heldMesh: THREE.Mesh;

  private world: WorldManager | null = null;
  private meta: WorldMetadata | null = null;
  private settings: GameSettings = { ...DEFAULT_SETTINGS };

  private uiMode: UIMode = 'title';
  private physics: PhysicsState = this.freshPhysics(0.5, 80, 0.5);
  private health = 20;
  private hunger = 20;
  private saturation = 5;
  private selectedHotbar = 0;
  private inventory: (InventorySlot | null)[] = createEmptyInventory();

  private furnaces = new Map<string, FurnaceState>();
  private activeFurnaceKey: string | null = null;

  private drops: DroppedItemEntity[] = [];
  private dropMeshes = new Map<number, THREE.Mesh>();
  private nextDropId = 1;

  // Loops & timers
  private rafId = 0;
  private lastFrameMs = 0;
  private physicsAcc = 0;
  private logicAcc = 0;
  private timeElapsed = 0;
  private fpsFrames = 0;
  private fpsTimer = 0;
  private currentFps = 60;
  private hudEmitTimer = 0;
  private autoSaveTimer = 0;
  private stepDistAcc = 0;
  private cactusCooldown = 0;
  private hungerMoveAcc = 0;
  private hurtFlash = 0;

  // Interaction state
  private target: RaycastHit = { hit: false, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, distance: 0, blockId: 0 };
  private breakTargetKey = '';
  private breakProgress = 0;
  private breakCooldown = 0;
  private placeCooldown = 0;
  private swingTime = 0;
  private lastDropSpawnColor = new Map<number, THREE.MeshBasicMaterial>();
  private sharedDropGeo = new THREE.BoxGeometry(0.28, 0.28, 0.28);

  private cachedLookDir = new THREE.Vector3();
  private readonly onResizeBound = () => this.handleResize();

  constructor(
    canvas: HTMLCanvasElement,
    private readonly hooks: GameUIHooks,
  ) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.settings.pixelRatioCap));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#7ec0ee');

    this.camera = new THREE.PerspectiveCamera(FOV_BASE, window.innerWidth / window.innerHeight, 0.08, 220);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    this.atlas = createAtlas();
    this.materials = createChunkMaterials(this.atlas.texture);
    this.sky = new SkySystem(this.scene);
    this.particles = new ParticleSystem(this.scene);

    // Anti-z-fighting 1.003 selection wireframe
    const boxGeo = new THREE.BoxGeometry(SELECTION_BOX_SCALE, SELECTION_BOX_SCALE, SELECTION_BOX_SCALE);
    const edges = new THREE.EdgesGeometry(boxGeo);
    this.selectionBox = new THREE.LineSegments(
      edges,
      new THREE.LineBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.72 }),
    );
    this.selectionBox.visible = false;
    this.scene.add(this.selectionBox);

    // Breaking crack overlay (stages 0..9)
    const crackGeo = new THREE.BoxGeometry(1.006, 1.006, 1.006);
    this.crackMat = new THREE.MeshBasicMaterial({
      map: this.atlas.crackTextures[0],
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    this.crackMesh = new THREE.Mesh(crackGeo, this.crackMat);
    this.crackMesh.visible = false;
    this.crackMesh.renderOrder = 3;
    this.scene.add(this.crackMesh);

    // Minimal first-person held block/hand preview
    this.heldMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.18, 0.18),
      new THREE.MeshBasicMaterial({ color: 0xdcb490 }),
    );
    this.heldMesh.position.set(0.42, -0.32, -0.58);
    this.heldMesh.rotation.set(0.28, -0.55, 0.08);
    this.camera.add(this.heldMesh);

    this.input = new InputManager(canvas, {
      onPlaceOrInteract: () => this.tryPlaceOrInteract(),
      onToggleFlight: () => this.toggleFlight(),
      onToggleInventory: () => this.toggleInventory(),
      onTogglePause: () => this.handleBackAction(),
      onToggleF3: () => this.toggleF3(),
      onSelectHotbar: (idx) => this.selectHotbar(idx),
      onCycleHotbar: (d) => this.cycleHotbar(d),
      onDropItem: () => this.dropSelectedItem(),
      onFirstGesture: () => this.audio.unlock(),
    });

    window.addEventListener('resize', this.onResizeBound);
    window.addEventListener('visibilitychange', () => {
      if (document.hidden) void this.saveCurrentWorld();
    });
    window.addEventListener('pagehide', () => {
      void this.saveCurrentWorld();
    });

    void this.initAsync();
  }

  private async initAsync(): Promise<void> {
    this.settings = await this.storage.loadSettings();
    this.applySettings(this.settings, false);
    this.hooks.onSettingsLoaded(this.settings);
    const worlds = await this.storage.listWorlds();
    this.hooks.onWorldListReady(worlds);
    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame((t) => this.loop(t));
  }

  private freshPhysics(x: number, y: number, z: number): PhysicsState {
    return {
      x, y, z,
      vx: 0, vy: 0, vz: 0,
      yaw: 0, pitch: 0,
      onGround: false,
      inWater: false,
      headUnderwater: false,
      touchingCactus: false,
      sneaking: false,
      sprinting: false,
      flying: false,
      coyoteTimer: 0,
      jumpBufferTimer: 0,
      fallStartY: null,
      eyeHeight: 1.62,
      bobPhase: 0,
    };
  }

  getSettings(): GameSettings {
    return { ...this.settings };
  }

  getMode(): UIMode {
    return this.uiMode;
  }

  getMeta(): WorldMetadata | null {
    return this.meta;
  }

  getInventory(): (InventorySlot | null)[] {
    return this.inventory;
  }

  getActiveFurnace(): FurnaceState | null {
    return this.activeFurnaceKey ? (this.furnaces.get(this.activeFurnaceKey) ?? null) : null;
  }

  applySettings(next: GameSettings, persist = true): void {
    this.settings = { ...next };
    this.audio.setVolume(this.settings.volume);
    this.input.setOptions(this.settings.sensitivity, this.settings.invertY);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.settings.pixelRatioCap));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.world?.setFancyLeaves(this.settings.fancyLeaves);
    if (persist) {
      void this.storage.saveSettings(this.settings);
    }
  }

  toggleF3(): void {
    this.settings.showF3 = !this.settings.showF3;
    this.applySettings(this.settings);
    this.hooks.onSettingsLoaded(this.settings);
  }

  async createAndPlayWorld(name: string, seed: number, mode: GameMode): Promise<void> {
    this.audio.unlock();
    const id = `w_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const meta: WorldMetadata = {
      id,
      name: name.trim() || 'My World',
      seed: Number.isFinite(seed) ? Math.floor(seed) : Math.floor(Math.random() * 999999),
      mode,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      dayTime: 0.22, // crisp morning sunlight
    };

    this.disposeWorldScene();
    this.meta = meta;
    this.world = new WorldManager(meta.seed, this.scene, this.materials, this.atlas.tileUV);
    this.world.setFancyLeaves(this.settings.fancyLeaves);
    this.furnaces.clear();
    this.drops = [];

    const spawn = this.world.findSafeSpawn();
    this.physics = this.freshPhysics(spawn.x, spawn.y, spawn.z);
    this.health = 20;
    this.hunger = 20;
    this.saturation = 5;
    this.selectedHotbar = 0;
    this.inventory = createEmptyInventory();

    // Helpful starter kit
    if (mode === 'creative') {
      this.inventory[0] = { id: BlockId.GRASS, count: 64 };
      this.inventory[1] = { id: BlockId.OAK_PLANKS, count: 64 };
      this.inventory[2] = { id: BlockId.COBBLESTONE, count: 64 };
      this.inventory[3] = { id: BlockId.STONE_BRICKS, count: 64 };
      this.inventory[4] = { id: BlockId.GLASS, count: 64 };
      this.inventory[5] = { id: BlockId.TORCH, count: 64 };
      this.inventory[6] = { id: BlockId.CRAFTING_TABLE, count: 64 };
      this.inventory[7] = { id: BlockId.FURNACE, count: 64 };
      this.inventory[8] = { id: BlockId.GLOWSTONE, count: 64 };
      this.physics.flying = false;
    } else {
      this.inventory[0] = { id: BlockId.TORCH, count: 8 };
      this.inventory[1] = { id: BlockId.OAK_PLANKS, count: 8 };
      this.inventory[2] = { id: 207, count: 4 }; // apples
    }

    // Pre-generate immediate spawn area synchronously so frame 1 looks rich!
    this.updateHeldPreview();
    this.world.updateStreaming(spawn.x, spawn.z, Math.min(3, this.settings.renderDistance), 64);
    await this.saveCurrentWorld();
    this.setUiMode('playing');
    this.hooks.onToast(`Created "${meta.name}"`);
  }

  async loadAndPlayWorld(worldId: string): Promise<void> {
    this.audio.unlock();
    const data = await this.storage.loadWorldState(worldId);
    if (!data) {
      this.hooks.onToast('World not found');
      return;
    }

    this.disposeWorldScene();
    this.meta = data.meta;
    this.world = new WorldManager(data.meta.seed, this.scene, this.materials, this.atlas.tileUV);
    this.world.setFancyLeaves(this.settings.fancyLeaves);
    this.world.loadDeltas(data.deltas);

    this.furnaces.clear();
    for (const f of data.furnaces) {
      this.furnaces.set(f.key, f);
    }

    if (data.player) {
      this.physics = this.freshPhysics(data.player.x, data.player.y, data.player.z);
      this.physics.yaw = data.player.yaw;
      this.physics.pitch = data.player.pitch;
      this.physics.flying = data.meta.mode === 'creative' && data.player.flying;
      this.health = data.player.health;
      this.hunger = data.player.hunger;
      this.saturation = data.player.saturation;
      this.selectedHotbar = data.player.selectedHotbar;
      this.inventory = data.player.inventory.length === 36 ? data.player.inventory : createEmptyInventory();
    } else {
      const spawn = this.world.findSafeSpawn();
      this.physics = this.freshPhysics(spawn.x, spawn.y, spawn.z);
    }

    this.updateHeldPreview();
    this.world.updateStreaming(this.physics.x, this.physics.z, Math.min(3, this.settings.renderDistance), 64);
    this.setUiMode('playing');
  }

  async deleteWorld(worldId: string): Promise<void> {
    await this.storage.deleteWorld(worldId);
    const list = await this.storage.listWorlds();
    this.hooks.onWorldListReady(list);
    this.hooks.onToast('World deleted');
  }

  async exportWorld(worldId: string): Promise<string | null> {
    return this.storage.exportWorldJson(worldId);
  }

  async importWorld(raw: string): Promise<void> {
    try {
      const imported = await this.storage.importWorldJson(raw);
      const list = await this.storage.listWorlds();
      this.hooks.onWorldListReady(list);
      this.hooks.onToast(`Imported "${imported.name}"`);
    } catch (e) {
      this.hooks.onToast(`Import failed: ${(e as Error).message}`);
    }
  }

  async saveCurrentWorld(): Promise<void> {
    if (!this.world || !this.meta) return;
    const pState: PlayerSaveState = {
      x: this.physics.x,
      y: this.physics.y,
      z: this.physics.z,
      yaw: this.physics.yaw,
      pitch: this.physics.pitch,
      health: this.health,
      hunger: this.hunger,
      saturation: this.saturation,
      flying: this.physics.flying,
      selectedHotbar: this.selectedHotbar,
      inventory: this.inventory,
    };
    await this.storage.saveWorldState(
      this.meta,
      pState,
      this.world.exportDeltas(),
      Array.from(this.furnaces.values()),
    );
  }

  async returnToTitle(): Promise<void> {
    await this.saveCurrentWorld();
    this.disposeWorldScene();
    this.meta = null;
    this.setUiMode('title');
    const worlds = await this.storage.listWorlds();
    this.hooks.onWorldListReady(worlds);
  }

  private disposeWorldScene(): void {
    this.world?.disposeAll();
    this.world = null;
    for (const m of this.dropMeshes.values()) this.scene.remove(m);
    this.dropMeshes.clear();
    this.drops = [];
    this.selectionBox.visible = false;
    this.crackMesh.visible = false;
  }

  setUiMode(mode: UIMode): void {
    this.uiMode = mode;
    this.input.setActive(mode === 'playing');
    this.hooks.onModeChange(mode);
  }

  /** Android hardware Back button & Escape handling */
  handleBackAction(): boolean {
    if (this.uiMode === 'playing') {
      this.setUiMode('pause');
      void this.saveCurrentWorld();
      return true;
    }
    if (this.uiMode === 'inventory' || this.uiMode === 'crafting_table' || this.uiMode === 'furnace' || this.uiMode === 'creative' || this.uiMode === 'settings' || this.uiMode === 'pause') {
      this.activeFurnaceKey = null;
      this.setUiMode('playing');
      return true;
    }
    return false;
  }

  toggleInventory(): void {
    this.audio.playClick();
    if (this.uiMode === 'playing') {
      this.setUiMode(this.meta?.mode === 'creative' ? 'creative' : 'inventory');
    } else if (this.uiMode === 'inventory' || this.uiMode === 'creative' || this.uiMode === 'crafting_table' || this.uiMode === 'furnace') {
      this.activeFurnaceKey = null;
      this.setUiMode('playing');
    }
  }

  selectHotbar(index: number): void {
    this.selectedHotbar = ((index % 9) + 9) % 9;
    this.updateHeldPreview();
  }

  cycleHotbar(delta: number): void {
    this.selectHotbar(this.selectedHotbar + delta);
  }

  toggleFlight(): void {
    if (this.meta?.mode !== 'creative') return;
    this.physics.flying = !this.physics.flying;
    this.physics.vy = 0;
    this.hooks.onToast(this.physics.flying ? 'Flight enabled' : 'Flight disabled');
  }

  respawn(): void {
    if (!this.world) return;
    const spawn = this.world.findSafeSpawn();
    this.physics.x = spawn.x;
    this.physics.y = spawn.y;
    this.physics.z = spawn.z;
    this.physics.vx = 0;
    this.physics.vy = 0;
    this.physics.vz = 0;
    this.health = 20;
    this.hunger = 20;
    this.hooks.onToast('Respawned at spawn');
  }

  giveCreativeItem(itemId: number): void {
    const def = getItemDef(itemId);
    const slot: InventorySlot = { id: itemId, count: def.maxStack, durability: def.maxDurability };
    this.inventory[this.selectedHotbar] = slot;
    this.audio.playClick();
    this.updateHeldPreview();
  }

  private updateHeldPreview(): void {
    const slot = this.inventory[this.selectedHotbar];
    const mat = this.heldMesh.material as THREE.MeshBasicMaterial;
    if (!slot) {
      this.heldMesh.scale.set(0.55, 0.95, 0.55);
      mat.color.set('#dcb490');
    } else if (slot.id < 200) {
      this.heldMesh.scale.set(0.95, 0.95, 0.95);
      mat.color.set(getBlockDef(slot.id).particleColor);
    } else {
      this.heldMesh.scale.set(0.28, 0.95, 0.28);
      mat.color.set('#cfd8e0');
    }
  }

  private spawnDrop(itemId: number, count: number, wx: number, wy: number, wz: number): void {
    if (itemId <= 0 || count <= 0) return;
    // Try merging with existing nearby drop first
    for (const d of this.drops) {
      if (d.itemId === itemId && d.count < 64 && Math.hypot(d.x - wx, d.y - wy, d.z - wz) < 1.2) {
        const take = Math.min(count, 64 - d.count);
        d.count += take;
        count -= take;
        if (count <= 0) return;
      }
    }
    const id = this.nextDropId++;
    const color = itemId < 200 ? getBlockDef(itemId).particleColor : '#d9dfe6';
    let mat = this.lastDropSpawnColor.get(itemId);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color) });
      this.lastDropSpawnColor.set(itemId, mat);
    }
    const mesh = new THREE.Mesh(this.sharedDropGeo, mat);
    mesh.position.set(wx, wy, wz);
    this.scene.add(mesh);
    this.dropMeshes.set(id, mesh);
    this.drops.push({
      id,
      itemId,
      count,
      x: wx,
      y: wy,
      z: wz,
      vx: (Math.random() - 0.5) * 2.2,
      vy: 3.1,
      vz: (Math.random() - 0.5) * 2.2,
      age: 0,
      pickupDelay: 0.35,
      rotY: Math.random() * Math.PI * 2,
    });
  }

  private dropSelectedItem(): void {
    const slot = this.inventory[this.selectedHotbar];
    if (!slot) return;
    const fx = -Math.sin(this.physics.yaw);
    const fz = -Math.cos(this.physics.yaw);
    this.spawnDrop(slot.id, 1, this.physics.x + fx * 0.9, this.physics.y + 1.2, this.physics.z + fz * 0.9);
    slot.count -= 1;
    if (slot.count <= 0) this.inventory[this.selectedHotbar] = null;
    this.updateHeldPreview();
  }

  private applyDamage(amount: number, source: string): void {
    if (this.meta?.mode === 'creative' || amount <= 0) return;
    this.health = Math.max(0, this.health - amount);
    this.hurtFlash = 0.35;
    this.audio.playHit();
    if (this.health <= 0) {
      this.hooks.onToast(`You died (${source})`);
      this.respawn();
    }
  }

  private tryPlaceOrInteract(): void {
    if (!this.world || !this.meta || this.uiMode !== 'playing') return;
    this.swingTime = 0.2;

    // 1. Check food eating if holding food and hungry
    const slot = this.inventory[this.selectedHotbar];
    if (slot && !this.target.hit) {
      const itemDef = getItemDef(slot.id);
      if (itemDef.foodRestore && this.hunger < 20) {
        this.eatSelected();
        return;
      }
    }

    if (!this.target.hit) return;

    // 2. Interactive blocks (Crafting table / Furnace) when not sneaking
    const hitDef = getBlockDef(this.target.blockId);
    if (hitDef.interactive && !this.physics.sneaking) {
      this.audio.playClick();
      if (hitDef.interactive === 'crafting_table') {
        this.setUiMode('crafting_table');
        return;
      }
      if (hitDef.interactive === 'furnace') {
        const key = `${this.target.x},${this.target.y},${this.target.z}`;
        let f = this.furnaces.get(key);
        if (!f) {
          f = { key, input: null, fuel: null, output: null, burnTime: 0, burnTotal: 1, cookTime: 0 };
          this.furnaces.set(key, f);
        }
        this.activeFurnaceKey = key;
        this.setUiMode('furnace');
        this.hooks.onOpenFurnace(f);
        return;
      }
    }

    // 3. Eat food if holding food and not targeting interactive block
    if (slot) {
      const itemDef = getItemDef(slot.id);
      if (itemDef.foodRestore && this.hunger < 20) {
        this.eatSelected();
        return;
      }
      if (!itemDef.isBlock) return;
    } else {
      return;
    }

    // 4. Place block (replace grass/air directly, otherwise adjacent via normal)
    const tx = hitDef.replaceable ? this.target.x : this.target.x + this.target.nx;
    const ty = hitDef.replaceable ? this.target.y : this.target.y + this.target.ny;
    const tz = hitDef.replaceable ? this.target.z : this.target.z + this.target.nz;
    if (ty < 0 || ty >= 127) return;
    const existing = this.world.getBlock(tx, ty, tz);
    if (!isBlockReplaceable(existing)) return;

    const placeDef = getBlockDef(slot.id);
    // Mandatory anti-suffocation placement check
    if (placeDef.solid && blockIntersectsPlayer(tx, ty, tz, this.physics.x, this.physics.y, this.physics.z)) {
      return;
    }

    this.world.setBlockImmediate(tx, ty, tz, slot.id, true);
    this.audio.playPlace(placeDef.sound);
    this.placeCooldown = PLACE_COOLDOWN;

    if (this.meta.mode === 'survival') {
      slot.count -= 1;
      if (slot.count <= 0) this.inventory[this.selectedHotbar] = null;
      this.updateHeldPreview();
    }
  }

  private eatSelected(): void {
    const slot = this.inventory[this.selectedHotbar];
    if (!slot) return;
    const def = getItemDef(slot.id);
    if (!def.foodRestore) return;
    this.hunger = Math.min(20, this.hunger + def.foodRestore);
    this.saturation = Math.min(20, this.saturation + 2);
    this.audio.playEat();
    slot.count -= 1;
    if (slot.count <= 0) this.inventory[this.selectedHotbar] = null;
    this.updateHeldPreview();
    this.hooks.onToast(`Ate ${def.name}`);
  }

  private breakTargetBlock(): void {
    if (!this.world || !this.meta || !this.target.hit) return;
    const { x, y, z, blockId } = this.target;
    const def = getBlockDef(blockId);
    if (def.hardness < 0 && this.meta.mode === 'survival') return;

    this.world.setBlockImmediate(x, y, z, BlockId.AIR, true);
    this.particles.spawnBurst(x, y, z, def.particleColor, 14);
    this.audio.playBreak(def.sound);
    this.swingTime = 0.2;

    if (blockId === BlockId.FURNACE || blockId === BlockId.FURNACE_LIT) {
      const fKey = `${x},${y},${z}`;
      const f = this.furnaces.get(fKey);
      if (f) {
        if (f.input) this.spawnDrop(f.input.id, f.input.count, x + 0.5, y + 0.5, z + 0.5);
        if (f.fuel) this.spawnDrop(f.fuel.id, f.fuel.count, x + 0.5, y + 0.5, z + 0.5);
        if (f.output) this.spawnDrop(f.output.id, f.output.count, x + 0.5, y + 0.5, z + 0.5);
        this.furnaces.delete(fKey);
      }
    }

    if (this.meta.mode === 'survival') {
      const slot = this.inventory[this.selectedHotbar];
      const toolDef = slot ? getItemDef(slot.id) : null;
      const tier = toolDef?.toolTier ?? 0;
      const correctTool = def.tool === 'none' || (toolDef?.toolCategory === def.tool);
      if (def.dropItem > 0 && (def.minToolTier === 0 || (correctTool && tier >= def.minToolTier))) {
        this.spawnDrop(def.dropItem, def.dropCount, x + 0.5, y + 0.4, z + 0.5);
      }
      if (slot && toolDef?.maxDurability) {
        const broke = damageSelectedTool(this.inventory, this.selectedHotbar);
        if (broke) this.hooks.onToast(`${toolDef.name} broke!`);
      }
      this.hungerMoveAcc += 0.02;
    }

    this.breakProgress = 0;
    this.breakTargetKey = '';
    this.breakCooldown = this.meta.mode === 'creative' ? CREATIVE_BREAK_COOLDOWN : 0.06;
  }

  private getBreakTimeSeconds(blockId: number): number {
    if (this.meta?.mode === 'creative') return 0;
    const def = getBlockDef(blockId);
    if (def.hardness < 0) return Infinity;
    if (def.hardness === 0) return 0.05;
    const slot = this.inventory[this.selectedHotbar];
    const tool = slot ? getItemDef(slot.id) : null;
    const rightTool = def.tool !== 'none' && tool?.toolCategory === def.tool;
    const speed = rightTool ? (tool?.toolSpeed ?? 1) : 1;
    const mult = !rightTool && def.minToolTier > 0 ? 3.2 : 1.0;
    return Math.max(0.08, (def.hardness * mult) / speed);
  }

  private stepLogicTick(): void {
    if (!this.world || !this.meta || this.uiMode !== 'playing') return;

    // 20-minute day/night cycle
    this.meta.dayTime = (this.meta.dayTime + LOGIC_DT / DAY_LENGTH_SECONDS) % 1;

    // Background-ticking furnaces
    for (const f of this.furnaces.values()) {
      tickFurnace(f, (lit) => {
        const [fx, fy, fz] = f.key.split(',').map(Number);
        const cur = this.world?.getBlock(fx, fy, fz);
        if (cur === BlockId.FURNACE || cur === BlockId.FURNACE_LIT) {
          this.world?.setBlockImmediate(fx, fy, fz, lit ? BlockId.FURNACE_LIT : BlockId.FURNACE, true);
        }
      });
    }

    // Cactus damage
    if (this.physics.touchingCactus) {
      this.cactusCooldown -= LOGIC_DT;
      if (this.cactusCooldown <= 0) {
        this.applyDamage(1, 'cactus');
        this.cactusCooldown = 0.65;
      }
    } else {
      this.cactusCooldown = 0;
    }

    // Survival hunger & regen
    if (this.meta.mode === 'survival') {
      if (this.hungerMoveAcc >= 14) {
        this.hungerMoveAcc = 0;
        if (this.saturation > 0) this.saturation = Math.max(0, this.saturation - 1);
        else this.hunger = Math.max(0, this.hunger - 1);
      }
      if (this.hunger >= 18 && this.health < 20 && Math.random() < 0.025) {
        this.health = Math.min(20, this.health + 1);
      } else if (this.hunger === 0 && this.health > 1 && Math.random() < 0.02) {
        this.applyDamage(1, 'starvation');
      }
    }

    // Dropped item physics, despawn, and player magnet pickup
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.age += LOGIC_DT;
      d.pickupDelay = Math.max(0, d.pickupDelay - LOGIC_DT);
      d.rotY += LOGIC_DT * 2.2;

      if (d.age > 300) {
        this.removeDropAt(i);
        continue;
      }

      const dist = Math.hypot(this.physics.x - d.x, this.physics.y + 0.9 - d.y, this.physics.z - d.z);
      if (d.pickupDelay <= 0 && dist < 2.4) {
        // Magnet pull
        const pull = 0.35;
        d.x += (this.physics.x - d.x) * pull;
        d.y += (this.physics.y + 0.9 - d.y) * pull;
        d.z += (this.physics.z - d.z) * pull;
        if (dist < 0.9) {
          const leftover = addItemToInventory(this.inventory, d.itemId, d.count);
          if (leftover < d.count) {
            this.audio.playPickup();
            this.updateHeldPreview();
          }
          if (leftover <= 0) {
            this.removeDropAt(i);
            continue;
          } else {
            d.count = leftover;
          }
        }
      } else {
        // Simple gravity & floor settle
        d.vy -= 14 * LOGIC_DT;
        const ny = d.y + d.vy * LOGIC_DT;
        if (getBlockDef(this.world.getBlock(Math.floor(d.x), Math.floor(ny - 0.15), Math.floor(d.z))).solid) {
          d.vy = 0;
          d.vx *= 0.72;
          d.vz *= 0.72;
        } else {
          d.y = ny;
        }
        const nx = d.x + d.vx * LOGIC_DT;
        const nz = d.z + d.vz * LOGIC_DT;
        if (!getBlockDef(this.world.getBlock(Math.floor(nx), Math.floor(d.y), Math.floor(d.z))).solid) d.x = nx;
        if (!getBlockDef(this.world.getBlock(Math.floor(d.x), Math.floor(d.y), Math.floor(nz))).solid) d.z = nz;
      }

      const mesh = this.dropMeshes.get(d.id);
      if (mesh) {
        mesh.position.set(d.x, d.y + Math.sin(d.age * 3.5) * 0.08, d.z);
        mesh.rotation.y = d.rotY;
      }
    }
  }

  private removeDropAt(index: number): void {
    const d = this.drops[index];
    const m = this.dropMeshes.get(d.id);
    if (m) {
      this.scene.remove(m);
      this.dropMeshes.delete(d.id);
    }
    this.drops.splice(index, 1);
  }

  private loop(nowMs: number): void {
    this.rafId = requestAnimationFrame((t) => this.loop(t));
    const rawDt = (nowMs - this.lastFrameMs) / 1000;
    this.lastFrameMs = nowMs;
    const dt = Math.min(Math.max(rawDt, 0), MAX_FRAME_DT);
    this.timeElapsed += dt;

    this.fpsFrames++;
    this.fpsTimer += rawDt;
    if (this.fpsTimer >= 0.4) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsTimer);
      this.fpsFrames = 0;
      this.fpsTimer = 0;
    }

    if (this.world && this.meta) {
      // Camera rotation immediately from input delta (silky smooth 60+ fps!)
      if (this.uiMode === 'playing') {
        const look = this.input.consumeLookDelta();
        this.physics.yaw += look.dyaw;
        this.physics.pitch = InputManager.clampPitch(this.physics.pitch + look.dpitch);
        this.input.updateCombinedMovement();

        // Fixed 60 Hz physics accumulator
        this.physicsAcc += dt;
        while (this.physicsAcc >= PHYSICS_DT) {
          stepPhysics(
            this.physics,
            {
              forward: this.input.forward,
              strafe: this.input.strafe,
              jumpHeld: this.input.jumpHeld,
              jumpPressed: this.input.consumeJumpPressed(),
              sneak: this.input.sneak,
              sprint: this.input.sprint,
              flyDown: this.input.flyDown,
              autoJump: this.settings.autoJump,
            },
            PHYSICS_DT,
            {
              getBlock: (wx, wy, wz) => this.world!.getBlock(wx, wy, wz),
              onLand: (fallDist) => {
                if (fallDist > 3.5) {
                  this.applyDamage(Math.floor(fallDist - 3), 'fall');
                }
                if (fallDist > 1.2) {
                  const below = this.world!.getBlock(Math.floor(this.physics.x), Math.floor(this.physics.y - 0.2), Math.floor(this.physics.z));
                  this.audio.playStep(getBlockDef(below).sound);
                }
              },
            },
          );
          this.physicsAcc -= PHYSICS_DT;
        }

        // Footsteps & hunger tracking
        const hSpd = Math.hypot(this.physics.vx, this.physics.vz);
        if (this.physics.onGround && !this.physics.flying && hSpd > 0.6) {
          this.stepDistAcc += hSpd * dt;
          this.hungerMoveAcc += hSpd * dt * (this.physics.sprinting ? 1.8 : 0.7);
          if (this.stepDistAcc >= (this.physics.sprinting ? 1.75 : 2.15)) {
            this.stepDistAcc = 0;
            const below = this.world.getBlock(Math.floor(this.physics.x), Math.floor(this.physics.y - 0.2), Math.floor(this.physics.z));
            this.audio.playStep(getBlockDef(below).sound);
          }
        }

        // 20 TPS decoupled logic clock
        this.logicAcc += dt;
        while (this.logicAcc >= LOGIC_DT) {
          this.stepLogicTick();
          this.logicAcc -= LOGIC_DT;
        }

        // Auto-save every 30s
        this.autoSaveTimer += dt * 1000;
        if (this.autoSaveTimer >= AUTOSAVE_INTERVAL_MS) {
          this.autoSaveTimer = 0;
          void this.saveCurrentWorld();
        }
      }

      // Sync camera with head bob & sprint FOV kick
      const bobY = Math.sin(this.physics.bobPhase) * 0.045;
      const bobX = Math.cos(this.physics.bobPhase * 0.5) * 0.025;
      this.camera.position.set(
        this.physics.x + bobX,
        this.physics.y + this.physics.eyeHeight + bobY,
        this.physics.z,
      );
      this.camera.rotation.y = this.physics.yaw;
      this.camera.rotation.x = this.physics.pitch;
      const targetFov = this.physics.sprinting ? FOV_SPRINT : FOV_BASE;
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, 10 * dt);
        this.camera.updateProjectionMatrix();
      }

      // Held item swing animation
      if (this.swingTime > 0) {
        this.swingTime = Math.max(0, this.swingTime - dt);
        const s = Math.sin((this.swingTime / 0.2) * Math.PI);
        this.heldMesh.rotation.x = 0.25 - s * 0.7;
        this.heldMesh.position.y = -0.34 - s * 0.08;
      } else {
        this.heldMesh.rotation.x = 0.25;
        this.heldMesh.position.y = -0.34 + bobY * 0.35;
      }

      // DDA voxel raycast from eye
      this.camera.getWorldDirection(this.cachedLookDir);
      this.target = raycastVoxel(
        this.camera.position.x,
        this.camera.position.y,
        this.camera.position.z,
        this.cachedLookDir.x,
        this.cachedLookDir.y,
        this.cachedLookDir.z,
        (wx, wy, wz) => this.world!.getBlock(wx, wy, wz),
        MAX_REACH,
      );

      if (this.target.hit && this.uiMode === 'playing') {
        this.selectionBox.visible = true;
        this.selectionBox.position.set(this.target.x + 0.5, this.target.y + 0.5, this.target.z + 0.5);
      } else {
        this.selectionBox.visible = false;
      }

      // Cooldowns & continuous breaking/bridge-placing
      this.breakCooldown = Math.max(0, this.breakCooldown - dt);
      this.placeCooldown = Math.max(0, this.placeCooldown - dt);
      this.hurtFlash = Math.max(0, this.hurtFlash - dt);

      if (this.uiMode === 'playing' && this.input.breaking && this.target.hit) {
        const key = `${this.target.x},${this.target.y},${this.target.z}`;
        if (key !== this.breakTargetKey) {
          this.breakTargetKey = key;
          this.breakProgress = 0;
        }
        if (this.breakCooldown <= 0) {
          const reqTime = this.getBreakTimeSeconds(this.target.blockId);
          if (reqTime === 0) {
            this.breakTargetBlock();
          } else if (Number.isFinite(reqTime)) {
            this.breakProgress += dt / reqTime;
            this.swingTime = Math.max(this.swingTime, 0.14);
            if (this.breakProgress >= 1) {
              this.breakTargetBlock();
            }
          }
        }
      } else {
        this.breakProgress = 0;
        this.breakTargetKey = '';
      }

      if (this.uiMode === 'playing' && this.input.placingHeld && this.placeCooldown <= 0) {
        this.tryPlaceOrInteract();
      }

      // Crack stage overlay 0..9
      if (this.target.hit && this.breakProgress > 0.02) {
        const stage = Math.min(9, Math.floor(this.breakProgress * 10));
        this.crackMat.map = this.atlas.crackTextures[stage];
        this.crackMat.needsUpdate = true;
        this.crackMesh.position.set(this.target.x + 0.5, this.target.y + 0.5, this.target.z + 0.5);
        this.crackMesh.visible = true;
      } else {
        this.crackMesh.visible = false;
      }

      // Stream & dispose chunks (max 3/frame nearest-first)
      const chunksLoaded = this.world.updateStreaming(this.physics.x, this.physics.z, this.settings.renderDistance, 3);

      // Update sky, clouds, fog, and chunk shader uniforms
      const skyState = this.sky.update(
        this.meta.dayTime,
        this.physics.x,
        this.physics.y,
        this.physics.z,
        dt,
        this.physics.headUnderwater,
      );
      (this.scene.background as THREE.Color).copy(skyState.skyColorSrgb);
      const maxDistBlocks = this.settings.renderDistance * 16;
      this.materials.updateUniforms({
        skyLevel: skyState.skyLevel,
        skyColor: skyState.skyTint,
        fogColor: skyState.fogColorLinear,
        fogNear: maxDistBlocks * 0.55,
        fogFar: maxDistBlocks * 0.96,
        fogDensity: 0.095,
        underwater: this.physics.headUnderwater,
        time: this.timeElapsed,
        fancyLeaves: this.settings.fancyLeaves,
      });

      this.particles.update(dt);

      // Emit throttled HUD updates (~20 Hz)
      this.hudEmitTimer += dt;
      if (this.hudEmitTimer >= 0.05) {
        this.hudEmitTimer = 0;
        const bx = Math.floor(this.physics.x);
        const by = Math.floor(this.physics.y);
        const bz = Math.floor(this.physics.z);
        this.hooks.onHudUpdate({
          fps: this.currentFps,
          x: this.physics.x,
          y: this.physics.y,
          z: this.physics.z,
          biome: this.world.generator.getBiome(bx, bz),
          chunksLoaded,
          dayTime: this.meta.dayTime,
          skyLight: this.world.getSkyLight(bx, by + 1, bz),
          blockLight: this.world.getBlockLight(bx, by + 1, bz),
          health: this.health,
          hunger: this.hunger,
          flying: this.physics.flying,
          sneaking: this.physics.sneaking,
          sprinting: this.physics.sprinting,
          mode: this.meta.mode,
          selectedHotbar: this.selectedHotbar,
          inventory: this.inventory,
          target: this.target,
          breakProgress: this.breakProgress,
          breakRing: { ...this.input.breakRing },
          hurtFlash: this.hurtFlash,
        });
      }
    } else {
      // Gentle rotating ambient showcase sky on title screen
      this.sky.update(0.24, 0, 80, 0, dt, false);
      (this.scene.background as THREE.Color).set('#7ec0ee');
      this.camera.position.set(0, 82, 0);
      this.camera.rotation.set(-0.18, this.timeElapsed * 0.06, 0);
    }

    this.renderer.render(this.scene, this.camera);
  }

  private handleResize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.settings.pixelRatioCap));
    this.renderer.setSize(w, h, false);
  }

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResizeBound);
    this.disposeWorldScene();
    this.renderer.dispose();
  }

  // Convenience helper for tests/debug
  getChunkCoords(): [number, number] {
    return [chunkCoord(this.physics.x), chunkCoord(this.physics.z)];
  }
}
