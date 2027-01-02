// Tile indices in the 16x16 procedural texture atlas
export const enum Tile {
  GRASS_TOP = 0,
  GRASS_SIDE = 1,
  DIRT = 2,
  STONE = 3,
  COBBLESTONE = 4,
  BEDROCK = 5,
  SAND = 6,
  SANDSTONE_TOP = 7,
  SANDSTONE_SIDE = 8,
  OAK_LOG_TOP = 9,
  OAK_LOG_SIDE = 10,
  OAK_PLANKS = 11,
  OAK_LEAVES = 12,
  WATER = 13,
  GLASS = 14,
  GRAVEL = 15,

  COAL_ORE = 16,
  IRON_ORE = 17,
  GOLD_ORE = 18,
  REDSTONE_ORE = 19,
  DIAMOND_ORE = 20,
  CRAFTING_TOP = 21,
  CRAFTING_SIDE = 22,
  CRAFTING_FRONT = 23,
  FURNACE_TOP = 24,
  FURNACE_SIDE = 25,
  FURNACE_FRONT = 26,
  FURNACE_FRONT_LIT = 27,
  TORCH = 28,
  GLOWSTONE = 29,
  BRICKS = 30,
  SNOW = 31,

  SNOW_GRASS_SIDE = 32,
  CACTUS_TOP = 33,
  CACTUS_SIDE = 34,
  TALL_GRASS = 35,
  FLOWER_RED = 36,
  FLOWER_YELLOW = 37,
  SAPLING = 38,
  BOOKSHELF = 39,
  IRON_BLOCK = 40,
  GOLD_BLOCK = 41,
  DIAMOND_BLOCK = 42,
  OBSIDIAN = 43,
  CLAY = 44,
  SPRUCE_LOG_SIDE = 45,
  SPRUCE_LEAVES = 46,
  WOOL_WHITE = 47,

  WOOL_RED = 48,
  WOOL_BLUE = 49,
  WOOL_GREEN = 50,
  WOOL_YELLOW = 51,
  DIRT_PATH_TOP = 52,
  MOSSY_COBBLE = 53,
  STONE_BRICKS = 54,
  CHEST_TOP = 55,
  CHEST_SIDE = 56,
  CHEST_FRONT = 57,
  LADDER = 58,
  TNT_TOP = 59,
  TNT_SIDE = 60,
  GRASS_SNOW_SIDE_UNUSED = 61,
  SANDSTONE_BOTTOM = 62,
  ICE = 63,
  BED_TOP = 64,
  BED_SIDE = 65,
  LAVA = 66,
  OAK_DOOR = 67,
  FARMLAND = 68,
  FARMLAND_WET = 69,
  WHEAT_1 = 70,
  WHEAT_2 = 71,
  WHEAT_3 = 72,
  OAK_DOOR_TOP = 73,
}

export const enum BlockId {
  AIR = 0,
  GRASS = 1,
  DIRT = 2,
  STONE = 3,
  COBBLESTONE = 4,
  BEDROCK = 5,
  SAND = 6,
  SANDSTONE = 7,
  OAK_LOG = 8,
  OAK_PLANKS = 9,
  OAK_LEAVES = 10,
  WATER = 11,
  GLASS = 12,
  GRAVEL = 13,
  COAL_ORE = 14,
  IRON_ORE = 15,
  GOLD_ORE = 16,
  REDSTONE_ORE = 17,
  DIAMOND_ORE = 18,
  CRAFTING_TABLE = 19,
  FURNACE = 20,
  FURNACE_LIT = 21,
  TORCH = 22,
  GLOWSTONE = 23,
  BRICKS = 24,
  SNOW = 25,
  SNOW_GRASS = 26,
  CACTUS = 27,
  TALL_GRASS = 28,
  FLOWER_RED = 29,
  FLOWER_YELLOW = 30,
  SAPLING = 31,
  BOOKSHELF = 32,
  IRON_BLOCK = 33,
  GOLD_BLOCK = 34,
  DIAMOND_BLOCK = 35,
  OBSIDIAN = 36,
  CLAY = 37,
  SPRUCE_LOG = 38,
  SPRUCE_LEAVES = 39,
  WOOL_WHITE = 40,
  WOOL_RED = 41,
  WOOL_BLUE = 42,
  WOOL_GREEN = 43,
  WOOL_YELLOW = 44,
  MOSSY_COBBLE = 45,
  STONE_BRICKS = 46,
  TNT = 47,
  ICE = 48,
  BED = 49,
  CHEST = 50,
  OAK_DOOR_CLOSED = 51,
  OAK_DOOR_OPEN = 52,
  LAVA = 53,
  OAK_FENCE = 54,
  OAK_SLAB = 55,
  COBBLE_SLAB = 56,
  LADDER = 57,
  FARMLAND = 58,
  FARMLAND_WET = 59,
  WHEAT_1 = 60,
  WHEAT_2 = 61,
  WHEAT_3 = 62,
}

