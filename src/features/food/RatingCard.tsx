import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError } from "../../api/client";
import type { FoodOrder, FoodRating } from "../../api/types";
import { SurfaceCard } from "../../components/ui.jsx";
import { track } from "../../lib/analytics";
import { checkoutStore } from "../../lib/food/checkoutStore";
import { CODE_NOT_FOUND, CODE_ORDER_NOT_DELIVERED, CODE_RATING_CLOSED, rateOrder } from "../../lib/food/dorfsys";
import { saveGuestRating } from "../../lib/food/orderHistory";
import { PICKUP } from "../../lib/food/orderType";
import {
  MAX_COMMENT,
  draftFrom,
  ratingRequest,
  tagsFor,
  type RatingDraft,
  type RatingSide,
} from "../../lib/food/rating";
import { DELIVERED } from "../../lib/food/status";
import { S } from "../../lib/strings";
import { StarsInput, StarsShown } from "./Stars";

/** The order moved on, or rating closed: asking DorfSys for the order again says what to show. */
const MOVED_ON = [CODE_RATING_CLOSED, CODE_ORDER_NOT_DELIVERED, CODE_NOT_FOUND];

interface Props {
  token: string;
  order: Pick<FoodOrder, "can_rate" | "rating" | "status" | "order_type">;
  /** Opened with «قيّم الطلب» in «طلباتي»: open even if it was put away before. */
  asked?: boolean;
  /** In a sheet: «مش دلوقتي» closes it instead of folding the card. */
  onLater?: () => void;
  onSaved: (rating: FoodRating) => void;
  onMovedOn: () => void;
}

/**
 * The rating of a delivered or picked-up order, under its status (dorfsys#416, Android aghour#441):
 * stars for the food (and the delivery), reasons, a comment. Never a dialog: «مش دلوقتي» folds it to
 * one line, remembered on this device. It shows only while DorfSys says `can_rate`; a rating already
 * given stays on screen after that.
 */
