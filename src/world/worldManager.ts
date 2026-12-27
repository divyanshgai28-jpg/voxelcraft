import * as THREE from 'three';
import { BlockId } from '../blocks/blockRegistry';
import {
  CHUNK_SIZE,
  WORLD_HEIGHT,
  blockIndex,
  chunkCoord,
  chunkKey,
  localCoord,
} from '../constants';
import { TileUV } from '../engine/atlas';
import { Chunk } from '../engine/chunk';
import { LightWorldAccess, computeChunkLighting, updateLightAt } from '../engine/lighting';
import { ChunkMaterials, buildChunkMesh } from '../engine/mesher';
import { WorldGenerator } from './worldGen';

export class WorldManager implements LightWorldAccess {
  readonly chunks = new Map<string, Chunk>();
  /** Delta-only edits persisted to IndexedDB: chunkKey -> Map<localIdx, blockId> */
  readonly deltas = new Map<string, Map<number, number>>();
  readonly generator: WorldGenerator;

  private fancyLeaves = true;

  constructor(
    readonly seed: number,
    private readonly scene: THREE.Scene,
    private readonly materials: ChunkMaterials,
    private readonly tileUV: (tile: number) => TileUV,
  ) {
    this.generator = new WorldGenerator(seed);
  }

  setFancyLeaves(fancy: boolean): void {
    if (this.fancyLeaves === fancy) return;
    this.fancyLeaves = fancy;
    for (const c of this.chunks.values()) {
      c.dirty = true;
    }
  }

  loadDeltas(entries: { key: string; edits: [number, number][] }[]): void {
    this.deltas.clear();
    for (const e of entries) {
      const m = new Map<number, number>();
      for (const [idx, id] of e.edits) m.set(idx, id);
      if (m.size > 0) this.deltas.set(e.key, m);
    }
  }

  exportDeltas(): { key: string; edits: [number, number][] }[] {
    const out: { key: string; edits: [number, number][] }[] = [];
    for (const [key, m] of this.deltas) {
      if (m.size > 0) out.push({ key, edits: Array.from(m.entries()) });
    }
    return out;
  }

  getChunk(cx: number, cz: number): Chunk | undefined {
    return this.chunks.get(chunkKey(cx, cz));
  }

  getBlock(wx: number, wy: number, wz: number): number {
    if (wy < 0 || wy >= WORLD_HEIGHT) return BlockId.AIR;
    const c = this.getChunk(chunkCoord(wx), chunkCoord(wz));
    if (!c) return BlockId.AIR;
    return c.getBlock(localCoord(wx), Math.floor(wy), localCoord(wz));
  }

  getSkyLight(wx: number, wy: number, wz: number): number {
    if (wy >= WORLD_HEIGHT) return 15;
    if (wy < 0) return 0;
    const c = this.getChunk(chunkCoord(wx), chunkCoord(wz));
    if (!c) return 15;
    return c.getSkyLight(localCoord(wx), Math.floor(wy), localCoord(wz));
  }

  setSkyLight(wx: number, wy: number, wz: number, val: number): void {
    if (wy < 0 || wy >= WORLD_HEIGHT) return;
    const c = this.getChunk(chunkCoord(wx), chunkCoord(wz));
    if (c) c.setSkyLight(localCoord(wx), Math.floor(wy), localCoord(wz), val);
  }

  getBlockLight(wx: number, wy: number, wz: number): number {
    if (wy < 0 || wy >= WORLD_HEIGHT) return 0;
    const c = this.getChunk(chunkCoord(wx), chunkCoord(wz));
    if (!c) return 0;
    return c.getBlockLight(localCoord(wx), Math.floor(wy), localCoord(wz));
  }

  setBlockLight(wx: number, wy: number, wz: number, val: number): void {
    if (wy < 0 || wy >= WORLD_HEIGHT) return;
    const c = this.getChunk(chunkCoord(wx), chunkCoord(wz));
    if (c) c.setBlockLight(localCoord(wx), Math.floor(wy), localCoord(wz), val);
  }

  markChunkDirtyAt(wx: number, wz: number): void {
    const c = this.getChunk(chunkCoord(wx), chunkCoord(wz));
    if (c) c.dirty = true;
  }

