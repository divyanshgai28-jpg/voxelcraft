import { BlockId } from '../blocks/blockRegistry';
import { chunkCoord, localCoord } from '../constants';
import { Chunk } from '../engine/chunk';
import { computeChunkLighting } from '../engine/lighting';
import { WorldManager } from './worldManager';

/**
 * Generates a charming editable starter timber cabin near spawn so players immediately
 * see warm interior torchlight, shadows, glass windows, a Crafting Table, and a Lit Furnace!
 */
export function buildStarterCabin(world: WorldManager, spawnX: number, spawnY: number, spawnZ: number): {
  cabinX: number;
  cabinY: number;
  cabinZ: number;
  chestKey: string;
  torchPositions: Array<[number, number, number]>;
} {
  const cx = Math.floor(spawnX);
  const cz = Math.floor(spawnZ) - 9;
  const baseY = Math.max(63, Math.floor(spawnY));
  const touched = new Set<Chunk>();

  const put = (dx: number, dy: number, dz: number, id: number) => {
    const wx = cx + dx;
    const wy = baseY + dy;
    const wz = cz + dz;
    if (wy < 1 || wy >= 127) return;
    const ch = world.ensureChunk(chunkCoord(wx), chunkCoord(wz));
    ch.setBlock(localCoord(wx), wy, localCoord(wz), id);
    ch.lightDirty = true;
    ch.dirty = true;
    touched.add(ch);
  };

  // Level pad & cobblestone foundation (7 x 6 footprint: dx in [-3..3], dz in [-2..4])
  for (let dz = -2; dz <= 4; dz++) {
    for (let dx = -3; dx <= 3; dx++) {
      for (let dy = 0; dy <= 7; dy++) put(dx, dy, dz, BlockId.AIR);
      for (let dy = -1; dy >= -4; dy--) {
        const cur = world.getBlock(cx + dx, baseY + dy, cz + dz);
        if (dy === -1) put(dx, dy, dz, dz >= 3 ? BlockId.OAK_PLANKS : BlockId.COBBLESTONE);
        else if (cur === BlockId.AIR || cur === BlockId.WATER || cur === BlockId.TALL_GRASS) put(dx, dy, dz, BlockId.COBBLESTONE);
      }
    }
  }

  // Open scenic courtyard leading from spawn to cabin porch
  for (let dz = 4; dz <= 11; dz++) {
    for (let dx = -6; dx <= 6; dx++) {
      for (let dy = 0; dy <= 14; dy++) put(dx, dy, dz, BlockId.AIR);
      put(dx, -1, dz, Math.abs(dx) === 0 && dz <= 9 ? (dz % 2 === 0 ? BlockId.MOSSY_COBBLE : BlockId.COBBLESTONE) : BlockId.GRASS);
      for (let dy = -2; dy >= -4; dy--) {
        const wx = cx + dx;
        const wz = cz + dz;
        if (world.getBlock(wx, baseY + dy, wz) === BlockId.AIR || world.getBlock(wx, baseY + dy, wz) === BlockId.WATER) {
          put(dx, dy, dz, BlockId.DIRT);
        }
      }
    }
  }

  // Floor inside cabin
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -3; dx <= 3; dx++) put(dx, -1, dz, BlockId.OAK_PLANKS);
  }

  // Corner oak log pillars (dy = 0..3)
  for (let dy = 0; dy <= 3; dy++) {
    put(-3, dy, -2, BlockId.OAK_LOG);
    put(3, dy, -2, BlockId.OAK_LOG);
    put(-3, dy, 2, BlockId.OAK_LOG);
    put(3, dy, 2, BlockId.OAK_LOG);
    if (dy <= 2) {
      put(-3, dy, 4, BlockId.OAK_LOG);
      put(3, dy, 4, BlockId.OAK_LOG);
    }
  }

  // Walls with glass windows + working Oak Door in doorway!
  for (let dy = 0; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      put(dx, dy, -2, dy === 1 && (dx === -1 || dx === 1) ? BlockId.GLASS : BlockId.OAK_PLANKS);
      if (dx === 0 && (dy === 0 || dy === 1)) {
        put(dx, dy, 2, BlockId.OAK_DOOR_CLOSED);
      } else {
        put(dx, dy, 2, dy === 1 && Math.abs(dx) === 2 ? BlockId.GLASS : BlockId.OAK_PLANKS);
      }
    }
    for (let dz = -1; dz <= 1; dz++) {
      put(-3, dy, dz, dy === 1 && dz === 0 ? BlockId.GLASS : BlockId.OAK_PLANKS);
      put(3, dy, dz, dy === 1 && dz === 0 ? BlockId.GLASS : BlockId.OAK_PLANKS);
    }
  }

  // Upper trim beam
  for (let dx = -3; dx <= 3; dx++) {
    put(dx, 3, -2, BlockId.OAK_LOG);
    put(dx, 3, 2, BlockId.OAK_LOG);
  }
  for (let dz = -1; dz <= 1; dz++) {
    put(-3, 3, dz, BlockId.OAK_LOG);
    put(3, 3, dz, BlockId.OAK_LOG);
  }

  // Pitched spruce/cobble roof overhang + chimney
  for (let dz = -3; dz <= 4; dz++) {
    put(-4, 3, dz, BlockId.STONE_BRICKS);
    put(4, 3, dz, BlockId.STONE_BRICKS);
    for (let dx = -3; dx <= 3; dx++) {
      const h = Math.abs(dx) === 3 ? 3 : Math.abs(dx) === 2 ? 4 : 5;
      if (dz <= 3 || h === 3) {
        put(dx, h, dz, Math.abs(dx) === 0 ? BlockId.STONE_BRICKS : BlockId.SPRUCE_LOG);
      }
    }
    if (dz === -2 || dz === 2) {
      for (let dx = -2; dx <= 2; dx++) put(dx, 4, dz, BlockId.OAK_PLANKS);
    }
  }

  // Cozy Stone Chimney
  for (let dy = 3; dy <= 6; dy++) put(2, dy, -1, BlockId.COBBLESTONE);

  // Prominent porch Crafting Table, Cobble Slab step, Chest, Lit Furnace, Bookshelf & Cozy Bed!
  put(1, 0, 3, BlockId.CRAFTING_TABLE);
  put(0, 0, 4, BlockId.COBBLE_SLAB);
  put(-2, 0, -1, BlockId.CRAFTING_TABLE);
  put(-1, 0, -1, BlockId.FURNACE_LIT);
  put(1, 0, -1, BlockId.BOOKSHELF);
  put(2, 0, -1, BlockId.CHEST);
  put(2, 0, 0, BlockId.BED);

  // Side ladder clinging to corner Oak Log pillar, climbing straight onto the roof trim
  put(-4, 0, 2, BlockId.LADDER);
  put(-4, 1, 2, BlockId.LADDER);
  put(-4, 2, 2, BlockId.LADDER);
  put(-4, 3, 2, BlockId.LADDER);

  // Fenced front-left irrigated Wheat garden patch!
  for (let dz = 5; dz <= 8; dz++) {
    for (let dx = -5; dx <= -2; dx++) {
      put(dx, -1, dz, dx === -4 && dz === 6 ? BlockId.WATER : BlockId.FARMLAND_WET);
      if (!(dx === -4 && dz === 6)) {
        put(dx, 0, dz, dz === 5 ? BlockId.WHEAT_3 : dz === 6 ? BlockId.WHEAT_2 : BlockId.WHEAT_1);
      }
    }
  }
  for (let dx = -6; dx <= -1; dx++) {
    put(dx, 0, 4, BlockId.OAK_FENCE);
    put(dx, 0, 9, BlockId.OAK_FENCE);
  }
  for (let dz = 5; dz <= 8; dz++) {
    put(-6, 0, dz, BlockId.OAK_FENCE);
    if (dz !== 7) put(-1, 0, dz, BlockId.OAK_FENCE); // gate opening
  }

  const torchPositions: Array<[number, number, number]> = [
    [cx - 2, baseY + 1, cz + 3],
    [cx + 2, baseY + 1, cz + 3],
    [cx - 2, baseY + 1, cz + 0],
    [cx + 1, baseY + 1, cz + 0],
  ];
  put(-2, 1, 3, BlockId.TORCH);
  put(2, 1, 3, BlockId.TORCH);
  put(-2, 1, 0, BlockId.TORCH);
  put(1, 1, 0, BlockId.TORCH);

  // Cute stone stepping-stone path from cabin porch toward spawn!
  for (let step = 5; step <= 8; step++) {
    const px = cx;
    const pz = cz + step;
    for (let y = baseY + 3; y >= 60; y--) {
      const b = world.getBlock(px, y, pz);
      if (b === BlockId.GRASS || b === BlockId.DIRT || b === BlockId.SAND) {
        put(0, y - baseY, step, step % 2 === 0 ? BlockId.MOSSY_COBBLE : BlockId.COBBLESTONE);
        break;
      }
    }
  }

  for (const ch of touched) computeChunkLighting(ch, world);
  for (const ch of touched) world.rebuildChunkMesh(ch);

  return { cabinX: cx, cabinY: baseY, cabinZ: cz, chestKey: `${cx + 2},${baseY},${cz - 1}`, torchPositions };
}
