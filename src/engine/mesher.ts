import * as THREE from 'three';
import { BlockId, getBlockDef, isBlockOpaque } from '../blocks/blockRegistry';
import {
  AO_CURVE,
  ATLAS_TILES_PER_ROW,
  CHUNK_SIZE,
  FACE_SHADE,
  WATER_TOP_HEIGHT,
  WORLD_HEIGHT,
} from '../constants';
import { TileUV } from './atlas';
import { Chunk } from './chunk';

export interface MeshWorldReader {
  getBlock(wx: number, wy: number, wz: number): number;
  getSkyLight(wx: number, wy: number, wz: number): number;
  getBlockLight(wx: number, wy: number, wz: number): number;
}

interface FaceDef {
  dir: [number, number, number];
  shade: number;
  corners: [
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
  ];
  /** For each vertex, offsets to [side1, side2, corner] in neighbor plane for AO calculation */
  aoOffsets: Array<[[number, number, number], [number, number, number], [number, number, number]]>;
  uvIdx: 'top' | 'bottom' | 'side' | 'front';
}

const FACES: ReadonlyArray<FaceDef> = [
  {
    // +Y Top
    dir: [0, 1, 0],
    shade: FACE_SHADE.TOP,
    corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]],
    aoOffsets: [
      [[-1, 1, 0], [0, 1, 1], [-1, 1, 1]],
      [[1, 1, 0], [0, 1, 1], [1, 1, 1]],
      [[1, 1, 0], [0, 1, -1], [1, 1, -1]],
      [[-1, 1, 0], [0, 1, -1], [-1, 1, -1]],
    ],
    uvIdx: 'top',
  },
  {
    // -Y Bottom
    dir: [0, -1, 0],
    shade: FACE_SHADE.BOTTOM,
    corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
    aoOffsets: [
      [[-1, -1, 0], [0, -1, -1], [-1, -1, -1]],
      [[1, -1, 0], [0, -1, -1], [1, -1, -1]],
      [[1, -1, 0], [0, -1, 1], [1, -1, 1]],
      [[-1, -1, 0], [0, -1, 1], [-1, -1, 1]],
    ],
    uvIdx: 'bottom',
  },
  {
    // +X East
    dir: [1, 0, 0],
    shade: FACE_SHADE.X,
    corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]],
    aoOffsets: [
      [[1, -1, 0], [1, 0, 1], [1, -1, 1]],
      [[1, -1, 0], [1, 0, -1], [1, -1, -1]],
      [[1, 1, 0], [1, 0, -1], [1, 1, -1]],
      [[1, 1, 0], [1, 0, 1], [1, 1, 1]],
    ],
    uvIdx: 'side',
  },
  {
    // -X West
    dir: [-1, 0, 0],
    shade: FACE_SHADE.X,
    corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]],
    aoOffsets: [
      [[-1, -1, 0], [-1, 0, -1], [-1, -1, -1]],
      [[-1, -1, 0], [-1, 0, 1], [-1, -1, 1]],
      [[-1, 1, 0], [-1, 0, 1], [-1, 1, 1]],
      [[-1, 1, 0], [-1, 0, -1], [-1, 1, -1]],
    ],
    uvIdx: 'side',
  },
  {
    // +Z South (front)
    dir: [0, 0, 1],
    shade: FACE_SHADE.Z,
    corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]],
    aoOffsets: [
      [[-1, 0, 1], [0, -1, 1], [-1, -1, 1]],
      [[1, 0, 1], [0, -1, 1], [1, -1, 1]],
      [[1, 0, 1], [0, 1, 1], [1, 1, 1]],
      [[-1, 0, 1], [0, 1, 1], [-1, 1, 1]],
    ],
    uvIdx: 'front',
  },
  {
    // -Z North
    dir: [0, 0, -1],
    shade: FACE_SHADE.Z,
    corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]],
    aoOffsets: [
      [[1, 0, -1], [0, -1, -1], [1, -1, -1]],
      [[-1, 0, -1], [0, -1, -1], [-1, -1, -1]],
      [[-1, 0, -1], [0, 1, -1], [-1, 1, -1]],
      [[1, 0, -1], [0, 1, -1], [1, 1, -1]],
    ],
    uvIdx: 'side',
  },
];

