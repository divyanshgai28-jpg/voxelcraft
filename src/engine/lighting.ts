import { getBlockDef } from '../blocks/blockRegistry';
import { CHUNK_SIZE, WORLD_HEIGHT, chunkCoord, localCoord } from '../constants';
import { Chunk } from './chunk';

export interface LightWorldAccess {
  getBlock(wx: number, wy: number, wz: number): number;
  getSkyLight(wx: number, wy: number, wz: number): number;
  setSkyLight(wx: number, wy: number, wz: number, val: number): void;
  getBlockLight(wx: number, wy: number, wz: number): number;
  setBlockLight(wx: number, wy: number, wz: number, val: number): void;
  markChunkDirtyAt(wx: number, wz: number): void;
  getChunk(cx: number, cz: number): Chunk | undefined;
}

const DIRS: ReadonlyArray<[number, number, number]> = [
  [1, 0, 0], [-1, 0, 0],
  [0, 1, 0], [0, -1, 0],
  [0, 0, 1], [0, 0, -1],
];

/**
 * Full dual-channel BFS skylight + blocklight calculation for a single chunk.
 * Runs fast using flat Int32 queues with zero per-node object allocations.
 */
export function computeChunkLighting(chunk: Chunk, world: LightWorldAccess): void {
  const baseX = chunk.cx * CHUNK_SIZE;
  const baseZ = chunk.cz * CHUNK_SIZE;
  chunk.light.fill(0);

  const skyQueue: number[] = [];
  const blockQueue: number[] = [];

  // 1. Seed vertical sunlight columns + blocklight emitters inside chunk
  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      let sky = 15;
      for (let y = WORLD_HEIGHT - 1; y >= 0; y--) {
        const id = chunk.getBlock(lx, y, lz);
        const def = getBlockDef(id);
        if (def.lightEmit > 0) {
          chunk.setBlockLight(lx, y, lz, def.lightEmit);
          blockQueue.push(baseX + lx, y, baseZ + lz);
        }
        if (sky > 0) {
          if (def.opaque) {
            sky = 0;
          } else {
            chunk.setSkyLight(lx, y, lz, sky);
            if (def.lightAttenuate > 0) {
              sky = Math.max(0, sky - def.lightAttenuate);
            }
            skyQueue.push(baseX + lx, y, baseZ + lz);
          }
        }
      }
    }
  }

  // Also pull skylight/blocklight across chunk borders from already-loaded neighbors
  for (let y = 0; y < WORLD_HEIGHT; y++) {
    for (let i = 0; i < CHUNK_SIZE; i++) {
      const borderPairs: ReadonlyArray<[number, number, number, number]> = [
        [baseX - 1, baseZ + i, baseX, baseZ + i],
        [baseX + CHUNK_SIZE, baseZ + i, baseX + CHUNK_SIZE - 1, baseZ + i],
        [baseX + i, baseZ - 1, baseX + i, baseZ],
        [baseX + i, baseZ + CHUNK_SIZE, baseX + i, baseZ + CHUNK_SIZE - 1],
      ];
      for (const [nx, nz, tx, tz] of borderPairs) {
        const nChunk = world.getChunk(chunkCoord(nx), chunkCoord(nz));
        if (!nChunk || nChunk.lightDirty) continue;
        const nSky = nChunk.getSkyLight(localCoord(nx), y, localCoord(nz));
        const nBlk = nChunk.getBlockLight(localCoord(nx), y, localCoord(nz));
        const def = getBlockDef(chunk.getBlock(localCoord(tx), y, localCoord(tz)));
        if (!def.opaque) {
          const drop = Math.max(1, def.lightAttenuate);
          if (nSky - drop > chunk.getSkyLight(localCoord(tx), y, localCoord(tz))) {
            chunk.setSkyLight(localCoord(tx), y, localCoord(tz), nSky - drop);
            skyQueue.push(tx, y, tz);
          }
          if (nBlk - 1 > chunk.getBlockLight(localCoord(tx), y, localCoord(tz))) {
            chunk.setBlockLight(localCoord(tx), y, localCoord(tz), nBlk - 1);
            blockQueue.push(tx, y, tz);
          }
        }
      }
    }
  }

  // 2. Flood skylight BFS bounded within 1-block halo around chunk during initial load
  propagateSkyLocal(skyQueue, chunk, baseX, baseZ);
  propagateBlockLocal(blockQueue, chunk, baseX, baseZ);
  chunk.lightDirty = false;
}

