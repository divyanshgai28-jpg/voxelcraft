import * as THREE from 'three';
import { BlockId, Tile, getBlockDef } from '../blocks/blockRegistry';
import { ATLAS_SIZE, ATLAS_TILES_PER_ROW, ATLAS_UV_INSET, TILE_SIZE } from '../constants';
import { hashCoords } from '../world/prng';
import { paintItemSprite } from './itemSprites';

export interface TileUV {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

export interface AtlasAssets {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  crackTextures: THREE.CanvasTexture[];
  tileUV: (tile: Tile) => TileUV;
  iconDataUrl: (id: number) => string;
}

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : n | 0;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function shadeRgb(rgb: [number, number, number], factor: number, jitter = 0): [number, number, number] {
  return [
    clampByte(rgb[0] * factor + jitter),
    clampByte(rgb[1] * factor + jitter),
    clampByte(rgb[2] * factor + jitter),
  ];
}

function drawTilePixels(
  ctx: CanvasRenderingContext2D,
  tileIndex: number,
  painter: (x: number, y: number) => [number, number, number, number],
): void {
  const tx = (tileIndex % ATLAS_TILES_PER_ROW) * TILE_SIZE;
  const ty = Math.floor(tileIndex / ATLAS_TILES_PER_ROW) * TILE_SIZE;
  const img = ctx.createImageData(TILE_SIZE, TILE_SIZE);
  const data = img.data;
  for (let y = 0; y < TILE_SIZE; y++) {
    for (let x = 0; x < TILE_SIZE; x++) {
      const [r, g, b, a] = painter(x, y);
      const p = (y * TILE_SIZE + x) * 4;
      data[p] = clampByte(r);
      data[p + 1] = clampByte(g);
      data[p + 2] = clampByte(b);
      data[p + 3] = clampByte(a);
    }
  }
  ctx.putImageData(img, tx, ty);
}

const noise = (seed: number, x: number, y: number): number => hashCoords(seed, x, y, 7);

function paintNoiseTile(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  baseHex: string,
  seed: number,
  variance = 22,
  alpha = 255,
): void {
  const base = hexToRgb(baseHex);
  drawTilePixels(ctx, tile, (x, y) => {
    const n = (noise(seed, x, y) - 0.5) * variance * 2;
    const c = shadeRgb(base, 1, n);
    return [c[0], c[1], c[2], alpha];
  });
}

function paintOreTile(ctx: CanvasRenderingContext2D, tile: Tile, oreHex: string, seed: number): void {
  const stone = hexToRgb('#7f7f7f');
  const ore = hexToRgb(oreHex);
  const oreLight = shadeRgb(ore, 1.22);
  drawTilePixels(ctx, tile, (x, y) => {
    const n = (noise(101, x, y) - 0.5) * 32;
    const v = noise(seed, Math.floor(x / 1), Math.floor(y / 1));
    const cluster =
      (Math.abs(x - 4) + Math.abs(y - 5) <= 2 && v > 0.32) ||
      (Math.abs(x - 10) + Math.abs(y - 4) <= 2 && v > 0.35) ||
      (Math.abs(x - 7) + Math.abs(y - 11) <= 2 && v > 0.28) ||
      (Math.abs(x - 12) + Math.abs(y - 10) <= 1 && v > 0.35);
    if (cluster) {
      const c = v > 0.72 ? oreLight : ore;
      return [c[0], c[1], c[2], 255];
    }
    const c = shadeRgb(stone, 1, n);
    return [c[0], c[1], c[2], 255];
  });
}

function paintGrassTop(ctx: CanvasRenderingContext2D, tile: Tile, seed: number): void {
  const base = hexToRgb('#67a948');
  drawTilePixels(ctx, tile, (x, y) => {
    const cluster = noise(seed, Math.floor(x / 2), Math.floor(y / 2));
    const fine = noise(seed + 11, x, y);
    const blade = fine > 0.84 && y > 0;
    const tone = blade ? 1.12 : 0.90 + cluster * 0.22;
    const c = shadeRgb(base, tone, (fine - 0.5) * 14);
    return [c[0], c[1], c[2], 255];
  });
}

function paintDirtTile(ctx: CanvasRenderingContext2D, tile: Tile, seed: number): void {
  const base = hexToRgb('#845d3f');
  drawTilePixels(ctx, tile, (x, y) => {
    const n = noise(seed, x, y);
    const clump = noise(seed + 9, Math.floor(x / 2), Math.floor(y / 2));
    if (n > 0.93) return [126, 118, 108, 255]; // subtle tiny pebble
    const tone = 0.88 + clump * 0.22;
    const c = shadeRgb(base, tone, (n - 0.5) * 18);
    return [c[0], c[1], c[2], 255];
  });
}

function paintStoneTile(ctx: CanvasRenderingContext2D, tile: Tile, seed: number): void {
  const base = hexToRgb('#808286');
  drawTilePixels(ctx, tile, (x, y) => {
    const strata = Math.sin(y * 0.9 + noise(seed + 3, Math.floor(x / 3), Math.floor(y / 2)) * 2.2);
    const n = noise(seed, x, y);
    const tone = strata > 0.65 ? 1.07 : strata < -0.65 ? 0.9 : 1.0;
    const c = shadeRgb(base, tone, (n - 0.5) * 16);
    return [c[0], c[1], c[2], 255];
  });
}

function paintPlanks(ctx: CanvasRenderingContext2D, tile: Tile, baseHex: string, seed: number): void {
  const base = hexToRgb(baseHex);
  drawTilePixels(ctx, tile, (x, y) => {
    const plank = Math.floor(y / 4);
    const inPlankY = y % 4;
    const jointX = (x + plank * 6 + 3) % 16 === 0 && (plank % 2 === 0 || x > 5);
    if (inPlankY === 0 || jointX) {
      const c = shadeRgb(base, 0.62);
      return [c[0], c[1], c[2], 255];
    }
    const grain = (noise(seed + plank * 7, Math.floor(x / 2), y) - 0.5) * 16;
    const bevel = inPlankY === 1 ? 1.09 : inPlankY === 3 ? 0.92 : 1.0;
    const tone = (plank % 2 === 0 ? 1.03 : 0.95) * bevel;
    const c = shadeRgb(base, tone, grain);
    return [c[0], c[1], c[2], 255];
  });
}

function paintBricks(ctx: CanvasRenderingContext2D, tile: Tile, brickHex: string, mortarHex: string, seed: number): void {
  const brick = hexToRgb(brickHex);
  const mortar = hexToRgb(mortarHex);
  drawTilePixels(ctx, tile, (x, y) => {
    const row = Math.floor(y / 4);
    const offset = (row % 2) * 4;
    if (y % 4 === 0 || (x + offset) % 8 === 0) {
      const g = (noise(seed, x, y) - 0.5) * 14;
      const c = shadeRgb(mortar, 1, g);
      return [c[0], c[1], c[2], 255];
    }
    const g = (noise(seed + row, x, y) - 0.5) * 18;
    const hi = y % 4 === 1 ? 1.08 : 1.0;
    const vary = (0.92 + noise(seed + 55, Math.floor((x + offset) / 8), row) * 0.16) * hi;
    const c = shadeRgb(brick, vary, g);
    return [c[0], c[1], c[2], 255];
  });
}

function paintLogTop(ctx: CanvasRenderingContext2D, tile: Tile, barkHex: string, woodHex: string, seed: number): void {
  const bark = hexToRgb(barkHex);
  const wood = hexToRgb(woodHex);
  drawTilePixels(ctx, tile, (x, y) => {
    const edge = x === 0 || y === 0 || x === 15 || y === 15;
    if (edge) {
      const c = shadeRgb(bark, 1, (noise(seed, x, y) - 0.5) * 20);
      return [c[0], c[1], c[2], 255];
    }
    const dist = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
    const ring = Math.floor(dist) % 2 === 0 ? 0.9 : 1.04;
    const c = shadeRgb(wood, ring, (noise(seed + 2, x, y) - 0.5) * 14);
    return [c[0], c[1], c[2], 255];
  });
}

function paintLeaves(ctx: CanvasRenderingContext2D, tile: Tile, baseHex: string, seed: number): void {
  const base = hexToRgb(baseHex);
  drawTilePixels(ctx, tile, (x, y) => {
    const n = noise(seed, x, y);
    const cl = noise(seed + 4, Math.floor(x / 2), Math.floor(y / 2));
    if (n * 0.7 + cl * 0.3 < 0.24) return [0, 0, 0, 0];
    const tone = cl > 0.72 ? 1.2 : cl > 0.4 ? 1.0 : 0.72;
    const c = shadeRgb(base, tone, (n - 0.5) * 16);
    return [c[0], c[1], c[2], 255];
  });
}

function paintCrossPlant(ctx: CanvasRenderingContext2D, tile: Tile, painter: (x: number, y: number) => [number, number, number, number]): void {
  drawTilePixels(ctx, tile, painter);
}

function paintGrassSide(ctx: CanvasRenderingContext2D, tile: Tile, topHex: string, dirtHex: string, seed: number): void {
  const top = hexToRgb(topHex);
  const dirt = hexToRgb(dirtHex);
  drawTilePixels(ctx, tile, (x, y) => {
    const overhang = 3 + Math.floor(noise(seed, Math.floor(x / 1), 0) * 3.2);
    if (y < overhang) {
      const f = y === 0 ? 1.12 : y === overhang - 1 ? 0.82 : 0.98;
      const c = shadeRgb(top, f, (noise(seed + 1, x, y) - 0.5) * 16);
      return [c[0], c[1], c[2], 255];
    }
    // Crisp contact shadow right under grass overhang
    const lipShadow = y === overhang ? 0.76 : 1.0;
    const n = noise(seed + 2, x, y);
    if (y > overhang + 1 && n > 0.94) return [124, 116, 106, 255];
    const clump = noise(seed + 9, Math.floor(x / 2), Math.floor(y / 2));
    const c = shadeRgb(dirt, lipShadow * (0.9 + clump * 0.2), (n - 0.5) * 18);
    return [c[0], c[1], c[2], 255];
  });
}

function paintCobble(ctx: CanvasRenderingContext2D, tile: Tile, mossy: boolean): void {
  const stone = hexToRgb('#7f8286');
  const moss = hexToRgb('#4e8238');
  drawTilePixels(ctx, tile, (x, y) => {
    const row = Math.floor(y / 4);
    const ox = (row % 2) * 2;
    const rx = (x + ox) % 16;
    const gx = Math.floor(rx / 5);
    const border = y % 4 === 0 || rx % 5 === 0 || ((gx + row) % 3 === 0 && y % 4 === 3 && rx % 5 === 4);
    const n = noise(311 + gx * 3 + row * 11, x, y);
    if (mossy && (n > 0.64 || (border && n > 0.34))) {
      const c = shadeRgb(moss, border ? 0.72 : 1.05, (n - 0.5) * 22);
      return [c[0], c[1], c[2], 255];
    }
    const bevel = y % 4 === 1 ? 1.1 : y % 4 === 3 ? 0.88 : 1.0;
    const f = border ? 0.60 : (0.90 + (noise(317, gx, row) - 0.5) * 0.24) * bevel;
    const c = shadeRgb(stone, f, (n - 0.5) * 14);
    return [c[0], c[1], c[2], 255];
  });
}

export function createAtlas(): AtlasAssets {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_SIZE;
  canvas.height = ATLAS_SIZE;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, ATLAS_SIZE, ATLAS_SIZE);