interface GeoBuffers {
  positions: number[];
  uvs: number[];
  aoShade: number[];
  light: number[]; // sky (0..1), block (0..1)
  indices: number[];
}

const makeBuffers = (): GeoBuffers => ({
  positions: [],
  uvs: [],
  aoShade: [],
  light: [],
  indices: [],
});

function buildBufferGeometry(buf: GeoBuffers): THREE.BufferGeometry | null {
  if (buf.positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(buf.positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(buf.uvs, 2));
  geo.setAttribute('aAoShade', new THREE.Float32BufferAttribute(buf.aoShade, 1));
  geo.setAttribute('aLight', new THREE.Float32BufferAttribute(buf.light, 2));
  geo.setIndex(buf.indices);
  geo.computeBoundingSphere();
  return geo;
}

function vertexAO(side1: boolean, side2: boolean, corner: boolean): number {
  if (side1 && side2) return 0;
  return 3 - ((side1 ? 1 : 0) + (side2 ? 1 : 0) + (corner ? 1 : 0));
}

export interface ChunkMaterials {
  opaque: THREE.ShaderMaterial;
  transparent: THREE.ShaderMaterial;
  updateUniforms(opts: {
    skyLevel: number;
    skyColor: THREE.Color;
    fogColor: THREE.Color;
    fogNear: number;
    fogFar: number;
    fogDensity: number;
    underwater: boolean;
    time: number;
    fancyLeaves: boolean;
  }): void;
}

const TERRAIN_VERT = /* glsl */ `
  attribute float aAoShade;
  attribute vec2 aLight;
  varying vec2 vUv;
  varying float vAoShade;
  varying vec2 vLight;
  varying float vFogDepth;

  void main() {
    vUv = uv;
    vAoShade = aAoShade;
    vLight = aLight;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vFogDepth = -mvPos.z;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const TERRAIN_FRAG_OPAQUE = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform float uSkyLevel;
  uniform vec3 uSkyTint;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uFogDensity;
  uniform float uUnderwater;
  uniform float uFancyLeaves;
  uniform float uTime;

  varying vec2 vUv;
  varying float vAoShade;
  varying vec2 vLight;
  varying float vFogDepth;

  void main() {
    vec4 tex = texture2D(uAtlas, vUv);
    if (uFancyLeaves > 0.5) {
      if (tex.a < 0.5) discard;
    } else if (tex.a < 0.1) {
      // Fast leaves: fill transparent cutout pixels with dark foliage green
      tex.rgb = vec3(0.08, 0.22, 0.06);
      tex.a = 1.0;
    }

    // Dual-channel lighting curve (nonlinear like Minecraft lightmap) with subtle warm torch flicker
    float skyB = pow(0.84, 15.0 * (1.0 - vLight.x)) * uSkyLevel;
    float flicker = 1.0 + 0.045 * sin(uTime * 7.2 + vLight.y * 14.0) * step(0.05, vLight.y);
    float blkB = pow(0.82, 15.0 * (1.0 - vLight.y)) * flicker;
    vec3 skyCol = skyB * uSkyTint;
    vec3 blkCol = blkB * vec3(1.0, 0.72, 0.42);
    vec3 lightColor = max(skyCol, blkCol);
    lightColor = max(lightColor, vec3(0.055, 0.06, 0.085)); // readable dark caves

    // Texture is uploaded as sRGB -> linear, compute lighting, encode back to sRGB
    vec3 lit = tex.rgb * lightColor * vAoShade;

    // Atmospheric linear fog or underwater FogExp2
    float fogFactor;
    if (uUnderwater > 0.5) {
      fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
    } else {
      fogFactor = smoothstep(uFogNear, uFogFar, vFogDepth);
    }
    vec3 finalLin = mix(lit, uFogColor, clamp(fogFactor, 0.0, 1.0));
    gl_FragColor = vec4(pow(max(finalLin, 0.0), vec3(1.0 / 2.2)), 1.0);
  }
`;

const TERRAIN_FRAG_TRANSPARENT = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform float uSkyLevel;
  uniform vec3 uSkyTint;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uFogDensity;
  uniform float uUnderwater;
  uniform float uTime;

  varying vec2 vUv;
  varying float vAoShade;
  varying vec2 vLight;
  varying float vFogDepth;

  void main() {
    vec4 tex = texture2D(uAtlas, vUv);
    // Subtle shimmer for water pixels without ever bleeding outside tile UV
    float shimmer = 0.94 + 0.06 * sin(uTime * 2.4 + vUv.x * 160.0 + vUv.y * 120.0);
    vec3 rgb = tex.rgb * (tex.b > tex.r * 1.3 ? shimmer : 1.0);

    float skyB = pow(0.84, 15.0 * (1.0 - vLight.x)) * uSkyLevel;
    float blkB = pow(0.82, 15.0 * (1.0 - vLight.y));
    vec3 lightColor = max(skyB * uSkyTint, blkB * vec3(1.0, 0.72, 0.42));
    lightColor = max(lightColor, vec3(0.06, 0.07, 0.1));

    vec3 lit = rgb * lightColor * vAoShade;
    float fogFactor;
    if (uUnderwater > 0.5) {
      fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
    } else {
      fogFactor = smoothstep(uFogNear, uFogFar, vFogDepth);
    }
    vec3 finalLin = mix(lit, uFogColor, clamp(fogFactor, 0.0, 1.0));
    float alpha = tex.b > tex.r * 1.3 ? 0.68 : tex.a;
    gl_FragColor = vec4(pow(max(finalLin, 0.0), vec3(1.0 / 2.2)), alpha);
  }
`;

export function createChunkMaterials(atlasTexture: THREE.CanvasTexture): ChunkMaterials {
  const sharedUniforms = () => ({
    uAtlas: { value: atlasTexture },
    uSkyLevel: { value: 1.0 },
    uSkyTint: { value: new THREE.Color(1, 1, 1) },
    uFogColor: { value: new THREE.Color(0x87ceeb).convertSRGBToLinear() },
    uFogNear: { value: 42 },
    uFogFar: { value: 78 },
    uFogDensity: { value: 0.09 },
    uUnderwater: { value: 0.0 },
    uTime: { value: 0.0 },
    uFancyLeaves: { value: 1.0 },
  });

  const opaque = new THREE.ShaderMaterial({
    uniforms: sharedUniforms(),
    vertexShader: TERRAIN_VERT,
    fragmentShader: TERRAIN_FRAG_OPAQUE,
    side: THREE.FrontSide,
    depthWrite: true,
    transparent: false,
  });

  const transparent = new THREE.ShaderMaterial({
    uniforms: sharedUniforms(),
    vertexShader: TERRAIN_VERT,
    fragmentShader: TERRAIN_FRAG_TRANSPARENT,
    side: THREE.DoubleSide,
    depthWrite: false,
    transparent: true,
  });

  // Also ensure tile grid matches atlas constant
  void ATLAS_TILES_PER_ROW;

  return {
    opaque,
    transparent,
    updateUniforms(opts) {
      const mats = [opaque, transparent];
      for (const m of mats) {
        m.uniforms.uSkyLevel.value = opts.skyLevel;
        (m.uniforms.uSkyTint.value as THREE.Color).copy(opts.skyColor);
        (m.uniforms.uFogColor.value as THREE.Color).copy(opts.fogColor);
        m.uniforms.uFogNear.value = opts.fogNear;
        m.uniforms.uFogFar.value = opts.fogFar;
        m.uniforms.uFogDensity.value = opts.fogDensity;
        m.uniforms.uUnderwater.value = opts.underwater ? 1.0 : 0.0;
        m.uniforms.uTime.value = opts.time;
        m.uniforms.uFancyLeaves.value = opts.fancyLeaves ? 1.0 : 0.0;
      }
    },
  };
}

export interface BuiltChunkGeometries {
  opaque: THREE.BufferGeometry | null;
  transparent: THREE.BufferGeometry | null;
}

export function buildChunkMesh(
  chunk: Chunk,
  world: MeshWorldReader,
  tileUV: (tile: number) => TileUV,
  fancyLeaves: boolean,
): BuiltChunkGeometries {
  const opaqueBuf = makeBuffers();
  const transBuf = makeBuffers();
  const baseX = chunk.cx * CHUNK_SIZE;
  const baseZ = chunk.cz * CHUNK_SIZE;

  const isOccluder = (wx: number, wy: number, wz: number): boolean => {
    const id = world.getBlock(wx, wy, wz);
    return isBlockOpaque(id);
  };

  for (let y = 0; y < WORLD_HEIGHT; y++) {
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const id = chunk.getBlock(lx, y, lz);
        if (id === BlockId.AIR) continue;
        const def = getBlockDef(id);
        const wx = baseX + lx;
        const wz = baseZ + lz;

        if (def.shape === 'cross') {
          emitCrossPlant(opaqueBuf, lx, y, lz, wx, wz, tileUV(def.tiles.side), world);
          continue;
        }
        if (def.shape === 'torch') {
          emitTorch(opaqueBuf, lx, y, lz, tileUV(def.tiles.side));
          continue;
        }
        if (def.shape === 'cactus') {
          emitBox(opaqueBuf, lx, y, lz, wx, wz, 1 / 16, 0, 1 / 16, 15 / 16, 1, 15 / 16, def.tiles, tileUV, world);
          continue;
        }

        const isWater = def.shape === 'water';
        const targetBuf = def.transparent ? transBuf : opaqueBuf;
        const aboveId = world.getBlock(wx, y + 1, wz);
        const lowerWaterTop = isWater && aboveId !== BlockId.WATER;
        const topY = lowerWaterTop ? WATER_TOP_HEIGHT : 1.0;

        for (let f = 0; f < 6; f++) {
          const face = FACES[f];
          const nx = wx + face.dir[0];
          const ny = y + face.dir[1];
          const nz = wz + face.dir[2];
          const neighborId = world.getBlock(nx, ny, nz);

          // Hidden face culling rules
          if (ny < 0) continue; // bottom of world bedrock
          if (isWater) {
            if (neighborId === BlockId.WATER) continue; // cull internal water-to-water faces
            if (f !== 0 && isBlockOpaque(neighborId)) continue;
          } else if (def.transparent) {
            if (neighborId === id) continue; // cull glass-to-glass, ice-to-ice
            if (isBlockOpaque(neighborId)) continue;
          } else if (id === BlockId.OAK_LEAVES || id === BlockId.SPRUCE_LEAVES) {
            if (!fancyLeaves && (neighborId === id || isBlockOpaque(neighborId))) continue;
            if (fancyLeaves && isBlockOpaque(neighborId)) continue;
          } else {
            if (isBlockOpaque(neighborId)) continue;
          }

          const tile =
            face.uvIdx === 'top'
              ? def.tiles.top
              : face.uvIdx === 'bottom'
                ? def.tiles.bottom
                : face.uvIdx === 'front'
                  ? (def.tiles.front ?? def.tiles.side)
                  : def.tiles.side;
          const uv = tileUV(tile);

          // Sample light at neighbor cell facing this quad
          const nSky = world.getSkyLight(nx, ny, nz) / 15;
          const nBlk = world.getBlockLight(nx, ny, nz) / 15;

          const baseIdx = targetBuf.positions.length / 3;
          const aoLevels: number[] = [3, 3, 3, 3];
          const uvPairs: ReadonlyArray<[number, number]> = [
            [uv.u0, uv.v1],
            [uv.u1, uv.v1],
            [uv.u1, uv.v0],
            [uv.u0, uv.v0],
          ];

          for (let v = 0; v < 4; v++) {
            const c = face.corners[v];
            const vy = isWater && c[1] === 1 ? topY : c[1];
            targetBuf.positions.push(lx + c[0], y + vy, lz + c[2]);
            targetBuf.uvs.push(uvPairs[v][0], uvPairs[v][1]);

            let ao = 3;
            if (!def.transparent && def.lightEmit === 0) {
              const [o1, o2, oc] = face.aoOffsets[v];
              ao = vertexAO(
                isOccluder(wx + o1[0], y + o1[1], wz + o1[2]),
                isOccluder(wx + o2[0], y + o2[1], wz + o2[2]),
                isOccluder(wx + oc[0], y + oc[1], wz + oc[2]),
              );
            }
            aoLevels[v] = ao;
            const shadeMult = def.lightEmit > 0 ? 1.0 : AO_CURVE[ao] * face.shade;
            targetBuf.aoShade.push(shadeMult);
            targetBuf.light.push(
              def.lightEmit > 0 ? 1.0 : nSky,
              def.lightEmit > 0 ? def.lightEmit / 15 : nBlk,
            );
          }

          // Mandatory quad diagonal flip for artifact-free AO interpolation
          if (aoLevels[0] + aoLevels[2] > aoLevels[1] + aoLevels[3]) {
            targetBuf.indices.push(
              baseIdx + 1, baseIdx + 2, baseIdx + 3,
              baseIdx + 1, baseIdx + 3, baseIdx + 0,
            );
          } else {
            targetBuf.indices.push(
              baseIdx + 0, baseIdx + 1, baseIdx + 2,
              baseIdx + 0, baseIdx + 2, baseIdx + 3,
            );
          }
        }
      }
    }
  }

  return {
    opaque: buildBufferGeometry(opaqueBuf),
    transparent: buildBufferGeometry(transBuf),
  };
}

function emitCrossPlant(
  buf: GeoBuffers,
  lx: number,
  y: number,
  lz: number,
  wx: number,
  wz: number,
  uv: TileUV,
  world: MeshWorldReader,
): void {
  const sky = world.getSkyLight(wx, y, wz) / 15;
  const blk = world.getBlockLight(wx, y, wz) / 15;
  const pad = 0.14;
  const quads: Array<[[number, number, number], [number, number, number], [number, number, number], [number, number, number]]> = [
    [[pad, 0, pad], [1 - pad, 0, 1 - pad], [1 - pad, 0.92, 1 - pad], [pad, 0.92, pad]],
    [[1 - pad, 0, 1 - pad], [pad, 0, pad], [pad, 0.92, pad], [1 - pad, 0.92, 1 - pad]],
    [[1 - pad, 0, pad], [pad, 0, 1 - pad], [pad, 0.92, 1 - pad], [1 - pad, 0.92, pad]],
    [[pad, 0, 1 - pad], [1 - pad, 0, pad], [1 - pad, 0.92, pad], [pad, 0.92, 1 - pad]],
  ];
  const uvPairs: ReadonlyArray<[number, number]> = [[uv.u0, uv.v1], [uv.u1, uv.v1], [uv.u1, uv.v0], [uv.u0, uv.v0]];
  for (const q of quads) {
    const base = buf.positions.length / 3;
    for (let v = 0; v < 4; v++) {
      buf.positions.push(lx + q[v][0], y + q[v][1], lz + q[v][2]);
      buf.uvs.push(uvPairs[v][0], uvPairs[v][1]);
      buf.aoShade.push(v >= 2 ? 1.0 : 0.85);
      buf.light.push(sky, blk);
    }
    buf.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

function emitTorch(
  buf: GeoBuffers,
  lx: number,
  y: number,
  lz: number,
  uv: TileUV,
): void {
  const x0 = 7 / 16, x1 = 9 / 16, z0 = 7 / 16, z1 = 9 / 16, y1 = 10 / 16;
  const vMid = uv.v0 + (uv.v1 - uv.v0) * 0.25;
  const vTop = uv.v0 + (uv.v1 - uv.v0) * 0.14;
  const uLeft = uv.u0 + (uv.u1 - uv.u0) * (7 / 16);
  const uRight = uv.u0 + (uv.u1 - uv.u0) * (9 / 16);
  const sides: Array<{
    pts: [[number, number, number], [number, number, number], [number, number, number], [number, number, number]];
    uvs: [[number, number], [number, number], [number, number], [number, number]];
  }> = [
    { pts: [[x0, 0, z1], [x1, 0, z1], [x1, y1, z1], [x0, y1, z1]], uvs: [[uLeft, uv.v1], [uRight, uv.v1], [uRight, vTop], [uLeft, vTop]] },
    { pts: [[x1, 0, z0], [x0, 0, z0], [x0, y1, z0], [x1, y1, z0]], uvs: [[uLeft, uv.v1], [uRight, uv.v1], [uRight, vTop], [uLeft, vTop]] },
    { pts: [[x1, 0, z1], [x1, 0, z0], [x1, y1, z0], [x1, y1, z1]], uvs: [[uLeft, uv.v1], [uRight, uv.v1], [uRight, vTop], [uLeft, vTop]] },
    { pts: [[x0, 0, z0], [x0, 0, z1], [x0, y1, z1], [x0, y1, z0]], uvs: [[uLeft, uv.v1], [uRight, uv.v1], [uRight, vTop], [uLeft, vTop]] },
    { pts: [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], uvs: [[uLeft, vMid], [uRight, vMid], [uRight, vTop], [uLeft, vTop]] },
  ];
  for (const s of sides) {
    const base = buf.positions.length / 3;
    for (let v = 0; v < 4; v++) {
      buf.positions.push(lx + s.pts[v][0], y + s.pts[v][1], lz + s.pts[v][2]);
      buf.uvs.push(s.uvs[v][0], s.uvs[v][1]);
      buf.aoShade.push(1.0);
      buf.light.push(1.0, 14 / 15);
    }
    buf.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

function emitBox(
  buf: GeoBuffers,
  lx: number,
  y: number,
  lz: number,
  wx: number,
  wz: number,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
  tiles: { top: number; bottom: number; side: number },
  tileUV: (tile: number) => TileUV,
  world: MeshWorldReader,
): void {
  const sky = world.getSkyLight(wx, y, wz) / 15;
  const blk = world.getBlockLight(wx, y, wz) / 15;
  const boxFaces = [
    { tile: tiles.top, shade: FACE_SHADE.TOP, pts: [[minX, maxY, maxZ], [maxX, maxY, maxZ], [maxX, maxY, minZ], [minX, maxY, minZ]] },
    { tile: tiles.bottom, shade: FACE_SHADE.BOTTOM, pts: [[minX, minY, minZ], [maxX, minY, minZ], [maxX, minY, maxZ], [minX, minY, maxZ]] },
    { tile: tiles.side, shade: FACE_SHADE.X, pts: [[maxX, minY, maxZ], [maxX, minY, minZ], [maxX, maxY, minZ], [maxX, maxY, maxZ]] },
    { tile: tiles.side, shade: FACE_SHADE.X, pts: [[minX, minY, minZ], [minX, minY, maxZ], [minX, maxY, maxZ], [minX, maxY, minZ]] },
    { tile: tiles.side, shade: FACE_SHADE.Z, pts: [[minX, minY, maxZ], [maxX, minY, maxZ], [maxX, maxY, maxZ], [minX, maxY, maxZ]] },
    { tile: tiles.side, shade: FACE_SHADE.Z, pts: [[maxX, minY, minZ], [minX, minY, minZ], [minX, maxY, minZ], [maxX, maxY, minZ]] },
  ];
  for (const bf of boxFaces) {
    const uv = tileUV(bf.tile);
    const uvs: ReadonlyArray<[number, number]> = [[uv.u0, uv.v1], [uv.u1, uv.v1], [uv.u1, uv.v0], [uv.u0, uv.v0]];
    const base = buf.positions.length / 3;
    for (let v = 0; v < 4; v++) {
      buf.positions.push(lx + bf.pts[v][0], y + bf.pts[v][1], lz + bf.pts[v][2]);
      buf.uvs.push(uvs[v][0], uvs[v][1]);
      buf.aoShade.push(bf.shade);
      buf.light.push(sky, blk);
    }
    buf.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}