export default function RatingCard({ token, order, asked = false, onLater, onSaved, onMovedOn }: Props) {
  const saved = order.rating ?? null;
  // DorfSys refused: no card, whatever the last order answer said.
  const [closed, setClosed] = useState(false);
  const canRate = order.can_rate === true && !closed;
  const [later, setLater] = useState(() => !asked && checkoutStore.ratingLater().includes(token));
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<RatingDraft>(() => draftFrom(saved));
  const [failed, setFailed] = useState(false);
  const [sending, setSending] = useState(false);
  const busy = useRef(false);
  const card = useRef<HTMLDivElement>(null);
  /** What to focus once it is on screen: the button just tapped is gone by then. */
  const focusNext = useRef(false);

  const form = canRate && (editing || (!saved && !later && order.status === DELIVERED));
  const folded = canRate && !saved && later && order.status === DELIVERED;
  const view = form ? "form" : saved ? "saved" : folded ? "folded" : null;

  useEffect(() => {
    if (!focusNext.current) return;
    focusNext.current = false;
    card.current?.querySelector<HTMLElement>("[data-focus], input:checked, input")?.focus();
  }, [view]);

  useEffect(() => {
    if (!asked) return;
    checkoutStore.saveRatingLater(token, false);
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const offered = view === "form" && !saved;
  useEffect(() => {
    if (offered) track("rating_shown");
  }, [offered]);

  if (view == null) return null;

  const show = (change: () => void) => {
    focusNext.current = true;
    change();
  };
  const fold = (next: boolean) =>
    show(() => {
      checkoutStore.saveRatingLater(token, next);
      setLater(next);
    });

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const request = ratingRequest(draft, order.order_type === PICKUP);
    if (!request || busy.current) return;
    busy.current = true;
    setSending(true);
    setFailed(false);
    try {
      const rating = await rateOrder(token, request);
      track("rating_sent");
      checkoutStore.saveRatingLater(token, false);
      saveGuestRating(token, rating);
      show(() => {
        setEditing(false);
        onSaved(rating);
      });
    } catch (error) {
      const code = error instanceof ApiError ? error.code : null;
      if (code != null && MOVED_ON.includes(code)) {
        // The form goes now: the order may not answer again (not_found), and would leave it up.
        setClosed(true);
        setEditing(false);
        onMovedOn();
      } else {
        setFailed(true);
      }
    } finally {
      busy.current = false;
      setSending(false);
    }
  };

  if (view === "folded") {
    return (
      <div ref={card}>
        <button
          type="button"
          data-focus
          onClick={() => fold(false)}
          className="flex h-12 w-full items-center justify-center rounded-xl border border-line bg-surface font-bold text-brand"
        >
          {S.foodRate}
        </button>
      </div>
    );
  }

  if (view === "saved") {
    return (
      <div ref={card}>
        <SurfaceCard className="flex flex-col gap-2.5 p-4 text-center">
          <h2 data-focus tabIndex={-1} className="text-base font-bold outline-none" role="status">
            {S.foodRateThanks}
          </h2>
          <StarsShown value={saved!.food} label={S.foodRateFood} />
          {canRate && (
            <button
              type="button"
              onClick={() =>
                show(() => {
                  setDraft(draftFrom(saved));
                  setFailed(false);
                  setEditing(true);
                })
              }
              className="h-11 font-bold text-brand"
            >
              {S.foodRateEdit}
            </button>
          )}
        </SurfaceCard>
      </div>
    );
  }

  const toggle = (tag: string) =>
    setDraft((d) => ({ ...d, tags: d.tags.includes(tag) ? d.tags.filter((t) => t !== tag) : [...d.tags, tag] }));

  const reasons = (side: RatingSide) => {
    const tags = tagsFor(side, draft[side]);
    return (
      tags.length > 0 && (
        <div role="group" aria-label={S.foodRateTags[side]} className="flex flex-wrap justify-center gap-2">
          {tags.map((tag) => {
            const on = draft.tags.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(tag)}
                className={`min-h-11 rounded-full border px-3 text-[13px] ${
                  on ? "border-primary bg-primary/10 font-semibold" : "border-line bg-surface2"
                }`}
              >
                {S.foodRatingTag[tag]}
              </button>
            );
          })}
        </div>
      )
    );
  };

  return (
    <div ref={card}>
      <SurfaceCard className="p-4">
        <form onSubmit={send} className="flex flex-col gap-2.5">
          <StarsInput
            legend={S.foodRateFood}
            value={draft.food}
            onChange={(food) => setDraft((d) => ({ ...d, food }))}
          />
          {reasons("food")}
          {order.order_type !== PICKUP && (
            <>
              <hr className="border-line" />
              <StarsInput
                legend={S.foodRateDelivery}
                value={draft.delivery}
                onChange={(delivery) => setDraft((d) => ({ ...d, delivery }))}
              />
              {reasons("delivery")}
            </>
          )}
          {draft.food != null && (
            <>
              <label className="flex flex-col gap-1.5 text-[13px] text-muted">
                {S.foodRateComment}
                <textarea
                  rows={2}
                  dir="auto"
                  maxLength={MAX_COMMENT}
                  value={draft.comment}
                  onChange={(e) => setDraft((d) => ({ ...d, comment: e.target.value }))}
                  className="rounded-xl border border-line bg-surface2 px-3 py-2 text-base text-ink"
                />
              </label>
              <p className="text-xs text-muted">{S.foodRateNote}</p>
            </>
          )}
          {failed && (
            <p className="text-center text-[13px] text-bad" role="alert">
              {S.foodRateFailed}
            </p>
          )}
          <button
            type="submit"
            disabled={draft.food == null}
            aria-busy={sending || undefined}
            className="flex h-12 items-center justify-center gap-2 rounded-xl bg-primary font-bold text-onPrimary active:opacity-80 disabled:bg-surface2 disabled:text-muted"
          >
            {sending && (
              <span
                aria-hidden="true"
                className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
              />
            )}
            {failed ? S.foodRateRetry : S.foodRateSend}
          </button>
          <button
            type="button"
            onClick={() => {
              if (editing) return show(() => setEditing(false));
              track("rating_dismissed");
              if (!onLater) return fold(true);
              checkoutStore.saveRatingLater(token, true);
              onLater();
            }}
            className="h-11 text-muted"
          >
            {S.foodRateLater}
          </button>
        </form>
      </SurfaceCard>
    </div>
  );
}