  // Row 0
  paintGrassTop(ctx, Tile.GRASS_TOP, 1);
  paintGrassSide(ctx, Tile.GRASS_SIDE, '#67a948', '#845d3f', 2);
  paintDirtTile(ctx, Tile.DIRT, 3);
  paintStoneTile(ctx, Tile.STONE, 4);
  paintCobble(ctx, Tile.COBBLESTONE, false);
  paintNoiseTile(ctx, Tile.BEDROCK, '#3b3b3b', 6, 36);
  paintNoiseTile(ctx, Tile.SAND, '#dfd19f', 7, 16);
  paintNoiseTile(ctx, Tile.SANDSTONE_TOP, '#d9c88c', 8, 12);

  // Sandstone side with horizontal strata
  drawTilePixels(ctx, Tile.SANDSTONE_SIDE, (x, y) => {
    const base = hexToRgb(y < 3 ? '#e2d39d' : y === 3 || y === 12 ? '#bfa96a' : '#d8c88d');
    const c = shadeRgb(base, 1, (noise(9, x, y) - 0.5) * 14);
    return [c[0], c[1], c[2], 255];
  });
  paintLogTop(ctx, Tile.OAK_LOG_TOP, '#5a4326', '#b38d5c', 10);
  // Oak log side bark ridges
  drawTilePixels(ctx, Tile.OAK_LOG_SIDE, (x, y) => {
    const bark = hexToRgb('#674e2f');
    const ridge = x % 3 === 0 ? 0.78 : x % 3 === 1 ? 1.06 : 0.94;
    const c = shadeRgb(bark, ridge, (noise(11, x, y) - 0.5) * 20);
    return [c[0], c[1], c[2], 255];
  });
  paintPlanks(ctx, Tile.OAK_PLANKS, '#b38b59', 12);
  paintLeaves(ctx, Tile.OAK_LEAVES, '#3f8f29', 13);

