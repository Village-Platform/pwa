import { useId } from "react";
import { Badge, GoldButton, Modal } from "../../components/ui.jsx";
import { MAX_ITEMS } from "../../lib/food/cart";
import { egp } from "../../lib/format";
import {
  chosenVariant,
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

/**
 * Choose a size and extras for one item (Android ItemSheet). Every group says its rule (required or
 * optional, one or up to N), and the price follows the picks. `choice` is an ItemChoice from
 * lib/food/itemChoice; `onChange(next)` replaces it.
 *
 * `onAdd` puts the choice in the cart. Without it the sheet only shows the choices and their price,
 * with no quantity and no add button.
 */
export default function ItemSheet({ choice, onChange, onAdd, onDismiss }) {
  const item = choice.item;
  const titleId = useId();
  const photo = item.photo_url?.trim();
  // Until every required choice is made, the button says which one is missing.
  const missingGroup = item.option_groups.find((g) => g.required && !(choice.picked[g.id] ?? []).length);
  const missing =
    item.variants.length > 0 && !chosenVariant(choice)
      ? S.foodChooseSize
      : missingGroup
        ? S.foodChooseGroup(missingGroup.name)
        : null;
  return (
    <Modal sheet labelledBy={titleId} onClose={onDismiss}>
      <div className="compose-text overflow-y-auto px-4 pb-4 space-y-4">
        {photo && (
          <img
            src={photo}
            alt=""
            decoding="async"
            className="block h-[190px] w-full rounded-[18px] bg-surface2 object-cover"
          />
        )}
        <div className="space-y-1">
          <h3 id={titleId} className="text-xl font-extrabold">
            {item.name}
          </h3>
          {item.description.trim() && (
            <p className="text-sm text-muted" style={{ lineHeight: "20px", paddingBlock: "5px" }}>
              {item.description}
            </p>
          )}
          <p className="font-bold">{egp(chosenVariant(choice)?.price_cents ?? item.price_cents)}</p>
        </div>
        {item.variants.length > 0 && (
          <Group title={S.foodChooseSize} required rule={S.foodPickOne} done={!!chosenVariant(choice)}>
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
              done={picked.length > 0}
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
      <div className="compose-text flex items-center gap-3 px-4 pt-2 pb-4">
        {onAdd ? (
          <>
            <QuantityStepper
              quantity={choice.quantity}
              max={MAX_ITEMS}
              onChange={(q) => onChange(setQuantity(choice, q))}
            />
            <GoldButton className="flex-1" disabled={!isComplete(choice)} onClick={onAdd}>
              {missing ?? S.foodAddToCart(egp(totalCents(choice)))}
            </GoldButton>
          </>
        ) : (
          <p className="flex-1 text-center text-lg font-extrabold">{egp(unitPriceCents(choice))}</p>
        )}
      </div>
    </Modal>
  );
}

function Group({ title, required, rule, done, children }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="space-y-1.5">
      <div className="flex items-center gap-2">
        <div className="flex-1">
          <h4 id={id} className="font-bold text-base">
            {title}
          </h4>
          <p className="text-xs text-muted">{rule}</p>
        </div>
        {/* A required group turns green once it is answered, so the missing one stands out. */}
        {required && done ? (
          <Badge tone="green" icon="check">
            {S.foodDone}
          </Badge>
        ) : required ? (
          <Badge tone="gold">{S.foodRequired}</Badge>
        ) : (
          <Badge tone="gray">{S.foodOptional}</Badge>
        )}
      </div>
      {children}
    </div>
  );
}

function ChoiceRow({ name, label, price, selected, radio, disabled = false, onToggle }) {
  return (
    <label
      className={`flex items-center gap-2.5 min-h-[52px] rounded-xl ps-1 pe-3.5 ${
        selected ? "border-[1.5px] border-primary bg-primary/8" : "border border-line bg-surface"
      } ${disabled ? "text-muted" : "active:bg-surface2"}`}
    >
      {/* Android's RadioButton / Checkbox: a 20dp control in a 48dp square. */}
      <span className="grid w-12 h-12 shrink-0 place-items-center">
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
      </span>
      <span className={`flex-1 text-[15px] ${selected ? "font-semibold" : ""}`}>{label}</span>
      {price && <span className={`text-sm ${selected ? "text-ink" : "text-muted"}`}>{price}</span>}
    </label>
  );
}
