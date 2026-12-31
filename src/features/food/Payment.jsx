import { useEffect, useState } from "react";
import Icon from "../../components/Icon.jsx";
import { SurfaceCard } from "../../components/ui.jsx";
import { PICKUP } from "../../lib/food/orderType";
import { isTransfer, transferArrived, transferDestination } from "../../lib/food/payment";
import { CANCELLED, DELIVERED } from "../../lib/food/status";
import { egp } from "../../lib/format";
import { S } from "../../lib/strings";

/* How an order is paid, at checkout and on the order (Android FoodPaymentUi.kt, pwa#65). */

/** The restaurant's ways to pay, or its only one shown as chosen. */
export function PaymentChoice({ title, options, value, enabled, onChange }) {
  const only = options.length === 1;
  return (
    <fieldset className="space-y-2">
      <legend className="contents">{title}</legend>
      {options.length === 0 && <PaymentNote>{S.foodPaymentNone}</PaymentNote>}
      {options.map(({ method }) => (
        <label
          key={method}
          className={`flex min-h-[52px] items-center gap-2 rounded-[14px] border bg-surface px-3 py-2 text-sm font-bold has-focus-visible:ring-2 has-focus-visible:ring-primary ${
            value === method ? "border-primary bg-primary/12" : "border-line"
          }`}
        >
          <input
            type="radio"
            name="payment-method"
            className="size-4 shrink-0 accent-primary"
            checked={value === method}
            disabled={!enabled || only}
            onChange={() => onChange(method)}
          />
          {S.foodPayment[method]}
        </label>
      ))}
    </fieldset>
  );
}

/**
 * How much to send, where, and what the driver takes in cash. A tap on the address or number selects all
 * of it, for browsers that block copying.
 */
export function TransferDetails({ method, to, transferCents, driverCashCents }) {
  const destination = transferDestination(to);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  // Inside the click handler, so it counts as a user gesture (needed on iOS).
  const copy = () =>
    navigator.clipboard?.writeText(destination).then(
      () => setCopied(true),
      () => {}, // Blocked: the text can still be selected.
    );
  return (
    <div className="space-y-2">
      <Row label={S.foodTransferAmount} cents={transferCents} bold />
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted">{S.foodTransferTo[method]}</p>
          <p className="break-all font-bold">
            <bdi dir="ltr" className="select-all">
              {destination}
            </bdi>
          </p>
        </div>
        <button
          type="button"
          onClick={copy}
          className="flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-brand active:bg-surface2"
        >
          <Icon name="contentCopy" size={18} />
          <span role="status">{copied ? S.supportCopied : S.supportCopyAccount}</span>
        </button>
      </div>
      {driverCashCents > 0 && <Row label={S.foodTransferDriverCash} cents={driverCashCents} />}
    </div>
  );
}

/** What to do about money already sent, with the restaurant's number when DorfSys gave one. */
export function MoneyBack({ text, phone }) {
  const number = phone?.replace(/[^\d+]/g, "");
  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold">{text}</p>
      {number && (
        <a
          href={`tel:${number}`}
          className="flex h-12 w-full items-center justify-center rounded-xl border border-line font-semibold active:bg-surface2"
        >
          {S.foodOrderCall}
        </a>
      )}
    </div>
  );
}

/** How an order is paid, and whether its transfer arrived. Nothing for an order that doesn't say. */
export function OrderPaymentCard({ order }) {
  if (!order.payment_method) return null;
  return (
    <SurfaceCard className="space-y-2.5 p-4">
      <div className="flex items-center gap-2">
        <h2 className="flex-1 text-[15px] font-bold">{S.foodOrderPayment}</h2>
        <span className="text-sm">{S.foodPayment[order.payment_method]}</span>
      </div>
      {isTransfer(order.payment_method) && <TransferStatus order={order} />}
    </SurfaceCard>
  );
}

function TransferStatus({ order }) {
  const pickup = order.order_type === PICKUP;
  if (order.status === CANCELLED)
    return <MoneyBack text={S.foodTransferReturn(egp(order.transfer_cents))} phone={order.restaurant_phone} />;
  if (transferArrived(order))
    return (
      <>
        <TransferState icon="checkCircleOutline" className="text-ok" text={S.foodTransferReceived} />
        {/* Delivered: the cash was paid too, so there is nothing left to say. */}
        {order.status !== DELIVERED && (
          <PaymentNote>
            {order.cash_due_cents > 0 ? S.foodTransferCashLeft(egp(order.cash_due_cents)) : S.foodTransferNothingLeft}
          </PaymentNote>
        )}
      </>
    );
  if (order.status === DELIVERED) return <PaymentNote>{S.foodTransferPaidCash(egp(order.cash_due_cents))}</PaymentNote>;
  return (
    <>
      <TransferState icon="hourglass" className="text-gold" text={S.foodTransferWaiting} />
      {order.transfer_to && (
        <TransferDetails
          method={order.payment_method}
          to={order.transfer_to}
          transferCents={order.transfer_cents}
          driverCashCents={pickup ? 0 : order.delivery_fee_cents}
        />
      )}
      <PaymentNote>
        {(pickup ? S.foodTransferUnconfirmedPickup : S.foodTransferUnconfirmed)(egp(order.cash_due_cents))}
      </PaymentNote>
    </>
  );
}

function TransferState({ icon, className, text }) {
  return (
    <p className="flex items-center gap-2 text-sm font-bold" role="status">
      <Icon name={icon} size={20} className={className} />
      {text}
    </p>
  );
}

export const PaymentNote = ({ children }) => <p className="text-[13px] text-muted">{children}</p>;

function Row({ label, cents, bold = false }) {
  return (
    <div className={`flex text-sm ${bold ? "font-extrabold" : ""}`}>
      <span className="flex-1">{label}</span>
      <span className={bold ? "text-base" : ""}>{egp(cents)}</span>
    </div>
  );
}
