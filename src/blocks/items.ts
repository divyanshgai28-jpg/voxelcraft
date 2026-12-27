import { BLOCK_DEFS, BlockId, ToolCategory } from './blockRegistry';

export const enum ItemId {
  STICK = 200,
  COAL = 201,
  CHARCOAL = 202,
  IRON_INGOT = 203,
  GOLD_INGOT = 204,
  DIAMOND = 205,
  REDSTONE_DUST = 206,
  APPLE = 207,
  BREAD = 208,
  RAW_PORKCHOP = 209,
  COOKED_PORKCHOP = 210,
  RAW_MUTTON = 211,
  COOKED_MUTTON = 212,
  RAW_CHICKEN = 213,
  COOKED_CHICKEN = 214,
  ROTTEN_FLESH = 215,
  RAW_BEEF = 216,
  COOKED_STEAK = 217,

  WOOD_PICKAXE = 220,
  WOOD_AXE = 221,
  WOOD_SHOVEL = 222,
  WOOD_SWORD = 223,

  STONE_PICKAXE = 230,
  STONE_AXE = 231,
  STONE_SHOVEL = 232,
  STONE_SWORD = 233,

  IRON_PICKAXE = 240,
  IRON_AXE = 241,
  IRON_SHOVEL = 242,
  IRON_SWORD = 243,

  DIAMOND_PICKAXE = 250,
  DIAMOND_AXE = 251,
  DIAMOND_SHOVEL = 252,
  DIAMOND_SWORD = 253,
}

export interface ItemDef {
  id: number;
  name: string;
  isBlock: boolean;
  maxStack: number;
  toolCategory?: ToolCategory | 'sword';
  toolTier?: number; // 1=wood, 2=stone, 3=iron, 4=diamond
  toolSpeed?: number;
  maxDurability?: number;
  foodRestore?: number; // hunger points
  fuelTicks?: number; // 20 ticks/sec; 200 ticks = 1 item smelted
}

