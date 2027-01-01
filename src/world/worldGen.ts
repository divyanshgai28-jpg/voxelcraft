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
 * Deterministic seeded terrain generator v3:
 * - 4 distinct biomes: Plains, Forest, Desert, towering ridged-multifractal Mountains (snow >= Y=90)
 * - Interconnected 3D Cheese Caverns + Spaghetti Winding Tunnels + surface cave entrances
 * - Dedicated 3D noise channels for Coal, Iron, Gold, Redstone, and Diamond ore veins
 * - Uneven bedrock floor (Y = 0..2), cacti with no adjacent solids, cross-chunk trees
 */
export class WorldGenerator {
  private readonly noiseHeight: SimplexNoise;
  private readonly noiseDetail: SimplexNoise;
  private readonly noiseRidge: SimplexNoise;
  private readonly noiseBiomeTemp: SimplexNoise;
  private readonly noiseBiomeMoist: SimplexNoise;
  private readonly noiseCaveA: SimplexNoise;
  private readonly noiseCaveB: SimplexNoise;
  private readonly noiseChamber: SimplexNoise;
  private readonly noiseCoal: SimplexNoise;
  private readonly noiseIron: SimplexNoise;
  private readonly noiseGold: SimplexNoise;
  private readonly noiseRedstone: SimplexNoise;
  private readonly noiseDiamond: SimplexNoise;
  private readonly pendingBlocks = new Map<string, PendingBlock[]>();

  constructor(readonly seed: number) {
    this.noiseHeight = new SimplexNoise(seed + 11);
    this.noiseDetail = new SimplexNoise(seed + 29);
    this.noiseRidge = new SimplexNoise(seed + 41);
    this.noiseBiomeTemp = new SimplexNoise(seed + 53);
    this.noiseBiomeMoist = new SimplexNoise(seed + 89);
    this.noiseCaveA = new SimplexNoise(seed + 137);
    this.noiseCaveB = new SimplexNoise(seed + 163);
    this.noiseChamber = new SimplexNoise(seed + 179);
    this.noiseCoal = new SimplexNoise(seed + 211);
    this.noiseIron = new SimplexNoise(seed + 241);
    this.noiseGold = new SimplexNoise(seed + 271);
    this.noiseRedstone = new SimplexNoise(seed + 307);
    this.noiseDiamond = new SimplexNoise(seed + 337);
  }

  private mountainFactor(wx: number, wz: number): number {
    // Broad continental mask so mountains rise majestically into towering alpine ranges
    const mask = this.noiseRidge.fbm2D(wx * 0.0042 + 18, wz * 0.0042 - 14, 3);
    return Math.max(0, Math.min(1, (mask + 0.08) / 0.58));
  }

  getBiome(wx: number, wz: number): BiomeType {
    const temp = this.noiseBiomeTemp.fbm2D(wx * 0.0036, wz * 0.0036, 3);
    const moist = this.noiseBiomeMoist.fbm2D(wx * 0.0036 + 100, wz * 0.0036 - 50, 3);
    const m = this.mountainFactor(wx, wz);
    if (m > 0.38) return 'mountains';
    if (temp > 0.16 && moist < 0.12) return 'desert';
    if (moist > 0.1) return 'forest';
    return 'plains';
  }