  // Water tile with subtle caustic waves
  drawTilePixels(ctx, Tile.WATER, (x, y) => {
    const wave = Math.sin((x * 0.8 + y * 0.5)) * 14 + Math.cos((y * 1.1 - x * 0.4)) * 10;
    return [clampByte(54 + wave * 0.5), clampByte(116 + wave), clampByte(224 + wave * 0.8), 185];
  });

  // Glass with crisp white specular border
  drawTilePixels(ctx, Tile.GLASS, (x, y) => {
    const border = x === 0 || y === 0 || x === 15 || y === 15;
    if (border) return [218, 240, 248, 235];
    if ((x === 3 && y === 3) || (x === 4 && y === 2) || (x === 2 && y === 4) || (x === 12 && y === 11)) {
      return [240, 252, 255, 190];
    }
    return [185, 224, 238, 42];
  });

  paintNoiseTile(ctx, Tile.GRAVEL, '#89827e', 16, 30);

  // Row 1: Ores & functional blocks
  paintOreTile(ctx, Tile.COAL_ORE, '#222222', 20);
  paintOreTile(ctx, Tile.IRON_ORE, '#cfa583', 21);
  paintOreTile(ctx, Tile.GOLD_ORE, '#f2cf46', 22);
  paintOreTile(ctx, Tile.REDSTONE_ORE, '#d62828', 23);
  paintOreTile(ctx, Tile.DIAMOND_ORE, '#4ae6e0', 24);

