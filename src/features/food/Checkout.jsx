import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import Icon from "../../components/Icon.jsx";
import {
  FormField,
  GhostButton,
  GoldButton,
  MessageBox,
  ScreenTitle,
  SurfaceCard,
  TextArea,
} from "../../components/ui.jsx";
import { itemCount, lineDetails, lineKey, lineTotalCents, totalCents } from "../../lib/food/cart";
import { PICKUP } from "../../lib/food/orderType";
import { retryAfterText } from "../../lib/food/format";
import { arabicNumber, egp } from "../../lib/format";
import { S } from "../../lib/strings";
import DeliveryPin from "./DeliveryPin.jsx";
import { MoneyBack, PaymentChoice, PaymentNote, TransferDetails } from "./Payment.jsx";
import { AlertText, BarTotal, ORDER_TYPE_ICON, Totals } from "./parts.jsx";
import { useCheckout } from "./useCheckout";

/** The order screen of a tracking token (Order.jsx). */
export const orderPath = (token) => `/food/orders/${encodeURIComponent(token)}`;

/**
 * Checkout (Android CheckoutScreen, #82 and #94), in titled parts: where it goes (the address and an
 * optional pin, the only thing the user must write), the account's name and phone (read-only: DorfSys
 * takes them from the DorfSys token), notes, and the order. A guest types a name and phone instead
 * while guests may order (backend#372); otherwise a guest is sent to sign in first. Signing out here
 * goes back to the cart.
 */
