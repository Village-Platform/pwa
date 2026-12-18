import { useId } from "react";
import { Badge, GoldButton, Modal } from "../../components/ui.jsx";
import { egp } from "../../lib/format";
import {
  isComplete,
  selectVariant,
  setQuantity,
  toggleOption,
  totalCents,
  unitPriceCents,
} from "../../lib/food/itemChoice";
import { variantName } from "../../lib/food/model";
import { S } from "../../lib/strings";
import { QuantityStepper } from "./parts.jsx";

/** Most items in one cart (DorfSys MaxOnlineOrderItems). TODO(feat/food-checkout): import from lib/food/cart. */
const MAX_ITEMS = 30;

/**
 * Choose a size and extras for one item (Android ItemSheet). Every group says its rule (required or
 * optional, one or up to N), and the price follows the picks. `choice` is an ItemChoice from
 * lib/food/itemChoice; `onChange(next)` replaces it.
 *
 * `onAdd` puts the choice in the cart. Without it (this branch: the cart lands in feat/food-checkout)
 * the sheet only shows the choices and their price, with no quantity and no add button.
 */
export default function ItemSheet({ choice, onChange, onAdd, onDismiss }) {
  const item = choice.item;
  const titleId = useId();
  return (
    <Modal sheet labelledBy={titleId} onClose={onDismiss}>
      <div className="mx-auto mt-3 mb-1 h-1 w-8 rounded-full bg-line" aria-hidden="true" />
      <div className="overflow-y-auto px-4 pt-2 pb-4 space-y-4">
        <div className="space-y-1">
          <h3 id={titleId} className="text-xl font-black">
            {item.name}
          </h3>
          {item.description.trim() && <p className="text-sm text-muted">{item.description}</p>}
        </div>
        {item.variants.length > 0 && (
          <Group title={S.foodChooseSize} required rule={S.foodPickOne}>
            {item.variants.map((v) => (
              <ChoiceRow
                key={v.id}
                name={`variant-${item.id}`}
                label={variantName(v)}
                price={egp(v.price_cents)}
                selected={choice.variantId === v.id}
                radio
                onToggle={() => onChange(selectVariant(choice, v.id))}
              />
            ))}
          </Group>
        )}
        {item.option_groups.map((g) => {
          const picked = choice.picked[g.id] ?? [];
          const radio = g.max_choices <= 1;
          return (
            <Group
              key={g.id}
              title={g.name}
              required={g.required}
              rule={radio ? S.foodPickOne : S.foodPickUpTo(g.max_choices)}
            >
              {g.options.map((o) => {
                const selected = picked.includes(o.id);
                return (
                  <ChoiceRow
                    key={o.id}
                    name={`group-${g.id}`}
                    label={o.name}
                    price={o.price_delta_cents === 0 ? null : `+ ${egp(o.price_delta_cents)}`}
                    selected={selected}
                    radio={radio}
                    // A full "up to N" group: the others wait until one is unticked.
                    disabled={!selected && !radio && picked.length >= g.max_choices}
                    onToggle={() => onChange(toggleOption(choice, g.id, o.id))}
                  />
                );
              })}
            </Group>
          );
        })}
      </div>
      <div className="flex items-center gap-3 border-t border-line px-4 pt-2 pb-4">
        {onAdd ? (
          <>
            <QuantityStepper
              quantity={choice.quantity}
              max={MAX_ITEMS}
              onChange={(q) => onChange(setQuantity(choice, q))}
            />
            <GoldButton className="flex-1" disabled={!isComplete(choice)} onClick={onAdd}>
              {S.foodAddToCart(egp(totalCents(choice)))}
            </GoldButton>
          </>
        ) : (
          <p className="flex-1 text-center text-lg font-black">{egp(unitPriceCents(choice))}</p>
        )}
      </div>
    </Modal>
  );
}

function Group({ title, required, rule, children }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="space-y-1.5">
      <div className="flex items-center gap-2">
        <div className="flex-1">
          <h4 id={id} className="font-bold">
            {title}
          </h4>
          <p className="text-xs text-muted">{rule}</p>
        </div>
        {required ? <Badge tone="gold">{S.foodRequired}</Badge> : <Badge tone="gray">{S.foodOptional}</Badge>}
      </div>
      {children}
    </div>
  );
}

function ChoiceRow({ name, label, price, selected, radio, disabled = false, onToggle }) {
  return (
    <label
      className={`flex items-center gap-2.5 min-h-12 rounded-xl px-1 ${disabled ? "text-muted" : "active:bg-surface2"}`}
    >
      <input
        type={radio ? "radio" : "checkbox"}
        name={name}
        checked={selected}
        disabled={disabled}
        onChange={onToggle}
        // A ticked radio fires no change; this lets a radio of an optional group be unticked.
        onClick={radio && selected ? onToggle : undefined}
        className="w-5 h-5 accent-primary"
      />
      <span className="flex-1">{label}</span>
      {price && <span className="text-sm text-muted">{price}</span>}
    </label>
  );
}