  // Crafting table top (crisp 3x3 beveled carpentry grid)
  drawTilePixels(ctx, Tile.CRAFTING_TOP, (x, y) => {
    const border = x === 0 || y === 0 || x === 15 || y === 15;
    const grid = x === 5 || x === 10 || y === 5 || y === 10;
    const base = hexToRgb(border ? '#5a3a1c' : grid ? '#3e2711' : '#a87442');
    const bevel = !border && (x % 5 === 1 || y % 5 === 1) ? 1.1 : 1.0;
    const c = shadeRgb(base, bevel, (noise(25, x, y) - 0.5) * 12);
    return [c[0], c[1], c[2], 255];
  });
  drawTilePixels(ctx, Tile.CRAFTING_SIDE, (x, y) => {
    if (x === 0 || x === 15 || y === 15) return [86, 54, 26, 255];
    if (y < 3) {
      const c = shadeRgb(hexToRgb(y === 2 ? '#58371a' : '#7b512b'), 1, (noise(26, x, y) - 0.5) * 12);
      return [c[0], c[1], c[2], 255];
    }
    // Hammer (left) + pliers/chisel (right) on paneled workbench side
    const hammerHead = y >= 5 && y <= 7 && x >= 3 && x <= 7;
    const hammerHandle = y >= 8 && y <= 13 && x === 5;
    const chiselTip = y >= 5 && y <= 8 && x >= 10 && x <= 11;
    const chiselHandle = y >= 9 && y <= 13 && x >= 10 && x <= 11;
    if (hammerHead) return y === 5 ? [168, 174, 184, 255] : [104, 110, 118, 255];
    if (hammerHandle) return [92, 62, 34, 255];
    if (chiselTip) return [184, 190, 198, 255];
    if (chiselHandle) return [124, 52, 38, 255];
    const inPlank = y % 4;
    const c = shadeRgb(hexToRgb('#b2824e'), inPlank === 0 ? 0.72 : inPlank === 1 ? 1.06 : 0.98, (noise(26, x, y) - 0.5) * 12);
    return [c[0], c[1], c[2], 255];
  });
  drawTilePixels(ctx, Tile.CRAFTING_FRONT, (x, y) => {
    if (x === 0 || x === 15 || y === 15) return [86, 54, 26, 255];
    if (y < 3) {
      const c = shadeRgb(hexToRgb(y === 2 ? '#58371a' : '#7b512b'), 1, (noise(27, x, y) - 0.5) * 12);
      return [c[0], c[1], c[2], 255];
    }
    // Clean diagonal hand saw hanging on the front of the workbench
    const sawHandle = x >= 3 && x <= 5 && y >= 5 && y <= 7;
    const sawBlade = y >= 6 && y <= 11 && x >= 6 && x <= 12 && Math.abs((x - 6) - (y - 6)) <= 2;
    if (sawHandle) return [132, 64, 34, 255];
    if (sawBlade) return y === 11 || x === 12 ? [118, 126, 136, 255] : [192, 198, 206, 255];
    const inPlank = y % 4;
    const c = shadeRgb(hexToRgb('#b2824e'), inPlank === 0 ? 0.72 : inPlank === 1 ? 1.06 : 0.98, (noise(27, x, y) - 0.5) * 12);
    return [c[0], c[1], c[2], 255];
  });

  // Furnace tiles
  paintNoiseTile(ctx, Tile.FURNACE_TOP, '#6c6c6c', 28, 20);
  paintNoiseTile(ctx, Tile.FURNACE_SIDE, '#707070', 29, 20);
  const paintFurnaceFront = (tile: Tile, lit: boolean) => {
    drawTilePixels(ctx, tile, (x, y) => {
      const opening = x >= 4 && x <= 11 && ((y >= 4 && y <= 7) || (y >= 10 && y <= 13));
      if (opening) {
        if (lit && y >= 10) {
          const glow = noise(31, x, y);
          return glow > 0.55 ? [255, 224, 92, 255] : [255, 118, 28, 255];
        }
        return [28, 28, 30, 255];
      }
      const base = hexToRgb('#727272');
      const frame = (x === 3 || x === 12) && y >= 3 && y <= 14;
      const c = shadeRgb(base, frame ? 0.76 : 1.0, (noise(30, x, y) - 0.5) * 18);
      return [c[0], c[1], c[2], 255];
    });
  };
  paintFurnaceFront(Tile.FURNACE_FRONT, false);
  paintFurnaceFront(Tile.FURNACE_FRONT_LIT, true);

  // Torch tile
  drawTilePixels(ctx, Tile.TORCH, (x, y) => {
    if (x >= 7 && x <= 8 && y >= 6 && y <= 15) return y % 2 === 0 ? [126, 86, 44, 255] : [102, 66, 30, 255];
    if (x >= 6 && x <= 9 && y >= 2 && y <= 6) {
      if (x >= 7 && x <= 8 && y >= 3 && y <= 5) return [255, 245, 175, 255];
      return [255, 152, 42, 255];
    }
    return [0, 0, 0, 0];
  });

  // Glowstone
  drawTilePixels(ctx, Tile.GLOWSTONE, (x, y) => {
    const n = noise(33, x, y);
    if (n > 0.7) return [255, 242, 168, 255];
    if (n > 0.35) return [236, 186, 78, 255];
    return [162, 108, 42, 255];
  });

  paintBricks(ctx, Tile.BRICKS, '#9f463a', '#bfb4a5', 34);
  paintNoiseTile(ctx, Tile.SNOW, '#f2f7fc', 35, 10);

  // Row 2
  paintGrassSide(ctx, Tile.SNOW_GRASS_SIDE, '#f0f6fb', '#866043', 36);
  drawTilePixels(ctx, Tile.CACTUS_TOP, (x, y) => {
    const edge = x === 0 || y === 0 || x === 15 || y === 15;
    const base = hexToRgb(edge ? '#336a23' : '#559c3c');
    const c = shadeRgb(base, 1, (noise(37, x, y) - 0.5) * 18);
    return [c[0], c[1], c[2], 255];
  });
  drawTilePixels(ctx, Tile.CACTUS_SIDE, (x, y) => {
    const stripe = x % 4 === 0 ? 0.78 : x % 4 === 2 ? 1.1 : 0.96;
    const spine = (x % 4 === 0 && (y + x) % 5 === 0);
    if (spine) return [224, 224, 198, 255];
    const base = hexToRgb('#4f9236');
    const c = shadeRgb(base, stripe, (noise(38, x, y) - 0.5) * 16);
    return [c[0], c[1], c[2], 255];
  });