function propagateSkyLocal(queue: number[], chunk: Chunk, baseX: number, baseZ: number): void {
  let head = 0;
  while (head < queue.length) {
    const wx = queue[head++];
    const wy = queue[head++];
    const wz = queue[head++];
    const lx = wx - baseX;
    const lz = wz - baseZ;
    const cur = chunk.getSkyLight(lx, wy, lz);
    if (cur <= 1) continue;

    for (let d = 0; d < 6; d++) {
      const [dx, dy, dz] = DIRS[d];
      const nlx = lx + dx;
      const ny = wy + dy;
      const nlz = lz + dz;
      if (ny < 0 || ny >= WORLD_HEIGHT || nlx < 0 || nlx >= CHUNK_SIZE || nlz < 0 || nlz >= CHUNK_SIZE) continue;
      const def = getBlockDef(chunk.getBlock(nlx, ny, nlz));
      if (def.opaque) continue;
      const att = dy === -1 && def.lightAttenuate === 0 ? 0 : Math.max(1, def.lightAttenuate);
      const nextVal = cur - att;
      if (nextVal > chunk.getSkyLight(nlx, ny, nlz)) {
        chunk.setSkyLight(nlx, ny, nlz, nextVal);
        queue.push(baseX + nlx, ny, baseZ + nlz);
      }
    }
  }
}

function propagateBlockLocal(queue: number[], chunk: Chunk, baseX: number, baseZ: number): void {
  let head = 0;
  while (head < queue.length) {
    const wx = queue[head++];
    const wy = queue[head++];
    const wz = queue[head++];
    const lx = wx - baseX;
    const lz = wz - baseZ;
    const cur = chunk.getBlockLight(lx, wy, lz);
    if (cur <= 1) continue;

    for (let d = 0; d < 6; d++) {
      const [dx, dy, dz] = DIRS[d];
      const nlx = lx + dx;
      const ny = wy + dy;
      const nlz = lz + dz;
      if (ny < 0 || ny >= WORLD_HEIGHT || nlx < 0 || nlx >= CHUNK_SIZE || nlz < 0 || nlz >= CHUNK_SIZE) continue;
      const def = getBlockDef(chunk.getBlock(nlx, ny, nlz));
      if (def.opaque) continue;
      const nextVal = cur - 1;
      if (nextVal > chunk.getBlockLight(nlx, ny, nlz)) {
        chunk.setBlockLight(nlx, ny, nlz, nextVal);
        queue.push(baseX + nlx, ny, baseZ + nlz);
      }
    }
  }
}

/**
 * Incremental local BFS re-lighting when a player places or breaks a block.
 * Handles cross-chunk torch glow and skylight shafts cleanly.
 */
