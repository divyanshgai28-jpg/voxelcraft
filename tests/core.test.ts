import assert from 'node:assert/strict';
import { BlockId } from '../src/blocks/blockRegistry.ts';
import { ItemId } from '../src/blocks/items.ts';
import { blockIndex, chunkCoord, localCoord } from '../src/constants.ts';
import { raycastVoxel } from '../src/engine/raycaster.ts';
import { addItemToInventory, craftRecipeOnce, createEmptyInventory, tickFurnace } from '../src/game/inventory.ts';
import { RECIPES, SMELTING_RECIPES, matchCraftingGrid } from '../src/game/recipes.ts';
import { blockIntersectsPlayer, stepPhysics } from '../src/player/physics.ts';
import { Chunk } from '../src/engine/chunk.ts';
import { WorldGenerator } from '../src/world/worldGen.ts';

// 1. Negative-safe modulo & chunk coordinate math
assert.equal(chunkCoord(0), 0);
assert.equal(chunkCoord(15), 0);
assert.equal(chunkCoord(16), 1);
assert.equal(chunkCoord(-1), -1);
assert.equal(chunkCoord(-16), -1);
assert.equal(chunkCoord(-17), -2);
assert.equal(localCoord(0), 0);
assert.equal(localCoord(15), 15);
assert.equal(localCoord(16), 0);
assert.equal(localCoord(-1), 15);
assert.equal(localCoord(-16), 0);
assert.equal(localCoord(-17), 15);
assert.equal(blockIndex(15, 127, 15), 32767);

// 2. Amanatides & Woo DDA raycaster (positive & negative coords)
const solid = new Set(['-3,64,0', '2,65,0']);
const getter = (x: number, y: number, z: number) => (solid.has(`${x},${y},${z}`) ? BlockId.STONE : BlockId.AIR);
const hitPos = raycastVoxel(0.5, 65.5, 0.5, 1, 0, 0, getter, 5.0);
assert.equal(hitPos.hit, true);
assert.equal(hitPos.x, 2);
assert.equal(hitPos.nx, -1);

const hitNeg = raycastVoxel(0.5, 64.5, 0.5, -1, 0, 0, getter, 5.0);
assert.equal(hitNeg.hit, true);
assert.equal(hitNeg.x, -3);
assert.equal(hitNeg.nx, 1);

const miss = raycastVoxel(0.5, 65.5, 0.5, 0, 1, 0, getter, 5.0);
assert.equal(miss.hit, false);

// 3. Anti-suffocation block placement check
assert.equal(blockIntersectsPlayer(0, 64, 0, 0.5, 64.0, 0.5), true);
assert.equal(blockIntersectsPlayer(2, 64, 0, 0.5, 64.0, 0.5), false);

// 4. Separate-axis collision & sneak edge-clamping
const floorBlocks = new Set(['0,63,0']);
const floorGet = (x: number, y: number, z: number) => (floorBlocks.has(`${x},${y},${z}`) ? BlockId.STONE : BlockId.AIR);
const player = {
  x: 0.5, y: 64.0001, z: 0.5,
  vx: 0, vy: 0, vz: 0,
  yaw: 0, pitch: 0,
  onGround: true, inWater: false, headUnderwater: false, touchingCactus: false,
  sneaking: true, sprinting: false, flying: false,
  coyoteTimer: 0.1, jumpBufferTimer: 0, fallStartY: null, eyeHeight: 1.62, bobPhase: 0,
};
for (let i = 0; i < 60; i++) {
  stepPhysics(player, { forward: 1, strafe: 0, jumpHeld: false, jumpPressed: false, sneak: true, sprint: false, flyDown: false, autoJump: false }, 1 / 60, {
    getBlock: floorGet,
    onLand: () => {},
  });
}
assert.ok(player.z < 0.0, `Player should lean over edge while sneaking, z=${player.z}`);
assert.ok(player.z >= -0.3001, `Sneak edge-clamp failed: z=${player.z}`);
assert.equal(player.onGround, true);

// 5. Deterministic WorldGenerator + verify ALL 5 ORES, MOUNTAINS, and CAVES!
const genA = new WorldGenerator(424242);
const genB = new WorldGenerator(424242);
const cA = new Chunk(0, 0);
const cB = new Chunk(0, 0);
genA.generateChunk(cA, () => undefined);
genB.generateChunk(cB, () => undefined);
assert.equal(cA.getBlock(0, 0, 0), BlockId.BEDROCK);
assert.deepEqual(cA.blocks, cB.blocks);