  paintCrossPlant(ctx, Tile.TALL_GRASS, (x, y) => {
    const blade =
      (x === 3 && y >= 7) || (x === 4 && y >= 10) ||
      (x === 6 && y >= 5) || (x === 7 && y >= 8) ||
      (x === 9 && y >= 4) || (x === 10 && y >= 9) ||
      (x === 12 && y >= 6) || (x === 13 && y >= 11) ||
      (x === 5 && y >= 12) || (x === 11 && y >= 12);
    if (!blade) return [0, 0, 0, 0];
    const shade = 0.72 + (15 - y) * 0.035;
    const c = shadeRgb([92, 160, 56], shade, (noise(39, x, y) - 0.5) * 14);
    return [c[0], c[1], c[2], 255];
  });
  paintCrossPlant(ctx, Tile.FLOWER_RED, (x, y) => {
    if (x >= 7 && x <= 8 && y >= 8) return [56, 128, 42, 255];
    if (x === 6 && y === 12) return [72, 148, 48, 255];
    if (x >= 5 && x <= 10 && y >= 4 && y <= 8 && !(x === 5 && y === 4) && !(x === 10 && y === 4)) {
      return x >= 7 && x <= 8 && y === 6 ? [50, 20, 20, 255] : [220, 42, 38, 255];
    }
    return [0, 0, 0, 0];
  });
  paintCrossPlant(ctx, Tile.FLOWER_YELLOW, (x, y) => {
    if (x === 7 && y >= 8) return [60, 134, 44, 255];
    if (x === 8 && y >= 11) return [72, 148, 48, 255];
    if (x >= 6 && x <= 9 && y >= 4 && y <= 7) {
      return x === 7 && y === 6 ? [210, 152, 20, 255] : [248, 218, 46, 255];
    }
    return [0, 0, 0, 0];
  });
  paintCrossPlant(ctx, Tile.SAPLING, (x, y) => {
    if (x >= 7 && x <= 8 && y >= 9) return [110, 74, 38, 255];
    if (Math.abs(x - 7.5) + Math.abs(y - 6) <= 4.2 && y <= 10 && noise(42, x, y) > 0.25) {
      return noise(43, x, y) > 0.6 ? [98, 168, 56, 255] : [58, 124, 38, 255];
    }
    return [0, 0, 0, 0];
  });

  // Bookshelf
  drawTilePixels(ctx, Tile.BOOKSHELF, (x, y) => {
    if (y < 2 || y > 13 || y === 7 || y === 8) {
      const c = shadeRgb(hexToRgb('#b38b59'), 1, (noise(44, x, y) - 0.5) * 14);
      return [c[0], c[1], c[2], 255];
    }
    const colors = ['#9b2f2a', '#2b5f8c', '#3c7a3e', '#d19a2e', '#6f4e2e'];
    const idx = Math.floor((x + (y > 8 ? 2 : 0)) / 3) % colors.length;
    const spine = (x + (y > 8 ? 2 : 0)) % 3 === 0 ? 0.72 : 1.0;
    const c = shadeRgb(hexToRgb(colors[idx]), spine, 0);
    return [c[0], c[1], c[2], 255];
  });

  const paintMetalBlock = (tile: Tile, hex: string, seed: number) => {
    const base = hexToRgb(hex);
    drawTilePixels(ctx, tile, (x, y) => {
      const border = x === 0 || y === 0 || x === 15 || y === 15;
      const hi = x === 1 || y === 1;
      const f = border ? 0.78 : hi ? 1.15 : 1.0;
      const c = shadeRgb(base, f, (noise(seed, x, y) - 0.5) * 12);
      return [c[0], c[1], c[2], 255];
    });
  };
  paintMetalBlock(Tile.IRON_BLOCK, '#d8d8d8', 45);
  paintMetalBlock(Tile.GOLD_BLOCK, '#f5d242', 46);
  paintMetalBlock(Tile.DIAMOND_BLOCK, '#4ee6e0', 47);
  paintNoiseTile(ctx, Tile.OBSIDIAN, '#231636', 48, 20);
  paintNoiseTile(ctx, Tile.CLAY, '#9ca5b5', 49, 16);

  // Spruce log & leaves
  drawTilePixels(ctx, Tile.SPRUCE_LOG_SIDE, (x, y) => {
    const bark = hexToRgb('#46321f');
    const ridge = x % 4 === 0 ? 0.72 : 1.0;
    const c = shadeRgb(bark, ridge, (noise(50, x, y) - 0.5) * 18);
    return [c[0], c[1], c[2], 255];
  });
  paintLeaves(ctx, Tile.SPRUCE_LEAVES, '#2a623c', 51);
  paintNoiseTile(ctx, Tile.WOOL_WHITE, '#ececec', 52, 12);

  // Row 3
  paintNoiseTile(ctx, Tile.WOOL_RED, '#c5322e', 53, 14);
  paintNoiseTile(ctx, Tile.WOOL_BLUE, '#2d50c6', 54, 14);
  paintNoiseTile(ctx, Tile.WOOL_GREEN, '#3a8f34', 55, 14);
  paintNoiseTile(ctx, Tile.WOOL_YELLOW, '#ebd038', 56, 14);
  paintNoiseTile(ctx, Tile.DIRT_PATH_TOP, '#a4834b', 57, 16);
  paintCobble(ctx, Tile.MOSSY_COBBLE, true);
  paintBricks(ctx, Tile.STONE_BRICKS, '#828282', '#525252', 58);

