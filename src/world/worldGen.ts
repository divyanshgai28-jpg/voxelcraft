import { BlockId, isBlockSolid } from '../blocks/blockRegistry';
import { CHUNK_SIZE, SEA_LEVEL, WORLD_HEIGHT, chunkCoord, chunkKey, localCoord } from '../constants';
import { Chunk } from '../engine/chunk';
import { BiomeType } from '../types';
import { SimplexNoise, hashCoords } from './prng';

interface PendingBlock {
  lx: number;
  y: number;
  lz: number;
  id: number;
  onlyIfAir: boolean;
}

/**
 * Deterministic seeded terrain generator:
 * - 4 biomes: Plains, Forest, Desert, Mountains (snow >= Y=92)
 * - 3D cave carving + depth-banded ores (Coal, Iron, Gold, Redstone, Diamond)
 * - Uneven bedrock floor (Y = 0..2)
 * - Desert cacti guaranteed with no adjacent solid blocks
 * - Cross-chunk pending block queue so trees never clip at chunk borders
 */
export class WorldGenerator {
  private readonly noiseHeight: SimplexNoise;
  private readonly noiseDetail: SimplexNoise;
  private readonly noiseBiomeTemp: SimplexNoise;
  private readonly noiseBiomeMoist: SimplexNoise;
  private readonly noiseCave: SimplexNoise;
  private readonly noiseOre: SimplexNoise;
  private readonly pendingBlocks = new Map<string, PendingBlock[]>();

  constructor(readonly seed: number) {
    this.noiseHeight = new SimplexNoise(seed + 11);
    this.noiseDetail = new SimplexNoise(seed + 29);
    this.noiseBiomeTemp = new SimplexNoise(seed + 53);
    this.noiseBiomeMoist = new SimplexNoise(seed + 89);
    this.noiseCave = new SimplexNoise(seed + 137);
    this.noiseOre = new SimplexNoise(seed + 199);
  }

  getBiome(wx: number, wz: number): BiomeType {
    const temp = this.noiseBiomeTemp.fbm2D(wx * 0.0028, wz * 0.0028, 3);
    const moist = this.noiseBiomeMoist.fbm2D(wx * 0.0028 + 100, wz * 0.0028 - 50, 3);
    const ridge = this.noiseHeight.fbm2D(wx * 0.0045 - 70, wz * 0.0045 + 40, 3);
    if (ridge > 0.34 && temp < 0.28) return 'mountains';
    if (temp > 0.22 && moist < 0.08) return 'desert';
    if (moist > 0.14) return 'forest';
    return 'plains';
  }

  getSurfaceHeight(wx: number, wz: number, biome = this.getBiome(wx, wz)): number {
    const cont = this.noiseHeight.fbm2D(wx * 0.0045, wz * 0.0045, 4);
    const detail = this.noiseDetail.fbm2D(wx * 0.02, wz * 0.02, 3);

    let h = SEA_LEVEL + 4 + cont * 18 + detail * 6;
    if (biome === 'desert') {
      h = SEA_LEVEL + 2 + cont * 10 + detail * 3.5;
    } else if (biome === 'plains') {
      h = SEA_LEVEL + 3 + cont * 9 + detail * 3;
    } else if (biome === 'forest') {
      h = SEA_LEVEL + 5 + cont * 14 + detail * 5;
    } else if (biome === 'mountains') {
      const m = Math.max(0, this.noiseHeight.fbm2D(wx * 0.007 + 30, wz * 0.007 - 30, 4) + 0.35);
      h = SEA_LEVEL + 16 + m * 36 + detail * 9;
    }
    return Math.max(24, Math.min(WORLD_HEIGHT - 16, Math.round(h)));
  }

  private queueCrossBlock(wx: number, y: number, wz: number, id: number, onlyIfAir: boolean, targetChunk: Chunk, existingGetter: (cx: number, cz: number) => Chunk | undefined): void {
    if (y < 1 || y >= WORLD_HEIGHT) return;
    const cx = chunkCoord(wx);
    const cz = chunkCoord(wz);
    const lx = localCoord(wx);
    const lz = localCoord(wz);

    if (cx === targetChunk.cx && cz === targetChunk.cz) {
      if (!onlyIfAir || targetChunk.getBlock(lx, y, lz) === BlockId.AIR || targetChunk.getBlock(lx, y, lz) === BlockId.TALL_GRASS) {
        targetChunk.setBlock(lx, y, lz, id);
      }
      return;
    }

    const other = existingGetter(cx, cz);
    if (other && other.generated) {
      const cur = other.getBlock(lx, y, lz);
      if (!onlyIfAir || cur === BlockId.AIR || cur === BlockId.TALL_GRASS) {
        other.setBlock(lx, y, lz, id);
        other.lightDirty = true;
      }
      return;
    }

    const key = chunkKey(cx, cz);
    let list = this.pendingBlocks.get(key);
    if (!list) {
      list = [];
      this.pendingBlocks.set(key, list);
    }
    list.push({ lx, y, lz, id, onlyIfAir });
  }

