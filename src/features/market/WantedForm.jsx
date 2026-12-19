import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Api } from "../../api/endpoints";
import { fieldErrors } from "../../lib/errors";
import { arabicNumber } from "../../lib/format";
import { useLoad } from "../../lib/hooks";
import { MY_WANTED_PATH, REAL_ESTATE_KEY } from "../../lib/market";
import { S } from "../../lib/strings";
import { toast } from "../../components/Toast.jsx";
import {
  FieldLabel,
  FormField,
  GoldButton,
  MessageBox,
  ScreenTitle,
  SkeletonRows,
  TextArea,
} from "../../components/ui.jsx";
import { DETAILS_MAX, EMPTY_WANTED, FURNISHING, isHome, ROOMS, TITLE_MAX, wantedComplete, wantedInput } from "./wanted";

/**
 * «اكتب طلبك» (Android WantedFormScreen): what the resident is looking for. It goes to review before
 * anyone sees it; once sent, the user lands on their own requests.
 */
export default function WantedForm() {
  const nav = useNavigate();
  const cats = useLoad(() => Api.listingCategories());
  const subTypes = cats.data?.find((c) => c.key === REAL_ESTATE_KEY)?.sub_types ?? [];
  const [draft, setDraft] = useState(EMPTY_WANTED);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const [errors, setErrors] = useState({});
  const edit = (patch) => {
    setDraft((d) => ({ ...d, ...patch }));
    setError(null);
    setErrors({});
  };
  const complete = wantedComplete(draft);
  const home = isHome(draft);

  const submit = async (e) => {
    e.preventDefault();
    if (sending || !complete) return;
    setSending(true);
    try {
      await Api.createWanted(wantedInput(draft));
      toast(S.wanted.sent);
      nav(MY_WANTED_PATH, { replace: true });
    } catch (err) {
      const fields = fieldErrors(err);
      setErrors(fields);
      setError(err.message);
      setSending(false);
    }
  };

  return (
    <div className="min-h-dvh flex flex-col">
      <ScreenTitle title={S.wanted.write} />
      {cats.loading && !cats.data ? (
        <SkeletonRows count={4} />
      ) : cats.error && !cats.data ? (
        <MessageBox text={cats.error.message} onRetry={cats.reload} />
      ) : (
        <form onSubmit={submit} noValidate className="flex-1 flex flex-col">
          <div className="flex-1 px-5 py-1 space-y-[18px]">
            <Section title={S.wanted.formType} error={errors.category ?? errors.category_id}>
              {subTypes.map((t) => (
                <Choice
                  key={t.id}
                  label={t.name}
                  selected={draft.categoryId === t.id}
                  onClick={() => edit({ categoryId: t.id, subTypeKey: t.key ?? null })}
                />
              ))}
            </Section>
            <Section title={S.wanted.formDeal} error={errors.deal_type}>
              {["buy", "rent"].map((deal) => (
                <Choice
                  key={deal}
                  label={deal === "buy" ? S.wanted.buy : S.wanted.rent}
                  selected={draft.dealType === deal}
                  onClick={() => edit({ dealType: deal })}
                />
              ))}
            </Section>
            <FormField
              label={S.wanted.formTitle}
              placeholder={S.wanted.formTitleHint}
              value={draft.title}
              maxLength={TITLE_MAX}
              onChange={(e) => edit({ title: e.target.value })}
              error={errors.title}
            />
            <TextArea
              label={S.wanted.formDetails}
              placeholder={S.wanted.formDetailsHint}
              rows={3}
              value={draft.details}
              maxLength={DETAILS_MAX}
              onChange={(e) => edit({ details: e.target.value })}
              error={errors.details}
            />
            <FormField
              label={`${draft.dealType === "rent" ? S.wanted.formBudgetRent : S.wanted.formBudget} (${S.pound})`}
              placeholder={S.wanted.formOptional}
              inputMode="numeric"
              value={draft.budget}
              onChange={(e) => edit({ budget: e.target.value })}
              error={errors.budget_max}
            />
            <Section title={S.realEstate.area} error={errors.area_min_m2 ?? errors.area_max_m2}>
              {[
                ["m2", S.wanted.unitM2],
                ["qirat", S.wanted.unitQirat],
              ].map(([unit, label]) => (
                <Choice
                  key={unit}
                  label={label}
                  selected={draft.areaUnit === unit}
                  onClick={() => edit({ areaUnit: unit })}
                />
              ))}
              <div className="w-full flex gap-2.5">
                <FormField
                  className="flex-1"
                  label={S.wanted.formFrom}
                  inputMode="decimal"
                  value={draft.areaMin}
                  onChange={(e) => edit({ areaMin: e.target.value })}
                />
                <FormField
                  className="flex-1"
                  label={S.wanted.formTo}
                  inputMode="decimal"
                  value={draft.areaMax}
                  onChange={(e) => edit({ areaMax: e.target.value })}
                />
              </div>
            </Section>
            {home && (
              <>
                <Section title={S.wanted.formRooms}>
                  {ROOMS.map((n) => (
                    <Choice
                      key={n}
                      label={arabicNumber(n)}
                      selected={draft.rooms === n}
                      onClick={() => edit({ rooms: draft.rooms === n ? null : n })}
                    />
                  ))}
                </Section>
                <Section title={S.wanted.formFurnishing}>
                  {FURNISHING.map((key) => (
                    <Choice
                      key={key}
                      label={S.wanted.furnishing[key]}
                      selected={draft.furnishing === key}
                      onClick={() => edit({ furnishing: draft.furnishing === key ? null : key })}
                    />
                  ))}
                </Section>
              </>
            )}
            {error && (
              <p role="alert" className="text-sm text-bad">
                {error}
              </p>
            )}
            <p className="text-[13px] leading-[21px] text-muted">{S.wanted.formReviewNote}</p>
          </div>
          <div className="sticky bottom-0 bg-page px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            <GoldButton
              type="submit"
              disabled={!complete || sending}
              aria-busy={sending || undefined}
              className="w-full"
            >
              {complete ? S.wanted.formSend : S.wanted.formIncomplete}
            </GoldButton>
          </div>
        </form>
      )}
    </div>
  );
}

/** A label above a wrapping row of choices, and the server's error for them under it. */
function Section({ title, error, children }) {
  return (
    <fieldset className="space-y-2">
      <legend className="contents">
        <FieldLabel>{title}</FieldLabel>
      </legend>
      <div className="flex flex-wrap gap-2">{children}</div>
      {error && <p className="text-[13px] text-bad">{error}</p>}
    </fieldset>
  );
}

function Choice({ label, selected, onClick }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`min-h-11 rounded-full border px-3.5 text-sm ${
        selected
          ? "bg-primary border-primary text-onPrimary font-extrabold"
          : "bg-surface border-line text-ink font-medium"
      }`}
    >
      {label}
    </button>
  );
}
