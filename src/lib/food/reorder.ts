import type { FoodItem, FoodMenu, FoodOrder, FoodOrderLine } from "../../api/types";
import { MAX_ITEMS, lineKey, type CartLine } from "./cart";
import { isComplete, toLine, type ItemChoice } from "./itemChoice";

// «اطلب تاني» (Android ui/food/Reorder.kt): a past order as cart lines, built from today's menu.

/** `changed`: something was left out (an item, a size or an extra that is gone), so the user is told. */
export interface ReorderLines {
  lines: CartLine[];
  changed: boolean;
}

/** The choice `line` made, on today's `item`, and whether part of it was left out; null when it can't be made. */
function choiceFor(item: FoodItem, line: FoodOrderLine): { choice: ItemChoice; leftOut: boolean } | null {
  let variantId: number | null = null;
  if (item.variants.length > 0) {
    const id = line.variant?.id ?? null;
    if (id == null || !item.variants.some((v) => v.id === id)) return null;
    variantId = id;
  }
  const wanted = new Set(line.options.map((o) => o.menu_option_id).filter((id) => id != null));
  const picked: Record<number, number[]> = {};
  let kept = 0;
  for (const group of item.option_groups) {
    const ids = group.options
      .map((o) => o.id)
      .filter((id) => wanted.has(id))
      .slice(0, Math.max(group.max_choices, 1));
    if (ids.length > 0) picked[group.id] = ids;
    kept += ids.length;
  }
  const choice: ItemChoice = { item, variantId, picked, quantity: 1 };
  if (!isComplete(choice)) return null;
  return { choice, leftOut: kept < line.options.length || (item.variants.length === 0 && line.variant != null) };
}

/**
 * Matches `order`'s lines to `menu` by id, never by name: names and prices are today's. A line is left
 * out when its item or its size is gone, or when what is left of its extras breaks the item's rules
 * (a required group with nothing picked). An extra that is gone is left out alone.
 */
export function reorderLines(order: Pick<FoodOrder, "items">, menu: FoodMenu): ReorderLines {
  const items = new Map(menu.categories.flatMap((c) => c.items).map((i) => [i.id, i]));
  let changed = false;
  let room = MAX_ITEMS;
  const byKey = new Map<string, CartLine>();
  for (const line of order.items) {
    const item = line.menu_item_id != null ? items.get(line.menu_item_id) : undefined;
    const match = item ? choiceFor(item, line) : null;
    const quantity = Math.min(Math.max(line.quantity, 1), room);
    if (!match || quantity === 0) {
      changed = true;
      continue;
    }
    if (match.leftOut || quantity < line.quantity) changed = true;
    room -= quantity;
    const cartLine = toLine({ ...match.choice, quantity });
    // The same item with the same choices is one cart line.
    const key = lineKey(cartLine);
    const same = byKey.get(key);
    byKey.set(key, same ? { ...same, quantity: same.quantity + quantity } : cartLine);
  }
  return { lines: [...byKey.values()], changed };
}
