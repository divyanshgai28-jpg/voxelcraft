export type GameMode = 'survival' | 'creative';
export type BiomeType = 'plains' | 'forest' | 'desert' | 'mountains';

export interface InventorySlot {
  id: number;
  count: number;
  durability?: number;
}

export interface FurnaceState {
  key: string; // "wx,wy,wz"
  input: InventorySlot | null;
  fuel: InventorySlot | null;
  output: InventorySlot | null;
  burnTime: number; // ticks remaining in current fuel
  burnTotal: number; // total ticks of current fuel
  cookTime: number; // ticks progressed toward 200 (10s)
}

export interface ChestState {
  key: string; // "wx,wy,wz"
  slots: (InventorySlot | null)[]; // 27 slots
}

export interface GameSettings {
  renderDistance: number; // 2..8
  sensitivity: number; // 0.4..2.5
  autoJump: boolean;
  fancyLeaves: boolean;
  pixelRatioCap: number; // 1.0 | 1.25 | 1.5 | 2.0
  volume: number; // 0..1
  showTouchControls: boolean;
  showF3: boolean;
  invertY: boolean;
  shadersEnabled: boolean;
  fov: number; // 60..100
  viewBobbing: boolean;
  showMinimap: boolean;
  showClouds: boolean;
}

const isTouchDevice =
  typeof window !== 'undefined' &&
  ('ontouchstart' in window || navigator.maxTouchPoints > 0);

export const DEFAULT_SETTINGS: GameSettings = {
  renderDistance: isTouchDevice ? 4 : 5,
  sensitivity: 1.0,
  autoJump: true,
  fancyLeaves: true,
  pixelRatioCap: isTouchDevice ? 1.25 : 1.5,
  volume: 0.7,
  showTouchControls: isTouchDevice,
  showF3: false,
  invertY: false,
  shadersEnabled: true,
  fov: 75,
  viewBobbing: true,
  showMinimap: true,
  showClouds: true,
};

export interface PlayerSaveState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  health: number;
  hunger: number;
  saturation: number;
  flying: boolean;
  selectedHotbar: number;
  inventory: (InventorySlot | null)[]; // 36 slots: 0-8 hotbar, 9-35 bag
  spawnX?: number;
  spawnY?: number;
  spawnZ?: number;
  armor?: (InventorySlot | null)[]; // 4 slots: helmet, chest, legs, boots
  xp?: number;
  level?: number;
  achievements?: string[];
}

export interface WorldMetadata {
  id: string;
  name: string;
  seed: number;
  mode: GameMode;
  createdAt: number;
  updatedAt: number;
  dayTime: number; // 0..1 fraction of day cycle (0.25 = noon)
}

export interface ChunkDeltaEntry {
  worldId: string;
  key: string; // "cx,cz"
  edits: [number, number][]; // sparse [localIdx, blockId]
}

export interface WorldExportPayload {
  format: 'voxelcraft-world-v1';
  meta: WorldMetadata;
  player: PlayerSaveState;
  chunks: { key: string; edits: [number, number][] }[];
  furnaces: FurnaceState[];
  chests?: ChestState[];
}

export interface RaycastHit {
  hit: boolean;
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  distance: number;
  blockId: number;
}

export interface DroppedItemEntity {
  id: number;
  itemId: number;
  count: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number; // seconds
  pickupDelay: number; // seconds
  rotY: number;
}

export type UIMode =
  | 'title'
  | 'worlds'
  | 'playing'
  | 'pause'
  | 'inventory'
  | 'crafting_table'
  | 'furnace'
  | 'chest'
  | 'creative'
  | 'settings'
  | 'goals'
  | 'dead';
