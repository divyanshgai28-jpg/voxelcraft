import { BlockId, isBlockSolid } from '../blocks/blockRegistry';
import {
  COLLISION_EPSILON,
  COYOTE_TIME,
  FLY_SPEED,
  FLY_SPRINT_SPEED,
  GRAVITY,
  JUMP_BUFFER_TIME,
  JUMP_VELOCITY,
  PLAYER_HALF_WIDTH,
  PLAYER_HEIGHT,
  SNEAK_SPEED,
  SPRINT_SPEED,
  SWIM_SPEED,
  WALK_SPEED,
  WATER_BUOYANCY_ACCEL,
  WATER_GRAVITY,
} from '../constants';

export interface PhysicsState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  onGround: boolean;
  inWater: boolean;
  inLava?: boolean;
  onLadder?: boolean;
  headUnderwater: boolean;
  touchingCactus: boolean;
  sneaking: boolean;
  sprinting: boolean;
  flying: boolean;
  coyoteTimer: number;
  jumpBufferTimer: number;
  fallStartY: number | null;
  eyeHeight: number;
  bobPhase: number;
}

export interface MoveInput {
  forward: number; // -1..1
  strafe: number; // -1..1
  jumpHeld: boolean;
  jumpPressed: boolean;
  sneak: boolean;
  sprint: boolean;
  flyDown: boolean;
  autoJump: boolean;
}

export interface PhysicsCallbacks {
  getBlock(wx: number, wy: number, wz: number): number;
  onLand(fallDistance: number): void;
}

function blockTopHeight(id: number): number {
  if (id === BlockId.OAK_SLAB || id === BlockId.COBBLE_SLAB) return 0.5;
  if (id === BlockId.BED) return 0.5625;
  if (id === BlockId.CHEST) return 0.875;
  return 1.0;
}

/** Check if player's 0.6x1.8x0.6 hitbox intersects any solid voxel (shape-aware for slabs/beds/chests!) */
export function collidesAt(
  x: number,
  y: number,
  z: number,
  getBlock: (wx: number, wy: number, wz: number) => number,
): boolean {
  const minX = Math.floor(x - PLAYER_HALF_WIDTH);
  const maxX = Math.floor(x + PLAYER_HALF_WIDTH - COLLISION_EPSILON);
  const minY = Math.floor(y);
  const maxY = Math.floor(y + PLAYER_HEIGHT - COLLISION_EPSILON);
  const minZ = Math.floor(z - PLAYER_HALF_WIDTH);
  const maxZ = Math.floor(z + PLAYER_HALF_WIDTH - COLLISION_EPSILON);

  for (let by = minY; by <= maxY; by++) {
    for (let bz = minZ; bz <= maxZ; bz++) {
      for (let bx = minX; bx <= maxX; bx++) {
        const id = getBlock(bx, by, bz);
        if (
          id === BlockId.AIR ||
          id === BlockId.WATER ||
          id === BlockId.LAVA ||
          id === BlockId.TORCH ||
          id === BlockId.LADDER ||
          id === BlockId.OAK_DOOR_OPEN ||
          id === BlockId.TALL_GRASS ||
          id === BlockId.FLOWER_RED ||
          id === BlockId.FLOWER_YELLOW ||
          id === BlockId.SAPLING ||
          id === BlockId.WHEAT_1 ||
          id === BlockId.WHEAT_2 ||
          id === BlockId.WHEAT_3
        ) continue;
        const top = by + blockTopHeight(id);
        if (y < top - COLLISION_EPSILON && y + PLAYER_HEIGHT > by + COLLISION_EPSILON) {
          return true;
        }
      }
    }
  }
  return false;
}

/** Anti-suffocation check: does a 1x1x1 block at (bx,by,bz) overlap the player's hitbox? */
export function blockIntersectsPlayer(bx: number, by: number, bz: number, px: number, py: number, pz: number): boolean {
  const pMinX = px - PLAYER_HALF_WIDTH + COLLISION_EPSILON;
  const pMaxX = px + PLAYER_HALF_WIDTH - COLLISION_EPSILON;
  const pMinY = py + COLLISION_EPSILON;
  const pMaxY = py + PLAYER_HEIGHT - COLLISION_EPSILON;
  const pMinZ = pz - PLAYER_HALF_WIDTH + COLLISION_EPSILON;
  const pMaxZ = pz + PLAYER_HALF_WIDTH - COLLISION_EPSILON;

  return (
    bx < pMaxX && bx + 1 > pMinX &&
    by < pMaxY && by + 1 > pMinY &&
    bz < pMaxZ && bz + 1 > pMinZ
  );
}

