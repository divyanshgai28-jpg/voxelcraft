import * as THREE from 'three';
import { AudioEngine } from '../audio/audioEngine';
import { BlockId, getBlockDef, isBlockReplaceable, isBlockSolid } from '../blocks/blockRegistry';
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
import { MobSystem } from '../engine/mobs';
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
import { buildStarterCabin } from '../world/structures';
import { WorldManager } from '../world/worldManager';
import {
  addItemToInventory,
  createEmptyInventory,
  damageSelectedTool,
  tickFurnace,
} from './inventory';

export type TimePreset = 'dawn' | 'day' | 'golden' | 'night';

const PRESET_TIME: Record<TimePreset, number> = {
  dawn: 0.04,
  day: 0.24,
  golden: 0.49,
  night: 0.77,
};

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
  air: number; // 0..20 underwater oxygen bubbles
  deathReason: string;
  flying: boolean;
  sneaking: boolean;
  sprinting: boolean;
  underwater: boolean;
  shadersEnabled: boolean;
  mode: GameMode;
  selectedHotbar: number;
  selectedItemName: string;
  selectedSwitchSeq: number;
  inventory: (InventorySlot | null)[];
  target: RaycastHit;
  targetLabel: string;
  breakProgress: number;
  breakRing: { active: boolean; x: number; y: number };
  hurtFlash: number;
  compass: string;
  raining: boolean;
  gpuGeometries: number;
  gpuTextures: number;
  heapMB: number | null;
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
  private mobs: MobSystem;

  private selectionBox: THREE.LineSegments;
  private crackMesh: THREE.Mesh;
  private crackMat: THREE.MeshBasicMaterial;
  private heldGroup = new THREE.Group();
  private heldBlockMat: THREE.MeshBasicMaterial;
  private heldBlockGeoCache = new Map<number, THREE.BufferGeometry>();
  private iconTexCache = new Map<number, THREE.Texture>();
  private dropGeoCache = new Map<number, THREE.BufferGeometry>();
  private cardMatCache = new Map<number, THREE.MeshBasicMaterial>();
  private sharedCardGeo = new THREE.PlaneGeometry(0.32, 0.32);
  private sharedArmGroup: THREE.Group | null = null;
  private sharedArmDisposables: Array<{ dispose(): void }> = [];
  private heldBasePos = new THREE.Vector3(0.42, -0.32, -0.58);
  private rainFogScratch = new THREE.Color('#5a6b7d');
  private rainSkyScratch = new THREE.Color('#64788c');
  private mixedFogColor = new THREE.Color();
  private mixedSkyTint = new THREE.Color();
  private mixedBgColor = new THREE.Color();

  private world: WorldManager | null = null;
  private panoramaWorld: WorldManager | null = null;
  private panoramaCenter = { x: 0.5, y: 74, z: 0.5 };
  private panoramaTime = 0.46; // cinematic golden-hour vista on title screen!
  private meta: WorldMetadata | null = null;
  private settings: GameSettings = { ...DEFAULT_SETTINGS };
  private torchPositions: Array<[number, number, number]> = [];
  private emberTimer = 0;
  private spawnPoint: { x: number; y: number; z: number } | null = null;

  // Smooth time-of-day transition target
  private targetDayTime: number | null = null;

  private uiMode: UIMode = 'title';
  private physics: PhysicsState = this.freshPhysics(0.5, 80, 0.5);
  private health = 20;
  private hunger = 20;
  private air = 20;
  private drownTimer = 0;
  private deathReason = '';
  private saturation = 5;
  private selectedHotbar = 0;
  private selectedSwitchSeq = 0;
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
  private landDip = 0;
  private swayX = 0;
  private swayY = 0;
  private wasInWater = false;
  private dustTimer = 0;

  // Interaction state
  private target: RaycastHit = { hit: false, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, distance: 0, blockId: 0 };
  private targetMob: { id: number; kind: string; distance: number; x: number; y: number; z: number } | null = null;
  private breakTargetKey = '';
  private breakProgress = 0;
  private breakCooldown = 0;
  private attackCooldown = 0;
  private placeCooldown = 0;
  private swingTime = 0;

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

    this.camera = new THREE.PerspectiveCamera(FOV_BASE, window.innerWidth / window.innerHeight, 0.08, 225);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    this.atlas = createAtlas();
    this.materials = createChunkMaterials(this.atlas.texture);
    this.sky = new SkySystem(this.scene);
    this.particles = new ParticleSystem(this.scene);
    this.mobs = new MobSystem(this.scene);

    this.heldBlockMat = new THREE.MeshBasicMaterial({
      map: this.atlas.texture,
      vertexColors: true,
      alphaTest: 0.45,
      side: THREE.FrontSide,
    });

    const boxGeo = new THREE.BoxGeometry(SELECTION_BOX_SCALE, SELECTION_BOX_SCALE, SELECTION_BOX_SCALE);
    const edges = new THREE.EdgesGeometry(boxGeo);
    this.selectionBox = new THREE.LineSegments(
      edges,
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.58 }),
    );
    this.selectionBox.visible = false;
    this.scene.add(this.selectionBox);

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

    this.heldGroup.position.copy(this.heldBasePos);
    this.heldGroup.visible = false;
    this.camera.add(this.heldGroup);

    this.input = new InputManager(canvas, {
      onAttack: () => this.tryAttackMob(),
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
    this.ensurePanoramaWorld();
    const worlds = await this.storage.listWorlds();
    this.hooks.onWorldListReady(worlds);
    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame((t) => this.loop(t));
  }

  /** Lush golden-hour showcase landscape with starter cabin & roaming animals on the title screen */
  private ensurePanoramaWorld(): void {
    if (this.panoramaWorld) return;
    this.panoramaWorld = new WorldManager(202612, this.scene, this.materials, this.atlas.tileUV);
    this.panoramaWorld.setFancyLeaves(true);
    const spawn = this.panoramaWorld.findSafeSpawn();
    this.panoramaWorld.updateStreaming(spawn.x, spawn.z, 3, 42);
    const cabin = buildStarterCabin(this.panoramaWorld, spawn.x, spawn.y, spawn.z);
    this.torchPositions = cabin.torchPositions;
    this.panoramaCenter = { x: cabin.cabinX + 0.5, y: cabin.cabinY + 3, z: cabin.cabinZ + 0.5 };
    this.mobs.spawnAround(cabin.cabinX, cabin.cabinZ + 4, (x, y, z) => this.panoramaWorld!.getBlock(x, y, z), 9);
  }

  private disposePanoramaWorld(): void {
    if (this.panoramaWorld) {
      this.panoramaWorld.disposeAll();
      this.panoramaWorld = null;
      this.mobs.clear();
    }
  }

  setDayTimePreset(preset: TimePreset): void {
    const t = PRESET_TIME[preset];
    if (this.meta) {
      this.targetDayTime = t;
    } else {
      this.panoramaTime = t;
    }
    this.audio.playClick();
    this.hooks.onToast(`Time: ${preset[0].toUpperCase() + preset.slice(1)}`);
  }

  toggleShaders(): void {
    this.settings.shadersEnabled = !this.settings.shadersEnabled;
    this.applySettings(this.settings);
    this.hooks.onSettingsLoaded(this.settings);
    this.audio.playClick();
    this.hooks.onToast(this.settings.shadersEnabled ? 'Vibrant Shaders: ON' : 'Classic Lighting: ON');
  }

  toggleRain(): void {
    this.particles.raining = !this.particles.raining;
    this.audio.playClick();
    this.hooks.onToast(this.particles.raining ? 'Weather: Rain' : 'Weather: Clear');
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

  private buildMiniBlockGeometry(blockId: number, size: number): THREE.BufferGeometry {
    const def = getBlockDef(blockId);
    const half = size / 2;
    const faces: Array<{
      tile: number;
      shade: number;
      pts: [[number, number, number], [number, number, number], [number, number, number], [number, number, number]];
    }> = [
      { tile: def.tiles.top, shade: 1.0, pts: [[-half, half, half], [half, half, half], [half, half, -half], [-half, half, -half]] },
      { tile: def.tiles.bottom, shade: 0.6, pts: [[-half, -half, -half], [half, -half, -half], [half, -half, half], [-half, -half, half]] },
      { tile: def.tiles.side, shade: 0.78, pts: [[half, -half, half], [half, -half, -half], [half, half, -half], [half, half, half]] },
      { tile: def.tiles.side, shade: 0.78, pts: [[-half, -half, -half], [-half, -half, half], [-half, half, half], [-half, half, -half]] },
      { tile: def.tiles.front ?? def.tiles.side, shade: 0.9, pts: [[-half, -half, half], [half, -half, half], [half, half, half], [-half, half, half]] },
      { tile: def.tiles.side, shade: 0.86, pts: [[half, -half, -half], [-half, -half, -half], [-half, half, -half], [half, half, -half]] },
    ];
    const pos: number[] = [];
    const uvArr: number[] = [];
    const cols: number[] = [];
    const idx: number[] = [];
    for (const f of faces) {
      const uv = this.atlas.tileUV(f.tile);
      const uvs: ReadonlyArray<[number, number]> = [[uv.u0, uv.v1], [uv.u1, uv.v1], [uv.u1, uv.v0], [uv.u0, uv.v0]];
      const base = pos.length / 3;
      for (let v = 0; v < 4; v++) {
        pos.push(f.pts[v][0], f.pts[v][1], f.pts[v][2]);
        uvArr.push(uvs[v][0], uvs[v][1]);
        cols.push(f.shade, f.shade, f.shade);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    geo.setIndex(idx);
    return geo;
  }

  private getIconTexture(itemId: number): THREE.Texture {
    let tex = this.iconTexCache.get(itemId);
    if (!tex) {
      const img = new Image();
      img.src = this.atlas.iconDataUrl(itemId);
      tex = new THREE.Texture(img);
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      img.onload = () => { tex!.needsUpdate = true; };
      this.iconTexCache.set(itemId, tex);
    }
    return tex;
  }

  private getCardMat(itemId: number): THREE.MeshBasicMaterial {
    let mat = this.cardMatCache.get(itemId);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({
        map: this.getIconTexture(itemId),
        transparent: true,
        alphaTest: 0.3,
        side: THREE.DoubleSide,
      });
      this.cardMatCache.set(itemId, mat);
    }
    return mat;
  }

  private getArmGroup(): THREE.Group {
    if (!this.sharedArmGroup) {
      const armGeo = new THREE.BoxGeometry(0.11, 0.28, 0.11);
      const armMat = new THREE.MeshBasicMaterial({ color: 0xdfb28b });
      const sleeveGeo = new THREE.BoxGeometry(0.125, 0.12, 0.125);
      const sleeveMat = new THREE.MeshBasicMaterial({ color: 0x2d749c });
      const arm = new THREE.Mesh(armGeo, armMat);
      arm.rotation.set(0.35, -0.3, 0.22);
      const sleeve = new THREE.Mesh(sleeveGeo, sleeveMat);
      sleeve.position.set(0, -0.14, 0);
      arm.add(sleeve);
      const grp = new THREE.Group();
      grp.add(arm);
      this.sharedArmGroup = grp;
      this.sharedArmDisposables.push(armGeo, armMat, sleeveGeo, sleeveMat);
    }
    return this.sharedArmGroup;
  }

  getSettings(): GameSettings { return { ...this.settings }; }
  getMode(): UIMode { return this.uiMode; }
  getMeta(): WorldMetadata | null { return this.meta; }
  getInventory(): (InventorySlot | null)[] { return this.inventory; }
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
    if (persist) void this.storage.saveSettings(this.settings);
  }

  toggleF3(): void {
    this.settings.showF3 = !this.settings.showF3;
    this.applySettings(this.settings);
    this.hooks.onSettingsLoaded(this.settings);
  }

  async createAndPlayWorld(name: string, seed: number, mode: GameMode): Promise<void> {
    this.audio.unlock();
    this.disposePanoramaWorld();
    const id = `w_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const meta: WorldMetadata = {
      id,
      name: name.trim() || 'Emerald Valley',
      seed: Number.isFinite(seed) ? Math.floor(seed) : Math.floor(Math.random() * 999999),
      mode,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      dayTime: 0.22,
    };

    this.disposeWorldScene();
    this.meta = meta;
    this.targetDayTime = null;
    this.world = new WorldManager(meta.seed, this.scene, this.materials, this.atlas.tileUV);
    this.world.setFancyLeaves(this.settings.fancyLeaves);
    this.furnaces.clear();
    this.drops = [];

    const spawn = this.world.findSafeSpawn();
    this.world.updateStreaming(spawn.x, spawn.z, Math.min(3, this.settings.renderDistance), 64);

    // Build starter cozy timber cabin right ahead of spawn!
    const cabin = buildStarterCabin(this.world, spawn.x, spawn.y, spawn.z);
    this.torchPositions = cabin.torchPositions;
    this.furnaces.set(`${cabin.cabinX - 1},${cabin.cabinY},${cabin.cabinZ - 1}`, {
      key: `${cabin.cabinX - 1},${cabin.cabinY},${cabin.cabinZ - 1}`,
      input: null,
      fuel: { id: 201, count: 4 },
      output: null,
      burnTime: 600,
      burnTotal: 1600,
      cookTime: 0,
    });

    // Spawn friendly roaming sheep, pigs & chickens around the clearing
    this.mobs.spawnAround(spawn.x, spawn.z - 5, (x, y, z) => this.world!.getBlock(x, y, z), 10);

    this.physics = this.freshPhysics(spawn.x, spawn.y + 0.05, spawn.z + 1.2);
    this.spawnPoint = { x: spawn.x, y: spawn.y + 0.05, z: spawn.z + 1.2 };
    this.wasInWater = false;
    this.physics.yaw = 0; // faces straight toward the cozy cabin (-Z)!
    this.physics.pitch = 0.06;
    this.health = 20;
    this.hunger = 20;
    this.saturation = 5;
    this.selectedHotbar = 0;
    this.selectedSwitchSeq++;
    this.inventory = createEmptyInventory();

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
      this.inventory[0] = { id: BlockId.TORCH, count: 12 };
      this.inventory[1] = { id: BlockId.OAK_PLANKS, count: 16 };
      this.inventory[2] = { id: 220, count: 1, durability: 59 }; // wooden pickaxe
      this.inventory[3] = { id: 207, count: 4 }; // apples
    }

    this.updateHeldPreview();
    await this.saveCurrentWorld();
    this.setUiMode('playing');
    this.hooks.onToast(`Welcome to "${meta.name}"!`);
  }

  async loadAndPlayWorld(worldId: string): Promise<void> {
    this.audio.unlock();
    const data = await this.storage.loadWorldState(worldId);
    if (!data) {
      this.hooks.onToast('World not found');
      return;
    }

    this.disposePanoramaWorld();
    this.disposeWorldScene();
    this.meta = data.meta;
    this.targetDayTime = null;
    this.world = new WorldManager(data.meta.seed, this.scene, this.materials, this.atlas.tileUV);
    this.world.setFancyLeaves(this.settings.fancyLeaves);
    this.world.loadDeltas(data.deltas);

    this.furnaces.clear();
    for (const f of data.furnaces) this.furnaces.set(f.key, f);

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
      this.spawnPoint =
        data.player.spawnX !== undefined && data.player.spawnY !== undefined && data.player.spawnZ !== undefined
          ? { x: data.player.spawnX, y: data.player.spawnY, z: data.player.spawnZ }
          : null;
    } else {
      const spawn = this.world.findSafeSpawn();
      this.physics = this.freshPhysics(spawn.x, spawn.y, spawn.z);
      this.spawnPoint = { x: spawn.x, y: spawn.y, z: spawn.z };
    }
    this.wasInWater = false;

    this.world.updateStreaming(this.physics.x, this.physics.z, Math.min(3, this.settings.renderDistance), 64);
    this.mobs.spawnAround(this.physics.x, this.physics.z, (x, y, z) => this.world!.getBlock(x, y, z), 9);
    this.selectedSwitchSeq++;
    this.updateHeldPreview();
    this.setUiMode('playing');
  }

  async deleteWorld(worldId: string): Promise<void> {
    await this.storage.deleteWorld(worldId);
    const list = await this.storage.listWorlds();
    this.hooks.onWorldListReady(list);
    this.hooks.onToast('World deleted');
  }

  async exportWorld(worldId: string): Promise<string | null> { return this.storage.exportWorldJson(worldId); }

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
      x: this.physics.x, y: this.physics.y, z: this.physics.z,
      yaw: this.physics.yaw, pitch: this.physics.pitch,
      health: this.health, hunger: this.hunger, saturation: this.saturation,
      flying: this.physics.flying,
      selectedHotbar: this.selectedHotbar,
      inventory: this.inventory,
      spawnX: this.spawnPoint?.x,
      spawnY: this.spawnPoint?.y,
      spawnZ: this.spawnPoint?.z,
    };
    await this.storage.saveWorldState(this.meta, pState, this.world.exportDeltas(), Array.from(this.furnaces.values()));
  }

  async returnToTitle(): Promise<void> {
    await this.saveCurrentWorld();
    this.disposeWorldScene();
    this.meta = null;
    this.ensurePanoramaWorld();
    this.setUiMode('title');
    const worlds = await this.storage.listWorlds();
    this.hooks.onWorldListReady(worlds);
  }

  private disposeWorldScene(): void {
    this.world?.disposeAll();
    this.world = null;
    this.mobs.clear();
    this.torchPositions = [];
    for (const m of this.dropMeshes.values()) this.scene.remove(m);
    this.dropMeshes.clear();
    this.drops = [];
    this.selectionBox.visible = false;
    this.crackMesh.visible = false;
    this.heldGroup.visible = false;
  }

  setUiMode(mode: UIMode): void {
    this.uiMode = mode;
    this.input.setActive(mode === 'playing');
    this.heldGroup.visible = mode === 'playing' && this.world !== null;
    this.hooks.onModeChange(mode);
  }

  handleBackAction(): boolean {
    if (this.uiMode === 'dead') return true;
    if (this.uiMode === 'worlds') {
      this.setUiMode('title');
      return true;
    }
    if (this.uiMode === 'playing') {
      this.setUiMode('pause');
      void this.saveCurrentWorld();
      return true;
    }
    if (this.uiMode === 'inventory' || this.uiMode === 'crafting_table' || this.uiMode === 'furnace' || this.uiMode === 'creative' || this.uiMode === 'settings' || this.uiMode === 'pause') {
      this.activeFurnaceKey = null;
      this.setUiMode(this.world ? 'playing' : 'title');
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
    const next = ((index % 9) + 9) % 9;
    if (next !== this.selectedHotbar) {
      this.selectedHotbar = next;
      this.selectedSwitchSeq++;
    }
    this.updateHeldPreview();
  }

  cycleHotbar(delta: number): void { this.selectHotbar(this.selectedHotbar + delta); }

  toggleFlight(): void {
    if (this.meta?.mode !== 'creative') return;
    this.physics.flying = !this.physics.flying;
    this.physics.vy = 0;
    this.hooks.onToast(this.physics.flying ? 'Flight enabled' : 'Flight disabled');
  }

  respawn(): void {
    if (!this.world) return;
    const sp = this.spawnPoint ?? (() => {
      const s = this.world!.findSafeSpawn();
      return { x: s.x, y: s.y + 0.05, z: s.z + 1.2 };
    })();
    this.physics.x = sp.x; this.physics.y = sp.y; this.physics.z = sp.z;
    this.physics.vx = 0; this.physics.vy = 0; this.physics.vz = 0;
    this.health = 20; this.hunger = 20; this.air = 20; this.drownTimer = 0;
    this.deathReason = '';
    this.wasInWater = false;
    this.setUiMode('playing');
    this.hooks.onToast(this.spawnPoint ? 'Respawned at Bed / Cabin' : 'Respawned at home cabin');
  }

  giveCreativeItem(itemId: number): void {
    const def = getItemDef(itemId);
    this.inventory[this.selectedHotbar] = { id: itemId, count: def.maxStack, durability: def.maxDurability };
    this.selectedSwitchSeq++;
    this.audio.playClick();
    this.updateHeldPreview();
  }

  private updateHeldPreview(): void {
    while (this.heldGroup.children.length > 0) this.heldGroup.remove(this.heldGroup.children[0]);
    const slot = this.inventory[this.selectedHotbar];
    if (!slot) {
      this.heldBasePos.set(0.42, -0.31, -0.54);
      this.heldGroup.position.copy(this.heldBasePos);
      this.heldGroup.add(this.getArmGroup());
      return;
    }

    const def = getBlockDef(slot.id);
    if (slot.id < 200 && def.shape !== 'cross' && def.shape !== 'torch') {
      let geo = this.heldBlockGeoCache.get(slot.id);
      if (!geo) {
        geo = this.buildMiniBlockGeometry(slot.id, 0.22);
        this.heldBlockGeoCache.set(slot.id, geo);
      }
      const mesh = new THREE.Mesh(geo, this.heldBlockMat);
      mesh.rotation.set(0.28, -0.68, 0.08);
      this.heldBasePos.set(0.42, -0.3, -0.58);
      this.heldGroup.position.copy(this.heldBasePos);
      this.heldGroup.add(mesh);
    } else {
      const card = new THREE.Mesh(this.sharedCardGeo, this.getCardMat(slot.id));
      card.rotation.set(0.1, -0.45, -0.12);
      this.heldBasePos.set(0.4, -0.26, -0.54);
      this.heldGroup.position.copy(this.heldBasePos);
      this.heldGroup.add(card);
    }
  }

  private spawnDrop(itemId: number, count: number, wx: number, wy: number, wz: number): void {
    if (itemId <= 0 || count <= 0) return;
    for (const d of this.drops) {
      if (d.itemId === itemId && d.count < 64 && Math.hypot(d.x - wx, d.y - wy, d.z - wz) < 1.2) {
        const take = Math.min(count, 64 - d.count);
        d.count += take; count -= take;
        if (count <= 0) return;
      }
    }
    const id = this.nextDropId++;
    let mesh: THREE.Mesh;
    const def = getBlockDef(itemId);
    if (itemId < 200 && def.shape !== 'cross' && def.shape !== 'torch') {
      let geo = this.dropGeoCache.get(itemId);
      if (!geo) {
        geo = this.buildMiniBlockGeometry(itemId, 0.28);
        this.dropGeoCache.set(itemId, geo);
      }
      mesh = new THREE.Mesh(geo, this.heldBlockMat);
    } else {
      mesh = new THREE.Mesh(this.sharedCardGeo, this.getCardMat(itemId));
    }
    mesh.position.set(wx, wy, wz);
    this.scene.add(mesh);
    this.dropMeshes.set(id, mesh);
    this.drops.push({
      id, itemId, count,
      x: wx, y: wy, z: wz,
      vx: (Math.random() - 0.5) * 2.2, vy: 3.1, vz: (Math.random() - 0.5) * 2.2,
      age: 0, pickupDelay: 0.35, rotY: Math.random() * Math.PI * 2,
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
    if (this.meta?.mode === 'creative' || amount <= 0 || this.uiMode === 'dead') return;
    this.health = Math.max(0, this.health - amount);
    this.hurtFlash = 0.42;
    this.audio.playHit();
    if (this.health <= 0) {
      this.deathReason = source;
      this.setUiMode('dead');
    }
  }

  private getMeleeDamage(): number {
    const slot = this.inventory[this.selectedHotbar];
    if (!slot) return 2;
    const def = getItemDef(slot.id);
    if (def.toolCategory === 'sword') return 3 + (def.toolTier ?? 1) * 1.5; // 4.5..9
    if (def.toolCategory === 'axe') return 3 + (def.toolTier ?? 1);
    return 2;
  }

  private tryAttackMob(): boolean {
    if (!this.world || !this.meta || this.uiMode !== 'playing' || this.attackCooldown > 0) return false;
    const hit = this.targetMob;
    if (!hit) return false;
    if (this.target.hit && this.target.distance < hit.distance - 0.1) return false;

    this.attackCooldown = 0.28;
    this.swingTime = 0.2;
    const dmg = this.getMeleeDamage();
    const drops = this.mobs.damageMob(hit.id, dmg, this.physics.x, this.physics.z);
    this.audio.playHit();
    this.particles.spawnBurst(
      hit.x - 0.5, hit.y - 0.3, hit.z - 0.5,
      hit.kind === 'zombie' ? '#4f7c42' : hit.kind === 'cow' ? '#6d4c34' : '#e04f4f',
      7,
    );

    if (drops.length > 0) {
      for (const d of drops) {
        this.spawnDrop(d.itemId, d.count, d.x, d.y, d.z);
      }
      this.hooks.onToast(`Hunted ${hit.kind}!`);
    }
    if (this.meta.mode === 'survival') {
      const slot = this.inventory[this.selectedHotbar];
      if (slot && getItemDef(slot.id).maxDurability) {
        damageSelectedTool(this.inventory, this.selectedHotbar);
        this.updateHeldPreview();
      }
    }
    return true;
  }

  private tryPlaceOrInteract(): void {
    if (!this.world || !this.meta || this.uiMode !== 'playing') return;
    this.swingTime = 0.2;

    const slot = this.inventory[this.selectedHotbar];
    const itemDef = slot ? getItemDef(slot.id) : null;

    if (!this.target.hit) {
      if (slot && itemDef?.foodRestore && this.hunger < 20) this.eatSelected();
      return;
    }

    const hitDef = getBlockDef(this.target.blockId);
    if (hitDef.interactive && !this.physics.sneaking) {
      this.audio.playClick();
      if (hitDef.interactive === 'crafting_table') { this.setUiMode('crafting_table'); return; }
      if (hitDef.interactive === 'bed') {
        this.spawnPoint = { x: this.target.x + 0.5, y: this.target.y + 1.05, z: this.target.z + 0.5 };
        this.health = 20;
        const t = this.meta.dayTime;
        if (t > 0.45 && t < 0.98) {
          this.targetDayTime = PRESET_TIME.dawn;
          this.hooks.onToast('Slept until dawn! Health & spawn restored');
        } else {
          this.hooks.onToast('Respawn point set at Bed! Health restored');
        }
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

    if (slot && itemDef) {
      if (itemDef.foodRestore && this.hunger < 20) { this.eatSelected(); return; }
      if (!itemDef.isBlock) return;
    } else return;

    const tx = hitDef.replaceable ? this.target.x : this.target.x + this.target.nx;
    const ty = hitDef.replaceable ? this.target.y : this.target.y + this.target.ny;
    const tz = hitDef.replaceable ? this.target.z : this.target.z + this.target.nz;
    if (ty < 0 || ty >= 127) return;
    if (!isBlockReplaceable(this.world.getBlock(tx, ty, tz))) return;

    // Prevent torches & plants from ever stacking on each other or floating in mid-air!
    if (slot.id === BlockId.TORCH) {
      if (this.target.blockId === BlockId.TORCH) return;
      const belowId = this.world.getBlock(tx, ty - 1, tz);
      if (!isBlockSolid(belowId)) {
        this.hooks.onToast('Place torches on a solid block');
        return;
      }
    }
    if (slot.id === BlockId.SAPLING || slot.id === BlockId.FLOWER_RED || slot.id === BlockId.FLOWER_YELLOW || slot.id === BlockId.TALL_GRASS) {
      const belowId = this.world.getBlock(tx, ty - 1, tz);
      if (belowId !== BlockId.GRASS && belowId !== BlockId.DIRT && belowId !== BlockId.SNOW_GRASS) return;
    }

    const placeDef = getBlockDef(slot.id);
    if (placeDef.solid && blockIntersectsPlayer(tx, ty, tz, this.physics.x, this.physics.y, this.physics.z)) return;

    this.world.setBlockImmediate(tx, ty, tz, slot.id, true);
    if (slot.id === BlockId.TORCH) this.torchPositions.push([tx, ty, tz]);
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

    if (blockId === BlockId.TORCH) {
      this.torchPositions = this.torchPositions.filter(([tx, ty, tz]) => !(tx === x && ty === y && tz === z));
    }

    // Auto-pop unsupported torches, flowers, tall grass, and saplings sitting directly above this block
    const aboveId = this.world.getBlock(x, y + 1, z);
    if (
      aboveId === BlockId.TORCH ||
      aboveId === BlockId.TALL_GRASS ||
      aboveId === BlockId.FLOWER_RED ||
      aboveId === BlockId.FLOWER_YELLOW ||
      aboveId === BlockId.SAPLING
    ) {
      this.world.setBlockImmediate(x, y + 1, z, BlockId.AIR, true);
      if (aboveId === BlockId.TORCH) {
        this.torchPositions = this.torchPositions.filter(([tx, ty, tz]) => !(tx === x && ty === y + 1 && tz === z));
      }
      const aDef = getBlockDef(aboveId);
      if (aDef.dropItem > 0 && this.meta.mode === 'survival') {
        this.spawnDrop(aDef.dropItem, aDef.dropCount, x + 0.5, y + 1.4, z + 0.5);
      }
    }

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

    if (this.targetDayTime === null) {
      this.meta.dayTime = (this.meta.dayTime + LOGIC_DT / DAY_LENGTH_SECONDS) % 1;
    }

    for (const f of this.furnaces.values()) {
      tickFurnace(f, (lit) => {
        const [fx, fy, fz] = f.key.split(',').map(Number);
        const cur = this.world?.getBlock(fx, fy, fz);
        if (cur === BlockId.FURNACE || cur === BlockId.FURNACE_LIT) {
          this.world?.setBlockImmediate(fx, fy, fz, lit ? BlockId.FURNACE_LIT : BlockId.FURNACE, true);
        }
      });
    }

    if (this.physics.touchingCactus) {
      this.cactusCooldown -= LOGIC_DT;
      if (this.cactusCooldown <= 0) {
        this.applyDamage(1, 'pricked by cactus');
        this.cactusCooldown = 0.6;
      }
    } else this.cactusCooldown = 0;

    // Underwater drowning oxygen bubbles & void damage
    if (this.meta.mode === 'survival') {
      if (this.physics.headUnderwater) {
        this.drownTimer += LOGIC_DT;
        if (this.air > 0 && this.drownTimer >= 0.75) {
          this.drownTimer = 0;
          this.air = Math.max(0, this.air - 1);
        } else if (this.air === 0 && this.drownTimer >= 0.9) {
          this.drownTimer = 0;
          this.applyDamage(2, 'drowned');
        }
      } else {
        this.air = Math.min(20, this.air + 1);
        this.drownTimer = 0;
      }
      if (this.physics.y < -12) {
        this.applyDamage(4, 'fell out of the world');
      }
      if (this.hungerMoveAcc >= 14) {
        this.hungerMoveAcc = 0;
        if (this.saturation > 0) this.saturation = Math.max(0, this.saturation - 1);
        else this.hunger = Math.max(0, this.hunger - 1);
      }
      if (this.hunger >= 18 && this.health < 20 && Math.random() < 0.025) {
        this.health = Math.min(20, this.health + 1);
      } else if (this.hunger === 0 && this.health > 0 && Math.random() < 0.03) {
        this.applyDamage(1, 'starved');
      }
    }

    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.age += LOGIC_DT;
      d.pickupDelay = Math.max(0, d.pickupDelay - LOGIC_DT);
      d.rotY += LOGIC_DT * 2.2;
      if (d.age > 300) { this.removeDropAt(i); continue; }

      const dist = Math.hypot(this.physics.x - d.x, this.physics.y + 0.9 - d.y, this.physics.z - d.z);
      if (d.pickupDelay <= 0 && dist < 2.4) {
        const pull = 0.35;
        d.x += (this.physics.x - d.x) * pull;
        d.y += (this.physics.y + 0.9 - d.y) * pull;
        d.z += (this.physics.z - d.z) * pull;
        if (dist < 0.9) {
          const leftover = addItemToInventory(this.inventory, d.itemId, d.count);
          if (leftover < d.count) { this.audio.playPickup(); this.updateHeldPreview(); }
          if (leftover <= 0) { this.removeDropAt(i); continue; }
          else d.count = leftover;
        }
      } else {
        d.vy -= 14 * LOGIC_DT;
        const ny = d.y + d.vy * LOGIC_DT;
        if (getBlockDef(this.world.getBlock(Math.floor(d.x), Math.floor(ny - 0.15), Math.floor(d.z))).solid) {
          d.vy = 0; d.vx *= 0.72; d.vz *= 0.72;
        } else d.y = ny;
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
    if (m) { this.scene.remove(m); this.dropMeshes.delete(d.id); }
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

    // Periodic warm ember sparks from torches
    this.emberTimer += dt;
    if (this.emberTimer >= 0.35 && this.torchPositions.length > 0) {
      this.emberTimer = 0;
      const pick = this.torchPositions[Math.floor(Math.random() * this.torchPositions.length)];
      this.particles.spawnEmber(pick[0], pick[1], pick[2]);
    }

    if (this.world && this.meta) {
      // Smoothly sweep sun to selected time preset
      if (this.targetDayTime !== null) {
        let diff = this.targetDayTime - this.meta.dayTime;
        if (diff > 0.5) diff -= 1;
        if (diff < -0.5) diff += 1;
        if (Math.abs(diff) < 0.004) {
          this.meta.dayTime = this.targetDayTime;
          this.targetDayTime = null;
        } else {
          this.meta.dayTime = (this.meta.dayTime + diff * Math.min(1, dt * 4.2) + 1) % 1;
        }
      }

      if (this.uiMode === 'playing') {
        const look = this.input.consumeLookDelta();
        this.physics.yaw += look.dyaw;
        this.physics.pitch = InputManager.clampPitch(this.physics.pitch + look.dpitch);
        this.swayX = Math.max(-0.075, Math.min(0.075, this.swayX - look.dyaw * 0.14));
        this.swayY = Math.max(-0.075, Math.min(0.075, this.swayY + look.dpitch * 0.14));
        this.input.updateCombinedMovement();

        this.physicsAcc += dt;
        while (this.physicsAcc >= PHYSICS_DT) {
          stepPhysics(
            this.physics,
            {
              forward: this.input.forward, strafe: this.input.strafe,
              jumpHeld: this.input.jumpHeld, jumpPressed: this.input.consumeJumpPressed(),
              sneak: this.input.sneak, sprint: this.input.sprint, flyDown: this.input.flyDown,
              autoJump: this.settings.autoJump,
            },
            PHYSICS_DT,
            {
              getBlock: (wx, wy, wz) => this.world!.getBlock(wx, wy, wz),
              onLand: (fallDist) => {
                if (fallDist > 0.8) this.landDip = Math.min(0.16, fallDist * 0.045);
                if (fallDist > 3.5) this.applyDamage(Math.floor(fallDist - 3), 'fall');
                if (fallDist > 1.2) {
                  const below = this.world!.getBlock(Math.floor(this.physics.x), Math.floor(this.physics.y - 0.2), Math.floor(this.physics.z));
                  this.audio.playStep(getBlockDef(below).sound);
                }
              },
            },
          );
          this.physicsAcc -= PHYSICS_DT;
        }

        // Dynamic water splash on diving/landing into water
        if (!this.wasInWater && this.physics.inWater && this.physics.vy < -2.0) {
          this.particles.spawnSplash(this.physics.x, this.physics.y + 0.15, this.physics.z);
          this.audio.playBreak('water');
        }
        this.wasInWater = this.physics.inWater;

        const hSpd = Math.hypot(this.physics.vx, this.physics.vz);
        if (this.physics.onGround && !this.physics.flying && hSpd > 0.6) {
          this.stepDistAcc += hSpd * dt;
          this.hungerMoveAcc += hSpd * dt * (this.physics.sprinting ? 1.8 : 0.7);
          if (this.stepDistAcc >= (this.physics.sprinting ? 1.75 : 2.15)) {
            this.stepDistAcc = 0;
            const below = this.world.getBlock(Math.floor(this.physics.x), Math.floor(this.physics.y - 0.2), Math.floor(this.physics.z));
            this.audio.playStep(getBlockDef(below).sound);
          }
          if (this.physics.sprinting && hSpd > 3.2) {
            this.dustTimer += dt;
            if (this.dustTimer >= 0.14) {
              this.dustTimer = 0;
              this.particles.spawnDust(this.physics.x, this.physics.y + 0.05, this.physics.z);
            }
          }
        } else {
          this.dustTimer = 0;
        }

        this.logicAcc += dt;
        while (this.logicAcc >= LOGIC_DT) {
          this.stepLogicTick();
          this.logicAcc -= LOGIC_DT;
        }

        this.autoSaveTimer += dt * 1000;
        if (this.autoSaveTimer >= AUTOSAVE_INTERVAL_MS) {
          this.autoSaveTimer = 0;
          void this.saveCurrentWorld();
        }
      }

      const swayDecay = Math.exp(-dt * 10);
      this.swayX *= swayDecay;
      this.swayY *= swayDecay;
      this.landDip *= Math.max(0, 1 - dt * 12);
      const bobY = Math.sin(this.physics.bobPhase) * 0.045;
      const bobX = Math.cos(this.physics.bobPhase * 0.5) * 0.025;
      this.camera.position.set(
        this.physics.x + bobX,
        this.physics.y + this.physics.eyeHeight + bobY - this.landDip,
        this.physics.z,
      );
      this.camera.rotation.y = this.physics.yaw;
      this.camera.rotation.x = this.physics.pitch;
      const targetFov = this.physics.sprinting ? FOV_SPRINT : FOV_BASE;
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, 10 * dt);
        this.camera.updateProjectionMatrix();
      }

      if (this.swingTime > 0) {
        this.swingTime = Math.max(0, this.swingTime - dt);
        const s = Math.sin((this.swingTime / 0.2) * Math.PI);
        this.heldGroup.rotation.set(-s * 0.55, s * 0.25, -s * 0.25 + this.swayX * 0.7);
        this.heldGroup.position.set(
          this.heldBasePos.x - s * 0.06 + this.swayX,
          this.heldBasePos.y - s * 0.08 + this.swayY,
          this.heldBasePos.z - s * 0.04,
        );
      } else {
        this.heldGroup.rotation.set(this.swayY * 0.4, this.swayX * 0.35, this.swayX * 0.5);
        this.heldGroup.position.set(
          this.heldBasePos.x + bobX * 0.5 + this.swayX,
          this.heldBasePos.y + bobY * 0.35 - this.landDip * 0.25 + this.swayY,
          this.heldBasePos.z,
        );
      }

      this.camera.getWorldDirection(this.cachedLookDir);
      this.target = raycastVoxel(
        this.camera.position.x, this.camera.position.y, this.camera.position.z,
        this.cachedLookDir.x, this.cachedLookDir.y, this.cachedLookDir.z,
        (wx, wy, wz) => this.world!.getBlock(wx, wy, wz),
        MAX_REACH,
      );
      this.targetMob = this.mobs.raycastMob(
        this.camera.position.x, this.camera.position.y, this.camera.position.z,
        this.cachedLookDir.x, this.cachedLookDir.y, this.cachedLookDir.z,
        MAX_REACH,
      );
      const mobCloser = this.targetMob !== null && (!this.target.hit || this.targetMob.distance <= this.target.distance);

      this.selectionBox.visible = this.target.hit && !mobCloser && this.uiMode === 'playing';
      if (this.selectionBox.visible) {
        this.selectionBox.position.set(this.target.x + 0.5, this.target.y + 0.5, this.target.z + 0.5);
      }

      this.breakCooldown = Math.max(0, this.breakCooldown - dt);
      this.attackCooldown = Math.max(0, this.attackCooldown - dt);
      this.placeCooldown = Math.max(0, this.placeCooldown - dt);
      this.hurtFlash = Math.max(0, this.hurtFlash - dt);

      if (this.uiMode === 'playing' && this.input.breaking && this.target.hit && !mobCloser) {
        const key = `${this.target.x},${this.target.y},${this.target.z}`;
        if (key !== this.breakTargetKey) { this.breakTargetKey = key; this.breakProgress = 0; }
        if (this.breakCooldown <= 0) {
          const reqTime = this.getBreakTimeSeconds(this.target.blockId);
          if (reqTime === 0) this.breakTargetBlock();
          else if (Number.isFinite(reqTime)) {
            this.breakProgress += dt / reqTime;
            this.swingTime = Math.max(this.swingTime, 0.14);
            if (this.breakProgress >= 1) this.breakTargetBlock();
          }
        }
      } else { this.breakProgress = 0; this.breakTargetKey = ''; }

      if (this.uiMode === 'playing' && this.input.placingHeld && this.placeCooldown <= 0) this.tryPlaceOrInteract();

      if (this.target.hit && !mobCloser && this.breakProgress > 0.02) {
        const stage = Math.min(9, Math.floor(this.breakProgress * 10));
        this.crackMat.map = this.atlas.crackTextures[stage];
        this.crackMat.needsUpdate = true;
        this.crackMesh.position.set(this.target.x + 0.5, this.target.y + 0.5, this.target.z + 0.5);
        this.crackMesh.visible = true;
      } else this.crackMesh.visible = false;

      // Smoother frame pacing & lower GC spikes on mobile: stream up to 2 chunks/frame
      const chunksLoaded = this.world.updateStreaming(this.physics.x, this.physics.z, this.settings.renderDistance, 2);
      const skyState = this.sky.update(
        this.meta.dayTime, this.physics.x, this.physics.y, this.physics.z, dt,
        this.physics.headUnderwater, this.particles.raining,
      );
      const rainDim = this.particles.raining && !this.physics.headUnderwater ? 0.72 : 1.0;
      if (this.particles.raining && !this.physics.headUnderwater) {
        this.mixedBgColor.copy(skyState.skyColorSrgb).lerp(this.rainSkyScratch, 0.48);
        this.mixedFogColor.copy(skyState.fogColorLinear).lerp(this.rainFogScratch, 0.48);
        this.mixedSkyTint.copy(skyState.skyTint).lerp(this.rainSkyScratch, 0.42);
      } else {
        this.mixedBgColor.copy(skyState.skyColorSrgb);
        this.mixedFogColor.copy(skyState.fogColorLinear);
        this.mixedSkyTint.copy(skyState.skyTint);
      }
      (this.scene.background as THREE.Color).copy(this.mixedBgColor);
      const maxDistBlocks = this.settings.renderDistance * 16;
      this.materials.updateUniforms({
        skyLevel: skyState.skyLevel * rainDim,
        skyColor: this.mixedSkyTint,
        fogColor: this.mixedFogColor,
        sunDir: skyState.sunDir,
        sunColor: skyState.sunColor,
        ambientColor: skyState.ambientColor,
        sunsetFactor: this.particles.raining ? skyState.sunsetFactor * 0.35 : skyState.sunsetFactor,
        fogNear: maxDistBlocks * (this.particles.raining ? 0.34 : 0.52),
        fogFar: maxDistBlocks * (this.particles.raining ? 0.82 : 0.96),
        fogDensity: this.particles.raining ? 0.13 : 0.095,
        underwater: this.physics.headUnderwater,
        time: this.timeElapsed,
        fancyLeaves: this.settings.fancyLeaves,
        shadersEnabled: this.settings.shadersEnabled,
      });

      this.mobs.update(
        dt, skyState.sunDir, skyState.sunColor, skyState.ambientColor, skyState.skyLevel * rainDim, skyState.daylight,
        this.meta.mode === 'survival' && this.uiMode === 'playing',
        this.physics.x, this.physics.y, this.physics.z,
        (x, y, z) => this.world!.getBlock(x, y, z),
        (dmg, source, kx, kz) => {
          this.physics.vx += kx;
          this.physics.vz += kz;
          this.applyDamage(dmg, source);
        },
      );
      this.particles.update(dt, this.physics.x, this.physics.y, this.physics.z, skyState.daylight);

      this.hudEmitTimer += dt;
      if (this.hudEmitTimer >= 0.05) {
        this.hudEmitTimer = 0;
        const bx = Math.floor(this.physics.x);
        const by = Math.floor(this.physics.y);
        const bz = Math.floor(this.physics.z);
        const selSlot = this.inventory[this.selectedHotbar];
        let targetLabel = '';
        if (mobCloser && this.targetMob) {
          const cap = this.targetMob.kind[0].toUpperCase() + this.targetMob.kind.slice(1);
          targetLabel = this.targetMob.kind === 'zombie' ? `${cap} · Click/Tap to Fight` : `${cap} · Click/Tap to Hunt`;
        } else if (this.target.hit) {
          const tDef = getBlockDef(this.target.blockId);
          targetLabel = `${tDef.name}${tDef.interactive ? ' · Right-Click/Tap' : ''}`;
        }
        const compassDirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
        const deg = (((-this.physics.yaw * 180) / Math.PI) % 360 + 360) % 360;
        const compass = compassDirs[Math.round(deg / 45) % 8];
        const perfMem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
        const heapMB = perfMem ? perfMem.usedJSHeapSize / (1024 * 1024) : null;

        this.hooks.onHudUpdate({
          fps: this.currentFps,
          x: this.physics.x, y: this.physics.y, z: this.physics.z,
          biome: this.world.generator.getBiome(bx, bz),
          chunksLoaded,
          dayTime: this.meta.dayTime,
          skyLight: this.world.getSkyLight(bx, by + 1, bz),
          blockLight: this.world.getBlockLight(bx, by + 1, bz),
          health: this.health, hunger: this.hunger,
          air: this.air,
          deathReason: this.deathReason,
          flying: this.physics.flying, sneaking: this.physics.sneaking, sprinting: this.physics.sprinting,
          underwater: this.physics.headUnderwater,
          shadersEnabled: this.settings.shadersEnabled,
          mode: this.meta.mode,
          selectedHotbar: this.selectedHotbar,
          selectedItemName: selSlot ? getItemDef(selSlot.id).name : '',
          selectedSwitchSeq: this.selectedSwitchSeq,
          inventory: this.inventory,
          target: this.target,
          targetLabel,
          breakProgress: this.breakProgress,
          breakRing: { ...this.input.breakRing },
          hurtFlash: this.hurtFlash,
          compass,
          raining: this.particles.raining,
          gpuGeometries: this.renderer.info.memory.geometries,
          gpuTextures: this.renderer.info.memory.textures,
          heapMB,
        });
      }
    } else {
      // Dramatic golden-hour live panorama circling starter cabin & roaming sheep/pigs/chickens/cows!
      this.ensurePanoramaWorld();
      const angle = this.timeElapsed * 0.1 + 0.65;
      const radius = 17;
      const cx = this.panoramaCenter.x;
      const cy = this.panoramaCenter.y;
      const cz = this.panoramaCenter.z;
      this.camera.position.set(
        cx + Math.cos(angle) * radius,
        cy + 4.5 + Math.sin(this.timeElapsed * 0.2) * 1.1,
        cz + Math.sin(angle) * radius,
      );
      this.camera.lookAt(cx, cy - 2.5, cz);
      const skyState = this.sky.update(this.panoramaTime, this.camera.position.x, this.camera.position.y, this.camera.position.z, dt, false);
      (this.scene.background as THREE.Color).copy(skyState.skyColorSrgb);
      this.materials.updateUniforms({
        skyLevel: skyState.skyLevel,
        skyColor: skyState.skyTint,
        fogColor: skyState.fogColorLinear,
        sunDir: skyState.sunDir,
        sunColor: skyState.sunColor,
        ambientColor: skyState.ambientColor,
        sunsetFactor: skyState.sunsetFactor,
        fogNear: 28,
        fogFar: 56,
        fogDensity: 0.05,
        underwater: false,
        time: this.timeElapsed,
        fancyLeaves: true,
        shadersEnabled: this.settings.shadersEnabled,
      });
      this.mobs.update(
        dt, skyState.sunDir, skyState.sunColor, skyState.ambientColor, skyState.skyLevel, skyState.daylight,
        false, cx, cy, cz,
        (x, y, z) => this.panoramaWorld!.getBlock(x, y, z),
        () => {},
      );
      this.particles.update(dt, cx, cy, cz, skyState.daylight);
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
    this.disposePanoramaWorld();
    this.disposeWorldScene();
    this.mobs.dispose();
    this.particles.dispose();
    this.sharedCardGeo.dispose();
    for (const g of this.heldBlockGeoCache.values()) g.dispose();
    for (const g of this.dropGeoCache.values()) g.dispose();
    for (const t of this.iconTexCache.values()) t.dispose();
    for (const m of this.cardMatCache.values()) m.dispose();
    for (const d of this.sharedArmDisposables) d.dispose();
    this.heldBlockMat.dispose();
    this.selectionBox.geometry.dispose();
    (this.selectionBox.material as THREE.Material).dispose();
    this.crackMesh.geometry.dispose();
    this.crackMat.dispose();
    this.heldBlockGeoCache.clear();
    this.dropGeoCache.clear();
    this.iconTexCache.clear();
    this.cardMatCache.clear();
    this.sharedArmDisposables = [];
    this.renderer.dispose();
  }

  getChunkCoords(): [number, number] { return [chunkCoord(this.physics.x), chunkCoord(this.physics.z)]; }
}