export type ToolCategory = 'none' | 'pickaxe' | 'axe' | 'shovel' | 'hoe';
export type BlockRenderShape =
  | 'cube'
  | 'water'
  | 'lava'
  | 'cross'
  | 'torch'
  | 'cactus'
  | 'bed'
  | 'chest'
  | 'door'
  | 'door_open'
  | 'fence'
  | 'slab'
  | 'ladder';
export type BlockSoundGroup = 'stone' | 'grass' | 'wood' | 'sand' | 'glass' | 'leaves' | 'snow' | 'water' | 'wool';

export interface BlockDef {
  id: BlockId;
  name: string;
  solid: boolean; // blocks movement / AABB collision
  opaque: boolean; // blocks skylight & culls adjacent opaque faces
  transparent: boolean; // rendered in transparent pass or cutout
  shape: BlockRenderShape;
  lightEmit: number; // 0..15 blocklight emission
  lightAttenuate: number; // skylight reduction passing through
  hardness: number; // seconds to break by hand (-1 = unbreakable)
  tool: ToolCategory;
  minToolTier: number; // 0=hand, 1=wood, 2=stone, 3=iron, 4=diamond
  dropItem: number; // 0 = no drop (ItemId matches BlockId for blocks < 200)
  dropCount: number;
  replaceable?: boolean;
  interactive?: 'crafting_table' | 'furnace' | 'bed' | 'chest' | 'door' | 'tnt';
  sound: BlockSoundGroup;
  tiles: {
    top: Tile;
    bottom: Tile;
    side: Tile;
    front?: Tile;
  };
  particleColor: string;
}

const fullCube = (
  id: BlockId,
  name: string,
  tile: Tile,
  hardness: number,
  tool: ToolCategory,
  sound: BlockSoundGroup,
  particleColor: string,
  extra: Partial<BlockDef> = {},
): BlockDef => ({
  id,
  name,
  solid: true,
  opaque: true,
  transparent: false,
  shape: 'cube',
  lightEmit: 0,
  lightAttenuate: 15,
  hardness,
  tool,
  minToolTier: 0,
  dropItem: id,
  dropCount: 1,
  sound,
  tiles: { top: tile, bottom: tile, side: tile },
  particleColor,
  ...extra,
});