const oreCounts = new Map<number, number>();
let caveAir = 0;
let maxMountainY = 0;
for (let cz = -4; cz <= 4; cz++) {
  for (let cx = -4; cx <= 4; cx++) {
    const ch = new Chunk(cx, cz);
    genA.generateChunk(ch, () => undefined);
    for (let y = 1; y < 126; y++) {
      for (let lz = 0; lz < 16; lz++) {
        for (let lx = 0; lx < 16; lx++) {
          const b = ch.getBlock(lx, y, lz);
          if (b === BlockId.COAL_ORE || b === BlockId.IRON_ORE || b === BlockId.GOLD_ORE || b === BlockId.REDSTONE_ORE || b === BlockId.DIAMOND_ORE) {
            oreCounts.set(b, (oreCounts.get(b) ?? 0) + 1);
          }
          if (y >= 8 && y <= 45 && b === BlockId.AIR) caveAir++;
          if (b === BlockId.SNOW && y > maxMountainY) maxMountainY = y;
        }
      }
    }
  }
}
console.log('Ore stats across 81 chunks:', {
  coal: oreCounts.get(BlockId.COAL_ORE) ?? 0,
  iron: oreCounts.get(BlockId.IRON_ORE) ?? 0,
  gold: oreCounts.get(BlockId.GOLD_ORE) ?? 0,
  redstone: oreCounts.get(BlockId.REDSTONE_ORE) ?? 0,
  diamond: oreCounts.get(BlockId.DIAMOND_ORE) ?? 0,
  caveAir,
  maxMountainY,
});
assert.ok((oreCounts.get(BlockId.COAL_ORE) ?? 0) > 100, 'Coal ore too rare');
assert.ok((oreCounts.get(BlockId.IRON_ORE) ?? 0) > 100, 'Iron ore too rare');
assert.ok((oreCounts.get(BlockId.GOLD_ORE) ?? 0) > 20, 'Gold ore too rare');
assert.ok((oreCounts.get(BlockId.REDSTONE_ORE) ?? 0) > 10, 'Redstone ore too rare');
assert.ok((oreCounts.get(BlockId.DIAMOND_ORE) ?? 0) > 5, 'Diamond ore too rare');
assert.ok(caveAir > 2000, `Cave systems too sparse: ${caveAir}`);
assert.ok(maxMountainY >= 92, `Mountains too short: max snow Y=${maxMountainY}`);

// 6. Crafting & smelting furnace (ore + raw meat!)
const tableMatch = matchCraftingGrid([
  BlockId.OAK_PLANKS, BlockId.OAK_PLANKS,
  BlockId.OAK_PLANKS, BlockId.OAK_PLANKS,
], 2);
assert.equal(tableMatch?.result.id, BlockId.CRAFTING_TABLE);
assert.equal(SMELTING_RECIPES[ItemId.RAW_PORKCHOP], ItemId.COOKED_PORKCHOP);
assert.equal(SMELTING_RECIPES[ItemId.RAW_MUTTON], ItemId.COOKED_MUTTON);
assert.equal(SMELTING_RECIPES[ItemId.RAW_CHICKEN], ItemId.COOKED_CHICKEN);
assert.equal(SMELTING_RECIPES[ItemId.RAW_BEEF], ItemId.COOKED_STEAK);

const bedMatch = matchCraftingGrid([
  BlockId.WOOL_WHITE, BlockId.WOOL_WHITE, BlockId.WOOL_WHITE,
  BlockId.OAK_PLANKS, BlockId.OAK_PLANKS, BlockId.OAK_PLANKS,
  0, 0, 0,
], 3);
assert.equal(bedMatch?.result.id, BlockId.BED);

const inv = createEmptyInventory();
addItemToInventory(inv, BlockId.OAK_LOG, 2);
const planksRecipe = RECIPES.find((r) => r.id === 'planks_oak')!;
assert.equal(craftRecipeOnce(inv, planksRecipe, false), true);
assert.equal(inv.find((s) => s?.id === BlockId.OAK_PLANKS)?.count, 4);

