import { getItemDef } from '../blocks/items';
import { FurnaceState, InventorySlot } from '../types';
import { CraftingRecipe, SMELTING_RECIPES, getRecipeIngredients } from './recipes';

export const TOTAL_SLOTS = 36; // 0..8 hotbar, 9..35 main bag

export function createEmptyInventory(): (InventorySlot | null)[] {
  return new Array(TOTAL_SLOTS).fill(null);
}

export function countItem(inv: (InventorySlot | null)[], itemId: number): number {
  let total = 0;
  for (const s of inv) {
    if (s && s.id === itemId) total += s.count;
  }
  return total;
}

export function addItemToInventory(inv: (InventorySlot | null)[], itemId: number, count: number): number {
  if (itemId <= 0 || count <= 0) return 0;
  const def = getItemDef(itemId);
  if (def.maxStack <= 0) return count;
  let remaining = count;

  // 1. Merge into existing stacks
  if (def.maxStack > 1) {
    for (let i = 0; i < TOTAL_SLOTS && remaining > 0; i++) {
      const s = inv[i];
      if (s && s.id === itemId && s.count < def.maxStack) {
        const take = Math.min(remaining, def.maxStack - s.count);
        s.count += take;
        remaining -= take;
      }
    }
  }

  // 2. Fill empty slots
  for (let i = 0; i < TOTAL_SLOTS && remaining > 0; i++) {
    if (!inv[i]) {
      const take = Math.min(remaining, def.maxStack);
      inv[i] = {
        id: itemId,
        count: take,
        durability: def.maxDurability,
      };
      remaining -= take;
    }
  }

  return remaining;
}

export function removeItemFromInventory(inv: (InventorySlot | null)[], itemId: number, count: number): boolean {
  if (countItem(inv, itemId) < count) return false;
  let remaining = count;
  for (let i = 0; i < TOTAL_SLOTS && remaining > 0; i++) {
    const s = inv[i];
    if (s && s.id === itemId) {
      const take = Math.min(remaining, s.count);
      s.count -= take;
      remaining -= take;
      if (s.count <= 0) inv[i] = null;
    }
  }
  return true;
}

export function canCraftRecipe(inv: (InventorySlot | null)[], recipe: CraftingRecipe, hasTable: boolean): boolean {
  if (recipe.requiresTable && !hasTable) return false;
  const need = getRecipeIngredients(recipe);
  for (const [id, qty] of need) {
    if (countItem(inv, id) < qty) return false;
  }
  return true;
}

export function craftRecipeOnce(inv: (InventorySlot | null)[], recipe: CraftingRecipe, hasTable: boolean): boolean {
  if (!canCraftRecipe(inv, recipe, hasTable)) return false;
  const need = getRecipeIngredients(recipe);
  for (const [id, qty] of need) {
    removeItemFromInventory(inv, id, qty);
  }
  addItemToInventory(inv, recipe.result.id, recipe.result.count);
  return true;
}

export function damageSelectedTool(inv: (InventorySlot | null)[], hotbarIdx: number): boolean {
  const slot = inv[hotbarIdx];
  if (!slot || slot.durability === undefined) return false;
  slot.durability -= 1;
  if (slot.durability <= 0) {
    inv[hotbarIdx] = null;
    return true; // tool broke
  }
  return false;
}

/** Tick all active furnaces on the 20 TPS logic clock */
export function tickFurnace(
  f: FurnaceState,
  onLitChange: (lit: boolean) => void,
): void {
  const wasLit = f.burnTime > 0;
  if (f.burnTime > 0) {
    f.burnTime = Math.max(0, f.burnTime - 1);
  }

  const outputId = f.input ? SMELTING_RECIPES[f.input.id] : undefined;
  const canSmelt =
    Boolean(f.input && outputId) &&
    (!f.output || (f.output.id === outputId && f.output.count < 64));

  if (canSmelt && f.burnTime === 0 && f.fuel && f.fuel.count > 0) {
    const fuelTicks = getItemDef(f.fuel.id).fuelTicks ?? 0;
    if (fuelTicks > 0) {
      f.burnTime = fuelTicks;
      f.burnTotal = fuelTicks;
      f.fuel.count -= 1;
      if (f.fuel.count <= 0) f.fuel = null;
    }
  }

  if (canSmelt && f.burnTime > 0 && f.input && outputId) {
    f.cookTime += 1;
    if (f.cookTime >= 160) { // 8 seconds per smelt for snappy mobile play
      f.cookTime = 0;
      f.input.count -= 1;
      if (f.input.count <= 0) f.input = null;
      if (!f.output) {
        f.output = { id: outputId, count: 1 };
      } else {
        f.output.count += 1;
      }
    }
  } else {
    f.cookTime = Math.max(0, f.cookTime - 2);
  }

  const isLit = f.burnTime > 0;
  if (wasLit !== isLit) onLitChange(isLit);
}