const NON_BLOCK_ITEMS: Record<number, ItemDef> = {
  [ItemId.STICK]: { id: ItemId.STICK, name: 'Stick', isBlock: false, maxStack: 64, fuelTicks: 100 },
  [ItemId.COAL]: { id: ItemId.COAL, name: 'Coal', isBlock: false, maxStack: 64, fuelTicks: 1600 },
  [ItemId.CHARCOAL]: { id: ItemId.CHARCOAL, name: 'Charcoal', isBlock: false, maxStack: 64, fuelTicks: 1600 },
  [ItemId.IRON_INGOT]: { id: ItemId.IRON_INGOT, name: 'Iron Ingot', isBlock: false, maxStack: 64 },
  [ItemId.GOLD_INGOT]: { id: ItemId.GOLD_INGOT, name: 'Gold Ingot', isBlock: false, maxStack: 64 },
  [ItemId.DIAMOND]: { id: ItemId.DIAMOND, name: 'Diamond', isBlock: false, maxStack: 64 },
  [ItemId.REDSTONE_DUST]: { id: ItemId.REDSTONE_DUST, name: 'Redstone', isBlock: false, maxStack: 64 },
  [ItemId.APPLE]: { id: ItemId.APPLE, name: 'Apple', isBlock: false, maxStack: 64, foodRestore: 4 },
  [ItemId.BREAD]: { id: ItemId.BREAD, name: 'Bread', isBlock: false, maxStack: 64, foodRestore: 6 },
  [ItemId.RAW_PORKCHOP]: { id: ItemId.RAW_PORKCHOP, name: 'Raw Porkchop', isBlock: false, maxStack: 64, foodRestore: 3 },
  [ItemId.COOKED_PORKCHOP]: { id: ItemId.COOKED_PORKCHOP, name: 'Cooked Porkchop', isBlock: false, maxStack: 64, foodRestore: 8 },
  [ItemId.RAW_MUTTON]: { id: ItemId.RAW_MUTTON, name: 'Raw Mutton', isBlock: false, maxStack: 64, foodRestore: 2 },
  [ItemId.COOKED_MUTTON]: { id: ItemId.COOKED_MUTTON, name: 'Cooked Mutton', isBlock: false, maxStack: 64, foodRestore: 6 },
  [ItemId.RAW_CHICKEN]: { id: ItemId.RAW_CHICKEN, name: 'Raw Chicken', isBlock: false, maxStack: 64, foodRestore: 2 },
  [ItemId.COOKED_CHICKEN]: { id: ItemId.COOKED_CHICKEN, name: 'Cooked Chicken', isBlock: false, maxStack: 64, foodRestore: 6 },
  [ItemId.ROTTEN_FLESH]: { id: ItemId.ROTTEN_FLESH, name: 'Rotten Flesh', isBlock: false, maxStack: 64, foodRestore: 2 },
  [ItemId.RAW_BEEF]: { id: ItemId.RAW_BEEF, name: 'Raw Beef', isBlock: false, maxStack: 64, foodRestore: 3 },
  [ItemId.COOKED_STEAK]: { id: ItemId.COOKED_STEAK, name: 'Cooked Steak', isBlock: false, maxStack: 64, foodRestore: 9 },

  [ItemId.WOOD_PICKAXE]: { id: ItemId.WOOD_PICKAXE, name: 'Wooden Pickaxe', isBlock: false, maxStack: 1, toolCategory: 'pickaxe', toolTier: 1, toolSpeed: 2.2, maxDurability: 59, fuelTicks: 200 },
  [ItemId.WOOD_AXE]: { id: ItemId.WOOD_AXE, name: 'Wooden Axe', isBlock: false, maxStack: 1, toolCategory: 'axe', toolTier: 1, toolSpeed: 2.2, maxDurability: 59, fuelTicks: 200 },
  [ItemId.WOOD_SHOVEL]: { id: ItemId.WOOD_SHOVEL, name: 'Wooden Shovel', isBlock: false, maxStack: 1, toolCategory: 'shovel', toolTier: 1, toolSpeed: 2.2, maxDurability: 59, fuelTicks: 200 },
  [ItemId.WOOD_SWORD]: { id: ItemId.WOOD_SWORD, name: 'Wooden Sword', isBlock: false, maxStack: 1, toolCategory: 'sword', toolTier: 1, toolSpeed: 1.5, maxDurability: 59, fuelTicks: 200 },

  [ItemId.STONE_PICKAXE]: { id: ItemId.STONE_PICKAXE, name: 'Stone Pickaxe', isBlock: false, maxStack: 1, toolCategory: 'pickaxe', toolTier: 2, toolSpeed: 4.0, maxDurability: 131 },
  [ItemId.STONE_AXE]: { id: ItemId.STONE_AXE, name: 'Stone Axe', isBlock: false, maxStack: 1, toolCategory: 'axe', toolTier: 2, toolSpeed: 4.0, maxDurability: 131 },
  [ItemId.STONE_SHOVEL]: { id: ItemId.STONE_SHOVEL, name: 'Stone Shovel', isBlock: false, maxStack: 1, toolCategory: 'shovel', toolTier: 2, toolSpeed: 4.0, maxDurability: 131 },
  [ItemId.STONE_SWORD]: { id: ItemId.STONE_SWORD, name: 'Stone Sword', isBlock: false, maxStack: 1, toolCategory: 'sword', toolTier: 2, toolSpeed: 1.5, maxDurability: 131 },

  [ItemId.IRON_PICKAXE]: { id: ItemId.IRON_PICKAXE, name: 'Iron Pickaxe', isBlock: false, maxStack: 1, toolCategory: 'pickaxe', toolTier: 3, toolSpeed: 6.0, maxDurability: 250 },
  [ItemId.IRON_AXE]: { id: ItemId.IRON_AXE, name: 'Iron Axe', isBlock: false, maxStack: 1, toolCategory: 'axe', toolTier: 3, toolSpeed: 6.0, maxDurability: 250 },
  [ItemId.IRON_SHOVEL]: { id: ItemId.IRON_SHOVEL, name: 'Iron Shovel', isBlock: false, maxStack: 1, toolCategory: 'shovel', toolTier: 3, toolSpeed: 6.0, maxDurability: 250 },
  [ItemId.IRON_SWORD]: { id: ItemId.IRON_SWORD, name: 'Iron Sword', isBlock: false, maxStack: 1, toolCategory: 'sword', toolTier: 3, toolSpeed: 1.5, maxDurability: 250 },

  [ItemId.DIAMOND_PICKAXE]: { id: ItemId.DIAMOND_PICKAXE, name: 'Diamond Pickaxe', isBlock: false, maxStack: 1, toolCategory: 'pickaxe', toolTier: 4, toolSpeed: 8.5, maxDurability: 1561 },
  [ItemId.DIAMOND_AXE]: { id: ItemId.DIAMOND_AXE, name: 'Diamond Axe', isBlock: false, maxStack: 1, toolCategory: 'axe', toolTier: 4, toolSpeed: 8.5, maxDurability: 1561 },
  [ItemId.DIAMOND_SHOVEL]: { id: ItemId.DIAMOND_SHOVEL, name: 'Diamond Shovel', isBlock: false, maxStack: 1, toolCategory: 'shovel', toolTier: 4, toolSpeed: 8.5, maxDurability: 1561 },
  [ItemId.DIAMOND_SWORD]: { id: ItemId.DIAMOND_SWORD, name: 'Diamond Sword', isBlock: false, maxStack: 1, toolCategory: 'sword', toolTier: 4, toolSpeed: 1.5, maxDurability: 1561 },
};

