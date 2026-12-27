import { BlockId } from '../blocks/blockRegistry';
import { ItemId } from '../blocks/items';

export interface CraftingRecipe {
  id: string;
  name: string;
  /** Row-major minimal pattern (height x width), 0 = empty */
  pattern?: number[][];
  /** Unordered required ingredients (shapeless recipe) */
  shapeless?: number[];
  result: { id: number; count: number };
  requiresTable: boolean;
}

export const RECIPES: CraftingRecipe[] = [
  // Basic 2x2 recipes
  { id: 'planks_oak', name: 'Oak Planks', shapeless: [BlockId.OAK_LOG], result: { id: BlockId.OAK_PLANKS, count: 4 }, requiresTable: false },
  { id: 'planks_spruce', name: 'Oak Planks (Spruce)', shapeless: [BlockId.SPRUCE_LOG], result: { id: BlockId.OAK_PLANKS, count: 4 }, requiresTable: false },
  { id: 'sticks', name: 'Sticks', pattern: [[BlockId.OAK_PLANKS], [BlockId.OAK_PLANKS]], result: { id: ItemId.STICK, count: 4 }, requiresTable: false },
  { id: 'crafting_table', name: 'Crafting Table', pattern: [[BlockId.OAK_PLANKS, BlockId.OAK_PLANKS], [BlockId.OAK_PLANKS, BlockId.OAK_PLANKS]], result: { id: BlockId.CRAFTING_TABLE, count: 1 }, requiresTable: false },
  { id: 'torches_coal', name: 'Torches', pattern: [[ItemId.COAL], [ItemId.STICK]], result: { id: BlockId.TORCH, count: 4 }, requiresTable: false },
  { id: 'torches_charcoal', name: 'Torches (Charcoal)', pattern: [[ItemId.CHARCOAL], [ItemId.STICK]], result: { id: BlockId.TORCH, count: 4 }, requiresTable: false },
  { id: 'sandstone', name: 'Sandstone', pattern: [[BlockId.SAND, BlockId.SAND], [BlockId.SAND, BlockId.SAND]], result: { id: BlockId.SANDSTONE, count: 1 }, requiresTable: false },
  { id: 'stone_bricks', name: 'Stone Bricks', pattern: [[BlockId.STONE, BlockId.STONE], [BlockId.STONE, BlockId.STONE]], result: { id: BlockId.STONE_BRICKS, count: 4 }, requiresTable: false },

  // 3x3 Functional & building blocks
  {
    id: 'furnace',
    name: 'Furnace',
    pattern: [
      [BlockId.COBBLESTONE, BlockId.COBBLESTONE, BlockId.COBBLESTONE],
      [BlockId.COBBLESTONE, 0, BlockId.COBBLESTONE],
      [BlockId.COBBLESTONE, BlockId.COBBLESTONE, BlockId.COBBLESTONE],
    ],
    result: { id: BlockId.FURNACE, count: 1 },
    requiresTable: true,
  },
  {
    id: 'bookshelf',
    name: 'Bookshelf',
    pattern: [
      [BlockId.OAK_PLANKS, BlockId.OAK_PLANKS, BlockId.OAK_PLANKS],
      [BlockId.OAK_PLANKS, BlockId.WOOL_WHITE, BlockId.OAK_PLANKS],
      [BlockId.OAK_PLANKS, BlockId.OAK_PLANKS, BlockId.OAK_PLANKS],
    ],
    result: { id: BlockId.BOOKSHELF, count: 1 },
    requiresTable: true,
  },
  {
    id: 'glowstone',
    name: 'Glowstone',
    pattern: [
      [BlockId.GLASS, ItemId.REDSTONE_DUST],
      [ItemId.REDSTONE_DUST, BlockId.GLASS],
    ],
    result: { id: BlockId.GLOWSTONE, count: 2 },
    requiresTable: false,
  },
  {
    id: 'tnt',
    name: 'TNT',
    pattern: [
      [BlockId.SAND, ItemId.REDSTONE_DUST, BlockId.SAND],
      [ItemId.REDSTONE_DUST, BlockId.SAND, ItemId.REDSTONE_DUST],
      [BlockId.SAND, ItemId.REDSTONE_DUST, BlockId.SAND],
    ],
    result: { id: BlockId.TNT, count: 1 },
    requiresTable: true,
  },
  {
    id: 'bread',
    name: 'Bread',
    pattern: [[BlockId.TALL_GRASS, BlockId.TALL_GRASS, BlockId.TALL_GRASS]],
    result: { id: ItemId.BREAD, count: 1 },
    requiresTable: true,
  },
  { id: 'iron_block', name: 'Iron Block', pattern: [[ItemId.IRON_INGOT, ItemId.IRON_INGOT, ItemId.IRON_INGOT], [ItemId.IRON_INGOT, ItemId.IRON_INGOT, ItemId.IRON_INGOT], [ItemId.IRON_INGOT, ItemId.IRON_INGOT, ItemId.IRON_INGOT]], result: { id: BlockId.IRON_BLOCK, count: 1 }, requiresTable: true },
  { id: 'gold_block', name: 'Gold Block', pattern: [[ItemId.GOLD_INGOT, ItemId.GOLD_INGOT, ItemId.GOLD_INGOT], [ItemId.GOLD_INGOT, ItemId.GOLD_INGOT, ItemId.GOLD_INGOT], [ItemId.GOLD_INGOT, ItemId.GOLD_INGOT, ItemId.GOLD_INGOT]], result: { id: BlockId.GOLD_BLOCK, count: 1 }, requiresTable: true },
  { id: 'diamond_block', name: 'Diamond Block', pattern: [[ItemId.DIAMOND, ItemId.DIAMOND, ItemId.DIAMOND], [ItemId.DIAMOND, ItemId.DIAMOND, ItemId.DIAMOND], [ItemId.DIAMOND, ItemId.DIAMOND, ItemId.DIAMOND]], result: { id: BlockId.DIAMOND_BLOCK, count: 1 }, requiresTable: true },
  { id: 'iron_from_block', name: 'Iron Ingots', shapeless: [BlockId.IRON_BLOCK], result: { id: ItemId.IRON_INGOT, count: 9 }, requiresTable: false },
  { id: 'gold_from_block', name: 'Gold Ingots', shapeless: [BlockId.GOLD_BLOCK], result: { id: ItemId.GOLD_INGOT, count: 9 }, requiresTable: false },
  { id: 'diamond_from_block', name: 'Diamonds', shapeless: [BlockId.DIAMOND_BLOCK], result: { id: ItemId.DIAMOND, count: 9 }, requiresTable: false },

  {
    id: 'bed',
    name: 'Cozy Bed',
    pattern: [
      [BlockId.WOOL_WHITE, BlockId.WOOL_WHITE, BlockId.WOOL_WHITE],
      [BlockId.OAK_PLANKS, BlockId.OAK_PLANKS, BlockId.OAK_PLANKS],
    ],
    result: { id: BlockId.BED, count: 1 },
    requiresTable: true,
  },
  // Tools helper expanded below
  ...makeToolSet('Wooden', BlockId.OAK_PLANKS, ItemId.WOOD_PICKAXE, ItemId.WOOD_AXE, ItemId.WOOD_SHOVEL, ItemId.WOOD_SWORD),
  ...makeToolSet('Stone', BlockId.COBBLESTONE, ItemId.STONE_PICKAXE, ItemId.STONE_AXE, ItemId.STONE_SHOVEL, ItemId.STONE_SWORD),
  ...makeToolSet('Iron', ItemId.IRON_INGOT, ItemId.IRON_PICKAXE, ItemId.IRON_AXE, ItemId.IRON_SHOVEL, ItemId.IRON_SWORD),
  ...makeToolSet('Diamond', ItemId.DIAMOND, ItemId.DIAMOND_PICKAXE, ItemId.DIAMOND_AXE, ItemId.DIAMOND_SHOVEL, ItemId.DIAMOND_SWORD),
];

