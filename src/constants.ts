// World dimensions & chunk coordinates
export const CHUNK_SIZE = 16;
export const CHUNK_SHIFT = 4;
export const CHUNK_MASK = 15;
export const WORLD_HEIGHT = 128;
export const CHUNK_VOLUME = CHUNK_SIZE * WORLD_HEIGHT * CHUNK_SIZE; // 32768
export const SEA_LEVEL = 62;

// Mandatory negative-safe chunk math
export const chunkCoord = (w: number): number => Math.floor(w / CHUNK_SIZE);
export const localCoord = (w: number): number => ((Math.floor(w) % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
export const blockIndex = (lx: number, y: number, lz: number): number =>
  lx + (lz << 4) + (y << 8);
export const chunkKey = (cx: number, cz: number): string => `${cx},${cz}`;

// Simulation clocks
export const LOGIC_TPS = 20;
export const LOGIC_DT = 1 / LOGIC_TPS; // 50ms per tick
export const PHYSICS_HZ = 60;
export const PHYSICS_DT = 1 / PHYSICS_HZ;
export const MAX_FRAME_DT = 0.05;
export const DAY_LENGTH_SECONDS = 20 * 60; // 20-minute day/night cycle (1200s)

// Player hitbox & camera
export const PLAYER_WIDTH = 0.6;
export const PLAYER_HALF_WIDTH = PLAYER_WIDTH / 2;
export const PLAYER_HEIGHT = 1.8;
export const EYE_HEIGHT_STANDING = 1.62;
export const EYE_HEIGHT_SNEAKING = 1.27;
export const COLLISION_EPSILON = 0.0001;

// Movement & feel
export const WALK_SPEED = 4.317;
export const SPRINT_SPEED = 5.612;
export const SNEAK_SPEED = 1.3;
export const SWIM_SPEED = 2.8;
export const FLY_SPEED = 10.5;
export const FLY_SPRINT_SPEED = 18.0;
export const GRAVITY = 28.0;
export const JUMP_VELOCITY = 8.95; // ~1.25 blocks height
export const WATER_GRAVITY = 8.5;
export const WATER_BUOYANCY_ACCEL = 22.0;
export const COYOTE_TIME = 0.1;
export const JUMP_BUFFER_TIME = 0.1;
export const FOV_BASE = 75;
export const FOV_SPRINT = 85;
export const MAX_PITCH_RAD = (89.5 * Math.PI) / 180;

// Interaction
export const MAX_REACH = 5.0;
export const CREATIVE_BREAK_COOLDOWN = 0.15;
export const PLACE_COOLDOWN = 0.2;
export const TAP_MAX_DURATION_MS = 180;
export const TAP_MAX_MOVE_PX = 10;
export const HOLD_BREAK_DELAY_MS = 220;
export const SELECTION_BOX_SCALE = 1.003;

// Texture Atlas
export const TILE_SIZE = 16;
export const ATLAS_TILES_PER_ROW = 16;
export const ATLAS_SIZE = TILE_SIZE * ATLAS_TILES_PER_ROW; // 256
export const ATLAS_UV_INSET = 0.25 / ATLAS_SIZE;

// Directional face shading multipliers (spec exact)
export const FACE_SHADE = {
  TOP: 1.0,
  Z: 0.86,
  X: 0.78,
  BOTTOM: 0.55,
} as const;

// Ambient Occlusion curve (index = ao 0..3)
export const AO_CURVE = [0.46, 0.68, 0.85, 1.0] as const;

// Water geometry
export const WATER_TOP_HEIGHT = 0.875;

// Persistence
export const AUTOSAVE_INTERVAL_MS = 30000;