  drawTilePixels(ctx, Tile.CHEST_TOP, (x, y) => {
    const rim = x === 0 || x === 15 || y === 0 || y === 15;
    const strap = x === 1 || x === 14 || y === 1 || y === 14;
    if (rim) return [48, 30, 14, 255];
    if (strap) return [88, 60, 30, 255];
    const c = shadeRgb(hexToRgb('#b67f3c'), y % 4 === 0 ? 0.90 : y % 4 === 1 ? 1.06 : 1.0, (noise(59, x, y) - 0.5) * 12);
    return [c[0], c[1], c[2], 255];
  });
  drawTilePixels(ctx, Tile.CHEST_SIDE, (x, y) => {
    if (x === 0 || x === 15 || y === 0 || y === 15 || y === 5) return [48, 30, 14, 255];
    const band = x === 1 || x === 14 || y === 1 || y === 14;
    if (band) return [92, 62, 30, 255];
    const c = shadeRgb(hexToRgb('#a46e31'), y < 5 ? 1.08 : y === 6 ? 0.85 : 0.95, (noise(60, x, y) - 0.5) * 12);
    return [c[0], c[1], c[2], 255];
  });
  drawTilePixels(ctx, Tile.CHEST_FRONT, (x, y) => {
    if (x >= 6 && x <= 9 && y >= 4 && y <= 8) {
      if (x === 6 || x === 9 || y === 8) return [124, 96, 30, 255];
      return y === 5 ? [252, 224, 108, 255] : [206, 168, 52, 255]; // gleaming brass clasp
    }
    if (x === 0 || x === 15 || y === 0 || y === 15 || y === 5) return [48, 30, 14, 255];
    const band = x === 1 || x === 14 || y === 1 || y === 14;
    if (band) return [92, 62, 30, 255];
    const c = shadeRgb(hexToRgb('#a97335'), y < 5 ? 1.08 : y === 6 ? 0.85 : 0.95, (noise(61, x, y) - 0.5) * 12);
    return [c[0], c[1], c[2], 255];
  });
  drawTilePixels(ctx, Tile.LADDER, (x, y) => {
    const rail = x === 2 || x === 3 || x === 12 || x === 13;
    const rung = (y === 2 || y === 3 || y === 7 || y === 8 || y === 12 || y === 13) && x >= 1 && x <= 14;
    if (!rail && !rung) return [0, 0, 0, 0];
    const c = shadeRgb(hexToRgb(rung && !rail ? '#b3834a' : '#8b5f32'), 1, (noise(62, x, y) - 0.5) * 16);
    return [c[0], c[1], c[2], 255];
  });

  drawTilePixels(ctx, Tile.TNT_TOP, (x, y) => {
    const c = shadeRgb(hexToRgb(x % 4 === 0 || y % 4 === 0 ? '#a82a24' : '#db372e'), 1, (noise(63, x, y) - 0.5) * 14);
    return [c[0], c[1], c[2], 255];
  });
  drawTilePixels(ctx, Tile.TNT_SIDE, (x, y) => {
    if (y >= 5 && y <= 10) {
      const band = hexToRgb('#ece7dc');
      const letter =
        y >= 6 && y <= 9 &&
        ((x >= 2 && x <= 4 && (y === 6 || x === 3)) ||
         (x >= 6 && x <= 9 && (x === 6 || x === 9 || x === y - 0)) ||
         (x >= 11 && x <= 13 && (y === 6 || x === 12)));
      if (letter) return [28, 28, 28, 255];
      return [band[0], band[1], band[2], 255];
    }
    const c = shadeRgb(hexToRgb('#db372e'), x % 2 === 0 ? 0.94 : 1.04, (noise(64, x, y) - 0.5) * 14);
    return [c[0], c[1], c[2], 255];
  });
  paintNoiseTile(ctx, Tile.SANDSTONE_BOTTOM, '#cbb97e', 65, 16);
  drawTilePixels(ctx, Tile.ICE, (x, y) => {
    const streak = (x + y) % 7 === 0 ? 1.15 : 1.0;
    const c = shadeRgb(hexToRgb('#9fd4f5'), streak, (noise(66, x, y) - 0.5) * 14);
    return [c[0], c[1], c[2], 205];
  });

  // Row 4: Cozy Bed (crisp white pillow + quilted crimson blanket + oak frame)
  drawTilePixels(ctx, Tile.BED_TOP, (x, y) => {
    const frame = x === 0 || x === 15 || y === 0 || y === 15;
    if (frame) return [132, 86, 46, 255];
    if (y >= 1 && y <= 4) {
      const p = (noise(67, x, y) - 0.5) * 12;
      return [clampByte(242 + p), clampByte(240 + p), clampByte(234 + p), 255];
    }
    const quilt = (x + y) % 4 === 0 ? 0.9 : 1.04;
    const c = shadeRgb(hexToRgb('#c8362e'), quilt, (noise(68, x, y) - 0.5) * 14);
    return [c[0], c[1], c[2], 255];
  });
  drawTilePixels(ctx, Tile.BED_SIDE, (x, y) => {
    if (y <= 6) {
      return y === 6 ? [154, 34, 30, 255] : [202, 54, 46, 255];
    }
    if (y <= 11) return [142, 96, 52, 255];
    if ((x >= 1 && x <= 3) || (x >= 12 && x <= 14)) return [104, 68, 34, 255];
    return [0, 0, 0, 0];
  });