function makeToolSet(
  label: string,
  mat: number,
  pick: number,
  axe: number,
  shovel: number,
  sword: number,
): CraftingRecipe[] {
  const s = ItemId.STICK;
  return [
    { id: `${label}_pick`.toLowerCase(), name: `${label} Pickaxe`, pattern: [[mat, mat, mat], [0, s, 0], [0, s, 0]], result: { id: pick, count: 1 }, requiresTable: true },
    { id: `${label}_axe`.toLowerCase(), name: `${label} Axe`, pattern: [[mat, mat], [mat, s], [0, s]], result: { id: axe, count: 1 }, requiresTable: true },
    { id: `${label}_shovel`.toLowerCase(), name: `${label} Shovel`, pattern: [[mat], [s], [s]], result: { id: shovel, count: 1 }, requiresTable: true },
    { id: `${label}_sword`.toLowerCase(), name: `${label} Sword`, pattern: [[mat], [mat], [s]], result: { id: sword, count: 1 }, requiresTable: true },
  ];
}

export const SMELTING_RECIPES: Record<number, number> = {
  [BlockId.IRON_ORE]: ItemId.IRON_INGOT,
  [BlockId.GOLD_ORE]: ItemId.GOLD_INGOT,
  [BlockId.SAND]: BlockId.GLASS,
  [BlockId.COBBLESTONE]: BlockId.STONE,
  [BlockId.CLAY]: BlockId.BRICKS,
  [BlockId.OAK_LOG]: ItemId.CHARCOAL,
  [BlockId.SPRUCE_LOG]: ItemId.CHARCOAL,
  [ItemId.RAW_PORKCHOP]: ItemId.COOKED_PORKCHOP,
  [ItemId.RAW_MUTTON]: ItemId.COOKED_MUTTON,
  [ItemId.RAW_CHICKEN]: ItemId.COOKED_CHICKEN,
  [ItemId.RAW_BEEF]: ItemId.COOKED_STEAK,
};