const furnace = {
  key: '0,64,0',
  input: { id: BlockId.IRON_ORE, count: 1 },
  fuel: { id: ItemId.COAL, count: 1 },
  output: null as { id: number; count: number } | null,
  burnTime: 0, burnTotal: 1, cookTime: 0,
};
let litChanges = 0;
for (let t = 0; t < 165; t++) tickFurnace(furnace, () => { litChanges++; });
assert.ok(litChanges >= 1);
assert.equal(furnace.output?.id, ItemId.IRON_INGOT);
assert.equal(furnace.output?.count, 1);

// 7. Pending cross-chunk pruning keeps RAM bounded
const genPrune = new WorldGenerator(777);
const cOrigin = new Chunk(0, 0);
genPrune.generateChunk(cOrigin, () => undefined);
const pendingMap = (genPrune as unknown as { pendingBlocks: Map<string, unknown[]> }).pendingBlocks;
pendingMap.set('50,50', [{ lx: 0, y: 70, lz: 0, id: BlockId.OAK_LEAVES, onlyIfAir: true }]);
genPrune.prunePendingOutside(0, 0, 8);
assert.equal(pendingMap.has('50,50'), false);

// 8. v5.0 crafting recipes (Chest, Door, Fence, Slabs, Ladder, Bow, Arrows, Bucket, Iron Armor)
assert.equal(RECIPES.some((r) => r.result.id === BlockId.CHEST), true);
assert.equal(RECIPES.some((r) => r.result.id === BlockId.OAK_DOOR_CLOSED), true);
assert.equal(RECIPES.some((r) => r.result.id === BlockId.OAK_FENCE), true);
assert.equal(RECIPES.some((r) => r.result.id === BlockId.LADDER), true);
assert.equal(RECIPES.some((r) => r.result.id === ItemId.BOW), true);
assert.equal(RECIPES.some((r) => r.result.id === ItemId.ARROW), true);
assert.equal(RECIPES.some((r) => r.result.id === ItemId.BUCKET_EMPTY), true);
const ironChestMatch = matchCraftingGrid([
  ItemId.IRON_INGOT, 0, ItemId.IRON_INGOT,
  ItemId.IRON_INGOT, ItemId.IRON_INGOT, ItemId.IRON_INGOT,
  ItemId.IRON_INGOT, ItemId.IRON_INGOT, ItemId.IRON_INGOT,
], 3);
assert.equal(ironChestMatch?.result.id, ItemId.IRON_CHESTPLATE);

// 9. Slab collision top height = 0.5 (stand on half-block cleanly)
const slabGet = (x: number, y: number, z: number) => (x === 0 && y === 64 && z === 0 ? BlockId.COBBLE_SLAB : BlockId.AIR);
const slabPlayer = {
  x: 0.5, y: 65.0, z: 0.5, vx: 0, vy: -2, vz: 0, yaw: 0, pitch: 0,
  onGround: false, inWater: false, headUnderwater: false, touchingCactus: false,
  sneaking: false, sprinting: false, flying: false,
  coyoteTimer: 0, jumpBufferTimer: 0, fallStartY: null, eyeHeight: 1.62, bobPhase: 0,
};
for (let i = 0; i < 60; i++) {
  stepPhysics(slabPlayer, { forward: 0, strafe: 0, jumpHeld: false, jumpPressed: false, sneak: false, sprint: false, flyDown: false, autoJump: false }, 1 / 60, {
    getBlock: slabGet, onLand: () => {},
  });
}
assert.ok(slabPlayer.y >= 64.49 && slabPlayer.y <= 64.52, `Slab landing Y expected ~64.5, got ${slabPlayer.y}`);

// 10. Deep cave lava pools present in generated world
let lavaCount = 0;
for (let cz = -3; cz <= 3; cz++) {
  for (let cx = -3; cx <= 3; cx++) {
    const ch = new Chunk(cx, cz);
    genA.generateChunk(ch, () => undefined);
    for (let y = 1; y <= 10; y++) {
      for (let lz = 0; lz < 16; lz++) {
        for (let lx = 0; lx < 16; lx++) {
          if (ch.getBlock(lx, y, lz) === BlockId.LAVA) lavaCount++;
        }
      }
    }
  }
}
console.log('Deep cave lava blocks across 49 chunks:', lavaCount);
assert.ok(lavaCount > 50, `Expected underground lava lakes, found ${lavaCount}`);

console.log('✅ All VoxelCraft v5.0 core tests passed!');