  getSurfaceHeight(wx: number, wz: number, biome = this.getBiome(wx, wz)): number {
    const cont = this.noiseHeight.fbm2D(wx * 0.005, wz * 0.005, 4);
    const detail = this.noiseDetail.fbm2D(wx * 0.022, wz * 0.022, 3);

    // Ridged multifractal peak elevation: 1 - |noise| squared creates crisp alpine peaks & valleys
    const r1 = 1 - Math.abs(this.noiseRidge.noise2D(wx * 0.011, wz * 0.011));
    const r2 = 1 - Math.abs(this.noiseDetail.noise2D(wx * 0.024 + 55, wz * 0.024 - 33));
    const ridgePeak = r1 * r1 * 0.72 + r2 * r2 * 0.28;
    const mFactor = this.mountainFactor(wx, wz);

    // Base rolling terrain
    let h = SEA_LEVEL + 4 + cont * 13 + detail * 4.5;
    if (biome === 'desert') {
      h = SEA_LEVEL + 2 + cont * 7.5 + detail * 3.0;
    } else if (biome === 'forest') {
      h = SEA_LEVEL + 5 + cont * 12 + detail * 4.5;
    } else if (biome === 'plains') {
      h = SEA_LEVEL + 3.5 + cont * 7 + detail * 2.5;
    }

    // Smoothly blend in towering alpine mountains (rising up to Y = 102..118!)
    if (mFactor > 0.15) {
      const mBlend = Math.pow((mFactor - 0.15) / 0.85, 1.15);
      const alpineH = SEA_LEVEL + 14 + ridgePeak * 44 + detail * 6;
      h = h * (1 - mBlend) + Math.max(h, alpineH) * mBlend;
    }

    return Math.max(24, Math.min(WORLD_HEIGHT - 10, Math.round(h)));
  }

  private isCaveAt(wx: number, y: number, wz: number, surfaceH: number): boolean {
    if (y <= 3) return false;
    // Don't flood ocean beds catastrophically
    if (surfaceH <= SEA_LEVEL && y >= surfaceH - 3) return false;

    // 1. Interconnected spaghetti tunnels (intersection of two 3D noise sheets -> real winding tunnels!)
    const a = this.noiseCaveA.noise3D(wx * 0.042, y * 0.056, wz * 0.042);
    const b = this.noiseCaveB.noise3D(wx * 0.042 + 91, y * 0.056 - 47, wz * 0.042 + 23);
    const tube = a * a + b * b;
    const isNearSurface = y >= surfaceH - 5;
    const tunnelRadius = isNearSurface ? 0.022 : 0.032; // allows real walk-in cave entrances on hillsides!
    if (tube < tunnelRadius && y < surfaceH + 1) {
      // Carve entrances mostly on higher hillsides/mountains above sea level
      if (!isNearSurface || surfaceH >= SEA_LEVEL + 5) return true;
    }

    // 2. Large cheese caverns deep underground (Y = 8..48)
    if (y >= 8 && y <= Math.min(48, surfaceH - 7)) {
      const c = this.noiseChamber.noise3D(wx * 0.028, y * 0.046, wz * 0.028);
      if (c > 0.56) return true;
    }

    return false;
  }