  // Molten Lava (vivid orange-gold magma veins)
  drawTilePixels(ctx, Tile.LAVA, (x, y) => {
    const w = Math.sin(x * 0.7 + y * 0.35) * 0.5 + Math.cos(y * 0.85 - x * 0.4) * 0.5;
    const n = (noise(71, x, y) - 0.5) * 0.3;
    const hot = w + n;
    if (hot > 0.45) return [255, 224, 68, 255];
    if (hot > 0.0) return [245, 118, 20, 255];
    return [198, 52, 12, 255];
  });

  // Oak Door bottom half (recessed wood panels + iron hinge + waist-height brass doorknob)
  drawTilePixels(ctx, Tile.OAK_DOOR, (x, y) => {
    if (x === 0 || x === 15 || y === 15) return [72, 46, 22, 255];
    if (x <= 1 && (y >= 4 && y <= 6 || y >= 11 && y <= 13)) return [64, 68, 74, 255]; // iron hinges
    if (x >= 11 && x <= 13 && y >= 1 && y <= 3) {
      return x === 12 && y === 2 ? [252, 226, 114, 255] : [188, 152, 42, 255]; // brass doorknob
    }
    const panelFrame = (y >= 4 && y <= 12) && (x === 3 || x === 6 || x === 9 || x === 12);
    const panelInner = (y >= 5 && y <= 11) && ((x >= 4 && x <= 5) || (x >= 10 && x <= 11));
    if (y === 4 || y === 12) {
      if ((x >= 3 && x <= 6) || (x >= 9 && x <= 12)) return [78, 52, 26, 255];
    }
    if (panelFrame) return [84, 56, 28, 255];
    const baseHex = panelInner ? '#936434' : '#b2824b';
    const c = shadeRgb(hexToRgb(baseHex), x % 4 === 0 ? 0.94 : 1.0, (noise(72, x, y) - 0.5) * 12);
    return [c[0], c[1], c[2], 255];
  });

  // Oak Door top half (4 framed cutout window panes so players can peek inside!)
  drawTilePixels(ctx, Tile.OAK_DOOR_TOP, (x, y) => {
    if (x === 0 || x === 15 || y === 0) return [72, 46, 22, 255];
    if (x <= 1 && y >= 5 && y <= 7) return [64, 68, 74, 255]; // upper iron hinge
    const winX = (x >= 3 && x <= 6) || (x >= 9 && x <= 12);
    const winY = (y >= 3 && y <= 6) || (y >= 9 && y <= 12);
    if (winX && winY) return [0, 0, 0, 0]; // crisp cutout window panes!
    const winTrim =
      ((x === 2 || x === 7 || x === 8 || x === 13) && y >= 2 && y <= 13) ||
      ((y === 2 || y === 7 || y === 8 || y === 13) && x >= 2 && x <= 13);
    const baseHex = winTrim ? '#8f6030' : '#b2824b';
    const c = shadeRgb(hexToRgb(baseHex), x % 4 === 0 ? 0.94 : 1.0, (noise(79, x, y) - 0.5) * 12);
    return [c[0], c[1], c[2], 255];
  });

  // Dry & Hydrated Farmland (furrowed soil rows)
  drawTilePixels(ctx, Tile.FARMLAND, (x, y) => {
    const furrow = y % 4 === 1 || y % 4 === 2;
    const c = shadeRgb(hexToRgb(furrow ? '#6e4c2e' : '#855c37'), 1, (noise(73, x, y) - 0.5) * 14);
    return [c[0], c[1], c[2], 255];
  });
  drawTilePixels(ctx, Tile.FARMLAND_WET, (x, y) => {
    const furrow = y % 4 === 1 || y % 4 === 2;
    const c = shadeRgb(hexToRgb(furrow ? '#3c2514' : '#4e331e'), 1, (noise(74, x, y) - 0.5) * 10);
    return [c[0], c[1], c[2], 255];
  });

  // 3 Wheat growth stages (sprout -> growing green-gold -> ripe golden!)
  const paintWheat = (tile: Tile, height: number, hexMain: string, hexTip: string) => {
    drawTilePixels(ctx, tile, (x, y) => {
      if (y < 16 - height) return [0, 0, 0, 0];
      if ((x === 2 || x === 5 || x === 8 || x === 11 || x === 13) && y >= 16 - height + ((x * 3) % 3)) {
        const tip = y <= 16 - height + 3;
        const c = hexToRgb(tip ? hexTip : hexMain);
        return [c[0], c[1], c[2], 255];
      }
      return [0, 0, 0, 0];
    });
  };
  paintWheat(Tile.WHEAT_1, 5, '#4e912d', '#7cc246');
  paintWheat(Tile.WHEAT_2, 10, '#69992b', '#c6c942');
  paintWheat(Tile.WHEAT_3, 15, '#c99b2a', '#fae052');

  // Main Three.js atlas texture (NearestFilter, NO mipmaps, SRGBColorSpace)
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false; // matches canvas top-left origin directly
  texture.needsUpdate = true;