export function updateLightAt(
  wx: number,
  wy: number,
  wz: number,
  oldBlockId: number,
  newBlockId: number,
  world: LightWorldAccess,
): void {
  const oldDef = getBlockDef(oldBlockId);
  const newDef = getBlockDef(newBlockId);

  const skyAdd: number[] = [];
  const skyRem: number[] = [];
  const blkAdd: number[] = [];
  const blkRem: number[] = [];

  // Blocklight removal/addition
  const oldEmit = oldDef.lightEmit;
  const newEmit = newDef.lightEmit;
  const prevBlk = world.getBlockLight(wx, wy, wz);
  if (oldEmit > 0 || (newDef.opaque && prevBlk > 0)) {
    const remVal = Math.max(oldEmit, prevBlk);
    world.setBlockLight(wx, wy, wz, 0);
    blkRem.push(wx, wy, wz, remVal);
  }
  if (newEmit > 0) {
    world.setBlockLight(wx, wy, wz, newEmit);
    blkAdd.push(wx, wy, wz);
  } else if (!newDef.opaque) {
    // Pull light from brightest neighbor when carving air
    for (const [dx, dy, dz] of DIRS) {
      const nVal = world.getBlockLight(wx + dx, wy + dy, wz + dz);
      if (nVal > 1) blkAdd.push(wx + dx, wy + dy, wz + dz);
    }
  }

  // Skylight removal/addition
  const prevSky = world.getSkyLight(wx, wy, wz);
  if (newDef.opaque && prevSky > 0) {
    world.setSkyLight(wx, wy, wz, 0);
    skyRem.push(wx, wy, wz, prevSky);
  } else if (!newDef.opaque) {
    // Check if open directly to sunlight above
    const aboveSky = wy + 1 >= WORLD_HEIGHT ? 15 : world.getSkyLight(wx, wy + 1, wz);
    if (aboveSky === 15 && newDef.lightAttenuate === 0) {
      // Fill straight down until hitting opaque block
      let y = wy;
      while (y >= 0) {
        const bDef = getBlockDef(world.getBlock(wx, y, wz));
        if (bDef.opaque) break;
        const val = bDef.lightAttenuate === 0 ? 15 : Math.max(0, 15 - bDef.lightAttenuate);
        if (val > world.getSkyLight(wx, y, wz)) {
          world.setSkyLight(wx, y, wz, val);
          skyAdd.push(wx, y, wz);
        }
        if (bDef.lightAttenuate > 0) break;
        y--;
      }
    } else {
      for (const [dx, dy, dz] of DIRS) {
        const nVal = world.getSkyLight(wx + dx, wy + dy, wz + dz);
        if (nVal > 0) skyAdd.push(wx + dx, wy + dy, wz + dz);
      }
    }
  }

  // Also clear vertical sky shaft below if an opaque block was placed in direct sunlight
  if (newDef.opaque && wy > 0 && world.getSkyLight(wx, wy - 1, wz) === 15) {
    let y = wy - 1;
    while (y >= 0 && world.getSkyLight(wx, y, wz) === 15) {
      world.setSkyLight(wx, y, wz, 0);
      skyRem.push(wx, y, wz, 15);
      y--;
    }
  }

  // Run blocklight removal BFS
  let head = 0;
  let safety = 0;
  while (head < blkRem.length && safety++ < 8000) {
    const x = blkRem[head++], y = blkRem[head++], z = blkRem[head++], val = blkRem[head++];
    world.markChunkDirtyAt(x, z);
    for (const [dx, dy, dz] of DIRS) {
      const nx = x + dx, ny = y + dy, nz = z + dz;
      if (ny < 0 || ny >= WORLD_HEIGHT || !world.getChunk(chunkCoord(nx), chunkCoord(nz))) continue;
      const nVal = world.getBlockLight(nx, ny, nz);
      if (nVal !== 0 && nVal < val) {
        world.setBlockLight(nx, ny, nz, 0);
        blkRem.push(nx, ny, nz, nVal);
      } else if (nVal >= val) {
        blkAdd.push(nx, ny, nz);
      }
    }
  }

  // Run blocklight add BFS
  head = 0;
  safety = 0;
  while (head < blkAdd.length && safety++ < 8000) {
    const x = blkAdd[head++], y = blkAdd[head++], z = blkAdd[head++];
    const cur = world.getBlockLight(x, y, z);
    if (cur <= 1) continue;
    for (const [dx, dy, dz] of DIRS) {
      const nx = x + dx, ny = y + dy, nz = z + dz;
      if (ny < 0 || ny >= WORLD_HEIGHT || !world.getChunk(chunkCoord(nx), chunkCoord(nz))) continue;
      if (getBlockDef(world.getBlock(nx, ny, nz)).opaque) continue;
      if (cur - 1 > world.getBlockLight(nx, ny, nz)) {
        world.setBlockLight(nx, ny, nz, cur - 1);
        world.markChunkDirtyAt(nx, nz);
        blkAdd.push(nx, ny, nz);
      }
    }
  }

  // Run skylight removal BFS
  head = 0;
  safety = 0;
  while (head < skyRem.length && safety++ < 10000) {
    const x = skyRem[head++], y = skyRem[head++], z = skyRem[head++], val = skyRem[head++];
    world.markChunkDirtyAt(x, z);
    for (const [dx, dy, dz] of DIRS) {
      const nx = x + dx, ny = y + dy, nz = z + dz;
      if (ny < 0 || ny >= WORLD_HEIGHT || !world.getChunk(chunkCoord(nx), chunkCoord(nz))) continue;
      const nVal = world.getSkyLight(nx, ny, nz);
      if (nVal !== 0 && (nVal < val || (dy === -1 && val === 15 && nVal === 15))) {
        world.setSkyLight(nx, ny, nz, 0);
        skyRem.push(nx, ny, nz, nVal);
      } else if (nVal >= val) {
        skyAdd.push(nx, ny, nz);
      }
    }
  }

  // Run skylight add BFS
  head = 0;
  safety = 0;
  while (head < skyAdd.length && safety++ < 10000) {
    const x = skyAdd[head++], y = skyAdd[head++], z = skyAdd[head++];
    const cur = world.getSkyLight(x, y, z);
    if (cur <= 1) continue;
    for (const [dx, dy, dz] of DIRS) {
      const nx = x + dx, ny = y + dy, nz = z + dz;
      if (ny < 0 || ny >= WORLD_HEIGHT || !world.getChunk(chunkCoord(nx), chunkCoord(nz))) continue;
      const def = getBlockDef(world.getBlock(nx, ny, nz));
      if (def.opaque) continue;
      const att = dy === -1 && cur === 15 && def.lightAttenuate === 0 ? 0 : Math.max(1, def.lightAttenuate);
      const next = cur - att;
      if (next > world.getSkyLight(nx, ny, nz)) {
        world.setSkyLight(nx, ny, nz, next);
        world.markChunkDirtyAt(nx, nz);
        skyAdd.push(nx, ny, nz);
      }
    }
  }
}