export function getRecipeIngredients(recipe: CraftingRecipe): Map<number, number> {
  const need = new Map<number, number>();
  if (recipe.shapeless) {
    for (const id of recipe.shapeless) {
      if (id > 0) need.set(id, (need.get(id) ?? 0) + 1);
    }
  } else if (recipe.pattern) {
    for (const row of recipe.pattern) {
      for (const id of row) {
        if (id > 0) need.set(id, (need.get(id) ?? 0) + 1);
      }
    }
  }
  return need;
}

/** Match a 2x2 or 3x3 crafting grid against recipes */
export function matchCraftingGrid(grid: number[], size: 2 | 3): CraftingRecipe | null {
  // Trim empty border rows/cols for shaped comparison
  let minR: number = size, maxR = -1, minC: number = size, maxC = -1;
  const nonZero: number[] = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const id = grid[r * size + c];
      if (id > 0) {
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
        if (c < minC) minC = c;
        if (c > maxC) maxC = c;
        nonZero.push(id);
      }
    }
  }
  if (nonZero.length === 0) return null;
  const h = maxR - minR + 1;
  const w = maxC - minC + 1;

  for (const recipe of RECIPES) {
    if (recipe.requiresTable && size < 3) continue;
    if (recipe.shapeless) {
      if (recipe.shapeless.length !== nonZero.length) continue;
      const a = [...recipe.shapeless].sort((x, y) => x - y);
      const b = [...nonZero].sort((x, y) => x - y);
      if (a.every((v, i) => v === b[i])) return recipe;
    } else if (recipe.pattern) {
      const ph = recipe.pattern.length;
      const pw = recipe.pattern[0].length;
      if (ph !== h || pw !== w) continue;
      let match = true;
      for (let r = 0; r < ph && match; r++) {
        for (let c = 0; c < pw; c++) {
          if (recipe.pattern[r][c] !== grid[(minR + r) * size + (minC + c)]) {
            match = false;
            break;
          }
        }
      }
      if (match) return recipe;
    }
  }
  return null;
}
