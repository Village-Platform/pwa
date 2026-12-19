import { useState } from "react";
import { arabicNumber } from "../../lib/format";
import { S } from "../../lib/strings";
import { FieldLabel, FormField, Segmented } from "../../components/ui.jsx";
import {
  cleanPriceInput,
  fieldsFor,
  joinSahm,
  LOCATION_AREA_MAX,
  needsRentPeriod,
  parseNumber,
  splitSahm,
} from "./listingDraft";

/**
 * The real estate part of the listing form (Android ListingFormScreen's real estate section), built
 * from the sub-type's form (GET /listing_categories/:id/attributes): the deal, who advertises, the
 * price unit, the rent period when the unit does not say it, the sub-type's own fields for that deal,
 * and the area name. `edit` patches the draft; `errors` are the server's, by field.
 */
export default function RealEstateFields({ form, draft, edit, errors }) {
  const units = (draft.dealType && form.price_units[draft.dealType]) || [];
  const setDeal = (dealType) =>
    edit((d) => {
      const next = form.price_units[dealType] || [];
      const keep = next.some((u) => u.value === d.priceUnit);
      return { dealType, priceUnit: keep ? d.priceUnit : (next[0]?.value ?? null) };
    });
  const setAttribute = (key, value) => edit((d) => ({ attributes: { ...d.attributes, [key]: value } }));

  return (
    <>
      <Choice
        label={S.realEstate.deal}
        options={form.deal_types}
        selected={draft.dealType}
        onSelect={setDeal}
        error={errors.deal_type}
      />
      <Choice
        label={S.realEstate.advertiser}
        options={form.advertiser_types}
        selected={draft.advertiserType}
        onSelect={(advertiserType) => edit({ advertiserType })}
        error={errors.advertiser_type}
      />
      {units.length > 0 && (
        <Choice
          label={S.realEstate.priceUnit}
          options={units}
          selected={draft.priceUnit}
          onSelect={(priceUnit) => edit({ priceUnit })}
          error={errors.price_unit}
        />
      )}
      {needsRentPeriod(draft) && (
        <Choice
          label={S.realEstate.rentPeriod}
          options={form.rent_periods}
          selected={draft.rentPeriod}
          onSelect={(rentPeriod) => edit({ rentPeriod })}
          error={errors.rent_period}
        />
      )}

      {draft.dealType &&
        fieldsFor(form, draft.dealType).map((def) => (
          <Attribute
            key={def.key}
            def={def}
            value={draft.attributes[def.key]}
            onChange={(v) => setAttribute(def.key, v)}
            error={errors[`attributes.${def.key}`]}
          />
        ))}

      <div>
        <FormField
          label={S.realEstate.locationArea}
          value={draft.locationArea}
          maxLength={LOCATION_AREA_MAX}
          placeholder={S.realEstate.locationAreaPlaceholder}
          onChange={(e) => edit({ locationArea: e.target.value })}
          error={errors.location_area}
        />
        <p className="text-xs text-muted mt-1">{S.realEstate.locationAreaHint}</p>
      </div>
    </>
  );
}

/** One field of the sub-type's form, drawn by its type. */
function Attribute({ def, value, onChange, error }) {
  const label = def.required ? def.label : `${def.label} ${S.realEstate.optional}`;
  switch (def.type) {
    case "number":
      return def.key === "area_sahm" ? (
        <LandArea label={label} value={value} onChange={onChange} error={error} />
      ) : (
        <NumberField label={label} unit={def.unit} value={value ?? ""} onChange={onChange} error={error} />
      );
    case "enum":
      return (
        <Choice
          label={label}
          options={def.options ?? []}
          selected={value ?? null}
          // An optional choice is cleared by picking it again.
          onSelect={(v) => onChange(!def.required && v === value ? null : v)}
          error={error}
        />
      );
    case "multi_enum": {
      const picked = Array.isArray(value) ? value : [];
      return (
        <Chips
          label={label}
          multiple
          options={def.options ?? []}
          isOn={(v) => picked.includes(v)}
          onToggle={(v) => onChange(picked.includes(v) ? picked.filter((x) => x !== v) : [...picked, v])}
          error={error}
        />
      );
    }
    case "bool":
      return (
        <Choice
          label={label}
          // String values: Segmented keys its buttons by value.
          options={[
            { value: "true", label: S.realEstate.yes },
            { value: "false", label: S.realEstate.no },
          ]}
          selected={typeof value === "boolean" ? String(value) : null}
          onSelect={(v) => {
            const b = v === "true";
            onChange(!def.required && b === value ? null : b);
          }}
          error={error}
        />
      );
    default:
      return (
        <FormField
          label={label}
          value={value ?? ""}
          maxLength={def.max ?? undefined}
          onChange={(e) => onChange(e.target.value)}
          error={error}
        />
      );
  }
}