  private queueCrossBlock(
    wx: number, y: number, wz: number, id: number, onlyIfAir: boolean,
    targetChunk: Chunk,
    existingGetter: (cx: number, cz: number) => Chunk | undefined,
  ): void {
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
          } else if (y <= 2 && hashCoords(this.seed, wx, y, wz) < (y === 1 ? 0.65 : 0.28)) {
            id = BlockId.BEDROCK;
          } else if (y <= h) {
            if (this.isCaveAt(wx, y, wz, h)) {
              id = y <= 9 ? BlockId.LAVA : BlockId.AIR;
            } else if (y === h) {
              if (h <= SEA_LEVEL + 1) {
                id = biome === 'mountains' ? BlockId.GRAVEL : BlockId.SAND;
              } else if (biome === 'desert') {
                id = BlockId.SAND;
              } else if (biome === 'mountains') {
                id = y >= 90 ? BlockId.SNOW : y >= 78 ? BlockId.STONE : BlockId.SNOW_GRASS;
              } else {
                id = BlockId.GRASS;
              }
            } else if (y >= h - 3) {
              if (biome === 'desert') {
                id = y >= h - 2 ? BlockId.SAND : BlockId.SANDSTONE;
              } else if (h <= SEA_LEVEL + 1) {
                id = BlockId.SAND;
              } else if (biome === 'mountains' && y >= 76) {
                // Expose rocky stone & occasional coal/iron right on dramatic mountain cliffs!
                id = y < 90 ? this.pickSubsurfaceBlock(wx, y, wz) : BlockId.STONE;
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

    // Flora, cacti, and cross-chunk trees (avoid blocking cave entrances!)
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = baseX + lx;
        const wz = baseZ + lz;
        const colIdx = lx + (lz << 4);
        const h = heights[colIdx];
        const biome = biomes[colIdx];
        if (h <= SEA_LEVEL + 1 || h >= WORLD_HEIGHT - 12) continue;
        const surfaceId = chunk.getBlock(lx, h, lz);
        if (surfaceId === BlockId.AIR) continue; // cave mouth
        const r = hashCoords(this.seed + 505, wx, h, wz);

        if (biome === 'desert' && surfaceId === BlockId.SAND) {
          if (r < 0.009) {
            const adjSolid =
              isBlockSolid(chunk.getBlock(lx + 1, h + 1, lz)) ||
              isBlockSolid(chunk.getBlock(lx - 1, h + 1, lz)) ||
              isBlockSolid(chunk.getBlock(lx, h + 1, lz + 1)) ||
              isBlockSolid(chunk.getBlock(lx, h + 1, lz - 1));
            if (!adjSolid && lx > 0 && lx < CHUNK_SIZE - 1 && lz > 0 && lz < CHUNK_SIZE - 1) {
              const ch = 2 + Math.floor(hashCoords(this.seed + 601, wx, 0, wz) * 2);
              for (let cy = 1; cy <= ch; cy++) chunk.setBlock(lx, h + cy, lz, BlockId.CACTUS);
            }
          }
        } else if (surfaceId === BlockId.GRASS || surfaceId === BlockId.SNOW_GRASS) {
          const treeChance = biome === 'forest' ? 0.036 : biome === 'plains' ? 0.007 : 0.015;
          if (r < treeChance && (lx % 2 === 0 || biome === 'forest')) {
            const isSpruce = biome === 'mountains' || (biome === 'forest' && hashCoords(this.seed + 9, wx, wz, 2) > 0.68);
            this.placeTree(wx, h + 1, wz, isSpruce, chunk, existingGetter);
          } else if (surfaceId === BlockId.GRASS && r > 0.84) {
            const flora = r > 0.965 ? BlockId.FLOWER_RED : r > 0.935 ? BlockId.FLOWER_YELLOW : BlockId.TALL_GRASS;
            chunk.setBlock(lx, h + 1, lz, flora);
          }
        }
      }
    }

    // Rare procedural exploration landmarks (strictly chunk-interior to avoid cross-chunk tearing)
    if (Math.abs(chunk.cx) >= 2 || Math.abs(chunk.cz) >= 2) {
      const lmHash = hashCoords(this.seed + 919, chunk.cx, 13, chunk.cz);
      const midH = heights[8 + (8 << 4)];
      const midBiome = biomes[8 + (8 << 4)];
      if (lmHash < 0.045 && midH > SEA_LEVEL + 2 && midH < 90) {
        if (midBiome === 'desert') {
          // Sandstone Shrine with Gold Block & treasure chest
          for (let dz = -2; dz <= 2; dz++) {
            for (let dx = -2; dx <= 2; dx++) {
              chunk.setBlock(8 + dx, midH, 8 + dz, BlockId.SANDSTONE);
              for (let dy = 1; dy <= 5; dy++) chunk.setBlock(8 + dx, midH + dy, 8 + dz, BlockId.AIR);
            }
          }
          for (const [ox, oz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) {
            for (let dy = 1; dy <= 4; dy++) chunk.setBlock(8 + ox, midH + dy, 8 + oz, BlockId.SANDSTONE);
          }
          for (let dz = -2; dz <= 2; dz++) {
            for (let dx = -2; dx <= 2; dx++) {
              chunk.setBlock(8 + dx, midH + 5, 8 + dz, BlockId.SANDSTONE);
            }
          }
          chunk.setBlock(8, midH + 1, 8, BlockId.CHEST);
          chunk.setBlock(8, midH + 1, 7, BlockId.GOLD_BLOCK);
          chunk.setBlock(7, midH + 1, 8, BlockId.TORCH);
          chunk.setBlock(9, midH + 1, 8, BlockId.TORCH);
        } else {
          // Mossy Stone Watchtower Ruin with Ladder & glowing lookout
          for (let dz = -2; dz <= 2; dz++) {
            for (let dx = -2; dx <= 2; dx++) {
              chunk.setBlock(8 + dx, midH, 8 + dz, BlockId.COBBLESTONE);
              for (let dy = 1; dy <= 8; dy++) {
                const wall = Math.abs(dx) === 2 || Math.abs(dz) === 2;
                const doorway = dx === 0 && dz === 2 && (dy === 1 || dy === 2);
                const win = (dx === 0 || dz === 0) && dy === 5;
                if (dy === 7) {
                  chunk.setBlock(8 + dx, midH + dy, 8 + dz, BlockId.STONE_BRICKS);
                } else if (dy === 8) {
                  chunk.setBlock(8 + dx, midH + dy, 8 + dz, wall && (dx + dz) % 2 === 0 ? BlockId.MOSSY_COBBLE : BlockId.AIR);
                } else if (wall && !doorway && !win) {
                  chunk.setBlock(8 + dx, midH + dy, 8 + dz, (dx + dy + dz) % 3 === 0 ? BlockId.MOSSY_COBBLE : BlockId.STONE_BRICKS);
                } else {
                  chunk.setBlock(8 + dx, midH + dy, 8 + dz, BlockId.AIR);
                }
              }
            }
          }
          for (let dy = 1; dy <= 7; dy++) chunk.setBlock(8, midH + dy, 7, BlockId.LADDER);
          chunk.setBlock(8, midH + 1, 8, BlockId.CHEST);
          chunk.setBlock(7, midH + 8, 7, BlockId.TORCH);
          chunk.setBlock(9, midH + 8, 9, BlockId.TORCH);
        }
      }
    }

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

  /** Free pending cross-chunk entries far from loaded area so RAM stays bounded */
  prunePendingOutside(pcx: number, pcz: number, maxRadius = 10): void {
    for (const key of this.pendingBlocks.keys()) {
      const [cx, cz] = key.split(',').map(Number);
      if (Math.abs(cx - pcx) > maxRadius || Math.abs(cz - pcz) > maxRadius) {
        this.pendingBlocks.delete(key);
      }
    }
  }

  /** Dedicated 3D Simplex noise channels per ore type for balanced, discoverable vein clusters! */
  private pickSubsurfaceBlock(wx: number, y: number, wz: number): number {
    // Diamond (deepest, rare gleaming blue veins: Y 4..18)
    if (y >= 4 && y <= 18 && this.noiseDiamond.noise3D(wx * 0.24, y * 0.28, wz * 0.24) > 0.84) {
      return BlockId.DIAMOND_ORE;
    }
    // Redstone (deep glowing crimson veins: Y 4..24)
    if (y >= 4 && y <= 24 && this.noiseRedstone.noise3D(wx * 0.22, y * 0.25, wz * 0.22) > 0.8) {
      return BlockId.REDSTONE_ORE;
    }
    // Gold (mid-deep warm veins: Y 6..38)
    if (y >= 6 && y <= 38 && this.noiseGold.noise3D(wx * 0.2, y * 0.22, wz * 0.2) > 0.79) {
      return BlockId.GOLD_ORE;
    }
    // Iron (steady clusters including caves & rocky mountain cliffs: Y 6..84)
    if (y >= 6 && y <= 84 && this.noiseIron.noise3D(wx * 0.18, y * 0.2, wz * 0.18) > 0.74) {
      return BlockId.IRON_ORE;
    }
    // Coal (abundant in caves & hills: Y 8..92)
    if (y >= 8 && y <= 92 && this.noiseCoal.noise3D(wx * 0.16, y * 0.18, wz * 0.16) > 0.71) {
      return BlockId.COAL_ORE;
    }
    // Gravel pockets
    if (y >= 24 && y <= 66 && this.noiseDetail.noise3D(wx * 0.08, y * 0.12, wz * 0.08) > 0.62) {
      return BlockId.GRAVEL;
    }
    return BlockId.STONE;
  }

  private placeTree(
    wx: number, baseY: number, wz: number, spruce: boolean,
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
