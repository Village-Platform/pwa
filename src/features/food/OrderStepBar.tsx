import { Fragment } from "react";
import Icon from "../../components/Icon.jsx";
import type { OrderProgress, OrderStep } from "../../lib/food/tracking";
import { arabicNumber } from "../../lib/format";
import { S } from "../../lib/strings";

const ICON: Record<OrderStep, string> = {
  placed: "receipt",
  preparing: "cooking",
  onTheWay: "delivery",
  home: "home",
  ready: "shoppingBag",
  collected: "storefront",
};

/** Where the order is, as icons joined by lines that fill in reading order. Read out as one sentence, with `status`. */
export default function OrderStepBar({ progress, status }: { progress: OrderProgress; status: string }) {
  const { steps, reached, toNext } = progress;
  return (
    <span
      role="img"
      aria-label={S.foodTrackStep(arabicNumber(reached), arabicNumber(steps.length), status)}
      className="flex w-full items-center gap-2"
    >
      {steps.map((step, i) => {
        const filled = i < reached ? 1 : i === reached ? toNext : 0;
        return (
          <Fragment key={step}>
            {i > 0 && (
              <span className="block h-[5px] flex-1 overflow-hidden rounded-full bg-line">
                <span
                  className="block h-full rounded-full bg-primary transition-[width] duration-700 motion-reduce:transition-none"
                  style={{ width: `${filled * 100}%` }}
                />
              </span>
            )}
            <Icon
              name={ICON[step]}
              size={24}
              // The scooter's artwork rides to the right; the bar runs to the left.
              className={`${i < reached ? "text-brand" : "text-muted"} ${step === "onTheWay" ? "-scale-x-100" : ""}`}
            />
          </Fragment>
        );
      })}
    </span>
  );
}