/** One of a few options: a segmented row when they fit, else wrapping chips. */
function Choice({ label, options, selected, onSelect, error }) {
  if (options.length <= 3) {
    return (
      <section className="space-y-2">
        <FieldLabel>{label}</FieldLabel>
        <div>
          <Segmented options={options} selected={selected} onSelect={onSelect} />
        </div>
        <FieldError text={error} />
      </section>
    );
  }
  return <Chips label={label} options={options} isOn={(v) => v === selected} onToggle={onSelect} error={error} />;
}

function Chips({ label, options, isOn, onToggle, error, multiple = false }) {
  return (
    <section className="space-y-2">
      <FieldLabel>{label}</FieldLabel>
      <div role={multiple ? "group" : "radiogroup"} aria-label={label} className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = isOn(o.value);
          return (
            <button
              type="button"
              key={String(o.value)}
              role={multiple ? "checkbox" : "radio"}
              aria-checked={on}
              onClick={() => onToggle(o.value)}
              className={`min-h-10 px-3.5 rounded-full border text-sm ${
                on ? "bg-primary border-primary text-onPrimary font-extrabold" : "bg-surface border-line text-ink"
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
      <FieldError text={error} />
    </section>
  );
}

/** A number with its unit after it (م², ج…). Digits in any script; a decimal point is kept. */
function NumberField({ label, unit, value, onChange, error }) {
  return (
    <section className="space-y-2">
      <FieldLabel>{label}</FieldLabel>
      <label
        className={`flex items-center h-12 rounded-xl bg-surface2 px-4 border ${
          error ? "border-bad" : "border-line focus-within:border-primary"
        }`}
      >
        <input
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/[^\d٠-٩۰-۹.٫,]/g, "").slice(0, 12))}
          inputMode="decimal"
          aria-label={label}
          aria-invalid={error ? true : undefined}
          className="flex-1 min-w-0 bg-transparent outline-hidden text-base"
        />
        {unit && <span className="text-muted text-sm">{unit}</span>}
      </label>
      <FieldError text={error} />
    </section>
  );
}

/**
 * Farm land's area, typed as فدان + قيراط + سهم and kept as the total in سهم (what the server stores):
 * 1 فدان 3 قيراط = 27 قيراط = 648 سهم.
 */
function LandArea({ label, value, onChange, error }) {
  const total = typeof value === "string" ? parseNumber(value) : null;
  const [parts, setParts] = useState(() => (total ? splitSahm(total).map((n) => (n ? String(n) : "")) : ["", "", ""]));
  const names = [S.realEstate.feddan, S.realEstate.qirat, S.realEstate.sahm];
  const change = (i, text) => {
    const next = parts.map((p, j) => (j === i ? cleanPriceInput(text).slice(0, 4) : p));
    setParts(next);
    const [f, q, s] = next.map((p) => parseNumber(p) ?? 0);
    const sum = joinSahm(f, q, s);
    onChange(sum > 0 ? String(sum) : null);
  };
  return (
    <section className="space-y-2">
      <FieldLabel>{label}</FieldLabel>
      <div className="grid grid-cols-3 gap-2">
        {names.map((name, i) => (
          <label
            key={name}
            className={`flex items-center h-12 rounded-xl bg-surface2 px-3 border ${
              error ? "border-bad" : "border-line focus-within:border-primary"
            }`}
          >
            <input
              value={parts[i]}
              onChange={(e) => change(i, e.target.value)}
              inputMode="numeric"
              aria-label={`${label}: ${name}`}
              className="flex-1 min-w-0 bg-transparent outline-hidden text-base"
            />
            <span className="text-muted text-sm">{name}</span>
          </label>
        ))}
      </div>
      <p className="text-xs text-muted">
        {total ? `${arabicNumber(total)} ${S.realEstate.sahm} · ` : ""}
        {S.realEstate.landAreaHint}
      </p>
      <FieldError text={error} />
    </section>
  );
}

function FieldError({ text }) {
  return text ? (
    <p className="text-sm text-bad" role="alert">
      {text}
    </p>
  ) : null;
}