  /**
   * Player or furnace block edit:
   * - Updates chunk typed array and delta map
   * - Runs incremental BFS lighting
   * - Flags adjacent neighbor chunk dirty if touching lx/lz in {0, 15}
   * - Rebuilds affected chunk meshes immediately on the SAME frame (bypasses queue!)
   */
  setBlockImmediate(wx: number, wy: number, wz: number, id: number, recordDelta = true): boolean {
    const iy = Math.floor(wy);
    if (iy < 0 || iy >= WORLD_HEIGHT) return false;
    const cx = chunkCoord(wx);
    const cz = chunkCoord(wz);
    const lx = localCoord(wx);
    const lz = localCoord(wz);
    const chunk = this.getChunk(cx, cz);
    if (!chunk) return false;

    const oldId = chunk.getBlock(lx, iy, lz);
    if (oldId === id) return false;

    chunk.setBlock(lx, iy, lz, id);

    if (recordDelta) {
      let delta = this.deltas.get(chunk.key);
      if (!delta) {
        delta = new Map();
        this.deltas.set(chunk.key, delta);
      }
      delta.set(blockIndex(lx, iy, lz), id);
    }

    updateLightAt(Math.floor(wx), iy, Math.floor(wz), oldId, id, this);

    // Mandatory chunk-border neighbor dirtying & same-frame rebuild
    const toRebuild: Chunk[] = [chunk];
    const checkNeighbor = (ncx: number, ncz: number) => {
      const n = this.getChunk(ncx, ncz);
      if (n) {
        n.dirty = true;
        toRebuild.push(n);
      }
    };
    if (lx === 0) checkNeighbor(cx - 1, cz);
    if (lx === CHUNK_SIZE - 1) checkNeighbor(cx + 1, cz);
    if (lz === 0) checkNeighbor(cx, cz - 1);
    if (lz === CHUNK_SIZE - 1) checkNeighbor(cx, cz + 1);

    for (const c of toRebuild) {
      this.rebuildChunkMesh(c);
    }
    return true;
  }

  ensureChunk(cx: number, cz: number): Chunk {
    const key = chunkKey(cx, cz);
    let c = this.chunks.get(key);
    if (c) return c;

    c = new Chunk(cx, cz);
    this.chunks.set(key, c);
    this.generator.generateChunk(c, (ncx, ncz) => this.getChunk(ncx, ncz));

    // Re-apply saved player delta edits AFTER terrain & cross-chunk trees
    const delta = this.deltas.get(key);
    if (delta) {
      for (const [idx, id] of delta) {
        c.blocks[idx] = id;
      }
    }

    computeChunkLighting(c, this);

    // Mark adjacent chunks dirty so cross-chunk faces cull properly
    const neighbors = [
      this.getChunk(cx - 1, cz),
      this.getChunk(cx + 1, cz),
      this.getChunk(cx, cz - 1),
      this.getChunk(cx, cz + 1),
    ];
    for (const n of neighbors) {
      if (n) n.dirty = true;
    }
    return c;
  }

  rebuildChunkMesh(chunk: Chunk): void {
    if (chunk.lightDirty) {
      computeChunkLighting(chunk, this);
    }
    chunk.disposeMeshes(this.scene);
    const geos = buildChunkMesh(chunk, this, this.tileUV, this.fancyLeaves);
    const bx = chunk.cx * CHUNK_SIZE;
    const bz = chunk.cz * CHUNK_SIZE;

    if (geos.opaque) {
      const m = new THREE.Mesh(geos.opaque, this.materials.opaque);
      m.position.set(bx, 0, bz);
      m.frustumCulled = true;
      m.renderOrder = 0;
      this.scene.add(m);
      chunk.opaqueMesh = m;
    }
    if (geos.transparent) {
      const m = new THREE.Mesh(geos.transparent, this.materials.transparent);
      m.position.set(bx, 0, bz);
      m.frustumCulled = true;
      m.renderOrder = 2;
      this.scene.add(m);
      chunk.transparentMesh = m;
    }
    chunk.dirty = false;
  }