export const BLOCK_DEFS: Record<number, BlockDef> = {
  [BlockId.AIR]: {
    id: BlockId.AIR,
    name: 'Air',
    solid: false,
    opaque: false,
    transparent: true,
    shape: 'cube',
    lightEmit: 0,
    lightAttenuate: 0,
    hardness: 0,
    tool: 'none',
    minToolTier: 0,
    dropItem: 0,
    dropCount: 0,
    replaceable: true,
    sound: 'stone',
    tiles: { top: Tile.STONE, bottom: Tile.STONE, side: Tile.STONE },
    particleColor: '#ffffff',
  },
  [BlockId.GRASS]: {
    ...fullCube(BlockId.GRASS, 'Grass Block', Tile.GRASS_SIDE, 0.9, 'shovel', 'grass', '#6aa84f', {
      dropItem: BlockId.DIRT,
    }),
    tiles: { top: Tile.GRASS_TOP, bottom: Tile.DIRT, side: Tile.GRASS_SIDE },
  },
  [BlockId.DIRT]: fullCube(BlockId.DIRT, 'Dirt', Tile.DIRT, 0.75, 'shovel', 'grass', '#866043'),
  [BlockId.STONE]: fullCube(BlockId.STONE, 'Stone', Tile.STONE, 2.2, 'pickaxe', 'stone', '#808080', {
    minToolTier: 1,
    dropItem: BlockId.COBBLESTONE,
  }),
  [BlockId.COBBLESTONE]: fullCube(BlockId.COBBLESTONE, 'Cobblestone', Tile.COBBLESTONE, 2.8, 'pickaxe', 'stone', '#7a7a7a', {
    minToolTier: 1,
  }),
  [BlockId.BEDROCK]: fullCube(BlockId.BEDROCK, 'Bedrock', Tile.BEDROCK, -1, 'none', 'stone', '#3f3f3f'),
  [BlockId.SAND]: fullCube(BlockId.SAND, 'Sand', Tile.SAND, 0.75, 'shovel', 'sand', '#ded09d'),
  [BlockId.SANDSTONE]: {
    ...fullCube(BlockId.SANDSTONE, 'Sandstone', Tile.SANDSTONE_SIDE, 1.4, 'pickaxe', 'stone', '#d8c88d', {
      minToolTier: 1,
    }),
    tiles: { top: Tile.SANDSTONE_TOP, bottom: Tile.SANDSTONE_BOTTOM, side: Tile.SANDSTONE_SIDE },
  },
  [BlockId.OAK_LOG]: {
    ...fullCube(BlockId.OAK_LOG, 'Oak Log', Tile.OAK_LOG_SIDE, 2.0, 'axe', 'wood', '#6c5433'),
    tiles: { top: Tile.OAK_LOG_TOP, bottom: Tile.OAK_LOG_TOP, side: Tile.OAK_LOG_SIDE },
  },
  [BlockId.OAK_PLANKS]: fullCube(BlockId.OAK_PLANKS, 'Oak Planks', Tile.OAK_PLANKS, 1.8, 'axe', 'wood', '#b38b59'),
  [BlockId.OAK_LEAVES]: fullCube(BlockId.OAK_LEAVES, 'Oak Leaves', Tile.OAK_LEAVES, 0.35, 'none', 'leaves', '#3c8527', {
    opaque: false,
    transparent: false, // cutout rendered in opaque pass
    lightAttenuate: 1,
    dropItem: BlockId.SAPLING,
    dropCount: 1,
  }),
  [BlockId.WATER]: fullCube(BlockId.WATER, 'Water', Tile.WATER, -1, 'none', 'water', '#3f76e4', {
    solid: false,
    opaque: false,
    transparent: true,
    shape: 'water',
    lightAttenuate: 2,
    dropItem: 0,
    dropCount: 0,
    replaceable: true,
  }),
  [BlockId.GLASS]: fullCube(BlockId.GLASS, 'Glass', Tile.GLASS, 0.45, 'none', 'glass', '#cfe7ef', {
    opaque: false,
    transparent: true,
    lightAttenuate: 0,
    dropItem: 0,
  }),
  [BlockId.GRAVEL]: fullCube(BlockId.GRAVEL, 'Gravel', Tile.GRAVEL, 0.9, 'shovel', 'sand', '#8b8380'),
  [BlockId.COAL_ORE]: fullCube(BlockId.COAL_ORE, 'Coal Ore', Tile.COAL_ORE, 3.0, 'pickaxe', 'stone', '#4b4b4b', {
    minToolTier: 1,
    dropItem: 201, // ItemId.COAL
  }),
  [BlockId.IRON_ORE]: fullCube(BlockId.IRON_ORE, 'Iron Ore', Tile.IRON_ORE, 3.6, 'pickaxe', 'stone', '#b3957f', {
    minToolTier: 2,
  }),
  [BlockId.GOLD_ORE]: fullCube(BlockId.GOLD_ORE, 'Gold Ore', Tile.GOLD_ORE, 4.0, 'pickaxe', 'stone', '#f0cf52', {
    minToolTier: 3,
  }),
  [BlockId.REDSTONE_ORE]: fullCube(BlockId.REDSTONE_ORE, 'Redstone Ore', Tile.REDSTONE_ORE, 3.8, 'pickaxe', 'stone', '#c42424', {
    minToolTier: 3,
    lightEmit: 5,
    dropItem: 206, // ItemId.REDSTONE_DUST
    dropCount: 3,
  }),
  [BlockId.DIAMOND_ORE]: fullCube(BlockId.DIAMOND_ORE, 'Diamond Ore', Tile.DIAMOND_ORE, 4.6, 'pickaxe', 'stone', '#4ce6e0', {
    minToolTier: 3,
    dropItem: 205, // ItemId.DIAMOND
  }),
  [BlockId.CRAFTING_TABLE]: {
    ...fullCube(BlockId.CRAFTING_TABLE, 'Crafting Table', Tile.CRAFTING_SIDE, 2.0, 'axe', 'wood', '#9c6e3b', {
      interactive: 'crafting_table',
    }),
    tiles: {
      top: Tile.CRAFTING_TOP,
      bottom: Tile.OAK_PLANKS,
      side: Tile.CRAFTING_SIDE,
      front: Tile.CRAFTING_FRONT,
    },
  },
  [BlockId.FURNACE]: {
    ...fullCube(BlockId.FURNACE, 'Furnace', Tile.FURNACE_SIDE, 3.2, 'pickaxe', 'stone', '#6f6f6f', {
      minToolTier: 1,
      interactive: 'furnace',
    }),
    tiles: {
      top: Tile.FURNACE_TOP,
      bottom: Tile.FURNACE_TOP,
      side: Tile.FURNACE_SIDE,
      front: Tile.FURNACE_FRONT,
    },
  },
  [BlockId.FURNACE_LIT]: {
    ...fullCube(BlockId.FURNACE_LIT, 'Lit Furnace', Tile.FURNACE_SIDE, 3.2, 'pickaxe', 'stone', '#ff9933', {
      minToolTier: 1,
      lightEmit: 13,
      dropItem: BlockId.FURNACE,
      interactive: 'furnace',
    }),
    tiles: {
      top: Tile.FURNACE_TOP,
      bottom: Tile.FURNACE_TOP,
      side: Tile.FURNACE_SIDE,
      front: Tile.FURNACE_FRONT_LIT,
    },
  },
  [BlockId.TORCH]: fullCube(BlockId.TORCH, 'Torch', Tile.TORCH, 0.12, 'none', 'wood', '#ffd166', {
    solid: false,
    opaque: false,
    transparent: false,
    shape: 'torch',
    lightEmit: 14,
    lightAttenuate: 0,
  }),
  [BlockId.GLOWSTONE]: fullCube(BlockId.GLOWSTONE, 'Glowstone', Tile.GLOWSTONE, 0.55, 'none', 'glass', '#f7d56a', {
    lightEmit: 15,
    lightAttenuate: 0,
  }),
  [BlockId.BRICKS]: fullCube(BlockId.BRICKS, 'Bricks', Tile.BRICKS, 2.8, 'pickaxe', 'stone', '#9e473b', {
    minToolTier: 1,
  }),
  [BlockId.SNOW]: fullCube(BlockId.SNOW, 'Snow Block', Tile.SNOW, 0.55, 'shovel', 'snow', '#f2f7fb'),
  [BlockId.SNOW_GRASS]: {
    ...fullCube(BlockId.SNOW_GRASS, 'Snowy Grass', Tile.SNOW_GRASS_SIDE, 0.9, 'shovel', 'snow', '#e8f1f5', {
      dropItem: BlockId.DIRT,
    }),
    tiles: { top: Tile.SNOW, bottom: Tile.DIRT, side: Tile.SNOW_GRASS_SIDE },
  },
  [BlockId.CACTUS]: {
    ...fullCube(BlockId.CACTUS, 'Cactus', Tile.CACTUS_SIDE, 0.65, 'none', 'grass', '#4c8e35', {
      opaque: false,
      shape: 'cactus',
      lightAttenuate: 0,
    }),
    tiles: { top: Tile.CACTUS_TOP, bottom: Tile.CACTUS_TOP, side: Tile.CACTUS_SIDE },
  },
  [BlockId.TALL_GRASS]: fullCube(BlockId.TALL_GRASS, 'Tall Grass', Tile.TALL_GRASS, 0.1, 'none', 'grass', '#5e9f3a', {
    solid: false,
    opaque: false,
    transparent: false,
    shape: 'cross',
    lightAttenuate: 0,
    dropItem: 0,
    dropCount: 0,
    replaceable: true,
  }),
  [BlockId.FLOWER_RED]: fullCube(BlockId.FLOWER_RED, 'Poppy', Tile.FLOWER_RED, 0.1, 'none', 'grass', '#db3535', {
    solid: false,
    opaque: false,
    transparent: false,
    shape: 'cross',
    lightAttenuate: 0,
  }),
  [BlockId.FLOWER_YELLOW]: fullCube(BlockId.FLOWER_YELLOW, 'Dandelion', Tile.FLOWER_YELLOW, 0.1, 'none', 'grass', '#f2d32e', {
    solid: false,
    opaque: false,
    transparent: false,
    shape: 'cross',
    lightAttenuate: 0,
  }),
  [BlockId.SAPLING]: fullCube(BlockId.SAPLING, 'Oak Sapling', Tile.SAPLING, 0.12, 'none', 'grass', '#5a8f34', {
    solid: false,
    opaque: false,
    transparent: false,
    shape: 'cross',
    lightAttenuate: 0,
  }),
  [BlockId.BOOKSHELF]: {
    ...fullCube(BlockId.BOOKSHELF, 'Bookshelf', Tile.BOOKSHELF, 1.8, 'axe', 'wood', '#8a5d34'),
    tiles: { top: Tile.OAK_PLANKS, bottom: Tile.OAK_PLANKS, side: Tile.BOOKSHELF },
  },
  [BlockId.IRON_BLOCK]: fullCube(BlockId.IRON_BLOCK, 'Iron Block', Tile.IRON_BLOCK, 4.2, 'pickaxe', 'stone', '#d8d8d8', {
    minToolTier: 2,
  }),
  [BlockId.GOLD_BLOCK]: fullCube(BlockId.GOLD_BLOCK, 'Gold Block', Tile.GOLD_BLOCK, 3.8, 'pickaxe', 'stone', '#f6d13c', {
    minToolTier: 3,
  }),
  [BlockId.DIAMOND_BLOCK]: fullCube(BlockId.DIAMOND_BLOCK, 'Diamond Block', Tile.DIAMOND_BLOCK, 4.8, 'pickaxe', 'stone', '#4ce4de', {
    minToolTier: 3,
  }),
  [BlockId.OBSIDIAN]: fullCube(BlockId.OBSIDIAN, 'Obsidian', Tile.OBSIDIAN, 16.0, 'pickaxe', 'stone', '#241736', {
    minToolTier: 4,
  }),
  [BlockId.CLAY]: fullCube(BlockId.CLAY, 'Clay', Tile.CLAY, 0.9, 'shovel', 'sand', '#9ea6b5'),
  [BlockId.SPRUCE_LOG]: {
    ...fullCube(BlockId.SPRUCE_LOG, 'Spruce Log', Tile.SPRUCE_LOG_SIDE, 2.0, 'axe', 'wood', '#4a3520'),
    tiles: { top: Tile.OAK_LOG_TOP, bottom: Tile.OAK_LOG_TOP, side: Tile.SPRUCE_LOG_SIDE },
  },
  [BlockId.SPRUCE_LEAVES]: fullCube(BlockId.SPRUCE_LEAVES, 'Spruce Leaves', Tile.SPRUCE_LEAVES, 0.35, 'none', 'leaves', '#285e3a', {
    opaque: false,
    transparent: false,
    lightAttenuate: 1,
    dropItem: BlockId.SAPLING,
  }),
  [BlockId.WOOL_WHITE]: fullCube(BlockId.WOOL_WHITE, 'White Wool', Tile.WOOL_WHITE, 0.75, 'none', 'wool', '#f0f0f0'),
  [BlockId.WOOL_RED]: fullCube(BlockId.WOOL_RED, 'Red Wool', Tile.WOOL_RED, 0.75, 'none', 'wool', '#c4312d'),
  [BlockId.WOOL_BLUE]: fullCube(BlockId.WOOL_BLUE, 'Blue Wool', Tile.WOOL_BLUE, 0.75, 'none', 'wool', '#2e4fc4'),
  [BlockId.WOOL_GREEN]: fullCube(BlockId.WOOL_GREEN, 'Green Wool', Tile.WOOL_GREEN, 0.75, 'none', 'wool', '#3a8f34'),
  [BlockId.WOOL_YELLOW]: fullCube(BlockId.WOOL_YELLOW, 'Yellow Wool', Tile.WOOL_YELLOW, 0.75, 'none', 'wool', '#ebd038'),
  [BlockId.MOSSY_COBBLE]: fullCube(BlockId.MOSSY_COBBLE, 'Mossy Cobble', Tile.MOSSY_COBBLE, 2.8, 'pickaxe', 'stone', '#627858', {
    minToolTier: 1,
  }),
  [BlockId.STONE_BRICKS]: fullCube(BlockId.STONE_BRICKS, 'Stone Bricks', Tile.STONE_BRICKS, 2.8, 'pickaxe', 'stone', '#7d7d7d', {
    minToolTier: 1,
  }),
  [BlockId.TNT]: {
    ...fullCube(BlockId.TNT, 'TNT', Tile.TNT_SIDE, 0.4, 'none', 'grass', '#db352c', {
      interactive: 'tnt',
    }),
    tiles: { top: Tile.TNT_TOP, bottom: Tile.TNT_TOP, side: Tile.TNT_SIDE },
  },
  [BlockId.ICE]: fullCube(BlockId.ICE, 'Ice', Tile.ICE, 0.8, 'pickaxe', 'glass', '#a2d5f5', {
    opaque: false,
    transparent: true,
    lightAttenuate: 1,
    dropItem: 0,
  }),
  [BlockId.BED]: {
    ...fullCube(BlockId.BED, 'Cozy Bed', Tile.BED_SIDE, 0.8, 'axe', 'wool', '#c83a32', {
      opaque: false,
      shape: 'bed',
      lightAttenuate: 0,
      interactive: 'bed',
    }),
    tiles: { top: Tile.BED_TOP, bottom: Tile.OAK_PLANKS, side: Tile.BED_SIDE },
  },
  [BlockId.CHEST]: {
    ...fullCube(BlockId.CHEST, 'Chest', Tile.CHEST_SIDE, 1.8, 'axe', 'wood', '#9c6e3b', {
      opaque: false,
      shape: 'chest',
      lightAttenuate: 0,
      interactive: 'chest',
    }),
    tiles: { top: Tile.CHEST_TOP, bottom: Tile.CHEST_TOP, side: Tile.CHEST_SIDE, front: Tile.CHEST_FRONT },
  },
  [BlockId.OAK_DOOR_CLOSED]: {
    ...fullCube(BlockId.OAK_DOOR_CLOSED, 'Oak Door', Tile.OAK_DOOR, 2.0, 'axe', 'wood', '#8c6239', {
      opaque: false,
      shape: 'door',
      lightAttenuate: 0,
      interactive: 'door',
    }),
    tiles: { top: Tile.OAK_PLANKS, bottom: Tile.OAK_PLANKS, side: Tile.OAK_DOOR },
  },
  [BlockId.OAK_DOOR_OPEN]: {
    ...fullCube(BlockId.OAK_DOOR_OPEN, 'Oak Door', Tile.OAK_DOOR, 2.0, 'axe', 'wood', '#8c6239', {
      solid: false,
      opaque: false,
      shape: 'door_open',
      lightAttenuate: 0,
      interactive: 'door',
      dropItem: BlockId.OAK_DOOR_CLOSED,
    }),
    tiles: { top: Tile.OAK_PLANKS, bottom: Tile.OAK_PLANKS, side: Tile.OAK_DOOR },
  },
  [BlockId.LAVA]: fullCube(BlockId.LAVA, 'Lava', Tile.LAVA, -1, 'none', 'water', '#ff6a00', {
    solid: false,
    opaque: false,
    transparent: false,
    shape: 'lava',
    lightEmit: 15,
    lightAttenuate: 0,
    dropItem: 0,
    dropCount: 0,
    replaceable: true,
  }),
  [BlockId.OAK_FENCE]: fullCube(BlockId.OAK_FENCE, 'Oak Fence', Tile.OAK_PLANKS, 1.5, 'axe', 'wood', '#a57c4b', {
    opaque: false,
    shape: 'fence',
    lightAttenuate: 0,
  }),
  [BlockId.OAK_SLAB]: fullCube(BlockId.OAK_SLAB, 'Oak Slab', Tile.OAK_PLANKS, 1.4, 'axe', 'wood', '#b38b59', {
    opaque: false,
    shape: 'slab',
    lightAttenuate: 0,
  }),
  [BlockId.COBBLE_SLAB]: fullCube(BlockId.COBBLE_SLAB, 'Cobble Slab', Tile.COBBLESTONE, 2.0, 'pickaxe', 'stone', '#7a7a7a', {
    opaque: false,
    shape: 'slab',
    minToolTier: 1,
    lightAttenuate: 0,
  }),
  [BlockId.LADDER]: fullCube(BlockId.LADDER, 'Ladder', Tile.LADDER, 0.5, 'axe', 'wood', '#9f703d', {
    solid: false,
    opaque: false,
    shape: 'ladder',
    lightAttenuate: 0,
  }),
  [BlockId.FARMLAND]: {
    ...fullCube(BlockId.FARMLAND, 'Farmland', Tile.DIRT, 0.7, 'shovel', 'grass', '#6e4c2e', {
      dropItem: BlockId.DIRT,
    }),
    tiles: { top: Tile.FARMLAND, bottom: Tile.DIRT, side: Tile.DIRT },
  },
  [BlockId.FARMLAND_WET]: {
    ...fullCube(BlockId.FARMLAND_WET, 'Hydrated Soil', Tile.DIRT, 0.7, 'shovel', 'grass', '#462c18', {
      dropItem: BlockId.DIRT,
    }),
    tiles: { top: Tile.FARMLAND_WET, bottom: Tile.DIRT, side: Tile.DIRT },
  },
  [BlockId.WHEAT_1]: fullCube(BlockId.WHEAT_1, 'Wheat Sprout', Tile.WHEAT_1, 0.08, 'none', 'grass', '#6da832', {
    solid: false, opaque: false, shape: 'cross', lightAttenuate: 0, dropItem: 258,
  }),
  [BlockId.WHEAT_2]: fullCube(BlockId.WHEAT_2, 'Growing Wheat', Tile.WHEAT_2, 0.08, 'none', 'grass', '#a2b835', {
    solid: false, opaque: false, shape: 'cross', lightAttenuate: 0, dropItem: 258,
  }),
  [BlockId.WHEAT_3]: fullCube(BlockId.WHEAT_3, 'Golden Wheat', Tile.WHEAT_3, 0.1, 'none', 'grass', '#e0b938', {
    solid: false, opaque: false, shape: 'cross', lightAttenuate: 0, dropItem: 257,
  }),
};

export function getBlockDef(id: number): BlockDef {
  return BLOCK_DEFS[id] ?? BLOCK_DEFS[BlockId.AIR];
}

export const isBlockSolid = (id: number): boolean => getBlockDef(id).solid;
export const isBlockOpaque = (id: number): boolean => getBlockDef(id).opaque;
export const isBlockTransparent = (id: number): boolean => getBlockDef(id).transparent;
export const isBlockReplaceable = (id: number): boolean => id === BlockId.AIR || Boolean(getBlockDef(id).replaceable);