/** Check if player has any solid ground support directly underneath their footprint */
function hasGroundSupport(
  x: number,
  y: number,
  z: number,
  getBlock: (wx: number, wy: number, wz: number) => number,
): boolean {
  const checkY = Math.floor(y - 0.08);
  const minX = Math.floor(x - PLAYER_HALF_WIDTH);
  const maxX = Math.floor(x + PLAYER_HALF_WIDTH - COLLISION_EPSILON);
  const minZ = Math.floor(z - PLAYER_HALF_WIDTH);
  const maxZ = Math.floor(z + PLAYER_HALF_WIDTH - COLLISION_EPSILON);
  for (let bz = minZ; bz <= maxZ; bz++) {
    for (let bx = minX; bx <= maxX; bx++) {
      if (isBlockSolid(getBlock(bx, checkY, bz))) return true;
    }
  }
  return false;
}

/**
 * Fixed-step 60 Hz player physics:
 * - Separate-axis AABB collision: Y -> X -> Z with 0.0001 epsilon
 * - Shape-aware height for slabs (0.5), beds (0.5625), and chests (0.875)
 * - Ladder climbing, Lava buoyancy/sensor, Sneak edge-clamping, Coyote/Buffer, Auto-jump, Flight
 */
export function stepPhysics(p: PhysicsState, input: MoveInput, dt: number, cb: PhysicsCallbacks): void {
  const getBlock = cb.getBlock;

  // Water, lava, ladder & cactus sensors
  const feetBlock = getBlock(Math.floor(p.x), Math.floor(p.y + 0.15), Math.floor(p.z));
  const waistBlock = getBlock(Math.floor(p.x), Math.floor(p.y + 0.9), Math.floor(p.z));
  p.inWater = feetBlock === BlockId.WATER || waistBlock === BlockId.WATER;
  p.inLava = feetBlock === BlockId.LAVA || waistBlock === BlockId.LAVA;
  p.onLadder = feetBlock === BlockId.LADDER || waistBlock === BlockId.LADDER;
  p.headUnderwater = getBlock(Math.floor(p.x), Math.floor(p.y + p.eyeHeight), Math.floor(p.z)) === BlockId.WATER;

  p.touchingCactus = false;
  const eps = 0.04;
  for (const ox of [-PLAYER_HALF_WIDTH - eps, PLAYER_HALF_WIDTH + eps]) {
    for (const oz of [-PLAYER_HALF_WIDTH - eps, PLAYER_HALF_WIDTH + eps]) {
      if (getBlock(Math.floor(p.x + ox), Math.floor(p.y + 0.5), Math.floor(p.z + oz)) === BlockId.CACTUS) {
        p.touchingCactus = true;
      }
    }
  }

  p.sneaking = input.sneak && !p.flying;
  const movingForward = input.forward > 0.15;
  p.sprinting = input.sprint && movingForward && !p.sneaking;

  // Compute desired horizontal direction from camera yaw
  const sinY = Math.sin(p.yaw);
  const cosY = Math.cos(p.yaw);
  let dirX = -sinY * input.forward + cosY * input.strafe;
  let dirZ = -cosY * input.forward - sinY * input.strafe;
  const dirLen = Math.hypot(dirX, dirZ);
  if (dirLen > 1) {
    dirX /= dirLen;
    dirZ /= dirLen;
  }

  const speed = p.flying
    ? (p.sprinting ? FLY_SPRINT_SPEED : FLY_SPEED)
    : p.inLava
      ? SWIM_SPEED * 0.65
      : p.inWater
        ? SWIM_SPEED
        : p.sneaking
          ? SNEAK_SPEED
          : p.sprinting
            ? SPRINT_SPEED
            : WALK_SPEED;

  const targetVx = dirX * speed;
  const targetVz = dirZ * speed;
  const accel = p.onGround || p.flying ? 18 : p.inWater || p.inLava ? 8 : 6.5;
  const blend = Math.min(1, accel * dt);
  p.vx += (targetVx - p.vx) * blend;
  p.vz += (targetVz - p.vz) * blend;

  // Coyote time & jump buffer
  if (p.onGround) {
    p.coyoteTimer = COYOTE_TIME;
  } else {
    p.coyoteTimer = Math.max(0, p.coyoteTimer - dt);
  }
  if (input.jumpPressed) {
    p.jumpBufferTimer = JUMP_BUFFER_TIME;
  } else {
    p.jumpBufferTimer = Math.max(0, p.jumpBufferTimer - dt);
  }

  // Vertical motion
  if (p.flying) {
    let vy = 0;
    if (input.jumpHeld) vy += 8.5;
    if (input.flyDown || input.sneak) vy -= 8.5;
    p.vy += (vy - p.vy) * Math.min(1, 14 * dt);
    p.fallStartY = null;
  } else if (p.onLadder) {
    if (input.jumpHeld || input.forward > 0.25) p.vy = 3.6;
    else if (input.sneak) p.vy = 0;
    else p.vy = -1.6;
    p.fallStartY = null;
  } else if (p.inWater || p.inLava) {
    p.vy -= (p.inLava ? WATER_GRAVITY * 0.65 : WATER_GRAVITY) * dt;
    if (input.jumpHeld) {
      p.vy += WATER_BUOYANCY_ACCEL * dt;
    }
    p.vy = Math.max(p.inLava ? -3.0 : -5.5, Math.min(4.8, p.vy));
    p.fallStartY = null;
  } else {
    if (p.jumpBufferTimer > 0 && p.coyoteTimer > 0) {
      p.vy = JUMP_VELOCITY;
      p.onGround = false;
      p.coyoteTimer = 0;
      p.jumpBufferTimer = 0;
      p.fallStartY = p.y;
    }
    p.vy -= GRAVITY * dt;
    p.vy = Math.max(-48, p.vy);
  }

  // Track fall apex
  if (!p.onGround && !p.flying && !p.inWater && !p.inLava && !p.onLadder) {
    if (p.fallStartY === null || p.y > p.fallStartY) p.fallStartY = p.y;
  }

  // Separate-axis collision resolution: Y -> X -> Z
  const wasOnGround = p.onGround;
  p.onGround = false;

  // 1) Resolve Y axis
  const dy = p.vy * dt;
  const nextY = p.y + dy;
  if (collidesAt(p.x, nextY, p.z, getBlock)) {
    if (p.vy < 0) {
      const floorY = Math.floor(nextY);
      const centerId = getBlock(Math.floor(p.x), floorY, Math.floor(p.z));
      const supportH = isBlockSolid(centerId) ? blockTopHeight(centerId) : 1.0;
      p.y = floorY + supportH + COLLISION_EPSILON;
      p.onGround = true;
      if (!wasOnGround && p.fallStartY !== null) {
        cb.onLand(p.fallStartY - p.y);
      }
      p.fallStartY = null;
    } else if (p.vy > 0) {
      const ceilY = Math.floor(nextY + PLAYER_HEIGHT - COLLISION_EPSILON);
      p.y = ceilY - PLAYER_HEIGHT - COLLISION_EPSILON;
    }
    p.vy = 0;
  } else {
    p.y = nextY;
  }

  // Prevent falling into void below Y = -20
  if (p.y < -20) {
    p.y = -20;
    p.vy = 0;
  }

  // 2) Resolve X axis with sneak edge-clamp
  const dx = p.vx * dt;
  if (dx !== 0) {
    const nextX = p.x + dx;
    if (collidesAt(nextX, p.y, p.z, getBlock)) {
      if (input.autoJump && p.onGround && dirLen > 0.3 && !p.sneaking && !collidesAt(nextX, p.y + 1.05, p.z, getBlock)) {
        p.vy = JUMP_VELOCITY;
        p.onGround = false;
      } else {
        p.vx = 0;
      }
    } else if (p.sneaking && p.onGround && !hasGroundSupport(nextX, p.y, p.z, getBlock)) {
      // Sneak edge clamping: prevent stepping off ledges!
      p.vx = 0;
    } else {
      p.x = nextX;
    }
  }

  // 3) Resolve Z axis with sneak edge-clamp
  const dz = p.vz * dt;
  if (dz !== 0) {
    const nextZ = p.z + dz;
    if (collidesAt(p.x, p.y, nextZ, getBlock)) {
      if (input.autoJump && p.onGround && dirLen > 0.3 && !p.sneaking && !collidesAt(p.x, p.y + 1.05, nextZ, getBlock)) {
        p.vy = JUMP_VELOCITY;
        p.onGround = false;
      } else {
        p.vz = 0;
      }
    } else if (p.sneaking && p.onGround && !hasGroundSupport(p.x, p.y, nextZ, getBlock)) {
      p.vz = 0;
    } else {
      p.z = nextZ;
    }
  }

  // Smoothly lerp eye height for sneaking (1.62 standing / 1.27 sneaking)
  const targetEye = p.sneaking ? 1.27 : 1.62;
  p.eyeHeight += (targetEye - p.eyeHeight) * Math.min(1, 14 * dt);

  // Subtle head bob while walking on ground
  const hSpeed = Math.hypot(p.vx, p.vz);
  if (p.onGround && hSpeed > 0.5 && !p.flying) {
    p.bobPhase += dt * hSpeed * 2.15;
  } else {
    p.bobPhase *= Math.max(0, 1 - dt * 8);
  }
}