const BLOCK_FUEL: Partial<Record<number, number>> = {
  [BlockId.OAK_PLANKS]: 300,
  [BlockId.OAK_LOG]: 300,
  [BlockId.SPRUCE_LOG]: 300,
  [BlockId.CRAFTING_TABLE]: 300,
  [BlockId.BOOKSHELF]: 300,
  [BlockId.SAPLING]: 100,
};

export function getItemDef(id: number): ItemDef {
  if (NON_BLOCK_ITEMS[id]) return NON_BLOCK_ITEMS[id];
  const block = BLOCK_DEFS[id];
  if (block && id !== BlockId.AIR) {
    return {
      id,
      name: block.name,
      isBlock: true,
      maxStack: 64,
      fuelTicks: BLOCK_FUEL[id],
    };
  }
  return { id: 0, name: 'Empty', isBlock: false, maxStack: 0 };
}

export const CREATIVE_CATALOG: number[] = [
  BlockId.GRASS, BlockId.DIRT, BlockId.STONE, BlockId.COBBLESTONE, BlockId.STONE_BRICKS, BlockId.MOSSY_COBBLE,
  BlockId.SAND, BlockId.SANDSTONE, BlockId.GRAVEL, BlockId.CLAY, BlockId.SNOW, BlockId.SNOW_GRASS,
  BlockId.OAK_LOG, BlockId.OAK_PLANKS, BlockId.SPRUCE_LOG, BlockId.OAK_LEAVES, BlockId.SPRUCE_LEAVES,
  BlockId.GLASS, BlockId.ICE, BlockId.BRICKS, BlockId.BOOKSHELF, BlockId.TORCH, BlockId.GLOWSTONE,
  BlockId.CRAFTING_TABLE, BlockId.FURNACE, BlockId.BED, BlockId.TNT, BlockId.OBSIDIAN, BlockId.BEDROCK,
  BlockId.COAL_ORE, BlockId.IRON_ORE, BlockId.GOLD_ORE, BlockId.REDSTONE_ORE, BlockId.DIAMOND_ORE,
  BlockId.IRON_BLOCK, BlockId.GOLD_BLOCK, BlockId.DIAMOND_BLOCK,
  BlockId.WOOL_WHITE, BlockId.WOOL_RED, BlockId.WOOL_BLUE, BlockId.WOOL_GREEN, BlockId.WOOL_YELLOW,
  BlockId.CACTUS, BlockId.TALL_GRASS, BlockId.FLOWER_RED, BlockId.FLOWER_YELLOW, BlockId.SAPLING,
  ItemId.STICK, ItemId.COAL, ItemId.IRON_INGOT, ItemId.GOLD_INGOT, ItemId.DIAMOND, ItemId.REDSTONE_DUST,
  ItemId.APPLE, ItemId.BREAD,
  ItemId.COOKED_PORKCHOP, ItemId.COOKED_MUTTON, ItemId.COOKED_CHICKEN, ItemId.COOKED_STEAK,
  ItemId.RAW_PORKCHOP, ItemId.RAW_MUTTON, ItemId.RAW_CHICKEN, ItemId.RAW_BEEF,
  ItemId.DIAMOND_PICKAXE, ItemId.DIAMOND_AXE, ItemId.DIAMOND_SHOVEL, ItemId.DIAMOND_SWORD,
  ItemId.IRON_PICKAXE, ItemId.STONE_PICKAXE, ItemId.WOOD_PICKAXE,
];
