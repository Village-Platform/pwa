import type { FoodItem } from "../../api/types";
import { variantName } from "./model";

/**
 * The size and extras picked for one item (Android ui/food/FoodViewModels.kt ItemChoice). The rules
 * are DorfSys's: an item with sizes needs one; a required group needs a pick; a group takes at most
 * `max_choices`, and with 1 it is a radio (picking another replaces the pick). Immutable: every
 * change returns a new choice.
 */
export interface ItemChoice {
  item: FoodItem;
  variantId: number | null;
  /** Option ids picked, by group id. */
  picked: Record<number, number[]>;
  quantity: number;
}

/** What goes into the cart (Android CartLine). The cart store lands in feat/food-checkout. */
export interface ChoiceLine {
  menuItemId: number;
  name: string;
  variantId: number | null;
  variantName: string | null;
  optionIds: number[];
  optionNames: string[];
  unitPriceCents: number;
  quantity: number;
}

/** A fresh choice: the only size is preselected, nothing else is. */
export const initialChoice = (item: FoodItem): ItemChoice => ({
  item,
  variantId: item.variants.length === 1 ? item.variants[0].id : null,
  picked: {},
  quantity: 1,
});

export const chosenVariant = (c: ItemChoice) => c.item.variants.find((v) => v.id === c.variantId) ?? null;

export const selectVariant = (c: ItemChoice, variantId: number): ItemChoice => ({ ...c, variantId });

export const setQuantity = (c: ItemChoice, quantity: number): ItemChoice => ({ ...c, quantity });

export function toggleOption(c: ItemChoice, groupId: number, optionId: number): ItemChoice {
  const group = c.item.option_groups.find((g) => g.id === groupId);
  if (!group) return c;
  const current = c.picked[groupId] ?? [];
  let next: number[];
  if (current.includes(optionId)) {
    // A required radio can't be emptied: pick another one instead.
    next = group.required && group.max_choices === 1 ? current : current.filter((id) => id !== optionId);
  } else if (group.max_choices <= 1) {
    next = [optionId];
  } else if (current.length >= group.max_choices) {
    next = current; // capped: untick one first
  } else {
    next = [...current, optionId];
  }
  return next === current ? c : { ...c, picked: { ...c.picked, [groupId]: next } };
}

const pickedOptions = (c: ItemChoice) =>
  c.item.option_groups.flatMap((g) => g.options.filter((o) => (c.picked[g.id] ?? []).includes(o.id)));

export function unitPriceCents(c: ItemChoice) {
  const base = chosenVariant(c)?.price_cents ?? c.item.price_cents;
  return base + pickedOptions(c).reduce((sum, o) => sum + o.price_delta_cents, 0);
}

export const totalCents = (c: ItemChoice) => unitPriceCents(c) * c.quantity;

/** Every rule met: a size when there are sizes, and every required group filled. */
export const isComplete = (c: ItemChoice) =>
  (c.item.variants.length === 0 || chosenVariant(c) != null) &&
  c.item.option_groups.every((g) => !g.required || (c.picked[g.id] ?? []).length > 0);

export function toLine(c: ItemChoice): ChoiceLine {
  const variant = chosenVariant(c);
  const options = pickedOptions(c);
  return {
    menuItemId: c.item.id,
    name: c.item.name,
    variantId: variant?.id ?? null,
    variantName: variant ? variantName(variant) : null,
    optionIds: options.map((o) => o.id),
    optionNames: options.map((o) => o.name),
    unitPriceCents: unitPriceCents(c),
    quantity: c.quantity,
  };
}