  /**
   * Priority-sorted chunk streaming:
   * - Generates and meshes up to `maxPerFrame` chunks nearest player first
   * - Unloads & disposes GPU geometries outside `renderDistance + 1`
   */
  updateStreaming(playerX: number, playerZ: number, renderDistance: number, maxPerFrame = 3): number {
    const pcx = chunkCoord(playerX);
    const pcz = chunkCoord(playerZ);

    // 1. Collect missing chunks within renderDistance sorted nearest-first
    const missing: Array<{ cx: number; cz: number; d2: number }> = [];
    for (let dz = -renderDistance; dz <= renderDistance; dz++) {
      for (let dx = -renderDistance; dx <= renderDistance; dx++) {
        if (dx * dx + dz * dz > renderDistance * renderDistance + 1) continue;
        const cx = pcx + dx;
        const cz = pcz + dz;
        if (!this.chunks.has(chunkKey(cx, cz))) {
          missing.push({ cx, cz, d2: dx * dx + dz * dz });
        }
      }
    }
    missing.sort((a, b) => a.d2 - b.d2);

    let budget = maxPerFrame;
    for (let i = 0; i < missing.length && budget > 0; i++) {
      const m = missing[i];
      const c = this.ensureChunk(m.cx, m.cz);
      this.rebuildChunkMesh(c);
      budget--;
    }

    // 2. Rebuild any dirty already-loaded chunks nearest-first
    if (budget > 0) {
      const dirty: Array<{ c: Chunk; d2: number }> = [];
      for (const c of this.chunks.values()) {
        if (c.dirty) {
          const dx = c.cx - pcx;
          const dz = c.cz - pcz;
          dirty.push({ c, d2: dx * dx + dz * dz });
        }
      }
      dirty.sort((a, b) => a.d2 - b.d2);
      for (let i = 0; i < dirty.length && budget > 0; i++) {
        this.rebuildChunkMesh(dirty[i].c);
        budget--;
      }
    }

    // 3. Unload chunks outside renderDistance + 1 with explicit geometry.dispose()
    const unloadR = renderDistance + 1;
    for (const [key, c] of this.chunks) {
      const dx = Math.abs(c.cx - pcx);
      const dz = Math.abs(c.cz - pcz);
      if (dx > unloadR || dz > unloadR) {
        c.disposeMeshes(this.scene);
        this.chunks.delete(key);
      }
    }
    this.generator.prunePendingOutside(pcx, pcz, unloadR + 2);

    return this.chunks.size;
  }

  /** Find a guaranteed dry-land safe spawn with open sky (avoid spawning under tree canopies) */
  findSafeSpawn(): { x: number; y: number; z: number } {
    const isClearColumn = (sx: number, sz: number, yStart: number): boolean => {
      for (let y = yStart; y < WORLD_HEIGHT - 1; y++) {
        const b = this.getBlock(sx, y, sz);
        if (b !== BlockId.AIR && b !== BlockId.TALL_GRASS && b !== BlockId.FLOWER_RED && b !== BlockId.FLOWER_YELLOW) {
          return false;
        }
      }
      return true;
    };

    let fallback: { x: number; y: number; z: number } | null = null;
    for (let radius = 0; radius <= 64; radius += 4) {
      const samples = radius === 0 ? [[0, 0]] : [
        [radius, 0], [-radius, 0], [0, radius], [0, -radius],
        [radius, radius], [-radius, radius], [radius, -radius], [-radius, -radius],
      ];
      for (const [sx, sz] of samples) {
        const biome = this.generator.getBiome(sx, sz);
        const h = this.generator.getSurfaceHeight(sx, sz, biome);
        if (h >= 64 && biome !== 'mountains') {
          this.ensureChunk(chunkCoord(sx), chunkCoord(sz));
          const groundY = h;
          const surface = this.getBlock(sx, groundY, sz);
          if (surface !== BlockId.AIR && surface !== BlockId.WATER && isClearColumn(sx, sz, groundY + 1)) {
            const frontClear =
              this.getBlock(sx, groundY + 1, sz - 2) === BlockId.AIR &&
              this.getBlock(sx, groundY + 2, sz - 2) === BlockId.AIR;
            if (frontClear) {
              return { x: sx + 0.5, y: groundY + 1.01, z: sz + 0.5 };
            }
            if (!fallback) fallback = { x: sx + 0.5, y: groundY + 1.01, z: sz + 0.5 };
          }
        }
      }
    }
    if (fallback) return fallback;
    this.ensureChunk(0, 0);
    return { x: 0.5, y: this.generator.getSurfaceHeight(0, 0) + 2, z: 0.5 };
  }

  disposeAll(): void {
    for (const c of this.chunks.values()) {
      c.disposeMeshes(this.scene);
    }
    this.chunks.clear();
  }
}
