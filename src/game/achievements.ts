export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  xpReward: number;
  icon: string;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'getting_wood', title: 'Getting Wood', description: 'Chop down a tree log', xpReward: 10, icon: '🪵' },
  { id: 'stone_age', title: 'Stone Age', description: 'Mine Cobblestone with a pickaxe', xpReward: 15, icon: '⛏' },
  { id: 'workbench', title: 'Benchmaking', description: 'Craft or open a Crafting Table', xpReward: 15, icon: '🔨' },
  { id: 'acquire_iron', title: 'Acquire Hardware', description: 'Smelt an Iron Ingot', xpReward: 25, icon: '🪙' },
  { id: 'diamonds', title: 'Diamonds!', description: 'Mine your first Diamond', xpReward: 60, icon: '💎' },
  { id: 'sweet_dreams', title: 'Sweet Dreams', description: 'Rest in a Cozy Bed', xpReward: 20, icon: '🛏' },
  { id: 'monster_hunter', title: 'Monster Hunter', description: 'Defeat a Zombie, Creeper, or Skeleton', xpReward: 30, icon: '⚔' },
  { id: 'sharpshooter', title: 'Take Aim', description: 'Fire an arrow from a Bow', xpReward: 20, icon: '🏹' },
  { id: 'pyromaniac', title: 'Boom!', description: 'Ignite and detonate TNT', xpReward: 25, icon: '💥' },
  { id: 'master_farmer', title: 'A Seedy Place', description: 'Till soil & harvest Golden Wheat', xpReward: 25, icon: '🌾' },
  { id: 'well_armored', title: 'Suit Up', description: 'Equip a piece of Iron or Diamond armor', xpReward: 30, icon: '🛡' },
  { id: 'ice_bucket', title: 'Obsidian Alchemist', description: 'Quench Lava with Water', xpReward: 35, icon: '🌋' },
  { id: 'level_5', title: 'Seasoned Explorer', description: 'Reach Experience Level 5', xpReward: 50, icon: '✨' },
];

export function xpForLevel(level: number): number {
  return 25 + level * 15;
}
