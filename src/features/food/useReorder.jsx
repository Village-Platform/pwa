import { useCallback, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertBox, Dialog } from "../../components/ui.jsx";
import { cartStore } from "../../lib/food/cart";
import * as dorfsys from "../../lib/food/dorfsys";
import { restaurantCanOrder } from "../../lib/food/model";
import { offered } from "../../lib/food/orderType";
import { reorderLines } from "../../lib/food/reorder";
import { S } from "../../lib/strings";
import { errorText } from "./parts.jsx";

/**
 * «اطلب تاني» (Android ReorderViewModel): fills the cart with a past order's items as today's menu has
 * them, then opens the cart. The user still reviews the cart and checks out: nothing is ordered here.
 *
 * `start(token, order?)`: `order` when the screen already has it, else it is read by its token.
 * `busyToken` is the order being prepared (its button waits). Render `dialogs` once on the screen.
 */
export function useReorder() {
  const nav = useNavigate();
  const [busyToken, setBusyToken] = useState(null);
  /** { restaurant, lines, cartRestaurant }: the cart holds items; asking before they are replaced. */
  const [confirm, setConfirm] = useState(null);
  /** A sentence to show: why it stopped, or that not everything was added (`toCart`). */
  const [notice, setNotice] = useState(null);
  const running = useRef(false);

  const fill = useCallback(
    (restaurant, result) => {
      cartStore.replace(restaurant, result.lines);
      if (result.changed) setNotice({ text: S.foodReorderChanged, toCart: true });
      else nav("/food/cart");
    },
    [nav],
  );

  const start = useCallback(
    async (token, known = null) => {
      if (running.current) return;
      running.current = true;
      setBusyToken(token);
      try {
        const order = known ?? (await dorfsys.order(token));
        // Past the caches: what is open and on the menu right now.
        const [restaurant, menu] = await Promise.all([
          dorfsys.restaurant(order.restaurant_slug, true),
          dorfsys.menu(order.restaurant_slug, true),
        ]);
        if (restaurant.offline || menu.offline) return setNotice({ text: S.foodReorderOffline });
        if (offered(restaurant.data.order_types).length === 0) return setNotice({ text: S.foodNoKnownType });
        if (!restaurantCanOrder(restaurant.data)) return setNotice({ text: S.foodReorderClosed });
        const result = reorderLines(order, menu.data);
        if (result.lines.length === 0) return setNotice({ text: S.foodReorderNone });
        const cart = cartStore.get();
        if (cart && cart.lines.length > 0) {
          setConfirm({ restaurant: restaurant.data, result, cartRestaurant: cart.restaurantName });
        } else {
          fill(restaurant.data, result);
        }
      } catch (error) {
        setNotice({ text: errorText(error) });
      } finally {
        running.current = false;
        setBusyToken(null);
      }
    },
    [fill],
  );

  const closeNotice = () => {
    const toCart = notice?.toCart;
    setNotice(null);
    if (toCart) nav("/food/cart");
  };

  const dialogs = (
    <>
      {confirm && (
        <Dialog
          title={S.foodOtherRestaurantTitle}
          body={S.foodReorderReplaceBody(confirm.cartRestaurant)}
          confirm={S.foodReorderReplaceConfirm}
          onConfirm={() => {
            setConfirm(null);
            fill(confirm.restaurant, confirm.result);
          }}
          onCancel={() => setConfirm(null)}
        />
      )}
      {/* After "not everything was added", closing it opens the cart. */}
      {notice && <AlertBox body={notice.text} onClose={closeNotice} />}
    </>
  );

  return { start, busyToken, dialogs };
}