  // UV lookup with mandatory 0.25px / atlasSize inset to prevent tile bleeding
  const tileUV = (tile: Tile): TileUV => {
    const tx = tile % ATLAS_TILES_PER_ROW;
    const ty = Math.floor(tile / ATLAS_TILES_PER_ROW);
    const step = 1 / ATLAS_TILES_PER_ROW;
    return {
      u0: tx * step + ATLAS_UV_INSET,
      v0: ty * step + ATLAS_UV_INSET,
      u1: (tx + 1) * step - ATLAS_UV_INSET,
      v1: (ty + 1) * step - ATLAS_UV_INSET,
    };
  };

  // Build 10 breaking crack overlay textures (stages 0..9)
  const crackTextures: THREE.CanvasTexture[] = [];
  for (let stage = 0; stage < 10; stage++) {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 16;
    const cctx = c.getContext('2d')!;
    cctx.clearRect(0, 0, 16, 16);
    const branches = 2 + stage * 2;
    for (let b = 0; b < branches; b++) {
      let cx = 8 + Math.floor((noise(700 + b, stage, 1) - 0.5) * 4);
      let cy = 8 + Math.floor((noise(700 + b, stage, 2) - 0.5) * 4);
      const len = 2 + Math.floor((stage + 1) * 0.9);
      for (let s = 0; s < len; s++) {
        if (cx >= 0 && cx < 16 && cy >= 0 && cy < 16) {
          cctx.fillStyle = `rgba(10,10,10,${0.48 + stage * 0.04})`;
          cctx.fillRect(cx, cy, 1, 1);
        }
        cx += Math.floor(noise(800 + b * 17, stage, s) * 3) - 1;
        cy += Math.floor(noise(900 + b * 17, stage, s) * 3) - 1;
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    crackTextures.push(tex);
  }

  // Lazy cached procedural icon data URLs for hotbar / inventory / recipe book
  const iconCache = new Map<number, string>();
  const iconDataUrl = (id: number): string => {
    const cached = iconCache.get(id);
    if (cached) return cached;
    const ic = document.createElement('canvas');
    ic.width = 32;
    ic.height = 32;
    const ictx = ic.getContext('2d')!;
    ictx.imageSmoothingEnabled = false;

    const small = document.createElement('canvas');
    small.width = 16;
    small.height = 16;
    const sctx = small.getContext('2d')!;

    if (id > 0 && id < 200) {
      const def = getBlockDef(id);
      if (def.shape === 'door' || def.shape === 'door_open') {
        const txT = (Tile.OAK_DOOR_TOP % ATLAS_TILES_PER_ROW) * TILE_SIZE;
        const tyT = Math.floor(Tile.OAK_DOOR_TOP / ATLAS_TILES_PER_ROW) * TILE_SIZE;
        const txB = (Tile.OAK_DOOR % ATLAS_TILES_PER_ROW) * TILE_SIZE;
        const tyB = Math.floor(Tile.OAK_DOOR / ATLAS_TILES_PER_ROW) * TILE_SIZE;
        ictx.drawImage(canvas, txT, tyT, 16, 16, 9, 2, 14, 14);
        ictx.drawImage(canvas, txB, tyB, 16, 16, 9, 16, 14, 14);
      } else if (def.shape === 'cross' || def.shape === 'torch' || def.shape === 'ladder') {
        const tx = (def.tiles.side % ATLAS_TILES_PER_ROW) * TILE_SIZE;
        const ty = Math.floor(def.tiles.side / ATLAS_TILES_PER_ROW) * TILE_SIZE;
        ictx.drawImage(canvas, tx, ty, 16, 16, 2, 2, 28, 28);
      } else {
        // Isometric 3-face cube preview drawn cleanly from actual atlas tiles
        const topTile = def.tiles.top;
        const sideTile = def.tiles.front ?? def.tiles.side;
        const drawFace = (tile: Tile, pts: [number, number, number, number, number, number], shade: number) => {
          const tx = (tile % ATLAS_TILES_PER_ROW) * TILE_SIZE;
          const ty = Math.floor(tile / ATLAS_TILES_PER_ROW) * TILE_SIZE;
          ictx.save();
          ictx.transform(pts[0], pts[1], pts[2], pts[3], pts[4], pts[5]);
          ictx.drawImage(canvas, tx, ty, 16, 16, 0, 0, 16, 16);
          ictx.fillStyle = `rgba(0,0,0,${1 - shade})`;
          ictx.fillRect(0, 0, 16, 16);
          ictx.restore();
        };
        // Top diamond
        drawFace(topTile, [0.875, 0.4375, -0.875, 0.4375, 16, 2], 1.0);
        // Left face
        drawFace(sideTile, [0.875, 0.4375, 0, 0.875, 2, 9], 0.8);
        // Right face
        drawFace(sideTile, [0.875, -0.4375, 0, 0.875, 16, 16], 0.65);
        // Silence unused blockId check warning
        if (id === BlockId.GLASS || id === BlockId.ICE) {
          ictx.strokeStyle = 'rgba(255,255,255,0.45)';
          ictx.lineWidth = 1;
          ictx.strokeRect(1, 1, 30, 30);
        }
      }
    } else {
      sctx.imageSmoothingEnabled = false;
      if (paintItemSprite(sctx, id)) {
        ictx.drawImage(small, 0, 0, 32, 32);
      }
    }

    const url = ic.toDataURL();
    iconCache.set(id, url);
    return url;
  };

  return { canvas, texture, crackTextures, tileUV, iconDataUrl };
}