export default function Checkout() {
  const nav = useNavigate();
  const location = useLocation();
  const co = useCheckout({
    // The order screen takes checkout's place in history; the cart then leaves for the restaurants.
    onPlaced: (token, restaurantName) => nav(orderPath(token), { replace: true, state: { restaurantName } }),
    onBackToCart: () => nav("/food/cart", { replace: true }),
    onEditPhone: () => nav("/edit-profile"),
  });
  const { state, user, guest, cart, orderType } = co;
  // Without pickup there is nothing to choose, and checkout is as it always was.
  const offersPickup = !!cart?.orderTypes?.includes(PICKUP);
  const [hadUser] = useState(!!user);

  if (!user && (hadUser || !guest)) {
    return hadUser ? (
      <Navigate to="/food/cart" replace />
    ) : (
      <Navigate to="/login" replace state={{ from: location.pathname }} />
    );
  }

  const editable = !state.locked && !state.placing;
  const message = state.error && [state.error, retryAfterText(state.retryAfterSeconds)].filter(Boolean).join(" ");

  return (
    // The bar at the bottom is taller with what to do about the money: leave room to scroll past it.
    <div className={`compose-text ${state.moneyHelp ? "pb-96" : "pb-44"}`}>
      <ScreenTitle title={S.foodCheckout} subtitle={cart ? S.foodCartFrom(cart.restaurantName) : null} />
      {!cart ? (
        <MessageBox text={S.foodCartGone} />
      ) : (
        <>
          <div className="px-4 pt-2 space-y-3.5">
            {offersPickup && (
              <OrderTypeChoice cart={cart} value={orderType} enabled={editable} onChange={co.setOrderType} />
            )}
            {orderType === PICKUP ? (
              <>
                <CheckoutSection icon="place" title={S.foodPickupFrom} />
                <SurfaceCard className="p-3.5 space-y-0.5">
                  <p className="font-bold text-[15px]">{cart.restaurantName}</p>
                  {cart.restaurantAddress?.trim() && (
                    <p dir="auto" className="text-sm text-muted">
                      {cart.restaurantAddress}
                    </p>
                  )}
                </SurfaceCard>
              </>
            ) : (
              <>
                <CheckoutSection icon="place" title={S.foodWhereTo} />
                <TextArea
                  label={S.foodAddress}
                  placeholder={S.foodAddressHint}
                  rows={3}
                  style={FIELD_LINE}
                  value={state.address}
                  readOnly={!editable}
                  onChange={(e) => co.setAddress(e.target.value)}
                  error={state.addressError}
                />
                <DeliveryPin
                  lat={state.lat}
                  lng={state.lng}
                  enabled={editable}
                  onPin={co.setPin}
                  onClear={co.clearPin}
                />
              </>
            )}

            <CheckoutSection icon="person" title={S.foodYourDetails} />
            {!user ? (
              <GuestDetails
                co={co}
                editable={editable}
                onSignIn={() => nav("/login", { state: { from: location.pathname } })}
              />
            ) : (
              <SurfaceCard className="p-3.5">
                <div className="flex items-center gap-2">
                  <div className="flex-1 min-w-0 space-y-0.5">
                    <p className="font-bold text-[15px]">{user.name}</p>
                    {/* Android draws the number in a bare TextStyle (no theme line, Roboto): a 17dp line. */}
                    <p className="text-sm text-start" dir="ltr" style={{ lineHeight: "17px" }}>
                      {user.phone}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => nav("/edit-profile")}
                    className="h-10 px-2 rounded-full text-sm font-semibold text-brand active:bg-surface2"
                  >
                    {S.foodEditProfile}
                  </button>
                </div>
                <p className="text-xs text-muted pt-1">{S.foodDetailsNote}</p>
              </SurfaceCard>
            )}

            <CheckoutSection icon="editNote" title={S.foodNotesTitle} />
            <TextArea
              label={S.foodNotes}
              placeholder={S.foodNotesHint}
              rows={3}
              style={FIELD_LINE}
              value={state.notes}
              readOnly={!editable}
              onChange={(e) => co.setNotes(e.target.value)}
            />

            <CheckoutSection
              icon="receipt"
              title={S.foodOrderSummary(arabicNumber(itemCount(cart)), cart.restaurantName)}
            />
            <SurfaceCard className="p-3.5 space-y-2">
              {offersPickup && (
                <p className="flex items-center gap-1.5 text-sm font-bold">
                  <Icon name={ORDER_TYPE_ICON[orderType]} size={18} className="text-brand" />
                  {S.foodOrderType[orderType]}
                </p>
              )}
              {cart.lines.map((line) => (
                <div key={lineKey(line)} className="flex gap-1 text-sm">
                  <span className="w-8 shrink-0 font-bold text-brand">{arabicNumber(line.quantity)}×</span>
                  <div className="flex-1 min-w-0">
                    <p>{line.name}</p>
                    {lineDetails(line) && <p className="text-xs text-muted">{lineDetails(line)}</p>}
                  </div>
                  <span>{egp(lineTotalCents(line))}</span>
                </div>
              ))}
            </SurfaceCard>
            <Totals cart={cart} orderType={orderType} />

            {/* Last, under the total it is about. A restaurant that sends no methods is paid as before. */}
            {state.payments && (
              <PaymentChoice
                title={<CheckoutSection icon="wallet" title={S.foodPaymentTitle} />}
                options={state.payments}
                value={co.payment?.method}
                enabled={editable}
                onChange={co.setPaymentMethod}
              />
            )}
            {co.payment?.transfer_to && (
              <SurfaceCard className="p-3.5 space-y-2">
                <TransferDetails
                  method={co.payment.method}
                  to={co.payment.transfer_to}
                  transferCents={co.transferCents}
                  driverCashCents={co.deliveryCashCents}
                />
                <PaymentNote>{S.foodTransferCheckoutNote}</PaymentNote>
              </SurfaceCard>
            )}
          </div>

          <div className="fixed inset-x-0 bottom-0 z-30 bg-surface px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <div className="mx-auto max-w-xl space-y-2">
              {message && <AlertText>{message}</AlertText>}
              {state.choosePayment && <PaymentNote>{S.foodPaymentChoose}</PaymentNote>}
              {state.moneyHelp && <MoneyBack text={S.foodTransferRefused} phone={state.restaurantPhone} />}
              {state.reviewCart && (
                <GhostButton className="w-full" onClick={co.reviewCart}>
                  {S.foodTransferReviewCart}
                </GhostButton>
              )}
              {state.locked && <p className="text-xs text-muted">{S.foodLockedNote}</p>}
              <div className="flex items-center gap-3.5">
                <BarTotal cents={totalCents(cart, orderType)} />
                <GoldButton
                  className="flex-1 inline-flex items-center justify-center gap-2"
                  onClick={co.placeOrder}
                  disabled={state.placing || state.payments?.length === 0}
                  aria-busy={state.placing || undefined}
                >
                  {state.placing && (
                    <span
                      aria-hidden="true"
                      className="h-4 w-4 animate-spin rounded-full border-2 border-onPrimary border-t-transparent"
                    />
                  )}
                  {state.locked ? S.foodRetryOrder : offersPickup ? S.foodConfirmType[orderType] : S.foodConfirmOrder}
                </GoldButton>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * A guest's name and phone (Android GuestDetails, backend#372): nobody checks the phone, so the note
 * says the restaurant will call. They are kept on this device for the next order.
 */
function GuestDetails({ co, editable, onSignIn }) {
  const { state } = co;
  return (
    <div className="space-y-3">
      <FormField
        label={S.foodGuestName}
        autoComplete="name"
        value={state.guestName}
        readOnly={!editable}
        onChange={(e) => co.setGuestName(e.target.value)}
        error={state.guestNameError}
      />
      <FormField
        label={S.foodGuestPhone}
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        dir="ltr"
        placeholder={S.phonePlaceholder}
        value={state.guestPhone}
        readOnly={!editable}
        onChange={(e) => co.setGuestPhone(e.target.value)}
        error={state.guestPhoneError}
      />
      <p className="text-xs text-muted">{S.foodGuestNote}</p>
      <button
        type="button"
        onClick={onSignIn}
        className="h-10 px-2 -ms-2 rounded-full text-sm font-semibold text-brand active:bg-surface2"
      >
        {S.foodGuestSignIn}
      </button>
    </div>
  );
}

/** Android's multi-line FormField: three lines in a 105dp box. */
const FIELD_LINE = { lineHeight: "24.3px" };

/** Delivery or pickup, or only the one the restaurant offers, shown as chosen. */
function OrderTypeChoice({ cart, value, enabled, onChange }) {
  const only = cart.orderTypes.length === 1;
  return (
    <fieldset className="space-y-3.5">
      <legend className="contents">
        <CheckoutSection icon="cart" title={S.foodOrderTypeTitle} />
      </legend>
      <div className="grid grid-cols-2 gap-2.5">
        {cart.orderTypes.map((type) => (
          <label
            key={type}
            className={`flex min-h-[52px] items-center gap-2 rounded-[14px] border bg-surface px-3 py-2 text-sm font-bold has-focus-visible:ring-2 has-focus-visible:ring-primary ${
              value === type ? "border-primary bg-primary/12" : "border-line"
            } ${only ? "col-span-2" : ""}`}
          >
            <input
              type="radio"
              name="order-type"
              className="size-4 shrink-0 accent-primary"
              checked={value === type}
              disabled={!enabled || only}
              onChange={() => onChange(type)}
            />
            {S.foodOrderType[type]}
          </label>
        ))}
      </div>
      {only && <p className="text-xs text-muted">{S.foodOrderTypeOnly}</p>}
    </fieldset>
  );
}

/** A checkout part's title: an icon in a soft green circle, then the words. */
function CheckoutSection({ icon, title }) {
  return (
    <h2 className="flex items-center gap-2 pt-1.5 text-base font-extrabold">
      <span
        aria-hidden="true"
        className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/12 text-brand"
      >
        <Icon name={icon} size={16} />
      </span>
      {title}
    </h2>
  );
}
