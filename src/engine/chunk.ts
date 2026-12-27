import * as THREE from 'three';
import { CHUNK_SIZE, CHUNK_VOLUME, WORLD_HEIGHT, blockIndex } from '../constants';

export class Chunk {
  readonly cx: number;
  readonly cz: number;
  readonly key: string;
  readonly blocks: Uint8Array;
  /** Packed lighting: high nibble (bits 4..7) = skylight 0..15, low nibble (bits 0..3) = blocklight 0..15 */
  readonly light: Uint8Array;

  opaqueMesh: THREE.Mesh | null = null;
  transparentMesh: THREE.Mesh | null = null;
  dirty = true;
  lightDirty = true;
  generated = false;

  constructor(cx: number, cz: number) {
    this.cx = cx;
    this.cz = cz;
    this.key = `${cx},${cz}`;
    this.blocks = new Uint8Array(CHUNK_VOLUME);
    this.light = new Uint8Array(CHUNK_VOLUME);
  }

  getBlock(lx: number, y: number, lz: number): number {
    if (y < 0 || y >= WORLD_HEIGHT || lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) {
      return 0;
    }
    return this.blocks[blockIndex(lx, y, lz)];
  }

  setBlock(lx: number, y: number, lz: number, id: number): void {
    if (y < 0 || y >= WORLD_HEIGHT || lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) {
      return;
    }
    this.blocks[blockIndex(lx, y, lz)] = id;
    this.dirty = true;
  }

  getSkyLight(lx: number, y: number, lz: number): number {
    if (y >= WORLD_HEIGHT) return 15;
    if (y < 0 || lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) return 0;
    return (this.light[blockIndex(lx, y, lz)] >> 4) & 0xf;
  }

  setSkyLight(lx: number, y: number, lz: number, value: number): void {
    if (y < 0 || y >= WORLD_HEIGHT || lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) return;
    const idx = blockIndex(lx, y, lz);
    this.light[idx] = ((value & 0xf) << 4) | (this.light[idx] & 0xf);
  }

  getBlockLight(lx: number, y: number, lz: number): number {
    if (y < 0 || y >= WORLD_HEIGHT || lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) return 0;
    return this.light[blockIndex(lx, y, lz)] & 0xf;
  }

  setBlockLight(lx: number, y: number, lz: number, value: number): void {
    if (y < 0 || y >= WORLD_HEIGHT || lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) return;
    const idx = blockIndex(lx, y, lz);
    this.light[idx] = (this.light[idx] & 0xf0) | (value & 0xf);
  }

  disposeMeshes(scene: THREE.Scene): void {
    if (this.opaqueMesh) {
      scene.remove(this.opaqueMesh);
      this.opaqueMesh.geometry.dispose();
      this.opaqueMesh = null;
    }
    if (this.transparentMesh) {
      scene.remove(this.transparentMesh);
      this.transparentMesh.geometry.dispose();
      this.transparentMesh = null;
    }
  }
}