  generateChunk(chunk: Chunk, existingGetter: (cx: number, cz: number) => Chunk | undefined): void {
    const baseX = chunk.cx * CHUNK_SIZE;
    const baseZ = chunk.cz * CHUNK_SIZE;
    const heights = new Int16Array(CHUNK_SIZE * CHUNK_SIZE);
    const biomes: BiomeType[] = new Array(CHUNK_SIZE * CHUNK_SIZE);

    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = baseX + lx;
        const wz = baseZ + lz;
        const biome = this.getBiome(wx, wz);
        const h = this.getSurfaceHeight(wx, wz, biome);
        const colIdx = lx + (lz << 4);
        heights[colIdx] = h;
        biomes[colIdx] = biome;

        for (let y = 0; y < WORLD_HEIGHT; y++) {
          let id = BlockId.AIR;
          if (y === 0) {
            id = BlockId.BEDROCK;
          } else if (y <= 2 && hashCoords(this.seed, wx, y, wz) < (y === 1 ? 0.65 : 0.3)) {
            id = BlockId.BEDROCK;
          } else if (y <= h) {
            // 3D cave carving below surface crust (avoid puncturing sea floor excessively)
            const inCaveZone = y > 3 && y < h - 3 && !(y >= SEA_LEVEL - 4 && h <= SEA_LEVEL + 1);
            const caveNoise = inCaveZone
              ? this.noiseCave.noise3D(wx * 0.048, y * 0.068, wz * 0.048)
              : 0;
            const caveNoise2 = inCaveZone
              ? this.noiseCave.noise3D(wx * 0.08 + 120, y * 0.09, wz * 0.08 - 80)
              : 0;

            if (inCaveZone && Math.abs(caveNoise) < 0.145 && caveNoise2 > 0.08) {
              id = BlockId.AIR;
            } else if (y === h) {
              if (h <= SEA_LEVEL + 1) {
                id = biome === 'mountains' ? BlockId.GRAVEL : BlockId.SAND;
              } else if (biome === 'desert') {
                id = BlockId.SAND;
              } else if (biome === 'mountains') {
                id = y >= 92 ? BlockId.SNOW : y >= 82 ? BlockId.STONE : BlockId.SNOW_GRASS;
              } else {
                id = BlockId.GRASS;
              }
            } else if (y >= h - 3) {
              if (biome === 'desert') {
                id = y >= h - 2 ? BlockId.SAND : BlockId.SANDSTONE;
              } else if (h <= SEA_LEVEL + 1) {
                id = BlockId.SAND;
              } else if (biome === 'mountains' && y >= 86) {
                id = BlockId.STONE;
              } else {
                id = BlockId.DIRT;
              }
            } else {
              id = this.pickSubsurfaceBlock(wx, y, wz);
            }
          } else if (y <= SEA_LEVEL) {
            id = BlockId.WATER;
          }

          if (id !== BlockId.AIR) {
            chunk.setBlock(lx, y, lz, id);
          }
        }
      }
    }

    // Apply flora, cacti, and cross-chunk trees
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = baseX + lx;
        const wz = baseZ + lz;
        const colIdx = lx + (lz << 4);
        const h = heights[colIdx];
        const biome = biomes[colIdx];
        if (h <= SEA_LEVEL + 1 || h >= WORLD_HEIGHT - 12) continue;
        const surfaceId = chunk.getBlock(lx, h, lz);
        const r = hashCoords(this.seed + 505, wx, h, wz);

        if (biome === 'desert' && surfaceId === BlockId.SAND) {
          if (r < 0.008) {
            // Cacti must never have adjacent solid blocks
            const adjSolid =
              isBlockSolid(chunk.getBlock(lx + 1, h + 1, lz)) ||
              isBlockSolid(chunk.getBlock(lx - 1, h + 1, lz)) ||
              isBlockSolid(chunk.getBlock(lx, h + 1, lz + 1)) ||
              isBlockSolid(chunk.getBlock(lx, h + 1, lz - 1));
            if (!adjSolid && lx > 0 && lx < CHUNK_SIZE - 1 && lz > 0 && lz < CHUNK_SIZE - 1) {
              const ch = 2 + Math.floor(hashCoords(this.seed + 601, wx, 0, wz) * 2);
              for (let cy = 1; cy <= ch; cy++) {
                chunk.setBlock(lx, h + cy, lz, BlockId.CACTUS);
              }
            }
          }
        } else if (surfaceId === BlockId.GRASS || surfaceId === BlockId.SNOW_GRASS) {
          const treeChance = biome === 'forest' ? 0.036 : biome === 'plains' ? 0.006 : 0.012;
          if (r < treeChance && (lx % 2 === 0 || biome === 'forest')) {
            const isSpruce = biome === 'mountains' || (biome === 'forest' && hashCoords(this.seed + 9, wx, wz, 2) > 0.72);
            this.placeTree(wx, h + 1, wz, isSpruce, chunk, existingGetter);
          } else if (surfaceId === BlockId.GRASS && r > 0.84) {
            const flora = r > 0.965 ? BlockId.FLOWER_RED : r > 0.935 ? BlockId.FLOWER_YELLOW : BlockId.TALL_GRASS;
            chunk.setBlock(lx, h + 1, lz, flora);
          }
        }
      }
    }

    // Drain any pending cross-chunk blocks (tree canopies/logs) waiting for this chunk
    const pending = this.pendingBlocks.get(chunk.key);
    if (pending) {
      for (const p of pending) {
        const cur = chunk.getBlock(p.lx, p.y, p.lz);
        if (!p.onlyIfAir || cur === BlockId.AIR || cur === BlockId.TALL_GRASS) {
          chunk.setBlock(p.lx, p.y, p.lz, p.id);
        }
      }
      this.pendingBlocks.delete(chunk.key);
    }

    chunk.generated = true;
    chunk.dirty = true;
    chunk.lightDirty = true;
  }

  private pickSubsurfaceBlock(wx: number, y: number, wz: number): number {
    const o = this.noiseOre.noise3D(wx * 0.16, y * 0.16, wz * 0.16);
    const r = hashCoords(this.seed + 777, wx, y, wz);

    // Depth-banded ore distribution
    if (y >= 3 && y <= 15 && o > 0.56 && r > 0.42) return BlockId.DIAMOND_ORE;
    if (y >= 3 && y <= 18 && o < -0.52 && r > 0.35) return BlockId.REDSTONE_ORE;
    if (y >= 6 && y <= 32 && o > 0.5 && r > 0.5) return BlockId.GOLD_ORE;
    if (y >= 5 && y <= 58 && o > 0.42 && r > 0.46) return BlockId.IRON_ORE;
    if (y >= 8 && y <= 76 && o < -0.38 && r > 0.42) return BlockId.COAL_ORE;
    if (y >= 30 && y <= 60 && this.noiseDetail.noise3D(wx * 0.08, y * 0.12, wz * 0.08) > 0.62) {
      return BlockId.GRAVEL;
    }
    return BlockId.STONE;
  }

  private placeTree(
    wx: number,
    baseY: number,
    wz: number,
    spruce: boolean,
    chunk: Chunk,
    existingGetter: (cx: number, cz: number) => Chunk | undefined,
  ): void {
    const trunkH = spruce
      ? 6 + Math.floor(hashCoords(this.seed + 41, wx, baseY, wz) * 2)
      : 4 + Math.floor(hashCoords(this.seed + 41, wx, baseY, wz) * 3);
    const logId = spruce ? BlockId.SPRUCE_LOG : BlockId.OAK_LOG;
    const leafId = spruce ? BlockId.SPRUCE_LEAVES : BlockId.OAK_LEAVES;

    for (let dy = 0; dy < trunkH; dy++) {
      this.queueCrossBlock(wx, baseY + dy, wz, logId, false, chunk, existingGetter);
    }

    if (spruce) {
      for (let dy = 2; dy <= trunkH + 1; dy++) {
        const radius = dy >= trunkH ? 0 : dy === trunkH - 1 || dy === 2 ? 1 : 2;
        for (let dz = -radius; dz <= radius; dz++) {
          for (let dx = -radius; dx <= radius; dx++) {
            if (Math.abs(dx) === radius && Math.abs(dz) === radius && radius === 2) continue;
            if (dx === 0 && dz === 0 && dy < trunkH) continue;
            this.queueCrossBlock(wx + dx, baseY + dy, wz + dz, leafId, true, chunk, existingGetter);
          }
        }
      }
    } else {
      for (let dy = trunkH - 2; dy <= trunkH + 1; dy++) {
        const r = dy >= trunkH ? 1 : 2;
        for (let dz = -r; dz <= r; dz++) {
          for (let dx = -r; dx <= r; dx++) {
            if (r === 2 && Math.abs(dx) === 2 && Math.abs(dz) === 2) {
              if (hashCoords(this.seed + 71, wx + dx, baseY + dy, wz + dz) > 0.4) continue;
            }
            if (dx === 0 && dz === 0 && dy < trunkH) continue;
            this.queueCrossBlock(wx + dx, baseY + dy, wz + dz, leafId, true, chunk, existingGetter);
          }
        }
      }
    }
  }
}
